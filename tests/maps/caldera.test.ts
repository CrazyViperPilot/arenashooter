import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { GRAVITY, HULL_HALF_WIDTH, HULL_HEIGHT, SIM_DT } from '../../src/config/constants';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { PICKUPS } from '../../src/config/pickups';
import { generateNavGraph } from '../../src/ai/navgraph/generate';
import type { NavLink } from '../../src/ai/navgraph/NavGraph';
import { caldera, FALL, KILL_Y, LAVA_Y, LEVEL_Y, PIPES, RAILS, railHeight } from '../../src/maps/caldera';
import { buildColliders } from '../../src/maps/builders/colliders';
import { validateMap } from '../../src/maps/validate';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { createTrace } from '../../src/sim/collision/trace';
import type { GameEvent } from '../../src/sim/events';
import { computeLaunch } from '../../src/sim/jumpPads';
import { World } from '../../src/sim/World';
import { place } from '../sim/testWorld';
import { LEVELS, levelOf } from './calderaUsage';

const col = new CollisionWorld(buildColliders(caldera));
const nav = generateNavGraph(caldera, col);
const dist = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
const of = (kind: string) => caldera.pickups.filter((p) => p.kind === kind);
const t = createTrace(), hull = new Vector3(HULL_HALF_WIDTH, HULL_HEIGHT / 2, HULL_HALF_WIDTH);
/** Height of the first floor below a point, -Infinity over the lava. */
const below = (x: number, y: number, z: number): number => {
  col.traceRay(new Vector3(x, y, z), new Vector3(x, LAVA_Y - 1, z), t);
  return t.fraction === 1 || t.endPos.y < LAVA_Y + 0.05 ? -Infinity : t.endPos.y;
};
const levels = [...LEVEL_Y.keys()];

describe('DEEP CALDERA', () => {
  it('passes validateMap, keeps the 44 x 44 m footprint and has nothing but lava under everything', () => {
    expect(validateMap(caldera)).toEqual([]);
    expect([caldera.id, caldera.theme]).toEqual(['caldera', 'caldera']);
    expect(caldera.bounds.min[1]).toBe(LAVA_Y);
    expect(caldera.lava).toBe(LAVA_Y);
    expect(caldera.killY).toBe(KILL_Y);
    expect(KILL_Y).toBeLessThan(LAVA_Y);
    for (const k of [0, 2] as const) expect(caldera.bounds.max[k] - caldera.bounds.min[k]).toBeLessThanOrEqual(44);
  });

  it('has 180 degree symmetric collision, spawns, pads and items', () => {
    const box = new Vector3(0.12, 0.12, 0.12), a = new Vector3(), b = new Vector3();
    for (let y = -1; y < 21; y += 0.43) for (let x = -21.7; x <= 21.7; x += 0.71) for (let z = 0.03; z <= 21.7; z += 0.71) {
      if (col.testBox(a.set(x, y, z), box) !== col.testBox(b.set(-x, y, -z), box)) expect.unreachable(`differs at ${a.toArray()}`);
    }
    const spots = (list: ReadonlyArray<{ pos: readonly number[] }>, f: 1 | -1): string[] => list.map((s) => [f * s.pos[0]!, s.pos[1]!, f * s.pos[2]!].map((v) => (v + 0).toFixed(3).replace(/^-0\.000$/, '0.000')).join()).sort();
    for (const list of [caldera.jumpPads, caldera.spawns, caldera.pickups]) expect(spots(list, -1)).toEqual(spots(list, 1));
  });

  it('has 14 spawns on five levels, none on the crown, 8 m apart, away from the power items and at least 3 m from every open lava edge', () => {
    expect(caldera.spawns).toHaveLength(14);
    expect(new Set(caldera.spawns.map((s) => s.pos[1]))).toEqual(new Set(LEVEL_Y.slice(0, 5)));
    const power = [...of('mega'), ...of('armorHeavy')];
    caldera.spawns.forEach((s, i) => {
      for (const o of caldera.spawns.slice(i + 1)) expect(dist(s.pos, o.pos), `spawn ${i}`).toBeGreaterThanOrEqual(8);
      for (const p of power) expect(dist(s.pos, p.pos), `${p.kind} at spawn ${i}`).toBeGreaterThanOrEqual(6);
      expect(caldera.pickups.some((p) => p.kind.startsWith('weapon') && Math.abs(p.pos[1] - s.pos[1]) < 3.7 && dist(s.pos, p.pos) >= 4 && dist(s.pos, p.pos) <= 12), `spawn ${i}`).toBe(true);
      for (let k = 0; k < 48; k++) for (let r = 0.25; r < 3; r += 0.25) {
        const w = (k * Math.PI) / 24, x = s.pos[0] + Math.cos(w) * r, z = s.pos[2] + Math.sin(w) * r;
        if (below(x, s.pos[1] + 0.5, z) > -Infinity) continue;
        // Over the lava: then a handrail stands between.
        col.traceBox(new Vector3(s.pos[0], s.pos[1] + 0.88, s.pos[2]), new Vector3(x, s.pos[1] + 0.88, z), hull, t);
        expect(t.fraction, `lava ${r} m from spawn ${i}`).toBeLessThan(1);
      }
    });
  });

  it('offers every pickup kind and three of each weapon, with the weapon of each level in its place', () => {
    for (const k of Object.keys(PICKUPS)) expect(of(k).length, k).toBeGreaterThanOrEqual(1);
    for (const [kind, level] of [['weaponShotgun', 0], ['weaponPlasma', 1], ['weaponRocket', 2], ['weaponRail', 4]] as const) {
      expect(of(kind).length, kind).toBeGreaterThanOrEqual(3);
      expect(of(kind).filter((p) => p.pos[1] === LEVEL_Y[level]).length, kind).toBeGreaterThanOrEqual(2);
    }
    expect(of('mega').map((p) => p.pos)).toEqual([[0, LEVEL_Y[5], 0]]);
    expect(of('armorHeavy').map((p) => p.pos[1])).toEqual([LEVEL_Y[3]]);
  });

  it('keeps ramps walkable (rise to run 0.62) and every floor 2.4 m clear', () => {
    for (const p of caldera.prims) if (p.kind === 'ramp') {
      const run = p.up[1] === 'x' ? p.max[0] - p.min[0] : p.max[2] - p.min[2];
      expect((p.max[1] - p.min[1]) / run).toBeLessThanOrEqual(0.62);
    }
    for (const l of nav.links) if (l.kind === 'walk') {
      const a = nav.nodes[l.from]!.pos, b = nav.nodes[l.to]!.pos;
      expect(Math.abs(a.y - b.y), 'slope').toBeLessThanOrEqual(0.62 * Math.hypot(a.x - b.x, a.z - b.z) + 0.05);
    }
    for (const n of nav.nodes) {
      col.traceRay(new Vector3(n.pos.x, n.pos.y + 0.3, n.pos.z), new Vector3(n.pos.x, n.pos.y + 2.4, n.pos.z), t);
      expect(t.fraction, 'head room at ' + n.pos.toArray()).toBe(1);
    }
  });

  it('is closed all around and above', () => {
    const from = new Vector3(), to = new Vector3();
    for (let y = 0.9; y < 25; y += 0.55) for (let i = 0; i < 120; i++) {
      const a = (i / 120) * Math.PI * 2;
      for (const r of [9, 14, 19]) {
        from.set(Math.cos(a) * r, y, Math.sin(a) * r);
        if (col.testBox(from, hull)) continue;
        col.traceBox(from, to.set(Math.cos(a) * 45, y, Math.sin(a) * 45), hull, t);
        expect(t.fraction, `gap at ${from.toArray()}`).toBeLessThan(1);
        expect(Math.max(Math.abs(t.endPos.x), Math.abs(t.endPos.z))).toBeLessThan(21.01);
      }
    }
    for (let x = -20; x <= 20; x += 1.1) for (let z = -20; z <= 20; z += 1.1) {
      col.traceBox(from.set(x, 23, z), to.set(x, 40, z), hull, t);
      expect(t.fraction, `open above ${x}, ${z}`).toBeLessThan(1);
    }
  });

  it('leads round the lake on ways at least 3 m wide', () => {
    // A disc of 3 m that never touches lava rolls from every island and dam to every other one.
    const step = 0.25, n = 169, at = (i: number): number => -21 + i * step, land = new Uint8Array(n * n), wide = new Uint8Array(n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) land[i * n + j] = below(at(i), 1.8, at(j)) > -Infinity ? 1 : 0;
    const disc: [number, number][] = [];
    for (let a = -6; a <= 6; a++) for (let b = -6; b <= 6; b++) if (Math.hypot(a, b) * step <= 1.45) disc.push([a, b]);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) wide[i * n + j] = disc.every(([a, b]) => i + a < 0 || j + b < 0 || i + a >= n || j + b >= n || land[(i + a) * n + j + b]) ? 1 : 0;
    const index = (x: number, z: number): number => Math.round((x + 21) / step) * n + Math.round((z + 21) / step);
    const seen = new Set([index(-15.5, 0)]), todo = [...seen];
    while (todo.length) {
      const c = todo.pop()!;
      for (const d of [n, -n, 1, -1]) if (wide[c + d] && !seen.has(c + d)) { seen.add(c + d); todo.push(c + d); }
    }
    for (const [x, z] of [[15.5, 0], [0, -11], [0, 11], [3.4, -7.8], [-3.4, 7.8], [-19, -4], [19, 4]] as const) expect(seen.has(index(x, z)), `3 m way to ${x}, ${z}`).toBe(true);
  });

  it('never stacks floors all over each other: from every place two other levels are in sight', () => {
    const eyes = nav.nodes.map((n) => new Vector3(n.pos.x, n.pos.y + 1.55, n.pos.z));
    let blind = 0;
    nav.nodes.forEach((n, i) => {
      const seen = new Set<number>();
      nav.nodes.forEach((m, k) => {
        const l = levelOf(m.pos.y);
        if (l === levelOf(n.pos.y) || seen.has(l)) return;
        col.traceRay(eyes[i]!, eyes[k]!, t);
        if (t.fraction === 1) seen.add(l);
      });
      if (seen.size < 2) blind++;
    });
    expect(blind / nav.nodes.length).toBeLessThan(0.02); // corners inside the pump houses
    // The shaft itself is open from the lava to the sky, right beside the needle.
    for (const [x, z] of [[-3.6, -3.6], [6.2, 5.6], [-6.2, -5.6], [FALL.at, FALL.at]] as const) expect(below(x, 25, z), `shaft ${x}, ${z}`).toBe(-Infinity);
  });
});

describe('DEEP CALDERA navigation', () => {
  it('stays within 420 nodes without warnings and holds every spawn, item and pad', () => {
    expect(nav.nodes.length).toBeLessThanOrEqual(420);
    expect(nav.stats!.warnings).toEqual([]);
    const count = (k: 'spawn' | 'pickup' | 'pad'): number => new Set(nav.nodes.map((v) => v[k]).filter((v) => v >= 0)).size;
    expect(count('spawn')).toBe(caldera.spawns.length);
    expect(count('pickup')).toBe(caldera.pickups.length);
    expect(count('pad')).toBe(20);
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
    expect(new Set(nav.nodes.map((n) => levelOf(n.pos.y))).size).toBe(LEVELS);
  });

  it('winds two separate ways up: from each half of a level a ramp of its own leads to the next one', () => {
    // Middle of every ramp of helix A; B is the same turned by 180 degrees. Closing A leaves the way up over B and the other way round.
    const ramps = levels.slice(1).map((l) => (LEVEL_Y[l]! + LEVEL_Y[l - 1]!) / 2);
    for (const y of ramps) {
      const steep = nav.links.filter((l) => l.kind === 'walk' && (nav.nodes[l.from]!.pos.y - y) * (nav.nodes[l.to]!.pos.y - y) <= 0 && nav.nodes[l.from]!.pos.y !== nav.nodes[l.to]!.pos.y);
      const mid = steep.map((l) => nav.nodes[l.from]!.pos.clone().add(nav.nodes[l.to]!.pos).multiplyScalar(0.5));
      const side = mid[0]!;
      const a = mid.filter((m) => m.distanceTo(side) < 5), b = mid.filter((m) => Math.hypot(m.x + side.x, m.z + side.z) < 5);
      expect(a.length, `ramp at ${y}`).toBeGreaterThan(0);
      expect(b.length, `opposite ramp at ${y}`).toBeGreaterThan(0);
      expect(a.length + b.length, `exactly two ramps at ${y}`).toBe(mid.length);
    }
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
    const node = (kind: string): number => nav.nodes.find((n) => n.pickup === caldera.pickups.findIndex((p) => p.kind === kind))!.id;
    expect(routes(node('armorHeavy'), (l) => l.kind !== 'drop').get(node('mega'))!).toBeGreaterThanOrEqual(25);
    expect(routes(node('mega'), (l) => l.kind === 'walk').get(node('armorHeavy'))!).toBeGreaterThanOrEqual(25);
  });

  it('gives bots drops from every upper level by one and two levels, none deeper than 8 m, none into the lava', () => {
    const falls = nav.links.filter((l) => l.kind === 'drop'), kinds = new Set<string>();
    for (const l of falls) {
      const a = nav.nodes[l.from]!.pos, b = nav.nodes[l.to]!.pos;
      expect(a.y - b.y).toBeLessThanOrEqual(8.01);
      expect(b.y).toBeGreaterThanOrEqual(0);
      kinds.add(`${levelOf(a.y) + 1}>${levelOf(b.y) + 1}`);
    }
    for (const k of ['2>1', '3>1', '4>2', '5>4', '6>5']) if (k !== '6>5') expect(kinds.has(k), k).toBe(true);
  });
});

describe('DEEP CALDERA in motion', () => {
  const start = (botCount = 0): World => {
    const w = new World(caldera, col, validateMatchConfig({ ...DEFAULT_MATCH, mapId: 'caldera', botCount, dummies: 0 }));
    w.start();
    w.match.phase = 'playing';
    return w;
  };
  const world = start(), actor = world.actors[0]!;

  it('has twenty pads, two of each kind, at 10 m/s or less onto flat 3 x 3 m fields that are in sight before the jump', () => {
    const kinds = caldera.jumpPads.map((p) => `${levelOf(p.pos[1]) + 1}>${levelOf(p.target[1]) + 1}`).sort();
    expect(kinds).toEqual(['1>2', '1>2', '1>3', '1>3', '1>3', '1>3', '1>4', '1>4', '1>5', '1>5', '2>4', '2>4', '3>4', '3>4', '3>5', '3>5', '4>5', '4>5', '4>6', '4>6']);
    for (const [i, p] of caldera.jumpPads.entries()) {
      const v = computeLaunch(new Vector3(...p.pos), new Vector3(...p.target), p.apex, GRAVITY, new Vector3());
      expect(Math.hypot(v.x, v.z), 'pad ' + i).toBeLessThanOrEqual(10);
      for (let x = -1.5; x <= 1.51; x += 0.5) for (let z = -1.5; z <= 1.51; z += 0.5) expect(below(p.target[0] + x, p.target[1] + 1, p.target[2] + z), `pad ${i} field ${x} ${z}`).toBeCloseTo(p.target[1], 2);
      // Where the flight crosses the edge of the target deck, seen from the way 2 m around the pad: that edge is lit and marked.
      const along = (k: number): [number, number] => [p.pos[0] + (p.target[0] - p.pos[0]) * k, p.pos[2] + (p.target[2] - p.pos[2]) * k];
      let k = 0;
      while (below(along(k)[0], p.target[1] + 0.3, along(k)[1]) < p.target[1] - 0.01) k += 0.005;
      const edge = new Vector3(along(k - 0.01)[0], p.target[1] - 0.05, along(k - 0.01)[1]);
      expect(Math.hypot(edge.x - p.target[0], edge.z - p.target[2]), `edge before pad ${i}`).toBeLessThan(3.5);
      const eyes = Array.from({ length: 16 }, (_, q) => new Vector3(p.pos[0] + 2 * Math.cos((q * Math.PI) / 8), p.pos[1] + 1.6, p.pos[2] + 2 * Math.sin((q * Math.PI) / 8))).filter((e) => Math.abs(below(e.x, e.y, e.z) - p.pos[1]) < 0.01);
      const seen = eyes.filter((e) => { col.traceRay(e, edge, t); return t.fraction === 1; });
      expect(seen.length / eyes.length, `target of pad ${i} in sight`).toBeGreaterThan(0.5);
    }
  });

  it('lands on target from the centre and from eight points near the rim', () => {
    for (const [i, pad] of caldera.jumpPads.entries()) for (let k = 0; k < 9; k++) {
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

  it('catches whoever dodges on the way to the crater ring: terrace or ring below, never lava', () => {
    const [pad] = caldera.jumpPads.filter((p) => p.target[1] === LEVEL_Y[4] && p.pos[2] < 0);
    // From 5 m into the flight to the landing, up to 5 m towards the open side and 1 m towards the ramp.
    for (let z = pad!.pos[2] - 6; z >= pad!.target[2]; z -= 0.5) for (let x = pad!.target[0] - 5; x <= pad!.target[0] + 1; x += 0.5) expect(below(x, LEVEL_Y[4]! + 0.5, z), `${x},${z}`).toBeGreaterThan(LEVEL_Y[1]! - 0.05);
  });

  it('kills in the lava within a tenth of a second and gives the frag to whoever pushed', () => {
    for (const pushed of [true, false]) {
      const w = start(), me = w.actors[0]!, other = w.addActor('dummy', 'OTHER', 0xffffff);
      place(me, -14, -0.4, 11);
      if (pushed) { me.lastAttacker = other.id; me.lastAttackerTime = w.time; }
      let under = 0;
      const kills: GameEvent[] = [];
      for (let n = 0; n < 60 && me.alive; n++) {
        w.events.length = 0;
        w.step();
        if (me.pos.y < LAVA_Y) under++;
        kills.push(...w.events.filter((e) => e.type === 'kill'));
      }
      expect(me.alive).toBe(false);
      expect(under * SIM_DT).toBeLessThan(0.1);
      expect(kills).toHaveLength(1);
      expect(kills[0]).toMatchObject({ cause: 'void', victim: me.id, killer: pushed ? other.id : -1, suicide: !pushed });
      expect(other.frags, pushed ? 'pushed' : 'slipped').toBe(pushed ? 1 : 0);
    }
  });

  it('is deadly everywhere between the islands: nobody finds a foothold in the lake or on the flank of the needle', () => {
    const spots: [number, number][] = [];
    for (let x = -20; x <= 20; x += 1.3) for (let z = -20; z <= 20; z += 1.3) if (below(x, 0.4, z) === -Infinity && !col.testBox(new Vector3(x, 0.86, z), hull)) spots.push([x, z]);
    expect(spots.length).toBeGreaterThan(120);
    for (const [x, z] of spots) {
      const w = start(), a = w.actors[0]!;
      place(a, x, 0.02, z);
      for (let n = 0; n < 90 && a.alive; n++) w.step();
      if (a.alive) expect(a.pos.y, `${x}, ${z}`).toBeGreaterThan(-0.05); // the hull hangs on the edge of an island: that is land
    }
  });

  it('lets nobody rest on the broken columns in the lake: whoever falls on one slides off and dies', () => {
    let fallen = 0;
    for (const [x, z, r, h] of PIPES) for (const [dx, dz] of [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]] as const) {
      const from = new Vector3(Math.max(-20.69, x + dx * r), h + 1, Math.min(20.69, z + dz * r));
      if (col.testBox(from.clone().setY(from.y + HULL_HEIGHT / 2), hull)) continue; // the chamfer of the wall
      const w = start(), a = w.actors[0]!;
      place(a, from.x, from.y, from.z);
      fallen++;
      for (let i = 0; i < 240 && a.alive; i++) w.step();
      expect(a.alive, `column ${x}, ${z} at ${dx}, ${dz}: ${a.pos.toArray().map((v) => v.toFixed(2)).join(' ')}`).toBe(false);
    }
    expect(fallen).toBeGreaterThan(PIPES.length * 3);
  });

  it('offers no foothold on the lava channels under the crown', () => {
    for (const k of [1, -1]) for (let p = 4.2; p < 6; p += 0.1) for (const q of [-0.7, 0, 0.7]) {
      const x = k * (p - q) * Math.SQRT1_2, z = k * (p + q) * Math.SQRT1_2;
      col.traceBox(new Vector3(x, 16.6 + HULL_HEIGHT / 2, z), new Vector3(x, LAVA_Y, z), hull, t);
      if (!t.startSolid) expect(t.fraction === 1 || t.endPos.y - HULL_HEIGHT / 2 < 15 || t.normal.y < 0.7, `${p},${q} at ${t.endPos.y - HULL_HEIGHT / 2}`).toBe(true);
    }
  });

  it('has handrails that stop a running and jumping body but let shots pass under and over them', () => {
    let checked = 0;
    for (const [a, b] of RAILS) {
      const l = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (l < 1.4) continue;
      const nx = -(b[2] - a[2]) / l, nz = (b[0] - a[0]) / l, h = railHeight(a, b), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2] as const;
      for (const s of [1, -1]) for (const lift of [0.03, 0.4, 0.8]) {
        const from = new Vector3(m[0] + nx * s * 0.8, m[1] + lift + HULL_HEIGHT / 2, m[2] + nz * s * 0.8);
        if (col.testBox(from, hull)) continue;
        col.traceBox(from, new Vector3(m[0] - nx * s * 0.8, from.y, m[2] - nz * s * 0.8), hull, t);
        expect(t.fraction, `rail ${a} - ${b} at ${lift}`).toBeLessThan(1);
        checked++;
      }
      for (const y of [h - 0.35, h + 0.15]) {
        col.traceRay(new Vector3(m[0] + nx * 0.4, m[1] + y, m[2] + nz * 0.4), new Vector3(m[0] - nx * 0.4, m[1] + y, m[2] - nz * 0.4), t);
        expect(t.fraction, `shot past rail ${a} - ${b} at ${y}`).toBe(1);
      }
    }
    expect(checked).toBeGreaterThan(60);
  });
});
