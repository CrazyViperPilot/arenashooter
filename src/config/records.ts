// Best values and statistics of the player (ARCHITECTURE §4.15a): one entry per arena, difficulty and variant, kept in the
// browser's storage like the settings. Pure, Node-safe. Broken or foreign data is dropped, never thrown.
import { DIFFICULTY_IDS, MAP_IDS, WEAPON_ORDER, type DifficultyId, type MapId, type WeaponId } from '../core/types';
import { VARIANT_IDS, type VariantId } from './variants';
import { readJson, writeJson, type KeyValueStore } from './settings';

export const RECORDS_KEY = 'arenashooter.records.v1';
/** Fewer shots say nothing about the aim, and a shorter match nothing about the pace. */
export const RECORD_MIN_SHOTS = 20;
export const RECORD_MIN_SECONDS = 60;

export interface RecordEntry {
  matches: number;
  wins: number;
  bestSpree: number; // frags in one life
  bestAccuracy: number; // whole percent
  bestPace: number; // frags per minute, one decimal
  weaponKills: Record<WeaponId, number>;
}
export type RecordBook = Record<string, RecordEntry>;

/** The match a record belongs to. */
export interface RecordScope { mapId: MapId; difficulty: DifficultyId; variant: VariantId }

/** What the player did in one finished match. */
export interface MatchResult {
  won: boolean;
  frags: number;
  shots: number;
  accuracy: number; // whole percent
  spree: number;
  seconds: number;
  weaponKills: Readonly<Record<WeaponId, number>>;
}

export type RecordKind = 'spree' | 'accuracy' | 'pace';

export function emptyWeaponKills(): Record<WeaponId, number> {
  return { pulse: 0, shotgun: 0, plasma: 0, rocket: 0, rail: 0 };
}

function emptyEntry(): RecordEntry {
  return { matches: 0, wins: 0, bestSpree: 0, bestAccuracy: 0, bestPace: 0, weaponKills: emptyWeaponKills() };
}

export function recordKey(s: RecordScope): string {
  return `${s.mapId}/${s.difficulty}/${s.variant}`;
}

/** The entry of `s`, null if nothing was played there yet. */
export function recordOf(book: RecordBook, s: RecordScope): RecordEntry | null {
  return book[recordKey(s)] ?? null;
}

/** Frags per minute with one decimal; 0 for a match too short to count. */
export function pace(frags: number, seconds: number): number {
  return seconds < RECORD_MIN_SECONDS || frags <= 0 ? 0 : Math.round((frags * 600) / seconds) / 10;
}

/** Adds a match to a copy of the book. `news`: best values beaten; the first match only sets them. */
export function addMatch(book: RecordBook, s: RecordScope, r: MatchResult): { book: RecordBook; entry: RecordEntry; news: RecordKind[] } {
  const old = recordOf(book, s) ?? emptyEntry(), news: RecordKind[] = [];
  const best = (kind: RecordKind, before: number, now: number): number => {
    if (now <= before) return before;
    if (before > 0) news.push(kind);
    return now;
  };
  const weaponKills = { ...old.weaponKills };
  for (const id of WEAPON_ORDER) weaponKills[id] += r.weaponKills[id];
  const entry: RecordEntry = {
    matches: old.matches + 1,
    wins: old.wins + (r.won ? 1 : 0),
    bestSpree: best('spree', old.bestSpree, r.spree),
    bestAccuracy: best('accuracy', old.bestAccuracy, r.shots >= RECORD_MIN_SHOTS ? r.accuracy : 0),
    bestPace: best('pace', old.bestPace, pace(r.frags, r.seconds)),
    weaponKills,
  };
  return { book: { ...book, [recordKey(s)]: entry }, entry, news };
}

/** The weapon with the most frags, null before the first one. */
export function favouriteWeapon(e: RecordEntry): WeaponId | null {
  let best: WeaponId | null = null;
  for (const id of WEAPON_ORDER) if (e.weaponKills[id] > (best === null ? 0 : e.weaponKills[best])) best = id;
  return best;
}

export function totalWins(book: RecordBook): number {
  return Object.values(book).reduce((n, e) => n + e.wins, 0);
}

function count(v: unknown, max = 1e9): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : 0;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/** Known scopes only, every number finite and not negative. */
export function validateRecords(raw: unknown): RecordBook {
  const out: RecordBook = {};
  if (!isObject(raw)) return out;
  for (const mapId of MAP_IDS) for (const difficulty of DIFFICULTY_IDS) for (const variant of VARIANT_IDS) {
    const key = recordKey({ mapId, difficulty, variant }), e = Object.hasOwn(raw, key) ? raw[key] : undefined;
    if (!isObject(e)) continue;
    const matches = Math.round(count(e.matches));
    if (matches === 0) continue;
    const kills = isObject(e.weaponKills) ? e.weaponKills : {}, weaponKills = emptyWeaponKills();
    for (const id of WEAPON_ORDER) weaponKills[id] = Math.round(count(kills[id]));
    out[key] = {
      matches, wins: Math.min(matches, Math.round(count(e.wins))), bestSpree: Math.round(count(e.bestSpree)),
      bestAccuracy: Math.round(count(e.bestAccuracy, 100)), bestPace: Math.round(count(e.bestPace, 999) * 10) / 10, weaponKills,
    };
  }
  return out;
}

export function loadRecords(store: KeyValueStore | null): RecordBook {
  return validateRecords(readJson(store, RECORDS_KEY));
}

export function saveRecords(book: RecordBook, store: KeyValueStore | null): void {
  writeJson(store, RECORDS_KEY, book);
}
