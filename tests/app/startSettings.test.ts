import { describe, expect, it } from 'vitest';
import { startSettings } from '../../src/app/startSettings';
import { SETTINGS_KEY, type KeyValueStore } from '../../src/config/settings';
import { parseParams } from '../../src/debug/params';

const store = (o: object | null): KeyValueStore => ({ getItem: (k) => (k === SETTINGS_KEY && o !== null ? JSON.stringify(o) : null), setItem: () => {} });
const language = (search: string, o: object | null, preferred: string[]): string => startSettings(parseParams(search), store(o), preferred).language;

describe('language at the start', () => {
  it('address, then stored choice, then browser', () => {
    expect(language('?lang=pl', { language: 'de' }, ['en-US'])).toBe('pl');
    expect(language('', { language: 'de' }, ['pl-PL'])).toBe('de');
    expect(language('', { seated: true }, ['pl-PL'])).toBe('pl');
    expect(language('', null, ['fr-FR'])).toBe('en');
    expect(language('?lang=fr', null, ['de'])).toBe('de');
  });
  it('scripts start in English on every machine', () => {
    expect(language('?autotest=1', null, ['de-DE'])).toBe('en');
    expect(language('?autotest=1&lang=de', null, ['pl'])).toBe('de');
  });
});
