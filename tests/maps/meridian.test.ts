import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { GRAVITY, HULL_HALF_WIDTH, HULL_HEIGHT, SIM_DT } from '../../src/config/constants';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { ITEM_KINDS } from '../../src/config/pickups';
import { generateNavGraph } from '../../src/ai/navgraph/generate';
import type { NavLink } from '../../src/ai/navgraph/NavGraph';
import { ABYSS_Y, CLEFT, COURT_Y, CRAG_Y, DRUM, HEIGHTS, ICE_Y, KILL_Y, meridian, OUT, RAIL_H, RAILS, RAMPART_Y, TELESCOPE, WALL } from '../../src/maps/meridian';
import { buildColliders } from '../../src/maps/builders/colliders';
import { validateMap } from '../../src/maps/validate';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { createTrace } from '../../src/sim/collision/trace';
import type { GameEvent } from '../../src/sim/events';
import { computeLaunch } from '../../src/sim/jumpPads';
import { World } from '../../src/sim/World';
import { place } from '../sim/testWorld';

const col = new CollisionWorld(buildColliders(meridian));
const nav = generateNavGraph(meridian, col);
const dist = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
const of = (kind: string) => meridian.pickups.filter((p) => p.kind === kind);
const t = createTrace(), hull = new Vector3(HULL_HALF_WIDTH, HULL_HEIGHT / 2, HULL_HALF_WIDTH);
/** Height of the first floor below a point, -Infinity over the abyss. */
const below = (x: number, y: number, z: number): number => {
  col.traceRay(new Vector3(x, y, z), new Vector3(x, KILL_Y - 1, z), t);
  return t.fraction === 1 ? -Infinity : t.endPos.y;
};
/** Ice, courts, crag, ramparts as 0 to 3. */
const storey = (y: number): number => (y > 4.05 ? 3 : y > 1.35 ? 2 : y > -2.1 ? 1 : 0);

describe('FROST MERIDIAN', () => {
  it('passes validateMap and keeps the 44 x 44 m footprint', () => {
    expect(validateMap(meridian)).toEqual([]);
    expect([meridian.id, meridian.theme]).toEqual(['meridian', 'meridian']);
    expect(meridian.bounds.min).toEqual([-OUT, ABYSS_Y, -OUT]);
    expect(OUT).toBe(22);
    expect(KILL_Y).toBeLessThan(ABYSS_Y);
  });

  it('has 180 degree symmetric collision below the telescope, spawns, pads and items', () => {
    const box = new Vector3(0.12, 0.12, 0.12), a = new Vector3(), b = new Vector3();
    for (let y = -8.9; y < 8; y += 0.43) for (let x = -21.7; x <= 21.7; x += 0.71) for (let z = 0.03; z <= 21.7; z += 0.71) {
      if (col.testBox(a.set(x, y, z), box) !== col.testBox(b.set(-x, y, -z), box)) expect.unreachable(`differs at ${a.toArray()}`);
    }
    const spots = (list: ReadonlyArray<{ pos: readonly number[] }>, f: 1 | -1): string[] => list.map((s) => [f * s.pos[0]!, s.pos[1]!, f * s.pos[2]!].map((v) => (v + 0).toFixed(3).replace(/^-0\.000$/, '0.000')).join()).sort();
    for (const list of [meridian.jumpPads, meridian.spawns, meridian.pickups]) expect(spots(list, -1)).toEqual(spots(list, 1));
  });

  it('has 14 spawns on courts, crag and ramparts, none in the ice, 8 m apart and away from the power items and the abyss', () => {
    expect(meridian.spawns).toHaveLength(14);
    expect(new Set(meridian.spawns.map((s) => s.pos[1]))).toEqual(new Set([COURT_Y, CRAG_Y, RAMPART_Y]));
    const power = [...of('mega'), ...of('armorHeavy')];
    meridian.spawns.forEach((s, i) => {
      for (const o of meridian.spawns.slice(i + 1)) expect(dist(s.pos, o.pos), `spawn ${i}`).toBeGreaterThanOrEqual(8);
      for (const p of power) expect(dist(s.pos, p.pos), `${p.kind} at spawn ${i}`).toBeGreaterThanOrEqual(6);
      expect(meridian.pickups.some((p) => p.kind.startsWith('weapon') && dist(s.pos, p.pos) <= 12), `spawn ${i}`).toBe(true);
      for (let k = 0; k < 24; k++) for (let r = 0.25; r < 3; r += 0.25) {
        const w = (k * Math.PI) / 12, x = s.pos[0] + Math.cos(w) * r, z = s.pos[2] + Math.sin(w) * r;
        if (Math.max(Math.abs(x), Math.abs(z)) < WALL) expect(below(x, s.pos[1] + 0.5, z), `abyss ${r} m from spawn ${i}`).toBeGreaterThan(-Infinity);
      }
    });
  });

  it('offers every pickup kind and at least two of each weapon; the prizes lie at the bottom of the ice and on the crags', () => {
    for (const k of ITEM_KINDS) expect(of(k).length, k).toBeGreaterThanOrEqual(1);
    for (const kind of ['weaponShotgun', 'weaponPlasma', 'weaponRocket', 'weaponRail']) expect(of(kind).length, kind).toBeGreaterThanOrEqual(3);
    expect(of('mega').map((p) => p.pos)).toEqual([[0, ICE_Y, 0]]);
    expect(of('armorHeavy').map((p) => p.pos[1])).toEqual([CRAG_Y]);
  });

  it('keeps ramps walkable (rise to run 0.62) and every floor 2.4 m clear', () => {
    for (const p of meridian.prims) if (p.kind === 'ramp') {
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
    for (let y = -7.9; y < 12.4; y += 0.55) for (let i = 0; i < 120; i++) {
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
      if (col.testBox(from.set(x, 12, z), hull)) continue; // dome
      col.traceBox(from, to.set(x, 30, z), hull, t);
      expect(t.fraction, `open above ${x}, ${z}`).toBeLessThan(1);
    }
  });

  it('opens the drum from the ice to the dome: the prize is in sight from the gallery', () => {
    const mega = new Vector3(0, ICE_Y + 0.8, 0);
    for (let k = 0; k < 4; k++) { // the open sides; handrails guard the diagonals
      const a = (k * Math.PI) / 2;
      col.traceRay(new Vector3(Math.cos(a) * (DRUM.gallery + 0.35), RAMPART_Y + 1.6, Math.sin(a) * (DRUM.gallery + 0.35)), mega, t);
      expect(t.fraction, `gallery ${k * 90}`).toBe(1);
    }
    expect(TELESCOPE.axle - TELESCOPE.radius).toBeGreaterThan(RAMPART_Y + 3);
  });
});

describe('FROST MERIDIAN navigation', () => {
  it('stays within 420 nodes without warnings and holds every spawn, item and pad', () => {
    expect(nav.nodes.length).toBeLessThanOrEqual(420);
    expect(nav.stats!.warnings).toEqual([]);
    const count = (k: 'spawn' | 'pickup' | 'pad'): number => new Set(nav.nodes.map((v) => v[k]).filter((v) => v >= 0)).size;
    expect(count('spawn')).toBe(meridian.spawns.length);
    expect(count('pickup')).toBe(meridian.pickups.length);
    expect(count('pad')).toBe(8);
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
    const node = (kind: string): number => nav.nodes.find((n) => n.pickup === meridian.pickups.findIndex((p) => p.kind === kind))!.id;
    expect(routes(node('armorHeavy'), (l) => l.kind !== 'drop').get(node('mega'))!).toBeGreaterThanOrEqual(25);
    expect(routes(node('mega'), (l) => l.kind === 'walk').get(node('armorHeavy'))!).toBeGreaterThanOrEqual(25);
  });

  it('lets bots drop from the ramparts to the courts and from the courts into the ice, never into the abyss', () => {
    const falls = nav.links.filter((l) => l.kind === 'drop'), kinds = new Set<string>();
    for (const l of falls) {
      const a = nav.nodes[l.from]!.pos, b = nav.nodes[l.to]!.pos;
      expect(a.y - b.y).toBeLessThanOrEqual(9.7);
      expect(b.y).toBeGreaterThanOrEqual(ICE_Y - 0.01);
      kinds.add(`${storey(a.y)}>${storey(b.y)}`);
    }
    for (const k of ['3>1', '1>0']) expect(kinds.has(k), k).toBe(true);
  });
});

describe('FROST MERIDIAN in motion', () => {
  const start = (): World => {
    const w = new World(meridian, col, validateMatchConfig({ ...DEFAULT_MATCH, mapId: 'meridian', botCount: 0, dummies: 0 }));
    w.start();
    w.match.phase = 'playing';
    return w;
  };
  const world = start(), actor = world.actors[0]!;

  it('has eight pads, two of each kind, at 10 m/s or less onto flat fields', () => {
    const kinds = meridian.jumpPads.map((p) => `${p.pos[1]}>${p.target[1]}`).sort();
    expect(kinds).toEqual([`${ICE_Y}>${COURT_Y}`, `${ICE_Y}>${COURT_Y}`, `${ICE_Y}>${RAMPART_Y}`, `${ICE_Y}>${RAMPART_Y}`, `${COURT_Y}>${RAMPART_Y}`, `${COURT_Y}>${RAMPART_Y}`, `${COURT_Y}>${RAMPART_Y}`, `${COURT_Y}>${RAMPART_Y}`]);
    for (const [i, p] of meridian.jumpPads.entries()) {
      const v = computeLaunch(new Vector3(...p.pos), new Vector3(...p.target), p.apex, GRAVITY, new Vector3());
      expect(Math.hypot(v.x, v.z), 'pad ' + i).toBeLessThanOrEqual(10);
      for (let x = -0.8; x <= 0.81; x += 0.4) for (let z = -0.8; z <= 0.81; z += 0.4) expect(below(p.target[0] + x, p.target[1] + 1, p.target[2] + z), `pad ${i} field ${x} ${z}`).toBeCloseTo(p.target[1], 2);
    }
  });

  it('lands on target from the centre and from eight points near the rim', () => {
    for (const [i, pad] of meridian.jumpPads.entries()) for (let k = 0; k < 9; k++) {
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

  it('kills in the abyss and gives the frag to whoever pushed', () => {
    for (const pushed of [true, false]) {
      const w = start(), me = w.actors[0]!, other = w.addActor('dummy', 'OTHER', 0xffffff);
      place(me, 15.9, COURT_Y, 1);
      expect(below(15.9, 0.5, 1)).toBe(-Infinity); // between the edge of the ice and the outer bridge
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

  it('is deadly only beyond the ice: the abyss lies outside of the crevasse floor, below the outer bridges', () => {
    for (let x = -20.8; x <= 20.8; x += 0.8) for (let z = -20.8; z <= 20.8; z += 0.8) {
      if (below(x, 12, z) > -Infinity && below(x, -0.7, z) > -Infinity) continue;
      if (col.testBox(new Vector3(x, -0.7, z), new Vector3(0.01, 0.01, 0.01))) continue; // rock
      expect(Math.abs(x), `${x}, ${z}`).toBeGreaterThan(CLEFT.ice - 0.05);
      expect(Math.abs(z), `${x}, ${z}`).toBeLessThan(CLEFT.z + 0.05);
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
      if (Math.abs(m[0]) > WALL - 0.3) continue; // the outer edge of the bridge is the end of the world for shots, too
      for (const y of [RAIL_H - 0.35, RAIL_H + 0.15]) {
        col.traceRay(new Vector3(m[0] + nx * 0.4, m[1] + y, m[2] + nz * 0.4), new Vector3(m[0] - nx * 0.4, m[1] + y, m[2] - nz * 0.4), t);
        expect(t.fraction, `shot past rail ${a} - ${b} at ${y}`).toBe(1);
      }
    }
    expect(checked).toBeGreaterThan(20);
  });
});
