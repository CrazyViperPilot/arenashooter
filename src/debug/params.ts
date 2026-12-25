// URL parameters (ARCHITECTURE §4.19). Pure parsing; callers pass `location.search`.
import { LANGUAGES, type Language } from '../config/language';
import { MODE_IDS, type ModeId } from '../config/survival';
import { DIFFICULTY_IDS, MAP_IDS, type DifficultyId, type MapId } from '../core/types';

export interface Params {
  autotest: boolean;
  /** autotest only: keep the player actor (default is spectate). */
  player: boolean;
  map: MapId | null;
  mode: ModeId | null;
  /** With mode=campaign: 1..8. */
  chapter: number | null;
  lives: number | null;
  bots: number | null;
  difficulty: DifficultyId | null;
  seed: number | null;
  dummies: number | null;
  mute: boolean;
  stats: boolean;
  /** Developer view with recorder and export (debug/PerfMonitor.ts). */
  perf: boolean;
  nav: boolean;
  god: boolean;
  debug: boolean;
  /** Language for this visit, before the stored one. */
  lang: Language | null;
}

function flag(p: URLSearchParams, key: string): boolean {
  const v = p.get(key);
  return v !== null && v !== '0' && v !== 'false';
}

function int(p: URLSearchParams, key: string): number | null {
  const v = p.get(key);
  if (v === null || v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : null;
}

function oneOf<T extends string>(v: string | null, list: readonly T[]): T | null {
  return v !== null && (list as readonly string[]).includes(v) ? (v as T) : null;
}

export function parseParams(search: string): Params {
  const p = new URLSearchParams(search);
  return {
    autotest: flag(p, 'autotest'),
    player: flag(p, 'player'),
    map: oneOf(p.get('map'), MAP_IDS),
    mode: oneOf(p.get('mode'), MODE_IDS),
    chapter: int(p, 'chapter'),
    lives: int(p, 'lives'),
    bots: int(p, 'bots'),
    difficulty: oneOf(p.get('difficulty'), DIFFICULTY_IDS),
    seed: int(p, 'seed'),
    dummies: int(p, 'dummies'),
    mute: flag(p, 'mute') || flag(p, 'autotest'),
    stats: flag(p, 'stats'),
    perf: flag(p, 'perf'),
    nav: flag(p, 'nav'),
    god: flag(p, 'god'),
    debug: flag(p, 'debug'),
    lang: oneOf(p.get('lang'), LANGUAGES),
  };
}
