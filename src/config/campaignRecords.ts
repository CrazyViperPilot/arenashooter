// Progress of the campaign (docs/campaign): one entry per finished chapter and difficulty, under a storage key of its own.
// Pure, Node-safe. Broken or foreign data is dropped, never thrown.
import { DIFFICULTY_IDS, type DifficultyId } from '../core/types';
import { LAST_CHAPTER } from './campaign';
import { readJson, writeJson, type KeyValueStore } from './settings';

export const CAMPAIGN_KEY = 'arenashooter.campaign.v1';

export interface ChapterEntry { wins: number; bestSeconds: number; mostLives: number }
export type CampaignBook = Record<string, ChapterEntry>;
export type ChapterRecord = 'time' | 'lives';

const key = (chapter: number, difficulty: DifficultyId): string => `${chapter}:${difficulty}`;

export function chapterEntry(book: CampaignBook, chapter: number, difficulty: DifficultyId): ChapterEntry | null {
  return book[key(chapter, difficulty)] ?? null;
}

/** Hardest difficulty a chapter was finished on, null = never. */
export function chapterDone(book: CampaignBook, chapter: number): DifficultyId | null {
  for (let i = DIFFICULTY_IDS.length - 1; i >= 0; i--) if (chapterEntry(book, chapter, DIFFICULTY_IDS[i]!) !== null) return DIFFICULTY_IDS[i]!;
  return null;
}

/** Furthest chapter that may be played: the first one that was never finished, on whatever difficulty. */
export function chapterReached(book: CampaignBook): number {
  let n = 1;
  while (n < LAST_CHAPTER && chapterDone(book, n) !== null) n++;
  return n;
}

export function chaptersDone(book: CampaignBook): number {
  let n = 0;
  for (let c = 1; c <= LAST_CHAPTER; c++) if (chapterDone(book, c) !== null) n++;
  return n;
}

/** Adds a won chapter to a copy of the book. `news`: best values beaten; the first win only sets them. */
export function addChapter(book: CampaignBook, chapter: number, difficulty: DifficultyId, r: { seconds: number; lives: number }): { book: CampaignBook; entry: ChapterEntry; news: ChapterRecord[] } {
  const old = chapterEntry(book, chapter, difficulty), news: ChapterRecord[] = [], seconds = Math.max(1, Math.round(r.seconds));
  if (old !== null && seconds < old.bestSeconds) news.push('time');
  if (old !== null && r.lives > old.mostLives) news.push('lives');
  const entry: ChapterEntry = {
    wins: (old?.wins ?? 0) + 1,
    bestSeconds: old === null ? seconds : Math.min(old.bestSeconds, seconds),
    mostLives: Math.max(old?.mostLives ?? 0, r.lives),
  };
  return { book: { ...book, [key(chapter, difficulty)]: entry }, entry, news };
}

function count(v: unknown, max: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(max, Math.max(0, v))) : 0;
}

export function validateCampaign(raw: unknown): CampaignBook {
  const out: CampaignBook = {};
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (let c = 1; c <= LAST_CHAPTER; c++) for (const d of DIFFICULTY_IDS) {
    const k = key(c, d), v: unknown = Object.hasOwn(raw, k) ? (raw as Record<string, unknown>)[k] : null;
    if (v === null || typeof v !== 'object') continue;
    const e = v as Record<string, unknown>, wins = count(e['wins'], 1e6), bestSeconds = count(e['bestSeconds'], 1e6);
    if (wins > 0 && bestSeconds > 0) out[k] = { wins, bestSeconds, mostLives: count(e['mostLives'], 99) };
  }
  return out;
}

export function loadCampaign(store: KeyValueStore | null): CampaignBook {
  return validateCampaign(readJson(store, CAMPAIGN_KEY));
}

export function saveCampaign(book: CampaignBook, store: KeyValueStore | null): void {
  writeJson(store, CAMPAIGN_KEY, book);
}
