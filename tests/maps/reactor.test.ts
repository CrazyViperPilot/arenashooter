import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { HULL_HALF_WIDTH, HULL_HEIGHT, STEP_HEIGHT } from '../../src/config/constants';
import { buildColliders } from '../../src/maps/builders/colliders';
import { buildMapGeometry, countTriangles } from '../../src/maps/builders/geometry';
import { reactor } from '../../src/maps/reactor';
import { validateMap } from '../../src/maps/validate';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { createTrace } from '../../src/sim/collision/trace';
import { MAPS } from '../../src/maps/registry';
import type { Vec3T } from '../../src/core/types';

const col = new CollisionWorld(buildColliders(reactor));
const tr = createTrace();
const HALF = new Vector3(HULL_HALF_WIDTH, HULL_HEIGHT / 2, HULL_HALF_WIDTH);
const a = new Vector3();
const b = new Vector3();

describe('CRYO REACTOR', () => {
  it('is registered and passes validateMap (incl. simulated pad landings)', () => {
    expect(MAPS.reactor).toBe(reactor);
    expect(validateMap(reactor, col)).toEqual([]);
  });

  it('stays inside the triangle budget', () => {
    const tris = countTriangles(buildMapGeometry(reactor));
    expect(tris).toBeGreaterThan(1000);
    expect(tris).toBeLessThanOrEqual(60000);
  });

  it('has 8-10 spawns on several levels, facing the arena', () => {
    expect(reactor.spawns.length).toBeGreaterThanOrEqual(8);
    expect(reactor.spawns.length).toBeLessThanOrEqual(10);
    expect(new Set(reactor.spawns.map((s) => s.pos[1])).size).toBeGreaterThanOrEqual(2);
    for (const s of reactor.spawns) {
      const yaw = (s.yawDeg * Math.PI) / 180;
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      expect(fx * -s.pos[0] + fz * -s.pos[2]).toBeGreaterThan(0); // forward points toward the centre
    }
  });

  it('keeps spawns apart: no two within 8 m with a clear line of sight', () => {
    const s = reactor.spawns;
    for (let i = 0; i < s.length; i++) {
      for (let j = i + 1; j < s.length; j++) {
        a.set(s[i]!.pos[0], s[i]!.pos[1] + 1.6, s[i]!.pos[2]);
        b.set(s[j]!.pos[0], s[j]!.pos[1] + 1.6, s[j]!.pos[2]);
        if (a.distanceTo(b) >= 8) continue;
        col.traceRay(a, b, tr);
        expect(tr.fraction, `spawns ${i} and ${j}`).toBeLessThan(1);
      }
    }
  });

  it('places power items per §9.4 and keeps spawns >= 6 m from mega / heavy armor', () => {
    const at = (k: string) => reactor.pickups.filter((p) => p.kind === k);
    expect(at('mega')).toHaveLength(1);
    expect(at('mega')[0]!.pos).toEqual([0, 8, 0]); // core cap
    expect(at('armorHeavy')[0]!.pos[1]).toBeLessThan(0); // trench
    expect(at('weaponShotgun')[0]!.pos[1]).toBeLessThan(0); // trench
    expect(at('weaponRail')[0]!.pos[1]).toBe(4); // mid ring
    expect(at('weaponPlasma')[0]!.pos[1]).toBe(4);
    expect(at('weaponRocket')[0]!.pos[1]).toBe(0); // ground ring
    expect(at('armorLight').length).toBeGreaterThanOrEqual(2);
    expect(at('health')).toHaveLength(6);
    expect(at('armorShard').length).toBeGreaterThanOrEqual(6);
    for (const k of ['ammoPulse', 'ammoShells', 'ammoCells', 'ammoRockets', 'ammoSlugs']) expect(at(k).length).toBeGreaterThanOrEqual(2);
    for (const p of [...at('mega'), ...at('armorHeavy')]) {
      for (const s of reactor.spawns) expect(Math.hypot(p.pos[0] - s.pos[0], p.pos[1] - s.pos[1], p.pos[2] - s.pos[2])).toBeGreaterThanOrEqual(6);
    }
  });

  it('has 2-4 jump pads with flat 3 x 3 m landing zones', () => {
    expect(reactor.jumpPads.length).toBeGreaterThanOrEqual(2);
    expect(reactor.jumpPads.length).toBeLessThanOrEqual(4);
    for (const pad of reactor.jumpPads) {
      for (const [dx, dz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5], [0, 0]] as const) {
        a.set(pad.target[0] + dx, pad.target[1] + 0.5, pad.target[2] + dz);
        b.set(a.x, pad.target[1] - 0.5, a.z);
        col.traceRay(a, b, tr);
        expect(tr.fraction, `landing corner ${dx},${dz} of pad target ${pad.target}`).toBeLessThan(1);
        expect(a.y + (b.y - a.y) * tr.fraction).toBeCloseTo(pad.target[1], 1);
      }
    }
  });

  it('every spawn and pickup is mutually reachable (grid walk graph with steps, ramps, drops and pads)', () => {
    const CELL = 1;
    const origin = -22;
    const n = 44;
    const floors: { x: number; y: number; z: number; id: number }[][] = Array.from({ length: n * n }, () => []);
    const nodes: { x: number; y: number; z: number }[] = [];
    const cellOf = (v: number): number => Math.floor((v - origin) / CELL);
    for (let ix = 0; ix < n; ix++) {
      for (let iz = 0; iz < n; iz++) {
        const x = origin + (ix + 0.5) * CELL;
        const z = origin + (iz + 0.5) * CELL;
        let feet = 15.5;
        for (let guard = 0; guard < 12 && feet > -3; guard++) {
          a.set(x, feet + HULL_HEIGHT / 2, z);
          if (col.testBox(a, HALF)) { feet -= 0.25; continue; }
          b.set(x, a.y - 40, z);
          col.traceBox(a, b, HALF, tr);
          if (tr.fraction >= 1) break;
          const fy = tr.endPos.y - HULL_HEIGHT / 2;
          if (tr.normal.y >= 0.7 && fy > -1.6) {
            const id = nodes.length;
            nodes.push({ x, y: fy, z });
            floors[ix * n + iz]!.push({ x, y: fy, z, id });
          }
          feet = fy - 0.3;
        }
      }
    }
    expect(nodes.length).toBeGreaterThan(800);

    const adj: number[][] = nodes.map(() => []);
    const clear = (p: Vec3T, q: Vec3T, lift: number): boolean => {
      a.set(p[0], p[1] + HULL_HEIGHT / 2 + lift, p[2]);
      b.set(q[0], q[1] + HULL_HEIGHT / 2 + lift, q[2]);
      col.traceBox(a, b, HALF, tr);
      return tr.fraction >= 1 && !tr.startSolid;
    };
    for (let ix = 0; ix < n; ix++) {
      for (let iz = 0; iz < n; iz++) {
        for (const f of floors[ix * n + iz]!) {
          for (let dx = -1; dx <= 1; dx++) {
            for (let dz = -1; dz <= 1; dz++) {
              if (dx === 0 && dz === 0) continue;
              const jx = ix + dx, jz = iz + dz;
              if (jx < 0 || jz < 0 || jx >= n || jz >= n) continue;
              const dist = Math.hypot(dx, dz) * CELL;
              for (const g of floors[jx * n + jz]!) {
                const dy = g.y - f.y;
                if (Math.abs(dy) > 0.62 * dist + 0.05) continue;
                if (clear([f.x, f.y, f.z], [g.x, g.y, g.z], STEP_HEIGHT + 0.02)) adj[f.id]!.push(g.id);
              }
              // drops: walk off an edge (up to 3 m out) and fall to the first floor below (<= 8 m)
              for (let r = 1; r <= 3; r++) {
                const kx = ix + dx * r, kz = iz + dz * r;
                if (kx < 0 || kz < 0 || kx >= n || kz >= n) break;
                const below = floors[kx * n + kz]!.filter((g) => g.y < f.y - STEP_HEIGHT - 0.3 && g.y > f.y - 8);
                if (below.length === 0) continue;
                const g = below.reduce((m, c) => (c.y > m.y ? c : m));
                const hx = f.x + dx * r * CELL, hz = f.z + dz * r * CELL;
                if (clear([f.x, f.y, f.z], [hx, f.y, hz], STEP_HEIGHT + 0.02) && clear([hx, f.y, hz], [g.x, g.y, g.z], 0.3)) {
                  adj[f.id]!.push(g.id);
                  break;
                }
              }
            }
          }
        }
      }
    }
    const nearest = (p: Vec3T): number => {
      let best = -1, bd = Infinity;
      const ix = cellOf(p[0]), iz = cellOf(p[2]);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const jx = ix + dx, jz = iz + dz;
          if (jx < 0 || jz < 0 || jx >= n || jz >= n) continue;
          for (const g of floors[jx * n + jz]!) {
            const d = Math.hypot(g.x - p[0], g.z - p[2]) + Math.abs(g.y - p[1]) * 3;
            if (d < bd) { bd = d; best = g.id; }
          }
        }
      }
      return best;
    };
    for (const pad of reactor.jumpPads) {
      const from = nearest(pad.pos), to = nearest(pad.target);
      expect(from).toBeGreaterThanOrEqual(0);
      expect(to).toBeGreaterThanOrEqual(0);
      adj[from]!.push(to);
    }
    const reach = (start: number, graph: number[][]): Set<number> => {
      const seen = new Set<number>([start]);
      const q = [start];
      while (q.length) for (const m of graph[q.pop()!]!) if (!seen.has(m)) { seen.add(m); q.push(m); }
      return seen;
    };
    const radj: number[][] = nodes.map(() => []);
    adj.forEach((l, i) => l.forEach((j) => radj[j]!.push(i)));
    const spots: { label: string; pos: Vec3T }[] = [
      ...reactor.spawns.map((s, i) => ({ label: `spawn ${i}`, pos: s.pos })),
      ...reactor.pickups.map((p, i) => ({ label: `pickup ${i} ${p.kind}`, pos: p.pos })),
    ];
    const root = nearest(reactor.spawns[0]!.pos);
    const fwd = reach(root, adj);
    const back = reach(root, radj);
    for (const s of spots) {
      const id = nearest(s.pos);
      expect(id, s.label).toBeGreaterThanOrEqual(0);
      expect(fwd.has(id), `${s.label} reachable from spawn 0`).toBe(true);
      expect(back.has(id), `${s.label} can return to spawn 0`).toBe(true);
    }
  });
});
