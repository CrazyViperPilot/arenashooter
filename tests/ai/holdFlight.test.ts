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

/** Flights without a hit in 90 s of seven bots, and how many of them left the line of the pad. */
function flights(map: MapDef): { clean: number; bent: number } {
  const col = new CollisionWorld(buildColliders(map)), world = new World(map, col, validateMatchConfig({ mapId: map.id, botCount: 7, difficulty: 'medium', spectate: true, seed: 3, fragLimit: 0, dummies: 0 }));
  const bots = new BotManager(world, generateNavGraph(map, col), 'medium', 3), events: GameEvent[] = [];
  bots.addBots(7);
  world.start();
  world.match.phase = 'playing';
  const flight = world.actors.map(() => ({ x: 0, z: 0, on: false, bent: false }));
  const out = { clean: 0, bent: 0 };
  for (let i = 0; i < 90 / SIM_DT; i++) {
    bots.update();
    world.step();
    events.length = 0;
    world.drainEvents(events);
    bots.onEvents(events);
    for (const e of events) {
      if (e.type === 'damage') flight[e.victim]!.on = false; // knocked off its line
      if (e.type === 'jumpPad') Object.assign(flight[e.actor]!, { x: world.pads[e.index]!.launch.x, z: world.pads[e.index]!.launch.z, on: true, bent: false });
    }
    world.actors.forEach((a, n) => {
      const f = flight[n]!;
      if (!f.on) return;
      if (!a.alive) f.on = false;
      else if (a.grounded) { f.on = false; if (f.bent) out.bent++; else out.clean++; }
      else if (world.time > a.lastGroundedTime + 0.05 && Math.hypot(a.vel.x - f.x, a.vel.z - f.z) > 0.2) f.bent = true;
    });
  }
  return out;
}

it('bots keep the line of a pad until they land where the map asks for it', () => {
  const map = MAPS.caldera, held = flights(map), free = flights({ ...map, nav: { ...map.nav, holdFlight: false } });
  expect(map.nav?.holdFlight).toBe(true);
  expect(held.clean).toBeGreaterThan(15);
  expect(held.bent).toBe(0);
  expect(free.bent).toBeGreaterThan(3);
});

it('no older arena asks for it: their bots move as before', () => {
  for (const map of Object.values(MAPS)) expect(map.nav?.holdFlight === true, map.id).toBe(map.id === 'caldera');
});
