// T3.9 steering: the ledge probe, path following through the real movement code (ramp up, drop down, an L-shaped
// walkway over the void that must not be cut), the final approach to an off-node point, and stuck escalation.
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { BotManager } from '../../src/ai/BotManager';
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
import type { GameEvent } from '../../src/sim/events';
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

  // Real movement: the bot runs into a wall and every STUCK_JUMP is a real 0.8 m jump on the spot.
  it('its own jumps on the spot are not progress: repath and new goal still follow', () => {
    const { world, bot } = rig([box([-5, -1, -5], [5, 0, 5], 'floor'), box([1, 0, -5], [2, 6, 5], 'wall')], 0.7, 0, 0);
    const s = new StuckDetector();
    s.reset(bot.pos, world.time);
    const t0 = world.time;
    const at: Partial<Record<StuckAction, number>> = {};
    let apex = 0;
    for (let i = 0; i < 5 / SIM_DT; i++) {
      const action = s.update(bot.pos, world.time, true, bot.grounded);
      if (action !== STUCK_NONE) at[action] ??= world.time - t0;
      bot.cmd.moveYaw = yawOf(1, 0);
      bot.cmd.moveForward = 1;
      bot.cmd.jumpPressed = action === STUCK_JUMP;
      world.step();
      apex = Math.max(apex, bot.pos.y);
    }
    expect(apex).toBeGreaterThan(0.7); // the jump rises past the 0.5 m progress radius
    expect(at[STUCK_JUMP]).toBeCloseTo(1, 1);
    expect(at[STUCK_REPATH]).toBeCloseTo(2, 1);
    expect(at[STUCK_NEW_GOAL]).toBeCloseTo(4, 1);
  });

  it('height counts once the bot stands on it (jumped onto a crate), horizontal travel also in the air', () => {
    const s = new StuckDetector();
    s.reset(new Vector3(), 0);
    s.update(new Vector3(0.1, 0.7, 0), 0.9, true, false);
    expect(s.stuckFor(0.9)).toBeCloseTo(0.9, 5);
    s.update(new Vector3(0.2, 0.6, 0), 0.95, true, true);
    expect(s.stuckFor(0.95)).toBe(0);
    s.update(new Vector3(0.8, 1.2, 0), 1.5, true, false);
    expect(s.stuckFor(1.5)).toBe(0);
  });
});

describe('knocked off an upper level', () => {
  // A deck 4 m above the floor (open underneath), reached only by the ramp on its +x end; the item lies at the far end.
  const DECK: Prim[] = [
    box([-15, -1, -8], [15, 0, 8], 'floor'),
    box([-14, 3.6, -2], [5, 4, 2], 'grate'),
    ramp([5, 0, -2], [13, 4, 2], '-x', 'metal'),
    box([5, 0, -2.4], [13, 6, -2], 'wall'), // cheeks: the ramp is entered at its foot only
    box([5, 0, 2], [13, 6, 2.4], 'wall'),
  ];

  it('a walk link is lost when the bot stands a level below it, not on the ramp or during a jump', () => {
    const r = rig(DECK, 4, 4, 0);
    const link = r.nav.links.find((l) => l.kind === 'walk' &&
      Math.abs(r.nav.nodes[l.from]!.pos.y - 4) < 0.1 && Math.abs(r.nav.nodes[l.to]!.pos.y - 4) < 0.1)!;
    const f = new PathFollower();
    f.set([link.from, link.to], [link.id], r.world.time);
    const out = createSteerOut();
    const from = r.nav.nodes[link.from]!.pos;
    const lostAt = (y: number, grounded: boolean): boolean => {
      r.bot.pos.set(from.x, y, from.z);
      r.bot.grounded = grounded;
      f.steer(r.bot, r.world, r.nav, out);
      return out.lost;
    };
    expect(lostAt(4, true)).toBe(false);
    expect(lostAt(4.8, false)).toBe(false); // jumping
    expect(lostAt(1, false)).toBe(false); // still falling: decided on landing
    expect(lostAt(0, true)).toBe(true);

    // Walking the whole ramp up and along the deck never loses the path.
    const climb = rig(DECK, 14, 0, 0);
    const g = new PathFollower();
    const nodes: number[] = [], links: number[] = [];
    expect(climb.nav.findPath(climb.nav.nearest(climb.bot.pos), climb.nav.nearest(new Vector3(-12, 4, 0)), nodes, links)).toBe(true);
    g.set(nodes, links, climb.world.time);
    for (let t = 0; t < 12 / SIM_DT; t++) {
      g.steer(climb.bot, climb.world, climb.nav, out);
      expect(out.lost).toBe(false);
      if (out.done) break;
      climb.bot.cmd.moveYaw = yawOf(out.dirX, out.dirZ);
      climb.bot.cmd.moveForward = out.speed;
      climb.world.step();
    }
    expect(out.done).toBe(true);
    expect(climb.bot.pos.y).toBeCloseTo(4, 1);
  });

  it('a bot that falls off the deck mid-route plans a new route and still fetches its item', () => {
    const map: MapDef = { ...arena(DECK), spawns: [{ pos: [3, 4, 0], yawDeg: 90 }], pickups: [{ kind: 'armorLight', pos: [-12, 4, 0] }] };
    const col = new CollisionWorld(buildColliders(map));
    const nav = generateNavGraph(map, col);
    const world = new World(map, col, validateMatchConfig({ ...DEFAULT_MATCH, botCount: 1, spectate: true, difficulty: 'nightmare' }));
    const bots = new BotManager(world, nav, 'nightmare', 1);
    const bot = bots.addBots(1)[0]!;
    const brain = bots.brainOf(bot.id)!;
    world.start();
    const events: GameEvent[] = [];
    const tick = (): void => {
      bots.update();
      world.step();
      events.length = 0;
      world.drainEvents(events);
      bots.onEvents(events);
    };
    const until = (seconds: number, ok: () => boolean): number => {
      for (let i = 0; i < seconds / SIM_DT; i++) {
        if (ok()) return i * SIM_DT;
        tick();
      }
      return ok() ? seconds : Infinity;
    };
    // Under way along the deck to the item, more than one link to go ...
    expect(until(90, () => brain.goalPickup === 0 && brain.follower.remaining >= 2 && bot.grounded && bot.pos.x < 1 && bot.pos.y > 3.9)).toBeLessThan(90);
    // ... then on the floor right below the node it was heading for (4 m up: arriving there is impossible).
    const next = nav.nodes[brain.follower.nextNode()]!.pos;
    expect(next.y).toBeCloseTo(4, 1);
    bot.pos.set(next.x, 0, next.z);
    bot.prevPos.copy(bot.pos);
    bot.lastFreePos.copy(bot.pos);
    bot.vel.set(0, 0, 0);
    const requests = brain.metrics.pathRequests;
    expect(until(1, () => brain.metrics.pathRequests > requests)).toBeLessThan(0.5);
    // The only way back is the ramp behind it: real progress on the new route, then the item.
    expect(until(5, () => bot.pos.x > 4)).toBeLessThan(5);
    expect(until(15, () => bot.armor > 0)).toBeLessThan(15);
    expect(bot.pos.y).toBeCloseTo(4, 1);
  });
});

describe('carried past the opening of a drop link', () => {
  // A deck 3.5 m above the floor. Its -x edge is closed by a chest-high parapet except for the opening at z < -1.3; a
  // drop link leads diagonally through the opening to a node on the floor in front of the parapet.
  const LEDGE: Prim[] = [
    box([-12, -1, -8], [14, 0, 8], 'floor'),
    box([0, 3.1, -8], [4, 3.5, 8], 'grate'),
    box([0, 3.5, -1.3], [0.2, 4.6, 8], 'metal'),
    ramp([4, 0, -8], [12, 3.5, -4], '-x', 'metal'), // the way up, at the back
  ];
  const put = (a: Actor, x: number, y: number, z: number): void => {
    a.pos.set(x, y, z);
    a.prevPos.copy(a.pos);
    a.lastFreePos.copy(a.pos);
    a.vel.set(0, 0, 0);
  };
  /** The drop link through the opening that ends farthest behind the parapet. */
  const dropLink = (nav: NavGraph): NavGraph['links'][number] => {
    const drops = nav.links.filter((l) => l.kind === 'drop' && nav.nodes[l.from]!.pos.x > 0 && nav.nodes[l.to]!.pos.x < 0);
    return drops.sort((a, b) => nav.nodes[b.to]!.pos.z - nav.nodes[a.to]!.pos.z || a.id - b.id)[0]!;
  };

  it('a drop link is lost beside the opening, not on its line, where the way is open or in the air', () => {
    const r = rig(LEDGE, 2, 3.5, -4);
    const link = dropLink(r.nav);
    const from = r.nav.nodes[link.from]!.pos;
    expect(r.nav.nodes[link.to]!.pos.z).toBeGreaterThan(-1.3); // alongside the parapet
    const f = new PathFollower();
    f.set([link.from, link.to], [link.id], r.world.time);
    const out = createSteerOut();
    const lostAt = (x: number, y: number, z: number, grounded = true): boolean => {
      put(r.bot, x, y, z);
      r.bot.grounded = grounded;
      f.steer(r.bot, r.world, r.nav, out);
      return out.lost;
    };
    expect(lostAt(from.x, from.y, from.z)).toBe(false);
    expect(lostAt((from.x + link.action.x) / 2, from.y, (from.z + link.action.z) / 2)).toBe(false);
    expect(lostAt(0.55, 3.5, from.z - 1.2)).toBe(false); // off the line, but nothing in the way
    expect(lostAt(0.55, 3.5, 1.5)).toBe(true); // against the parapet
    expect(lostAt(0.55, 4.0, 1.5, false)).toBe(false); // decided on landing
  });

  it('beside the opening the bot goes back to the near end of the link, not on against the parapet', () => {
    const r = rig(LEDGE, 2, 3.5, -4);
    const link = dropLink(r.nav), from = r.nav.nodes[link.from]!.pos, to = r.nav.nodes[link.to]!.pos;
    const f = new PathFollower(), out = createSteerOut();
    f.set([link.from, link.to], [link.id], r.world.time);
    const toward = (x: number, z: number): 'from' | 'to' | 'other' => {
      put(r.bot, x, 3.5, z);
      r.bot.grounded = true;
      f.steer(r.bot, r.world, r.nav, out);
      const is = (n: Vector3): boolean => { const l = Math.hypot(n.x - x, n.z - z); return Math.abs(out.dirX - (n.x - x) / l) + Math.abs(out.dirZ - (n.z - z) / l) < 1e-6; };
      return is(from) ? 'from' : is(to) ? 'to' : 'other';
    };
    expect(toward(0.55, 1.5)).toBe('from'); // the parapet bars the way
    expect(toward(from.x - 0.1, from.z)).toBe('to'); // on the line
    expect(toward(0.55, from.z - 1.2)).toBe('to'); // off the line, but nothing in the way
  });

  it('a bot shoved along the parapet goes back to the opening and still fetches its item', () => {
    const map: MapDef = { ...arena(LEDGE), spawns: [{ pos: [2, 3.5, -5], yawDeg: 90 }], pickups: [{ kind: 'armorLight', pos: [-1, 0, 2] }] };
    const col = new CollisionWorld(buildColliders(map));
    const nav = generateNavGraph(map, col);
    const world = new World(map, col, validateMatchConfig({ ...DEFAULT_MATCH, botCount: 1, spectate: true, difficulty: 'nightmare' }));
    const bots = new BotManager(world, nav, 'nightmare', 1);
    const bot = bots.addBots(1)[0]!;
    const brain = bots.brainOf(bot.id)!;
    world.start();
    const events: GameEvent[] = [];
    const tick = (): void => {
      bots.update();
      world.step();
      events.length = 0;
      world.drainEvents(events);
      bots.onEvents(events);
    };
    const onDrop = (): boolean => brain.goalPickup === 0 && brain.follower.currentLink(nav)?.kind === 'drop' && bot.grounded && bot.pos.y > 3.4;
    for (let i = 0; i < 20 / SIM_DT && !onDrop(); i++) tick();
    expect(onDrop()).toBe(true);
    // Carried past the opening; from now on hits push it to and fro along the parapet, so that the stuck clock (0.5 m of
    // progress) keeps restarting.
    put(bot, 0.55, 3.5, 0);
    let freed = Infinity, stuck = 0, shove = 1;
    const t0 = world.time;
    for (let i = 0; i < 12 / SIM_DT && bot.armor === 0; i++) {
      if (i % 75 === 45 && bot.pos.y > 3.4 && bot.pos.x < 0.7 && bot.pos.z > -1.3) {
        bot.vel.z = 12 * shove;
        shove = -shove;
      }
      tick();
      stuck = Math.max(stuck, brain.stuck.stuckFor(world.time));
      if (freed === Infinity && bot.pos.y < 1) freed = world.time - t0;
    }
    expect(stuck).toBeLessThan(2); // the stuck escalation had no part in it
    expect(freed).toBeLessThan(4);
    expect(bot.armor).toBeGreaterThan(0);
  });
});
