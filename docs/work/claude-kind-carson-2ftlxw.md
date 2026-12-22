# Vierte Arena: GALE TEMPLE

- Branch: `claude/kind-carson-2ftlxw` · Basis: `222c542` · Datum: 2026-12-22
- Status: bereit zur Integration

## Ziel
Neue Arena GALE TEMPLE (id und theme `temple`): Windtempel als Turbinenkraftwerk, vier Eckräume, vier Ringgänge, vier Stichgänge, Zentralhalle, zwölf Aufwindschächte. Mit Grafik, Licht, Ambience, Bot-Paletten, Menü, Tests, Skripten und Bericht. Nicht Teil: Änderungen an bestehenden Arenen, Waffenwerten oder Spiellogik, Integration in `main`.

## Beanspruchte Dateien
- neu: `src/maps/temple.ts`, `src/maps/builders/temple*.ts`, `tests/maps/temple*.test.ts`, `docs/gale-temple/`
- geändert (jeweils nur die Einträge für `temple`): `src/maps/registry.ts`, `src/config/botNames.ts`, `src/render/JumpPadViews.ts`, `src/render/effects/impactMaterial.ts`, `src/audio/Ambience.ts`, `src/audio/synth/recipes.ts`, `src/app/AppAudio.ts`, `src/ui/minimap.ts`, Arenalisten in `tests/` und `scripts/`
- `src/ui/MainMenu.ts`: Aufbau der Arenakarten für vier und fünf Karten, betrifft alle Arenen
- Doku: `ARCHITECTURE.md`, `docs/HANDOFF.md`, `TASKS.md`, `README.md`, eine Tabellenzeile und die Arenazahl in `AGENTS.md`

## Änderungen an gemeinsam genutzten Dateien
Alle additiv. Geometrie und Bake der drei alten Arenen sind bitgleich zu `222c542`.
- `src/core/types.ts`: `MapId` und `ThemeId` um `temple`
- `src/maps/MapDef.ts`: `Prim.cell` (gröberes Lichtraster je Prim), `MapDef.minimapTop` (Höhenschnitt der Menü-Vorschau)
- `src/render/themes.ts`: Theme `temple`, Bake-Felder `cool`, `away`, `ceiling`, Animation `wind`
- `src/render/materials.ts`: `wind` samt Drehung von Rotor und Lüftern im vorhandenen Shader, Textur auch für den Slot `hazard` mit Muster `plain`
- `src/render/textures.ts`: Mauerwerk `ashlar` (256²)
- `src/maps/builders/{geometry,bake,steelwork}.ts`: Einbindung der Details, Tageslicht, Farbtöne
- `scripts/smoke.mjs`, `scripts/lighting-*.mjs`: Arenaliste und Kameras

## Grundriss
Außenmaß 44 × 44 m, Innenmaß 43 × 43 m, Kollision 180° symmetrisch. Ringgänge und Raumhüllen sind sogar viermal gleich (90°), Räume und Stichgänge kommen in Paaren.

| Bereich | Maß | Höhe | Inhalt |
|---|---|---|---|
| Eckräume (4) | 12 × 12 m | 12 m | L-Galerie auf 4,5 m an den Außenwänden, Treppe an der Innenwand, Aufwindschacht, Balkon mit Ringpad. NO und SW: hoher Mittelbau. NW und SO: runder Sockel mit hängendem Körper darüber |
| Ringgänge (4) | 17 × 5 m | 10,5 m | unten Laufweg, oben Steg 2,6 m an der Außenwand, Landebucht, Querbrücke zum Stichgang, Stelenbucht als Versatz. Zwischen Raumgalerie und Landebucht 5,3 m offen |
| Stichgänge N, S | 9 × 6 m | 10,5 m | unten Laufweg mit zwei versetzten Schilden, oben Steg und Flugbahn nebeneinander |
| Stichgänge O, W | 9 × 6 m | 12 m | unten offen (Sichtlinie der Railgun), oben Treppe 4,5 → 9 m |
| Zentralhalle | 15 × 15 m | 16 m | Mittelsäule, Galerien N und S auf 4,5 m, Plattform und zwei Brücken auf 9 m, Windrotor unter dem Dachauge |

Abweichungen vom Auftrag: Zentralhalle 15 statt 14 m, damit neben Plattform, Brücken und Galerien zwei freie Aufstiegsschächte von 2,6 m Radius bleiben. Stichgänge 6 statt 5 m, damit Steg und Flugbahn nebeneinander passen. Stichgänge O und W 12 m hoch, weil dort eine Treppe auf 9 m führt.

- Vier schräge Durchgänge (3,4 m hoch) verbinden die Halle mit dem Fuß der Raumtreppen.
- Lange Sichtlinie: Ost-West am Boden, rund 40 m, beiderseits der Mittelsäule. Nord-Süd ist durch Schilde, Säule und Schirme unterbrochen, die Ringgänge durch versetzte Türwangen, Stützen und Stelen.
- Zugänge ohne Sprungplatte: Galerieebene über vier Treppen (je Raum eine), Plattform über zwei Treppen (O, W).

## Sprungplatten
Je Zeile ein Vertreter, die übrigen entstehen durch Drehung um 90° oder 180°. Gravitation 18 m/s², Kopfhöhe in VR 2,12 m.

| Pads | Start | Ziel | Scheitel (Füße / Kopf) | Flugzeit | Tempo waagrecht |
|---|---|---|---|---|---|
| 4 × Raum | (13,0 / 0 / −13,4) | Galerie (12,4 / 4,5 / −19,95) | 6,7 / 8,8 m | 1,36 s | 4,8 m/s |
| 4 × Ring | (17,4 / 4,5 / −13,7) | Steg Ost (19,7 / 4,5 / −2,45) | 7,55 / 9,7 m | 1,16 s | 9,9 m/s |
| 2 × Halle | (6,2 / 0 / 3,25) | Plattform (1,35 / 9 / 1,2) | 10,8 / 12,9 m | 1,54 s | 3,4 m/s |
| 2 × Gang N/S | (1,25 / 0 / −17,1) | Hallengalerie (1,25 / 4,5 / −6,6) | 6,5 / 8,6 m | 1,32 s | 7,9 m/s |

## Dreiecksbudget (Balanced / Performance)
| Teil | Balanced | Performance |
|---|---|---|
| Hülle: Böden, Wände, Decken, Stege, Treppen | 20.000 | 8.500 |
| Pickup-Sockel | 3.000 | 3.000 |
| Vier Räume | 4 × 3.600 | 4 × 2.700 |
| Vier Ringgänge | 4 × 2.200 | 4 × 1.500 |
| Vier Stichgänge | 4 × 700 | 4 × 500 |
| Zentralhalle mit Rotor | 5.500 | 4.500 |
| **Ziel** | **≤ 55.000** | **≤ 35.000** |
| **Erreicht** | **54.412** | **34.958** |

Die Verteilung ist die Planung vor dem Bau.

## Ergebnis und Hinweise für andere
Bericht mit Bildern und Messwerten: [`docs/gale-temple/README.md`](../gale-temple/README.md), Aufbau: ARCHITECTURE §9.7.

- **Items und Bots:** Ein Bot behält sein Ziel, bis ein anderes Item mindestens 0,35 zählt oder das 1,25-Fache des alten. Liegt neben einer gerade genommenen Waffe nichts Lohnendes, wartet er dort. Frühere Item-Verteilungen hielten Bots so bis zu 158 s fest. Deshalb liegt neben jeder Waffe leichte Rüstung (Weg bis etwa 7 m) oder eine zweite Waffe (10 bis 16 m). Wer Items verschiebt, prüft das mit dem langen Soak.
- **Dach:** Explosionen warfen Bots durch die Dachöffnungen. Unsichtbare Clips schließen sie. Der Bake ignoriert Clips.
- **Shader-Programme:** Ein Standard-Material ohne Textur erzeugt ein eigenes Programm. Slots mit Muster `plain` brauchen deshalb die 4-px-Textur, wenn sie beleuchtet sind.
- **Reserve:** Performance hat bis zum Auftragsziel nur noch 42 Dreiecke. Neues muss Altes ersetzen.
- **Rotor und Lüfter** drehen sich nach ihrer Position im Raum. In diese Volumen darf nichts anderes Leuchtendes, ein Test prüft das.

## Prüfungen
Ausgangslage auf `222c542`: `npm run typecheck` bestanden, `npm test` 891 bestanden, 9 übersprungen.

Endstand, `origin/main` weiterhin `222c542`:
- `npm run typecheck`, `npm run build` → bestanden
- `npm test` → 925 bestanden, 11 übersprungen (Sweep und Soak)
- `npm run smoke`, `npm run test:lighting`, `npm run smoke -- --firefight --perf` → bestanden
- `lighting-benchmark.mjs ../arena-reference --check-layout` → alte Arenen unverändert
- Balance-Sweep und langer Soak mit allen vier Arenen → bestanden. Danach änderten sich nur Menü, ein Aufnahmeskript und Kommentare.

## Offen
- Alles, was eine Quest 3 braucht: Bildrate, Komfort der Ringflüge, Helligkeit, Jade gegen Health und Railgun, Ton. Liste im Bericht.
- Weniger Frags pro Minute als in den anderen Arenen, Bots auf Easy nutzen zwei Ringpads nicht.
