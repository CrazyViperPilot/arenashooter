import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { GRAVITY, HULL_HALF_WIDTH, HULL_HEIGHT, SIM_DT, STEP_HEIGHT } from '../../src/config/constants';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { PICKUPS } from '../../src/config/pickups';
import { generateNavGraph } from '../../src/ai/navgraph/generate';
import type { NavLink } from '../../src/ai/navgraph/NavGraph';
import { buildColliders } from '../../src/maps/builders/colliders';
import { district, DEEP_Y, ROOF_Y, ROOM_Y } from '../../src/maps/district';
import { quarterTurn } from '../../src/maps/helpers';
import type { Prim } from '../../src/maps/MapDef';
import { validateMap } from '../../src/maps/validate';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { createTrace } from '../../src/sim/collision/trace';
import { computeLaunch } from '../../src/sim/jumpPads';
import { placeRigAtSpawn } from '../../src/sim/tracking';
import { World } from '../../src/sim/World';
import { areaOf, AREAS, levelOf } from './districtUsage';

const col = new CollisionWorld(buildColliders(district));
const nav = generateNavGraph(district, col);
const dist = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
const of = (kind: string) => district.pickups.filter((p) => p.kind === kind);

/** Where the jump off a marked edge begins and ends, authored for the north-east house: name, start, direction, height below. */
const DROPS: ReadonlyArray<readonly [string, readonly number[], readonly [number, number, number], readonly [number, number], readonly number[]]> = [
  ['roof > balcony', [0, 1, 2, 3], [5.2, ROOF_Y, -6.75], [-1, 0], [ROOM_Y]],
  ['roof > bridge', [0, 1, 2, 3], [10.3, ROOF_Y, -5.2], [0, 1], [ROOM_Y]],
  ['roof > street', [1, 3], [6, ROOF_Y, -5.2], [0, 1], [0]],
  ['roof > alley', [0, 1, 2, 3], [7, ROOF_Y, -15.8], [0, -1], [0]],
  ['roof > fire escape', [0, 1, 2, 3], [15.8, ROOF_Y, -13.9], [1, 0], [ROOM_Y]],
  ['window > alley', [0, 1, 2, 3], [7, ROOM_Y, -15.8], [0, -1], [0]],
  ['bridge > street', [0, 1, 2, 3], [0, ROOM_Y, -10.9], [0, -1], [0]],
  ['balcony > crossing', [0, 1, 2, 3], [3.25, ROOM_Y, -5.4], [0, 1], [0]],
  ['roof bridge > street', [0, 2], [0, ROOF_Y, -14.1], [0, 1], [0, ROOM_Y]], // slowly to the street, with a run onto the lower bridge
  ['car > crossing', [0, 2], [-1.75, ROOF_Y, -0.8], [0, -1], [0]],
  ['skylight > room', [0, 1, 2, 3], [8.6, ROOF_Y, -10.7], [0, -1], [ROOM_Y]],
];

describe('RAIN DISTRICT', () => {
  it('passes validateMap and keeps the 44 x 44 m footprint', () => {
    expect(validateMap(district)).toEqual([]);
    expect(district.id).toBe('district');
    expect(district.theme).toBe('district');
    expect(district.killY).toBeLessThan(district.bounds.min[1]);
    for (const p of district.prims) if (p.kind === 'box') for (const k of [0, 2] as const) {
      expect(p.min[k]).toBeGreaterThanOrEqual(-22);
      expect(p.max[k]).toBeLessThanOrEqual(22);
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
    // The big slabs of road north and south of the underpass overlap at the corners by design; everything mirrors exactly.
    expect(district.prims.map((p) => key(p, -1)).sort()).toEqual(district.prims.map((p) => key(p, 1)).sort());
  });

  it('has 12 spawns 8 m apart, 6 m from the power items, on three levels', () => {
    expect(district.spawns).toHaveLength(12);
    expect(new Set(district.spawns.map((s) => s.pos[1])).size).toBe(3);
    const power = (['mega', 'armorHeavy'] as const).map((k) => district.pickups.find((p) => p.kind === k)!);
    district.spawns.forEach((s, i) => {
      for (const o of district.spawns.slice(i + 1)) expect(dist(s.pos, o.pos)).toBeGreaterThanOrEqual(8);
      for (const p of power) expect(dist(s.pos, p.pos), p.kind + ' at spawn ' + i).toBeGreaterThanOrEqual(6);
      expect(district.pickups.some((p) => p.kind.startsWith('weapon') && dist(s.pos, p.pos) >= 4 && dist(s.pos, p.pos) <= 12), 'spawn ' + i).toBe(true);
    });
  });

  it('offers every pickup kind and three of each weapon; mega on the car, heavy armour in the underpass', () => {
    for (const k of Object.keys(PICKUPS)) expect(of(k).length, k).toBeGreaterThanOrEqual(1);
    for (const k of ['weaponRocket', 'weaponRail', 'weaponPlasma', 'weaponShotgun']) expect(of(k).length, k).toBeGreaterThanOrEqual(3);
    expect(of('mega').map((p) => p.pos)).toEqual([[0, ROOF_Y, 0]]);
    expect(of('armorHeavy').map((p) => p.pos)).toEqual([[0, DEEP_Y, 0]]);
  });

  it('keeps stairs at 32 degrees or less and every floor 2.4 m clear', () => {
    const t = createTrace();
    for (const p of district.prims) {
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

  it('is closed all around: nobody walks, jumps or is blown out of the district', () => {
    const t = createTrace(), hull = new Vector3(HULL_HALF_WIDTH, HULL_HEIGHT / 2, HULL_HALF_WIDTH);
    for (let y = 0.9; y < 17; y += 0.55) for (let v = -21; v <= 21; v += 0.7) for (const k of [0, 1, 2, 3]) {
      const from = new Vector3(...quarterTurn([20.9, y, v], k)), to = new Vector3(...quarterTurn([25, y, v], k));
      if (col.testBox(from, hull)) continue;
      col.traceBox(from, to, hull, t);
      expect(t.fraction, `gap at ${from.toArray()}`).toBeLessThan(1);
    }
  });
});

describe('RAIN DISTRICT navigation', () => {
  it('stays within 420 nodes without warnings and holds every spawn, item and pad', () => {
    expect(nav.nodes.length).toBeLessThanOrEqual(420);
    expect(nav.stats!.warnings).toEqual([]);
    const count = (k: 'spawn' | 'pickup' | 'pad'): number => new Set(nav.nodes.map((v) => v[k]).filter((v) => v >= 0)).size;
    expect(count('spawn')).toBe(district.spawns.length);
    expect(count('pickup')).toBe(district.pickups.length);
    expect(count('pad')).toBe(4);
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
  const nodeOf = (kind: string): number => nav.nodes.find((n) => n.pickup === district.pickups.findIndex((p) => p.kind === kind))!.id;

  it('reaches every spawn, item, area and level on foot, without a single pad or drop', () => {
    const on = routes(nav.nodes.find((n) => n.spawn === 0)!.id, (l) => l.kind === 'walk');
    const nodes = nav.nodes.filter((n) => on.has(n.id));
    expect(new Set(nodes.map((n) => levelOf(n.pos.y)))).toEqual(new Set([0, 1, 2, 3]));
    expect(new Set(nodes.map((n) => areaOf(n.pos.x, n.pos.z)))).toEqual(new Set(AREAS));
    for (const n of nav.nodes) if (n.spawn >= 0 || n.pickup >= 0) expect(on.has(n.id), 'node ' + n.pos.toArray()).toBe(true);
  });

  it('keeps the two strongest items 25 m of running apart in both directions, whatever the shortcut', () => {
    // They hang above each other (10.7 m as the crow flies), so the route counts: ARCHITECTURE §9.2 asks for path metres.
    const mega = nodeOf('mega'), heavy = nodeOf('armorHeavy');
    expect(routes(mega, () => true).get(heavy)!).toBeGreaterThanOrEqual(25);
    expect(routes(heavy, () => true).get(mega)!).toBeGreaterThanOrEqual(25);
  });

  it('gives every room at least two walkable exits plus two marked drops', () => {
    for (const [k, name] of (['house NE', 'house SE', 'house SW', 'house NW'] as const).entries()) {
      const doors = new Set<string>(), falls = new Set<string>();
      for (const l of nav.links) {
        const a = nav.nodes[l.from]!.pos, b = nav.nodes[l.to]!.pos;
        if (levelOf(a.y) !== 2 || areaOf(a.x, a.z) !== name) continue;
        if (areaOf(b.x, b.z) === name && levelOf(b.y) === 2) continue;
        const [x, , z] = quarterTurn([(a.x + b.x) / 2, 0, (a.z + b.z) / 2], (4 - k) % 4);
        if (l.kind === 'walk') doors.add(x > 13.7 && z > -11.6 ? 'stairs' : x > 15 ? 'fire escape' : x < 5.5 ? 'west' : 'south');
        if (l.kind === 'drop') falls.add(`${Math.round(b.x / 4)},${Math.round(b.z / 4)}`);
      }
      expect(doors.size, name + ' ' + [...doors]).toBeGreaterThanOrEqual(2);
      expect(falls.size, name).toBeGreaterThanOrEqual(1);
    }
  });

  it('gives bots many drops from every upper level, none deeper than 8 m or wider than 5 m', () => {
    const falls = nav.links.filter((l) => l.kind === 'drop');
    expect(falls.length).toBeGreaterThanOrEqual(80);
    for (const l of falls) {
      const a = nav.nodes[l.from]!.pos, b = nav.nodes[l.to]!.pos;
      expect(a.y - b.y).toBeLessThanOrEqual(8);
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThanOrEqual(5); // link radius of the node grid
    }
  });
});

describe('RAIN DISTRICT drops and pads', () => {
  const world = new World(district, col, validateMatchConfig({ ...DEFAULT_MATCH, mapId: 'district', botCount: 0, dummies: 0 }));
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

  /** Heads straight for a point the way a bot does and reports whether it got there; `below` = it only has to get down. */
  const walkTo = (from: readonly [number, number, number], to: readonly [number, number, number], below: boolean): boolean => {
    put(...from);
    for (let i = 0; i < 2.5 / SIM_DT; i++) {
      const x = to[0] - actor.pos.x, z = to[2] - actor.pos.z, l = Math.hypot(x, z);
      if (below ? actor.grounded && actor.pos.y < to[1] + 0.3 : l < 0.6) return true;
      if (actor.grounded) { actor.vel.x = (x / l) * 3; actor.vel.z = (z / l) * 3; }
      world.step();
    }
    return false;
  };

  it('lets bots cut the corners where they got caught: foot of the fire escape, sides of the bridge gap', () => {
    for (const k of [0, 1, 2, 3]) {
      for (const [x, z] of [[17.1, -12.65], [16.94, -12.65], [16.82, -12.68], [17.4, -12.45]] as const) {
        expect(walkTo(quarterTurn([x, ROOM_Y + 0.4, z], k), quarterTurn([13.8, ROOM_Y, -13], k), false), `house ${k}, door from ${x}, ${z}`).toBe(true);
      }
      for (const from of [-1.7, -1.5, 0, 1.5, 1.7]) for (const to of [-1.8, 1.8]) {
        expect(walkTo(quarterTurn([from, ROOM_Y + 0.02, -10.6], k), quarterTurn([to, 0, -14.6], k), true), `bridge ${k} from ${from} to ${to}`).toBe(true);
      }
    }
  });

  it.each(DROPS)('%s: walking over the marked edge lands on the right level without damage', (_, ks, start, dir, floors) => {
    for (const k of ks) for (const side of [-0.7, 0, 0.7]) {
      const [x, y, z] = quarterTurn([start[0] + side * Math.abs(dir[1]), start[1], start[2] + side * Math.abs(dir[0])], k);
      const [vx, , vz] = quarterTurn([dir[0] * 1.5, 0, dir[1] * 1.5], k);
      put(x, y + 0.01, z);
      actor.health = 100;
      let fell = false, down = false;
      for (let i = 0; i < 3 / SIM_DT && !down; i++) {
        if (!fell) { actor.vel.x = vx; actor.vel.z = vz; }
        world.step();
        fell ||= !actor.grounded && actor.pos.y < start[1] - 0.3;
        down = fell && actor.grounded;
      }
      expect(down, `house ${k} side ${side} at ${actor.pos.toArray()}`).toBe(true);
      expect(Math.min(...floors.map((f) => Math.abs(actor.pos.y - f))), `house ${k} lands at ${actor.pos.toArray()}`).toBeLessThan(0.05);
      expect(actor.alive && actor.health >= 100, 'house ' + k).toBe(true);
    }
  });

  it('has four pads, two to the monorail car and two to the roofs, at 10 m/s or less, onto flat 3 x 3 m fields', () => {
    const t = createTrace();
    expect(district.jumpPads.map((p) => p.target[1])).toEqual([ROOF_Y, ROOF_Y, ROOF_Y, ROOF_Y]);
    for (const [i, p] of district.jumpPads.entries()) {
      const v = computeLaunch(new Vector3(...p.pos), new Vector3(...p.target), p.apex, GRAVITY, new Vector3());
      expect(Math.hypot(v.x, v.z), 'pad ' + i).toBeLessThanOrEqual(10);
      for (let x = -1.5; x <= 1.5; x += 0.5) for (let z = -1.5; z <= 1.5; z += 0.5) {
        const px = p.target[0] + x * 0.993, pz = p.target[2] + z * 0.993;
        col.traceRay(new Vector3(px, p.target[1] + 1, pz), new Vector3(px, p.target[1] - 1, pz), t);
        expect(t.endPos.y, `pad ${i} field ${x} ${z}`).toBeCloseTo(p.target[1], 2);
      }
    }
  });

  it('lands on target from the centre and from eight points near the rim', () => {
    for (const [i, pad] of district.jumpPads.entries()) for (let k = 0; k < 9; k++) {
      const r = k === 8 ? 0 : pad.radius * 0.9, w = (k * Math.PI) / 4;
      put(pad.pos[0] + Math.cos(w) * r, pad.pos[1], pad.pos[2] + Math.sin(w) * r);
      let landed = false;
      for (let t = 0; t < 4 / SIM_DT && !landed; t++) {
        world.step();
        landed = actor.padCooldownUntil >= 0 && actor.grounded && world.time >= actor.padLockUntil;
      }
      const label = `pad ${i} start ${k}`;
      expect(landed && actor.alive, label).toBe(true);
      expect(Math.abs(actor.pos.y - pad.target[1]), label).toBeLessThan(0.05);
      expect(Math.hypot(actor.pos.x - pad.target[0], actor.pos.z - pad.target[2]), label).toBeLessThanOrEqual(pad.radius + 0.6);
    }
  });
});
