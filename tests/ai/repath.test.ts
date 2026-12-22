// A bot must notice that its path no longer leads anywhere: it ended without the item (carried past it in the air), or
// the way along a walk link is barred (knocked off the side of a ramp, a skip-ahead across a ledge), or a jump pad threw
// it off a drop link (ARCHITECTURE §8.5).
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { BotBrain } from '../../src/ai/BotBrain';
import { BotManager } from '../../src/ai/BotManager';
import { generateNavGraph } from '../../src/ai/navgraph/generate';
import type { NavGraph } from '../../src/ai/navgraph/NavGraph';
import { PathFollower, createSteerOut } from '../../src/ai/steering';
import { SIM_DT } from '../../src/config/constants';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { buildColliders } from '../../src/maps/builders/colliders';
import { box, ramp } from '../../src/maps/helpers';
import type { MapDef, Prim } from '../../src/maps/MapDef';
import type { Actor } from '../../src/sim/Actor';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import type { GameEvent } from '../../src/sim/events';
import { World } from '../../src/sim/World';

type V3 = [number, number, number];
interface Scene { world: World; nav: NavGraph; bot: Actor; brain: BotBrain; tick: () => void }

/** One nightmare bot, one light armour, no enemy. */
function scene(prims: Prim[], spawn: V3, armor: V3, jumpPads: MapDef['jumpPads'] = []): Scene {
  const map: MapDef = {
    id: 'proto', name: 'TEST', description: 'repath test', theme: 'grey',
    bounds: { min: [-30, -10, -30], max: [30, 20, 30] }, killY: -20,
    prims, spawns: [{ pos: spawn, yawDeg: 0 }], pickups: [{ kind: 'armorLight', pos: armor }],
    jumpPads, lights: [], recommendedBots: [1, 3],
  };
  const col = new CollisionWorld(buildColliders(map));
  const nav = generateNavGraph(map, col);
  const world = new World(map, col, validateMatchConfig({ ...DEFAULT_MATCH, botCount: 1, spectate: true, difficulty: 'nightmare' }));
  const bots = new BotManager(world, nav, 'nightmare', 1);
  const bot = bots.addBots(1)[0]!;
  world.start();
  world.match.phase = 'playing';
  const events: GameEvent[] = [];
  const tick = (): void => {
    bots.update();
    world.step();
    events.length = 0;
    world.drainEvents(events);
    bots.onEvents(events);
  };
  return { world, nav, bot, brain: bots.brainOf(bot.id)!, tick };
}

function put(a: Actor, x: number, y: number, z: number): void {
  a.pos.set(x, y, z);
  a.prevPos.copy(a.pos);
  a.lastFreePos.copy(a.pos);
  a.vel.set(0, 0, 0);
}

function until(s: Scene, seconds: number, ok: () => boolean): number {
  for (let i = 0; i < seconds / SIM_DT; i++) {
    if (ok()) return i * SIM_DT;
    s.tick();
  }
  return ok() ? seconds : Infinity;
}

describe('a path that ended without the item', () => {
  it('is renewed: a bot that flew over its item and landed beside it turns back and takes it', () => {
    const s = scene([box([-12, -1, -6], [12, 0, 6], 'floor')], [-8, 0, 0], [4, 0, 0]);
    expect(until(s, 5, () => s.brain.goalPickup === 0 && s.brain.follower.active && s.bot.pos.x > 0)).toBeLessThan(5);
    // A dodge jump carries the bot over the item at a height where it cannot take it: the path counts as walked.
    put(s.bot, 3.8, 1.15, 0);
    s.bot.vel.set(9, 1.5, 0);
    s.bot.grounded = false;
    expect(until(s, 1, () => s.brain.follower.remaining === 0)).toBeLessThan(1);
    expect(until(s, 2, () => s.bot.grounded)).toBeLessThan(2);
    expect(s.bot.armor).toBe(0);
    expect(s.bot.pos.x).toBeGreaterThan(5);
    expect(s.brain.goalPickup).toBe(0);
    expect(until(s, 2, () => s.bot.armor > 0)).toBeLessThan(2);
  });

  it('a bot thrown onto a crate next to its item comes down and takes it', () => {
    // The node nearest to the bot is the item's own: the new path has no links, only the final approach from above.
    const s = scene([box([-12, -1, -6], [12, 0, 6], 'floor'), box([4.8, 0, -1], [6.8, 1.4, 1], 'metal')], [-8, 0, 0], [4, 0, 0]);
    expect(until(s, 5, () => s.brain.goalPickup === 0 && s.brain.follower.active && s.bot.pos.x > 0)).toBeLessThan(5);
    put(s.bot, 5.2, 1.4, 0);
    expect(s.nav.nearest(s.bot.pos)).toBe(s.nav.pickupNode[0]);
    expect(until(s, 2.5, () => s.bot.armor > 0)).toBeLessThan(2.5);
  });
});

describe('a walk link whose way is barred', () => {
  // A deck 3 m up behind a ramp with closed sides; free floor beside the ramp.
  const RAMP: Prim[] = [
    box([-12, -1, -8], [14, 0, 8], 'floor'),
    ramp([-4, 0, -1.5], [4, 3, 1.5], '+x', 'metal'),
    box([4, 0, -1.5], [10, 3, 1.5], 'metal'),
  ];

  it('is lost on the floor beside a ramp, not on the ramp, not where the way is open and not in the air', () => {
    const s = scene(RAMP, [-8, 0, 0], [8, 3, 0]);
    const link = s.nav.links.find((l) => {
      const f = s.nav.nodes[l.from]!.pos, t = s.nav.nodes[l.to]!.pos;
      return l.kind === 'walk' && f.x > -3.5 && f.y < 1.1 && t.x > f.x + 1 && t.y > f.y + 0.3 && Math.abs(f.z - t.z) < 0.6;
    })!;
    const from = s.nav.nodes[link.from]!.pos, to = s.nav.nodes[link.to]!.pos;
    const f = new PathFollower();
    f.set([link.from, link.to], [link.id], 0);
    const out = createSteerOut();
    const lostAt = (x: number, y: number, z: number, grounded = true): boolean => {
      put(s.bot, x, y, z);
      s.bot.grounded = grounded;
      f.steer(s.bot, s.world, s.nav, out);
      return out.lost;
    };
    const onRamp = (x: number): number => ((x + 4) * 3) / 8;
    expect(lostAt(from.x, from.y, from.z)).toBe(false);
    const side = from.z > 0 ? 1 : -1; // the ramp's side closer to the link's line
    expect(lostAt(from.x, onRamp(from.x), -1.1 * side)).toBe(false); // off the line, but still on the ramp
    expect(lostAt((from.x + to.x) / 2, 0, 2 * side)).toBe(true); // beside it, less than ARRIVE_DY below the link
    expect(lostAt((from.x + to.x) / 2, 0.4, 2 * side, false)).toBe(false); // decided on landing
  });

  it('behind a corner the bot goes back to the near end of the link, not on against the obstacle', () => {
    const s = scene([box([-10, -1, -10], [10, 0, 10], 'floor'), box([-1, 0, 0.6], [1, 3, 4], 'metal')], [6, 0, 6], [-8, 0, -8]);
    const link = s.nav.links.find((l) => {
      const f = s.nav.nodes[l.from]!.pos, t = s.nav.nodes[l.to]!.pos;
      return l.kind === 'walk' && f.x > 1.3 && f.x < 4 && t.x < f.x - 1.5 && Math.abs(f.z + 0.4) < 0.7 && Math.abs(t.z + 0.4) < 0.7;
    })!;
    const from = s.nav.nodes[link.from]!.pos, to = s.nav.nodes[link.to]!.pos;
    const f = new PathFollower();
    f.set([link.from, link.to], [link.id], 0);
    const out = createSteerOut();
    put(s.bot, 1.5, 0, Math.max(from.z, to.z) + 2.3); // less than OFF_PATH_DISTANCE off the line, the box between it and `to`
    expect(s.bot.pos.z).toBeGreaterThan(1);
    s.bot.grounded = true;
    f.steer(s.bot, s.world, s.nav, out);
    expect(out.lost).toBe(true);
    const l = Math.hypot(from.x - s.bot.pos.x, from.z - s.bot.pos.z);
    expect(out.dirX).toBeCloseTo((from.x - s.bot.pos.x) / l, 5);
    expect(out.dirZ).toBeCloseTo((from.z - s.bot.pos.z) / l, 5);
  });

  it('a bot knocked off the side of a ramp walks round to its foot and still takes its item', () => {
    const s = scene(RAMP, [-8, 0, 0], [8, 3, 0]);
    expect(until(s, 5, () => s.brain.goalPickup === 0 && s.bot.grounded && s.bot.pos.y > 0.6 && s.bot.pos.y < 0.9)).toBeLessThan(5);
    const link = s.brain.follower.currentLink(s.nav)!;
    put(s.bot, s.bot.pos.x + 0.6, 0, s.nav.nodes[link.to]!.pos.z > 0 ? 2 : -2); // off its line by less than OFF_PATH_DISTANCE
    // Hits push it to and fro along the ramp's side, so that the stuck clock (0.5 m of progress) keeps restarting.
    let hits = 0, next = s.world.time;
    const t = until(s, 5, () => {
      if (s.world.time >= next && s.bot.pos.y < 0.3 && s.bot.pos.x > -3.5) {
        s.bot.vel.x += hits++ % 2 === 0 ? 5 : -5;
        next = s.world.time + 0.6;
      }
      return s.bot.armor > 0;
    });
    expect(t).toBeLessThan(5);
  });

  it('skip-ahead does not cut across a ledge that is too high to step up, but still skips up a ramp', () => {
    // The terrace 0.9 m up is reached over a ramp at the side; the raised, slanted hull line clears its edge from afar.
    const s = scene([
      box([-10, -1, -8], [10, 0, 8], 'floor'),
      box([3, 0, -8], [10, 0.9, 8], 'metal'),
      ramp([0, 0, 5], [3, 0.9, 8], '+x', 'metal'),
    ], [-8, 0, -4], [6, 0.9, -4]);
    const pos = (i: number): Vector3 => s.nav.nodes[i]!.pos;
    const near = (x: number, y: number, z: number): number => s.nav.nearest(new Vector3(x, y, z));
    const nodes: number[] = [], links: number[] = [];
    const skipTo = (from: number, target: number): number => {
      expect(s.nav.findPath(from, target, nodes, links)).toBe(true);
      const f = new PathFollower();
      f.set(nodes, links, 0);
      put(s.bot, pos(from).x, pos(from).y, pos(from).z);
      s.bot.grounded = true;
      while (f.trySkipAhead(s.bot, s.world.col, s.nav));
      return f.nextNode();
    };
    const top = near(4.5, 0.9, -4);
    expect(pos(top).y).toBeCloseTo(0.9, 1);
    expect(pos(skipTo(near(-1, 0, -4), top)).y).toBeLessThan(0.9 - 0.45); // over the ramp, not up the edge
    expect(pos(skipTo(near(-3, 0, 6.5), near(4.5, 0.9, 6.5))).y).toBeCloseTo(0.9, 1);
  });
});

describe('a drop link that ends on a jump pad', () => {
  it('is given up when the pad throws the bot: it flies on, plans again and does not bounce on the pad', () => {
    // From the deck (y 3) the way down leads onto the pad, which throws straight up to the balcony beside it.
    const s = scene([
      box([-12, -1, -8], [12, 0, 8], 'floor'),
      box([-12, 2.5, -8], [-4, 3, 8], 'metal'),
      box([0, 5.5, -8], [12, 6, 8], 'metal'),
    ], [-8, 3, 0], [-10, 0, 0], [{ pos: [-2.5, 0, 0], target: [2, 6, 0], apex: 2, radius: 0.9 }]);
    const pad = s.nav.links.find((l) => l.kind === 'pad')!;
    const drop = s.nav.links.find((l) => l.kind === 'drop' && l.to === pad.from)!;
    const from = s.nav.nodes[drop.from]!.pos;
    const f = new PathFollower();
    f.set([drop.from, drop.to], [drop.id], s.world.time);
    const out = createSteerOut();
    put(s.bot, from.x, from.y, from.z);
    s.bot.grounded = true;
    f.steer(s.bot, s.world, s.nav, out);
    expect(out.hold || out.lost).toBe(false);
    // Thrown on contact, before the drop counts as landed.
    put(s.bot, -2.5, 0.3, 0);
    s.bot.grounded = false;
    s.bot.padLockUntil = s.world.time + 0.35;
    f.steer(s.bot, s.world, s.nav, out);
    expect(out.hold).toBe(true);
    expect(out.lost).toBe(false);
    s.bot.padLockUntil = s.world.time - 0.01;
    f.steer(s.bot, s.world, s.nav, out);
    expect(out.hold).toBe(true); // still in flight
    put(s.bot, 2, 6, 0);
    s.bot.grounded = true;
    f.steer(s.bot, s.world, s.nav, out);
    expect(out.lost).toBe(true);
  });
});
