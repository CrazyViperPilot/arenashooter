# HIGHLINE: Höhenparcours ohne Gegner

- Branch: `claude/peaceful-euler-pebyjk`, Basis `41472c9`
- Status: fertig, am 2026-12-25 im Auftrag des Eigentümers in `main` übernommen. Bericht: `docs/highline/README.md`
- Auftrag (2026-12-25): „bau den Turm, erstmal ohne Gegner“. Ein Ort nur für die Höhe, spannend mit Höhenangst, nicht zu schwer.

## Ziel

Neuer Modus `climb` auf einer eigenen Karte `highline`: ein Hochhaus im Rohbau über der Stadt. Start auf einer Terrasse, außen hinauf
über Treppen, Balken, Glasböden, Nachbardächer, Bauaufzug und Kran, zum Schluss ein gebremster Sprung zurück auf die Terrasse.
Uhr mit Medaillen und Geist des besten Laufs, oder ohne Uhr. Zielscheiben geben Zeit gut. Ein Sturz kostet Sekunden, kein Leben.

## Dateien

- Neu: `src/config/climb.ts`, `src/config/climbRecords.ts`, `src/sim/{climb,lifts}.ts`, `src/maps/highline.ts`, `src/maps/builders/highline*.ts`,
  `src/config/ghost.ts`, `src/render/course/{SkylineView,CourseView}.ts`, `scripts/highline-{screenshots,perf}.mjs`, `src/ui/ClimbResults.ts`, `src/ui/hud/climb.ts`, `tests/climb/*`, `docs/highline/`
- Geteilt, nur additiv: `core/types.ts`, `config/{match,survival}.ts`, `maps/{MapDef,registry}.ts`, `sim/{World,events,status,weapons}.ts`,
  `render/{themes,Sky}.ts`, `app/{App,GameSession}.ts`, `debug/{params,debugHook}.ts`, Menü, HUD, Audio, `i18n/{de,pl}.ts`

## Unverändert

Deathmatch, Überleben, Balance, die acht Arenen und Bots.

## Erkenntnisse

- Ein über das Dreieck interpolierter Wert ist nicht exakt konstant. Geht er in eine Hash-Funktion, flackern die Fenster: vorher runden.
- Ein neues Material kostet kein Shader-Programm, wenn Nebel, Tonwertkurve, Seiten und Normalen mit einem vorhandenen übereinstimmen.
- Der Modus steht auf der Startseite statt in den Spielregeln. Skripte, die ihn wählen, klicken `mode:<id>` dort.
- `gl.finish` reicht im Software-Renderer nicht zum Messen, erst `readPixels` wartet auf das Bild.
