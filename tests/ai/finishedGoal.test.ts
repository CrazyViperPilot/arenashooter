// An item goal ends when the bot has the item. It used to keep the score from the time the weapon was still missing: the
// bot waited beside the empty spot, took the same weapon every 5 s and finally stood on it with full ammo.
import { describe, expect, it } from 'vitest';
import { BotManager } from '../../src/ai/BotManager';
import { generateNavGraph } from '../../src/ai/navgraph/generate';
import { SIM_DT } from '../../src/config/constants';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { buildColliders } from '../../src/maps/builders/colliders';
import { box } from '../../src/maps/helpers';
import type { MapDef } from '../../src/maps/MapDef';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import type { GameEvent } from '../../src/sim/events';
import { World } from '../../src/sim/World';

const MAP: MapDef = {
  id: 'proto', name: 'TEST', description: 'finished goal test', theme: 'grey',
  bounds: { min: [-30, -10, -30], max: [30, 20, 30] }, killY: -20,
  prims: [box([-14, -1, -6], [14, 0, 6], 'floor')],
  spawns: [{ pos: [-11, 0, 0], yawDeg: 0 }],
  pickups: [{ kind: 'weaponPlasma', pos: [-6, 0, 0] }, { kind: 'health', pos: [12, 0, 0] }],
  jumpPads: [], lights: [], recommendedBots: [1, 3],
};

describe('an item goal', () => {
  it('is over once the bot has the item: it goes on to a lesser item instead of camping at the weapon', () => {
    const col = new CollisionWorld(buildColliders(MAP));
    const world = new World(MAP, col, validateMatchConfig({ ...DEFAULT_MATCH, botCount: 1, spectate: true, difficulty: 'nightmare', powerups: false }));
    const bots = new BotManager(world, generateNavGraph(MAP, col), 'nightmare', 1);
    const bot = bots.addBots(1)[0]!;
    world.start();
    world.match.phase = 'playing';
    bot.health = 60; // the health at the far end is worth much less than a missing weapon
    const events: GameEvent[] = [], taken: string[] = [];
    for (let t = 0; t < 12; t += SIM_DT) {
      bots.update();
      world.step();
      events.length = 0;
      world.drainEvents(events);
      bots.onEvents(events);
      for (const e of events) if (e.type === 'pickup') taken.push(e.kind);
    }
    expect(taken.slice(0, 2)).toEqual(['weaponPlasma', 'health']);
  });
});
