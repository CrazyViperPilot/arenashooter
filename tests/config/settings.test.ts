import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS, LAST_MATCH_KEY, SETTINGS_KEY, loadLastMatch, loadSettings, saveLastMatch, saveSettings, validateSettings,
  type KeyValueStore,
} from '../../src/config/settings';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { AUTO_SWITCH_PRIORITY, WEAPONS } from '../../src/config/weapons';
import { WEAPON_ORDER } from '../../src/core/types';

function memStore(initial: Record<string, string> = {}): KeyValueStore & { data: Record<string, string> } {
  const data = { ...initial };
  return { data, getItem: (k) => (k in data ? data[k]! : null), setItem: (k, v) => { data[k] = v; } };
}

describe('settings', () => {
  it('null / garbage input yields defaults', () => {
    expect(validateSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(validateSettings('x')).toEqual(DEFAULT_SETTINGS);
    expect(validateSettings([1, 2])).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(memStore())).toEqual(DEFAULT_SETTINGS);
  });
  it('clamps, rejects bad enums, drops unknown keys, merges partials', () => {
    const s = validateSettings({
      turnMode: 'smooth', snapAngleDeg: 33, smoothTurnDegPerSec: 999, heightOffset: -9, masterVolume: 7,
      vignette: 'nope', refreshRate: 90, haptics: NaN, seated: 'yes', bogus: 1,
    });
    expect(s.turnMode).toBe('smooth');
    expect(s.snapAngleDeg).toBe(45);
    expect(s.smoothTurnDegPerSec).toBe(180);
    expect(s.heightOffset).toBe(-0.5);
    expect(s.masterVolume).toBe(1);
    expect(s.vignette).toBe('medium');
    expect(s.refreshRate).toBe(90);
    expect(s.haptics).toBe(1);
    expect(s.seated).toBe(false);
    expect('bogus' in s).toBe(false);
    expect(s.version).toBe(1);
  });
  it('round-trips through a store', () => {
    const st = memStore();
    const s = { ...DEFAULT_SETTINGS, dominantHand: 'left' as const, snapAngleDeg: 30 as const, quality: 'quality' as const, mouseSensitivity: 2.5 };
    saveSettings(s, st);
    expect(st.data[SETTINGS_KEY]).toBeDefined();
    expect(loadSettings(st)).toEqual(s);
  });
  it('survives corrupt JSON and throwing stores', () => {
    expect(loadSettings(memStore({ [SETTINGS_KEY]: '{not json' }))).toEqual(DEFAULT_SETTINGS);
    const bad: KeyValueStore = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('quota'); } };
    expect(loadSettings(bad)).toEqual(DEFAULT_SETTINGS);
    expect(() => saveSettings(DEFAULT_SETTINGS, bad)).not.toThrow();
    expect(() => saveSettings(DEFAULT_SETTINGS, null)).not.toThrow();
  });
  it('snapBlink defaults on, validates as a boolean and round-trips', () => {
    expect(DEFAULT_SETTINGS.snapBlink).toBe(true);
    expect(validateSettings({ snapBlink: false }).snapBlink).toBe(false);
    expect(validateSettings({ snapBlink: 'no' }).snapBlink).toBe(true);
    const st = memStore();
    saveSettings({ ...DEFAULT_SETTINGS, snapBlink: false }, st);
    expect(loadSettings(st).snapBlink).toBe(false);
  });
  it('returns fresh objects (no shared mutable defaults)', () => {
    const a = validateSettings(undefined);
    a.seated = true;
    expect(validateSettings(undefined).seated).toBe(false);
  });
});

describe('match config', () => {
  it('defaults and clamping', () => {
    expect(validateMatchConfig({})).toEqual(DEFAULT_MATCH);
    const c = validateMatchConfig({ botCount: 99, difficulty: 'bogus' as never, fragLimit: 0, timeLimitMin: 0, dummies: 50, seed: -4 });
    expect(c.botCount).toBe(7);
    expect(c.difficulty).toBe('medium');
    expect(c.fragLimit).toBe(15);
    expect(c.dummies).toBe(0); // 1 player + 7 bots = full
    expect(c.seed).toBe(0);
    expect(validateMatchConfig({ botCount: 2, dummies: 50 }).dummies).toBe(5);
    expect(validateMatchConfig({ fragLimit: 0, timeLimitMin: 5 }).fragLimit).toBe(0);
  });
  it('last match round-trips and tolerates garbage', () => {
    const st = memStore();
    const c = validateMatchConfig({ mapId: 'spire', botCount: 6, difficulty: 'nightmare', fragLimit: 30, timeLimitMin: 0, seed: 12 });
    saveLastMatch(c, st);
    expect(st.data[LAST_MATCH_KEY]).toBeDefined();
    expect(loadLastMatch(st)).toEqual(c);
    expect(loadLastMatch(null)).toEqual(DEFAULT_MATCH);
    expect(loadLastMatch(memStore({ [LAST_MATCH_KEY]: '42' }))).toEqual(DEFAULT_MATCH);
    expect(loadLastMatch(memStore({ [LAST_MATCH_KEY]: '{' }))).toEqual(DEFAULT_MATCH);
  });
});

describe('weapon table', () => {
  it('is complete and consistent', () => {
    expect(Object.keys(WEAPONS).sort()).toEqual([...WEAPON_ORDER].sort());
    WEAPON_ORDER.forEach((id, i) => {
      const w = WEAPONS[id];
      expect(w.id).toBe(id);
      expect(w.slot).toBe(i + 1);
      expect(w.pierce).toBe(id === 'rail');
      if (w.kind === 'projectile') expect(w.projectileSpeed).toBeGreaterThan(0);
      else expect(w.range).toBeGreaterThan(0);
      expect(w.bot.minRange).toBeLessThanOrEqual(w.bot.idealRange);
      expect(w.bot.idealRange).toBeLessThanOrEqual(w.bot.maxRange);
    });
    expect(WEAPONS.shotgun.pellets).toBe(12);
    expect(WEAPONS.rocket.splashRadius).toBe(3.2);
    expect([...AUTO_SWITCH_PRIORITY].sort()).toEqual([...WEAPON_ORDER].sort());
  });
});
