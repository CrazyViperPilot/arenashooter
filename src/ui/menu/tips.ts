// Tips of the loading screen. Every number comes from the config, so a tip cannot go stale.
import { WEAPONS } from '../../config/weapons';
import { OVERTIME_MAX } from '../../config/constants';
import { PICKUPS } from '../../config/pickups';

const mega = PICKUPS.mega, heavy = PICKUPS.armorHeavy;

/** Tips for everyone. */
export const TIPS: readonly string[] = [
  `The mega health adds ${mega.health!.amount} and returns ${mega.respawn} seconds after it was taken. Be back in time.`,
  `Heavy armor returns ${heavy.respawn} seconds after it was taken. Whoever keeps track of it wins duels.`,
  `The ${WEAPONS.rail.name} goes straight through fighters. Wait until two stand in line.`,
  'Fire at the floor next to an opponent: the blast hits even when the shot does not.',
  'Your own blasts hurt you half as much and lift you up. That opens shortcuts.',
  'Falling into the void costs a frag. If somebody hit you just before, they get one.',
  'You are protected for a moment after a respawn, until you fire your first shot.',
  `A tie at the end of time leads into overtime: the next lead wins, after ${Math.round(OVERTIME_MAX / 60)} minutes it is a draw.`,
  'Jump pads always throw you along the same curve. Aim at the landing point of others.',
];
export const TIPS_VR: readonly string[] = [
  'Hold B or Y on your weapon hand to open the weapon wheel. A squeeze goes back to the last weapon.',
  'If turning feels unpleasant, use snap turning and a stronger vignette under VR comfort.',
];
export const TIPS_DESKTOP: readonly string[] = [
  'Keys 1 to 5 draw a weapon directly, Q goes back to the last one.',
  'Hold Tab to see the full table with hit rates.',
];

/** One tip per match; the seed only spreads them. */
export function tipFor(vr: boolean, seed: number): string {
  const own = vr ? TIPS_VR : TIPS_DESKTOP, n = TIPS.length + own.length, i = Math.abs(Math.trunc(seed)) % n;
  return i < TIPS.length ? TIPS[i]! : own[i - TIPS.length]!;
}
