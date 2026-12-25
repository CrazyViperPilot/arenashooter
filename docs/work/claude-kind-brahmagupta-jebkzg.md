# Singleplayer-Kampagne mit Endgegner

- Branch: `claude/kind-brahmagupta-jebkzg` · Basis: `31a9467` · Datum: 2026-12-25
- Status: in Arbeit

## Ziel
Ein vierter Modus: acht Kapitel in fester Reihenfolge auf den vorhandenen Arenen, mit einer Geschichte (Roboter unter dem KI-Netz HALCYON räumen Menschen als Störfaktoren weg) und einem Endgegner im Vulkan. Arenen, Deathmatch, Überleben und Klettern bleiben unverändert.

## Beanspruchte Dateien
- neu: `src/config/campaign*.ts`, `src/sim/{campaign,boss}.ts`, `src/render/BossView.ts`, `src/ui/campaign/*`, `scripts/campaign-*.mjs`, `tests/campaign/*`, `docs/campaign/*`
- geändert: `src/config/{survival,match}.ts`, `src/sim/{survival,World,Actor,events,match}.ts`, `src/ai/*` (nur wo der Modus abgefragt wird), `src/ui/{MainMenu,MatchSetup,MatchRules,RecordsScreen,LoadingScreen,PauseMenu,Announcements}.ts`, `src/ui/hud/*`, `src/i18n/{de,pl}.ts`, `src/audio/Announcer.ts`

## Änderungen an gemeinsam genutzten Dateien
- `src/app/App.ts`, `src/app/GameSession.ts`, `src/debug/{debugHook,params}.ts`: Modus einhängen
- `src/sim/World.ts`, `src/sim/events.ts`, `src/config/match.ts`: neuer Zustand, neue Ereignisse, Feld `chapter`

## Prüfungen
Ausgangslage auf `31a9467`: `npm run typecheck` grün, `npm test` 1583 grün, 20 übersprungen.

## Offen
Alles.
