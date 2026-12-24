// What the player did in the running match, as far as the actor does not keep it: best streak and frags per weapon.
import { emptyWeaponKills, type MatchResult } from '../config/records';
import type { WeaponId } from '../core/types';
import type { Actor } from '../sim/Actor';
import type { GameEvent } from '../sim/events';
import { accuracyPercent } from '../ui/Scoreboard';

export class MatchTally {
  spree = 0;
  readonly weaponKills = emptyWeaponKills();

  /** `spree` = the player's streak after this kill. */
  onKill(e: Extract<GameEvent, { type: 'kill' }>, playerId: number, spree: number): void {
    if (e.killer !== playerId || e.suicide) return;
    this.spree = Math.max(this.spree, spree);
    if (Object.hasOwn(this.weaponKills, e.cause)) this.weaponKills[e.cause as WeaponId]++; // not for falls and lava
  }

  result(player: Actor, won: boolean, seconds: number): MatchResult {
    return {
      won, seconds, frags: player.frags, shots: player.shotsFired, accuracy: accuracyPercent(player.shotsFired, player.shotsHit),
      spree: this.spree, weaponKills: this.weaponKills,
    };
  }
}
