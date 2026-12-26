import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS, LAST_MATCH_KEY, defaultSettings, SETTINGS_KEY, loadLastMatch, loadSettings, saveLastMatch, saveSettings, validateSettings,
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

describe('language of a first start', () => {
  const stored = (o: object): KeyValueStore => memStore({ [SETTINGS_KEY]: JSON.stringify(o) });
  it('settings without a language take the given one and keep the rest', () => {
    expect(loadSettings(memStore(), 'pl').language).toBe('pl');
    expect(loadSettings(null, 'de').language).toBe('de');
    expect(loadSettings(stored({ seated: true }), 'de')).toMatchObject({ language: 'de', seated: true });
    expect(loadSettings(stored({ language: 'fr' }), 'de').language).toBe('de');
  });
  it('a stored language wins', () => {
    expect(loadSettings(stored({ language: 'pl' }), 'de').language).toBe('pl');
    expect(loadSettings(stored({ language: 'en' }), 'de').language).toBe('en');
  });
});

describe('settings persistence (T5.3)', () => {
  /** A non-default value for EVERY key: a new setting without an entry here fails the first test. */
  const ALT: Record<string, unknown> = {
    language: 'pl', dominantHand: 'left', jumpButton: 'offhandTrigger', turnMode: 'smooth', snapAngleDeg: 90, snapBlink: false, smoothTurnDegPerSec: 75,
    moveDirection: 'head', vignette: 'high', seated: true, heightOffset: 0.35, knockback: 'full', reticle: 'dotBeam',
    autoSwitch: 'never', quality: 'quality', refreshRate: 90, masterVolume: 0.3, sfxVolume: 0.4, announcerVolume: 0.5,
    ambienceVolume: 0.1, subtitles: false, botPalette: 'colorblind', haptics: 0.25, mouseSensitivity: 3.5, invertY: true, showStats: true, christmas: true,
    hudScale: 1.2, hudContrast: 'high', reducedMotion: true, reticleStyle: 'dot',
  };

  it('has a test value for every setting, different from the default', () => {
    const keys = Object.keys(DEFAULT_SETTINGS).filter((k) => k !== 'version').sort();
    expect(Object.keys(ALT).sort()).toEqual(keys);
    for (const k of keys) expect(ALT[k], k).not.toEqual((DEFAULT_SETTINGS as unknown as Record<string, unknown>)[k]);
  });

  it('every setting survives validate -> save -> load on its own and all together', () => {
    for (const k of Object.keys(ALT)) {
      const st = memStore();
      const s = validateSettings({ ...DEFAULT_SETTINGS, [k]: ALT[k] });
      expect((s as unknown as Record<string, unknown>)[k], `${k} accepted`).toEqual(ALT[k]);
      saveSettings(s, st);
      expect((loadSettings(st) as unknown as Record<string, unknown>)[k], `${k} persisted`).toEqual(ALT[k]);
    }
    const st = memStore();
    const all = validateSettings(ALT);
    saveSettings(all, st);
    expect(loadSettings(st)).toEqual(all);
    expect(JSON.parse(st.data[SETTINGS_KEY]!)).toEqual(all);
  });

  it('settings stored by an older build (missing keys) load with defaults for the new ones', () => {
    const old = { version: 1, dominantHand: 'left', turnMode: 'smooth', quality: 'performance' };
    const s = loadSettings(memStore({ [SETTINGS_KEY]: JSON.stringify(old) }));
    expect(s.dominantHand).toBe('left');
    expect(s.jumpButton).toBe('primary');
    expect(s.turnMode).toBe('smooth');
    expect(s.quality).toBe('performance');
    expect(s.botPalette).toBe('standard');
    expect(s.subtitles).toBe(true);
    expect(s.snapBlink).toBe(true);
  });

  it('jumpButton accepts primary, offhandTrigger and dominantGrip; invalid values fall back to primary', () => {
    expect(validateSettings({ jumpButton: 'primary' }).jumpButton).toBe('primary');
    expect(validateSettings({ jumpButton: 'offhandTrigger' }).jumpButton).toBe('offhandTrigger');
    expect(validateSettings({ jumpButton: 'dominantGrip' }).jumpButton).toBe('dominantGrip');
    expect(validateSettings({ jumpButton: 'stick' }).jumpButton).toBe('primary');
  });

  it('moveDirection is stick, head or headFixed; the former off-hand-controller value falls back to stick', () => {
    expect(validateSettings({ moveDirection: 'headFixed' }).moveDirection).toBe('headFixed');
    expect(validateSettings({ moveDirection: 'head' }).moveDirection).toBe('head');
    expect(validateSettings({ moveDirection: 'stick' }).moveDirection).toBe('stick');
    expect(validateSettings({ moveDirection: 'controller' }).moveDirection).toBe('stick');
  });

  it('botPalette accepts only the two palettes', () => {
    expect(validateSettings({ botPalette: 'colorblind' }).botPalette).toBe('colorblind');
    expect(validateSettings({ botPalette: 'neon' }).botPalette).toBe('standard');
    expect(validateSettings({ botPalette: 3 }).botPalette).toBe('standard');
  });

  it('defaultSettings() is a fresh copy of the defaults', () => {
    const d = defaultSettings();
    expect(d).toEqual(DEFAULT_SETTINGS);
    d.seated = true;
    expect(defaultSettings().seated).toBe(false);
    expect(DEFAULT_SETTINGS.seated).toBe(false);
  });

  it('the last match config persists every field', () => {
    const st = memStore();
    const c = validateMatchConfig({
      mapId: 'reactor', mode: 'survival', lives: 7, chapter: 3, clock: false, botCount: 6, difficulty: 'hard', variant: 'lowGravity', fragLimit: 20, timeLimitMin: 5, moveSpeed: 'fast',
      seed: 987654, playerKnockbackScale: 1, spectate: true, dummies: 2, powerups: false, enemies: false,
    });
    for (const k of Object.keys(DEFAULT_MATCH) as (keyof typeof DEFAULT_MATCH)[]) expect(c[k], k).not.toEqual(DEFAULT_MATCH[k]);
    saveLastMatch(c, st);
    expect(loadLastMatch(st)).toEqual(c);
    expect(JSON.parse(st.data[LAST_MATCH_KEY]!)).toEqual(c);
  });

  it('HUD accessibility settings: defaults, clamping, garbage', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({ hudScale: 1, hudContrast: 'standard', reducedMotion: false, reticleStyle: 'weapon' });
    const load = (o: object) => loadSettings(memStore({ [SETTINGS_KEY]: JSON.stringify(o) }));
    expect(load({ hudScale: 9 }).hudScale).toBe(1.3);
    expect(load({ hudScale: 0 }).hudScale).toBe(0.8);
    expect(load({ hudContrast: 'neon', reticleStyle: 7, reducedMotion: 'yes' })).toMatchObject({ hudContrast: 'standard', reticleStyle: 'weapon', reducedMotion: false });
    expect(load({ hudContrast: 'high', reticleStyle: 'dot', reducedMotion: true })).toMatchObject({ hudContrast: 'high', reticleStyle: 'dot', reducedMotion: true });
  });

  it('settings and last match use separate keys and do not clobber each other', () => {
    const st = memStore();
    saveSettings({ ...DEFAULT_SETTINGS, dominantHand: 'left' }, st);
    saveLastMatch(validateMatchConfig({ mapId: 'spire' }), st);
    expect(loadSettings(st).dominantHand).toBe('left');
    expect(loadLastMatch(st).mapId).toBe('spire');
    expect(SETTINGS_KEY).not.toBe(LAST_MATCH_KEY);
  });
});

describe('match config', () => {
  it('defaults and clamping', () => {
    expect(validateMatchConfig({})).toEqual(DEFAULT_MATCH);
    const c = validateMatchConfig({ botCount: 99, difficulty: 'bogus' as never, fragLimit: 0, timeLimitMin: 0, dummies: 50, seed: -4 });
    expect(c.botCount).toBe(10);
    expect(c.difficulty).toBe('medium');
    expect(c.fragLimit).toBe(15);
    expect(c.dummies).toBe(0); // 1 player + 10 bots = full
    expect(c.seed).toBe(0);
    expect(validateMatchConfig({ botCount: 2, dummies: 50 }).dummies).toBe(8);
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
