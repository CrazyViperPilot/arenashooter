// Retreat commitment: a wounded bot whose way to a nearby weapon leads into an enemy's view and whose way to armour
// leads out of it must not turn round each time the view opens or closes (ARCHITECTURE §8.4 `retreat`).
import { describe, expect, it } from 'vitest';
import { BotManager } from '../../src/ai/BotManager';
import type { BotBrain } from '../../src/ai/BotBrain';
import { generateNavGraph } from '../../src/ai/navgraph/generate';
import { SIM_DT } from '../../src/config/constants';
import { DIFFICULTY } from '../../src/config/difficulty';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { buildColliders } from '../../src/maps/builders/colliders';
import { box } from '../../src/maps/helpers';
import type { MapDef } from '../../src/maps/MapDef';
import type { Actor } from '../../src/sim/Actor';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { applyDamage, createDamageInfo } from '../../src/sim/damage';
import type { GameEvent } from '../../src/sim/events';
import { World } from '../../src/sim/World';

const ARMOR = 0;
const RAIL = 1;
/** The bot's lane is z = -4. A wall hides the enemy at (9, 4) while the bot is west of x ≈ 0.3. */
const MAP: MapDef = {
  id: 'proto', name: 'TEST', description: 'retreat test', theme: 'grey',
  bounds: { min: [-30, -10, -30], max: [30, 20, 30] }, killY: -20,
  prims: [box([-16, -1, -6], [12, 0, 6], 'floor'), box([-16, 0, 0], [4.9, 4, 0.5], 'wall')],
  spawns: [{ pos: [-1, 0, -4], yawDeg: 0 }, { pos: [9, 0, 4], yawDeg: 0 }],
  pickups: [{ kind: 'armorHeavy', pos: [-12, 0, -4] }, { kind: 'weaponRail', pos: [5, 0, -4] }],
  jumpPads: [], lights: [], recommendedBots: [1, 3],
};

interface Scene { world: World; bot: Actor; enemy: Actor; brain: BotBrain; tick: () => void }

/** A nightmare bot with 13 health at x = -1 and an enemy without AI (it stands still and never shoots). */
function scene(): Scene {
  const col = new CollisionWorld(buildColliders(MAP));
  const world = new World(MAP, col, validateMatchConfig({ ...DEFAULT_MATCH, botCount: 1, spectate: true, difficulty: 'nightmare' }));
  const bots = new BotManager(world, generateNavGraph(MAP, col), 'nightmare', 1);
  const bot = bots.addBots(1)[0]!;
  const enemy = world.addActor('bot', 'E', 0);
  world.start();
  world.match.phase = 'playing';
  const put = (a: Actor, x: number, z: number): void => {
    a.pos.set(x, 0, z);
    a.prevPos.copy(a.pos);
    a.lastFreePos.copy(a.pos);
    a.vel.set(0, 0, 0);
  };
  put(bot, -1, -4);
  put(enemy, 9, 4);
  bot.health = 13;
  world.pickups[ARMOR]!.available = true; // power items appear later in a match
  const events: GameEvent[] = [];
  const tick = (): void => {
    enemy.health = 200;
    bots.update();
    world.step();
    events.length = 0;
    world.drainEvents(events);
    bots.onEvents(events);
  };
  return { world, bot, enemy, brain: bots.brainOf(bot.id)!, tick };
}

function until(s: Scene, seconds: number, ok: () => boolean): number {
  for (let i = 0; i < seconds / SIM_DT; i++) {
    if (ok()) return i * SIM_DT;
    s.tick();
  }
  return ok() ? seconds : Infinity;
}

describe('retreat', () => {
  it('runs on to its armour when the enemy drops out of sight instead of shuttling between two items', () => {
    const s = scene();
    expect(until(s, 1, () => s.brain.state === 'seekItem' && s.brain.goalPickup === RAIL)).toBeLessThan(1);
    // On the way to the rail gun the enemy comes into view: a new threat still turns the bot round at once ...
    expect(until(s, 3, () => s.brain.target === s.enemy.id)).toBeLessThan(3);
    expect(until(s, 0.3, () => s.brain.state === 'retreat')).toBeLessThan(0.3);
    expect(s.brain.goalPickup).toBe(ARMOR);
    // ... and the retreat outlives the lost view: 12 m to the armour without turning back.
    expect(until(s, 5, () => s.bot.armor > 0)).toBeLessThan(5);
    expect(s.bot.pos.x).toBeLessThan(-10);
  });

  it('ends when the bot has recovered, when the enemy is dead or forgotten and when the way is over without the item', () => {
    const hidden = (): Scene => {
      const s = scene();
      expect(until(s, 5, () => s.brain.state === 'retreat')).toBeLessThan(5);
      // Around the corner; the armour stays out of reach so that only the tested condition can end the retreat.
      s.world.pickups[ARMOR]!.pos.x = -1000;
      expect(until(s, 2, () => s.brain.target < 0)).toBeLessThan(2);
      return s;
    };
    const recovered = hidden();
    expect(recovered.brain.state).toBe('retreat');
    recovered.bot.health = 100;
    expect(until(recovered, 0.3, () => recovered.brain.state !== 'retreat')).toBeLessThan(0.3);

    const dead = hidden();
    applyDamage(dead.world, dead.enemy, { ...createDamageInfo(), amount: 1000 });
    expect(until(dead, 0.3, () => dead.brain.state !== 'retreat')).toBeLessThan(0.3);

    const forgotten = hidden();
    forgotten.bot.moveSpeedScale = 0.2; // still on its way when the memory fades
    const t = until(forgotten, 8, () => forgotten.brain.state !== 'retreat');
    expect(t).toBeGreaterThan(DIFFICULTY.nightmare.memoryTime - 1);
    expect(t).toBeLessThan(DIFFICULTY.nightmare.memoryTime + 0.5);

    // Holding on to a finished path would leave the bot standing next to an item it was knocked away from.
    const arrived = hidden();
    expect(until(arrived, 5, () => arrived.brain.follower.remaining === 0)).toBeLessThan(5);
    expect(arrived.brain.state).toBe('retreat');
    expect(until(arrived, 0.5, () => arrived.brain.state !== 'retreat')).toBeLessThan(0.5);
    expect(arrived.bot.armor).toBe(0);
  });
});
