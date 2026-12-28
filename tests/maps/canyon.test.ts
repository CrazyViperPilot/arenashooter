import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { GRAVITY, HULL_HALF_WIDTH, HULL_HEIGHT, SIM_DT } from '../../src/config/constants';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { ITEM_KINDS } from '../../src/config/pickups';
import { generateNavGraph } from '../../src/ai/navgraph/generate';
import type { NavLink } from '../../src/ai/navgraph/NavGraph';
import { BANK_Y, BED_Y, canyon, FORD, HEIGHTS, KILL_Y, LID_Y, OUT, RAIL_H, RAILS, RIM_Y, RIVER_Y, SHELF_Y, SKYWALK, WALL } from '../../src/maps/canyon';
import { buildColliders } from '../../src/maps/builders/colliders';
import { validateMap } from '../../src/maps/validate';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { createTrace } from '../../src/sim/collision/trace';
import type { GameEvent } from '../../src/sim/events';
import { computeLaunch } from '../../src/sim/jumpPads';
import { World } from '../../src/sim/World';
import { place } from '../sim/testWorld';

const col = new CollisionWorld(buildColliders(canyon));
const nav = generateNavGraph(canyon, col);
const dist = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
const of = (kind: string) => canyon.pickups.filter((p) => p.kind === kind);
const t = createTrace(), hull = new Vector3(HULL_HALF_WIDTH, HULL_HEIGHT / 2, HULL_HALF_WIDTH);
/** Height of the first floor below a point, -Infinity over the river. */
const below = (x: number, y: number, z: number): number => {
  col.traceRay(new Vector3(x, y, z), new Vector3(x, KILL_Y - 1, z), t);
  return t.fraction === 1 ? -Infinity : t.endPos.y;
};
/** Bank, shelf, rim as 0 to 2. */
const storey = (y: number): number => (y > 5.7 ? 2 : y > 1.8 ? 1 : 0);

describe('CONDOR CANYON', () => {
  it('passes validateMap and keeps the 44 x 44 m footprint', () => {
    expect(validateMap(canyon)).toEqual([]);
    expect([canyon.id, canyon.theme]).toEqual(['canyon', 'canyon']);
    expect(canyon.bounds.min).toEqual([-OUT, BED_Y, -OUT]);
    expect(OUT).toBe(22);
    expect(KILL_Y).toBeLessThan(BED_Y);
  });

  it('has 180 degree symmetric collision, spawns, pads and items', () => {
    const box = new Vector3(0.12, 0.12, 0.12), a = new Vector3(), b = new Vector3();
    for (let y = -2.3; y < 11; y += 0.37) for (let x = -21.7; x <= 21.7; x += 0.71) for (let z = 0.03; z <= 21.7; z += 0.71) {
      if (col.testBox(a.set(x, y, z), box) !== col.testBox(b.set(-x, y, -z), box)) expect.unreachable(`differs at ${a.toArray()}`);
    }
    const spots = (list: ReadonlyArray<{ pos: readonly number[] }>, f: 1 | -1): string[] => list.map((s) => [f * s.pos[0]!, s.pos[1]!, f * s.pos[2]!].map((v) => (v + 0).toFixed(3).replace(/^-0\.000$/, '0.000')).join()).sort();
    for (const list of [canyon.jumpPads, canyon.spawns, canyon.pickups]) expect(spots(list, -1)).toEqual(spots(list, 1));
  });

  it('has 14 spawns on all three heights, 8 m apart, away from the power items and a step from the river', () => {
    expect(canyon.spawns).toHaveLength(14);
    expect(new Set(canyon.spawns.map((s) => s.pos[1]))).toEqual(new Set([BANK_Y, SHELF_Y, RIM_Y]));
    const power = [...of('mega'), ...of('armorHeavy')];
    canyon.spawns.forEach((s, i) => {
      for (const o of canyon.spawns.slice(i + 1)) expect(dist(s.pos, o.pos), `spawn ${i}`).toBeGreaterThanOrEqual(8);
      for (const p of power) expect(dist(s.pos, p.pos), `${p.kind} at spawn ${i}`).toBeGreaterThanOrEqual(6);
      expect(canyon.pickups.some((p) => p.kind.startsWith('weapon') && dist(s.pos, p.pos) <= 12), `spawn ${i}`).toBe(true);
      for (let k = 0; k < 24; k++) for (let r = 0.25; r < 1.4; r += 0.25) {
        const w = (k * Math.PI) / 12, x = s.pos[0] + Math.cos(w) * r, z = s.pos[2] + Math.sin(w) * r;
        if (Math.max(Math.abs(x), Math.abs(z)) < WALL) expect(below(x, s.pos[1] + 0.5, z), `river ${r} m from spawn ${i}`).toBeGreaterThan(-Infinity);
      }
    });
  });

  it('offers every pickup kind and at least two of each weapon; the prizes lie on the ford and at the tips of the skywalks', () => {
    for (const k of ITEM_KINDS) expect(of(k).length, k).toBeGreaterThanOrEqual(1);
    for (const kind of ['weaponShotgun', 'weaponPlasma', 'weaponRocket', 'weaponRail']) expect(of(kind).length, kind).toBeGreaterThanOrEqual(3);
    expect(of('mega').map((p) => p.pos)).toEqual([[0, BANK_Y, 0]]);
    expect(of('armorHeavy').map((p) => p.pos)).toEqual([[-14.8, RIM_Y, -15.6]]);
    for (const [x, y, z] of [[0, 1, FORD + 1], [0, 1, -FORD - 1], [SKYWALK.x, RIM_Y - 1, SKYWALK.z]] as const) if (z !== SKYWALK.z) for (const s of [1, -1]) expect(below(s * Math.abs(z), y, x)).toBe(-Infinity); // water on both sides of the ford
    expect(below(SKYWALK.x, RIM_Y + 1, SKYWALK.z)).toBe(-Infinity); // and through the eye of the horseshoe
  });

  it('keeps ramps walkable (rise to run 0.62) and every floor 2.4 m clear', () => {
    for (const p of canyon.prims) if (p.kind === 'ramp') {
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
    for (let y = -1.4; y < LID_Y - 1; y += 0.55) for (let i = 0; i < 120; i++) {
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
      if (col.testBox(from.set(x, 13, z), hull)) continue;
      col.traceBox(from, to.set(x, 30, z), hull, t);
      expect(t.fraction, `open above ${x}, ${z}`).toBeLessThan(1);
    }
  });

  it('shows the prize on the ford from the rim and from below the arch, not from the arch itself', () => {
    const mega = new Vector3(0, BANK_Y + 0.8, 0);
    const sees = (x: number, y: number, z: number): boolean => { col.traceRay(new Vector3(x, y + 1.6, z), mega, t); return t.fraction === 1; };
    expect(sees(0, BANK_Y, -5)).toBe(true);
    expect(sees(8.4, SHELF_Y, 3.6)).toBe(true); // bastion
    expect(sees(17, SHELF_Y, -1)).toBe(true); // strip
    expect(sees(0.5, RIM_Y, 0)).toBe(false);
    expect(RIVER_Y).toBeGreaterThan(KILL_Y + HULL_HEIGHT); // a body has gone under before it dies
  });
});

describe('CONDOR CANYON navigation', () => {
  it('stays within 420 nodes without warnings and holds every spawn, item and pad', () => {
    expect(nav.nodes.length).toBeLessThanOrEqual(420);
    expect(nav.stats!.warnings).toEqual([]);
    const count = (k: 'spawn' | 'pickup' | 'pad'): number => new Set(nav.nodes.map((v) => v[k]).filter((v) => v >= 0)).size;
    expect(count('spawn')).toBe(canyon.spawns.length);
    expect(count('pickup')).toBe(canyon.pickups.length);
    expect(count('pad')).toBe(10);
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
    const node = (kind: string): number => nav.nodes.find((n) => n.pickup === canyon.pickups.findIndex((p) => p.kind === kind))!.id;
    expect(routes(node('armorHeavy'), (l) => l.kind !== 'drop').get(node('mega'))!).toBeGreaterThanOrEqual(25);
    expect(routes(node('mega'), (l) => l.kind === 'walk').get(node('armorHeavy'))!).toBeGreaterThanOrEqual(25);
  });

  it('lets bots drop from the rim to the shelf and the banks, never into the river', () => {
    const falls = nav.links.filter((l) => l.kind === 'drop'), kinds = new Set<string>();
    for (const l of falls) {
      const a = nav.nodes[l.from]!.pos, b = nav.nodes[l.to]!.pos;
      expect(a.y - b.y).toBeLessThanOrEqual(RIM_Y + 0.01);
      expect(b.y).toBeGreaterThanOrEqual(BANK_Y - 0.01);
      kinds.add(`${storey(a.y)}>${storey(b.y)}`);
    }
    for (const k of ['2>1', '2>0', '1>0']) expect(kinds.has(k), k).toBe(true);
  });
});

describe('CONDOR CANYON in motion', () => {
  const start = (): World => {
    const w = new World(canyon, col, validateMatchConfig({ ...DEFAULT_MATCH, mapId: 'canyon', botCount: 0, dummies: 0 }));
    w.start();
    w.match.phase = 'playing';
    return w;
  };
  const world = start(), actor = world.actors[0]!;

  it('has ten pads, two of each kind, at 10 m/s or less onto flat fields', () => {
    const kinds = canyon.jumpPads.map((p) => `${p.pos[1]}>${p.target[1]}`).sort();
    expect(kinds).toEqual([[BANK_Y, SHELF_Y], [SHELF_Y, RIM_Y], [SHELF_Y, RIM_Y], [BANK_Y, RIM_Y], [RIM_Y, BANK_Y]].flatMap(([a, b]) => [`${a}>${b}`, `${a}>${b}`]).sort());
    for (const [i, p] of canyon.jumpPads.entries()) {
      const v = computeLaunch(new Vector3(...p.pos), new Vector3(...p.target), p.apex, GRAVITY, new Vector3());
      expect(Math.hypot(v.x, v.z), 'pad ' + i).toBeLessThanOrEqual(10);
      for (let x = -0.8; x <= 0.81; x += 0.4) for (let z = -0.8; z <= 0.81; z += 0.4) expect(below(p.target[0] + x, p.target[1] + 1, p.target[2] + z), `pad ${i} field ${x} ${z}`).toBeCloseTo(p.target[1], 2);
    }
  });

  it('lands on target from the centre and from eight points near the rim', () => {
    for (const [i, pad] of canyon.jumpPads.entries()) for (let k = 0; k < 9; k++) {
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

  it('flies the condor line: six pads carry a runner once around the canyon in less than 25 s', () => {
    const w = start(), me = w.actors[0]!, order = [0, 2, 4, 1, 3, 5], line = order.map((i) => canyon.jumpPads[i]!);
    place(me, line[0]!.pos[0], line[0]!.pos[1], line[0]!.pos[2] + 1.6);
    const used: number[] = [];
    let next = 0, ticks = 0, top = 0;
    for (; used.length < 7 && ticks < 30 / SIM_DT; ticks++) {
      const p = line[next % 6]!, dx = p.pos[0] - me.pos.x, dz = p.pos[2] - me.pos.z;
      const flying = !me.grounded;
      me.cmd.moveYaw = Math.atan2(-dx, -dz) - me.rigYaw;
      me.cmd.moveForward = flying ? 0 : 1;
      w.events.length = 0;
      w.step();
      top = Math.max(top, me.pos.y);
      for (const e of w.events) if (e.type === 'jumpPad' && e.actor === me.id) { used.push(e.index); next++; }
    }
    expect(used, `after ${(ticks * SIM_DT).toFixed(1)} s at ${me.pos.toArray()}`).toEqual([...order, 0]);
    expect(ticks * SIM_DT).toBeLessThan(25);
    expect(top).toBeGreaterThan(12);
  });

  it('kills in the river and gives the frag to whoever pushed', () => {
    for (const pushed of [true, false]) {
      const w = start(), me = w.actors[0]!, other = w.addActor('dummy', 'OTHER', 0xffffff);
      place(me, 8, BANK_Y, 0);
      expect(below(8, 0.5, 0)).toBe(-Infinity); // the bend below the arch
      if (pushed) { me.lastAttacker = other.id; me.lastAttackerTime = w.time; }
      const kills: GameEvent[] = [];
      for (let n = 0; n < 240 && me.alive; n++) {
        w.events.length = 0;
        w.step();
        kills.push(...w.events.filter((e) => e.type === 'kill'));
      }
      expect(me.alive).toBe(false);
      expect(kills).toHaveLength(1);
      expect(kills[0]).toMatchObject({ cause: 'void', victim: me.id, killer: pushed ? other.id : -1, suicide: !pushed });
      expect(other.frags, pushed ? 'pushed' : 'slipped').toBe(pushed ? 1 : 0);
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
