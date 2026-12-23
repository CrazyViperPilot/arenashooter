// Languages of the game: ids, own names and the choice for a first start. Texts: `src/i18n`. Pure, Node-safe.

export const LANGUAGES = ['en', 'de', 'pl'] as const;
export type Language = (typeof LANGUAGES)[number];

/** Every language under its own name: whoever cannot read the current one still finds theirs. Never translate these. */
export const LANGUAGE_NAME: Readonly<Record<Language, string>> = { en: 'English', de: 'Deutsch', pl: 'Polski' };

export function isLanguage(v: unknown): v is Language {
  return (LANGUAGES as readonly unknown[]).includes(v);
}

/** First supported language of a preference list such as `navigator.languages` ("de-AT" counts as German). */
export function detectLanguage(preferred: readonly string[]): Language {
  for (const p of preferred) {
    const id = p.toLowerCase().split('-')[0];
    if (isLanguage(id)) return id;
  }
  return 'en';
}
