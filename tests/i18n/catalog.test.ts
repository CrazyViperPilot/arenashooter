// The catalogues themselves: complete, consistent, drawable, and with a clip for every spoken line.
import { afterEach, describe, expect, it } from 'vitest';
import { ANNOUNCER_LINE_IDS, ANNOUNCER_LINES } from '../../src/config/announcer';
import { announcerFile, announcerVoice } from '../../src/config/announcerLocales';
import { detectLanguage, LANGUAGE_NAME, LANGUAGES } from '../../src/config/language';
import { MODE_IDS } from '../../src/config/survival';
import { DE } from '../../src/i18n/de';
import { decimal, formatMessage, pluralForm, setLanguage, t, tr } from '../../src/i18n/i18n';
import { PL } from '../../src/i18n/pl';
import { MAPS } from '../../src/maps/registry';
import { ruleOptions, RULE_KEYS } from '../../src/ui/MatchSetup';
import { SETTINGS_ROWS, SETTINGS_TABS } from '../../src/ui/SettingsMenu';
import { ordinal } from '../../src/ui/hud/model';
import { hasGlyphs } from '../../src/ui/hud/type';
import { TIPS, TIPS_CAMPAIGN, TIPS_CLIMB, TIPS_DESKTOP, tipFor, TIPS_SURVIVAL, TIPS_VR } from '../../src/ui/menu/tips';

// Files via Vite (no Node typings needed), keys relative to this file.
const CLIPS = Object.keys(import.meta.glob('../../public/audio/announcer/**/*.ogg')).map((k) => k.replace('../../public/', ''));
const PAGE = Object.values(import.meta.glob('../../index.html', { query: '?raw', import: 'default', eager: true }))[0] as string;
const CODE = Object.entries(import.meta.glob('../../src/**/*.ts', { query: '?raw', import: 'default', eager: true })).filter(([k]) => !/i18n\/(de|pl)\.ts$/.test(k)).map(([, v]) => v as string).join('\n');
const CATALOGS = { de: DE as Readonly<Record<string, string>>, pl: PL as Readonly<Record<string, string>> };
const KEYS = Object.keys(DE);
afterEach(() => setLanguage('en'));

describe('catalogues', () => {
  it('hold the same texts, none of them empty', () => {
    expect(Object.keys(PL).sort()).toEqual([...KEYS].sort());
    for (const [lang, table] of Object.entries(CATALOGS)) for (const k of KEYS) expect(table[k]!.trim(), `${lang}: ${k}`).not.toBe('');
  });

  it('keep every placeholder of the English text in every plural form', () => {
    const names = (s: string): string[] => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!))].sort();
    for (const [lang, table] of Object.entries(CATALOGS)) for (const k of KEYS) {
      for (const form of table[k]!.split('|')) expect(names(form), `${lang}: ${k}`).toEqual(names(k));
      if (table[k]!.includes('|')) expect(table[k]!.split('|'), `${lang}: ${k}`).toHaveLength(lang === 'pl' ? 3 : 2);
    }
  });

  it('are drawable with the typeface of the game, capitals and small letters', () => {
    const pageOnly = (k: string): boolean => /…|chrome:|\{reason\}/.test(k); // DOM texts before the game runs
    for (const [lang, table] of Object.entries(CATALOGS)) for (const k of KEYS) {
      if (pageOnly(k)) continue;
      const text = table[k]!.replace(/\{\w+\}|\|/g, '');
      expect(hasGlyphs(text), `${lang}: ${table[k]}`).toBe(true);
    }
    for (const l of LANGUAGES) for (const id of ANNOUNCER_LINE_IDS) expect(hasGlyphs(announcerVoice(l, id).text), `${l} ${id}`).toBe(true);
  });

  it('cover the texts that are data: arenas, options, tips', () => {
    const known = (s: string, what: string): void => { if (/[A-Za-z]{2,}/.test(s)) expect(KEYS, what).toContain(s); };
    for (const m of Object.values(MAPS)) known(m.description, m.id);
    for (const row of RULE_KEYS) for (const o of ruleOptions(row, false)) known(o.text, row);
    for (const tab of SETTINGS_TABS) for (const row of SETTINGS_ROWS[tab]) if (row.kind === 'choice') for (const o of row.options) if (!/Hz$/.test(o.text)) known(o.text, row.key);
    const english = [...TIPS, ...TIPS_SURVIVAL, ...TIPS_CLIMB, ...TIPS_CAMPAIGN, ...TIPS_VR, ...TIPS_DESKTOP];
    for (const l of ['de', 'pl'] as const) {
      setLanguage(l);
      for (const mode of MODE_IDS) for (const vr of [false, true]) for (let i = 0; i < TIPS_SURVIVAL.length + 2; i++) {
        const tip = tipFor(vr, i, mode);
        expect(english).not.toContain(tip);
        expect(tip).not.toMatch(/[{}|]/);
      }
    }
  });

  it('hold nothing the game no longer says', () => {
    const quoted = (k: string): string[] => [`'${k.replace(/'/g, "\\'")}'`, `"${k}"`, '`' + k + '`'];
    expect(KEYS.filter((k) => !quoted(k).some((q) => CODE.includes(q)))).toEqual([]);
  });
});

describe('lookup', () => {
  it('English is the text itself, the others come from their table', () => {
    expect(t('BACK')).toBe('BACK');
    setLanguage('de');
    expect(t('BACK')).toBe('ZURÜCK');
    expect(tr('no such text')).toBe('no such text');
    setLanguage('pl');
    expect(t('BACK')).toBe(PL['BACK']);
  });

  it('plural forms', () => {
    expect([0, 1, 2, 5].map((n) => pluralForm('en', n))).toEqual([1, 0, 1, 1]);
    expect([0, 1, 2].map((n) => pluralForm('de', n))).toEqual([1, 0, 1]);
    expect([0, 1, 2, 4, 5, 11, 12, 14, 21, 22, 25, 102, 112].map((n) => pluralForm('pl', n))).toEqual([2, 0, 1, 1, 2, 2, 2, 2, 2, 1, 2, 1, 2]);
    expect(formatMessage('{n} frag|{n} frags', { n: 1 }, 'en')).toBe('1 frag');
    expect(formatMessage('{n} frag|{n} frags', { n: -1 }, 'en')).toBe('-1 frag');
    setLanguage('pl');
    expect([1, 3, 7].map((n) => t('{n} bot|{n} bots', { n }))).toEqual(['1 bot', '3 boty', '7 botów']);
  });

  it('numbers and places', () => {
    expect([decimal(1.25, 2), ordinal(1), ordinal(12)]).toEqual(['1.25', '1ST', '12TH']);
    setLanguage('de');
    expect([decimal(1.25, 2), ordinal(1), ordinal(12)]).toEqual(['1,25', '1.', '12.']);
  });

  it('a first start follows the browser', () => {
    expect(detectLanguage(['de-AT', 'en'])).toBe('de');
    expect(detectLanguage(['fr-FR', 'pl', 'de'])).toBe('pl');
    expect(detectLanguage(['fr'])).toBe('en');
    expect(detectLanguage([])).toBe('en');
    expect(LANGUAGE_NAME).toEqual({ en: 'English', de: 'Deutsch', pl: 'Polski' });
  });

  it('the page before the game script knows the same languages', () => {
    for (const l of LANGUAGES) expect(PAGE).toMatch(new RegExp(`^\\s+${l}: \\['`, 'm'));
  });
});

describe('announcer clips', () => {
  it('exist for every line in every language, nothing else lies beside them', () => {
    const wanted = LANGUAGES.flatMap((l) => ANNOUNCER_LINE_IDS.map((id) => announcerFile(l, id)));
    expect([...CLIPS].sort()).toEqual([...wanted].sort());
  });

  it('every clip has a trim between 0 and 4 dB, English keeps its own table', () => {
    for (const l of LANGUAGES) for (const id of ANNOUNCER_LINE_IDS) {
      const { gainDb } = announcerVoice(l, id);
      expect(gainDb, `${l} ${id}`).toBeGreaterThanOrEqual(0);
      expect(gainDb, `${l} ${id}`).toBeLessThanOrEqual(4);
    }
    expect(announcerVoice('en', 'victory')).toBe(ANNOUNCER_LINES.victory);
    expect(announcerFile('en', 'victory')).toBe(ANNOUNCER_LINES.victory.file);
  });
});
