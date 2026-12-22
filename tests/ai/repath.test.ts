// A bot must notice that its path no longer leads anywhere: it ended without the item, carried past it in the air
// (ARCHITECTURE §8.5).
import { describe, expect, it } from 'vitest';
import type { BotBrain } from '../../src/ai/BotBrain';
import { BotManager } from '../../src/ai/BotManager';
import { generateNavGraph } from '../../src/ai/navgraph/generate';
import type { NavGraph } from '../../src/ai/navgraph/NavGraph';
import { SIM_DT } from '../../src/config/constants';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { buildColliders } from '../../src/maps/builders/colliders';
import { box } from '../../src/maps/helpers';
import type { MapDef, Prim } from '../../src/maps/MapDef';
import type { Actor } from '../../src/sim/Actor';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import type { GameEvent } from '../../src/sim/events';
import { World } from '../../src/sim/World';

type V3 = [number, number, number];
interface Scene { world: World; nav: NavGraph; bot: Actor; brain: BotBrain; tick: () => void }

/** One nightmare bot, one light armour, no enemy. */
function scene(prims: Prim[], spawn: V3, armor: V3): Scene {
  const map: MapDef = {
    id: 'proto', name: 'TEST', description: 'repath test', theme: 'grey',
    bounds: { min: [-30, -10, -30], max: [30, 20, 30] }, killY: -20,
    prims, spawns: [{ pos: spawn, yawDeg: 0 }], pickups: [{ kind: 'armorLight', pos: armor }],
    jumpPads: [], lights: [], recommendedBots: [1, 3],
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
