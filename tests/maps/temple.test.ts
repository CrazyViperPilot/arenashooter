import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { GRAVITY, SIM_DT, STEP_HEIGHT } from '../../src/config/constants';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { PICKUPS } from '../../src/config/pickups';
import { generateNavGraph } from '../../src/ai/navgraph/generate';
import type { NavLink } from '../../src/ai/navgraph/NavGraph';
import { buildColliders } from '../../src/maps/builders/colliders';
import type { Prim } from '../../src/maps/MapDef';
import { temple } from '../../src/maps/temple';
import { validateMap } from '../../src/maps/validate';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { createTrace } from '../../src/sim/collision/trace';
import { computeLaunch } from '../../src/sim/jumpPads';
import { placeRigAtSpawn } from '../../src/sim/tracking';
import { World } from '../../src/sim/World';
import { AREAS, areaOf, standable, type Area } from './templeUsage';

const col = new CollisionWorld(buildColliders(temple));
const nav = generateNavGraph(temple, col);
const dist = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
const level = (y: number): 0 | 1 | 2 => (y > 8.5 ? 2 : y > 3.5 ? 1 : 0);
const launchOf = (i: number): Vector3 => {
  const p = temple.jumpPads[i]!;
  return computeLaunch(new Vector3(...p.pos), new Vector3(...p.target), p.apex, GRAVITY, new Vector3());
};

describe('GALE TEMPLE', () => {
  it('passes validateMap and keeps the 44 x 44 m footprint', () => {
    expect(validateMap(temple)).toEqual([]);
    expect(temple.id).toBe('temple');
    expect(temple.theme).toBe('temple');
    expect(temple.killY).toBeLessThan(temple.bounds.min[1]);
    for (const p of temple.prims) {
      if (p.kind !== 'box') continue;
      for (const k of [0, 2] as const) {
        expect(p.min[k]).toBeGreaterThanOrEqual(-22);
        expect(p.max[k]).toBeLessThanOrEqual(22);
      }
    }
  });

  it('has 180 degree symmetric collision', () => {
    const r = (v: number): number => Math.round(v * 1000) / 1000 + 0;
    const key = (p: Prim, flip: 1 | -1): string => {
      if (p.kind === 'cylinder') return ['c', r(flip * p.base[0]), r(p.base[1]), r(flip * p.base[2]), p.radius, p.height].join();
      if (p.kind === 'obb' || p.kind === 'prism') throw new Error('unexpected ' + p.kind);
      const x = [r(flip * p.min[0]), r(flip * p.max[0])].sort((a, b) => a - b), z = [r(flip * p.min[2]), r(flip * p.max[2])].sort((a, b) => a - b);
      const up = p.kind === 'box' ? '' : flip === 1 ? p.up : (p.up[0] === '+' ? '-' : '+') + p.up[1];
      return [p.kind, up, x, r(p.min[1]), r(p.max[1]), z].join();
    };
    expect(temple.prims.map((p) => key(p, -1)).sort()).toEqual(temple.prims.map((p) => key(p, 1)).sort());
  });

  it('has 12 spawns 8 m apart, 6 m from the power items, on two levels', () => {
    expect(temple.spawns).toHaveLength(12);
    expect(new Set(temple.spawns.map((s) => s.pos[1])).size).toBe(2);
    const power = (['mega', 'armorHeavy', 'weaponRocket', 'weaponRail'] as const).map((k) => temple.pickups.find((p) => p.kind === k)!);
    temple.spawns.forEach((s, i) => {
      for (const o of temple.spawns.slice(i + 1)) expect(dist(s.pos, o.pos)).toBeGreaterThanOrEqual(8);
      for (const p of power) expect(dist(s.pos, p.pos), p.kind).toBeGreaterThanOrEqual(6);
      expect(temple.pickups.some((p) => p.kind.startsWith('weapon') && dist(s.pos, p.pos) >= 4 && dist(s.pos, p.pos) <= 12), 'spawn ' + i).toBe(true);
    });
  });

  it('offers every pickup kind and three of each weapon; mega on the platform, heavy armour far away', () => {
    const of = (kind: string) => temple.pickups.filter((p) => p.kind === kind);
    for (const k of Object.keys(PICKUPS)) expect(of(k).length, k).toBeGreaterThanOrEqual(1);
    for (const k of ['weaponRocket', 'weaponRail', 'weaponPlasma', 'weaponShotgun']) expect(of(k).length, k).toBeGreaterThanOrEqual(3);
    expect(of('mega').map((p) => p.pos)).toEqual([[0, 9, 0]]);
    expect(of('armorHeavy')).toHaveLength(1);
    expect(dist(of('mega')[0]!.pos, of('armorHeavy')[0]!.pos)).toBeGreaterThanOrEqual(20);
    expect(dist(of('weaponRail')[0]!.pos, of('armorHeavy')[0]!.pos)).toBeGreaterThanOrEqual(25);
  });

  it('keeps stairs at 32 degrees or less and both floors 2.4 m clear', () => {
    const t = createTrace();
    for (const p of temple.prims) {
      if (p.kind !== 'stairs' && p.kind !== 'ramp') continue;
      const run = p.up[1] === 'x' ? p.max[0] - p.min[0] : p.max[2] - p.min[2];
      expect((p.max[1] - p.min[1]) / run).toBeLessThanOrEqual(0.62);
      if (p.kind === 'stairs') expect((p.max[1] - p.min[1]) / p.steps).toBeLessThanOrEqual(STEP_HEIGHT);
    }
    for (const n of nav.nodes) {
      col.traceRay(new Vector3(n.pos.x, n.pos.y + 0.3, n.pos.z), new Vector3(n.pos.x, n.pos.y + 2.4, n.pos.z), t);
      expect(t.fraction, 'head room at ' + n.pos.toArray()).toBe(1);
    }
  });

  it('has exactly one long lane: 38 m along east-west, nothing over 36 m anywhere else', () => {
    const t = createTrace();
    const free = (a: Vector3, b: Vector3): boolean => { col.traceRay(a, b, t); return t.fraction >= 1; };
    expect(free(new Vector3(-19, 1.6, 1.8), new Vector3(19, 1.6, 1.8))).toBe(true);
    const eyes = nav.nodes.map((n) => new Vector3(n.pos.x, n.pos.y + 1.6, n.pos.z));
    for (const [i, a] of eyes.entries()) for (const b of eyes.slice(i + 1)) {
      if (a.distanceTo(b) < 36) continue;
      const lane = Math.abs(a.z) < 5 && Math.abs(b.z) < 5; // on the ground or through the stair halls above it
      if (!lane) expect(free(a, b), a.toArray() + ' -> ' + b.toArray()).toBe(false);
    }
  });
});

describe('GALE TEMPLE navigation', () => {
  it('stays within 420 nodes without warnings and holds every spawn, item and pad', () => {
    expect(nav.nodes.length).toBeLessThanOrEqual(420);
    expect(nav.stats!.warnings).toEqual([]);
    const has = (k: 'spawn' | 'pickup' | 'pad', n: number): void => {
      expect(new Set(nav.nodes.map((v) => v[k]).filter((v) => v >= 0)).size, k).toBe(n);
    };
    has('spawn', temple.spawns.length);
    has('pickup', temple.pickups.length);
    has('pad', temple.jumpPads.length);
  });

  /** Nodes reachable from the first spawn when only `use` links count. */
  const reach = (use: (l: NavLink) => boolean): Set<number> => {
    const start = nav.nodes.find((n) => n.spawn === 0)!.id;
    const seen = new Set([start]), todo = [start];
    while (todo.length) for (const id of nav.nodes[todo.pop()!]!.links) {
      const l = nav.links[id]!;
      if (use(l) && !seen.has(l.to)) { seen.add(l.to); todo.push(l.to); }
    }
    return seen;
  };

  it('reaches every area and level on foot, without a single pad', () => {
    const on = reach((l) => l.kind === 'walk');
    const nodes = nav.nodes.filter((n) => on.has(n.id));
    expect(new Set(nodes.map((n) => level(n.pos.y)))).toEqual(new Set([0, 1, 2]));
    expect(new Set(nodes.map((n) => areaOf(n.pos.x, n.pos.z)))).toEqual(new Set(AREAS));
    for (const n of nav.nodes) if (n.spawn >= 0 || n.pickup >= 0) expect(on.has(n.id), 'node ' + n.pos.toArray()).toBe(true);
  });

  it('gives every level at least two ways up, one of them stairs, and every area two exits', () => {
    for (const y of [4.5, 9]) {
      const stairs = temple.prims.filter((p) => p.kind === 'stairs' && Math.abs(p.max[1] - y) < 0.01).length;
      const pads = temple.jumpPads.filter((p) => p.target[1] === y && p.pos[1] < y).length;
      expect(stairs).toBeGreaterThanOrEqual(2);
      expect(pads).toBeGreaterThanOrEqual(2);
    }
    const exits = new Map<Area, Set<Area>>(AREAS.map((a) => [a, new Set()]));
    for (const l of nav.links) {
      if (l.kind !== 'walk') continue;
      const a = nav.nodes[l.from]!.pos, b = nav.nodes[l.to]!.pos;
      const from = areaOf(a.x, a.z), to = areaOf(b.x, b.z);
      if (from !== to) exits.get(from)!.add(to);
    }
    for (const [area, to] of exits) expect(to.size, area).toBeGreaterThanOrEqual(2);
  });
});

describe('GALE TEMPLE updrafts', () => {
  it('has the twelve commissioned pads: room, ring, platform and hall routes', () => {
    const kinds = temple.jumpPads.map((p) => level(p.pos[1]) + '>' + level(p.target[1]) + ' ' + areaOf(p.pos[0], p.pos[2]).split(' ')[0]);
    expect(kinds.filter((k) => k === '0>1 room')).toHaveLength(4);
    expect(kinds.filter((k) => k === '1>1 room')).toHaveLength(4);
    expect(kinds.filter((k) => k === '0>2 hall')).toHaveLength(2);
    expect(kinds.filter((k) => k === '0>1 ring')).toHaveLength(2);
    expect(kinds).toHaveLength(12);
  });

  it('flies at 10 m/s or less over the ground and lands on a flat 3 x 3 m field', () => {
    const t = createTrace();
    temple.jumpPads.forEach((p, i) => {
      const v = launchOf(i);
      expect(Math.hypot(v.x, v.z), 'pad ' + i).toBeLessThanOrEqual(10);
      for (let x = -1.5; x <= 1.5; x += 0.5) for (let z = -1.5; z <= 1.5; z += 0.5) {
        // 1 cm inside the field, so that a field ending flush with a deck edge does not graze it
        const px = p.target[0] + x * 0.993, pz = p.target[2] + z * 0.993;
        col.traceRay(new Vector3(px, p.target[1] + 1, pz), new Vector3(px, p.target[1] - 1, pz), t);
        expect(t.endPos.y, `pad ${i} field ${x} ${z}`).toBeCloseTo(p.target[1], 2);
      }
    });
  });

  it('keeps walking routes off the discs: no walk or drop link ends on a pad other than the approach to its centre', () => {
    for (const l of nav.links) {
      if (l.kind !== 'walk' && l.kind !== 'drop') continue;
      const n = nav.nodes[l.to]!;
      if (n.pad >= 0) continue;
      for (const p of temple.jumpPads) {
        if (Math.abs(p.pos[1] - n.pos.y) < 0.5) expect(Math.hypot(p.pos[0] - n.pos.x, p.pos[2] - n.pos.z), n.pos.toArray() + '').toBeGreaterThan(p.radius);
      }
    }
  });

  it('lands on target from the centre and from eight points near the rim', () => {
    const world = new World(temple, col, validateMatchConfig({ ...DEFAULT_MATCH, mapId: 'temple', botCount: 0, dummies: 0 }));
    world.start();
    world.match.phase = 'playing';
    const a = world.actors[0]!;
    temple.jumpPads.forEach((pad, i) => {
      for (let k = 0; k < 9; k++) {
        const r = k === 8 ? 0 : pad.radius * 0.9, w = (k * Math.PI) / 4;
        a.pos.set(...standable(pad.pos, Math.cos(w) * r, Math.sin(w) * r));
        placeRigAtSpawn(a, a.pos, 0);
        a.prevPos.copy(a.pos);
        a.lastFreePos.copy(a.pos);
        a.vel.set(0, 0, 0);
        a.grounded = true;
        a.padLockUntil = a.padCooldownUntil = -1;
        let landed = false;
        for (let t = 0; t < Math.ceil(4 / SIM_DT) && !landed; t++) {
          world.step();
          landed = a.padCooldownUntil >= 0 && a.grounded && world.time >= a.padLockUntil;
        }
        const label = `pad ${i} start ${k}`;
        expect(landed && a.alive, label).toBe(true);
        expect(Math.abs(a.pos.y - pad.target[1]), label).toBeLessThan(0.05);
        expect(Math.hypot(a.pos.x - pad.target[0], a.pos.z - pad.target[2]), label).toBeLessThanOrEqual(pad.radius + 0.6);
      }
    });
  });
});

it('GALE TEMPLE is closed for bodies: no blast throws anyone onto a roof', () => {
  // Rays from everywhere below the openings: up and slightly tilted, all end in the arena.
  const t = createTrace();
  for (let x = -21; x <= 21; x += 0.7) for (let z = -21; z <= 21; z += 0.7) {
    const from = new Vector3(x, 9.6, z);
    if (col.testBox(from, new Vector3(0.01, 0.01, 0.01))) continue;
    col.traceRay(from, new Vector3(x, 20, z), t);
    expect(t.fraction, `open sky at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeLessThan(1);
  }
});
