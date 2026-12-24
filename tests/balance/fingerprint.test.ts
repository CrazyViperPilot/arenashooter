// Fingerprint of the deathmatch: every actor's state and every event of long matches, folded into one number per match. Two
// checkouts with the same table play exactly the same deathmatch. Gated: `FINGERPRINT=1 npx vitest run
// tests/balance/fingerprint.test.ts --disableConsoleIntercept`, run it in both and compare the output.
import { describe, it } from 'vitest';
import { BotManager } from '../../src/ai/BotManager';
import { validateMatchConfig } from '../../src/config/match';
import { VARIANT_IDS, type VariantId } from '../../src/config/variants';
import type { DifficultyId, MapId } from '../../src/core/types';
import { MAPS } from '../../src/maps/registry';
import type { GameEvent } from '../../src/sim/events';
import { World } from '../../src/sim/World';
import { env } from './env';
import { ARENAS, DIFFICULTIES, navFor } from './harness';

const run = env.FINGERPRINT === '1' ? describe : describe.skip;
const SECONDS = Number(env.FINGERPRINT_SECONDS ?? 90);
const bits = new DataView(new ArrayBuffer(8));

function fold(h: number, v: number): number {
  bits.setFloat64(0, v);
  h = Math.imul(h ^ bits.getUint32(0), 0x01000193);
  return Math.imul(h ^ bits.getUint32(4), 0x01000193) >>> 0;
}

function match(mapId: MapId, difficulty: DifficultyId, variant: VariantId, seed: number, player: boolean): { hash: number; kills: number } {
  const { col, nav } = navFor(mapId, variant);
  const world = new World(MAPS[mapId], col, validateMatchConfig({ mapId, botCount: 7, difficulty, variant, seed, spectate: !player, fragLimit: 0, timeLimitMin: 20 }));
  if (player) world.addActor('player', 'YOU', 0xffffff);
  const bots = new BotManager(world, nav, difficulty, seed);
  bots.addBots(player ? 7 : 8);
  world.start();
  const events: GameEvent[] = [], me = world.player();
  let hash = 0x811c9dc5, kills = 0;
  for (let t = 0; t < SECONDS * 60; t++) {
    if (me !== null) { // walks in circles and shoots
      const c = me.cmd;
      c.moveForward = 1;
      c.moveYaw = t / 90;
      c.turnDelta = 0.01;
      c.fireHeld = t % 120 < 60;
      c.firePressed = t % 120 === 0;
    }
    bots.update();
    world.step();
    events.length = 0;
    world.drainEvents(events);
    bots.onEvents(events);
    for (const e of events) {
      hash = fold(hash, e.type.length);
      if (e.type === 'kill') { kills++; hash = fold(hash, e.killer * 16 + e.victim); }
    }
    for (const a of world.actors) for (const v of [a.pos.x, a.pos.y, a.pos.z, a.aimDir.x, a.aimDir.y, a.health, a.armor, a.frags, a.shotsHit]) hash = fold(hash, v);
  }
  return { hash, kills };
}

run('deathmatch fingerprint', () => {
  it('all arenas, difficulties and variants', () => {
    for (const map of ARENAS) {
      for (const d of DIFFICULTIES) for (const player of [false, true]) {
        const r = match(map, d, 'classic', 11, player);
        console.log(`[fingerprint] ${map} ${d} classic ${player ? 'player' : 'bots'} ${r.hash.toString(16)} kills ${r.kills}`);
      }
      for (const v of VARIANT_IDS) if (v !== 'classic') {
        const r = match(map, 'hard', v, 12, true);
        console.log(`[fingerprint] ${map} hard ${v} player ${r.hash.toString(16)} kills ${r.kills}`);
      }
    }
  }, 1800000);
});
