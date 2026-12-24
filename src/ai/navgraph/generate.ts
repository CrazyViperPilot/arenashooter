// Navigation graph generation (ARCHITECTURE §8.1). Runs once per match load; allocations are fine here, but the
// collision queries reuse module-level scratch objects. Deterministic: fixed iteration orders, no randomness.
//
// Pipeline:
//  1. Special nodes: spawns, pickups, pad centres, pad targets (dropped to the floor; nudged if the hull does not fit),
//     then the endpoints of `map.nav.links` hints.
//  2. Grid samples on the top faces of every visible colliding prim (box / obb / cylinder tops, walkable ramp and stair
//     slopes), `spacing` apart, inset 0.4 m from the prim's edges, dropped to the floor with a hull trace; kept if the
//     standing hull fits (nudged up to 0.5 m otherwise), the floor is walkable, and the point is outside `nav.exclude`
//     boxes and jump-pad trigger zones. Samples closer than 0.8 m to an existing node are merged into it.
//     Without an explicit spacing the spacing grows until the node count is ≤ NODE_SOFT_MAX.
//  3. Links between nodes within 1.5 × spacing horizontally:
//     walk (both ways): hull trace raised by STEP_HEIGHT + ground probes every 0.5 m (continuous walkable floor, no step
//       > STEP_HEIGHT); skipped probes when both nodes stand on the same brush (convex top face).
//     drop (one way, 0.45 < Δy ≤ 8 m, horizontal ≤ max(4 m, link radius)): clear horizontal hull trace at the upper height, a ground
//       profile upper → (void) → lower without intermediate floors, and any void gap crossable at the generation speed.
//     jump (one way, Δy ≤ 0.75 m, gap ≤ 2.5 m): clear hull trace at the jump height, then a `moveActor` simulation of
//       the documented traversal (walk toward `to`, jump at the take-off point, steer toward `to`).
//     pad: simulated launch from the pad centre; links to the landing node (or the node nearest the landing point).
//     hints from `map.nav.links` are validated the same way (no distance limits); failures go to `stats.warnings`.
//     Links never cross a jump-pad trigger unless they end on that pad's node; pad nodes only have their pad link.
//  4. Nodes outside the main strongly connected component (see pickMainComponent) are pruned, except
//     special nodes (those are reported in warnings).
//  5. Tactical hints per node: cover mask, exposure, ledge mask (see NavNode).
import { Vector3 } from 'three';
import {
  HULL_HALF_WIDTH, HULL_HEIGHT, JUMP_VELOCITY, MIN_WALK_NORMAL_Y, MOVE_SPEED, SIM_DT, STEP_HEIGHT,
} from '../../config/constants';
import { DEFAULT_MATCH, validateMatchConfig } from '../../config/match';
import type { VariantId } from '../../config/variants';
import { yawOf } from '../../core/math';
import type { MapDef, Prim } from '../../maps/MapDef';
import type { Actor } from '../../sim/Actor';
import { clearEdges } from '../../sim/ActorCommand';
import type { CollisionWorld } from '../../sim/collision/CollisionWorld';
import { createTrace } from '../../sim/collision/trace';
import { updateJumpPads } from '../../sim/jumpPads';
import { moveActor } from '../../sim/movement';
import { World } from '../../sim/World';
import {
  NAV_COVER_RANGE, NAV_DIRS, NAV_EXPOSURE_RANGE, NavGraph, makeNavLink, makeNavNode, navLinkCost, pickMainComponent,
  stronglyConnected,
  type NavGenStats, type NavLink, type NavLinkKind, type NavNode,
} from './NavGraph';

export const NAV_DEFAULT_SPACING = 2.0;
export const NAV_INSET = 0.4;
export const NAV_MERGE_DIST = 0.8;
export const NAV_LINK_RADIUS_FACTOR = 1.5;
export const NAV_MAX_DROP = 8;
/**
 * Drop candidates reach farther than walk links (§8.1 says 3 m): with a 2 m grid the first floor node beyond a ledge
 * is often too close to it (see DROP_MIN_OVERHANG) and the next one is up to ~3.5 m from the ledge node.
 */
export const NAV_MAX_DROP_HORIZONTAL = 4;
export const NAV_MAX_JUMP_RISE = 0.75;
/** With less gravity a jump reaches higher: up to this far below its apex (m). */
const JUMP_RISE_MARGIN = 0.1;
export const NAV_MAX_JUMP_GAP = 2.5;
/** Default validation speed: the slowest bot (comfort move speed × easy moveSpeedScale 0.85, §8.6). */
export const NAV_SAFE_SPEED = MOVE_SPEED.comfort * 0.85;
/** Without an explicit spacing, spacing grows until the node count is at most this (§8.1 target 150–400). */
export const NODE_SOFT_MAX = 420;

export interface NavGenOptions {
  /** Horizontal speed (m/s) that drop gaps and jumps are validated for. Default NAV_SAFE_SPEED. */
  moveSpeed?: number;
  /** Match variant whose gravity the drops, jumps and pads are validated for. Default 'classic'. */
  variant?: VariantId;
  /** Overrides `map.nav.spacing` (disables auto spacing). */
  spacing?: number;
  /** Auto-spacing node limit (default NODE_SOFT_MAX). */
  maxNodes?: number;
}

const HALF_Y = HULL_HEIGHT / 2;
const HULL = new Vector3(HULL_HALF_WIDTH, HALF_Y, HULL_HALF_WIDTH);
const PROBE_HALF_Y = 0.05;
const PROBE = new Vector3(0.15, PROBE_HALF_Y, 0.15); // walk ground probe (stricter than the hull)
const WALK_PROBE_STEP = 0.5;
const DROP_PROBE_STEP = 0.25;
const DROP_MIN_OVERHANG = 0.5; // `to` must lie this far (horizontally) beyond the last supported probe
// Recommended drop approach speed is never below this (m/s): with FRICTION 20, analog wish speeds ≤ 1 m/s settle at
// about half (INTEGRATION_NOTES, M1 review), so slower requests would stall at the ledge.
const DROP_MIN_SPEED = 1.8;
const SAMPLE_LIFT = 0.1; // hull starts this far above the surface when dropping a sample
const SAMPLE_DROP = 0.6;
const SPECIAL_LIFT = 0.3;
const SPECIAL_DROP = 1.2;
const NUDGES: readonly (readonly [number, number])[] = (() => {
  const out: [number, number][] = [[0, 0]];
  for (const r of [0.25, 0.5]) for (const [dx, dz] of NAV_DIRS) out.push([dx * r, dz * r]);
  return out;
})();
const PAD_ZONE_MARGIN = 0.35; // samples this far outside a pad's trigger radius are still removed
const PAD_LINK_MARGIN = 0.1;
const SPECIAL_MERGE_DIST = 0.5;
const HINT_SNAP_DIST = 1.2;
const JUMP_SIM_TICKS = 120;
const JUMP_RUNUP = 0.8;
const JUMP_LAND_V = 0.3; // first touchdown must be this close to b's height
const JUMP_ARRIVE = 0.5; // ... and the actor must then reach b (walking, grounded) this close
const PAD_SIM_TICKS = 300;
const PAD_LAND_H = 1.0;
const PAD_LAND_V = 0.5;
const CHEST = 1.1;
const EYE = 1.6;
const LEDGE_PROBE = 1.5;

const _tr = createTrace();
const _s = new Vector3();
const _e = new Vector3();

// ---------------------------------------------------------------------------------------------------------------
// Collision helpers (feet coordinates)

/** Hull from feet (x, y0, z) straight down to y1: feet height of a walkable hit, else NaN. `_hitBrush` = hit brush. */
let _hitBrush = -1;
function hullDown(col: CollisionWorld, x: number, y0: number, z: number, y1: number): number {
  _s.set(x, y0 + HALF_Y, z);
  _e.set(x, y1 + HALF_Y, z);
  col.traceBox(_s, _e, HULL, _tr);
  if (_tr.startSolid || _tr.fraction >= 1 || _tr.normal.y < MIN_WALK_NORMAL_Y) return NaN;
  _hitBrush = _tr.brush;
  return _tr.endPos.y - HALF_Y;
}

/** Hull sweep between two feet positions is free (no start-solid, no hit). */
function hullClear(col: CollisionWorld, ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
  _s.set(ax, ay + HALF_Y, az);
  _e.set(bx, by + HALF_Y, bz);
  col.traceBox(_s, _e, HULL, _tr);
  return !_tr.startSolid && _tr.fraction >= 1;
}

/** Hull at feet position overlaps solid. */
function hullBlocked(col: CollisionWorld, x: number, y: number, z: number): boolean {
  _s.set(x, y + HALF_Y, z);
  return col.testBox(_s, HULL);
}

/** Result codes of the down probes besides a floor height. */
const SOLID = Infinity;

/** Small walk probe from y0 down to y1 at (x, z): walkable floor height, NaN for none, SOLID if it starts in solid. */
function probeDown(col: CollisionWorld, x: number, y0: number, z: number, y1: number): number {
  _s.set(x, y0 + PROBE_HALF_Y, z);
  _e.set(x, y1 + PROBE_HALF_Y, z);
  col.traceBox(_s, _e, PROBE, _tr);
  if (_tr.startSolid) return SOLID;
  if (_tr.fraction >= 1 || _tr.normal.y < MIN_WALK_NORMAL_Y) return NaN;
  return _tr.endPos.y - PROBE_HALF_Y;
}

/** Full-hull down probe: floor height (any slope), NaN for none, SOLID if it starts in solid. */
function hullProbe(col: CollisionWorld, x: number, y0: number, z: number, y1: number): number {
  _s.set(x, y0 + HALF_Y, z);
  _e.set(x, y1 + HALF_Y, z);
  col.traceBox(_s, _e, HULL, _tr);
  if (_tr.startSolid) return SOLID;
  if (_tr.fraction >= 1) return NaN;
  return _tr.endPos.y - HALF_Y;
}

function rayHits(col: CollisionWorld, ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
  _s.set(ax, ay, az);
  _e.set(bx, by, bz);
  col.traceRay(_s, _e, _tr);
  if (_tr.startSolid) return 0;
  return _tr.fraction;
}

// ---------------------------------------------------------------------------------------------------------------
// Raw nodes during generation

interface RawNode {
  x: number; y: number; z: number;
  brush: number; // ground brush (-1 unknown)
  pickup: number; spawn: number; pad: number; padTarget: number;
  special: boolean;
}

interface Ctx {
  map: MapDef;
  col: CollisionWorld;
  spacing: number;
  speed: number;
  variant: VariantId;
  nodes: RawNode[];
  warnings: string[];
  hintIndex: number[]; // node index of each hint endpoint: [from0, to0, from1, to1, ...]
}

function rawNode(x: number, y: number, z: number, brush: number, special: boolean): RawNode {
  return { x, y, z, brush, pickup: -1, spawn: -1, pad: -1, padTarget: -1, special };
}

/** Drops (x, z) from `top` to a floor where the hull fits, trying small nudges. */
function placeOnFloor(col: CollisionWorld, x: number, top: number, z: number, drop: number): RawNode | null {
  for (const [dx, dz] of NUDGES) {
    const y = hullDown(col, x + dx, top, z + dz, top - drop);
    if (!Number.isNaN(y)) return rawNode(x + dx, y, z + dz, _hitBrush, false);
  }
  return null;
}

function inExclude(map: MapDef, x: number, y: number, z: number): boolean {
  const ex = map.nav?.exclude;
  if (ex === undefined) return false;
  for (const b of ex) {
    if (x >= b.min[0] && x <= b.max[0] && y >= b.min[1] && y <= b.max[1] && z >= b.min[2] && z <= b.max[2]) return true;
  }
  return false;
}

function inPadZone(map: MapDef, x: number, y: number, z: number, margin: number): boolean {
  for (const p of map.jumpPads) {
    const dy = y - p.pos[1];
    if (dy < -0.5 || dy > 1.0) continue;
    const r = p.radius + margin;
    if ((x - p.pos[0]) ** 2 + (z - p.pos[2]) ** 2 < r * r) return true;
  }
  return false;
}

/** The horizontal segment a → b passes through a pad trigger whose pad is not `allowPad`. */
function crossesPad(map: MapDef, a: RawNode, b: RawNode, allowPad: number): boolean {
  const pads = map.jumpPads;
  for (let i = 0; i < pads.length; i++) {
    if (i === allowPad) continue;
    const p = pads[i]!;
    const lo = Math.min(a.y, b.y) - 0.5, hi = Math.max(a.y, b.y) + 0.5;
    if (p.pos[1] < lo || p.pos[1] > hi) continue;
    const dx = b.x - a.x, dz = b.z - a.z;
    const len2 = dx * dx + dz * dz;
    let t = len2 > 1e-12 ? ((p.pos[0] - a.x) * dx + (p.pos[2] - a.z) * dz) / len2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = a.x + dx * t - p.pos[0], qz = a.z + dz * t - p.pos[2];
    const r = p.radius + PAD_LINK_MARGIN;
    if (qx * qx + qz * qz < r * r) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------------------------------------------
// 1. Special nodes

function addSpecial(ctx: Ctx, x: number, y: number, z: number, label: string): RawNode {
  const { col, nodes } = ctx;
  let n = placeOnFloor(col, x, y + SPECIAL_LIFT, z, SPECIAL_DROP);
  if (n === null) {
    ctx.warnings.push(`${label} at (${x}, ${y}, ${z}): no floor where the hull fits; node placed as given`);
    n = rawNode(x, y, z, -1, true);
  }
  n.special = true;
  nodes.push(n);
  return n;
}

/** Existing special node within SPECIAL_MERGE_DIST whose `field` is still free, else a new one. */
function specialAt(ctx: Ctx, x: number, y: number, z: number, field: 'pickup' | 'spawn' | 'pad' | 'padTarget', label: string): RawNode {
  for (const n of ctx.nodes) {
    if (!n.special || n.pad >= 0 || n[field] !== -1) continue;
    if ((n.x - x) ** 2 + (n.y - y) ** 2 + (n.z - z) ** 2 < SPECIAL_MERGE_DIST * SPECIAL_MERGE_DIST) return n;
  }
  return addSpecial(ctx, x, y, z, label);
}

function addSpecials(ctx: Ctx): void {
  const map = ctx.map;
  map.jumpPads.forEach((p, i) => {
    // Pad centre: exactly on the pad (inside the trigger), not nudged.
    const y = hullDown(ctx.col, p.pos[0], p.pos[1] + SPECIAL_LIFT, p.pos[2], p.pos[1] - SPECIAL_DROP);
    const n = Number.isNaN(y) ? rawNode(p.pos[0], p.pos[1], p.pos[2], -1, true) : rawNode(p.pos[0], y, p.pos[2], _hitBrush, true);
    if (Number.isNaN(y)) ctx.warnings.push(`jump pad ${i}: hull does not fit on the pad centre`);
    n.pad = i;
    ctx.nodes.push(n);
  });
  map.jumpPads.forEach((p, i) => {
    specialAt(ctx, p.target[0], p.target[1], p.target[2], 'padTarget', `jump pad ${i} target`).padTarget = i;
  });
  map.spawns.forEach((s, i) => {
    specialAt(ctx, s.pos[0], s.pos[1], s.pos[2], 'spawn', `spawn ${i}`).spawn = i;
  });
  map.pickups.forEach((s, i) => {
    specialAt(ctx, s.pos[0], s.pos[1], s.pos[2], 'pickup', `pickup ${i} (${s.kind})`).pickup = i;
  });
}

/** Node index for a hint endpoint: an existing node within HINT_SNAP_DIST, else a new special node. */
function hintNode(ctx: Ctx, p: readonly [number, number, number], label: string): number {
  let best = -1, bestD = HINT_SNAP_DIST * HINT_SNAP_DIST;
  ctx.nodes.forEach((n, i) => {
    const d = (n.x - p[0]) ** 2 + (n.y - p[1]) ** 2 + (n.z - p[2]) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  if (best >= 0) return best;
  addSpecial(ctx, p[0], p[1], p[2], label);
  return ctx.nodes.length - 1;
}

// ---------------------------------------------------------------------------------------------------------------
// 2. Surface samples

/** Sample coordinates along one axis: centred grid `spacing` apart, `inset` from both ends. */
function axisSamples(lo: number, hi: number, spacing: number, out: number[]): void {
  out.length = 0;
  const w = hi - lo;
  const usable = w - 2 * NAV_INSET;
  if (usable < 0) {
    if (w >= 2 * HULL_HALF_WIDTH) out.push((lo + hi) / 2);
    return;
  }
  const n = Math.floor(usable / spacing + 1e-9) + 1;
  const start = lo + NAV_INSET + (usable - (n - 1) * spacing) / 2;
  for (let i = 0; i < n; i++) out.push(start + i * spacing);
}

const _us: number[] = [];
const _vs: number[] = [];

/** Calls `emit(x, surfaceY, z, lift)` for every sample on the prim's walkable top. */
function primSamples(p: Prim, spacing: number, emit: (x: number, y: number, z: number, lift: number) => void): void {
  switch (p.kind) {
    case 'box': {
      axisSamples(p.min[0], p.max[0], spacing, _us);
      axisSamples(p.min[2], p.max[2], spacing, _vs);
      for (const z of _vs) for (const x of _us) emit(x, p.max[1], z, 0);
      return;
    }
    case 'ramp':
    case 'stairs': {
      const h = p.max[1] - p.min[1];
      const alongX = p.up === '+x' || p.up === '-x';
      const run = alongX ? p.max[0] - p.min[0] : p.max[2] - p.min[2];
      if (!(run > 0) || run / Math.hypot(run, h) < MIN_WALK_NORMAL_Y) return;
      const tan = h / run;
      axisSamples(p.min[0], p.max[0], spacing, _us);
      axisSamples(p.min[2], p.max[2], spacing, _vs);
      for (const z of _vs) {
        for (const x of _us) {
          const t = p.up === '+x' ? (x - p.min[0]) / run
            : p.up === '-x' ? (p.max[0] - x) / run
              : p.up === '+z' ? (z - p.min[2]) / run
                : (p.max[2] - z) / run;
          emit(x, p.min[1] + h * t, z, HULL_HALF_WIDTH * tan);
        }
      }
      return;
    }
    case 'cylinder': {
      const r = p.radius;
      axisSamples(p.base[0] - r, p.base[0] + r, spacing, _us);
      axisSamples(p.base[2] - r, p.base[2] + r, spacing, _vs);
      const lim = Math.max(r - NAV_INSET, 0);
      for (const z of _vs) {
        for (const x of _us) {
          if (Math.hypot(x - p.base[0], z - p.base[2]) <= lim + 1e-9) emit(x, p.base[1] + p.height, z, 0);
        }
      }
      return;
    }
    case 'obb': {
      const t = (p.yawDeg * Math.PI) / 180;
      const c = Math.cos(t), s = Math.sin(t);
      axisSamples(-p.half[0], p.half[0], spacing, _us);
      axisSamples(-p.half[2], p.half[2], spacing, _vs);
      for (const v of _vs) for (const u of _us) emit(p.center[0] + c * u + s * v, p.center[1] + p.half[1], p.center[2] - s * u + c * v, 0);
      return;
    }
    case 'prism': {
      // Every face that is flat enough to walk on: a level top or a sloping plate.
      const n = p.a.length;
      const faces = [p.a, p.b, ...p.a.map((v, i) => [v, p.a[(i + 1) % n]!, p.b[(i + 1) % n]!, p.b[i]!])];
      const midY = [...p.a, ...p.b].reduce((s, v) => s + v[1], 0) / (2 * n);
      for (const f of faces) {
        const o = f[0]!;
        // Newell's normal is stable when an edge has shrunk to a point.
        let nx = 0, ny = 0, nz = 0;
        f.forEach((v, i) => {
          const w = f[(i + 1) % f.length]!;
          nx += (v[1] - w[1]) * (v[2] + w[2]); ny += (v[2] - w[2]) * (v[0] + w[0]); nz += (v[0] - w[0]) * (v[1] + w[1]);
        });
        const len = Math.hypot(nx, ny, nz);
        if (len < 1e-9 || Math.abs(ny) / len < MIN_WALK_NORMAL_Y || f.reduce((s, v) => s + v[1], 0) / f.length <= midY) continue;
        const cx = f.reduce((s, v) => s + v[0], 0) / f.length, cz = f.reduce((s, v) => s + v[2], 0) / f.length;
        axisSamples(Math.min(...f.map((v) => v[0])), Math.max(...f.map((v) => v[0])), spacing, _us);
        axisSamples(Math.min(...f.map((v) => v[2])), Math.max(...f.map((v) => v[2])), spacing, _vs);
        for (const z of _vs) for (const x of _us) {
          const inside = f.every((a, i) => {
            const b = f[(i + 1) % f.length]!, dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz);
            if (l < 1e-6) return true;
            const side = (dx * (cz - a[2]) - dz * (cx - a[0])) / l;
            return ((dx * (z - a[2]) - dz * (x - a[0])) / l) * Math.sign(side) >= Math.min(NAV_INSET, Math.abs(side)) - 1e-9;
          });
          if (inside) emit(x, o[1] - (nx * (x - o[0]) + nz * (z - o[2])) / ny, z, (HULL_HALF_WIDTH * (Math.abs(nx) + Math.abs(nz))) / Math.abs(ny));
        }
      }
      return;
    }
  }
}

/** Merge grid over XZ (cell = merge distance) for the 0.8 m duplicate test. */
class MergeGrid {
  private readonly cells = new Map<number, number[]>();
  constructor(private readonly nodes: RawNode[]) {}
  private key(ix: number, iz: number): number {
    return (ix + 4096) * 8192 + (iz + 4096);
  }
  add(i: number): void {
    const n = this.nodes[i]!;
    const k = this.key(Math.floor(n.x / NAV_MERGE_DIST), Math.floor(n.z / NAV_MERGE_DIST));
    let list = this.cells.get(k);
    if (list === undefined) this.cells.set(k, (list = []));
    list.push(i);
  }
  near(x: number, y: number, z: number): boolean {
    const ix = Math.floor(x / NAV_MERGE_DIST), iz = Math.floor(z / NAV_MERGE_DIST);
    const r2 = NAV_MERGE_DIST * NAV_MERGE_DIST;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = this.cells.get(this.key(ix + dx, iz + dz));
        if (list === undefined) continue;
        for (const i of list) {
          const n = this.nodes[i]!;
          if ((n.x - x) ** 2 + (n.y - y) ** 2 + (n.z - z) ** 2 < r2) return true;
        }
      }
    }
    return false;
  }
}

/** Appends merged surface samples to ctx.nodes; returns how many were kept. */
function addSamples(ctx: Ctx): number {
  const { map, col, nodes, spacing } = ctx;
  const grid = new MergeGrid(nodes);
  for (let i = 0; i < nodes.length; i++) grid.add(i);
  let kept = 0;
  for (const p of map.prims) {
    if (p.collide === false || p.visible === false) continue;
    primSamples(p, spacing, (x, y, z, lift) => {
      const n = placeOnFloor(col, x, y + SAMPLE_LIFT + lift, z, SAMPLE_DROP + lift);
      if (n === null) return;
      if (n.y < map.killY + 0.5 || inExclude(map, n.x, n.y, n.z) || inPadZone(map, n.x, n.y, n.z, PAD_ZONE_MARGIN)) return;
      if (grid.near(n.x, n.y, n.z)) return;
      nodes.push(n);
      grid.add(nodes.length - 1);
      kept++;
    });
  }
  return kept;
}

// ---------------------------------------------------------------------------------------------------------------
// 3. Link tests

/**
 * Walkable straight segment (symmetric). Every WALK_PROBE_STEP: the full hull's support height (the highest floor
 * under the footprint, which is what step-up has to clear) changes by ≤ STEP_HEIGHT, and a narrow probe finds
 * walkable floor under the centre (no gaps the hull would merely straddle).
 */
function walkable(col: CollisionWorld, a: RawNode, b: RawNode): boolean {
  if (!hullClear(col, a.x, a.y + STEP_HEIGHT, a.z, b.x, b.y + STEP_HEIGHT, b.z)) return false;
  if (a.brush >= 0 && a.brush === b.brush) return true; // same convex top face: the floor is continuous
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const steps = Math.max(1, Math.ceil(len / WALK_PROBE_STEP));
  let prev = a.y;
  for (let k = 1; k < steps; k++) {
    const t = k / steps;
    const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t;
    const top = y + STEP_HEIGHT + 0.05, bottom = y - STEP_HEIGHT - 0.05;
    const h = hullProbe(col, x, top, z, bottom);
    if (Number.isNaN(h) || h === SOLID || Math.abs(h - prev) > STEP_HEIGHT) return false;
    const c = probeDown(col, x, top, z, bottom);
    if (Number.isNaN(c) || c === SOLID) return false;
    prev = h;
  }
  return Math.abs(b.y - prev) <= STEP_HEIGHT;
}

interface DropResult { ok: boolean; gapTooWide: boolean; leaveX: number; leaveZ: number; speed: number }
const _drop: DropResult = { ok: false, gapTooWide: false, leaveX: 0, leaveZ: 0, speed: 0 };

/** One-way drop a → b (a above b). */
function dropTest(col: CollisionWorld, a: RawNode, b: RawNode, speed: number, gravity: number, maxHorizontal: number): DropResult {
  const r = _drop;
  r.ok = false;
  r.gapTooWide = false;
  const dy = a.y - b.y;
  const dx = b.x - a.x, dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  if (!(dy > STEP_HEIGHT && dy <= NAV_MAX_DROP) || len > maxHorizontal) return r;
  const top = a.y + 0.05;
  if (!hullClear(col, a.x, top, a.z, b.x, top, b.z)) return r;
  const steps = Math.max(1, Math.ceil(len / DROP_PROBE_STEP));
  let phase = 0; // 0 upper, 1 void, 2 lower
  let leave = 0, land = -1;
  for (let k = 1; k <= steps; k++) {
    const t = k / steps;
    const x = a.x + dx * t, z = a.z + dz * t;
    const g = hullProbe(col, x, top, z, b.y - 0.2);
    if (g === SOLID) return r;
    let cls: number;
    if (Number.isNaN(g)) cls = 1;
    else if (g >= a.y - STEP_HEIGHT) cls = 0;
    else if (Math.abs(g - b.y) <= STEP_HEIGHT) cls = 2;
    else return r; // an intermediate floor would catch the fall
    if (cls < phase) return r; // back up to the ledge or into a void after landing
    if (cls === 0) leave = t * len;
    if (cls === 2 && land < 0) land = t * len;
    phase = cls;
  }
  if (phase !== 2 || land < 0) return r;
  const endY = hullProbe(col, b.x, top, b.z, b.y - 0.2);
  if (Number.isNaN(endY) || endY === SOLID || Math.abs(endY - b.y) > 0.25) return r;
  if (len - leave < DROP_MIN_OVERHANG) return r; // `to` too close to the ledge: walking to it would not fall off
  const flight = land - leave;
  const reach = speed * Math.sqrt((2 * dy) / gravity);
  if (flight > DROP_PROBE_STEP + 1e-6 && flight > reach - 0.1) {
    r.gapTooWide = true;
    return r;
  }
  r.ok = true;
  r.leaveX = a.x + (dx / Math.max(len, 1e-9)) * leave;
  r.leaveZ = a.z + (dz / Math.max(len, 1e-9)) * leave;
  // Horizontal speed at which a ballistic fall from the ledge lands on `to` (never slower than the gap needs).
  const tFall = Math.sqrt((2 * dy) / gravity);
  // Capped at the generation speed: a faster ideal speed just lands short of `to` on the same lower floor.
  const ledgeSpeed = Math.max(DROP_MIN_SPEED, Math.min(speed, (len - leave) / tFall));
  // At the minimum speed the fall may carry past `to`: the lower floor must continue to that landing point.
  const landAt = leave + ledgeSpeed * tFall + HULL_HALF_WIDTH;
  if (landAt > len + 0.1) {
    const g = hullProbe(col, a.x + (dx / len) * landAt, top, a.z + (dz / len) * landAt, b.y - 0.2);
    if (Number.isNaN(g) || g === SOLID || Math.abs(g - b.y) > STEP_HEIGHT) {
      r.ok = false;
      return r;
    }
  }
  r.speed = ledgeSpeed;
  return r;
}

/** Movement simulator: one bot actor in a private World (no events kept). */
class MoveSim {
  readonly world: World;
  readonly actor: Actor;
  constructor(map: MapDef, col: CollisionWorld, speed: number, variant: VariantId) {
    const config = validateMatchConfig({ ...DEFAULT_MATCH, mapId: map.id, botCount: 0, dummies: 0, spectate: true, moveSpeed: 'standard', variant });
    this.world = new World(map, col, config);
    this.world.match.phase = 'playing';
    this.actor = this.world.addActor('bot', 'navsim', 0);
    this.actor.alive = true;
    this.actor.moveSpeedScale = speed / this.world.moveSpeed;
  }
  reset(x: number, y: number, z: number, vx: number, vz: number): void {
    const a = this.actor;
    a.pos.set(x, y, z);
    a.prevPos.copy(a.pos);
    a.lastFreePos.copy(a.pos);
    a.vel.set(vx, 0, vz);
    a.grounded = true;
    a.groundNormal.set(0, 1, 0);
    a.lastGroundedTime = this.world.time;
    a.jumpBufferUntil = -1;
    a.padLockUntil = -1;
    a.padCooldownUntil = -1;
    a.takeoffSpeed = 0;
    a.alive = true;
    const c = a.cmd;
    c.moveForward = 0;
    c.moveRight = 0;
    c.jumpHeld = false;
    clearEdges(c);
  }
  tick(): void {
    const w = this.world;
    w.tick++;
    w.time = w.tick * SIM_DT;
    moveActor(w, this.actor);
    updateJumpPads(w);
    w.events.length = 0;
    clearEdges(this.actor.cmd);
  }
}

/**
 * Jump a → b: returns the take-off distance along a → b (horizontal, from a) on success, else -1.
 * Only called when walking failed.
 */
function jumpTest(col: CollisionWorld, sim: MoveSim, a: RawNode, b: RawNode, maxHorizontal: number, stats: NavGenStats): number {
  const rise = b.y - a.y;
  const apex = JUMP_VELOCITY * JUMP_VELOCITY / (2 * sim.world.gravity);
  if (rise > Math.max(NAV_MAX_JUMP_RISE, apex - JUMP_RISE_MARGIN) || rise < -NAV_MAX_DROP) return -1;
  const dx = b.x - a.x, dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  if (len > maxHorizontal || len < 0.3) return -1;
  const ux = dx / len, uz = dz / len;
  const h = Math.min(Math.max(a.y, b.y) + 0.05, a.y + apex);
  if (!hullClear(col, a.x, a.y + 0.02, a.z, a.x, a.y + apex, a.z)) return -1; // head room at take-off
  if (!hullClear(col, a.x, h, a.z, b.x, h, b.z)) return -1;
  // Find where the a-level floor ends along the segment (a face, or no support): the edge.
  let edge = 0;
  const steps = Math.max(1, Math.ceil(len / DROP_PROBE_STEP));
  for (let k = 1; k <= steps; k++) {
    const s = (k / steps) * len;
    const x = a.x + ux * s, z = a.z + uz * s;
    if (hullBlocked(col, x, a.y + 0.05, z)) break;
    const g = hullProbe(col, x, a.y + 0.05, z, a.y - STEP_HEIGHT);
    if (Number.isNaN(g) || g === SOLID) break;
    edge = s;
  }
  // The gap the jump must cross (void span on the straight line, from the edge to the next floor near b's height).
  let gapEnd = edge;
  for (let s = edge + DROP_PROBE_STEP; s < len; s += DROP_PROBE_STEP) {
    const g = hullProbe(col, a.x + ux * s, h, a.z + uz * s, Math.min(a.y, b.y) - STEP_HEIGHT);
    if (!Number.isNaN(g) && g !== SOLID) break;
    gapEnd = s;
  }
  if (gapEnd - edge > NAV_MAX_JUMP_GAP) return -1;
  const tried: number[] = [];
  for (const back of [0.3, 0.7, 0.05, 1.1]) {
    const s = Math.max(0, edge - back);
    if (tried.some((t) => Math.abs(t - s) < 0.1)) continue;
    tried.push(s);
    stats.jumpSims++;
    if (simulateJump(sim, a, b, ux, uz, s)) return s;
  }
  return -1;
}

/** Runs the documented jump traversal; true if the actor lands near b on b's floor. */
function simulateJump(sim: MoveSim, a: RawNode, b: RawNode, ux: number, uz: number, takeoff: number): boolean {
  const start = Math.max(0, takeoff - JUMP_RUNUP);
  const speed = sim.actor.moveSpeedScale * sim.world.moveSpeed;
  sim.reset(a.x + ux * start, a.y, a.z + uz * start, ux * speed, uz * speed);
  const act = sim.actor;
  const cmd = act.cmd;
  let jumped = false;
  let airborne = false;
  let landed = false;
  const floorY = Math.min(a.y, b.y);
  for (let t = 0; t < JUMP_SIM_TICKS; t++) {
    const tx = b.x - act.pos.x, tz = b.z - act.pos.z;
    const dist = Math.hypot(tx, tz);
    cmd.moveYaw = yawOf(tx, tz);
    cmd.moveForward = dist > 0.15 ? 1 : 0;
    if (!jumped) {
      const along = (act.pos.x - a.x) * ux + (act.pos.z - a.z) * uz;
      if (along >= takeoff - 1e-6) {
        cmd.jumpPressed = true;
        jumped = true;
      } else if (!act.grounded && t > 0) {
        return false; // walked off before the take-off point
      }
    }
    sim.tick();
    if (act.padCooldownUntil >= 0) return false; // touched a jump pad
    if (!landed) {
      if (!act.grounded) airborne = true;
      else if (jumped && airborne) {
        if (Math.abs(act.pos.y - b.y) > JUMP_LAND_V) return false;
        landed = true;
      }
    } else if (!act.grounded) {
      return false; // slipped off after touching down
    }
    if (landed && Math.hypot(b.x - act.pos.x, b.z - act.pos.z) <= JUMP_ARRIVE) return true;
    if (act.pos.y < floorY - 1.5) return false;
  }
  return false;
}

/** Launch from the pad centre with no input; landing feet position into `out`, or false. */
function simulatePad(sim: MoveSim, map: MapDef, pad: number, out: Vector3): boolean {
  const d = map.jumpPads[pad]!;
  sim.reset(d.pos[0], d.pos[1] + 0.01, d.pos[2], 0, 0);
  sim.actor.grounded = false;
  const act = sim.actor;
  let launched = false;
  for (let t = 0; t < PAD_SIM_TICKS; t++) {
    sim.tick();
    if (act.padCooldownUntil >= 0) launched = true;
    if (launched && act.grounded && sim.world.time >= act.padLockUntil) {
      out.copy(act.pos);
      return true;
    }
    if (act.pos.y < map.killY) return false;
  }
  return false;
}

// ---------------------------------------------------------------------------------------------------------------
// Link building

interface RawLink {
  from: number; to: number; kind: NavLinkKind; pad: number; ax: number; ay: number; az: number; speed: number; hint: boolean;
}

class LinkSet {
  readonly list: RawLink[] = [];
  private readonly keys = new Set<string>();
  add(l: RawLink): boolean {
    const key = `${l.from}>${l.to}:${l.kind}`;
    if (this.keys.has(key)) return false;
    this.keys.add(key);
    this.list.push(l);
    return true;
  }
  has(from: number, to: number, kind: NavLinkKind): boolean {
    return this.keys.has(`${from}>${to}:${kind}`);
  }
}

function tryOneWay(ctx: Ctx, sim: MoveSim, links: LinkSet, fi: number, ti: number, radius: number, stats: NavGenStats, hint: boolean, only?: NavLinkKind): boolean {
  const f = ctx.nodes[fi]!, t = ctx.nodes[ti]!;
  const dy = t.y - f.y;
  let dropGapTooWide = false;
  if (dy < -STEP_HEIGHT && (only === undefined || only === 'drop')) {
    const d = dropTest(ctx.col, f, t, ctx.speed, sim.world.gravity, hint ? Infinity : Math.max(radius, NAV_MAX_DROP_HORIZONTAL));
    if (d.ok) {
      links.add({ from: fi, to: ti, kind: 'drop', pad: -1, ax: d.leaveX, ay: f.y, az: d.leaveZ, speed: d.speed, hint });
      return true;
    }
    dropGapTooWide = d.gapTooWide;
  }
  if (only === 'drop') return false;
  if (dy >= -STEP_HEIGHT || dropGapTooWide || only === 'jump') {
    const s = jumpTest(ctx.col, sim, f, t, hint ? Infinity : radius, stats);
    if (s >= 0) {
      const len = Math.hypot(t.x - f.x, t.z - f.z);
      links.add({
        from: fi, to: ti, kind: 'jump', pad: -1, ax: f.x + ((t.x - f.x) / len) * s, ay: f.y, az: f.z + ((t.z - f.z) / len) * s,
        speed: ctx.speed, hint,
      });
      return true;
    }
  }
  return false;
}

function buildLinks(ctx: Ctx, stats: NavGenStats): LinkSet {
  const { map, col, nodes } = ctx;
  const radius = NAV_LINK_RADIUS_FACTOR * ctx.spacing;
  const links = new LinkSet();
  const sim = new MoveSim(map, col, ctx.speed, ctx.variant);

  // Neighbour grid (cell = link radius).
  const cells = new Map<number, number[]>();
  const key = (ix: number, iz: number): number => (ix + 4096) * 8192 + (iz + 4096);
  nodes.forEach((n, i) => {
    const k = key(Math.floor(n.x / radius), Math.floor(n.z / radius));
    let list = cells.get(k);
    if (list === undefined) cells.set(k, (list = []));
    list.push(i);
  });
  // Pad nodes sit in a hole (no samples inside the trigger zone): they reach farther for their incoming links.
  const reach = nodes.map((n) => (n.pad >= 0 ? Math.max(radius, map.jumpPads[n.pad]!.radius + PAD_ZONE_MARGIN + ctx.spacing) : radius));
  const scan = Math.ceil(Math.max(radius, NAV_MAX_DROP_HORIZONTAL, ...reach) / radius);
  const cand: number[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i]!;
    const ix = Math.floor(a.x / radius), iz = Math.floor(a.z / radius);
    cand.length = 0;
    for (let dz = -scan; dz <= scan; dz++) {
      for (let dx = -scan; dx <= scan; dx++) {
        const list = cells.get(key(ix + dx, iz + dz));
        if (list === undefined) continue;
        for (const j of list) {
          if (j <= i) continue;
          const b = nodes[j]!;
          const dy = Math.abs(b.y - a.y);
          const r = Math.max(reach[i]!, reach[j]!, dy > STEP_HEIGHT ? NAV_MAX_DROP_HORIZONTAL : 0);
          if ((b.x - a.x) ** 2 + (b.z - a.z) ** 2 > r * r || dy > NAV_MAX_DROP) continue;
          cand.push(j);
        }
      }
    }
    cand.sort((p, q) => p - q);
    for (const j of cand) {
      const b = nodes[j]!;
      const padA = a.pad >= 0, padB = b.pad >= 0;
      if (padA && padB) continue;
      // A link may only touch the trigger of the pad it ends on.
      const fwdOk = !padA && !crossesPad(map, a, b, b.pad);
      const backOk = !padB && !crossesPad(map, b, a, a.pad);
      if (!fwdOk && !backOk) continue;
      if (walkable(col, a, b)) {
        if (fwdOk) links.add({ from: i, to: j, kind: 'walk', pad: -1, ax: a.x, ay: a.y, az: a.z, speed: Infinity, hint: false });
        if (backOk) links.add({ from: j, to: i, kind: 'walk', pad: -1, ax: b.x, ay: b.y, az: b.z, speed: Infinity, hint: false });
        continue;
      }
      if (fwdOk) tryOneWay(ctx, sim, links, i, j, radius, stats, false);
      if (backOk) tryOneWay(ctx, sim, links, j, i, radius, stats, false);
    }
  }

  // Pad links (simulated launch).
  const landing = new Vector3();
  map.jumpPads.forEach((d, p) => {
    const from = nodes.findIndex((n) => n.pad === p);
    if (from < 0) return;
    if (!simulatePad(sim, map, p, landing)) {
      ctx.warnings.push(`jump pad ${p}: simulated launch did not land`);
      return;
    }
    let to = nodes.findIndex((n) => n.padTarget === p);
    const tn = to >= 0 ? nodes[to]! : null;
    if (tn === null || Math.hypot(tn.x - landing.x, tn.z - landing.z) > PAD_LAND_H || Math.abs(tn.y - landing.y) > PAD_LAND_V) {
      let best = -1, bestD = Infinity;
      nodes.forEach((n, i) => {
        if (n.pad >= 0) return;
        const dd = (n.x - landing.x) ** 2 + (4 * (n.y - landing.y)) ** 2 + (n.z - landing.z) ** 2;
        if (dd < bestD) {
          bestD = dd;
          best = i;
        }
      });
      ctx.warnings.push(`jump pad ${p}: lands at (${landing.x.toFixed(2)}, ${landing.y.toFixed(2)}, ${landing.z.toFixed(2)}), ` +
        `${tn === null ? 'no target node' : 'off its target'}; linked to the nearest node`);
      to = best;
    }
    if (to >= 0) links.add({ from, to, kind: 'pad', pad: p, ax: d.pos[0], ay: nodes[from]!.y, az: d.pos[2], speed: Infinity, hint: false });
  });

  // Hints.
  const hints = map.nav?.links ?? [];
  hints.forEach((h, k) => {
    const fi = ctx.hintIndex[k * 2]!, ti = ctx.hintIndex[k * 2 + 1]!;
    if (fi === ti) {
      ctx.warnings.push(`nav hint ${k}: both ends snap to the same node`);
      return;
    }
    const f = nodes[fi]!, t = nodes[ti]!;
    let ok: boolean;
    if (f.pad >= 0) ok = false;
    else if (h.kind === 'walk') {
      ok = walkable(col, f, t);
      if (ok) {
        links.add({ from: fi, to: ti, kind: 'walk', pad: -1, ax: f.x, ay: f.y, az: f.z, speed: Infinity, hint: true });
        if (t.pad < 0) links.add({ from: ti, to: fi, kind: 'walk', pad: -1, ax: t.x, ay: t.y, az: t.z, speed: Infinity, hint: true });
      }
    } else ok = links.has(fi, ti, h.kind) || tryOneWay(ctx, sim, links, fi, ti, Infinity, stats, true, h.kind);
    if (ok) stats.hints++;
    else ctx.warnings.push(`nav hint ${k} (${h.kind} ${h.from.join(',')} → ${h.to.join(',')}) failed validation; not added`);
  });
  return links;
}

// ---------------------------------------------------------------------------------------------------------------
// 5. Tactical hints

function tactics(col: CollisionWorld, n: NavNode): void {
  const p = n.pos;
  let cover = 0, ledge = 0, free = 0;
  for (let k = 0; k < 8; k++) {
    const [dx, dz] = NAV_DIRS[k]!;
    if (rayHits(col, p.x, p.y + CHEST, p.z, p.x + dx * NAV_COVER_RANGE, p.y + CHEST, p.z + dz * NAV_COVER_RANGE) < 1) cover |= 1 << k;
    free += rayHits(col, p.x, p.y + EYE, p.z, p.x + dx * NAV_EXPOSURE_RANGE, p.y + EYE, p.z + dz * NAV_EXPOSURE_RANGE);
    const lx = p.x + dx * LEDGE_PROBE, lz = p.z + dz * LEDGE_PROBE;
    if (rayHits(col, p.x, p.y + 0.3, p.z, lx, p.y + 0.3, lz) < 1) continue; // a wall, not a ledge
    _s.set(lx, p.y + 0.3, lz);
    _e.set(lx, p.y - STEP_HEIGHT - 0.05, lz);
    col.traceRay(_s, _e, _tr);
    if (!_tr.startSolid && _tr.fraction >= 1) ledge |= 1 << k;
  }
  n.cover = cover;
  n.ledge = ledge;
  n.exposure = free / 8;
}

// ---------------------------------------------------------------------------------------------------------------

function sampleAll(map: MapDef, col: CollisionWorld, spacing: number, speed: number, variant: VariantId): { ctx: Ctx; samples: number } {
  const ctx: Ctx = { map, col, spacing, speed, variant, nodes: [], warnings: [], hintIndex: [] };
  addSpecials(ctx);
  (map.nav?.links ?? []).forEach((h, k) => {
    ctx.hintIndex.push(hintNode(ctx, h.from, `nav hint ${k} from`), hintNode(ctx, h.to, `nav hint ${k} to`));
  });
  const samples = addSamples(ctx);
  return { ctx, samples };
}

interface Built { nodes: NavNode[]; links: NavLink[]; stats: NavGenStats }

/** One full pass (sampling, links, pruning) at a fixed spacing. */
function buildOnce(map: MapDef, col: CollisionWorld, spacing: number, speed: number, variant: VariantId): Built {
  const { ctx, samples } = sampleAll(map, col, spacing, speed, variant);
  const stats: NavGenStats = {
    spacing, samples, pruned: 0, walk: 0, drop: 0, jump: 0, pad: 0, hints: 0, jumpSims: 0, warnings: ctx.warnings,
  };
  const links = buildLinks(ctx, stats).list;
  const raw = ctx.nodes;

  // 4. Prune nodes outside the main component (keep specials).
  const n = raw.length;
  const start = new Int32Array(n + 1);
  for (const l of links) start[l.from + 1]!++;
  for (let i = 1; i <= n; i++) start[i]! += start[i - 1]!;
  const to = new Int32Array(links.length);
  const fill = start.slice(0, n);
  for (const l of links) to[fill[l.from]!++] = l.to;
  const comp = new Int32Array(n);
  const compCount = stronglyConnected(n, start, to, comp);
  const main = pickMainComponent(n, comp, compCount, (i) => raw[i]!.spawn >= 0);
  const remap = new Int32Array(n).fill(-1);
  const nodes: NavNode[] = [];
  for (let i = 0; i < n; i++) {
    const r = raw[i]!;
    if (comp[i] !== main && !r.special) {
      stats.pruned++;
      continue;
    }
    if (comp[i] !== main) {
      const what = [
        r.spawn >= 0 ? `spawn ${r.spawn}` : '', r.pickup >= 0 ? `pickup ${r.pickup}` : '',
        r.pad >= 0 ? `pad ${r.pad}` : '', r.padTarget >= 0 ? `pad ${r.padTarget} target` : '',
      ].filter((t) => t !== '').join(', ') || 'hint node';
      ctx.warnings.push(`${what} at (${r.x.toFixed(2)}, ${r.y.toFixed(2)}, ${r.z.toFixed(2)}) is outside the main component`);
    }
    const node = makeNavNode(nodes.length, r.x, r.y, r.z);
    node.pickup = r.pickup;
    node.spawn = r.spawn;
    node.pad = r.pad;
    node.padTarget = r.padTarget;
    remap[i] = node.id;
    nodes.push(node);
  }
  const out: NavLink[] = [];
  for (const l of links) {
    const f = remap[l.from]!, t = remap[l.to]!;
    if (f < 0 || t < 0) continue;
    const a = nodes[f]!, b = nodes[t]!;
    out.push(makeNavLink(out.length, a, b, l.kind, navLinkCost(l.kind, a.pos, b.pos), {
      pad: l.pad, action: new Vector3(l.ax, l.ay, l.az), speed: l.speed, hint: l.hint,
    }));
    stats[l.kind]++;
  }
  return { nodes, links: out, stats };
}

/**
 * Builds the navigation graph for `map` (§8.1; pipeline in the file header). Without an explicit spacing
 * (`opts.spacing` / `map.nav.spacing`) the whole pass is repeated with a larger spacing while more than `maxNodes`
 * nodes survive pruning.
 */
export function generateNavGraph(map: MapDef, col: CollisionWorld, opts: NavGenOptions = {}): NavGraph {
  const speed = opts.moveSpeed ?? NAV_SAFE_SPEED;
  const variant = opts.variant ?? 'classic';
  const fixed = opts.spacing ?? map.nav?.spacing;
  const maxNodes = opts.maxNodes ?? NODE_SOFT_MAX;
  let spacing = fixed ?? NAV_DEFAULT_SPACING;
  let built = buildOnce(map, col, spacing, speed, variant);
  for (let iter = 0; fixed === undefined && iter < 3 && built.nodes.length > maxNodes; iter++) {
    spacing *= Math.max(1.05, Math.sqrt(built.nodes.length / (maxNodes * 0.92)));
    built = buildOnce(map, col, spacing, speed, variant);
  }
  const { nodes, links, stats } = built;

  // 5. Tactical hints.
  for (const node of nodes) tactics(col, node);

  return new NavGraph(nodes, links, {
    col, cellSize: Math.max(2, spacing), stats,
    pickupCount: map.pickups.length, spawnCount: map.spawns.length, padCount: map.jumpPads.length,
  });
}
