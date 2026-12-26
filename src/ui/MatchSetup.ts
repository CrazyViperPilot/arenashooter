// Match configuration as the menus see it: option lists, stepping rules and the values handed to a new match. Pure, Node-safe.
import { CAMPAIGN_VARIANTS } from '../config/campaign';
import { MAX_BOTS } from '../config/constants';
import { CLIMB_VARIANTS, MEDAL_TIMES } from '../config/climb';
import { DEFAULT_MATCH, FRAG_LIMIT_OPTIONS, TIME_LIMIT_OPTIONS, validateMatchConfig, type MatchConfig } from '../config/match';
import { validateSettings, type Settings } from '../config/settings';
import { DEFAULT_LIVES, LIVES_OPTIONS, MODE_IDS, startLives, SURVIVAL_VARIANTS, type ModeId } from '../config/survival';
import { runCounts } from '../config/survivalRecords';
import { VARIANT_IDS, type VariantId } from '../config/variants';
import { DIFFICULTY_IDS, MOVE_SPEED_IDS, type DifficultyId, type MoveSpeedId } from '../core/types';
import { t, type MessageKey } from '../i18n/i18n';
import { formatClock } from './theme';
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
export type RuleKey = 'mode' | 'clock' | 'enemies' | 'variant' | 'lives' | 'bots' | 'difficulty' | 'frag' | 'time' | 'speed' | 'knockback';
export const RULE_KEYS: readonly RuleKey[] = ['mode', 'clock', 'enemies', 'variant', 'lives', 'bots', 'difficulty', 'frag', 'time', 'speed', 'knockback'];
const ROWS: Readonly<Record<ModeId, readonly RuleKey[]>> = {
  deathmatch: ['variant', 'bots', 'difficulty', 'frag', 'time', 'speed', 'knockback'],
  survival: ['variant', 'difficulty', 'lives', 'speed', 'knockback'],
  climb: ['clock', 'enemies', 'speed'],
  campaign: ['difficulty', 'speed', 'knockback'],
};
/** The rows that mean something in a mode. The mode itself is chosen on the home screen. */
export function ruleKeys(mode: ModeId): readonly RuleKey[] {
  return ROWS[mode];
}
/** The variants a mode offers. */
export function variantsOf(mode: ModeId): readonly VariantId[] {
  return mode === 'survival' ? SURVIVAL_VARIANTS : mode === 'climb' ? CLIMB_VARIANTS : mode === 'campaign' ? CAMPAIGN_VARIANTS : VARIANT_IDS;
}

export const MODE_LABEL: Readonly<Record<ModeId, MessageKey>> = { deathmatch: 'Deathmatch', survival: 'Survival', climb: 'Climb', campaign: 'Campaign' };
/** The same for the switch on the home screen. */
export const MODE_TITLE: Readonly<Record<ModeId, MessageKey>> = { deathmatch: 'DEATHMATCH', survival: 'SURVIVAL', climb: 'CLIMB', campaign: 'CAMPAIGN' };
export const CLOCK_LABEL: Readonly<Record<'on' | 'off', MessageKey>> = { on: 'Against the clock', off: 'No clock' };
export const ENEMIES_LABEL: Readonly<Record<'on' | 'off', MessageKey>> = { on: 'With enemies', off: 'No enemies' };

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

/** The default of the difficulty is stored as 0. */
function withLives(c: MatchConfig, lives: number): MatchConfig {
  return { ...c, lives: lives === DEFAULT_LIVES[c.difficulty] ? 0 : lives };
}

/** Applies one step to the match setup. `knockback` returns the config unchanged. */
export function stepMatchRow(c: MatchConfig, row: RuleKey, dir: 1 | -1, debug: boolean): MatchConfig {
  switch (row) {
    case 'mode': return validateMatchConfig({ ...c, mode: stepOption(MODE_IDS, c.mode, dir) });
    case 'variant': return { ...c, variant: stepOption(variantsOf(c.mode), c.variant, dir) };
    case 'clock': return { ...c, clock: !c.clock };
    case 'enemies': return { ...c, enemies: !c.enemies };
    case 'lives': return withLives(c, stepOption(LIVES_OPTIONS as readonly number[], startLives(c), dir));
    case 'bots': return { ...c, botCount: stepClamped(c.botCount, dir, debug ? 0 : 1, MAX_BOTS) };
    case 'difficulty': return { ...c, difficulty: stepOption(DIFFICULTY_IDS, c.difficulty, dir), lives: 0 };
    case 'frag':
    case 'time': return { ...c, ...stepLimits(c, row, dir) };
    case 'speed': return { ...c, moveSpeed: stepOption(MOVE_SPEED_IDS, c.moveSpeed, dir) };
    default: return c;
  }
}

/** `text` is English; the screen translates it. */
export interface RuleOption { value: string; text: string }

/** Every value a row offers, in the order shown. */
export function ruleOptions(row: RuleKey, debug: boolean, mode: ModeId = 'deathmatch'): RuleOption[] {
  const limit = (list: readonly number[]): RuleOption[] => list.map((v) => ({ value: String(v), text: v === 0 ? 'OFF' : String(v) }));
  switch (row) {
    case 'mode': return MODE_IDS.map((v) => ({ value: v, text: MODE_LABEL[v] }));
    case 'variant': return variantsOf(mode).map((v) => ({ value: v, text: VARIANT_LABEL[v] }));
    case 'clock': return (['on', 'off'] as const).map((v) => ({ value: v, text: CLOCK_LABEL[v] }));
    case 'enemies': return (['on', 'off'] as const).map((v) => ({ value: v, text: ENEMIES_LABEL[v] }));
    case 'lives': return LIVES_OPTIONS.map((v) => ({ value: String(v), text: String(v) }));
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
    case 'mode': return c.mode;
    case 'variant': return c.variant;
    case 'clock': return c.clock ? 'on' : 'off';
    case 'enemies': return c.enemies ? 'on' : 'off';
    case 'lives': return String(startLives(c));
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
    case 'mode': return { config: validateMatchConfig({ ...c, mode: value as ModeId }), settings: s };
    case 'variant': return { config: validateMatchConfig({ ...c, variant: value as VariantId }), settings: s };
    case 'clock': return { config: { ...c, clock: value === 'on' }, settings: s };
    case 'enemies': return { config: { ...c, enemies: value === 'on' }, settings: s };
    case 'lives': return { config: validateMatchConfig(withLives(c, Number(value))), settings: s };
    case 'bots': return { config: validateMatchConfig({ ...c, botCount: Number(value) }), settings: s };
    case 'difficulty': return { config: validateMatchConfig({ ...c, difficulty: value as DifficultyId, lives: 0 }), settings: s }; // the lives follow the difficulty
    case 'frag':
    case 'time': return { config: validateMatchConfig({ ...c, ...setLimit(c, row, Number(value)) }), settings: s };
    case 'speed': return { config: validateMatchConfig({ ...c, moveSpeed: value as MoveSpeedId }), settings: s };
    case 'knockback': return { config: c, settings: validateSettings({ ...s, knockback: value as Settings['knockback'] }) };
  }
}

export const RULE_LABEL: Readonly<Record<RuleKey, MessageKey>> = {
  mode: 'Mode', clock: 'Clock', enemies: 'Enemies', lives: 'Lives', variant: 'Variant', bots: 'Bots', difficulty: 'Difficulty', frag: 'Frag limit', time: 'Time limit', speed: 'Move speed', knockback: 'Knockback',
};

const VARIANT_NOTE: Readonly<Record<VariantId, MessageKey>> = {
  classic: 'All weapons, all items.', oneHit: 'Railgun only, every hit is a frag.', rockets: 'Endless rockets, health to pick up.',
  lowGravity: 'Half the gravity, twice the jump.', powerRush: 'One power-up after the other.',
};
const MODE_NOTE: Readonly<Record<ModeId, MessageKey>> = {
  deathmatch: 'Everyone for themselves.', survival: 'You alone against wave after wave.', climb: 'Up a tower, over beams and glass.',
  campaign: 'Eight chapters on the way to the Core.',
};
const PACE_NOTE: Readonly<Record<DifficultyId, MessageKey>> = {
  easy: 'The waves grow slowly.', medium: 'The waves grow steadily.', hard: 'The waves grow fast.', nightmare: 'The waves explode.',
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
    case 'mode': return t(MODE_NOTE[c.mode]);
    case 'variant': return t(VARIANT_NOTE[c.variant]);
    case 'clock': return c.clock ? t('Gold takes {time} or less.', { time: formatClock(MEDAL_TIMES[c.moveSpeed].gold) }) : t('Look around, take your time.');
    case 'enemies': return t(c.enemies ? 'Guards and drones, own best times.' : 'Nobody shoots, only the depth waits.');
    case 'lives': return runCounts(c) ? t('For the whole run.') : t('Over {n}: does not count as a record.', { n: DEFAULT_LIVES[c.difficulty] });
    case 'bots': return t('This arena plays best with {bots} bots.', { bots });
    case 'difficulty': return c.mode === 'campaign' ? t('{n} lives for every chapter.', { n: startLives(c) }) : t((c.mode === 'survival' ? PACE_NOTE : DIFFICULTY_NOTE)[c.difficulty]);
    case 'frag': return c.fragLimit === 0 ? t('Only the clock ends the match.') : t('First to {n} frags wins.', { n: c.fragLimit });
    case 'time': return c.timeLimitMin === 0 ? t('Only frags end the match.') : t('{n} minutes, a tie goes on.', { n: c.timeLimitMin });
    case 'speed': return c.mode === 'climb' ? t('Every speed has times of its own.') : t(SPEED_NOTE[c.moveSpeed]);
    case 'knockback': return t(KNOCKBACK_NOTE[s.knockback]);
  }
}

type ModeOf = Partial<Pick<MatchConfig, 'mode' | 'lives' | 'clock' | 'enemies'>>;

/** "15 frags or 10 min"; in survival and in the campaign "5 lives", on the climb "Against the clock" */
export function limitsText(c: Pick<MatchConfig, 'fragLimit' | 'timeLimitMin'> & ModeOf & Partial<Pick<MatchConfig, 'difficulty'>>): string {
  if (c.mode === 'survival' || c.mode === 'campaign') return t('{n} life|{n} lives', { n: startLives({ mode: c.mode, lives: c.lives ?? 0, difficulty: c.difficulty ?? 'medium' }) });
  if (c.mode === 'climb') return t(CLOCK_LABEL[c.clock === false ? 'off' : 'on']);
  const f = c.fragLimit > 0 ? t('{n} frag|{n} frags', { n: c.fragLimit }) : '', time = c.timeLimitMin > 0 ? t('{n} min', { n: c.timeLimitMin }) : '';
  return f !== '' && time !== '' ? t('{frags} or {time}', { frags: f, time }) : f + time;
}

/** The variant, or for the classic rules what ends the match: what makes this match special in one short text. */
export function rulesText(c: Pick<MatchConfig, 'variant' | 'fragLimit' | 'timeLimitMin'> & ModeOf & Partial<Pick<MatchConfig, 'difficulty'>>): string {
  return c.variant === 'classic' ? limitsText(c) : t(VARIANT_LABEL[c.variant]);
}

/** "4 bots - Medium"; in survival "Survival - Medium", on the climb "Climb with enemies" or just that */
export function opponentsText(c: Pick<MatchConfig, 'botCount' | 'difficulty'> & ModeOf): string {
  if (c.mode === 'survival' || c.mode === 'campaign') return `${t(MODE_LABEL[c.mode])} - ${t(DIFFICULTY_LABEL[c.difficulty])}`;
  if (c.mode === 'climb') return t(c.enemies === true ? 'Climb with enemies' : MODE_LABEL.climb);
  return `${t('{n} bot|{n} bots', { n: c.botCount })} - ${t(DIFFICULTY_LABEL[c.difficulty])}`;
}

/** Label of the big button. */
export function startText(mode: ModeId): string {
  return t(mode === 'climb' ? 'START RUN' : mode === 'campaign' ? 'START MISSION' : 'START MATCH');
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

/** "4 bots - Medium", or with changed rules "One hit - Medium"; survival always says so */
export function matchText(c: Pick<MatchConfig, 'botCount' | 'difficulty' | 'variant'> & ModeOf): string {
  if (c.mode === 'survival' && c.variant !== 'classic') return `${t(MODE_LABEL.survival)} - ${t(VARIANT_LABEL[c.variant])} - ${t(DIFFICULTY_LABEL[c.difficulty])}`;
  return c.variant === 'classic' ? opponentsText(c) : `${t(VARIANT_LABEL[c.variant])} - ${t(DIFFICULTY_LABEL[c.difficulty])}`;
}

/** Where the mode is clear already: "Medium", or with changed rules "Low gravity - Medium". */
export function runText(c: Pick<MatchConfig, 'difficulty' | 'variant'>): string {
  const level = t(DIFFICULTY_LABEL[c.difficulty]);
  return c.variant === 'classic' ? level : `${t(VARIANT_LABEL[c.variant])} - ${level}`;
}
