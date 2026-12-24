// Persistent user settings (ARCHITECTURE §4.15).
import { validateMatchConfig, DEFAULT_MATCH, type MatchConfig } from './match';
import type { Hand } from '../core/types';
import { isLanguage, LANGUAGES, type Language } from './language';

export type JumpButton = 'primary' | 'offhandTrigger' | 'dominantGrip';

export interface Settings {
  version: 1;
  language: Language; // texts and announcer; default 'en', a first start takes the browser's language (loadSettings)
  dominantHand: Hand; // default 'right'
  // VR only: jump button ('primary' = A/X, 'offhandTrigger' = off-hand index trigger, 'dominantGrip' = dominant grip, swapping quick-switch to A/X).
  jumpButton: JumpButton; // default 'primary'
  turnMode: 'snap' | 'smooth'; // default 'snap'
  snapAngleDeg: 30 | 45 | 60 | 90; // default 45
  snapBlink: boolean; // brief edge darkening on snap turns, default true
  smoothTurnDegPerSec: number; // 60..180, default 120; also scales turning with the gaze (moveDirection 'head')
  // VR only: forward of the move stick is the body heading turned with the turn stick ('stick'), the gaze, which also
  // turns the player while running forward ('head'), or the gaze without turning ('headFixed').
  moveDirection: 'stick' | 'head' | 'headFixed'; // default 'stick'
  vignette: 'off' | 'low' | 'medium' | 'high'; // default 'medium'
  seated: boolean; // default false
  heightOffset: number; // m, -0.5..1.0, default 0
  knockback: 'full' | 'reduced' | 'off'; // default 'reduced'
  reticle: 'dot' | 'dotBeam' | 'off'; // default 'dot'
  autoSwitch: 'never' | 'better' | 'always'; // default 'better' (higher slot than current)
  quality: 'performance' | 'balanced' | 'quality'; // default 'balanced'
  refreshRate: 72 | 90; // default 72
  masterVolume: number; // 0..1, default 0.8
  sfxVolume: number; // default 1
  announcerVolume: number; // default 1
  ambienceVolume: number; // default 0.5
  subtitles: boolean; // default true
  botPalette: 'standard' | 'colorblind'; // bot identity colours (config/botNames.ts); default 'standard', applies to the next match
  christmas: boolean; // Santa hats, snowballs and Christmas music; default false, looks apply to the next match
  haptics: number; // 0..1, default 1
  mouseSensitivity: number; // default 1 (clamped 0.1..5)
  invertY: boolean;
  showStats: boolean;
  // HUD (docs/hud-redesign)
  hudScale: number; // 0.8..1.3, default 1; screen panels, wrist HUD, messages, kill feed
  hudContrast: 'standard' | 'high'; // 'high': nearly opaque plates, stronger outlines; default 'standard'
  reducedMotion: boolean; // HUD without moving or pulsing parts; default false
  reticleStyle: 'weapon' | 'dot'; // reticle shape per weapon or a plain dot; default 'weapon'
}

export const SETTINGS_KEY = 'arenashooter.settings.v1';
export const LAST_MATCH_KEY = 'arenashooter.match.v1';
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = {
  version: 1,
  language: 'en',
  dominantHand: 'right',
  jumpButton: 'primary',
  turnMode: 'snap',
  snapAngleDeg: 45,
  snapBlink: true,
  smoothTurnDegPerSec: 120,
  moveDirection: 'stick',
  vignette: 'medium',
  seated: false,
  heightOffset: 0,
  knockback: 'reduced',
  reticle: 'dot',
  autoSwitch: 'better',
  quality: 'balanced',
  refreshRate: 72,
  masterVolume: 0.8,
  sfxVolume: 1,
  announcerVolume: 1,
  ambienceVolume: 0.5,
  subtitles: true,
  botPalette: 'standard',
  christmas: false,
  haptics: 1,
  mouseSensitivity: 1,
  invertY: false,
  showStats: false,
  hudScale: 1,
  hudContrast: 'standard',
  reducedMotion: false,
  reticleStyle: 'weapon',
};

function oneOf<T extends string | number>(v: unknown, list: readonly T[], fallback: T): T {
  return (list as readonly unknown[]).includes(v) ? (v as T) : fallback;
}
function num(v: unknown, fallback: number, lo: number, hi: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
}
function bool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

/** Merge onto defaults, clamp, drop unknown keys. Never throws; always returns a fresh object. */
export function validateSettings(raw: unknown): Settings {
  const d = DEFAULT_SETTINGS;
  const r: Record<string, unknown> = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return {
    version: 1,
    language: oneOf(r.language, LANGUAGES, d.language),
    dominantHand: oneOf(r.dominantHand, ['left', 'right'] as const, d.dominantHand),
    jumpButton: oneOf(r.jumpButton, ['primary', 'offhandTrigger', 'dominantGrip'] as const, d.jumpButton),
    turnMode: oneOf(r.turnMode, ['snap', 'smooth'] as const, d.turnMode),
    snapAngleDeg: oneOf(r.snapAngleDeg, [30, 45, 60, 90] as const, d.snapAngleDeg),
    snapBlink: bool(r.snapBlink, d.snapBlink),
    smoothTurnDegPerSec: num(r.smoothTurnDegPerSec, d.smoothTurnDegPerSec, 60, 180),
    // 'controller' (the former off-hand-controller basis) maps onto the default.
    moveDirection: oneOf(r.moveDirection, ['stick', 'head', 'headFixed'] as const, d.moveDirection),
    vignette: oneOf(r.vignette, ['off', 'low', 'medium', 'high'] as const, d.vignette),
    seated: bool(r.seated, d.seated),
    heightOffset: num(r.heightOffset, d.heightOffset, -0.5, 1.0),
    knockback: oneOf(r.knockback, ['full', 'reduced', 'off'] as const, d.knockback),
    reticle: oneOf(r.reticle, ['dot', 'dotBeam', 'off'] as const, d.reticle),
    autoSwitch: oneOf(r.autoSwitch, ['never', 'better', 'always'] as const, d.autoSwitch),
    quality: oneOf(r.quality, ['performance', 'balanced', 'quality'] as const, d.quality),
    refreshRate: oneOf(r.refreshRate, [72, 90] as const, d.refreshRate),
    masterVolume: num(r.masterVolume, d.masterVolume, 0, 1),
    sfxVolume: num(r.sfxVolume, d.sfxVolume, 0, 1),
    announcerVolume: num(r.announcerVolume, d.announcerVolume, 0, 1),
    ambienceVolume: num(r.ambienceVolume, d.ambienceVolume, 0, 1),
    subtitles: bool(r.subtitles, d.subtitles),
    botPalette: oneOf(r.botPalette, ['standard', 'colorblind'] as const, d.botPalette),
    christmas: bool(r.christmas, d.christmas),
    haptics: num(r.haptics, d.haptics, 0, 1),
    mouseSensitivity: num(r.mouseSensitivity, d.mouseSensitivity, 0.1, 5),
    invertY: bool(r.invertY, d.invertY),
    showStats: bool(r.showStats, d.showStats),
    hudScale: num(r.hudScale, d.hudScale, 0.8, 1.3),
    hudContrast: oneOf(r.hudContrast, ['standard', 'high'] as const, d.hudContrast),
    reducedMotion: bool(r.reducedMotion, d.reducedMotion),
    reticleStyle: oneOf(r.reticleStyle, ['weapon', 'dot'] as const, d.reticleStyle),
  };
}

/** A fresh copy of the defaults ("Reset to defaults" in the settings menu). */
export function defaultSettings(): Settings {
  return validateSettings(DEFAULT_SETTINGS);
}

export function readJson(store: KeyValueStore | null, key: string): unknown {
  if (!store) return undefined;
  try {
    const s = store.getItem(key);
    return s === null ? undefined : JSON.parse(s);
  } catch {
    return undefined;
  }
}

export function writeJson(store: KeyValueStore | null, key: string, value: unknown): void {
  if (!store) return;
  try {
    store.setItem(key, JSON.stringify(value));
  } catch {
    // quota / private mode: ignore
  }
}

/** Stored settings; without a stored language (first start, or settings from before there was one) `language` counts. */
export function loadSettings(store: KeyValueStore | null, language: Language = DEFAULT_SETTINGS.language): Settings {
  const raw = readJson(store, SETTINGS_KEY), s = validateSettings(raw);
  return isLanguage((raw as { language?: unknown } | null | undefined)?.language) ? s : { ...s, language };
}

export function saveSettings(s: Settings, store: KeyValueStore | null): void {
  writeJson(store, SETTINGS_KEY, validateSettings(s));
}

export function loadLastMatch(store: KeyValueStore | null): MatchConfig {
  const raw = readJson(store, LAST_MATCH_KEY);
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return validateMatchConfig(DEFAULT_MATCH);
  return validateMatchConfig(raw as Partial<MatchConfig>);
}

export function saveLastMatch(c: MatchConfig, store: KeyValueStore | null): void {
  writeJson(store, LAST_MATCH_KEY, validateMatchConfig(c));
}
