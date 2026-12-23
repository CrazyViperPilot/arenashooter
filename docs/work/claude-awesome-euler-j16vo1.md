# Paket 9: Arena-Shooter-HUD für Desktop und WebXR

- Branch: `claude/awesome-euler-j16vo1` · Basis: `655467c` · Datum: 2026-12-23
- Status: in Arbeit

## Ziel
Vollständige visuelle Überarbeitung des Ingame-HUDs: Gesundheit und Rüstung, Waffe und Munition, Waffenwahl, Fadenkreuz und Treffer, Schadensrichtung, Matchinformationen, Meldungen, Killfeed, Scoreboard und Ergebnis, jeweils für Desktop und VR in einer gemeinsamen Designsprache. Nicht Teil: Spielregeln, Balance, Eingabelogik, Lobby- und Pausenmenüs (nur neue Einstellungszeilen).

## Beanspruchte Dateien
- `src/ui/hud/*` (neu): Schrift, Formen, Icons, Farben, Layout, Panels
- `src/ui/{Hud,Announcements,KillFeed,Scoreboard,ResultsScreen,WeaponWheel,HitIndicators,theme}.ts` (geändert)
- `src/render/Reticle.ts`, `src/render/reticleShapes.ts` (neu), `src/render/viewmodels/Viewmodel.ts` (nur die Munitionsanzeige)
- `src/ui/SettingsMenu.ts` (neue Zeilen), `src/xr/Vignette.ts` (Stärke des Schadensblitzes)
- `scripts/hud-screenshots.mjs` (neu), `tests/ui/*`, `tests/render/reticle*`, `docs/hud-redesign/*` (neu)

## Änderungen an gemeinsam genutzten Dateien
- `src/config/settings.ts`: neue Einstellungen für HUD-Größe, Kontrast, reduzierte Bewegung und Fadenkreuzform (additiv, mit Standardwerten)
- `src/app/GameSession.ts`: Einbindung und Platzierung der HUD-Panels
- `src/debug/debugHook.ts`: Hilfen für reproduzierbare HUD-Aufnahmen (additiv)

## Ergebnis und Hinweise für andere
Folgt.

## Prüfungen
Ausgangslage auf `655467c`: `npm run typecheck` und `npm test` grün (1030 bestanden, 15 übersprungen).

## Offen
Folgt.
