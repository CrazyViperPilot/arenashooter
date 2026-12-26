// Tips of the loading screen. Every number comes from the config, so a tip cannot go stale.
import { KILL_BONUS, TARGET_BONUS } from '../../config/climb';
import { WEAPONS } from '../../config/weapons';
import { OVERTIME_MAX } from '../../config/constants';
import { SPECIAL_EVERY, SURVIVOR_PROTECTION, WAVE_PAUSE, type ModeId } from '../../config/survival';
import { PICKUPS } from '../../config/pickups';
import { formatMessage, t, type MessageKey, type MessageParams } from '../../i18n/i18n';

const mega = PICKUPS.mega, heavy = PICKUPS.armorHeavy;

type Tip = readonly [text: MessageKey, params?: MessageParams];

/** Rules of the deathmatch. */
const DEATHMATCH: readonly Tip[] = [
  ['Falling into the void costs a frag. If somebody hit you just before, they get one.'],
  ['A tie at the end of time leads into overtime: the next lead wins, after {min} minutes it is a draw.', { min: Math.round(OVERTIME_MAX / 60) }],
  ['The mega health adds {health} and returns {s} seconds after it was taken. Be back in time.', { health: mega.health!.amount, s: mega.respawn }],
];
const SURVIVAL: readonly Tip[] = [
  ['Weapons, health and small armor lie there again when a wave is cleared. {s} seconds are enough for a round.', { s: WAVE_PAUSE }],
  ['Bots never pick up more health than they came with. The mega health is yours, so save it for a bad moment.'],
  ['Only some of the bots shoot at the same time. The others go around you, so keep moving and watch your back.'],
  ['Every wave that {n} divides is special: other weapons, other opponents, and every tenth belongs to a giant.', { n: SPECIAL_EVERY }],
  ['A fall costs a life. You come back protected for {s} seconds, until you fire.', { s: SURVIVOR_PROTECTION }],
];
const CAMPAIGN: readonly Tip[] = [
  ['Only some of the robots shoot at the same time. The others go around you, so keep moving and watch your back.'],
  ['The commander is taller than the others and takes far more. Keep a good weapon for the end of the chapter.'],
  ['The robots never take the mega health from you. Save it for the commander.'],
  ['When the last robot hides, an arrow shows the way to it.'],
  ['The beam of the Core follows you and then stands still for a moment. That is when you step aside.'],
];
const CLIMB: readonly Tip[] = [
  ['Look at the edge you want to reach, not at the depth below it.'],
  ['A fall is no drama: it goes dark at once, and you stand at the last checkpoint.'],
  ['The light above the next checkpoint shows the way, from afar as well.'],
  ['A target takes {s} seconds off the clock. Shoot while you ride the hoist, it leaves you time.', { s: TARGET_BONUS }],
  ['Drones glow before they shoot and aim at where you are. Keep moving, and most of it goes past you.'],
  ['An enemy down takes {s} seconds off the clock, about as long as the fight lasts. Whoever would rather run on may.', { s: KILL_BONUS }],
  ['No time for the hoist? The stairs around the tower lead to the same floor.'],
  ['If the depth is too much, take the wide way: it has railings almost everywhere.'],
];
/** Tips for everyone. */
const ALL: readonly Tip[] = [
  ['Heavy armor returns {s} seconds after it was taken. Whoever keeps track of it wins duels.', { s: heavy.respawn }],
  ['The {weapon} goes straight through fighters. Wait until two stand in line.', { weapon: WEAPONS.rail.name }],
  ['Fire at the floor next to an opponent: the blast hits even when the shot does not.'],
  ['Your own blasts hurt you half as much and lift you up. That opens shortcuts.'],
  ['You are protected for a moment after a respawn, until you fire your first shot.'],
  ['Jump pads always throw you along the same curve. Aim at the landing point of others.'],
];
const VR: readonly Tip[] = [
  ['Hold B or Y on your weapon hand to open the weapon wheel. A squeeze goes back to the last weapon.'],
  ['If turning feels unpleasant, use snap turning and a stronger vignette under VR comfort.'],
];
const DESKTOP: readonly Tip[] = [
  ['Keys 1 to 5 draw a weapon directly, Q goes back to the last one.'],
  ['Hold Tab to see the full table with hit rates.'],
];

/** The same in English. */
const english = (list: readonly Tip[]): readonly string[] => list.map(([text, params]) => formatMessage(text, params ?? {}, 'en'));
export const TIPS = english([...ALL, ...DEATHMATCH]), TIPS_SURVIVAL = english([...ALL, ...SURVIVAL]), TIPS_CLIMB = english(CLIMB), TIPS_CAMPAIGN = english([...ALL, ...CAMPAIGN]), TIPS_VR = english(VR), TIPS_DESKTOP = english(DESKTOP);

/** One tip per match, in the current language; the seed only spreads them. */
export function tipFor(vr: boolean, seed: number, mode: ModeId = 'deathmatch'): string {
  const list = mode === 'climb' ? CLIMB : [...ALL, ...(mode === 'survival' ? SURVIVAL : mode === 'campaign' ? CAMPAIGN : DEATHMATCH), ...(vr ? VR : DESKTOP)], [text, params] = list[Math.abs(Math.trunc(seed)) % list.length]!;
  return t(text, params);
}
