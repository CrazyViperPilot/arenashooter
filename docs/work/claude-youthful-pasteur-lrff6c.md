# Mit dem Blick drehen (Move direction „Gaze“)

- Branch: `claude/youthful-pasteur-lrff6c` · Basis: `68f122b` · Datum: 2026-12-22
- Status: bereit zur Integration

## Ziel
Bei Move direction „Gaze“ dreht das Spiel den Spieler weich in die Blickrichtung, solange er den Bewegungsstick nach vorne drückt. Spielbar im Sitzen oder im Stehen ohne Drehen, ohne dass eine echte Körperdrehung doppelt zählt. Abschaltbar. Nicht Teil: der Modus „Turn stick“, Desktop, Laufgeschwindigkeit, Simulation.

## Beanspruchte Dateien
- `src/input/gazeTurn.ts` (neu), `tests/input/gazeTurn.test.ts` (neu)
- `src/xr/XRInput.ts`, `src/input/InputActions.ts`, `src/app/playerCommand.ts`, `src/ui/SettingsMenu.ts` (geändert)
- zugehörige Tests, `README.md`, `ARCHITECTURE.md`, `docs/HANDOFF.md`

## Änderungen an gemeinsam genutzten Dateien
- `src/config/settings.ts`: neue Einstellung `gazeTurn`
- `src/app/GameSession.ts`: Drehung nur, wenn der Spieler laufen kann; Vignette rechnet sie mit

## Ergebnis und Hinweise für andere
- „Gaze“ (`head`) dreht jetzt mit, das bisherige Verhalten heißt „Gaze, no turn“ (`headFixed`). Standard bleibt „Turn stick“. Dritte Option statt eigener Zeile, weil der Komfort-Tab mit 10 Zeilen voll ist.
- Der Controller der Bewegungshand steht für den Körper: Kopf allein gedreht = Drehung, Kopf und Controller gemeinsam = echte Körperdrehung, keine Drehung durch das Spiel. Regeln und Schwellen: ARCHITECTURE §6.4.
- Neues Feld `InputActions.gazeTurnDelta`, getrennt von `turnDelta`, damit Lobby, Menüs, Countdown und Tod nicht mitdrehen. `PlayerCommandBuilder.writeTo` hat dafür den optionalen Parameter `canMove`.
- Verworfen: feste Mitte aus Spawn oder Recenter. Wer sich im Stehen wirklich umdreht, würde endlos weitergedreht.

## Prüfungen
Auf dem Stand von `79ee27e`: `npm run typecheck`, `npm test` (891 bestanden, 9 übersprungen wie vorher), `npm run build`, `npm run smoke` → bestanden. Menü in beiden Varianten gerendert und angesehen. Der Smoke-Test läuft ohne Headset und prüft die Drehung selbst nicht, das tun nur die Unit-Tests.

Schnellere Fassung, auf `26f6487` (`main` mit GALE TEMPLE und RAIN DISTRICT): `npm run typecheck`, `npm test` (972 bestanden, 13 übersprungen), `npm run build`, `npm run smoke` (fünf Arenen) → bestanden.

## Offen
Der Eigentümer hat die erste Fassung am 2026-12-23 gespielt: Die Drehung zog zu sehr nach. Schwelle 20° → 15°, volles Tempo ab 40° statt 60°, 1,5-faches Turn speed, Einschwingen 0,05 s statt 0,1 s (Ziel bei 60°: 0,82 s → unter 0,5 s).

Auf der Quest 3 noch zu prüfen: die schnellere Fassung, also Schwelle (15°), Tempo und Vignette, sowie ob Bewegungen der linken Hand beim Laufen ungewollt drehen (`src/input/gazeTurn.ts`).
