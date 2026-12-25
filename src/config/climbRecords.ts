// Best climbs (docs/highline): one entry per move speed with the times at the checkpoints and the way of the best run, under a
// storage key of its own. Only runs against the clock count. Pure, Node-safe. Broken or foreign data is dropped, never thrown.
import { MOVE_SPEED_IDS, type MoveSpeedId } from '../core/types';
import { GhostTrack } from './ghost';
import { readJson, writeJson, type KeyValueStore } from './settings';

export const CLIMB_RECORDS_KEY = 'arenashooter.climb.v1';

export interface ClimbEntry {
  runs: number;
  bestTime: number; // s after the bonus
  fewestFalls: number;
  mostTargets: number;
  /** Clock of the best run at each checkpoint; -1 = passed by. */
  splits: number[];
  /** Way of the best run (config/ghost.ts); '' = none kept. */
  ghost: string;
}
export type ClimbBook = Partial<Record<MoveSpeedId, ClimbEntry>>;

/** One finished run. */
export interface ClimbResult { time: number; falls: number; targets: number; splits: readonly number[]; ghost: string }
export type ClimbRecord = 'time' | 'falls' | 'targets';

export function climbRecordOf(book: ClimbBook, speed: MoveSpeedId): ClimbEntry | null {
  return book[speed] ?? null;
}

/** Adds a run to a copy of the book. `news`: best values beaten; the first run only sets them. */
export function addClimb(book: ClimbBook, speed: MoveSpeedId, r: ClimbResult): { book: ClimbBook; entry: ClimbEntry; news: ClimbRecord[] } {
  const old = climbRecordOf(book, speed), time = Math.round(r.time * 100) / 100, news: ClimbRecord[] = [];
  if (old !== null) {
    if (time < old.bestTime) news.push('time');
    if (r.falls < old.fewestFalls) news.push('falls');
    if (r.targets > old.mostTargets) news.push('targets');
  }
  const best = old === null || time < old.bestTime;
  const entry: ClimbEntry = {
    runs: (old?.runs ?? 0) + 1, bestTime: best ? time : old.bestTime,
    fewestFalls: Math.min(old?.fewestFalls ?? Infinity, r.falls), mostTargets: Math.max(old?.mostTargets ?? 0, r.targets),
    splits: best ? r.splits.map((v) => Math.round(v * 100) / 100) : old.splits, ghost: best ? r.ghost : old.ghost,
  };
  return { book: { ...book, [speed]: entry }, entry, news };
}

const number = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);

export function validateClimbRecords(raw: unknown): ClimbBook {
  const out: ClimbBook = {};
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const speed of MOVE_SPEED_IDS) {
    const v: unknown = Object.hasOwn(raw, speed) ? (raw as Record<string, unknown>)[speed] : null;
    if (v === null || typeof v !== 'object') continue;
    const e = v as Record<string, unknown>, runs = number(e['runs'], 1, 1e9), bestTime = number(e['bestTime'], 0, 1e6);
    if (runs === null || bestTime === null) continue;
    const list = Array.isArray(e['splits']) ? (e['splits'] as unknown[]).slice(0, 64).map((s) => number(s, -1, 1e6)) : [];
    out[speed] = {
      runs: Math.round(runs), bestTime, fewestFalls: Math.round(number(e['fewestFalls'], 0, 1e6) ?? 0), mostTargets: Math.round(number(e['mostTargets'], 0, 1e3) ?? 0),
      splits: list.includes(null) ? [] : (list as number[]), ghost: GhostTrack.unpack(e['ghost']) === null ? '' : (e['ghost'] as string),
    };
  }
  return out;
}

export function loadClimbRecords(store: KeyValueStore | null): ClimbBook {
  return validateClimbRecords(readJson(store, CLIMB_RECORDS_KEY));
}

export function saveClimbRecords(book: ClimbBook, store: KeyValueStore | null): void {
  writeJson(store, CLIMB_RECORDS_KEY, book);
}
