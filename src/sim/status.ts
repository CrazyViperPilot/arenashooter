// Status: kill volume (void credit via killActor), overcap decay and respawn timers. Pulse regen and spawn-protection
// cancel-on-fire live in weapons.ts.
import { ARMOR_SOFT_CAP, DECAY_PER_SEC, PLAYER_RESPAWN_MIN, SIM_DT } from '../config/constants';
import { killActor } from './match';
import { expirePower } from './powerups';
import { respawnActor } from './spawns';
import { respawnSurvivor } from './survival';
import type { World } from './World';

export function updateStatus(world: World, frozen: boolean): void {
  const killY = world.map.killY;
  const time = world.time;
  const actors = world.actors;
  for (let i = 0; i < actors.length; i++) {
    const a = actors[i]!;
    if (a.alive) {
      // Overcap health / armor decays toward 100 (not while frozen: the sim is paused).
      if (!frozen) {
        expirePower(world, a);
        const decay = DECAY_PER_SEC * SIM_DT;
        if (a.health > a.maxHealth) a.health = Math.max(a.maxHealth, a.health - decay);
        if (a.armor > ARMOR_SOFT_CAP) a.armor = Math.max(ARMOR_SOFT_CAP, a.armor - decay);
      }
      if (a.pos.y < killY) killActor(world, a, -1, 'void');
      continue;
    }
    if (frozen || world.climb !== null) continue; // sim/climb.ts brings the climber back, nobody else returns
    if (world.survival !== null) {
      // Bots come back with the next wave only; a run without lives has ended (`frozen`).
      if (i === 0 && (time >= a.respawnAt || (time >= a.deathTime + PLAYER_RESPAWN_MIN && a.cmd.firePressed))) respawnSurvivor(world, a);
    } else if (a.kind === 'player') {
      // Fire respawns after PLAYER_RESPAWN_MIN; otherwise automatically at respawnAt.
      if (time >= a.respawnAt || (time >= a.deathTime + PLAYER_RESPAWN_MIN && a.cmd.firePressed)) respawnActor(world, a);
    } else if (time >= a.respawnAt) {
      respawnActor(world, a);
    }
  }
}
