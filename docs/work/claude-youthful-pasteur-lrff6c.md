# Mit dem Blick drehen (Move direction „Gaze“)

- Branch: `claude/youthful-pasteur-lrff6c` · Basis: `68f122b` · Datum: 2026-12-22
- Status: in Arbeit

## Ziel
Bei Move direction „Gaze“ dreht das Spiel den Spieler weich in die Blickrichtung, solange er den Bewegungsstick nach vorne drückt. Spielbar im Sitzen oder im Stehen ohne Drehen, ohne dass eine echte Körperdrehung doppelt zählt. Abschaltbar. Nicht Teil: der Modus „Turn stick“, Desktop, Laufgeschwindigkeit, Simulation.

## Beanspruchte Dateien
- `src/input/gazeTurn.ts` (neu), `tests/input/gazeTurn.test.ts` (neu)
- `src/xr/XRInput.ts`, `src/input/InputActions.ts`, `src/app/playerCommand.ts`, `src/ui/SettingsMenu.ts` (geändert)
- zugehörige Tests, `README.md`, `ARCHITECTURE.md`, `docs/HANDOFF.md`

## Änderungen an gemeinsam genutzten Dateien
- `src/config/settings.ts`: neue Einstellung `gazeTurn`
- `src/app/GameSession.ts`: Drehung nur, wenn der Spieler laufen kann; Vignette rechnet sie mit
