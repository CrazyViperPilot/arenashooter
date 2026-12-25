// Campaign rules (docs/campaign): eight chapters in a fixed order, each a fight to the end in one of the arenas, the last one with the
// Core itself. Everything that shapes a chapter is in this file; the texts are in i18n/story.ts and config/radio.ts.
import type { DifficultyId, MapId, WeaponId } from '../core/types';
import { MAX_BOTS, MAX_HEALTH } from './constants';
import type { BotTrait, WaveDef } from './survival';
import type { VariantId } from './variants';

/** The story is told with the usual rules. */
export const CAMPAIGN_VARIANTS: readonly VariantId[] = ['classic'];

/** What a robot of a chapter is. Its look stays that of the others: it is told by its weapon, its speed and how much it takes. */
export type SquadKind = 'line' | 'rail' | 'swarm' | 'rocket' | 'heavy';

export interface ChapterDef {
  readonly map: MapId;
  /** Robots of the chapter on medium, the commander included; in the last chapter the guards of one stage of the Core. */
  readonly robots: number;
  /** Most of them at the same time, on medium. */
  readonly together: number;
  /** Who comes, in this order, over and over. */
  readonly mix: readonly SquadKind[];
  /** Steps on the ladder of bot difficulties (0 easy .. 3 nightmare) added to `BASE_LEVEL`. */
  readonly level: number;
  /** Weapons of the last robot, the commander of the sector; null: the Core waits there instead. */
  readonly commander: readonly WeaponId[] | null;
}

export const CHAPTERS: readonly ChapterDef[] = [
  { map: 'foundry', robots: 10, together: 3, mix: ['line'], level: 0, commander: ['shotgun'] },
  { map: 'district', robots: 12, together: 3, mix: ['line', 'line', 'swarm'], level: 0.1, commander: ['plasma', 'shotgun'] },
  { map: 'caravan', robots: 12, together: 4, mix: ['line', 'rail', 'line'], level: 0.2, commander: ['rail', 'shotgun'] },
  { map: 'temple', robots: 14, together: 4, mix: ['line', 'line', 'heavy'], level: 0.3, commander: ['rocket', 'shotgun'] },
  { map: 'archive', robots: 16, together: 5, mix: ['swarm', 'line', 'swarm'], level: 0.4, commander: ['plasma', 'rocket'] },
  { map: 'spire', robots: 13, together: 4, mix: ['line', 'rail', 'line', 'rocket'], level: 0.5, commander: ['rail', 'plasma'] },
  { map: 'reactor', robots: 15, together: 5, mix: ['line', 'swarm', 'heavy', 'line', 'rocket'], level: 0.55, commander: ['shotgun', 'plasma', 'rocket'] },
  { map: 'caldera', robots: 4, together: 2, mix: ['line', 'swarm', 'line', 'heavy'], level: 0.5, commander: null },
];
export const LAST_CHAPTER = CHAPTERS.length;

interface Scale { robots: number; together: number; shooters: number; level: number; commander: number; damage: number }
/** What the difficulty of the match makes of a chapter. `damage`: factor on what a hit costs the player. */
export const CAMPAIGN_SCALE: Readonly<Record<DifficultyId, Scale>> = {
  easy: { robots: 0.8, together: -1, shooters: 1, level: 0, commander: 240, damage: 0.42 },
  medium: { robots: 1, together: 0, shooters: 2, level: 0.2, commander: 300, damage: 0.48 },
  hard: { robots: 1.1, together: 0, shooters: 2, level: 0.55, commander: 360, damage: 0.52 },
  nightmare: { robots: 1.2, together: 1, shooters: 3, level: 1.1, commander: 420, damage: 0.58 },
};
/** A chapter starts with this many robots at once and grows to its own number while they fall. */
export const FIRST_TOGETHER = 2;

const COMMANDER_SCALE = 1.22;
const COMMANDER_DAMAGE = 1.3;
/** The commander comes when no more than this many of the others are left. */
export const COMMANDER_AT = 1;

/** Chapter 1..8, whatever a stored or typed value was. */
export function chapterDef(chapter: number): ChapterDef {
  return CHAPTERS[Math.min(LAST_CHAPTER, Math.max(1, Math.round(chapter))) - 1]!;
}

/** A chapter in the shape of a wave: the fight itself is the one of the survival mode. */
export function chapterWave(chapter: number, difficulty: DifficultyId): WaveDef {
  const c = chapterDef(chapter), s = CAMPAIGN_SCALE[difficulty], count = Math.max(2, Math.round(c.robots * s.robots)), boss = c.commander === null;
  return {
    wave: chapter, kind: 'normal', count, bosses: boss ? 0 : 1,
    together: Math.min(count, boss ? 6 : MAX_BOTS, c.together + (boss ? Math.max(0, s.together) : s.together)),
    shooters: boss ? 1 : s.shooters, level: Math.min(3, s.level + c.level),
  };
}

const RAIL: readonly WeaponId[] = ['rail'], SHOTGUN: readonly WeaponId[] = ['shotgun'], ROCKET: readonly WeaponId[] = ['rocket'];

/** Robots that may stand at the same time after `down` of them fell. */
export function togetherNow(def: WaveDef, down: number): number {
  return Math.min(def.together, FIRST_TOGETHER + Math.floor((down * 2 * Math.max(0, def.together - FIRST_TOGETHER + 0.5)) / def.count));
}

/** The `index`-th robot of a chapter (0-based); the last one is the commander. `spread` 0..1 mixes slightly weaker and stronger ones. */
export function chapterTrait(chapter: number, def: WaveDef, difficulty: DifficultyId, index: number, spread: number): BotTrait {
  const c = chapterDef(chapter), { damage } = CAMPAIGN_SCALE[difficulty];
  if (c.commander !== null && index === def.count - 1) {
    return { level: Math.min(3, def.level + 0.5), health: CAMPAIGN_SCALE[difficulty].commander, armor: 0, speed: 1.05, damage: damage * COMMANDER_DAMAGE, scale: COMMANDER_SCALE, kit: c.commander };
  }
  const level = Math.min(3, Math.max(0, def.level + (spread - 0.5) * 0.5));
  switch (c.mix[index % c.mix.length]!) {
    case 'rail': return { level, health: MAX_HEALTH, armor: 0, speed: 1, damage, scale: 1, kit: RAIL };
    case 'swarm': return { level, health: 40, armor: 0, speed: 1.15, damage, scale: 1, kit: SHOTGUN };
    case 'rocket': return { level, health: MAX_HEALTH, armor: 0, speed: 1, damage, scale: 1, kit: ROCKET };
    case 'heavy': return { level, health: MAX_HEALTH, armor: 100, speed: 0.9, damage, scale: 1, kit: null };
    default: return { level, health: MAX_HEALTH, armor: 0, speed: 1, damage, scale: 1, kit: null };
  }
}

// --- the Core ---------------------------------------------------------------------------------------------------------

export const CORE_COLOR = 0xff3b30;
export const CORE_RADIUS = 1.25;
export const ANCHOR_RADIUS = 0.5;
/** Between two stages the Core is closed and fed by its anchors; when the last one falls it lies open until its next third is gone. */
export const CORE_STAGES = 3;
export const ANCHORS = 3;

export type CoreAttack = 'fan' | 'lobs' | 'beam';

export interface CoreTuning {
  health: number;
  anchorHealth: number;
  /** Factor on the damage of its weapons. */
  damage: number;
  /** s between the end of an attack and the next one, first and last stage. */
  rest: readonly [number, number];
  /** Half width of the fan (rad) and its bolts per volley. */
  fan: number;
  bolts: number;
  volleys: number;
  rockets: number;
  /** s its beam follows the player before it locks. */
  aim: number;
}
export const CORE_TUNING: Readonly<Record<DifficultyId, CoreTuning>> = {
  easy: { health: 900, anchorHealth: 90, damage: 0.4, rest: [3, 2.2], fan: 0.26, bolts: 5, volleys: 2, rockets: 1, aim: 1.7 },
  medium: { health: 1200, anchorHealth: 130, damage: 0.55, rest: [2.4, 1.6], fan: 0.3, bolts: 7, volleys: 2, rockets: 2, aim: 1.4 },
  hard: { health: 1400, anchorHealth: 160, damage: 0.62, rest: [1.9, 1.2], fan: 0.34, bolts: 9, volleys: 3, rockets: 3, aim: 1.1 },
  nightmare: { health: 1700, anchorHealth: 190, damage: 0.72, rest: [1.5, 0.9], fan: 0.38, bolts: 11, volleys: 3, rockets: 3, aim: 0.9 },
};
/** The beam stands still for this long before it fires: the time to step aside. */
export const BEAM_LOCK = 0.55;
/** s the eye glows before the first bolt or rocket leaves it. */
export const WINDUP = 0.7;
/** s between two volleys of an attack. */
export const VOLLEY_GAP = 0.45;
export const CORE_WAKE = 4; // s after the start before it attacks at all

/** Path of the Core: a circle in the open shaft around the needle (`tests/campaign/core.test.ts` checks that it is free). */
export const CORE_ORBIT = { r: 9.6, yMin: 9.6, yMax: 19.5, yBridge: 13.6, xBridge: 4.6, climb: 1.6 } as const;
/** Speed on the circle in rad/s, closed and open. */
export const CORE_SPEED: readonly [number, number] = [0.2, 0.3];

/** Places of the anchors, one set per stage: centre of the ball. Level 1 and 2, then the needle and the laboratory, then the upper ring. */
export const ANCHOR_SPOTS: readonly (readonly (readonly [number, number, number])[])[] = [
  [[-13.9, 1.7, -0.6], [13.9, 1.7, 0.6], [-2.4, 5.4, -15.2]],
  [[6.6, 8.9, -6.6], [18, 12.6, -2.6], [-18, 12.6, 2.6]],
  [[18.4, 16.2, 18.4], [-18.4, 16.2, -18.4], [0, 19.9, 0]],
];
