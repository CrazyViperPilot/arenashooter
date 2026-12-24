// A fighting bot must keep moving. Spots taken from matches on Easy where one stood still for 5 to 11 s: at the edge of a
// ledge, where both strafe directions and the way to the nearest nav node lead over the edge, and in a nook behind a crate,
// where the relocation of the stuck detector ended with the next think.
import { expect, it } from 'vitest';
import { BotManager, PathQueue } from '../../src/ai/BotManager';
import { SIM_DT } from '../../src/config/constants';
import { validateMatchConfig } from '../../src/config/match';
import type { MapId, WeaponId } from '../../src/core/types';
import { MAPS } from '../../src/maps/registry';
import type { Actor } from '../../src/sim/Actor';
import type { GameEvent } from '../../src/sim/events';
import { giveWeapon } from '../../src/sim/weapons';
import { World } from '../../src/sim/World';
import { navFor } from '../balance/harness';

type V3 = readonly [number, number, number];

/** Longest time (s) within 0.5 m during 10 s of fighting an enemy that stands still. */
function longestStand(map: MapId, at: V3, enemyAt: V3, weapon: WeaponId, seed: number): number {
  const { col, nav } = navFor(map);
  const world = new World(MAPS[map], col, validateMatchConfig({ mapId: map, botCount: 1, spectate: true, difficulty: 'easy', seed, powerups: false }));
  const bots = new BotManager(world, nav, 'easy', seed);
  const bot = bots.addBots(1)[0]!, enemy = world.addActor('bot', 'E', 0);
  world.start();
  world.match.phase = 'playing';
  const put = (a: Actor, p: V3): void => {
    a.pos.set(...p);
    a.prevPos.copy(a.pos);
    a.lastFreePos.copy(a.pos);
    a.vel.set(0, 0, 0);
  };
  put(bot, at);
  if (weapon !== 'pulse') giveWeapon(bot, weapon, 20);
  bot.weapon = weapon;
  for (const p of world.pickups) { p.available = false; p.respawnAt = Infinity; } // nothing to fetch, only the fight
  const events: GameEvent[] = [], anchor = bot.pos.clone();
  let since = 0, stand = 0;
  for (let t = 0; t < 10; t += SIM_DT) {
    enemy.health = 200;
    put(enemy, enemyAt);
    bots.update();
    world.step();
    events.length = 0;
    world.drainEvents(events);
    bots.onEvents(events);
    if (!bot.alive || bot.pos.distanceTo(anchor) >= 0.5) { anchor.copy(bot.pos); since = t; }
    stand = Math.max(stand, t - since);
  }
  return stand;
}

it.each<[string, MapId, V3, V3, WeaponId]>([
  ['shelf top', 'archive', [-13.56, 3, 5.7], [7.4, 0, 4], 'rail'],
  ['corner of a shelf', 'archive', [-10.92, 3, 4.6], [-3.5, -2, 0.6], 'pulse'],
  ['stairs to the gallery', 'archive', [5.73, 4.37, -16.48], [6.3, -2, -2], 'rail'],
  ['wreck', 'caravan', [10.87, 6.16, -7.91], [10.9, 8, 2.3], 'rocket'],
  ['ring', 'caldera', [16.5, 14.4, 14.03], [2.3, 18, -0.6], 'pulse'],
  ['platform', 'spire', [-4.32, 6, -4.32], [-12.6, 1.5, -13.2], 'pulse'],
  ['bookcase below the gallery', 'archive', [5.98, 3.6, 16.62], [-6, 0, 2], 'pulse'],
  ['crate', 'foundry', [-9.7, 0, 8.01], [-15, 0, 15.9], 'shotgun'],
])('an easy bot in a fight does not freeze: %s', (_name, map, at, enemyAt, weapon) => {
  for (const seed of [1, 2, 3, 4]) expect(longestStand(map, at, enemyAt, weapon, seed), 'seed ' + seed).toBeLessThan(3);
});

it('a bot wedged in the air backs out of the gap', () => {
  // Between two parts of a wreck, from a rocket match: neither falling nor grounded, every way it wanted led further in.
  for (const enemyAt of [[12, 0, -18], [18, 0, -4], [2, 0, -22]] as const) {
    expect(longestStand('caravan', [2.1512662555, 0.9808974463, -4.5148525215], enemyAt, 'rocket', 1), enemyAt.join()).toBeLessThan(2.5);
  }
});

it('a path request waits for a landing, but not for an actor wedged in a gap', () => {
  const { col, nav } = navFor('foundry');
  const world = new World(MAPS.foundry, col, validateMatchConfig({ mapId: 'foundry', botCount: 1, spectate: true }));
  const a = world.addActor('bot', 'A', 0), paths = new PathQueue(world, nav);
  world.start();
  a.grounded = false;
  a.prevPos.copy(a.pos);
  a.pos.y -= 0.1; // falling
  paths.request(a.id, nav.mainNodes[0]!);
  paths.process(1);
  expect(paths.pending(a.id)).toBe(true);
  a.prevPos.copy(a.pos); // hanging still
  paths.process(1);
  expect(paths.pending(a.id)).toBe(false);
  expect(paths.result(a.id)).not.toBeNull();
});

it('a path starts at a node the bot can reach, not on the ledge above it', () => {
  const { col, nav } = navFor('archive');
  const world = new World(MAPS.archive, col, validateMatchConfig({ mapId: 'archive', botCount: 1, spectate: true }));
  const a = world.addActor('bot', 'A', 0), paths = new PathQueue(world, nav);
  world.start();
  a.grounded = true;
  a.pos.set(5.98, 3.6, 16.62); // on a bookcase, the gallery (4.5) begins right beside it
  const near = nav.nodes[nav.nearest(a.pos, 6, true)]!;
  expect(near.pos.y - a.pos.y).toBeGreaterThan(0.81);
  paths.request(a.id, near.id);
  paths.process(1);
  const path = paths.result(a.id)!;
  expect(nav.nodes[path[0]!]!.pos.y).toBeLessThan(a.pos.y + 0.81);
  expect(path[path.length - 1]).toBe(near.id);
});
