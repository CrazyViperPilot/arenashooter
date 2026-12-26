# Singleplayer-Kampagne mit Endgegner

- Branch: `claude/kind-brahmagupta-jebkzg` · Basis: `31a9467` · Datum: 2026-12-25
- Status: bereit zur Integration

## Ziel
Ein vierter Modus: acht Kapitel in fester Reihenfolge auf den vorhandenen Arenen, mit einer Geschichte (Roboter unter dem KI-Netz HALCYON räumen Menschen als Störfaktoren weg) und einem Endgegner im Vulkan. Arenen, Deathmatch, Überleben und Klettern bleiben unverändert.

## Beanspruchte Dateien
- neu: `src/config/campaign*.ts`, `src/sim/{campaign,core}.ts`, `src/render/BossView.ts`, `src/ui/{ChapterSelect,Briefing,CampaignResults,RadioPanel}.ts`, `src/app/Campaign*.ts`, `src/audio/Radio.ts`, `src/config/radio.ts`, `src/i18n/story.ts`, `public/audio/radio/*`, `scripts/campaign-*.mjs`, `tests/campaign/*`, `docs/campaign/*`
- geändert: `src/config/{survival,match}.ts`, `src/sim/{survival,World,Actor,events,match}.ts`, `src/ai/*` (nur wo der Modus abgefragt wird), `src/ui/{MainMenu,MatchSetup,MatchRules,RecordsScreen,LoadingScreen,PauseMenu,Announcements}.ts`, `src/ui/hud/*`, `src/i18n/{de,pl}.ts`, `src/audio/Announcer.ts`

## Änderungen an gemeinsam genutzten Dateien
- `src/app/App.ts`, `src/app/GameSession.ts`, `src/debug/{debugHook,params}.ts`: Modus einhängen
- `src/sim/World.ts`, `src/sim/events.ts`, `src/config/match.ts`: neuer Zustand, neue Ereignisse, Feld `chapter`

- `src/config/botNames.ts`: Bot „Halcyon“ heißt jetzt „Alder“, der Name gehört der KI
- `src/ui/EnemyLocator.ts`: Pfeil läuft am PC oben flacher und liegt nicht mehr auf den Meldungen

## Ergebnis
Acht Kapitel, Kommandanten, der Kern als Endgegner, Funk in drei Sprachen, Briefing, Fortschritt. Bericht mit Bildern: `docs/campaign/README.md`, Aufbau: ARCHITECTURE §4.9d und §10.5.

## Prüfungen
Ausgangslage auf `31a9467`: `npm run typecheck` grün, `npm test` 1583 grün, 20 übersprungen. Danach 1626 grün, 20 übersprungen, alle Browserprüfungen grün (Liste im Bericht). Der erste XR-Durchlauf von `menu-flow` schlug fehl: Ein zweiter Druck übersprang das nächste Briefing. Behoben mit einer Sperre in `CampaignResults`.

## Offen
Alles, was ein Headset braucht (Bericht, letzter Abschnitt). Die Schwierigkeit stammt aus simulierten Läufen.

## Nachtrag 2026-12-26: Balance-Test aufgeteilt
Die Kampagne ist seit `6b2ba1e` in `main`. Der erste CI-Lauf brach ab: „no weapon dominates“ in `tests/balance/balance.test.ts` brauchte 64 s bei einem Limit von 60 s, weil der CI-Rechner insgesamt rund 30 % langsamer war (Lauf davor 50 s, Wiederholung 38 s). Mit Zustimmung des Eigentümers ist daraus ein Test je Schwierigkeit geworden. Simulierte Matches, Grenzwerte und Limit je Test sind unverändert, die ausgegebenen Messwerte gleich.
