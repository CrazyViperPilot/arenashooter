// Navigation graph (ARCHITECTURE §4.14, §8.1–8.2): nodes on walkable floors, typed one-way links, a nearest-node grid,
// A* paths into caller-owned buffers, cached single-source path costs, strongly connected components and per-node
// tactical hints. Built by `generateNavGraph` (generate.ts); tests may build synthetic graphs with `makeNavNode` /
// `makeNavLink`. Every query below is allocation-free once warmed up.
//
// How a bot traverses a link (`NavLink.kind`), for steering (T3.9):
//  - 'walk' — walk straight from `from` to `to` (ramps, stairs and steps ≤ STEP_HEIGHT included). Walk links exist in
//    both directions unless one end is a pad node (a pad launches anyone who walks onto it, so a pad node has no
//    outgoing walk links). Ledge safety may stay on.
//  - 'drop' — one-way down (Δy > STEP_HEIGHT, ≤ 8 m): walk toward `to`, leave the ledge at `action` (the last supported
//    point) and keep steering toward `to` while airborne; ledge safety must be off for this link. Validated for speeds
//    up to the generation speed (any gap between the ledges is crossable at that speed).
//  - 'jump' — one-way: walk toward `to`, press jump once when the horizontal distance to `action` (the take-off point,
//    on the `from` floor) is ≤ JUMP_TAKEOFF_RADIUS or the bot has passed it along the link, then keep steering toward
//    `to` until grounded. Verified by simulating exactly that with `moveActor` (from rest at the generation speed).
//  - 'pad' — one-way: walk onto the pad node (`action` = pad centre; anything within the pad radius triggers), then
//    stop steering (zero move input) until grounded again near `to` (the pad's landing node). `pad` = pad index.
//
// Node ids are dense 0..n-1. `pos` is the floor point (feet position) where the standing hull fits.
import { Vector3 } from 'three';
import type { CollisionWorld } from '../../sim/collision/CollisionWorld';
import { createTrace } from '../../sim/collision/trace';
import { AStar, type NavAdjacency } from './astar';

export type NavLinkKind = 'walk' | 'jump' | 'drop' | 'pad';

export interface NavNode {
  readonly id: number;
  /** Floor point (feet position) where the standing hull fits. */
  readonly pos: Vector3;
  /** Outgoing link ids (filled by the NavGraph constructor from the link list). */
  readonly links: number[];
  /** Index into `map.pickups` placed at this node, or -1. */
  pickup: number;
  /** Index into `map.spawns` placed at this node, or -1. */
  spawn: number;
  /** Jump pad index whose centre this node is, or -1 (outgoing links: only the pad link). */
  pad: number;
  /** Jump pad index whose landing target this node is, or -1. */
  padTarget: number;
  /** Tactics: bit k set = solid cover within NAV_COVER_RANGE at chest height in direction NAV_DIRS[k]. */
  cover: number;
  /** Tactics: 0..1, mean free sight distance at eye height over the 8 directions / NAV_EXPOSURE_RANGE (1 = wide open). */
  exposure: number;
  /** Tactics / safety: bit k set = the floor falls away (> STEP_HEIGHT, or void) within ~1.5 m in direction NAV_DIRS[k]. */
  ledge: number;
}

export interface NavLink {
  readonly id: number;
  readonly from: number;
  readonly to: number;
  readonly kind: NavLinkKind;
  /** Path cost (§8.1): walk = distance, jump = distance + 1, drop = 0.8 · distance + 0.5, pad = horizontal distance + 1. */
  readonly cost: number;
  /** Jump pad index for 'pad' links, else -1. */
  readonly pad: number;
  /** Straight-line distance between the two node positions. */
  readonly length: number;
  /** Where the link's action happens: jump = take-off point, drop = ledge exit point, pad = pad centre, walk = from pos. */
  readonly action: Vector3;
  /**
   * Horizontal approach speed (m/s) the traversal was validated for: jump = the generation speed, drop = the speed
   * at which a ballistic fall from `action` lands on `to`. Bots should move along jump / drop links with a wish speed
   * of min(speed, own max speed). Infinity for walk and pad links (any speed).
   */
  readonly speed: number;
  /** True when the link came from `map.nav.links`. */
  readonly hint: boolean;
}

/** Generation statistics (set by generateNavGraph; absent on hand-built graphs). */
export interface NavGenStats {
  spacing: number;
  samples: number; // grid samples kept before pruning (specials excluded)
  pruned: number; // nodes removed because they are not in the main strongly connected component
  walk: number;
  drop: number;
  jump: number;
  pad: number;
  hints: number; // hint links added
  jumpSims: number; // simulated jump candidates
  warnings: string[]; // non-fatal problems (failed hints, pads that miss, specials outside the main component)
}

/** The 8 compass directions used by `cover` / `ledge` bits: k · 45°, 0 = +x, 90° = -z (same sense as `ring8`). */
export const NAV_DIRS: readonly (readonly [number, number])[] = [
  [1, 0], [Math.SQRT1_2, -Math.SQRT1_2], [0, -1], [-Math.SQRT1_2, -Math.SQRT1_2],
  [-1, 0], [-Math.SQRT1_2, Math.SQRT1_2], [0, 1], [Math.SQRT1_2, Math.SQRT1_2],
];
export const NAV_COVER_RANGE = 2.0;
export const NAV_EXPOSURE_RANGE = 25;
/** Jump links: press jump within this horizontal distance of `NavLink.action` (or once past it). */
export const JUMP_TAKEOFF_RADIUS = 0.25;

const NEAREST_K = 4; // candidates checked for line of sight in nearest()
const NEAREST_LOS_LIFT = 0.5; // ray from p + lift to node + lift
const NEAREST_UP_WEIGHT = 4; // vertical distance weight for nodes above the query point
const NEAREST_DOWN_WEIGHT = 2; // ... and below it
const COST_CACHE_SLOTS = 8;

export function makeNavNode(id: number, x: number, y: number, z: number): NavNode {
  return { id, pos: new Vector3(x, y, z), links: [], pickup: -1, spawn: -1, pad: -1, padTarget: -1, cover: 0, exposure: 0, ledge: 0 };
}

export function makeNavLink(
  id: number, from: NavNode, to: NavNode, kind: NavLinkKind, cost: number,
  opts: { pad?: number; action?: Vector3; speed?: number; hint?: boolean } = {},
): NavLink {
  return {
    id, from: from.id, to: to.id, kind, cost, pad: opts.pad ?? -1,
    length: from.pos.distanceTo(to.pos),
    action: (opts.action ?? from.pos).clone(),
    speed: opts.speed ?? Infinity,
    hint: opts.hint ?? false,
  };
}

/** §8.1 costs from the node positions. */
export function navLinkCost(kind: NavLinkKind, a: Vector3, b: Vector3): number {
  const d = a.distanceTo(b);
  switch (kind) {
    case 'walk': return d;
    case 'jump': return d + 1;
    case 'drop': return 0.8 * d + 0.5;
    case 'pad': return Math.hypot(b.x - a.x, b.z - a.z) + 1;
  }
}

/**
 * Strongly connected components (iterative Tarjan) of a CSR graph. Writes the component id per node into `out` and
 * returns the number of components. Ids follow Tarjan's completion order (deterministic for a given graph).
 */
export function stronglyConnected(n: number, linkStart: Int32Array, linkTo: Int32Array, out: Int32Array): number {
  const index = new Int32Array(n).fill(-1);
  const low = new Int32Array(n);
  const onStack = new Uint8Array(n);
  const stack = new Int32Array(n);
  const callNode = new Int32Array(n);
  const callEdge = new Int32Array(n);
  let sp = 0, cp = 0, counter = 0, comps = 0;
  for (let root = 0; root < n; root++) {
    if (index[root] !== -1) continue;
    callNode[cp] = root;
    callEdge[cp] = linkStart[root]!;
    cp++;
    index[root] = low[root] = counter++;
    stack[sp++] = root;
    onStack[root] = 1;
    while (cp > 0) {
      const v = callNode[cp - 1]!;
      const e = callEdge[cp - 1]!;
      if (e < linkStart[v + 1]!) {
        callEdge[cp - 1] = e + 1;
        const w = linkTo[e]!;
        if (index[w] === -1) {
          index[w] = low[w] = counter++;
          stack[sp++] = w;
          onStack[w] = 1;
          callNode[cp] = w;
          callEdge[cp] = linkStart[w]!;
          cp++;
        } else if (onStack[w] === 1 && index[w]! < low[v]!) {
          low[v] = index[w]!;
        }
        continue;
      }
      // v finished
      cp--;
      if (cp > 0) {
        const parent = callNode[cp - 1]!;
        if (low[v]! < low[parent]!) low[parent] = low[v]!;
      }
      if (low[v] === index[v]) {
        let w: number;
        do {
          w = stack[--sp]!;
          onStack[w] = 0;
          out[w] = comps;
        } while (w !== v);
        comps++;
      }
    }
  }
  return comps;
}

/**
 * The main component: the one holding the most spawn nodes among components of at least min(n, 8) nodes (a lone
 * broken spawn must not win), ties broken by size; without spawns, the largest component. -1 for an empty graph.
 */
export function pickMainComponent(n: number, comp: Int32Array, compCount: number, isSpawn: (node: number) => boolean): number {
  if (n === 0) return -1;
  const size = new Int32Array(compCount);
  const spawns = new Int32Array(compCount);
  for (let i = 0; i < n; i++) {
    size[comp[i]!]!++;
    if (isSpawn(i)) spawns[comp[i]!]!++;
  }
  const minSize = Math.min(n, 8);
  let best = 0;
  const better = (c: number, b: number): boolean => {
    const bigC = size[c]! >= minSize ? 1 : 0, bigB = size[b]! >= minSize ? 1 : 0;
    if (bigC !== bigB) return bigC > bigB;
    if (spawns[c] !== spawns[b]) return spawns[c]! > spawns[b]!;
    return size[c]! > size[b]!;
  };
  for (let c = 1; c < compCount; c++) if (better(c, best)) best = c;
  return best;
}

export interface NavGraphOptions {
  /** Enables the line-of-sight preference in `nearest()`. */
  col?: CollisionWorld | null;
  /** Nearest-node grid cell size (m), default 2. */
  cellSize?: number;
  /** Lengths of the lookup tables (default: highest index on any node + 1). */
  pickupCount?: number;
  spawnCount?: number;
  padCount?: number;
  stats?: NavGenStats;
}

const _tr = createTrace();
const _a = new Vector3();
const _b = new Vector3();

export class NavGraph implements NavAdjacency {
  readonly nodes: NavNode[];
  readonly links: NavLink[];
  readonly nodeCount: number;
  // CSR adjacency (outgoing links per node, in link-id order).
  readonly linkStart: Int32Array;
  readonly linkTo: Int32Array;
  readonly linkCost: Float64Array;
  readonly linkId: Int32Array;
  readonly posX: Float64Array;
  readonly posY: Float64Array;
  readonly posZ: Float64Array;
  readonly heuristicScale: number;
  /** Strongly connected component per node; `mainScc` see `pickMainComponent` (the arena proper). */
  readonly scc: Int32Array;
  readonly sccCount: number;
  readonly mainScc: number;
  /** Node ids of the main component, ascending (roam targets). */
  readonly mainNodes: Int32Array;
  /** Node id per map pickup / spawn / pad centre / pad landing (-1 if none). */
  readonly pickupNode: Int32Array;
  readonly spawnNode: Int32Array;
  readonly padNode: Int32Array;
  readonly padTargetNode: Int32Array;
  readonly stats: NavGenStats | null;

  private readonly astar: AStar;
  private readonly col: CollisionWorld | null;
  // Nearest-node grid (CSR over XZ cells).
  private readonly gx0: number;
  private readonly gz0: number;
  private readonly cell: number;
  private readonly gnx: number;
  private readonly gnz: number;
  private readonly cellStart: Int32Array;
  private readonly cellItems: Int32Array;
  private readonly candId = new Int32Array(NEAREST_K);
  private readonly candScore = new Float64Array(NEAREST_K);
  // pathCost cache: COST_CACHE_SLOTS single-source Dijkstra tables, LRU.
  private readonly cacheSource: Int32Array;
  private readonly cacheUse: Float64Array;
  private readonly cacheDist: Float64Array[];
  private cacheClock = 0;

  constructor(nodes: NavNode[], links: NavLink[], opts: NavGraphOptions = {}) {
    const n = nodes.length;
    this.nodes = nodes;
    this.links = links;
    this.nodeCount = n;
    this.col = opts.col ?? null;
    this.stats = opts.stats ?? null;
    for (let i = 0; i < n; i++) {
      if (nodes[i]!.id !== i) throw new Error(`NavGraph: node ${i} has id ${nodes[i]!.id}`);
      nodes[i]!.links.length = 0;
    }
    this.posX = new Float64Array(n);
    this.posY = new Float64Array(n);
    this.posZ = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const p = nodes[i]!.pos;
      this.posX[i] = p.x;
      this.posY[i] = p.y;
      this.posZ[i] = p.z;
    }

    // CSR adjacency.
    const counts = new Int32Array(n + 1);
    let hScale = 1;
    for (let i = 0; i < links.length; i++) {
      const l = links[i]!;
      if (l.id !== i) throw new Error(`NavGraph: link ${i} has id ${l.id}`);
      if (!(l.from >= 0 && l.from < n && l.to >= 0 && l.to < n)) throw new Error(`NavGraph: link ${i} has an invalid end`);
      if (!(l.cost > 0)) throw new Error(`NavGraph: link ${i} has cost ${l.cost}`);
      counts[l.from + 1]!++;
      nodes[l.from]!.links.push(i);
      const d = nodes[l.from]!.pos.distanceTo(nodes[l.to]!.pos);
      if (d > 1e-6) hScale = Math.min(hScale, l.cost / d);
    }
    for (let i = 1; i <= n; i++) counts[i]! += counts[i - 1]!;
    this.linkStart = counts;
    this.linkTo = new Int32Array(links.length);
    this.linkCost = new Float64Array(links.length);
    this.linkId = new Int32Array(links.length);
    const fill = counts.slice(0, n);
    for (let i = 0; i < links.length; i++) {
      const l = links[i]!;
      const k = fill[l.from]!++;
      this.linkTo[k] = l.to;
      this.linkCost[k] = l.cost;
      this.linkId[k] = i;
    }
    this.heuristicScale = hScale * (1 - 1e-9);

    // Components.
    this.scc = new Int32Array(n);
    this.sccCount = stronglyConnected(n, this.linkStart, this.linkTo, this.scc);
    const main = pickMainComponent(n, this.scc, this.sccCount, (i) => nodes[i]!.spawn >= 0);
    this.mainScc = main;
    const mainList: number[] = [];
    for (let i = 0; i < n; i++) if (this.scc[i] === main) mainList.push(i);
    this.mainNodes = Int32Array.from(mainList);

    // Lookup tables.
    let maxPickup = -1, maxSpawn = -1, maxPad = -1;
    for (const nd of nodes) {
      maxPickup = Math.max(maxPickup, nd.pickup);
      maxSpawn = Math.max(maxSpawn, nd.spawn);
      maxPad = Math.max(maxPad, nd.pad, nd.padTarget);
    }
    this.pickupNode = new Int32Array(opts.pickupCount ?? maxPickup + 1).fill(-1);
    this.spawnNode = new Int32Array(opts.spawnCount ?? maxSpawn + 1).fill(-1);
    this.padNode = new Int32Array(opts.padCount ?? maxPad + 1).fill(-1);
    this.padTargetNode = new Int32Array(opts.padCount ?? maxPad + 1).fill(-1);
    for (const nd of nodes) {
      if (nd.pickup >= 0 && nd.pickup < this.pickupNode.length) this.pickupNode[nd.pickup] = nd.id;
      if (nd.spawn >= 0 && nd.spawn < this.spawnNode.length) this.spawnNode[nd.spawn] = nd.id;
      if (nd.pad >= 0 && nd.pad < this.padNode.length) this.padNode[nd.pad] = nd.id;
      if (nd.padTarget >= 0 && nd.padTarget < this.padTargetNode.length) this.padTargetNode[nd.padTarget] = nd.id;
    }

    // Nearest-node grid.
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < n; i++) {
      minX = Math.min(minX, this.posX[i]!);
      maxX = Math.max(maxX, this.posX[i]!);
      minZ = Math.min(minZ, this.posZ[i]!);
      maxZ = Math.max(maxZ, this.posZ[i]!);
    }
    if (n === 0) minX = minZ = maxX = maxZ = 0;
    this.cell = Math.max(0.5, opts.cellSize ?? 2);
    this.gx0 = minX;
    this.gz0 = minZ;
    this.gnx = Math.max(1, Math.floor((maxX - minX) / this.cell) + 1);
    this.gnz = Math.max(1, Math.floor((maxZ - minZ) / this.cell) + 1);
    const cc = new Int32Array(this.gnx * this.gnz + 1);
    for (let i = 0; i < n; i++) cc[this.cellOf(this.posX[i]!, this.posZ[i]!) + 1]!++;
    for (let i = 1; i < cc.length; i++) cc[i]! += cc[i - 1]!;
    this.cellStart = cc;
    this.cellItems = new Int32Array(n);
    const cf = cc.slice(0, cc.length - 1);
    for (let i = 0; i < n; i++) this.cellItems[cf[this.cellOf(this.posX[i]!, this.posZ[i]!)]!++] = i;

    this.astar = new AStar(this);
    this.cacheSource = new Int32Array(COST_CACHE_SLOTS).fill(-1);
    this.cacheUse = new Float64Array(COST_CACHE_SLOTS);
    this.cacheDist = [];
    for (let i = 0; i < COST_CACHE_SLOTS; i++) this.cacheDist.push(new Float64Array(n));
  }

  /**
   * Node nearest to the point `p` (typically an actor's feet), or -1 if none lies within `maxDist` (horizontally and
   * vertically). Candidates are ranked by horizontal distance plus weighted height difference (nodes above weigh
   * NEAREST_UP_WEIGHT×, below NEAREST_DOWN_WEIGHT×, so the floor you stand on wins over a catwalk overhead); with a
   * collision world (generated graphs) the best of the top 4 with a clear ray p → node (both +0.5 m) wins, else the
   * best ranked. `checkLos = false` skips the rays (cheapest).
   * Nodes more than `maxUp` above the point do not count.
   */
  nearest(p: Vector3, maxDist = 6, checkLos = true, maxUp = Infinity): number {
    const n = this.nodeCount;
    if (n === 0) return -1;
    const ids = this.candId, scores = this.candScore;
    let count = 0;
    const x0 = this.cellIndexX(p.x - maxDist), x1 = this.cellIndexX(p.x + maxDist);
    const z0 = this.cellIndexZ(p.z - maxDist), z1 = this.cellIndexZ(p.z + maxDist);
    const max2 = maxDist * maxDist;
    for (let cz = z0; cz <= z1; cz++) {
      for (let cx = x0; cx <= x1; cx++) {
        const c = cx + cz * this.gnx;
        for (let k = this.cellStart[c]!, kEnd = this.cellStart[c + 1]!; k < kEnd; k++) {
          const i = this.cellItems[k]!;
          const dx = this.posX[i]! - p.x, dz = this.posZ[i]! - p.z, dy = this.posY[i]! - p.y;
          const h2 = dx * dx + dz * dz;
          if (h2 > max2 || dy * dy > max2 || dy > maxUp) continue;
          const w = dy > 0 ? NEAREST_UP_WEIGHT : NEAREST_DOWN_WEIGHT;
          const s = h2 + dy * dy * w * w;
          if (count === NEAREST_K && s >= scores[NEAREST_K - 1]!) continue;
          // insertion into the sorted top-K (ties: lower id first, ids are visited in a fixed order)
          let j = count < NEAREST_K ? count++ : NEAREST_K - 1;
          while (j > 0 && (scores[j - 1]! > s || (scores[j - 1] === s && ids[j - 1]! > i))) {
            scores[j] = scores[j - 1]!;
            ids[j] = ids[j - 1]!;
            j--;
          }
          scores[j] = s;
          ids[j] = i;
        }
      }
    }
    if (count === 0) return -1;
    const col = this.col;
    if (col === null || !checkLos) return ids[0]!;
    _a.set(p.x, p.y + NEAREST_LOS_LIFT, p.z);
    for (let j = 0; j < count; j++) {
      const i = ids[j]!;
      _b.set(this.posX[i]!, this.posY[i]! + NEAREST_LOS_LIFT, this.posZ[i]!);
      col.traceRay(_a, _b, _tr);
      if (_tr.startSolid || _tr.fraction >= 1) return i;
    }
    return ids[0]!;
  }

  /** A* path start..goal into `out` (node ids; `outLinks` gets the link ids in between). False if unreachable / capped. */
  findPath(start: number, goal: number, out: number[], outLinks?: number[]): boolean {
    return this.astar.search(start, goal, out, outLinks) >= 0;
  }

  /** A* with the cost returned (-1 if unreachable / capped). Same buffers contract as `findPath`. */
  searchPath(start: number, goal: number, out: number[], outLinks?: number[]): number {
    return this.astar.search(start, goal, out, outLinks);
  }

  /** Expansions used by the last findPath / searchPath. */
  get lastExpansions(): number {
    return this.astar.lastExpansions;
  }

  /** A* expansion cap (default ASTAR_MAX_EXPANSIONS). */
  get maxExpansions(): number {
    return this.astar.maxExpansions;
  }

  set maxExpansions(v: number) {
    this.astar.maxExpansions = v;
  }

  /**
   * Cheapest path cost start → goal, Infinity if unreachable. Backed by a full single-source Dijkstra table per start
   * node, cached (8 most recently used starts): scoring many goals from the same start costs one search.
   */
  pathCost(start: number, goal: number): number {
    if (!(goal >= 0 && goal < this.nodeCount)) return Infinity;
    const d = this.costsFrom(start);
    return d[goal]!;
  }

  /**
   * Cheapest cost from `start` to every node (Infinity = unreachable; all Infinity for an invalid start). The returned
   * array is a cache slot: read it right away, it is overwritten once 8 other starts have been queried.
   */
  costsFrom(start: number): Float64Array {
    this.cacheClock++;
    let slot = -1;
    let oldest = 0;
    for (let i = 0; i < COST_CACHE_SLOTS; i++) {
      if (this.cacheSource[i] === start) {
        slot = i;
        break;
      }
      if (this.cacheUse[i]! < this.cacheUse[oldest]!) oldest = i;
    }
    if (slot < 0) {
      slot = oldest;
      this.cacheSource[slot] = start;
      this.astar.dijkstra(start, this.cacheDist[slot]!);
    }
    this.cacheUse[slot] = this.cacheClock;
    return this.cacheDist[slot]!;
  }

  /** Cheapest link id from → to, or -1. */
  linkBetween(from: number, to: number): number {
    if (!(from >= 0 && from < this.nodeCount)) return -1;
    let best = -1, bestCost = Infinity;
    for (let k = this.linkStart[from]!, kEnd = this.linkStart[from + 1]!; k < kEnd; k++) {
      if (this.linkTo[k] === to && this.linkCost[k]! < bestCost) {
        bestCost = this.linkCost[k]!;
        best = this.linkId[k]!;
      }
    }
    return best;
  }

  /** Both nodes are mutually reachable. */
  sameComponent(a: number, b: number): boolean {
    return a >= 0 && b >= 0 && a < this.nodeCount && b < this.nodeCount && this.scc[a] === this.scc[b];
  }

  /** The node belongs to the main component (reachable from and back to the spawns). */
  inMain(id: number): boolean {
    return id >= 0 && id < this.nodeCount && this.scc[id] === this.mainScc;
  }

  // -------------------------------------------------------------------------------------------------------------

  private cellIndexX(x: number): number {
    const i = Math.floor((x - this.gx0) / this.cell);
    return i < 0 ? 0 : i >= this.gnx ? this.gnx - 1 : i;
  }

  private cellIndexZ(z: number): number {
    const i = Math.floor((z - this.gz0) / this.cell);
    return i < 0 ? 0 : i >= this.gnz ? this.gnz - 1 : i;
  }

  private cellOf(x: number, z: number): number {
    return this.cellIndexX(x) + this.cellIndexZ(z) * this.gnx;
  }
}

const KIND_COLOR: Record<NavLinkKind, readonly [number, number, number]> = {
  walk: [0.2, 1, 0.35],
  drop: [1, 0.85, 0.2],
  jump: [0.2, 0.85, 1],
  pad: [1, 0.3, 1],
};

/**
 * Debug line segments (for `DebugDraw`, one LineSegments): 6 floats per link (from xyz, to xyz), lifted `lift` m above
 * the floor points. Pair with `navDebugColors` (same vertex order).
 */
export function navDebugLines(graph: NavGraph, lift = 0.15): Float32Array {
  const out = new Float32Array(graph.links.length * 6);
  let o = 0;
  for (const l of graph.links) {
    const a = graph.nodes[l.from]!.pos, b = graph.nodes[l.to]!.pos;
    out[o++] = a.x; out[o++] = a.y + lift; out[o++] = a.z;
    out[o++] = b.x; out[o++] = b.y + lift; out[o++] = b.z;
  }
  return out;
}

/** Per-vertex RGB for `navDebugLines`: walk green, drop amber, jump cyan, pad magenta; the `to` end is dimmed (direction). */
export function navDebugColors(graph: NavGraph): Float32Array {
  const out = new Float32Array(graph.links.length * 6);
  let o = 0;
  for (const l of graph.links) {
    const c = KIND_COLOR[l.kind];
    out[o++] = c[0]; out[o++] = c[1]; out[o++] = c[2];
    out[o++] = c[0] * 0.35; out[o++] = c[1] * 0.35; out[o++] = c[2] * 0.35;
  }
  return out;
}
