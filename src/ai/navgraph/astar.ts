// A* and Dijkstra over the navigation graph (ARCHITECTURE §8.2).
// Binary min-heap over node ids with lazy deletion, Float64Array g-scores, Int32Array parents and Uint32Array visit
// stamps (no clearing between searches). Zero allocations per query: every buffer is sized once from the graph.
// The graph is read through the structural `NavAdjacency` view (CSR arrays), which `NavGraph` implements; this file
// therefore does not import NavGraph (no import cycle).
import { ASTAR_MAX_EXPANSIONS } from '../../config/constants';

/** Compressed adjacency that A* runs on. Outgoing links of node n: indices `linkStart[n] .. linkStart[n + 1] - 1`. */
export interface NavAdjacency {
  readonly nodeCount: number;
  readonly linkStart: Int32Array; // nodeCount + 1 entries
  readonly linkTo: Int32Array; // target node per CSR entry
  readonly linkCost: Float64Array; // traversal cost per CSR entry (> 0)
  readonly linkId: Int32Array; // NavLink id per CSR entry
  readonly posX: Float64Array;
  readonly posY: Float64Array;
  readonly posZ: Float64Array;
  /** Euclidean heuristic multiplier: min over all links of cost / straight distance (≤ 1), keeps A* admissible. */
  readonly heuristicScale: number;
}

export class AStar {
  /** Node expansions after which `search` gives up and returns -1 (ARCHITECTURE §4.2 ASTAR_MAX_EXPANSIONS). */
  maxExpansions = ASTAR_MAX_EXPANSIONS;
  /** Expansions used by the last `search` / `dijkstra` call (profiling, tests). */
  lastExpansions = 0;

  private readonly g: Float64Array;
  private readonly parent: Int32Array;
  private readonly parentLink: Int32Array;
  private readonly seen: Uint32Array; // g / parent valid when seen[n] === stamp
  private readonly closed: Uint32Array; // expanded when closed[n] === stamp
  private stamp = 0;
  private readonly heapNode: Int32Array;
  private readonly heapKey: Float64Array;
  private heapSize = 0;

  constructor(private readonly graph: NavAdjacency) {
    const n = graph.nodeCount;
    this.g = new Float64Array(n);
    this.parent = new Int32Array(n);
    this.parentLink = new Int32Array(n);
    this.seen = new Uint32Array(n);
    this.closed = new Uint32Array(n);
    // Lazy deletion: one push per successful relaxation (≤ one per link) plus the start node.
    const cap = graph.linkTo.length + 1;
    this.heapNode = new Int32Array(cap);
    this.heapKey = new Float64Array(cap);
  }

  /**
   * Cheapest path from `start` to `goal`. On success writes the node ids start..goal into `out` (and, if given, the
   * link ids between them into `outLinks`, one fewer entry) and returns the path cost. Returns -1 (and leaves both
   * arrays empty) when the goal is unreachable, an id is invalid, or `maxExpansions` is exceeded.
   */
  search(start: number, goal: number, out: number[], outLinks?: number[]): number {
    out.length = 0;
    if (outLinks !== undefined) outLinks.length = 0;
    const gr = this.graph;
    const n = gr.nodeCount;
    this.lastExpansions = 0;
    if (!(start >= 0 && start < n && goal >= 0 && goal < n)) return -1;
    if (start === goal) {
      out.push(start);
      return 0;
    }
    const stamp = this.nextStamp();
    const g = this.g, parent = this.parent, parentLink = this.parentLink, seen = this.seen, closed = this.closed;
    const ls = gr.linkStart, lt = gr.linkTo, lc = gr.linkCost, li = gr.linkId;
    const px = gr.posX, py = gr.posY, pz = gr.posZ;
    const gx = px[goal]!, gy = py[goal]!, gz = pz[goal]!;
    const hs = gr.heuristicScale;
    this.heapSize = 0;
    g[start] = 0;
    parent[start] = -1;
    parentLink[start] = -1;
    seen[start] = stamp;
    this.push(start, hs * Math.hypot(px[start]! - gx, py[start]! - gy, pz[start]! - gz));
    let expansions = 0;
    const max = this.maxExpansions;
    while (this.heapSize > 0) {
      const u = this.pop();
      if (closed[u] === stamp) continue; // stale entry
      closed[u] = stamp;
      if (u === goal) {
        this.lastExpansions = expansions;
        return this.reconstruct(start, goal, out, outLinks);
      }
      if (++expansions > max) {
        this.lastExpansions = expansions;
        return -1;
      }
      const gu = g[u]!;
      for (let k = ls[u]!, kEnd = ls[u + 1]!; k < kEnd; k++) {
        const v = lt[k]!;
        if (closed[v] === stamp) continue;
        const gv = gu + lc[k]!;
        if (seen[v] === stamp && gv >= g[v]!) continue;
        seen[v] = stamp;
        g[v] = gv;
        parent[v] = u;
        parentLink[v] = li[k]!;
        this.push(v, gv + hs * Math.hypot(px[v]! - gx, py[v]! - gy, pz[v]! - gz));
      }
    }
    this.lastExpansions = expansions;
    return -1;
  }

  /**
   * Single-source Dijkstra over the whole graph (no expansion cap; graphs are ≤ a few hundred nodes): writes the
   * cheapest cost from `start` to every node into `dist` (Infinity = unreachable). `dist.length` must be ≥ nodeCount.
   */
  dijkstra(start: number, dist: Float64Array): void {
    const gr = this.graph;
    const n = gr.nodeCount;
    dist.fill(Infinity, 0, n);
    this.lastExpansions = 0;
    if (!(start >= 0 && start < n)) return;
    const stamp = this.nextStamp();
    const closed = this.closed;
    const ls = gr.linkStart, lt = gr.linkTo, lc = gr.linkCost;
    this.heapSize = 0;
    dist[start] = 0;
    this.push(start, 0);
    let expansions = 0;
    while (this.heapSize > 0) {
      const u = this.pop();
      if (closed[u] === stamp) continue;
      closed[u] = stamp;
      expansions++;
      const du = dist[u]!;
      for (let k = ls[u]!, kEnd = ls[u + 1]!; k < kEnd; k++) {
        const v = lt[k]!;
        if (closed[v] === stamp) continue;
        const dv = du + lc[k]!;
        if (dv < dist[v]!) {
          dist[v] = dv;
          this.push(v, dv);
        }
      }
    }
    this.lastExpansions = expansions;
  }

  // -------------------------------------------------------------------------------------------------------------

  private nextStamp(): number {
    if (++this.stamp >= 0xffffffff) {
      this.seen.fill(0);
      this.closed.fill(0);
      this.stamp = 1;
    }
    return this.stamp;
  }

  private reconstruct(start: number, goal: number, out: number[], outLinks: number[] | undefined): number {
    for (let v = goal; v !== -1; v = this.parent[v]!) {
      out.push(v);
      if (outLinks !== undefined && v !== start) outLinks.push(this.parentLink[v]!);
    }
    reverseInPlace(out);
    if (outLinks !== undefined) reverseInPlace(outLinks);
    return this.g[goal]!;
  }

  /** Ties are broken by node id so results never depend on insertion history beyond the graph itself. */
  private less(a: number, b: number): boolean {
    const ka = this.heapKey[a]!, kb = this.heapKey[b]!;
    return ka < kb || (ka === kb && this.heapNode[a]! < this.heapNode[b]!);
  }

  private push(node: number, key: number): void {
    const hn = this.heapNode, hk = this.heapKey;
    let i = this.heapSize++;
    hn[i] = node;
    hk[i] = key;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.less(i, p)) break;
      this.swap(i, p);
      i = p;
    }
  }

  private pop(): number {
    const hn = this.heapNode, hk = this.heapKey;
    const top = hn[0]!;
    const last = --this.heapSize;
    if (last > 0) {
      hn[0] = hn[last]!;
      hk[0] = hk[last]!;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        if (l >= last) break;
        const r = l + 1;
        const c = r < last && this.less(r, l) ? r : l;
        if (!this.less(c, i)) break;
        this.swap(i, c);
        i = c;
      }
    }
    return top;
  }

  private swap(a: number, b: number): void {
    const hn = this.heapNode, hk = this.heapKey;
    const tn = hn[a]!, tk = hk[a]!;
    hn[a] = hn[b]!;
    hk[a] = hk[b]!;
    hn[b] = tn;
    hk[b] = tk;
  }
}

function reverseInPlace(a: number[]): void {
  for (let i = 0, j = a.length - 1; i < j; i++, j--) {
    const t = a[i]!;
    a[i] = a[j]!;
    a[j] = t;
  }
}
