# Vierte Arena: GALE TEMPLE

- Branch: `claude/kind-carson-2ftlxw` · Basis: `222c542` · Datum: 2026-12-22
- Status: in Arbeit

## Ziel
Neue Arena GALE TEMPLE (id und theme `temple`): Windtempel als Turbinenkraftwerk, vier Eckräume, vier Ringgänge, vier Stichgänge, Zentralhalle, zwölf Aufwindschächte. Mit Grafik, Licht, Ambience, Bot-Paletten, Menü, Tests, Skripten und Bericht. Nicht Teil: Änderungen an bestehenden Arenen, Waffenwerten oder Spiellogik, Integration in `main`.

## Beanspruchte Dateien
- neu: `src/maps/temple.ts`, `src/maps/builders/temple*.ts`, `tests/maps/temple*.test.ts`, `docs/gale-temple/`
- geändert (jeweils nur die Einträge für `temple`): `src/maps/registry.ts`, `src/config/botNames.ts`, `src/render/JumpPadViews.ts`, `src/audio/Ambience.ts`, `src/audio/synth/recipes.ts`, `src/app/AppAudio.ts`, `src/ui/{MainMenu,minimap}.ts`, Arenalisten in `tests/` und `scripts/`
- am Ende: `ARCHITECTURE.md`, `docs/HANDOFF.md`, `TASKS.md`

## Änderungen an gemeinsam genutzten Dateien
- `src/core/types.ts`: `MapId` und `ThemeId` um `temple`
- `src/render/themes.ts`, `src/render/materials.ts`: Theme `temple`, Animation `wind` im vorhandenen Shader
- `src/maps/builders/{geometry,bake,steelwork}.ts`: Einbindung der Details, Sonnenlicht, Farbtöne

## Grundriss
Außenmaß 44 × 44 m, Innenmaß 43 × 43 m, Kollision 180° symmetrisch. Ringgänge und Raumhüllen sind sogar viermal gleich (90°), Räume und Stichgänge kommen in Paaren.

| Bereich | Maß | Höhe | Inhalt |
|---|---|---|---|
| Eckräume (4) | 12 × 12 m | 12 m | L-Galerie auf 4,5 m an den Außenwänden, Aufwindschacht, Kanzel mit Ringpad. NO und SW: hoher Mittelbau und Treppe zur Galerie. NW und SO: runder Sockel mit hängendem Körper darüber |
| Ringgänge (4) | 17 × 5 m | 10,5 m | unten Laufweg, oben Steg 2,6 m an der Außenwand, Landebucht 3,6 × 3,6 m, Querbrücke zum Stichgang, Stelenbucht als Versatz |
| Stichgänge N, S | 9 × 6 m | 10,5 m | unten Laufweg mit zwei versetzten Schilden, oben Steg und Flugbahn nebeneinander |
| Stichgänge O, W | 9 × 6 m | 12 m | unten offen (Sichtlinie der Railgun), oben Treppe 4,5 → 9 m |
| Zentralhalle | 15 × 15 m | 16 m | Mittelsäule, Galerien N und S auf 4,5 m, Plattform und zwei Brücken auf 9 m, Windrotor unter dem Dachauge |

Abweichungen vom Auftrag: Zentralhalle 15 statt 14 m, damit neben Plattform, Brücken und Galerien zwei freie Aufstiegsschächte von 2,6 m Radius bleiben. Stichgänge 6 statt 5 m, damit Steg und Flugbahn nebeneinander passen. Stichgänge O und W 12 m hoch, weil dort eine Treppe auf 9 m führt.

- Lange Sichtlinie: Ost-West am Boden, 43 m, beiderseits der Mittelsäule. Nord-Süd ist durch Schilde, Säule und Schirme unterbrochen, die Ringgänge durch versetzte Türwangen, Stützen und Stelen.
- Zugänge ohne Sprungplatte: Galerieebene über zwei Treppen (NO, SW), Plattform über zwei Treppen (O, W).

## Sprungplatten
Je Zeile ein Vertreter, die übrigen entstehen durch Drehung um 90° oder 180°. Gravitation 18 m/s², Kopfhöhe in VR 2,12 m.

| Pads | Start | Ziel | Scheitel (Füße / Kopf) | Flugzeit | Tempo waagrecht |
|---|---|---|---|---|---|
| 4 × Raum | (13,0 / 0 / −13,4) | Galerie (12,4 / 4,5 / −19,95) | 6,7 / 8,8 m | 1,36 s | 4,8 m/s |
| 4 × Ring | (17,4 / 4,5 / −13,1) | Steg Ost (19,7 / 4,5 / −2,0) | 7,5 / 9,6 m | 1,15 s | 9,8 m/s |
| 2 × Halle | (6,2 / 0 / 3,35) | Plattform (1,35 / 9 / 1,2) | 10,8 / 12,9 m | 1,54 s | 3,4 m/s |
| 2 × Gang N/S | (1,6 / 0 / −17,1) | Hallengalerie (1,6 / 4,5 / −6,6) | 6,5 / 8,6 m | 1,32 s | 7,9 m/s |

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

## Ergebnis und Hinweise für andere
(folgt)

## Prüfungen
Ausgangslage auf `222c542`: `npm run typecheck` bestanden, `npm test` 891 bestanden, 9 übersprungen.

## Offen
(folgt)
