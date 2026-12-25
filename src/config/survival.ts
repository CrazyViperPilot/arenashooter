// Survival rules (docs/survival): one player against waves of bots. Everything that shapes a run is in this file: lives, pauses,
// how fast each difficulty climbs, the special waves and the steps between the four bot difficulties.
import { DIFFICULTY_IDS, type DifficultyId, type WeaponId } from '../core/types';
import { MAX_BOTS, MAX_HEALTH } from './constants';
import { DIFFICULTY, type DifficultyProfile } from './difficulty';
import type { VariantId } from './variants';

export type ModeId = 'deathmatch' | 'survival' | 'climb' | 'campaign';
export const MODE_IDS: readonly ModeId[] = ['deathmatch', 'survival', 'climb', 'campaign'];

/** Lives of a run when the player did not choose a number. */
export const DEFAULT_LIVES: Readonly<Record<DifficultyId, number>> = { easy: 10, medium: 5, hard: 3, nightmare: 3 };
/** Lives of a chapter of the campaign. There they are part of the difficulty, not a choice. */
export const CAMPAIGN_LIVES: Readonly<Record<DifficultyId, number>> = { easy: 10, medium: 7, hard: 5, nightmare: 5 };
export const LIVES_OPTIONS = [1, 2, 3, 5, 7, 10, 15, 20] as const;
/**
 * Variants that go with waves. Left out: one hit (whoever sees the player first ends a life, and a boss would fall to a single
 * shot) and rockets (the special waves live from their own weapons, and up to ten launchers would only throw the player around).
 */
export const SURVIVAL_VARIANTS: readonly VariantId[] = ['classic', 'lowGravity', 'powerRush'];

export const WAVE_PAUSE = 8; // s between the last kill of a wave and the next wave
export const SPECIAL_EVERY = 5; // every fifth wave is special and gives a life back
export const LIVES_BACK_MAX = 3; // per run
export const SPAWN_GAP = 0.35; // s between two bots at the start of a wave: they appear one by one, which also spreads the work
export const REINFORCE_DELAY = 1.6; // s between a free place and the bot that fills it
export const SPAWN_PATIENCE = 3; // s a bot waits for a place the player does not see before it takes the best of the others
export const SURVIVOR_PROTECTION = 2; // s of spawn protection for the player (ends with the first shot, as everywhere)

/** Armour and floor ring of a giant, whatever colour the bot has otherwise. */
export const BOSS_COLOR = 0xff3b30;
export type WaveKind = 'normal' | 'railguns' | 'swarm' | 'rockets' | 'armored' | 'boss';
export const SPECIAL_KINDS: readonly Exclude<WaveKind, 'normal'>[] = ['railguns', 'swarm', 'rockets', 'armored', 'boss'];

/** What one bot of a wave brings along. */
export interface BotTrait {
  /** 0 = easy, 1 = medium, 2 = hard, 3 = nightmare, steps in between are blends. */
  readonly level: number;
  readonly health: number;
  readonly armor: number;
  /** Factor on the speed its level gives it. */
  readonly speed: number;
  /** Factor on the damage it deals to the player. */
  readonly damage: number;
  /** Body and hit shape; 1 = as everyone. */
  readonly scale: number;
  /** Carries exactly these with endless ammunition and takes no others; null = the usual start and whatever it finds. */
  readonly kit: readonly WeaponId[] | null;
}

export interface WaveDef {
  readonly wave: number;
  readonly kind: WaveKind;
  /** Bots of the whole wave, bosses included. */
  readonly count: number;
  readonly bosses: number;
  /** Most bots alive at the same time; the others follow as places get free. */
  readonly together: number;
  /** Most bots that shoot at the player at the same time (ai/pressure.ts). */
  readonly shooters: number;
  readonly level: number;
}

interface Pace {
  count: number; // more bots per wave
  countMax: number;
  together: number; // more places per wave, from two
  togetherMax: number;
  level: number; // per wave, from 0
  levelMax: number;
  shooters: number; // per wave, from one
  shootersMax: number;
  boss: number; // health of a boss
  damage: number; // factor on what a hit costs the player: up to ten against one is another fight than a duel
}

/** Wave 1 is the same everywhere: two easy bots. The difficulty decides how fast it climbs from there. */
export const PACE: Readonly<Record<DifficultyId, Pace>> = {
  easy: { count: 0.7, countMax: 18, together: 0.4, togetherMax: 7, level: 0.07, levelMax: 1.25, shooters: 0.17, shootersMax: 3, boss: 500, damage: 0.42 },
  medium: { count: 0.9, countMax: 24, together: 0.5, togetherMax: 9, level: 0.12, levelMax: 2, shooters: 0.2, shootersMax: 4, boss: 650, damage: 0.58 },
  hard: { count: 1.1, countMax: 30, together: 0.7, togetherMax: 10, level: 0.25, levelMax: 2.75, shooters: 0.3, shootersMax: 5, boss: 800, damage: 0.75 },
  nightmare: { count: 1.5, countMax: 36, together: 1, togetherMax: 10, level: 0.5, levelMax: 3, shooters: 0.5, shootersMax: 6, boss: 900, damage: 0.9 },
};

const BOSS_SCALE = 1.22;
const BOSS_DAMAGE = 1.5; // times the damage of the others
const RAIL: readonly WeaponId[] = ['rail'], SHOTGUN: readonly WeaponId[] = ['shotgun'], ROCKET: readonly WeaponId[] = ['rocket'];
const BOSS_KIT: readonly WeaponId[] = ['shotgun', 'plasma', 'rocket'];

/** Waves 10, 20, 30 ... belong to the boss. The others take turns; `seed` decides which comes first, so runs differ. */
export function waveKind(wave: number, seed: number): WaveKind {
  if (wave % SPECIAL_EVERY !== 0) return 'normal';
  const n = wave / SPECIAL_EVERY;
  if (n % 2 === 0) return 'boss';
  const others = SPECIAL_KINDS.length - 1;
  return SPECIAL_KINDS[((n - 1) / 2 + (seed >>> 0)) % others]!;
}

export function waveDef(wave: number, difficulty: DifficultyId, seed: number): WaveDef {
  const p = PACE[difficulty], up = wave - 1, kind = waveKind(wave, seed);
  let count = Math.min(p.countMax, Math.round(2 + p.count * up));
  let together = Math.min(p.togetherMax, MAX_BOTS, Math.floor(2 + p.together * up));
  let shooters = Math.min(p.shootersMax, Math.floor(1 + p.shooters * up));
  let level = Math.min(p.levelMax, p.level * up), bosses = 0;
  if (kind === 'railguns') {
    count = Math.max(2, Math.round(count * 0.7));
    shooters = Math.max(1, Math.min(shooters, 2)); // 90 damage a hit: never a volley
  } else if (kind === 'swarm') {
    count = Math.round(count * 1.6);
    together = Math.min(MAX_BOTS, together + 2);
  } else if (kind === 'rockets') {
    count = Math.max(2, Math.round(count * 0.7));
    shooters = Math.max(1, Math.min(shooters, 3));
  } else if (kind === 'armored') {
    count = Math.max(2, Math.round(count * 0.75));
  } else if (kind === 'boss') {
    // The first one comes alone, later ones bring company.
    const nth = wave / (2 * SPECIAL_EVERY);
    bosses = Math.min(3, Math.ceil(nth / 2));
    count = bosses + (nth === 1 ? 0 : Math.round(count * 0.4));
    level = Math.min(3, level + 1);
  }
  return { wave, kind, count, bosses, together: Math.min(together, count), shooters, level };
}

/** Trait of the `index`-th bot of a wave (0-based); `spread` 0..1 mixes slightly weaker and stronger ones. */
export function botTrait(def: WaveDef, difficulty: DifficultyId, index: number, spread: number): BotTrait {
  const { boss, damage } = PACE[difficulty];
  if (index < def.bosses) return { level: def.level, health: boss, armor: 0, speed: 1.05, damage: damage * BOSS_DAMAGE, scale: BOSS_SCALE, kit: BOSS_KIT };
  const level = def.wave < 3 ? def.level : Math.min(3, Math.max(0, def.level + (spread - 0.5) * 0.5));
  switch (def.kind) {
    case 'railguns': return { level, health: MAX_HEALTH, armor: 0, speed: 1, damage, scale: 1, kit: RAIL };
    case 'swarm': return { level, health: 40, armor: 0, speed: 1.15, damage, scale: 1, kit: SHOTGUN };
    case 'rockets': return { level, health: MAX_HEALTH, armor: 0, speed: 1, damage, scale: 1, kit: ROCKET };
    case 'armored': return { level, health: MAX_HEALTH, armor: 100, speed: 0.9, damage, scale: 1, kit: null };
    default: return { level, health: MAX_HEALTH, armor: 0, speed: 1, damage, scale: 1, kit: null };
  }
}

const STEPS_PER_LEVEL = 4;

function blend(a: DifficultyProfile, b: DifficultyProfile, k: number): DifficultyProfile {
  const near = k < 0.5 ? a : b, out: Record<string, unknown> = { ...near };
  for (const [key, v] of Object.entries(a)) {
    if (typeof v === 'number') out[key] = v + ((b as unknown as Record<string, number>)[key]! - v) * k;
  }
  return out as unknown as DifficultyProfile;
}

/** The four bot difficulties with blends in quarter steps, made once: picking one costs nothing at the start of a wave. */
const LADDER: readonly DifficultyProfile[] = Array.from({ length: (DIFFICULTY_IDS.length - 1) * STEPS_PER_LEVEL + 1 }, (_, i) => {
  const at = Math.floor(i / STEPS_PER_LEVEL), k = i / STEPS_PER_LEVEL - at, lo = DIFFICULTY[DIFFICULTY_IDS[at]!];
  return k === 0 ? lo : blend(lo, DIFFICULTY[DIFFICULTY_IDS[at + 1]!], k);
});

/** Bot profile for a level 0..3, to the nearest quarter. */
export function levelProfile(level: number): DifficultyProfile {
  return LADDER[Math.min(LADDER.length - 1, Math.max(0, Math.round(level * STEPS_PER_LEVEL)))]!;
}

/** Lives a run starts with; 0 in the config means the default of the difficulty. */
export function startLives(c: { lives: number; difficulty: DifficultyId; mode?: ModeId }): number {
  return c.mode === 'campaign' ? CAMPAIGN_LIVES[c.difficulty] : c.lives > 0 ? c.lives : DEFAULT_LIVES[c.difficulty];
}
