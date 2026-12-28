// nav.holdFlight: a bot thrown by a jump pad neither dodges nor turns back before it lands. Without it the rescue from
// falls steered bots back to the pad half way across the lava.
import { expect, it } from 'vitest';
import { SIM_DT } from '../../src/config/constants';
import { validateMatchConfig } from '../../src/config/match';
import { BotManager } from '../../src/ai/BotManager';
import { generateNavGraph } from '../../src/ai/navgraph/generate';
import { buildColliders } from '../../src/maps/builders/colliders';
import type { MapDef } from '../../src/maps/MapDef';
import { MAPS } from '../../src/maps/registry';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import type { GameEvent } from '../../src/sim/events';
import { World } from '../../src/sim/World';

const SEEDS = [3, 4, 5];

/**
 * Flights without a hit in 90 s of seven bots, and how many of them the bot steered off the line of the pad. Grazing a
 * wall without any input also changes the velocity (pads 18 and 19, about one flight in 200) and counts as neither.
 */
function flights(map: MapDef, seed: number): { clean: number; bent: number } {
  const col = new CollisionWorld(buildColliders(map)), world = new World(map, col, validateMatchConfig({ mapId: map.id, botCount: 7, difficulty: 'medium', spectate: true, seed, fragLimit: 0, dummies: 0 }));
  const bots = new BotManager(world, generateNavGraph(map, col), 'medium', seed), events: GameEvent[] = [];
  bots.addBots(7);
  world.start();
  world.match.phase = 'playing';
  const flight = world.actors.map(() => ({ x: 0, z: 0, on: false, bent: false, grazed: false }));
  const out = { clean: 0, bent: 0 };
  for (let i = 0; i < 90 / SIM_DT; i++) {
    bots.update();
    world.step();
    events.length = 0;
    world.drainEvents(events);
    bots.onEvents(events);
    for (const e of events) {
      if (e.type === 'damage') flight[e.victim]!.on = false; // knocked off its line
      if (e.type === 'jumpPad') Object.assign(flight[e.actor]!, { x: world.pads[e.index]!.launch.x, z: world.pads[e.index]!.launch.z, on: true, bent: false, grazed: false });
    }
    world.actors.forEach((a, n) => {
      const f = flight[n]!;
      if (!f.on) return;
      if (!a.alive) f.on = false;
      else if (a.grounded) { f.on = false; if (f.bent) out.bent++; else if (!f.grazed) out.clean++; }
      else if (world.time > a.lastGroundedTime + 0.05 && Math.hypot(a.vel.x - f.x, a.vel.z - f.z) > 0.2) { if (a.cmd.moveForward > 0) f.bent = true; else f.grazed = true; }
    });
  }
  return out;
}

const sum = (map: MapDef): { clean: number; bent: number } =>
  SEEDS.map((s) => flights(map, s)).reduce((a, b) => ({ clean: a.clean + b.clean, bent: a.bent + b.bent }));

it('bots keep the line of a pad until they land where the map asks for it', () => {
  const held = sum(MAPS.caldera);
  expect(MAPS.caldera.nav?.holdFlight).toBe(true);
  expect(held.clean).toBeGreaterThanOrEqual(16 * SEEDS.length);
  expect(held.bent).toBe(0);
});

it('without it they steer off the line', () => {
  const map = MAPS.caldera, free = sum({ ...map, nav: { ...map.nav, holdFlight: false } });
  expect(free.bent).toBeGreaterThanOrEqual(4 * SEEDS.length);
});

it('only DEEP CALDERA and CONDOR CANYON, whose pads throw over a deadly gap, ask for it: elsewhere bots move as before', () => {
  for (const map of Object.values(MAPS)) expect(map.nav?.holdFlight === true, map.id).toBe(map.id === 'caldera' || map.id === 'canyon');
});
