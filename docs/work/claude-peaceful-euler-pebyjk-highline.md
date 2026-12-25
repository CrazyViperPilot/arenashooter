# HIGHLINE: Höhenparcours ohne Gegner

- Branch: `claude/peaceful-euler-pebyjk`, Basis `41472c9`
- Status: in Arbeit
- Auftrag (2026-12-25): „bau den Turm, erstmal ohne Gegner“. Ein Ort nur für die Höhe, spannend mit Höhenangst, nicht zu schwer.

## Ziel

Neuer Modus `climb` auf einer eigenen Karte `highline`: ein Hochhaus im Rohbau über der Stadt. Start auf einer Terrasse, außen hinauf
über Treppen, Balken, Glasböden, Nachbardächer, Bauaufzug und Kran, zum Schluss ein gebremster Sprung zurück auf die Terrasse.
Uhr mit Medaillen und Geist des besten Laufs, oder ohne Uhr. Zielscheiben geben Zeit gut. Ein Sturz kostet Sekunden, kein Leben.

## Dateien

- Neu: `src/config/climb.ts`, `src/config/climbRecords.ts`, `src/sim/{climb,lifts}.ts`, `src/maps/highline.ts`, `src/maps/builders/highline*.ts`,
  `src/render/{SkylineView,LiftView,GhostView,CourseView}.ts`, `src/ui/ClimbResults.ts`, `src/ui/hud/climb.ts`, `tests/climb/*`, `docs/highline/`
- Geteilt, nur additiv: `core/types.ts`, `config/{match,survival}.ts`, `maps/{MapDef,registry}.ts`, `sim/{World,events,status,weapons}.ts`,
  `render/{themes,Sky}.ts`, `app/{App,GameSession}.ts`, `debug/{params,debugHook}.ts`, Menü, HUD, Audio, `i18n/{de,pl}.ts`

## Unverändert

Deathmatch, Überleben, Balance, die acht Arenen und Bots.
