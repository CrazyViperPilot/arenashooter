# Zufällige Powerups

- Branch: `claude/nifty-planck-wl3pke` · Basis: `584ae93` · Datum: 2026-12-24
- Status: bereit zur Integration

## Ziel
Seltene, zeitlich begrenzte Powerups (doppelter Schaden, unverwundbar, Lebensraub, endlos Munition). Immer höchstens eines in der Arena, an einem zufälligen Munitionsplatz. Nicht dazu: neue Plätze in den Maps, Änderungen an Waffen, Tempo-Boost (Komfort in VR).

## Geänderte Dateien
- Neu: `src/config/powerups.ts`, `src/sim/powerups.ts`, `src/render/{powerModels,PowerAura}.ts`, `src/ui/hud/power.ts`, Tests dazu
- `src/config/{pickups,match}.ts`, `src/sim/{Actor,damage,pickups,weapons,status,match}.ts`, `src/ai/goals.ts`
- `src/render/PickupViews.ts`, `src/render/effects/FxDirector.ts`, `src/audio/GameAudio.ts`, `src/xr/GameHaptics.ts`
- `src/ui/{Hud,Announcements}.ts`, `src/ui/hud/{icons,messages,layout}.ts`, `src/i18n/{de,pl}.ts`, `scripts/hud-screenshots.mjs`

## Änderungen an gemeinsam genutzten Dateien
- `src/core/types.ts`: `PowerKind`, `ItemKind`; `PickupKind` ist die Summe aus beiden
- `src/sim/World.ts`: `powerup`, ein Aufruf in `step()`, `PickupState.kind` ist nicht mehr `readonly`
- `src/sim/events.ts`: `powerupEnd`

## Ergebnis und Hinweise für andere
- Bericht: `docs/powerups/README.md`, Technik: `ARCHITECTURE.md` §4.9.
- `PickupState.kind` kann sich im Match ändern: nicht zwischenspeichern. Für alles, was eine Map setzen kann, `ITEM_KINDS` statt `PICKUPS` durchlaufen.
- `MatchConfig.powerups: false` schaltet sie ab. Nutzungstests neuer Arenen so laufen lassen (`runTournament(…, false)`).
- `MessageMeta.tint` färbt eine Meldung eigenständig ein.
- Kein neues Shader-Programm, ein Draw Call nur bei aktiver eigener Wirkung.

## Prüfungen
Code auf `ca79f33`: typecheck, `npm test` (1429 bestanden, 19 übersprungen wie vorher, in zwei Hälften), build, smoke, `test:lighting`, `smoke -- --firefight --perf`, Balance-Sweep (3/3), Dauerlauf (25/25, kein hängender Bot) → alle bestanden. Sweep, Dauerlauf und einfacher Smoke liefen vor der letzten Änderung (`Hud.ts`: leere Anzeige ausgeblendet), alles andere danach noch einmal.

## Offen
- Quest 3: siehe Bericht.

## Nachtrag: Bots an der Waffe (Auftrag des Eigentümers, 2026-12-24)
- `src/ai/BotBrain.ts`: Nimmt der Bot das Zielitem selbst, ist das Ziel erledigt. Test: `tests/ai/finishedGoal.test.ts`.
- Messung alt gegen neu, 256 Matches zu 120 s (alle Arenen, alle Stufen): Abschüsse je Minute 9,72 / 9,53, 16,21 / 16,14, 23,17 / 23,09, 30,98 / 30,95 (Leicht bis Nightmare), Waffenanteile höchstens 3 Punkte Unterschied. Aufenthalte über 3 s an einer Waffe, die der Bot schon hat: 24 → 0.
- `tests/maps/{archive,caldera}.usage.test.ts`: zwölf statt vier und sechs Matches, geforderte Häufigkeit je Match gleich. Drei Prüfungen fielen nach der Änderung durch, 48 Seeds alt gegen neu zeigen aber dieselbe Nutzung, und auch der alte Stand fällt in 4 von 24 Stichproben durch.
- Prüfungen auf `f8d3a4d`: typecheck, `npm test` (1430 bestanden, 19 übersprungen), build, smoke, Balance-Sweep (3/3), Dauerlauf (25/25, kein hängender Bot) → alle bestanden. Rendering unverändert, deshalb kein neuer Licht- und Performance-Lauf.
- Rest: Auf Leicht steht selten ein Bot einige Sekunden (SUNKEN ARCHIVE 5,8 s im Sweep). Das gab es vorher auch (7,3 s in 256 Matches).
