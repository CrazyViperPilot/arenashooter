# Sechste Arena: SUNKEN ARCHIVE

- Branch: `claude/modest-faraday-l1pttw` · Basis: `26f6487` · Datum: 2026-12-23
- Status: bereit zur Integration, zusammengeführt mit `998fcff`. Bericht: [`docs/sunken-archive`](../sunken-archive/README.md)

## Ziel
Neue Arena SUNKEN ARCHIVE (id und theme `archive`): achteckige Bibliothek unter einer Kuppel in der Tiefsee mit geflutetem Lesesaal, Regallabyrinth, Rundgalerie, vier Studierzimmern und gekreuzten Brücken über einem Messingglobus. Mit Grafik, Licht, Ambience, Bot-Paletten, Menü, Tests, Skripten und Bericht. Nicht Teil: Änderungen an bestehenden Arenen, Waffenwerten oder Spiellogik, Integration in `main`.

## Beanspruchte Dateien
- neu: `src/maps/archive.ts`, `src/maps/builders/archive*.ts`, `tests/maps/archive*.ts`, `docs/sunken-archive/`
- geändert (jeweils nur die Einträge für `archive`): `src/maps/registry.ts`, `src/config/botNames.ts`, `src/render/JumpPadViews.ts`, `src/render/effects/impactMaterial.ts`, `src/render/Sky.ts`, `src/audio/Ambience.ts`, `src/audio/synth/recipes.ts`, `src/app/AppAudio.ts`, Arenalisten in `tests/` und `scripts/`
- `src/ui/MainMenu.ts`: Eintrag für `archive`, Anordnung für sechs und sieben Karten
- Doku: `ARCHITECTURE.md`, `docs/HANDOFF.md`, `TASKS.md`, `README.md`, `AGENTS.md` (Tabellenzeile, Arenazahl)

## Änderungen an gemeinsam genutzten Dateien
Alle additiv, die fünf alten Arenen bleiben bitgleich.
- `src/core/types.ts`, `src/render/themes.ts`, `src/maps/builders/{geometry,bake,steelwork}.ts`: neue Einträge
- `src/maps/MapDef.ts`, `src/maps/builders/geometry.ts`: Feld `bare` (Körper mit Kollision, Schatten und Navigation, dessen Oberfläche ein Detail-Builder zeichnet)
- `src/render/materials.ts`: Bewegungsart `sea` für Wasser, Globus und Wale im vorhandenen Leuchtprogramm
- `src/render/textures.ts`: Muster `wood` (128²) und `books` (dieselben Pixel, feiner wiederholt)
- `src/render/Sky.ts`, `src/render/environment.ts`: Tiefsee-Zweig im vorhandenen Himmel-Shader
- `scripts/*.mjs`: Arenalisten, Kameras. `lighting-benchmark.mjs --check-layout` prüft jetzt auch RAIN DISTRICT, `lighting-screenshots.mjs` zeichnet Schussbahnen ab sieben Bots

## Grundriss
Achteck mit 21,2 m Inkreisradius (r), Außenmaß 44 × 44 m, Kollision 180° symmetrisch. Norden ist −Z.

| Ebene | Höhe | Inhalt |
|---|---|---|
| Lesesaal | −2 m | Achteck r 7,5 unter dem Globus, Treppen O und W, zwei Lesetische, Heavy Armor, zwei Pads |
| Hauptebene | 0 m | Ring um den Lesesaal, je Viertel drei radiale Regalreihen (22,5°, 45°, 67,5°) mit Lücken, Gassen 2,5 bis 5 m, äußerer Umgang unter der Galerie |
| Regaldächer | +3 m | NO und SW: drei Reihen mit Stegen als schmale Abkürzung zwischen Nord- und Ostgalerie (Süd und West), ohne Geländer |
| Rundgalerie | +4,5 m | r 17 bis 21,2 ringsum, vier Studierzimmer 8 × 4,5 m hinter den Diagonalen mit je zwei Türen |
| Brücken | +9 m | zwei gekreuzte Brücken über dem Globus mit Mega Health, Balkone N und S |

Zugänge ohne Pad: Lesesaal über zwei Treppen, Galerie über vier (N und S mittig, O und W entlang der Galerie), Regaldächer über vier kurze Treppen von der Galerie, Brücken über zwei Treppen (O, W).

Lange Sichtlinie: Nord-Süd über die Galerie am Globus vorbei, rund 38 m. NW und SO haben höhere, nicht begehbare Regale (3,6 m).

## Sprungplatten
Je Zeile ein Vertreter, der zweite entsteht durch Drehung um 180°. Endwerte.

| Pads | Start | Ziel | Scheitel Füße | Flugzeit | Tempo waagrecht |
|---|---|---|---|---|---|
| 2 × Hauptebene → Balkon N/S | (−4,4 / 0 / −10,8) | (−2,2 / 9 / −19,2) | 10,6 m | 1,51 s | 5,8 m/s |
| 2 × Lesesaal → Galerie SO/NW | (4,5 / −2 / 2,95) | (13,9 / 4,5 / 13,9) | 8,0 m | 1,68 s | 8,6 m/s |
| 2 × Gasse O/W → Galerie O/W | (12,6 / 0 / −2,9) | (19,5 / 4,5 / −3) | 7,1 m | 1,43 s | 4,8 m/s |

## Budgets vor dem Bau
Navigation: höchstens 420 Knoten, Ziel 400 (Boden 190, Galerie und Zimmer 110, Regaldächer 20, Brücken 40, Lesesaal 25).

| Teil | Balanced | Performance |
|---|---|---|
| Böden, Galerie, Unterseiten | 9.000 | 4.000 |
| Außenwände, Fenster, Studierzimmer | 9.000 | 6.000 |
| Kuppel | 3.000 | 2.000 |
| Regalreihen (rund 24 Blöcke) | 12.000 | 7.500 |
| Brücken, Treppen, Geländer | 8.000 | 5.000 |
| Globus mit Ringen | 2.500 | 1.600 |
| Sockel der Pickups | 3.000 | 3.000 |
| Lampen, Möbel, Pads | 4.500 | 3.500 |
| Wale und Riffe | 1.000 | 700 |
| **Ziel** | **≤ 55.000** | **≤ 35.000** |
| **Gebaut** | **54.554** | **34.759** |

## Ergebnis und Hinweise für andere
- **`Prim.bare`** statt `visible: false`: Der Körper trägt Schatten, Kollision und Navigation, gezeichnet wird er vom Detail-Builder. Das spart doppelte Flächen unter Regalen und Vertäfelung.
- **Schmuck vor den Körper setzen** (`PROUD`, 0,1 m). Liegt er bündig oder darin, starten die Bake-Strahlen im Inneren und das Holz wird schwarz.
- **Kopffreiheit außermittig prüfen.** Zwei Lampen lagen neben der mittigen Flugbahn, aber in der Bahn eines Körpers, der das Pad am Rand betritt.
- **Zehn Bots:** Beim Zusammenführen kamen zwei Spawns zwischen den Regalen SO und NW und je zwei Bot-Farben dazu.
- Texturen aller Arenen: 15,99 von 16,00 MB. Statische Dreiecke: noch 446 / 241 bis zum Auftragsziel.
- `npm run smoke -- --firefight --perf` läuft in der Cloud über zehn Minuten, also im Hintergrund starten.

## Prüfungen
Endstand: Tabelle im [Bericht §9](../sunken-archive/README.md#9--prüfungen).

Ausgangslage auf `26f6487`: `npm run typecheck` und `npm test` bestanden (971 bestanden, 13 übersprungen).

## Offen
Siehe [Bericht §10](../sunken-archive/README.md#10--offene-punkte). RAIN DISTRICT, Soak mit Seed 1: ein Festhänger von 4,52 s, auch auf `main` ohne diesen Branch.
