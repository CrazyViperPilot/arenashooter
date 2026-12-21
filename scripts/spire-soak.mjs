// Run the same five minutes in two checkouts. Compare every bot position
// at every tick so identical kill totals cannot conceal a different route.
import { deepStrictEqual, strictEqual } from 'node:assert';
import { resolve } from 'node:path';
import { createServer } from 'vite';

if (!process.argv[2]) throw Error('Usage: node scripts/spire-soak.mjs <reference checkout>');

async function simulate(root) {
  const server = await createServer({
    root,
    configFile: false,
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  try {
    const { runSoak } = await server.ssrLoadModule('/tests/balance/soak.ts');
    const { SIM_HZ } = await server.ssrLoadModule('/src/config/constants.ts');
    const positions = new Float64Array(300 * SIM_HZ * 7 * 3);
    const falls = [];
    let cursor = 0;
    const r = runSoak({
      mapId: 'spire',
      seconds: 300,
      seed: 1,
      bots: 7,
      difficulty: 'nightmare',
      onTick(world) {
        for (const actor of world.actors) {
          if (actor.kind !== 'bot') continue;
          actor.pos.toArray(positions, cursor);
          cursor += 3;
          if (!actor.alive && actor.deathTime === world.time && actor.pos.y < world.map.killY) {
            falls.push([world.tick, actor.id, actor.suicides]);
          }
        }
      },
    });
    strictEqual(cursor, positions.length);
    deepStrictEqual([r.nan, r.stuck, r.inconsistencies, r.matches.flatMap((m) => m.problems)], [[], [], [], []]);
    const { ticks, kills, suicides, pickups, stuckPathMax, brainStuckMax, maxProjectiles, maxEvents } = r;
    const summary = {
      ticks,
      kills,
      suicides,
      pickups,
      stuckPathMax,
      brainStuckMax,
      maxProjectiles,
      maxEvents,
      falls: falls.length,
    };
    console.log(root, summary);
    return { positions, falls, summary };
  } finally {
    await server.close();
  }
}

const baseline = await simulate(resolve(process.argv[2]));
const current = await simulate(process.cwd());
deepStrictEqual(current.summary, baseline.summary);
deepStrictEqual(current.falls, baseline.falls);
const mismatch = current.positions.findIndex((v, i) => v !== baseline.positions[i]);
strictEqual(mismatch, -1, 'Position mismatch at tick ' + (1 + Math.floor(mismatch / 21)));
console.log('All positions and falls match the reference.');
