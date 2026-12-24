# Überlebensmodus

- Branch: `claude/peaceful-euler-pebyjk` · Basis: `898ca51` · Datum: 2026-12-24
- Status: in Arbeit

## Ziel
Neuer Spielmodus: ein Spieler gegen Wellen von Bots, in allen acht Arenen, Desktop und VR. Mit Leben, Sonderwellen, eigenem Ende, eigenen Bestwerten und Texten in drei Sprachen. Deathmatch und seine Balance bleiben bitgleich.

## Beanspruchte Dateien
- neu: `src/config/survival.ts`, `src/config/survivalRecords.ts`, `src/sim/survival.ts`, `src/ai/pressure.ts`, `src/ui/hud/survival.ts`, Tests dazu, `scripts/survival-*.mjs`, `docs/survival/`
- geändert: `src/config/{match,announcer,announcerLocales}.ts`, `src/sim/{match,status,spawns,damage,projectiles,Actor}.ts`, `src/ai/{BotBrain,BotManager,perception}.ts`, `src/ui/{MatchSetup,MatchRules,MainMenu,RecordsScreen,ResultsScreen,PauseMenu,Hud,Announcements,Scoreboard}.ts`, `src/ui/hud/*`, `src/i18n/{de,pl}.ts`, `src/audio/Announcer.ts`, `src/render/Bot*.ts`, `public/audio/announcer/`

## Änderungen an gemeinsam genutzten Dateien
- `src/app/{App,GameSession}.ts`, `src/debug/{debugHook,params}.ts`: Modus durchreichen, Anzeige und Ende
- `src/sim/{World,events}.ts`, `src/core/types.ts`: Zustand und Ereignisse der Wellen, nur Ergänzungen

## Ergebnis und Hinweise für andere
folgt

## Prüfungen
folgt

## Offen
folgt
