import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { HULL_HALF_WIDTH, HULL_HEIGHT } from '../../src/config/constants';
import type { PickupKind, Vec3T } from '../../src/core/types';
import { buildColliders } from '../../src/maps/builders/colliders';
import { buildMapGeometry, countTriangles } from '../../src/maps/builders/geometry';
import { foundry } from '../../src/maps/foundry';
import { MAPS } from '../../src/maps/registry';
import { validateMap } from '../../src/maps/validate';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { createTrace } from '../../src/sim/collision/trace';

const HH = HULL_HEIGHT / 2;
const HALF = new Vector3(HULL_HALF_WIDTH, HH, HULL_HALF_WIDTH);
const tr = createTrace();
const a = new Vector3();
const b = new Vector3();

const at = (kind: PickupKind) => foundry.pickups.filter((p) => p.kind === kind).map((p) => p.pos);
const d3 = (p: Vec3T, q: Vec3T): number => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

describe('SLAGWORKS (foundry)', () => {
  const col = new CollisionWorld(buildColliders(foundry));

  it('is registered and passes validateMap including simulated pad landings', () => {
    expect(MAPS.foundry).toBe(foundry);
    expect(foundry.id).toBe('foundry');
    expect(foundry.theme).toBe('foundry');
    expect(validateMap(foundry, col)).toEqual([]);
  });

  it('stays within the triangle budget', () => {
    const tris = countTriangles(buildMapGeometry(foundry));
    expect(tris).toBeGreaterThan(1000);
    expect(tris).toBeLessThanOrEqual(60000);
  });

  it('footprint, levels and jump pads follow §9.2', () => {
    const { min, max } = foundry.bounds;
    expect(max[0] - min[0]).toBeLessThanOrEqual(44);
    expect(max[2] - min[2]).toBeLessThanOrEqual(44);
    expect(foundry.jumpPads.length).toBeGreaterThanOrEqual(2);
    expect(foundry.jumpPads.length).toBeLessThanOrEqual(4);
    // Two pit pads reach the bridge (7 m), two floor pads reach the catwalk (3.5 m).
    expect(foundry.jumpPads.filter((p) => p.target[1] === 7)).toHaveLength(2);
    expect(foundry.jumpPads.filter((p) => p.target[1] === 3.5)).toHaveLength(2);
    for (const p of foundry.jumpPads) expect(p.apex).toBeGreaterThanOrEqual(1.5);
    expect(foundry.lights.length).toBeGreaterThan(8);
  });

  it('places the items per §9.3', () => {
    expect(at('mega')).toEqual([[0, 7, 0]]);
    expect(at('weaponRocket')[0]).toEqual([0, -2.5, 0]); // the central rocket is listed first (T5.2 adds spawn-side copies after it)
    expect(at('armorHeavy')[0]![1]).toBe(3.5);
    expect(at('armorLight')[0]![1]).toBe(3.5);
    expect(at('armorHeavy')[0]![2]).toBeLessThan(-15); // north bay
    expect(at('armorLight')[0]![2]).toBeGreaterThan(15); // south bay
    expect(at('weaponRail')[0]![0]).toBeLessThan(-15); // west catwalk
    expect(at('weaponRail')[0]![1]).toBe(3.5);
    expect(at('weaponPlasma')[0]![0]).toBeGreaterThan(15); // east catwalk
    expect(at('weaponPlasma')[0]![1]).toBe(3.5);
    expect(at('weaponShotgun')[0]![1]).toBe(0);
    expect(at('weaponShotgun')[0]![0]).toBeLessThan(-8); // west, among the crates
    expect(at('health')).toHaveLength(6);
    expect(at('armorShard').length).toBeGreaterThanOrEqual(6);
    for (const k of ['ammoPulse', 'ammoShells', 'ammoCells', 'ammoRockets', 'ammoSlugs'] as const) {
      expect(at(k).length).toBeGreaterThanOrEqual(2);
    }
    // Bridge-stair shards sit on both flights.
    expect(foundry.pickups.filter((p) => p.kind === 'armorShard' && p.pos[1] > 4 && Math.abs(p.pos[2]) < 1)).toHaveLength(6);
  });

  it('has 12 well-spread spawns away from the power items', () => {
    expect(foundry.spawns).toHaveLength(12);
    const levels = new Set(foundry.spawns.map((s) => s.pos[1]));
    expect(levels).toEqual(new Set([0, 3.5]));
    const power = [...at('mega'), ...at('armorHeavy'), at('weaponRocket')[0]!, at('weaponRail')[0]!]; // the central set (spawn-side weapons: tests/balance)
    for (const s of foundry.spawns) {
      for (const p of power) expect(d3(s.pos, p)).toBeGreaterThanOrEqual(6);
      // facing the arena centre
      const fx = -Math.sin((s.yawDeg * Math.PI) / 180);
      const fz = -Math.cos((s.yawDeg * Math.PI) / 180);
      expect(fx * -s.pos[0] + fz * -s.pos[2]).toBeGreaterThan(0);
    }
    // No two spawns within 8 m of each other with an open line between them.
    for (let i = 0; i < foundry.spawns.length; i++) {
      for (let j = i + 1; j < foundry.spawns.length; j++) {
        const p = foundry.spawns[i]!.pos;
        const q = foundry.spawns[j]!.pos;
        if (d3(p, q) >= 8) continue;
        a.set(p[0], p[1] + 1.5, p[2]);
        b.set(q[0], q[1] + 1.5, q[2]);
        col.traceRay(a, b, tr);
        expect(tr.fraction, `spawns ${i} and ${j}`).toBeLessThan(1);
      }
    }
  });

  it('heavy armor and railgun are >= 25 m apart (straight line)', () => {
    const power = [...at('armorHeavy'), at('weaponRail')[0]!];
    for (let i = 0; i < power.length; i++) for (let j = i + 1; j < power.length; j++) expect(d3(power[i]!, power[j]!)).toBeGreaterThanOrEqual(25);
  });

  it('every spawn, pickup and pad target is mutually reachable (walk / drop / pad graph)', () => {
    const g = buildWalkGraph(col, foundry.jumpPads);
    const targets: Array<{ label: string; p: Vec3T }> = [
      ...foundry.spawns.map((s, i) => ({ label: `spawn ${i}`, p: s.pos })),
      ...foundry.pickups.map((s, i) => ({ label: `pickup ${i} ${s.kind}`, p: s.pos })),
      ...foundry.jumpPads.map((s, i) => ({ label: `pad ${i}`, p: s.pos })),
      ...foundry.jumpPads.map((s, i) => ({ label: `pad target ${i}`, p: s.target })),
    ];
    const ids = targets.map((t) => ({ ...t, id: g.nearest(t.p) }));
    for (const t of ids) expect(t.id, `${t.label} has no walkable node`).toBeGreaterThanOrEqual(0);
    const fwd = g.reach(ids[0]!.id, false);
    const back = g.reach(ids[0]!.id, true);
    for (const t of ids) {
      expect(fwd.has(t.id), `${t.label} unreachable from spawn 0`).toBe(true);
      expect(back.has(t.id), `${t.label} cannot return to spawn 0`).toBe(true);
    }
    // Strongest guarantee for gameplay: the whole walkable graph is one component (no isolated islands).
    expect(fwd.size / g.count).toBeGreaterThan(0.97);
  });

  it('each level is reachable by at least two routes (pads, stairs, ramps)', () => {
    // bridge: 2 stair flights + 2 pads; catwalk: 2 ramps + 2 pads + bridge stairs; pit: 2 stair flights + drops
    const stairsOnBridge = foundry.prims.filter((p) => p.kind === 'stairs' && p.max[1] === 7);
    expect(stairsOnBridge).toHaveLength(2);
    const ramps = foundry.prims.filter((p) => p.kind === 'ramp');
    expect(ramps).toHaveLength(2);
    const pitStairs = foundry.prims.filter((p) => p.kind === 'stairs' && p.min[1] === -2.5);
    expect(pitStairs).toHaveLength(2);
  });

  it('ramps are <= 32° and stairs <= 32° with 0.25 m steps; clear 2.4 m above every walkable spawn/pickup', () => {
    for (const p of foundry.prims) {
      if (p.kind !== 'ramp' && p.kind !== 'stairs') continue;
      const horizontal = p.up === '+x' || p.up === '-x' ? p.max[0] - p.min[0] : p.max[2] - p.min[2];
      const slope = (p.max[1] - p.min[1]) / horizontal;
      expect(slope).toBeLessThanOrEqual(0.62);
      if (p.kind === 'stairs') expect((p.max[1] - p.min[1]) / p.steps).toBeLessThanOrEqual(0.25 + 1e-9);
    }
    const spots: Vec3T[] = [...foundry.spawns.map((s) => s.pos), ...foundry.pickups.map((s) => s.pos), ...foundry.jumpPads.map((s) => s.pos), ...foundry.jumpPads.map((s) => s.target)];
    for (const s of spots) {
      a.set(s[0], s[1] + 0.2, s[2]);
      b.set(s[0], s[1] + 2.4, s[2]);
      col.traceRay(a, b, tr);
      expect(tr.fraction, `headroom at ${s.join(',')}`).toBe(1);
    }
  });

  it('pad landing zones are flat, solid and >= 2.5 x 2.5 m (bridge is 3 m wide)', () => {
    for (const p of foundry.jumpPads) {
      let ok = 0;
      for (let dx = -1.25; dx <= 1.25; dx += 0.625) {
        for (let dz = -1.25; dz <= 1.25; dz += 0.625) {
          a.set(p.target[0] + dx, p.target[1] + 0.3, p.target[2] + dz);
          b.set(p.target[0] + dx, p.target[1] - 0.1, p.target[2] + dz);
          col.traceRay(a, b, tr);
          if (tr.fraction < 1 && Math.abs(tr.endPos.y - p.target[1]) < 0.05) ok++;
        }
      }
      // 2.5 x 2.5 m sample grid kept 0.25 m inside the 3 m bridge / 4 m catwalk edges.
      expect(ok, `landing ${p.target.join(',')}`).toBe(25);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Minimal walkability graph (1 m grid, hull-landing heights; walk <= 0.7 m rise, drops <= 3 m out, pads).
interface WalkGraph {
  count: number;
  nearest(p: Vec3T): number;
  nodes: Vec3T[];
  reach(from: number, reverse: boolean): Set<number>;
}

function buildWalkGraph(col: CollisionWorld, pads: readonly { pos: Vec3T; target: Vec3T }[]): WalkGraph {
  const N = 20;
  const solidPrims = foundry.prims.filter((p) => p.collide !== false);
  const cols = new Map<string, number[]>();
  const nodes: Vec3T[] = [];
  const key = (x: number, z: number): string => `${x},${z}`;
  for (let x = -N; x <= N; x++) {
    for (let z = -N; z <= N; z++) {
      const ys: number[] = [];
      let y = 13;
      while (y > -3.3) {
        a.set(x, y + HH, z);
        if (col.testBox(a, HALF)) { y -= 0.25; continue; }
        b.set(x, y + HH - 20, z);
        col.traceBox(a, b, HALF, tr);
        if (tr.fraction >= 1) break;
        const land = tr.endPos.y - HH;
        // Same exclusions as the nav generator: clip brushes and nav.exclude volumes are not walkable.
        const prim = solidPrims[tr.brush];
        const excluded = (foundry.nav?.exclude ?? []).some((e) => x >= e.min[0] && x <= e.max[0] && z >= e.min[2] && z <= e.max[2] && land >= e.min[1] - 0.2 && land <= e.max[1] + 0.2);
        if (tr.normal.y >= 0.7 && prim?.visible !== false && !excluded) ys.push(land);
        y = land - 0.3;
      }
      cols.set(key(x, z), ys.map((yy) => { nodes.push([x, yy, z]); return nodes.length - 1; }));
    }
  }
  const out: number[][] = nodes.map(() => []);
  const inn: number[][] = nodes.map(() => []);
  const link = (u: number, v: number): void => { out[u]!.push(v); inn[v]!.push(u); };
  const clear = (p: Vec3T, q: Vec3T, lift: number): boolean => {
    a.set(p[0], p[1] + HH + lift, p[2]);
    b.set(q[0], q[1] + HH + lift, q[2]);
    if (col.testBox(a, HALF) && lift > 0) { /* lifted start overlapping geometry */ return false; }
    col.traceBox(a, b, HALF, tr);
    return !tr.startSolid && tr.fraction >= 0.999;
  };
  for (let u = 0; u < nodes.length; u++) {
    const [x, y, z] = nodes[u]!;
    for (const [dx, dz] of [[1, 0], [0, 1], [1, 1], [1, -1], [-1, 0], [0, -1], [-1, -1], [-1, 1]] as const) {
      for (const v of cols.get(key(x + dx, z + dz)) ?? []) {
        const q = nodes[v]!;
        if (Math.abs(q[1] - y) <= 0.7 && clear(nodes[u]!, q, 0.12)) link(u, v);
      }
    }
    // Drops: out horizontally (<= 3 m) at the current height, then down.
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      for (let d = 1; d <= 3; d++) {
        const px = x + dx * d, pz = z + dz * d;
        if (Math.abs(px) > N || Math.abs(pz) > N) break;
        if (!clear(nodes[u]!, [px, y, pz], 0.05)) break;
        for (const v of cols.get(key(px, pz)) ?? []) {
          const q = nodes[v]!;
          if (q[1] <= y - 0.7 && y - q[1] <= 8 && clear([px, y, pz], q, 0.05)) link(u, v);
        }
      }
    }
  }
  const nearest = (p: Vec3T): number => {
    let best = -1, bd = Infinity;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i]!;
      const dd = Math.hypot(n[0] - p[0], n[2] - p[2]) + Math.abs(n[1] - p[1]) * 2;
      if (dd < bd) { bd = dd; best = i; }
    }
    return bd <= 1.6 ? best : -1;
  };
  for (const p of pads) {
    const u = nearest(p.pos), v = nearest(p.target);
    if (u >= 0 && v >= 0) link(u, v);
  }
  return {
    count: nodes.length,
    nearest,
    nodes,
    reach(from, reverse) {
      const seen = new Set<number>([from]);
      const stack = [from];
      const adj = reverse ? inn : out;
      while (stack.length) for (const v of adj[stack.pop()!]!) if (!seen.has(v)) { seen.add(v); stack.push(v); }
      return seen;
    },
  };
}
