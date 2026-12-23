// Settings at the start of the page: the stored ones, and the language of a player who has never chosen one.
import { detectLanguage } from '../config/language';
import { loadSettings, type KeyValueStore, type Settings } from '../config/settings';
import type { Params } from '../debug/params';

/** Null when the browser refuses storage, and for scripts (`?autotest=1`), which always start from the defaults. */
export function settingsStore(params: Params): KeyValueStore | null {
  if (params.autotest) return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** `?lang` counts before the stored language, and that before the languages of the browser. */
export function startSettings(params: Params, store: KeyValueStore | null, preferred: readonly string[] = navigator.languages): Settings {
  const s = loadSettings(store, params.autotest ? 'en' : detectLanguage(preferred));
  return params.lang === null ? s : { ...s, language: params.lang };
}
