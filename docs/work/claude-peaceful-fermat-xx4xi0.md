# Arena 11: SPELLWICK HALL

- Branch: `claude/peaceful-fermat-xx4xi0` · Basis: `07b9e84` · Datum: 2026-12-31
- Status: in Arbeit

## Ziel
Eine elfte Deathmatch-Arena: eine Zauberschule in einer alten Burg bei Nacht, vom Eigentümer gewünscht („inspiriert von Hogwarts, kein Copyright-Verstoß“). Großer Saal unter offenem Sternenhimmel mit schwebenden Kerzen, Treppentürme, Kesselkeller. Eigene Namen, Wappen, Farben und Klänge, nichts aus bestehenden Werken. Der Eigentümer hat die Integration in `main` beauftragt. Nicht dazu gehören: Kampagne (behält acht Kapitel), Spiellogik, Balance, andere Arenen.

## Beanspruchte Dateien
- neu: `src/maps/academy.ts`, `src/maps/builders/academy*.ts`, `src/audio/synth/academy.ts`, `tests/maps/academy*.test.ts`, `docs/spellwick-hall/`, `public/previews/academy.jpg`
- geändert: `src/ui/ArenaSelect.ts`, `src/ui/RecordsScreen.ts` (das Menü war mit zehn Arenen voll)

## Änderungen an gemeinsam genutzten Dateien
- `src/core/types.ts`, `src/maps/registry.ts`, `src/maps/builders/{geometry,bake,steelwork}.ts`, `src/render/{themes,materials,Sky,environment,JumpPadViews}.ts`, `src/config/botNames.ts`, `src/audio/*`, `src/i18n/{de,pl}.ts`, `src/ui/menu/arenaInfo.ts`: je ein zusätzlicher Eintrag für die Arena
- Kartenlisten in `scripts/` und `tests/`

## Ergebnis und Hinweise für andere
folgt

## Prüfungen
Ausgangslage auf `07b9e84`: Typecheck grün, 1.747 Tests grün (24 übersprungen).

## Offen
folgt
