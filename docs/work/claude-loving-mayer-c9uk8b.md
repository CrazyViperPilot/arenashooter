# Paket 12: Abschlussaudit Grafik und WebXR

- Branch: `claude/loving-mayer-c9uk8b` · Basis: `78fc5a3` · Datum: 2026-12-23
- Status: bereit zur Integration

## Ziel
Technische und visuelle Qualitätssicherung aller sieben Arenen, aller Pakete und der drei Grafikprofile: messen, nachgewiesene Fehler beheben, ohne Bildverlust optimieren, Lecks und Langzeitläufe prüfen, Diagnose für echte Headset-Tests. Nicht Teil: neue Inhalte, Balance, Spiellogik.

## Beanspruchte Dateien
- `src/debug/*` (Diagnose, neu und geändert), `src/xr/XRSession.ts`, `src/render/Sky.ts`
- `scripts/final-audit/*` (neu), `scripts/lighting-benchmark.mjs` (Arena-Liste)
- zugehörige Tests, `docs/final-graphics-audit/` (neu)
- Befunde: `src/maps/builders/separate.ts`, `src/maps/slope.ts` (neu), `src/maps/builders/districtDetails.ts`, `src/render/PickupViews.ts`, `src/maps/builders/districtParts.ts` (Höhe der Pfützen), `src/render/BotShadows.ts`
- `src/ui/SettingsMenu.ts`, `src/i18n/de.ts`, `src/i18n/pl.ts`: Hinweistext zu „Show stats“
- weitere Dateien unter `src/render`, `src/ui` und `src/maps/builders` nur bei nachgewiesenem Befund, hier nachgetragen

## Änderungen an gemeinsam genutzten Dateien
- `src/app/App.ts`: Diagnose einbinden, Foveation bei Profilwechsel in VR
- `src/debug/debugHook.ts`: Diagnosedaten für Skripte
- `src/maps/builders/geometry.ts`: ein Aufruf von `separateCoplanar` vor dem Zusammenführen, keine Sockel auf Schrägen
- `src/render/Renderer.ts`: `finishPrograms()` am Ende von `precompile()`
- `scripts/lighting-benchmark.mjs`: LAST CARAVAN in der Arena-Liste

## Ergebnis und Hinweise für andere
Bericht mit Messwerten, Galerie und Testplan: `docs/final-graphics-audit/`.

- **Bündige Flächen** trennt `separate.ts` nach allen Buildern: Die kleinere zusammenhängende Fläche steigt als Ganzes um 3 mm, höchstens 15 mm, nur im Bild. Builder dürfen Teile bündig setzen. Liegen zwei Markierungen übereinander und die Reihenfolge ist wichtig, brauchen sie eigene Höhen (Beispiel: Pfützen).
- **Reihenfolge der Korrekturen:** Die erste Fassung hob Einzelflächen an. Folge waren Splitter (LAST CARAVAN) und Haarrisse (Pfütze in RAIN DISTRICT). Wer den Durchlauf ändert, sieht sich `caravan-centre-E` und `district-spawn-03/04` an.
- **Himmel** wird zuletzt unter den festen Flächen gezeichnet (`SKY_ORDER`). Feste Objekte ohne Tiefentest brauchen eine höhere `renderOrder`.
- **Bot-Schatten** liegen über Bodendetails bis 32 mm (`COVER`).
- **`slopeAt`** (`src/maps/slope.ts`) sagt, ob ein Punkt auf Rampe oder Treppe liegt.
- **Diagnose:** `App.perf` ist `null`, solange niemand sie einschaltet.
- **Budgets:** 660 bis 880 statische Dreiecke weniger in SLAGWORKS, CRYO REACTOR und GALE TEMPLE, 324 in RAIN DISTRICT. Keine neuen Programme, Texturen oder Draw Calls (Anzeige in VR: einer, nur wenn eingeschaltet).

## Prüfungen
Ausgangslage auf `78fc5a3`: Typecheck, 1.293 Tests, Build, Smoke mit Firefight und Perf, Lichtbudget → bestanden.
Endstand: Typecheck, 1.319 Tests, Build, Layoutvergleich, Lichtbudget, Smoke mit Firefight und Perf, Lecktest, Diagnose, Menüdurchlauf → bestanden. Soak 25 von 26, der eine Fehlschlag ist auf `78fc5a3` identisch.

Nach der Integration scheiterte der Testlauf auf GitHub an drei Zeitgrenzen (langsamer Rechner, dazu die Kosten der Trennung). `separate.ts` ist seitdem rund dreimal so schnell, Einzelheiten im Bericht §11. Auch das Licht-Bake ist schneller (`bakeRays.ts`, `bake.ts`), bei bitgleichen Farben.

## Offen
Priorisierte Liste im Bericht §12. An erster Stelle steht der Test auf einer echten Quest 3.
