import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { GRAVITY, HULL_HALF_WIDTH, HULL_HEIGHT, SIM_DT } from '../../src/config/constants';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { PICKUPS } from '../../src/config/pickups';
import { generateNavGraph } from '../../src/ai/navgraph/generate';
import type { NavLink } from '../../src/ai/navgraph/NavGraph';
import { BACK_Y, caravan, DECK_Y, HULL, LEDGE_Y, PARAPET } from '../../src/maps/caravan';
import { buildColliders } from '../../src/maps/builders/colliders';
import { validateMap } from '../../src/maps/validate';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { createTrace } from '../../src/sim/collision/trace';
import { computeLaunch } from '../../src/sim/jumpPads';
import { placeRigAtSpawn } from '../../src/sim/tracking';
import { World } from '../../src/sim/World';
import { areaOf, AREAS, levelOf } from './caravanUsage';

type V = readonly [number, number, number];
const col = new CollisionWorld(buildColliders(caravan));
const nav = generateNavGraph(caravan, col);
const dist = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
const of = (kind: string) => caravan.pickups.filter((p) => p.kind === kind);
const turn = (p: V, k: number): V => (k === 0 ? p : [-p[0], p[1], -p[2]]);
const clear = (a: Vector3, b: Vector3): boolean => { const t = createTrace(); col.traceRay(a, b, t); return t.fraction === 1; };

describe('LAST CARAVAN', () => {
  it('passes validateMap and keeps the 44 x 44 m footprint', () => {
    expect(validateMap(caravan)).toEqual([]);
    expect(caravan.id).toBe('caravan');
    expect(caravan.theme).toBe('caravan');
    expect(caravan.killY).toBeLessThan(caravan.bounds.min[1]);
    for (const k of [0, 2] as const) expect(caravan.bounds.max[k] - caravan.bounds.min[k]).toBeLessThanOrEqual(44);
  });

  it('has 180 degree symmetric collision wherever a body can stand', () => {
    // The rim behind the ledges differs (open to the valley in the west), but only out of reach and out of play.
    const hull = new Vector3(0.12, 0.12, 0.12), a = new Vector3(), b = new Vector3();
    for (let y = 0.2; y < 15; y += 0.43) for (let x = -20.4; x <= 20.4; x += 0.71) for (let z = 0.03; z <= 20.4; z += 0.71) {
      a.set(x, y, z);
      b.set(-x, y, -z);
      if (col.testBox(a, hull) !== col.testBox(b, hull)) expect.unreachable(`differs at ${a.toArray()}`);
    }
    const spots = (list: ReadonlyArray<{ pos: readonly number[] }>, f: 1 | -1): string[] => list.map((s) => [f * s.pos[0]!, s.pos[1]!, f * s.pos[2]!].map((v) => (v + 0).toFixed(3).replace(/^-0\.000$/, '0.000')).join()).sort();
    expect(spots(caravan.jumpPads, -1)).toEqual(spots(caravan.jumpPads, 1));
    expect(spots(caravan.spawns, -1)).toEqual(spots(caravan.spawns, 1));
    expect(spots(caravan.pickups, -1)).toEqual(spots(caravan.pickups, 1));
  });

  it('has 12 spawns 8 m apart, 6 m from the power items, on two levels, each with a weapon near', () => {
    expect(caravan.spawns).toHaveLength(12);
    expect(new Set(caravan.spawns.map((s) => s.pos[1])).size).toBe(2);
    const power = (['mega', 'armorHeavy'] as const).map((k) => caravan.pickups.find((p) => p.kind === k)!);
    caravan.spawns.forEach((s, i) => {
      for (const o of caravan.spawns.slice(i + 1)) expect(dist(s.pos, o.pos), `spawn ${i}`).toBeGreaterThanOrEqual(8);
      for (const p of power) expect(dist(s.pos, p.pos), p.kind + ' at spawn ' + i).toBeGreaterThanOrEqual(6);
      expect(caravan.pickups.some((p) => p.kind.startsWith('weapon') && dist(s.pos, p.pos) >= 4 && dist(s.pos, p.pos) <= 12), 'spawn ' + i).toBe(true);
    });
  });

  it('offers every pickup kind and three of each weapon; mega on the spine, heavy armour in the break below', () => {
    for (const k of Object.keys(PICKUPS)) expect(of(k).length, k).toBeGreaterThanOrEqual(1);
    for (const k of ['weaponRocket', 'weaponRail', 'weaponPlasma', 'weaponShotgun']) expect(of(k).length, k).toBeGreaterThanOrEqual(3);
    expect(of('mega').map((p) => p.pos)).toEqual([[0, BACK_Y, 0]]);
    expect(of('armorHeavy').map((p) => p.pos)).toEqual([[0, 0, 0]]);
    // The highest place carries no weapon that rules the open canyon from there.
    for (const k of ['weaponRocket', 'weaponRail', 'weaponPlasma']) expect(of(k).every((p) => p.pos[1] < BACK_Y), k).toBe(true);
  });

  it('keeps ramps walkable and every floor 2.3 m clear', () => {
    const t = createTrace();
    for (const p of caravan.prims) if (p.kind === 'ramp') {
      const run = p.up[1] === 'x' ? p.max[0] - p.min[0] : p.max[2] - p.min[2];
      expect((p.max[1] - p.min[1]) / run).toBeLessThanOrEqual(0.65);
    }
    for (const n of nav.nodes) {
      col.traceRay(new Vector3(n.pos.x, n.pos.y + 0.3, n.pos.z), new Vector3(n.pos.x, n.pos.y + 2.3, n.pos.z), t);
      expect(t.fraction, 'head room at ' + n.pos.toArray()).toBe(1);
    }
  });

  it('is closed all around and above: nobody walks, jumps or is blown out of the canyon', () => {
    const t = createTrace(), hull = new Vector3(HULL_HALF_WIDTH, HULL_HEIGHT / 2, HULL_HALF_WIDTH), from = new Vector3(), to = new Vector3();
    for (let y = 0.9; y < 18; y += 0.55) for (let i = 0; i < 180; i++) {
      const a = (i / 180) * Math.PI * 2;
      for (const r of [8, 14, 18.5]) {
        from.set(Math.cos(a) * r, y, Math.sin(a) * r);
        if (col.testBox(from, hull)) continue;
        col.traceBox(from, to.set(Math.cos(a) * 45, y, Math.sin(a) * 45), hull, t);
        expect(t.fraction, `gap at ${from.toArray()}`).toBeLessThan(1);
        expect(Math.max(Math.abs(t.endPos.x), Math.abs(t.endPos.z))).toBeLessThan(22);
      }
    }
    for (let x = -21; x <= 21; x += 1.1) for (let z = -21; z <= 21; z += 1.1) {
      from.set(x, 10.2, z);
      if (col.testBox(from, hull)) continue;
      for (const y of [30, -10]) {
        col.traceBox(from, to.set(x, y, z), hull, t);
        expect(t.fraction, `hole ${y > 0 ? 'above' : 'below'} ${x}, ${z}`).toBeLessThan(1);
      }
    }
    expect(PARAPET - LEDGE_Y, 'the parapet to the valley is higher than a jump').toBeGreaterThan(1.2);
  });

  it('is open, but never bare: the mega is seen from three quarters of all places outside, cover stands within 5 m of every place in the canyon', () => {
    // Share of all places outside the wreck from which somebody at the mega can be hit.
    const outside = nav.nodes.filter((n) => levelOf(n.pos.x, n.pos.y, n.pos.z) !== 1 && levelOf(n.pos.x, n.pos.y, n.pos.z) !== 2);
    const eye = (n: (typeof outside)[number]): Vector3 => new Vector3(n.pos.x, n.pos.y + 1.5, n.pos.z);
    const see = (n: (typeof outside)[number]): boolean => [[0, 0], [1.9, 0], [-1.9, 0], [0, 1.9], [0, -1.9]].some(([x, z]) => clear(eye(n), new Vector3(x, BACK_Y + 1.4, z)));
    expect(outside.filter(see).length / outside.length).toBeGreaterThan(0.75);
    // Cover: something a crouching or strafing body can get behind, at chest height.
    const t = createTrace();
    for (const n of nav.nodes) {
      if (levelOf(n.pos.x, n.pos.y, n.pos.z) !== 0 || n.pos.y > 0.1) continue;
      let near = Infinity;
      for (let i = 0; i < 32; i++) {
        const w = (i / 32) * Math.PI * 2, a = new Vector3(n.pos.x, 0.95, n.pos.z);
        col.traceRay(a, new Vector3(a.x + Math.cos(w) * 30, a.y, a.z + Math.sin(w) * 30), t);
        near = Math.min(near, a.distanceTo(t.endPos));
      }
      expect(near, 'cover at ' + n.pos.toArray()).toBeLessThanOrEqual(5);
    }
  });

  it('gives each half of the wreck three ways into the hold and three onto the deck', () => {
    const t = createTrace(), hull = new Vector3(HULL_HALF_WIDTH, HULL_HEIGHT / 2, HULL_HALF_WIDTH);
    const passes = (a: V, b: V, k: number): boolean => {
      const [ax, ay, az] = turn(a, k), [bx, by, bz] = turn(b, k);
      col.traceBox(new Vector3(ax, ay + 0.88 + 0.03, az), new Vector3(bx, by + 0.88 + 0.03, bz), hull, t);
      return t.fraction === 1;
    };
    for (const k of [0, 1]) {
      expect(passes([-7.4, 0, -8.6], [-7.4, 0, -5.4], k), 'hold: rip to the strip').toBe(true);
      expect(passes([-12.85, 0, 2], [-12.85, 0, -1.5], k), 'hold: rip to the sand').toBe(true);
      expect(passes([-15.8, 0, -3.2], [-13, 0, -3.2], k), 'hold: door in the bulkhead').toBe(true);
      expect(passes([-1.6, 0, -4], [-4.6, 0, -4], k), 'hold: the break').toBe(true);
      expect(passes([-10.5, DECK_Y, -8], [-10.5, DECK_Y, -5.4], k), 'deck: hatch to the rope bridge').toBe(true);
      expect(passes([-12.85, DECK_Y, 1.4], [-12.85, DECK_Y, -1], k), 'deck: breach').toBe(true);
      expect(passes([-1.6, DECK_Y, -5], [-5, DECK_Y, -5], k), 'deck: open end over the break').toBe(true);
    }
    expect(HULL.wall).toBeGreaterThan(0.3); // thick enough for every projectile step
  });
});

describe('LAST CARAVAN navigation', () => {
  it('stays within 420 nodes without warnings and holds every spawn, item and pad', () => {
    expect(nav.nodes.length).toBeLessThanOrEqual(420);
    expect(nav.stats!.warnings).toEqual([]);
    const count = (k: 'spawn' | 'pickup' | 'pad'): number => new Set(nav.nodes.map((v) => v[k]).filter((v) => v >= 0)).size;
    expect(count('spawn')).toBe(caravan.spawns.length);
    expect(count('pickup')).toBe(caravan.pickups.length);
    expect(count('pad')).toBe(6);
  });

  /** Length of the shortest route in metres to every node from `start` when only `use` links count. */
  const routes = (start: number, use: (l: NavLink) => boolean): Map<number, number> => {
    const best = new Map([[start, 0]]), todo = new Set([start]);
    while (todo.size) {
      const id = [...todo].reduce((a, b) => (best.get(a)! < best.get(b)! ? a : b));
      todo.delete(id);
      for (const li of nav.nodes[id]!.links) {
        const l = nav.links[li]!;
        const d = best.get(id)! + nav.nodes[id]!.pos.distanceTo(nav.nodes[l.to]!.pos);
        if (use(l) && d < (best.get(l.to) ?? Infinity)) { best.set(l.to, d); todo.add(l.to); }
      }
    }
    return best;
  };
  const nodeOf = (kind: string): number => nav.nodes.find((n) => n.pickup === caravan.pickups.findIndex((p) => p.kind === kind))!.id;

  it('reaches every node, area and level on foot, without a single pad, jump or drop', () => {
    const on = routes(nav.nodes.find((n) => n.spawn === 0)!.id, (l) => l.kind === 'walk');
    for (const n of nav.nodes) expect(on.has(n.id), 'node ' + n.pos.toArray()).toBe(true);
    expect(new Set(nav.nodes.map((n) => areaOf(n.pos.x, n.pos.y, n.pos.z)))).toEqual(new Set(AREAS));
  });

  it('has no dead end: closing any single node leaves every spawn, item and pad connected without a jump', () => {
    const keep = nav.nodes.filter((n) => n.spawn >= 0 || n.pickup >= 0 || n.pad >= 0);
    for (const shut of nav.nodes) {
      const start = keep.find((n) => n !== shut && n.pad < 0)!.id; // a pad only leads up
      const seen = new Set([start]), todo = [start];
      while (todo.length) for (const li of nav.nodes[todo.pop()!]!.links) {
        const l = nav.links[li]!;
        if (l.kind !== 'jump' && l.to !== shut.id && !seen.has(l.to)) { seen.add(l.to); todo.push(l.to); }
      }
      for (const n of keep) if (n !== shut) expect(seen.has(n.id), `${n.pos.toArray()} without ${shut.pos.toArray()}`).toBe(true);
    }
  });

  it('gives every level at least four walkable approaches: ramps to the ledges, bridges and noses to the wreck', () => {
    const ways = new Map<number, Set<string>>();
    for (const l of nav.links) {
      const a = nav.nodes[l.from]!.pos, b = nav.nodes[l.to]!.pos;
      if (l.kind !== 'walk') continue;
      const to = levelOf(b.x, b.y, b.z);
      if (to !== levelOf(a.x, a.y, a.z)) ways.set(to, (ways.get(to) ?? new Set()).add(`${Math.round(b.x / 5)},${Math.round(b.z / 5)}`));
    }
    for (const level of [0, 1, 2, 3]) expect(ways.get(level)?.size ?? 0, 'level ' + level).toBeGreaterThanOrEqual(4);
    expect(ways.get(4)?.size ?? 0, 'backs').toBeGreaterThanOrEqual(2);
  });

  it('keeps the two strongest items 25 m of running apart in both directions', () => {
    const mega = nodeOf('mega'), heavy = nodeOf('armorHeavy');
    expect(routes(heavy, () => true).get(mega)!).toBeGreaterThanOrEqual(25);
    expect(routes(mega, (l) => l.kind === 'walk').get(heavy)!).toBeGreaterThanOrEqual(25);
  });

  it('gives bots many drops, none deeper than 8 m', () => {
    const falls = nav.links.filter((l) => l.kind === 'drop');
    expect(falls.length).toBeGreaterThanOrEqual(40);
    for (const l of falls) expect(nav.nodes[l.from]!.pos.y - nav.nodes[l.to]!.pos.y).toBeLessThanOrEqual(8.01);
  });
});

describe('LAST CARAVAN pads', () => {
  const world = new World(caravan, col, validateMatchConfig({ ...DEFAULT_MATCH, mapId: 'caravan', botCount: 0, dummies: 0 }));
  world.start();
  world.match.phase = 'playing';
  const actor = world.actors[0]!;
  const put = (x: number, y: number, z: number): void => {
    actor.pos.set(x, y, z);
    placeRigAtSpawn(actor, actor.pos, 0);
    actor.prevPos.copy(actor.pos);
    actor.lastFreePos.copy(actor.pos);
    actor.vel.set(0, 0, 0);
    actor.grounded = true;
    actor.padLockUntil = actor.padCooldownUntil = -1;
  };

  it('has six pads at 10 m/s or less onto flat 2.2 x 2.2 m fields: four to the backs, two to the ledges', () => {
    const t = createTrace();
    expect(caravan.jumpPads.map((p) => p.target[1]).sort((a, b) => a - b)).toEqual([LEDGE_Y, LEDGE_Y, BACK_Y, BACK_Y, BACK_Y, BACK_Y]);
    for (const [i, p] of caravan.jumpPads.entries()) {
      const v = computeLaunch(new Vector3(...p.pos), new Vector3(...p.target), p.apex, GRAVITY, new Vector3());
      expect(Math.hypot(v.x, v.z), 'pad ' + i).toBeLessThanOrEqual(10);
      for (let x = -1.1; x <= 1.11; x += 0.44) for (let z = -1.1; z <= 1.11; z += 0.44) {
        const px = p.target[0] + x, pz = p.target[2] + z;
        col.traceRay(new Vector3(px, p.target[1] + 1, pz), new Vector3(px, p.target[1] - 1, pz), t);
        expect(t.endPos.y, `pad ${i} field ${x} ${z}`).toBeCloseTo(p.target[1], 2);
      }
    }
  });

  it('lands on target from the centre and from eight points near the rim', () => {
    for (const [i, pad] of caravan.jumpPads.entries()) for (let k = 0; k < 9; k++) {
      const r = k === 8 ? 0 : pad.radius * 0.9, w = (k * Math.PI) / 4;
      put(pad.pos[0] + Math.cos(w) * r, pad.pos[1], pad.pos[2] + Math.sin(w) * r);
      let landed = false;
      for (let t = 0; t < 4 / SIM_DT && !landed; t++) {
        world.step();
        landed = actor.padCooldownUntil >= 0 && actor.grounded && world.time >= actor.padLockUntil;
      }
      for (let t = 0; t < 3; t++) world.step(); // settle
      const label = `pad ${i} start ${k} at ${actor.pos.toArray()}`;
      expect(landed && actor.alive, label).toBe(true);
      expect(Math.abs(actor.pos.y - pad.target[1]), label).toBeLessThan(0.05);
      expect(Math.hypot(actor.pos.x - pad.target[0], actor.pos.z - pad.target[2]), label).toBeLessThanOrEqual(pad.radius + 0.6);
    }
  });
});
