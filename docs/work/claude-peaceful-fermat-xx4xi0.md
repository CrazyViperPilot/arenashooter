# Arena 11: SPELLWICK HALL

- Branch: `claude/peaceful-fermat-xx4xi0` · Basis: `07b9e84` · Datum: 2026-12-31
- Status: abgeschlossen (2027-01-01)

## Ziel
Eine elfte Deathmatch-Arena: eine Zauberschule in einer alten Burg bei Nacht, vom Eigentümer gewünscht („inspiriert von Hogwarts, kein Copyright-Verstoß“). Großer Saal unter offenem Sternenhimmel mit schwebenden Kerzen, Treppentürme, Kesselkeller. Eigene Namen, Wappen, Farben und Klänge, nichts aus bestehenden Werken. Der Eigentümer hat die Integration in `main` beauftragt. Nicht dazu gehören: Kampagne (behält acht Kapitel), Spiellogik, Balance, andere Arenen.

## Beanspruchte Dateien
- neu: `src/maps/academy.ts`, `src/maps/builders/academy*.ts`, `src/audio/synth/academy.ts`, `tests/maps/academy*.test.ts`, `docs/spellwick-hall/`, `public/previews/academy.jpg`
- geändert: `src/ui/ArenaSelect.ts`, `src/ui/RecordsScreen.ts` (das Menü war mit zehn Arenen voll)

## Änderungen an gemeinsam genutzten Dateien
- `src/core/types.ts`, `src/maps/registry.ts`, `src/maps/builders/{geometry,bake,steelwork}.ts`, `src/render/{themes,materials,Sky,environment,JumpPadViews}.ts`, `src/config/botNames.ts`, `src/audio/*`, `src/i18n/{de,pl}.ts`, `src/ui/menu/arenaInfo.ts`: je ein zusätzlicher Eintrag für die Arena
- Kartenlisten in `scripts/` und `tests/`

## Ergebnis und Hinweise für andere
Die Arena ist fertig, Bericht: [`docs/spellwick-hall/README.md`](../spellwick-hall/README.md).

- `environment.ts` reicht `moon` aus dem Theme jetzt an den Himmel weiter. Nur diese Arena setzt das neue Feld. Geometrie und gebackenes Licht der alten Arenen sind bitgleich.
- Das Arenamenü hat sechs Karten je Reihe, also Platz für eine zwölfte Arena. Die Tabelle der Bestwerte ist mit elf Zeilen voll.
- `bake.test.ts`: Die Prüfung der Flächenausblendung läuft je Arena als eigener Test.
- Schwebende Kerzen nutzen `levelSpin`: eine Kerze je Zelle von 1 m, kein anderes `trim` in den bewegten Höhen.

## Prüfungen
Ausgangslage auf `07b9e84`: Typecheck grün, 1.747 Tests grün (24 übersprungen). Endstand: 1.809 Tests grün (26 übersprungen). Alle weiteren Prüfungen stehen im Bericht, Abschnitt 9.

## Offen
Siehe Bericht, Abschnitt 10. Auf einer Quest 3 wurde nichts geprüft.
