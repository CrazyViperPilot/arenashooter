# Paket 12: Abschlussaudit Grafik und WebXR

- Branch: `claude/loving-mayer-c9uk8b` · Basis: `78fc5a3` · Datum: 2026-12-23
- Status: in Arbeit

## Ziel
Technische und visuelle Qualitätssicherung aller sieben Arenen, aller Pakete und der drei Grafikprofile: messen, nachgewiesene Fehler beheben, ohne Bildverlust optimieren, Lecks und Langzeitläufe prüfen, Diagnose für echte Headset-Tests. Nicht Teil: neue Inhalte, Balance, Spiellogik.

## Beanspruchte Dateien
- `src/debug/*` (Diagnose, neu und geändert), `src/xr/XRSession.ts`, `src/render/Sky.ts`
- `scripts/final-audit/*` (neu), `scripts/lighting-benchmark.mjs` (Arena-Liste)
- zugehörige Tests, `docs/final-graphics-audit/` (neu)
- weitere Dateien unter `src/render`, `src/ui` und `src/maps/builders` nur bei nachgewiesenem Befund, hier nachgetragen

## Änderungen an gemeinsam genutzten Dateien
- `src/app/App.ts`: Diagnose einbinden, Foveation bei Profilwechsel in VR
- `src/debug/debugHook.ts`: Diagnosedaten für Skripte

## Ergebnis und Hinweise für andere
folgt

## Prüfungen
Ausgangslage auf `78fc5a3`: `npm run typecheck`, `npm test` (1293 bestanden, 17 übersprungen), `npm run build` → bestanden.

## Offen
folgt
