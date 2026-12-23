# Sprachen: Englisch, Deutsch, Polnisch

- Branch: `claude/loving-goodall-zsq8jz` · Basis: `750af39` · Datum: 2026-12-23
- Status: in Arbeit

## Ziel
Alle Texte und der Ansager auf Deutsch und Polnisch. Der Sprachwechsel ist aus jedem Menü und vom Titelbild aus ein einziger Klick auf einen Knopf mit Flagge und Eigenname der Sprache, damit niemand in einer fremden Sprache festsitzt. Nicht dazu gehören: Namen von Arenen, Waffen und Bots, Debug-Anzeigen, neue Sprecherstimmen.

## Beanspruchte Dateien
- `src/i18n/*` (neu), `src/ui/menu/languages.ts` (neu)
- `src/ui/**`: nur die Stellen, an denen Text gezeichnet wird; `src/ui/hud/type*.ts` (Umlaute, polnische Zeichen)
- `src/config/announcer.ts`, `src/audio/Announcer.ts`, `src/app/AppAudio.ts`, `scripts/gen-announcer.mjs`, `public/audio/announcer/{de,pl}/*` (neu)
- `src/main.ts`, `src/debug/params.ts`, `src/app/ControllerNotice.ts`, `tests/{ui,audio,config,i18n}`

## Änderungen an gemeinsam genutzten Dateien
- `src/config/settings.ts`: Feld `language` (additiv)
- `src/app/App.ts`, `src/app/GameSession.ts`: Sprache anwenden, Texte übersetzen
- `scripts/menu-screenshots.mjs` (`--lang`), `scripts/menu-flow.mjs` (Sprachwechsel in jedem Menü), `index.html` (Starttexte)
