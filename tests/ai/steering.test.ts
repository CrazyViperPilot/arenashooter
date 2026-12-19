// T3.9 steering: the ledge probe, path following through the real movement code (ramp up, drop down, an L-shaped
// walkway over the void that must not be cut), the final approach to an off-node point, and stuck escalation.
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { generateNavGraph } from '../../src/ai/navgraph/generate';
import type { NavGraph } from '../../src/ai/navgraph/NavGraph';
import {
  LEDGE_PROBE_DEPTH, LEDGE_PROBE_DIST, LEDGE_PROBE_NEAR, LEDGE_WALK_DEPTH, PathFollower, STUCK_JUMP, STUCK_NEW_GOAL,
  STUCK_NONE, STUCK_REPATH, StuckDetector, createSteerOut, floorBelow, ledgeSafe, type StuckAction,
} from '../../src/ai/steering';
import { SIM_DT } from '../../src/config/constants';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { yawOf } from '../../src/core/math';
import { buildColliders } from '../../src/maps/builders/colliders';
import { box, ramp } from '../../src/maps/helpers';
import type { MapDef, Prim } from '../../src/maps/MapDef';
import type { Actor } from '../../src/sim/Actor';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { World } from '../../src/sim/World';

function arena(prims: Prim[]): MapDef {
  return {
    id: 'proto', name: 'TEST', description: 'steering test', theme: 'grey',
    bounds: { min: [-30, -10, -30], max: [30, 20, 30] }, killY: -20,
    prims, spawns: [{ pos: [0, 0, 0], yawDeg: 0 }], pickups: [], jumpPads: [], lights: [], recommendedBots: [1, 3],
  };
}

interface Rig { world: World; nav: NavGraph; bot: Actor }

function rig(prims: Prim[], x: number, y: number, z: number): Rig {
  const map = arena(prims);
  const col = new CollisionWorld(buildColliders(map));
  const nav = generateNavGraph(map, col);
  const world = new World(map, col, validateMatchConfig({ ...DEFAULT_MATCH, botCount: 1, spectate: true }));
  const bot = world.addActor('bot', 'T', 0);
  world.start();
  world.match.phase = 'playing';
  bot.pos.set(x, y, z);
  bot.prevPos.copy(bot.pos);
  bot.lastFreePos.copy(bot.pos);
  bot.vel.set(0, 0, 0);
  for (let i = 0; i < 10; i++) world.step(); // settle onto the floor
  return { world, nav, bot };
}

interface Walk { done: boolean; time: number; minY: number; kinds: Set<string>; maxOffWalkway: number }

/** Follows a nav path from the bot to the node nearest `goal`, driving the real movement code. */
function walkTo(r: Rig, goal: Vector3, seconds: number, skipAhead = true, final: Vector3 | null = null): Walk {
  const { world, nav, bot } = r;
  const nodes: number[] = [], links: number[] = [];
  const start = nav.nearest(bot.pos), end = nav.nearest(goal);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThanOrEqual(0);
  expect(nav.findPath(start, end, nodes, links)).toBe(true);
  const f = new PathFollower();
  f.set(nodes, links, world.time, final !== null ? 0.35 : 0.6);
  if (final !== null) f.setFinalPoint(final.x, final.y, final.z);
  const out = createSteerOut();
  const kinds = new Set<string>();
  let minY = bot.pos.y;
  for (let t = 0; t < seconds / SIM_DT; t++) {
    if (skipAhead && t % 6 === 0) f.trySkipAhead(bot, world.col, nav);
    const l = f.currentLink(nav);
    if (l !== null) kinds.add(l.kind);
    f.steer(bot, world, nav, out);
    if (out.done) return { done: true, time: world.time, minY, kinds, maxOffWalkway: 0 };
    bot.cmd.moveYaw = yawOf(out.dirX, out.dirZ);
    bot.cmd.moveForward = out.speed;
    bot.cmd.moveRight = 0;
    bot.cmd.jumpPressed = out.jump;
    world.step();
    minY = Math.min(minY, bot.pos.y);
  }
  return { done: false, time: world.time, minY, kinds, maxOffWalkway: 0 };
}

describe('ledgeSafe', () => {
  // A 6 x 6 platform floating over the void (top y = 5), a low 2 m block on a floor, and a wall on an edge.
  const col = new CollisionWorld(buildColliders(arena([
    box([-3, 4, -3], [3, 5, 3], 'floor'),
    box([3, 5, 2], [3.4, 7, 3], 'wall'), // wall on the +x edge, z 2..3 only
    box([10, -1, -5], [20, 0, 5], 'floor'),
    box([12, 0, -2], [16, 2, 2], 'metal'),
  ])));
  const at = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

  it('floor ahead is safe, the void edge is not (probes at 0.55 m and 1 m)', () => {
    expect(ledgeSafe(col, at(0, 5, 0), 1, 0)).toBe(true);
    expect(ledgeSafe(col, at(3 - LEDGE_PROBE_DIST + 0.05, 5, 0), 1, 0)).toBe(false);
    expect(ledgeSafe(col, at(3 - LEDGE_PROBE_NEAR + 0.05, 5, 0), 1, 0)).toBe(false);
    expect(ledgeSafe(col, at(2.6, 5, 0), -1, 0)).toBe(true); // facing inward
    expect(ledgeSafe(col, at(0, 5, 2.6), 0, 1)).toBe(false);
    expect(ledgeSafe(col, at(2.5, 5, -2.5), Math.SQRT1_2, -Math.SQRT1_2)).toBe(false); // corner
  });

  it('a wall ahead counts as safe (it stops the walk before the edge)', () => {
    expect(ledgeSafe(col, at(2.6, 5, 2.5), 1, 0)).toBe(true);
    expect(ledgeSafe(col, at(2.6, 5, -2.5), 1, 0)).toBe(false);
  });

  it('a 2 m drop is safe for the void probe but an edge for walking', () => {
    const top = at(15.6, 2, 0);
    expect(ledgeSafe(col, top, 1, 0)).toBe(true); // floor 2 m below, within LEDGE_PROBE_DEPTH
    expect(ledgeSafe(col, top, 1, 0, LEDGE_PROBE_DIST, LEDGE_WALK_DEPTH, LEDGE_PROBE_NEAR)).toBe(false);
    expect(LEDGE_WALK_DEPTH).toBeLessThan(2);
    expect(LEDGE_PROBE_DEPTH).toBeGreaterThan(2);
  });

  it('floorBelow', () => {
    expect(floorBelow(col, 0, 6, 0, 0)).toBe(true);
    expect(floorBelow(col, 4, 6, 0, -20)).toBe(false);
    expect(floorBelow(col, 14, 1, 0, -1)).toBe(true); // starts inside the block
  });
});

describe('PathFollower (real movement)', () => {
  const FLOOR = box([-15, -1, -6], [15, 0, 6], 'floor');
  // Ramp rising toward +x from the floor onto a 2 m block; the block's +x side is a plain 2 m ledge.
  const STEP_UP: Prim[] = [FLOOR, ramp([1, 0, -1.5], [5, 2, 1.5], '+x', 'metal'), box([5, 0, -3], [11, 2, 3], 'metal')];

  it('walks up a ramp onto a platform', () => {
    const r = rig(STEP_UP, -10, 0, 0);
    const goal = r.nav.nodes[r.nav.nearest(new Vector3(9, 2, 0))]!.pos;
    expect(goal.y).toBeCloseTo(2, 1);
    const w = walkTo(r, goal, 12);
    expect(w.done).toBe(true);
    expect(r.bot.pos.y).toBeCloseTo(2, 1);
    expect(Math.hypot(r.bot.pos.x - goal.x, r.bot.pos.z - goal.z)).toBeLessThan(0.8);
  });

  it('drops off the platform edge along a drop link', () => {
    const r = rig(STEP_UP, 9, 2, 0);
    const w = walkTo(r, new Vector3(13.5, 0, 0), 8);
    expect(w.done).toBe(true);
    expect(w.kinds.has('drop')).toBe(true);
    expect(r.bot.pos.y).toBeCloseTo(0, 1);
  });

  it('never cuts an L-shaped walkway over the void (skip-ahead probes the floor densely)', () => {
    // 2.4 m wide walkways: west arm along x, then the north arm along z; the inside corner is open void.
    const L: Prim[] = [box([-12, -1, -1.2], [1.2, 0, 1.2], 'grate'), box([-1.2, -1, -1.2], [1.2, 0, 12], 'grate')];
    const r = rig(L, -10, 0, 0);
    const w = walkTo(r, new Vector3(0, 0, 10), 15);
    expect(w.minY).toBeGreaterThan(-0.3);
    expect(w.done).toBe(true);
    expect(Math.hypot(r.bot.pos.x, r.bot.pos.z - 10)).toBeLessThan(1.5);
  });

  it('walks on to an off-node final point (pickups next to their node)', () => {
    const r = rig([FLOOR], -8, 0, 0);
    const target = new Vector3(4.3, 0, 1.1);
    const w = walkTo(r, target, 10, true, target);
    expect(w.done).toBe(true);
    expect(Math.hypot(r.bot.pos.x - target.x, r.bot.pos.z - target.z)).toBeLessThan(0.5);
  });

  it('a single-node path still reaches its final point', () => {
    const r = rig([FLOOR], 0, 0, 0);
    const n = r.nav.nearest(r.bot.pos);
    const f = new PathFollower();
    f.set([n], [], r.world.time, 0.35);
    const p = r.nav.nodes[n]!.pos;
    f.setFinalPoint(p.x + 1.5, p.y, p.z);
    const out = createSteerOut();
    f.steer(r.bot, r.world, r.nav, out);
    expect(out.done).toBe(false);
    expect(out.speed).toBeGreaterThan(0.3);
  });
});

describe('StuckDetector', () => {
  it('escalates: jump after 1 s, repath after 2 s, new goal after 4 s, then again', () => {
    const s = new StuckDetector();
    const pos = new Vector3(1, 0, 1);
    s.reset(pos, 0);
    const actions: [number, StuckAction][] = [];
    for (let i = 1; i <= 8 * 60; i++) {
      const t = i / 60;
      const a = s.update(pos, t, true);
      if (a !== STUCK_NONE) actions.push([Math.round(t * 100) / 100, a]);
    }
    const first = (k: StuckAction): number => actions.find(([, a]) => a === k)?.[0] ?? -1;
    expect(first(STUCK_JUMP)).toBeCloseTo(1, 1);
    expect(first(STUCK_REPATH)).toBeCloseTo(2, 1);
    expect(first(STUCK_NEW_GOAL)).toBeCloseTo(4, 1);
    const goals = actions.filter(([, a]) => a === STUCK_NEW_GOAL).map(([t]) => t);
    expect(goals.length).toBe(2);
    expect(goals[1]! - goals[0]!).toBeCloseTo(3, 1);
    // Jumps keep coming once a second while stuck.
    const jumps = actions.filter(([, a]) => a === STUCK_JUMP).length;
    expect(jumps).toBeGreaterThanOrEqual(5);
    expect(s.worst).toBeCloseTo(8, 1);
    expect(s.events).toBe(2);
  });

  it('progress or not wanting to move resets it', () => {
    const s = new StuckDetector();
    const pos = new Vector3();
    s.reset(pos, 0);
    for (let i = 1; i <= 90; i++) {
      pos.x += 0.02; // 1.2 m/s: 0.5 m every ~0.4 s
      expect(s.update(pos, i / 60, true)).toBe(STUCK_NONE);
    }
    for (let i = 91; i <= 400; i++) expect(s.update(pos, i / 60, false)).toBe(STUCK_NONE);
    expect(s.stuckFor(400 / 60)).toBe(0);
  });
});
