// Best survival runs (docs/survival): one entry per arena, difficulty and variant, under a storage key of its own, so the
// deathmatch records (config/records.ts) stay untouched. Pure, Node-safe. Broken or foreign data is dropped, never thrown.
import { DIFFICULTY_IDS, MAP_IDS, type DifficultyId } from '../core/types';
import { RECORD_MIN_SHOTS, recordKey, type RecordScope } from './records';
import { readJson, writeJson, type KeyValueStore } from './settings';
import { DEFAULT_LIVES, startLives, SURVIVAL_VARIANTS } from './survival';

export const SURVIVAL_RECORDS_KEY = 'arenashooter.survival.v1';

export interface SurvivalEntry {
  runs: number;
  bestWave: number;
  bestKills: number;
  bestSeconds: number;
  bestAccuracy: number; // whole percent
}
export type SurvivalBook = Record<string, SurvivalEntry>;

/** One finished run. */
export interface RunResult { wave: number; kills: number; seconds: number; shots: number; accuracy: number }
export type RunRecord = 'wave' | 'kills' | 'seconds' | 'accuracy';

/** More lives than the difficulty gives is fine for fun, but would make every other run look bad. */
export function runCounts(c: { lives: number; difficulty: DifficultyId }): boolean {
  return startLives(c) <= DEFAULT_LIVES[c.difficulty];
}

export function survivalRecordOf(book: SurvivalBook, s: RecordScope): SurvivalEntry | null {
  return book[recordKey(s)] ?? null;
}

/** Adds a run to a copy of the book. `news`: best values beaten; the first run only sets them. */
export function addRun(book: SurvivalBook, s: RecordScope, r: RunResult): { book: SurvivalBook; entry: SurvivalEntry; news: RunRecord[] } {
  const old = survivalRecordOf(book, s) ?? { runs: 0, bestWave: 0, bestKills: 0, bestSeconds: 0, bestAccuracy: 0 }, news: RunRecord[] = [];
  const best = (kind: RunRecord, before: number, now: number): number => {
    if (now <= before) return before;
    if (old.runs > 0) news.push(kind);
    return now;
  };
  const entry: SurvivalEntry = {
    runs: old.runs + 1,
    bestWave: best('wave', old.bestWave, r.wave),
    bestKills: best('kills', old.bestKills, r.kills),
    bestSeconds: best('seconds', old.bestSeconds, Math.floor(r.seconds)),
    bestAccuracy: best('accuracy', old.bestAccuracy, r.shots >= RECORD_MIN_SHOTS ? r.accuracy : 0),
  };
  return { book: { ...book, [recordKey(s)]: entry }, entry, news };
}

function count(v: unknown, max = 1e9): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(max, Math.max(0, v))) : 0;
}

/** Known scopes only, every number finite and not negative. */
export function validateSurvivalRecords(raw: unknown): SurvivalBook {
  const out: SurvivalBook = {};
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const mapId of MAP_IDS) for (const difficulty of DIFFICULTY_IDS) for (const variant of SURVIVAL_VARIANTS) {
    const key = recordKey({ mapId, difficulty, variant }), v: unknown = Object.hasOwn(raw, key) ? (raw as Record<string, unknown>)[key] : null;
    if (v === null || typeof v !== 'object') continue;
    const e = v as Record<string, unknown>, runs = count(e['runs']);
    if (runs === 0) continue;
    out[key] = { runs, bestWave: count(e['bestWave']), bestKills: count(e['bestKills']), bestSeconds: count(e['bestSeconds']), bestAccuracy: count(e['bestAccuracy'], 100) };
  }
  return out;
}

export function loadSurvivalRecords(store: KeyValueStore | null): SurvivalBook {
  return validateSurvivalRecords(readJson(store, SURVIVAL_RECORDS_KEY));
}

export function saveSurvivalRecords(book: SurvivalBook, store: KeyValueStore | null): void {
  writeJson(store, SURVIVAL_RECORDS_KEY, book);
}
