import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { GRAVITY, HULL_HALF_WIDTH, HULL_HEIGHT, SIM_DT, STEP_HEIGHT } from '../../src/config/constants';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { PICKUPS } from '../../src/config/pickups';
import { generateNavGraph } from '../../src/ai/navgraph/generate';
import type { NavLink } from '../../src/ai/navgraph/NavGraph';
import { archive, BRIDGE_Y, GALLERY_Y, polar, POOL_Y, SHELVES, TOP_Y, WALL } from '../../src/maps/archive';
import { buildColliders } from '../../src/maps/builders/colliders';
import { validateMap } from '../../src/maps/validate';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { createTrace } from '../../src/sim/collision/trace';
import { computeLaunch } from '../../src/sim/jumpPads';
import { placeRigAtSpawn } from '../../src/sim/tracking';
import { World } from '../../src/sim/World';
import { areaOf, AREAS, levelOf } from './archiveUsage';

type V = readonly [number, number, number];
const col = new CollisionWorld(buildColliders(archive));
const nav = generateNavGraph(archive, col);
const dist = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
const of = (kind: string) => archive.pickups.filter((p) => p.kind === kind);
const turn = (p: V, k: number): V => (k === 0 ? p : [-p[0], p[1], -p[2]]);
const D = Math.SQRT1_2;

/** Marked gaps in the railings, for one half: name, last step before the edge, direction, half width, floors below. */
const DROPS: ReadonlyArray<readonly [string, V, readonly [number, number], number, readonly number[]]> = [
  ['gallery N > aisle', [-4.1, GALLERY_Y, -17.6], [0, 1], 0.6, [0]],
  ['gallery NE > shelf top', polar(45, 17.6, 0, GALLERY_Y) as V, [-D, D], 0.3, [TOP_Y]],
  ['gallery SE > aisle', polar(-45, 17.6, 3.9, GALLERY_Y) as V, [-D, -D], 0.6, [0]],
  ['bridge E > ring', [6.5, BRIDGE_Y, -0.8], [0, -1], 0.6, [0, POOL_Y]],
  ['bridge N > ring', [-0.8, BRIDGE_Y, -13.5], [-1, 0], 0.6, [0]],
  ['bridge N > ring, other side', [0.8, BRIDGE_Y, -13.5], [1, 0], 0.6, [0]],
  ['balcony > gallery', [-3.4, BRIDGE_Y, -19.3], [-1, 0], 0.6, [GALLERY_Y]],
  ['balcony > gallery, other side', [3.4, BRIDGE_Y, -19.3], [1, 0], 0.6, [GALLERY_Y]],
  ['shelf row > aisle', polar(22.5, 11.4, -0.3, TOP_Y) as V, [-Math.sin(Math.PI / 8), -Math.cos(Math.PI / 8)], 0.4, [0]],
];

describe('SUNKEN ARCHIVE', () => {
  it('passes validateMap and keeps the 44 x 44 m footprint', () => {
    expect(validateMap(archive)).toEqual([]);
    expect(archive.id).toBe('archive');
    expect(archive.theme).toBe('archive');
    expect(archive.killY).toBeLessThan(archive.bounds.min[1]);
    for (const k of [0, 2] as const) expect(archive.bounds.max[k] - archive.bounds.min[k]).toBeLessThanOrEqual(44);
  });

  it('has 180 degree symmetric collision', () => {
    // Every hull probe on a fine grid meets the same world after half a turn, whatever the order of the prims.
    const hull = new Vector3(0.12, 0.12, 0.12), a = new Vector3(), b = new Vector3();
    for (let y = -2.2; y < 17.5; y += 0.43) for (let x = -21.7; x <= 21.7; x += 0.71) for (let z = 0.03; z <= 21.7; z += 0.71) {
      a.set(x, y, z);
      b.set(-x, y, -z);
      if (col.testBox(a, hull) !== col.testBox(b, hull)) expect.unreachable(`differs at ${a.toArray()}`);
    }
    const spots = (list: ReadonlyArray<{ pos: readonly number[] }>, f: 1 | -1): string[] => list.map((s) => [f * s.pos[0]!, s.pos[1]!, f * s.pos[2]!].map((v) => (v + 0).toFixed(3)).join()).sort();
    expect(spots(archive.jumpPads, -1)).toEqual(spots(archive.jumpPads, 1));
    const fix = (v: string[]): string[] => v.map((s) => s.replace(/-0\.000/g, '0.000')).sort();
    expect(fix(spots(archive.spawns, -1))).toEqual(fix(spots(archive.spawns, 1)));
  });

  it('has 12 spawns 8 m apart, 6 m from the power items, on two levels, each with a weapon near', () => {
    expect(archive.spawns).toHaveLength(12);
    expect(new Set(archive.spawns.map((s) => s.pos[1])).size).toBe(2);
    const power = (['mega', 'armorHeavy'] as const).map((k) => archive.pickups.find((p) => p.kind === k)!);
    archive.spawns.forEach((s, i) => {
      for (const o of archive.spawns.slice(i + 1)) expect(dist(s.pos, o.pos), `spawn ${i}`).toBeGreaterThanOrEqual(8);
      for (const p of power) expect(dist(s.pos, p.pos), p.kind + ' at spawn ' + i).toBeGreaterThanOrEqual(6);
      expect(archive.pickups.some((p) => p.kind.startsWith('weapon') && dist(s.pos, p.pos) >= 4 && dist(s.pos, p.pos) <= 12), 'spawn ' + i).toBe(true);
    });
  });

  it('offers every pickup kind and three of each weapon; mega over the globe, heavy armour in the reading room', () => {
    for (const k of Object.keys(PICKUPS)) expect(of(k).length, k).toBeGreaterThanOrEqual(1);
    for (const k of ['weaponRocket', 'weaponRail', 'weaponPlasma', 'weaponShotgun']) expect(of(k).length, k).toBeGreaterThanOrEqual(3);
    expect(of('mega').map((p) => p.pos)).toEqual([[0, BRIDGE_Y, 0]]);
    expect(of('armorHeavy').map((p) => p.pos[1])).toEqual([POOL_Y]);
  });

  it('keeps stairs at 33 degrees or less and every floor 2.3 m clear', () => {
    const t = createTrace();
    for (const p of archive.prims) {
      if (p.kind !== 'stairs' && p.kind !== 'ramp') continue;
      const run = p.up[1] === 'x' ? p.max[0] - p.min[0] : p.max[2] - p.min[2];
      expect((p.max[1] - p.min[1]) / run).toBeLessThanOrEqual(0.65);
      if (p.kind === 'stairs') expect((p.max[1] - p.min[1]) / p.steps).toBeLessThanOrEqual(STEP_HEIGHT);
    }
    for (const n of nav.nodes) {
      col.traceRay(new Vector3(n.pos.x, n.pos.y + 0.3, n.pos.z), new Vector3(n.pos.x, n.pos.y + 2.3, n.pos.z), t);
      expect(t.fraction, 'head room at ' + n.pos.toArray()).toBe(1);
    }
  });

  it('is closed all around and above: nobody walks, jumps or is blown out of the dome', () => {
    const t = createTrace(), hull = new Vector3(HULL_HALF_WIDTH, HULL_HEIGHT / 2, HULL_HALF_WIDTH), from = new Vector3(), to = new Vector3();
    for (let y = 0.9; y < 16.5; y += 0.55) for (let i = 0; i < 180; i++) {
      const a = (i / 180) * Math.PI * 2;
      for (const r of [6, 13, 20.3]) {
        from.set(Math.cos(a) * r, y, Math.sin(a) * r);
        if (col.testBox(from, hull)) continue;
        to.set(Math.cos(a) * 40, y, Math.sin(a) * 40);
        col.traceBox(from, to, hull, t);
        expect(t.fraction, `gap at ${from.toArray()}`).toBeLessThan(1);
        expect(Math.hypot(t.endPos.x, t.endPos.z)).toBeLessThan(26.5);
      }
    }
    for (let x = -21; x <= 21; x += 1.1) for (let z = -21; z <= 21; z += 1.1) {
      from.set(x, 9.95, z);
      if (Math.max(Math.abs(x), Math.abs(z), (Math.abs(x) + Math.abs(z)) * D) > WALL - 0.5 || col.testBox(from, hull)) continue;
      for (const y of [30, -10]) {
        col.traceBox(from, to.set(x, y, z), hull, t);
        expect(t.fraction, `hole ${y > 0 ? 'above' : 'below'} ${x}, ${z}`).toBeLessThan(1);
      }
    }
  });

  it('gives rockets, slugs and plasma room: 34 m along the gallery, 6.5 m across the aisles of the stacks', () => {
    const t = createTrace(), ray = (a: V, b: V): number => {
      col.traceRay(new Vector3(...a), new Vector3(...b), t);
      return new Vector3(...a).distanceTo(t.endPos);
    };
    for (const k of [0, 1]) expect(ray(turn([-6.4, GALLERY_Y + 1.5, -20.6], k), turn([-6.4, GALLERY_Y + 1.5, 21], k)), 'long line').toBeGreaterThan(34);
    // Between two rows a shot across is stopped by the books at once.
    for (const a of [33.75, 56.25, -33.75, -56.25]) for (const s of [-1, 1]) {
      expect(ray(polar(a, 12, 0, 1.4) as V, polar(a, 12, s * 20, 1.4) as V), `aisle ${a}`).toBeLessThan(6.5);
    }
  });
});

describe('SUNKEN ARCHIVE navigation', () => {
  it('stays within 420 nodes without warnings and holds every spawn, item and pad', () => {
    expect(nav.nodes.length).toBeLessThanOrEqual(420);
    expect(nav.stats!.warnings).toEqual([]);
    const count = (k: 'spawn' | 'pickup' | 'pad'): number => new Set(nav.nodes.map((v) => v[k]).filter((v) => v >= 0)).size;
    expect(count('spawn')).toBe(archive.spawns.length);
    expect(count('pickup')).toBe(archive.pickups.length);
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
  const nodeOf = (kind: string): number => nav.nodes.find((n) => n.pickup === archive.pickups.findIndex((p) => p.kind === kind))!.id;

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

  it('gives every level at least four walkable approaches and every study two doors', () => {
    const doors = new Map<string, Set<string>>(), ways = new Map<number, Set<string>>();
    for (const l of nav.links) {
      const a = nav.nodes[l.from]!.pos, b = nav.nodes[l.to]!.pos;
      if (l.kind !== 'walk') continue;
      const inside = areaOf(b.x, b.y, b.z);
      if (inside.startsWith('study') && !areaOf(a.x, a.y, a.z).startsWith('study')) {
        const side = (a.x + b.x) * Math.sign(b.z) - (a.z + b.z) * Math.sign(b.x);
        doors.set(inside, (doors.get(inside) ?? new Set()).add(side > 0 ? 'left' : 'right'));
      }
      // One approach per eighth of the compass is enough of a distinction.
      if (levelOf(b.y) !== levelOf(a.y)) ways.set(levelOf(b.y), (ways.get(levelOf(b.y)) ?? new Set()).add(`${Math.round(b.x / 8)},${Math.round(b.z / 8)}`));
    }
    expect(doors.size).toBe(4);
    for (const [k, v] of doors) expect(v.size, k).toBe(2);
    for (const [k, n] of [[0, 2], [1, 4], [2, 4], [3, 4], [4, 2]] as const) expect(ways.get(k)?.size ?? 0, 'level ' + k).toBeGreaterThanOrEqual(n);
  });

  it('keeps the two strongest items 25 m of running apart in both directions, whatever the shortcut', () => {
    const mega = nodeOf('mega'), heavy = nodeOf('armorHeavy');
    expect(routes(heavy, () => true).get(mega)!).toBeGreaterThanOrEqual(25);
    expect(routes(mega, (l) => l.kind === 'walk').get(heavy)!).toBeGreaterThanOrEqual(25);
  });

  it('puts bots on the shelf tops and gives them many drops, none deeper than 9 m', () => {
    const falls = nav.links.filter((l) => l.kind === 'drop');
    expect(falls.length).toBeGreaterThanOrEqual(100);
    for (const l of falls) expect(nav.nodes[l.from]!.pos.y - nav.nodes[l.to]!.pos.y).toBeLessThanOrEqual(9);
    expect(nav.nodes.filter((n) => levelOf(n.pos.y) === 2).length).toBeGreaterThanOrEqual(20);
    expect(SHELVES.filter((s) => s.top)).toHaveLength(6);
  });
});

describe('SUNKEN ARCHIVE drops and pads', () => {
  const world = new World(archive, col, validateMatchConfig({ ...DEFAULT_MATCH, mapId: 'archive', botCount: 0, dummies: 0 }));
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

  it.each(DROPS)('%s: walking over the marked edge lands on the right level without damage', (_, start, dir, half, floors) => {
    for (const k of [0, 1]) for (const side of [-half, 0, half]) {
      const [x, y, z] = turn([start[0] - side * dir[1], start[1], start[2] + side * dir[0]], k);
      const [vx, , vz] = turn([dir[0] * 1.5, 0, dir[1] * 1.5], k);
      put(x, y + 0.01, z);
      actor.health = 100;
      let fell = false, down = false;
      for (let i = 0; i < 3 / SIM_DT && !down; i++) {
        if (!fell) { actor.vel.x = vx; actor.vel.z = vz; }
        world.step();
        fell ||= !actor.grounded && actor.pos.y < start[1] - 0.3;
        down = fell && actor.grounded;
      }
      const label = `half ${k} side ${side} ends at ${actor.pos.toArray()}`;
      expect(down, label).toBe(true);
      expect(Math.min(...floors.map((f) => Math.abs(actor.pos.y - f))), label).toBeLessThan(0.05);
      expect(actor.alive && actor.health >= 100, label).toBe(true);
    }
  });

  it('has six pads at 10 m/s or less onto flat 2.2 x 2.2 m fields: four to the gallery, two to the balconies', () => {
    const t = createTrace();
    expect(archive.jumpPads.map((p) => p.target[1]).sort((a, b) => a - b)).toEqual([GALLERY_Y, GALLERY_Y, GALLERY_Y, GALLERY_Y, BRIDGE_Y, BRIDGE_Y]);
    for (const [i, p] of archive.jumpPads.entries()) {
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
    for (const [i, pad] of archive.jumpPads.entries()) for (let k = 0; k < 9; k++) {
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
