// Minimal status (T1.6): kill volume and respawn timers. Decay, pulse regen and spawn-protection bookkeeping
// belong to T2.2 / T1.7.
import { PLAYER_RESPAWN_MIN } from '../config/constants';
import { killActor } from './match';
import { respawnActor } from './spawns';
import type { World } from './World';

export function updateStatus(world: World, frozen: boolean): void {
  const killY = world.map.killY;
  const time = world.time;
  for (const a of world.actors) {
    if (a.alive) {
      if (a.pos.y < killY) killActor(world, a, -1, 'void');
      continue;
    }
    if (frozen) continue;
    if (a.kind === 'player') {
      // Fire respawns after PLAYER_RESPAWN_MIN; otherwise automatically at respawnAt.
      if (time >= a.respawnAt || (time >= a.deathTime + PLAYER_RESPAWN_MIN && a.cmd.firePressed)) respawnActor(world, a);
    } else if (time >= a.respawnAt) {
      respawnActor(world, a);
    }
  }
}
