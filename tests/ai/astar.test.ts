import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { ASTAR_MAX_EXPANSIONS } from '../../src/config/constants';
import { Rng } from '../../src/core/rng';
import { AStar } from '../../src/ai/navgraph/astar';
import {
  NavGraph, makeNavLink, makeNavNode, navLinkCost, stronglyConnected, type NavLink, type NavLinkKind, type NavNode,
} from '../../src/ai/navgraph/NavGraph';

interface Built { graph: NavGraph; nodes: NavNode[]; links: NavLink[] }

/** w × h grid, 2 m apart, 8-neighbour walk links with cost = distance × factor (factor ≥ 1), `blocked` nodes unlinked. */
function grid(w: number, h: number, rng: Rng | null, blockedChance = 0, extra?: (nodes: NavNode[], add: (a: number, b: number, kind: NavLinkKind, cost?: number) => void) => void): Built {
  const nodes: NavNode[] = [];
  for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) nodes.push(makeNavNode(nodes.length, x * 2, 0, z * 2));
  const blocked = nodes.map(() => rng !== null && rng.chance(blockedChance));
  const links: NavLink[] = [];
  const add = (a: number, b: number, kind: NavLinkKind, cost?: number): void => {
    links.push(makeNavLink(links.length, nodes[a]!, nodes[b]!, kind, cost ?? navLinkCost(kind, nodes[a]!.pos, nodes[b]!.pos)));
  };
  for (let z = 0; z < h; z++) {
    for (let x = 0; x < w; x++) {
      const i = x + z * w;
      if (blocked[i]) continue;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const) {
        const nx = x + dx, nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
        const j = nx + nz * w;
        if (blocked[j]) continue;
        const d = nodes[i]!.pos.distanceTo(nodes[j]!.pos);
        add(i, j, 'walk', d * (rng === null ? 1 : 1 + rng.float() * 2));
      }
    }
  }
  extra?.(nodes, add);
  return { graph: new NavGraph(nodes, links), nodes, links };
}

/** Reference: O(n²) Dijkstra over the link list. */
function dijkstra(nodes: NavNode[], links: NavLink[], start: number): Float64Array {
  const n = nodes.length;
  const dist = new Float64Array(n).fill(Infinity);
  const done = new Uint8Array(n);
  const out: NavLink[][] = nodes.map(() => []);
  for (const l of links) out[l.from]!.push(l);
  dist[start] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!done[i] && dist[i]! < Infinity && (u < 0 || dist[i]! < dist[u]!)) u = i;
    if (u < 0) break;
    done[u] = 1;
    for (const l of out[u]!) if (dist[u]! + l.cost < dist[l.to]!) dist[l.to] = dist[u]! + l.cost;
  }
  return dist;
}

function checkPath(b: Built, path: number[], linkIds: number[], start: number, goal: number, cost: number): void {
  expect(path[0]).toBe(start);
  expect(path[path.length - 1]).toBe(goal);
  expect(linkIds.length).toBe(path.length - 1);
  let sum = 0;
  for (let i = 0; i < linkIds.length; i++) {
    const l = b.links[linkIds[i]!]!;
    expect(l.from).toBe(path[i]);
    expect(l.to).toBe(path[i + 1]);
    sum += l.cost;
  }
  expect(sum).toBeCloseTo(cost, 9);
}

describe('AStar', () => {
  it('is optimal on seeded random grids with obstacles (vs reference Dijkstra)', () => {
    const rng = new Rng(7);
    for (let trial = 0; trial < 4; trial++) {
      const b = grid(18, 14, rng, 0.22);
      const astar = new AStar(b.graph);
      const path: number[] = [];
      const linkIds: number[] = [];
      for (let q = 0; q < 40; q++) {
        const s = rng.int(b.nodes.length), g = rng.int(b.nodes.length);
        const ref = dijkstra(b.nodes, b.links, s)[g]!;
        const cost = astar.search(s, g, path, linkIds);
        if (ref === Infinity) {
          expect(cost).toBe(-1);
          expect(path).toEqual([]);
          expect(linkIds).toEqual([]);
        } else {
          expect(cost).toBeCloseTo(ref, 9);
          checkPath(b, path, linkIds, s, g, cost);
        }
      }
    }
  });

  it('stays optimal with links cheaper than their length (drops, pads): scaled heuristic', () => {
    const rng = new Rng(11);
    const b = grid(14, 14, rng, 0.1, (nodes, add) => {
      // Fake "pad" links: up 7 m and far, cost = horizontal + 1 (cheaper than the 3D distance).
      for (let k = 0; k < 6; k++) {
        const from = rng.int(nodes.length);
        const top = makeNavNode(nodes.length, rng.range(0, 26), 7, rng.range(0, 26));
        nodes.push(top);
        add(from, top.id, 'pad');
        add(top.id, rng.int(nodes.length - 1), 'drop');
      }
    });
    expect(b.graph.heuristicScale).toBeLessThan(1);
    const astar = new AStar(b.graph);
    const path: number[] = [];
    for (let q = 0; q < 150; q++) {
      const s = rng.int(b.nodes.length), g = rng.int(b.nodes.length);
      const ref = dijkstra(b.nodes, b.links, s)[g]!;
      const cost = astar.search(s, g, path);
      expect(cost).toBeCloseTo(ref === Infinity ? -1 : ref, 9);
    }
  });

  it('respects one-way links and reports unreachable goals with -1', () => {
    const nodes = [makeNavNode(0, 0, 3, 0), makeNavNode(1, 2, 0, 0), makeNavNode(2, 10, 0, 0)];
    const links = [makeNavLink(0, nodes[0]!, nodes[1]!, 'drop', 2)];
    const g = new NavGraph(nodes, links);
    const out: number[] = [];
    expect(g.searchPath(0, 1, out)).toBe(2);
    expect(out).toEqual([0, 1]);
    expect(g.searchPath(1, 0, out)).toBe(-1);
    expect(out).toEqual([]);
    expect(g.findPath(0, 2, out)).toBe(false);
    expect(g.pathCost(1, 0)).toBe(Infinity);
    expect(g.pathCost(0, 1)).toBe(2);
  });

  it('handles start = goal and invalid ids', () => {
    const b = grid(3, 3, null);
    const out: number[] = [9, 9];
    expect(b.graph.searchPath(4, 4, out)).toBe(0);
    expect(out).toEqual([4]);
    expect(b.graph.searchPath(-1, 4, out)).toBe(-1);
    expect(b.graph.searchPath(0, 99, out)).toBe(-1);
    expect(out).toEqual([]);
    expect(b.graph.pathCost(0, 99)).toBe(Infinity);
    expect(b.graph.pathCost(-5, 1)).toBe(Infinity);
  });

  it('gives up after maxExpansions (default ASTAR_MAX_EXPANSIONS)', () => {
    // 60 x 60 = 3600 nodes plus one disconnected goal: an exhaustive search would expand all 3600.
    const b = grid(60, 60, null, 0, (nodes) => {
      nodes.push(makeNavNode(nodes.length, 500, 0, 500));
    });
    const astar = new AStar(b.graph);
    expect(astar.maxExpansions).toBe(ASTAR_MAX_EXPANSIONS);
    const out: number[] = [];
    expect(astar.search(0, b.nodes.length - 1, out)).toBe(-1);
    expect(astar.lastExpansions).toBe(ASTAR_MAX_EXPANSIONS + 1);
    // A reachable goal whose search needs more than a tiny cap.
    const far = 59 + 59 * 60;
    expect(astar.search(0, far, out)).toBeGreaterThan(0);
    const used = astar.lastExpansions;
    astar.maxExpansions = Math.max(1, Math.floor(used / 2));
    expect(astar.search(0, far, out)).toBe(-1);
    expect(out).toEqual([]);
    astar.maxExpansions = ASTAR_MAX_EXPANSIONS;
    expect(astar.search(0, far, out)).toBeCloseTo(59 * 2 * Math.SQRT2, 9);
  });

  it('reuses its buffers: interleaved searches give identical results (visit stamps, no clearing)', () => {
    const rng = new Rng(3);
    const b = grid(20, 20, rng, 0.15);
    const astar = new AStar(b.graph);
    const pairs: [number, number][] = [];
    for (let i = 0; i < 30; i++) pairs.push([rng.int(400), rng.int(400)]);
    const first = pairs.map(([s, g]) => astar.search(s, g, []));
    const out: number[] = [];
    for (let round = 0; round < 3; round++) {
      pairs.forEach(([s, g], i) => expect(astar.search(s, g, out)).toBe(first[i]));
    }
  });

  it('pathCost / costsFrom match A* and survive cache eviction', () => {
    const rng = new Rng(5);
    const b = grid(16, 16, rng, 0.15);
    const out: number[] = [];
    for (let s = 0; s < 40; s++) {
      const start = (s * 37) % 256;
      const ref = dijkstra(b.nodes, b.links, start);
      for (let k = 0; k < 6; k++) {
        const goal = (start * 13 + k * 41) % 256;
        const c = b.graph.pathCost(start, goal);
        expect(c).toBeCloseTo(ref[goal]!, 9);
        const a = b.graph.searchPath(start, goal, out);
        expect(a).toBeCloseTo(ref[goal] === Infinity ? -1 : ref[goal]!, 9);
      }
      const all = b.graph.costsFrom(start);
      for (let i = 0; i < 256; i++) expect(all[i]).toBeCloseTo(ref[i]!, 9);
    }
  });

  it('linkBetween returns the cheapest link and the CSR mirrors the link list', () => {
    const nodes = [makeNavNode(0, 0, 0, 0), makeNavNode(1, 2, 0, 0)];
    const links = [
      makeNavLink(0, nodes[0]!, nodes[1]!, 'jump', 5),
      makeNavLink(1, nodes[0]!, nodes[1]!, 'walk', 2),
      makeNavLink(2, nodes[1]!, nodes[0]!, 'walk', 2),
    ];
    const g = new NavGraph(nodes, links);
    expect(g.linkBetween(0, 1)).toBe(1);
    expect(g.linkBetween(1, 0)).toBe(2);
    expect(g.linkBetween(1, 1)).toBe(-1);
    expect(nodes[0]!.links).toEqual([0, 1]);
    expect(Array.from(g.linkStart)).toEqual([0, 2, 3]);
    expect(g.sccCount).toBe(1);
  });

  it('stronglyConnected finds components of a small digraph', () => {
    // 0 <-> 1 -> 2 <-> 3, 4 alone
    const start = Int32Array.from([0, 1, 3, 4, 5, 5]);
    const to = Int32Array.from([1, 0, 2, 3, 2]);
    const comp = new Int32Array(5);
    expect(stronglyConnected(5, start, to, comp)).toBe(3);
    expect(comp[0]).toBe(comp[1]);
    expect(comp[2]).toBe(comp[3]);
    expect(comp[0]).not.toBe(comp[2]);
    expect(comp[4]).not.toBe(comp[0]);
    expect(comp[4]).not.toBe(comp[2]);
  });

  it('rejects malformed graphs', () => {
    const nodes = [makeNavNode(0, 0, 0, 0), makeNavNode(1, 1, 0, 0)];
    expect(() => new NavGraph(nodes, [makeNavLink(0, nodes[0]!, nodes[1]!, 'walk', 0)])).toThrow(/cost/);
    expect(() => new NavGraph([makeNavNode(3, 0, 0, 0)], [])).toThrow(/id/);
    const empty = new NavGraph([], []);
    expect(empty.nearest(new Vector3())).toBe(-1);
    expect(empty.findPath(0, 0, [])).toBe(false);
  });
});
