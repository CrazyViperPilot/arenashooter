import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { GRAVITY, HULL_HALF_WIDTH, HULL_HEIGHT, SIM_DT } from '../../src/config/constants';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { ITEM_KINDS } from '../../src/config/pickups';
import { generateNavGraph } from '../../src/ai/navgraph/generate';
import type { NavLink } from '../../src/ai/navgraph/NavGraph';
import { academy, BED_Y, CELLAR_Y, GALLERY_Y, HALL_Y, HEIGHTS, KILL_Y, LID_Y, OUT, RAIL_H, RAILS, SCONCES, TOWER_Y, WALL, WELL } from '../../src/maps/academy';
import { buildColliders } from '../../src/maps/builders/colliders';
import { validateMap } from '../../src/maps/validate';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { createTrace } from '../../src/sim/collision/trace';
import { computeLaunch } from '../../src/sim/jumpPads';
import { World } from '../../src/sim/World';
import { place } from '../sim/testWorld';

const col = new CollisionWorld(buildColliders(academy));
const nav = generateNavGraph(academy, col);
const dist = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
const of = (kind: string) => academy.pickups.filter((p) => p.kind === kind);
const t = createTrace(), hull = new Vector3(HULL_HALF_WIDTH, HULL_HEIGHT / 2, HULL_HALF_WIDTH);
/** Height of the first floor below a point, -Infinity over the river. */
const below = (x: number, y: number, z: number): number => {
  col.traceRay(new Vector3(x, y, z), new Vector3(x, KILL_Y - 1, z), t);
  return t.fraction === 1 ? -Infinity : t.endPos.y;
};
/** Cellar, hall, gallery, towers as 0 to 3; places on stairs belong to the lower end. */
const storey = (y: number): number => HEIGHTS.filter((h) => y > h - 0.05).length - 1;

describe('SPELLWICK HALL', () => {
  it('passes validateMap and keeps the 44 x 44 m footprint', () => {
    expect(validateMap(academy)).toEqual([]);
    expect([academy.id, academy.theme]).toEqual(['academy', 'academy']);
    expect(academy.bounds.min).toEqual([-OUT, BED_Y, -OUT]);
    expect(OUT).toBe(22);
    expect(KILL_Y).toBeLessThan(BED_Y);
  });

  it('has 180 degree symmetric collision, spawns, pads and items', () => {
    const box = new Vector3(0.12, 0.12, 0.12), a = new Vector3(), b = new Vector3();
    for (let y = -4.3; y < 15; y += 0.47) for (let x = -21.7; x <= 21.7; x += 0.71) for (let z = 0.03; z <= 21.7; z += 0.71) {
      if (col.testBox(a.set(x, y, z), box) !== col.testBox(b.set(-x, y, -z), box)) expect.unreachable(`differs at ${a.toArray()}`);
    }
    const spots = (list: ReadonlyArray<{ pos: readonly number[] }>, f: 1 | -1): string[] => list.map((s) => [f * s.pos[0]!, s.pos[1]!, f * s.pos[2]!].map((v) => (v + 0).toFixed(3).replace(/^-0\.000$/, '0.000')).join()).sort();
    for (const list of [academy.jumpPads, academy.spawns, academy.pickups]) expect(spots(list, -1)).toEqual(spots(list, 1));
  });

  it('has 14 spawns on all four heights, 8 m apart, away from the power items', () => {
    expect(academy.spawns).toHaveLength(14);
    expect(new Set(academy.spawns.map((s) => s.pos[1]))).toEqual(new Set(HEIGHTS));
    const power = [...of('mega'), ...of('armorHeavy')];
    academy.spawns.forEach((s, i) => {
      for (const o of academy.spawns.slice(i + 1)) expect(dist(s.pos, o.pos), `spawn ${i}`).toBeGreaterThanOrEqual(8);
      for (const p of power) expect(dist(s.pos, p.pos), `${p.kind} at spawn ${i}`).toBeGreaterThanOrEqual(6);
      expect(academy.pickups.some((p) => p.kind.startsWith('weapon') && dist(s.pos, p.pos) <= 12), `spawn ${i}`).toBe(true);
    });
  });

  it('offers every pickup kind and at least four of each weapon; the prizes lie above each other, on the high bridge and between the cauldrons', () => {
    for (const k of ITEM_KINDS) expect(of(k).length, k).toBeGreaterThanOrEqual(1);
    for (const kind of ['weaponShotgun', 'weaponPlasma', 'weaponRocket', 'weaponRail']) expect(of(kind).length, kind).toBeGreaterThanOrEqual(4);
    expect(of('mega').map((p) => p.pos)).toEqual([[0, TOWER_Y, 0]]);
    expect(of('armorHeavy').map((p) => p.pos)).toEqual([[0, CELLAR_Y, 0]]);
    // The well is open from the bridge down to the cellar, and nobody falls out of the world: there is a floor below every place.
    for (const x of [-WELL.x + 0.2, 1.8, WELL.x - 0.2]) expect(below(x, TOWER_Y - 0.5, 1.9)).toBeCloseTo(CELLAR_Y, 2);
    for (let x = -20.7; x <= 20.7; x += 0.9) for (let z = -20.7; z <= 20.7; z += 0.9) expect(below(x, LID_Y - 0.3, z), `${x}, ${z}`).toBeGreaterThanOrEqual(CELLAR_Y - 0.01);
  });

  it('keeps stairs walkable (rise to run 0.62) and every floor 2.4 m clear', () => {
    for (const p of academy.prims) if (p.kind === 'stairs') {
      const run = p.up[1] === 'x' ? p.max[0] - p.min[0] : p.max[2] - p.min[2];
      expect((p.max[1] - p.min[1]) / run).toBeLessThanOrEqual(0.62);
    }
    for (const n of nav.nodes) {
      col.traceRay(new Vector3(n.pos.x, n.pos.y + 0.3, n.pos.z), new Vector3(n.pos.x, n.pos.y + 2.4, n.pos.z), t);
      expect(t.fraction, 'head room at ' + n.pos.toArray()).toBe(1);
    }
  });

  it('is closed all around and above', () => {
    const from = new Vector3(), to = new Vector3();
    for (let y = CELLAR_Y + 0.9; y < LID_Y - 1; y += 0.55) for (let i = 0; i < 120; i++) {
      const a = (i / 120) * Math.PI * 2;
      for (const r of [5, 11, 16, 19]) {
        from.set(Math.cos(a) * r, y, Math.sin(a) * r);
        if (col.testBox(from, hull)) continue;
        col.traceBox(from, to.set(Math.cos(a) * 45, y, Math.sin(a) * 45), hull, t);
        expect(t.fraction, `gap at ${from.toArray()}`).toBeLessThan(1);
        expect(Math.max(Math.abs(t.endPos.x), Math.abs(t.endPos.z))).toBeLessThan(WALL + 0.02);
      }
    }
    for (let x = -20; x <= 20; x += 1.1) for (let z = -20; z <= 20; z += 1.1) {
      if (col.testBox(from.set(x, 13.5, z), hull)) continue;
      col.traceBox(from, to.set(x, 30, z), hull, t);
      expect(t.fraction, `open above ${x}, ${z}`).toBeLessThan(1);
    }
  });

  it('hangs its lamps on walls, in front of them and not inside', () => {
    const inside = new Vector3(0.02, 0.02, 0.02), out = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;
    for (const l of academy.lights) expect(col.testBox(new Vector3(...l.pos), inside), String(l.pos)).toBe(false);
    for (const { at: [x, y, z], turn } of SCONCES) for (const u of [-0.25, 0, 0.25]) for (const v of [-0.7, 0]) {
      const [dx, dz] = out[turn];
      expect(col.testBox(new Vector3(x - dx * 0.1 + dz * u, y + v, z - dz * 0.1 + dx * u), inside), `no wall behind the bracket at ${x} ${y} ${z}`).toBe(true);
      expect(col.testBox(new Vector3(x + dx * 0.1 + dz * u, y + v, z + dz * 0.1 + dx * u), inside), `bracket at ${x} ${y} ${z} inside a wall`).toBe(false);
    }
  });
});

describe('SPELLWICK HALL navigation', () => {
  it('stays within 420 nodes without warnings and holds every spawn, item and pad', () => {
    expect(nav.nodes.length).toBeLessThanOrEqual(420);
    expect(nav.stats!.warnings).toEqual([]);
    const count = (k: 'spawn' | 'pickup' | 'pad'): number => new Set(nav.nodes.map((v) => v[k]).filter((v) => v >= 0)).size;
    expect(count('spawn')).toBe(academy.spawns.length);
    expect(count('pickup')).toBe(academy.pickups.length);
    expect(count('pad')).toBe(6);
  });

  const routes = (start: number, use: (l: NavLink) => boolean): Map<number, number> => {
    const best = new Map([[start, 0]]), todo = new Set([start]);
    while (todo.size) {
      const id = [...todo].reduce((a, b) => (best.get(a)! < best.get(b)! ? a : b));
      todo.delete(id);
      for (const li of nav.nodes[id]!.links) {
        const l = nav.links[li]!, d = best.get(id)! + nav.nodes[id]!.pos.distanceTo(nav.nodes[l.to]!.pos);
        if (use(l) && d < (best.get(l.to) ?? Infinity)) { best.set(l.to, d); todo.add(l.to); }
      }
    }
    return best;
  };

  it('reaches every node on foot, without a single pad, jump or drop', () => {
    const on = routes(nav.nodes.find((n) => n.spawn === 0)!.id, (l) => l.kind === 'walk');
    for (const n of nav.nodes) expect(on.has(n.id), 'node ' + n.pos.toArray()).toBe(true);
    expect(new Set(nav.nodes.map((n) => storey(n.pos.y))).size).toBe(HEIGHTS.length);
  });

  it('has no dead end: closing any single node leaves every spawn, item and pad connected without a jump', () => {
    const keep = nav.nodes.filter((n) => n.spawn >= 0 || n.pickup >= 0 || n.pad >= 0);
    for (const shut of nav.nodes) {
      const start = keep.find((n) => n !== shut && n.pad < 0)!.id;
      const seen = new Set([start]), todo = [start];
      while (todo.length) for (const li of nav.nodes[todo.pop()!]!.links) {
        const l = nav.links[li]!;
        if (l.kind !== 'jump' && l.to !== shut.id && !seen.has(l.to)) { seen.add(l.to); todo.push(l.to); }
      }
      for (const n of keep) if (n !== shut) expect(seen.has(n.id), `${n.pos.toArray()} without ${shut.pos.toArray()}`).toBe(true);
    }
  });

  it('keeps the two strongest items 25 m of running apart in both directions', () => {
    const node = (kind: string): number => nav.nodes.find((n) => n.pickup === academy.pickups.findIndex((p) => p.kind === kind))!.id;
    expect(routes(node('armorHeavy'), (l) => l.kind !== 'drop').get(node('mega'))!).toBeGreaterThanOrEqual(25);
    expect(routes(node('mega'), (l) => l.kind === 'walk').get(node('armorHeavy'))!).toBeGreaterThanOrEqual(25);
  });

  it('lets bots drop from the galleries into the hall and from there into the cellar', () => {
    const kinds = new Set(nav.links.filter((l) => l.kind === 'drop').map((l) => `${storey(nav.nodes[l.from]!.pos.y)}>${storey(nav.nodes[l.to]!.pos.y)}`));
    for (const k of ['2>1', '1>0']) expect(kinds.has(k), k).toBe(true);
  });
});

describe('SPELLWICK HALL in motion', () => {
  const start = (): World => {
    const w = new World(academy, col, validateMatchConfig({ ...DEFAULT_MATCH, mapId: 'academy', botCount: 0, dummies: 0 }));
    w.start();
    w.match.phase = 'playing';
    return w;
  };
  const world = start(), actor = world.actors[0]!;

  it('has six pads, two of each kind, at 11 m/s or less onto flat fields', () => {
    const kinds = academy.jumpPads.map((p) => `${p.pos[1]}>${p.target[1]}`).sort();
    expect(kinds).toEqual([[CELLAR_Y, GALLERY_Y], [HALL_Y, TOWER_Y], [HALL_Y, GALLERY_Y]].flatMap(([a, b]) => [`${a}>${b}`, `${a}>${b}`]).sort());
    for (const [i, p] of academy.jumpPads.entries()) {
      const v = computeLaunch(new Vector3(...p.pos), new Vector3(...p.target), p.apex, GRAVITY, new Vector3());
      expect(Math.hypot(v.x, v.z), 'pad ' + i).toBeLessThanOrEqual(11);
      for (let x = -0.8; x <= 0.81; x += 0.4) for (let z = -0.8; z <= 0.81; z += 0.4) expect(below(p.target[0] + x, p.target[1] + 1, p.target[2] + z), `pad ${i} field ${x} ${z}`).toBeCloseTo(p.target[1], 2);
    }
  });

  it('lands on target from the centre and from eight points near the rim', () => {
    for (const [i, pad] of academy.jumpPads.entries()) for (let k = 0; k < 9; k++) {
      const r = k === 8 ? 0 : pad.radius * 0.9, w = (k * Math.PI) / 4;
      place(actor, pad.pos[0] + Math.cos(w) * r, pad.pos[1], pad.pos[2] + Math.sin(w) * r);
      actor.padLockUntil = actor.padCooldownUntil = -1;
      let landed = false;
      for (let n = 0; n < 4 / SIM_DT && !landed; n++) {
        world.step();
        landed = actor.padCooldownUntil >= 0 && actor.grounded && world.time >= actor.padLockUntil;
      }
      for (let n = 0; n < 3; n++) world.step(); // settle
      const label = `pad ${i} start ${k} at ${actor.pos.toArray()}`;
      expect(landed && actor.alive, label).toBe(true);
      expect(Math.abs(actor.pos.y - pad.target[1]), label).toBeLessThan(0.05);
      expect(Math.hypot(actor.pos.x - pad.target[0], actor.pos.z - pad.target[2]), label).toBeLessThanOrEqual(pad.radius + 0.6);
    }
  });

  it('has handrails that stop a running and jumping body but let shots pass under and over them', () => {
    let checked = 0;
    for (const [a, b] of RAILS) {
      const l = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (l < 1.4) continue;
      const nx = -(b[2] - a[2]) / l, nz = (b[0] - a[0]) / l, m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2] as const;
      for (const s of [1, -1]) for (const lift of [0.03, 0.4, 0.8]) {
        const from = new Vector3(m[0] + nx * s * 0.8, m[1] + lift + HULL_HEIGHT / 2, m[2] + nz * s * 0.8);
        if (col.testBox(from, hull)) continue;
        col.traceBox(from, new Vector3(m[0] - nx * s * 0.8, from.y, m[2] - nz * s * 0.8), hull, t);
        expect(t.fraction, `rail ${a} - ${b} at ${lift}`).toBeLessThan(1);
        checked++;
      }
      for (const y of [RAIL_H - 0.35, RAIL_H + 0.15]) {
        col.traceRay(new Vector3(m[0] + nx * 0.4, m[1] + y, m[2] + nz * 0.4), new Vector3(m[0] - nx * 0.4, m[1] + y, m[2] - nz * 0.4), t);
        expect(t.fraction, `shot past rail ${a} - ${b} at ${y}`).toBe(1);
      }
    }
    expect(checked).toBeGreaterThan(20);
  });
});
