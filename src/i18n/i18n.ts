// Translation of every text the player reads. The English text is the key, so the code stays readable and English needs no
// table. `MessageKey` comes from the German table: a text without a translation is a type error, and `pl.ts` must hold the
// same keys. Texts are looked up while drawing, so a change of language only needs a redraw.
//
//   t('BACK')   t('{n} bot|{n} bots', { n })   tr(map.description) for texts that are data
import type { Language } from '../config/language';
import { DE } from './de';
import { PL } from './pl';

export type MessageKey = keyof typeof DE;
export type MessageParams = Readonly<Record<string, string | number>>;

const TABLES: Readonly<Record<Language, Readonly<Record<string, string>> | null>> = { en: null, de: DE, pl: PL };

let current: Language = 'en';

export function setLanguage(language: Language): void {
  current = language;
}

export function getLanguage(): Language {
  return current;
}

/** Index of the plural form: one | other, in Polish one | few | many (1 bot, 2 boty, 5 botów, 12 botów, 22 boty). */
export function pluralForm(language: Language, n: number): number {
  const v = Math.abs(n);
  if (v === 1) return 0;
  if (language !== 'pl') return 1;
  return v % 10 >= 2 && v % 10 <= 4 && (v % 100 < 12 || v % 100 > 14) ? 1 : 2;
}

/** Picks the plural form by `params.n` and fills in `{name}` placeholders. */
export function formatMessage(text: string, params: MessageParams, language: Language = current): string {
  let s = text;
  if (typeof params['n'] === 'number' && s.includes('|')) {
    const forms = s.split('|');
    s = forms[Math.min(forms.length - 1, pluralForm(language, params['n']))]!;
  }
  return s.replace(/\{(\w+)\}/g, (all, name: string) => String(params[name] ?? all));
}

/** Translation of a text that is data (arena descriptions, option cells with numbers): unknown texts stay as they are. */
export function tr(text: string, params?: MessageParams): string {
  const s = TABLES[current]?.[text] ?? text;
  return params === undefined ? s : formatMessage(s, params);
}

export function t(text: MessageKey, params?: MessageParams): string {
  return tr(text, params);
}

/** A number with fixed decimals; German and Polish write a comma. */
export function decimal(v: number, digits: number): string {
  const s = v.toFixed(digits);
  return current === 'en' ? s : s.replace('.', ',');
}
