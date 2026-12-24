// Match configuration as the menus see it: option lists, stepping rules and the values handed to a new match. Pure, Node-safe.
import { MAX_BOTS } from '../config/constants';
import { DEFAULT_MATCH, FRAG_LIMIT_OPTIONS, TIME_LIMIT_OPTIONS, validateMatchConfig, type MatchConfig } from '../config/match';
import { validateSettings, type Settings } from '../config/settings';
import { VARIANT_IDS, type VariantId } from '../config/variants';
import { DIFFICULTY_IDS, MOVE_SPEED_IDS, type DifficultyId, type MoveSpeedId } from '../core/types';
import { t, type MessageKey } from '../i18n/i18n';
import { stepClamped, stepOption } from './UiManager';

/** What the match setup screens share: the current choice and the ways to change it. */
export interface MatchDraft {
  readonly config: MatchConfig;
  readonly settings: Settings;
  readonly debug: boolean;
  change(config: MatchConfig, settings: Settings): void;
  start(): void;
  close(): void;
}

/** The rows of the match rules screen. `knockback` is a setting of the player, all others belong to the match. */
export type RuleKey = 'variant' | 'bots' | 'difficulty' | 'frag' | 'time' | 'speed' | 'knockback';
export const RULE_KEYS: readonly RuleKey[] = ['variant', 'bots', 'difficulty', 'frag', 'time', 'speed', 'knockback'];

export const DIFFICULTY_LABEL: Readonly<Record<DifficultyId, MessageKey>> = { easy: 'Easy', medium: 'Medium', hard: 'Hard', nightmare: 'Nightmare' };
export const VARIANT_LABEL: Readonly<Record<VariantId, MessageKey>> = {
  classic: 'Classic', oneHit: 'One hit', rockets: 'Rockets', lowGravity: 'Moon jump', powerRush: 'Power rush',
};
export const MOVE_SPEED_LABEL: Readonly<Record<MoveSpeedId, MessageKey>> = { comfort: 'Comfort', standard: 'Standard', fast: 'Fast' };
export const KNOCKBACK_LABEL: Readonly<Record<Settings['knockback'], MessageKey>> = { off: 'Off', reduced: 'Reduced', full: 'Full' };
export const KNOCKBACK_ORDER: readonly Settings['knockback'][] = ['off', 'reduced', 'full'];

/** `Settings.knockback` → `MatchConfig.playerKnockbackScale`. */
export function knockbackScale(k: Settings['knockback']): number {
  return k === 'full' ? 1 : k === 'off' ? 0 : 0.5;
}

/** Steps the frag or time limit; never leaves both at 0 (the other one falls back to a default). */
export function stepLimits(c: Pick<MatchConfig, 'fragLimit' | 'timeLimitMin'>, which: 'frag' | 'time', dir: 1 | -1): { fragLimit: number; timeLimitMin: number } {
  return which === 'frag'
    ? setLimit(c, which, stepOption(FRAG_LIMIT_OPTIONS as readonly number[], c.fragLimit, dir))
    : setLimit(c, which, stepOption(TIME_LIMIT_OPTIONS as readonly number[], c.timeLimitMin, dir));
}

/** Sets one limit; turning off the last one brings the other one back at its default. */
export function setLimit(c: Pick<MatchConfig, 'fragLimit' | 'timeLimitMin'>, which: 'frag' | 'time', value: number): { fragLimit: number; timeLimitMin: number } {
  let fragLimit = which === 'frag' ? value : c.fragLimit;
  let timeLimitMin = which === 'time' ? value : c.timeLimitMin;
  if (fragLimit === 0 && timeLimitMin === 0) {
    if (which === 'frag') timeLimitMin = DEFAULT_MATCH.timeLimitMin;
    else fragLimit = DEFAULT_MATCH.fragLimit;
  }
  return { fragLimit, timeLimitMin };
}

/** Applies one step to the match setup. `knockback` returns the config unchanged. */
export function stepMatchRow(c: MatchConfig, row: RuleKey, dir: 1 | -1, debug: boolean): MatchConfig {
  switch (row) {
    case 'variant': return { ...c, variant: stepOption(VARIANT_IDS, c.variant, dir) };
    case 'bots': return { ...c, botCount: stepClamped(c.botCount, dir, debug ? 0 : 1, MAX_BOTS) };
    case 'difficulty': return { ...c, difficulty: stepOption(DIFFICULTY_IDS, c.difficulty, dir) };
    case 'frag':
    case 'time': return { ...c, ...stepLimits(c, row, dir) };
    case 'speed': return { ...c, moveSpeed: stepOption(MOVE_SPEED_IDS, c.moveSpeed, dir) };
    default: return c;
  }
}

/** `text` is English; the screen translates it. */
export interface RuleOption { value: string; text: string }

/** Every value a row offers, in the order shown. */
export function ruleOptions(row: RuleKey, debug: boolean): RuleOption[] {
  const limit = (list: readonly number[]): RuleOption[] => list.map((v) => ({ value: String(v), text: v === 0 ? 'OFF' : String(v) }));
  switch (row) {
    case 'variant': return VARIANT_IDS.map((v) => ({ value: v, text: VARIANT_LABEL[v] }));
    case 'bots': return Array.from({ length: MAX_BOTS + (debug ? 1 : 0) }, (_, i) => String(i + (debug ? 0 : 1))).map((v) => ({ value: v, text: v }));
    case 'difficulty': return DIFFICULTY_IDS.map((v) => ({ value: v, text: DIFFICULTY_LABEL[v] }));
    case 'frag': return limit(FRAG_LIMIT_OPTIONS);
    case 'time': return limit(TIME_LIMIT_OPTIONS);
    case 'speed': return MOVE_SPEED_IDS.map((v) => ({ value: v, text: MOVE_SPEED_LABEL[v] }));
    case 'knockback': return KNOCKBACK_ORDER.map((v) => ({ value: v, text: KNOCKBACK_LABEL[v] }));
  }
}

/** Current value of a row, as in `ruleOptions`. */
export function ruleValue(row: RuleKey, c: MatchConfig, s: Settings): string {
  switch (row) {
    case 'variant': return c.variant;
    case 'bots': return String(c.botCount);
    case 'difficulty': return c.difficulty;
    case 'frag': return String(c.fragLimit);
    case 'time': return String(c.timeLimitMin);
    case 'speed': return c.moveSpeed;
    case 'knockback': return s.knockback;
  }
}

/** Selects a value directly. The untouched half of the result is the very object that came in. */
export function setRule(row: RuleKey, value: string, c: MatchConfig, s: Settings): { config: MatchConfig; settings: Settings } {
  if (ruleValue(row, c, s) === value) return { config: c, settings: s };
  switch (row) {
    case 'variant': return { config: validateMatchConfig({ ...c, variant: value as VariantId }), settings: s };
    case 'bots': return { config: validateMatchConfig({ ...c, botCount: Number(value) }), settings: s };
    case 'difficulty': return { config: validateMatchConfig({ ...c, difficulty: value as DifficultyId }), settings: s };
    case 'frag':
    case 'time': return { config: validateMatchConfig({ ...c, ...setLimit(c, row, Number(value)) }), settings: s };
    case 'speed': return { config: validateMatchConfig({ ...c, moveSpeed: value as MoveSpeedId }), settings: s };
    case 'knockback': return { config: c, settings: validateSettings({ ...s, knockback: value as Settings['knockback'] }) };
  }
}

export const RULE_LABEL: Readonly<Record<RuleKey, MessageKey>> = {
  variant: 'Variant', bots: 'Bots', difficulty: 'Difficulty', frag: 'Frag limit', time: 'Time limit', speed: 'Move speed', knockback: 'Knockback',
};

const VARIANT_NOTE: Readonly<Record<VariantId, MessageKey>> = {
  classic: 'All weapons, all items.', oneHit: 'Railgun only, every hit is a frag.', rockets: 'Endless rockets, health to pick up.',
  lowGravity: 'Half the gravity, twice the jump.', powerRush: 'One power-up after the other.',
};
const DIFFICULTY_NOTE: Readonly<Record<DifficultyId, MessageKey>> = {
  easy: 'Slow to react, wide of the mark.', medium: 'Fair aim, takes its time.', hard: 'Quick, times the big items.', nightmare: 'Reacts at once, rarely misses.',
};
const SPEED_NOTE: Readonly<Record<MoveSpeedId, MessageKey>> = {
  comfort: '3.5 m/s for everyone.', standard: '5 m/s for everyone.', fast: '6.5 m/s for everyone.',
};
const KNOCKBACK_NOTE: Readonly<Record<Settings['knockback'], MessageKey>> = {
  off: 'Hits never push you.', reduced: 'Half the push, easier in VR.', full: 'Full push, rocket jumps.',
};

/** One line on what the current value of a row means. `bots` is the range the arena is made for, e.g. "3-6". */
export function ruleNote(row: RuleKey, c: MatchConfig, s: Settings, bots: string): string {
  switch (row) {
    case 'variant': return t(VARIANT_NOTE[c.variant]);
    case 'bots': return t('This arena plays best with {bots} bots.', { bots });
    case 'difficulty': return t(DIFFICULTY_NOTE[c.difficulty]);
    case 'frag': return c.fragLimit === 0 ? t('Only the clock ends the match.') : t('First to {n} frags wins.', { n: c.fragLimit });
    case 'time': return c.timeLimitMin === 0 ? t('Only frags end the match.') : t('{n} minutes, a tie goes on.', { n: c.timeLimitMin });
    case 'speed': return t(SPEED_NOTE[c.moveSpeed]);
    case 'knockback': return t(KNOCKBACK_NOTE[s.knockback]);
  }
}

/** "15 frags or 10 min" */
export function limitsText(c: Pick<MatchConfig, 'fragLimit' | 'timeLimitMin'>): string {
  const f = c.fragLimit > 0 ? t('{n} frag|{n} frags', { n: c.fragLimit }) : '', time = c.timeLimitMin > 0 ? t('{n} min', { n: c.timeLimitMin }) : '';
  return f !== '' && time !== '' ? t('{frags} or {time}', { frags: f, time }) : f + time;
}

/** The variant, or for the classic rules what ends the match: what makes this match special in one short text. */
export function rulesText(c: Pick<MatchConfig, 'variant' | 'fragLimit' | 'timeLimitMin'>): string {
  return c.variant === 'classic' ? limitsText(c) : t(VARIANT_LABEL[c.variant]);
}

/** "4 bots - Medium" */
export function opponentsText(c: Pick<MatchConfig, 'botCount' | 'difficulty'>): string {
  return `${t('{n} bot|{n} bots', { n: c.botCount })} - ${t(DIFFICULTY_LABEL[c.difficulty])}`;
}

/** The config handed to a new match: validated, knockback scale from Settings, practice dummies on proto in debug. */
export function buildStartConfig(c: MatchConfig, s: Settings, seed: number, debug: boolean): MatchConfig {
  return validateMatchConfig({
    ...c,
    seed,
    playerKnockbackScale: knockbackScale(s.knockback),
    spectate: false,
    dummies: debug && c.mapId === 'proto' ? 2 : 0,
  });
}

/** "4 bots - Medium", or with changed rules "One hit - Medium" */
export function matchText(c: Pick<MatchConfig, 'botCount' | 'difficulty' | 'variant'>): string {
  return c.variant === 'classic' ? opponentsText(c) : `${t(VARIANT_LABEL[c.variant])} - ${t(DIFFICULTY_LABEL[c.difficulty])}`;
}
