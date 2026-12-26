// Match configuration (ARCHITECTURE §4.13, config part). MatchState lives with sim/match.ts (T1.6).
import { MAX_ACTORS, MAX_BOTS } from './constants';
import {
  DIFFICULTY_IDS, MAP_IDS, MOVE_SPEED_IDS,
  type ActorId, type DifficultyId, type MapId, type MatchPhase, type MoveSpeedId,
} from '../core/types';
import { CAMPAIGN_VARIANTS, chapterDef, LAST_CHAPTER } from './campaign';
import { CLIMB_MAP, CLIMB_VARIANTS } from './climb';
import { LIVES_OPTIONS, MODE_IDS, SURVIVAL_VARIANTS, type ModeId } from './survival';
import { VARIANT_IDS, type VariantId } from './variants';

export interface MatchConfig {
  mapId: MapId;
  mode: ModeId; // survival (config/survival.ts) ignores botCount and both limits
  lives: number; // survival only: 0 = the default of the difficulty
  chapter: number; // campaign only: 1..LAST_CHAPTER, decides the arena
  clock: boolean; // climb only: against the clock, or a walk without one
  enemies: boolean; // climb only: guards and drones on the course
  botCount: number; // 0..MAX_BOTS (menu: 1..MAX_BOTS; 0 only for debug)
  difficulty: DifficultyId;
  variant: VariantId; // changed rules (config/variants.ts)
  fragLimit: number; // 0 = off
  timeLimitMin: number; // 0 = off; at least one limit non-zero
  moveSpeed: MoveSpeedId; // applies to ALL actors
  seed: number;
  playerKnockbackScale: number; // from Settings.knockback: full 1, reduced 0.5, off 0
  spectate: boolean; // debug/autotest: no player actor
  dummies: number; // debug: target dummies at map.dummySpots
  powerups: boolean; // random power-ups (config/powerups.ts); off only to measure an arena with its fixed items
}

export const DEFAULT_MATCH: MatchConfig = {
  mapId: 'foundry',
  mode: 'deathmatch',
  lives: 0,
  chapter: 1,
  clock: true,
  enemies: true,
  botCount: 4,
  difficulty: 'medium',
  variant: 'classic',
  fragLimit: 15,
  timeLimitMin: 10,
  moveSpeed: 'standard',
  seed: 1,
  playerKnockbackScale: 0.5,
  spectate: false,
  dummies: 0,
  powerups: true,
};

export const FRAG_LIMIT_OPTIONS = [0, 5, 10, 15, 20, 25, 30, 50] as const;
export const TIME_LIMIT_OPTIONS = [0, 3, 5, 10, 15, 20] as const;

/** The course has a map of its own, and nothing else is played there. A chapter brings its arena along. */
function mapOf(id: MapId, mode: ModeId, chapter: number): MapId {
  if (mode === 'campaign') return chapterDef(chapter).map;
  return mode === 'climb' ? CLIMB_MAP : id === CLIMB_MAP ? DEFAULT_MATCH.mapId : id;
}

export interface MatchState {
  phase: MatchPhase;
  phaseStart: number;
  playTime: number;
  leader: ActorId;
  tied: boolean;
  firstBlood: boolean;
  winner: ActorId;
  draw: boolean;
  warnedMask: number; // bit per timeWarning sent
  fragsLeftSent: number; // lowest frags-left value announced
}

function num(v: unknown, fallback: number, lo: number, hi: number, integer: boolean): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  const c = Math.min(hi, Math.max(lo, v));
  return integer ? Math.round(c) : c;
}

function oneOf<T extends string>(v: unknown, list: readonly T[], fallback: T): T {
  return typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : fallback;
}

/** Fills missing / invalid fields from DEFAULT_MATCH and clamps. Both limits 0 → fragLimit 15. Always returns a new object. */
export function validateMatchConfig(c: Partial<MatchConfig>): MatchConfig {
  const d = DEFAULT_MATCH;
  const r = (c ?? {}) as Record<string, unknown>;
  const spectate = typeof r.spectate === 'boolean' ? r.spectate : d.spectate;
  const botCount = num(r.botCount, d.botCount, 0, MAX_BOTS, true);
  const mode = oneOf(r.mode, MODE_IDS, d.mode);
  const chapter = num(r.chapter, d.chapter, 1, LAST_CHAPTER, true);
  const maxDummies = Math.max(0, MAX_ACTORS - botCount - (spectate ? 0 : 1));
  const out: MatchConfig = {
    mapId: mapOf(oneOf(r.mapId, MAP_IDS, d.mapId), mode, chapter),
    mode,
    clock: typeof r.clock === 'boolean' ? r.clock : d.clock,
    enemies: typeof r.enemies === 'boolean' ? r.enemies : d.enemies,
    lives: num(r.lives, d.lives, 0, LIVES_OPTIONS[LIVES_OPTIONS.length - 1]!, true),
    chapter,
    botCount,
    difficulty: oneOf(r.difficulty, DIFFICULTY_IDS, d.difficulty),
    variant: oneOf(r.variant, mode === 'survival' ? SURVIVAL_VARIANTS : mode === 'climb' ? CLIMB_VARIANTS : mode === 'campaign' ? CAMPAIGN_VARIANTS : VARIANT_IDS, d.variant),
    fragLimit: num(r.fragLimit, d.fragLimit, 0, 999, true),
    timeLimitMin: num(r.timeLimitMin, d.timeLimitMin, 0, 120, true),
    moveSpeed: oneOf(r.moveSpeed, MOVE_SPEED_IDS, d.moveSpeed),
    seed: num(r.seed, d.seed, 0, 0xffffffff, true),
    playerKnockbackScale: num(r.playerKnockbackScale, d.playerKnockbackScale, 0, 1, false),
    spectate,
    dummies: num(r.dummies, d.dummies, 0, maxDummies, true),
    powerups: typeof r.powerups === 'boolean' ? r.powerups : d.powerups,
  };
  if (out.fragLimit === 0 && out.timeLimitMin === 0) out.fragLimit = 15;
  return out;
}
