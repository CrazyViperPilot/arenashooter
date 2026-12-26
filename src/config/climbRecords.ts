// Best climbs (docs/highline): one entry per move speed, with and without enemies, each with the times at the checkpoints and the way of the best run, under a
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
/** The plain speed is a climb without enemies: entries from before there were any stay what they are. */
export type ClimbId = MoveSpeedId | `${MoveSpeedId}:enemies`;
export type ClimbBook = Partial<Record<ClimbId, ClimbEntry>>;

export function climbId(speed: MoveSpeedId, enemies: boolean): ClimbId {
  return enemies ? `${speed}:enemies` : speed;
}

/** One finished run. */
export interface ClimbResult { time: number; falls: number; targets: number; splits: readonly number[]; ghost: string }
export type ClimbRecord = 'time' | 'falls' | 'targets';

export function climbRecordOf(book: ClimbBook, speed: MoveSpeedId, enemies = false): ClimbEntry | null {
  return book[climbId(speed, enemies)] ?? null;
}

/** Adds a run to a copy of the book. `news`: best values beaten; the first run only sets them. */
export function addClimb(book: ClimbBook, speed: MoveSpeedId, r: ClimbResult, enemies = false): { book: ClimbBook; entry: ClimbEntry; news: ClimbRecord[] } {
  const old = climbRecordOf(book, speed, enemies), time = Math.round(r.time * 100) / 100, news: ClimbRecord[] = [];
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
  return { book: { ...book, [climbId(speed, enemies)]: entry }, entry, news };
}

const number = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);

export function validateClimbRecords(raw: unknown): ClimbBook {
  const out: ClimbBook = {};
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const id of MOVE_SPEED_IDS.flatMap((speed) => [climbId(speed, false), climbId(speed, true)])) {
    const v: unknown = Object.hasOwn(raw, id) ? (raw as Record<string, unknown>)[id] : null;
    if (v === null || typeof v !== 'object') continue;
    const e = v as Record<string, unknown>, runs = number(e['runs'], 1, 1e9), bestTime = number(e['bestTime'], 0, 1e6);
    if (runs === null || bestTime === null) continue;
    const list = Array.isArray(e['splits']) ? (e['splits'] as unknown[]).slice(0, 64).map((s) => number(s, -1, 1e6)) : [];
    out[id] = {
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
