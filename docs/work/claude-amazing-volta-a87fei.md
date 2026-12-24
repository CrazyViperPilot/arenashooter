# Achte Arena: DEEP CALDERA

- Branch: `claude/amazing-volta-a87fei` · Basis: `f5d6836` · Datum: 2026-12-24
- Status: in Arbeit

## Ziel
Neue Arena DEEP CALDERA (id und theme `caldera`): eine verlassene Forschungsstation im Schlot eines Vulkans, sechs Ebenen, zwei Rampenwege als Doppelhelix, acht Sprungplatten, tödliche Lava. Mit Grafik, Licht, Ton, Bot-Paletten, Menü, Übersetzungen, Tests, Skripten und Bericht. Nicht Teil: Änderungen an bestehenden Arenen, Waffenwerten oder Spiellogik, Integration in `main`.

## Beanspruchte Dateien
- neu: `src/maps/caldera.ts`, `src/maps/builders/caldera*.ts`, `tests/maps/caldera*.ts`, `docs/deep-caldera/`, `public/previews/` (Bild für `caldera`)
- geändert (nur Einträge für `caldera`): `src/maps/registry.ts`, `src/config/botNames.ts`, `src/render/JumpPadViews.ts`, `src/render/effects/impactMaterial.ts`, `src/audio/{Ambience,acoustics}.ts`, `src/audio/synth/recipes.ts`, `src/app/AppAudio.ts`, `src/ui/menu/arenaInfo.ts`, `src/ui/KillFeed.ts`, Übersetzungen, Arenalisten in `tests/` und `scripts/`
- Doku: `ARCHITECTURE.md`, `docs/HANDOFF.md`, `TASKS.md`, `README.md`, `AGENTS.md` (Tabellenzeile, Arenazahl)

## Änderungen an gemeinsam genutzten Dateien
Alle additiv, die sieben alten Arenen bleiben bitgleich.
- `src/core/types.ts`, `src/render/themes.ts`, `src/maps/builders/{geometry,bake,steelwork}.ts`: neue Einträge
- `src/render/{materials,Sky,environment}.ts`: Bewegungsart `lava`, Himmelszweig für Aschewolken im vorhandenen Shader

## Grundriss
Außenmaß 44 × 44 m, Kollision 180° symmetrisch, Norden ist −Z. Die Mitte ist ein offener Schacht mit der Felsnadel. Helix A läuft außen im Uhrzeigersinn, Helix B ist dieselbe um 180° gedreht.

```
 NW [L2]===== L2 Nord =====/R2/==[L3] NE        Helix A: Lavaufer West -> R1 -> Pumpwerk Nord -> R2
  |  (L5 B darüber, z < -18)       |  \                  -> L3 NO -> R3 -> Labor Ost -> R4 -> L5 SO
 R1        Damm Nord     .-Bruecke-'   R3               -> Ring Sued -> R5 -> Krone
  |      \             /              |
 [L1 West]-- Lava --(NADEL)-- Lava --[L1 Ost]   Mitte: L3-Plattform (7,2 m), darüber die Krone (18 m)
  Labor West          /              Labor Ost (10,8 m)
  R3 B        Damm Sued                R4
 SW [L3]==/R2 B/=== L2 Sued =========[L2, L5 darüber] SE
```

| Ebene | Höhe | Lage | Lauffläche geplant |
|---|---:|---|---:|
| 1 Lavaufer | 0 m | Inseln West und Ost (innen, unter offenem Himmel), Dämme Nord und Süd | 320 m² |
| 2 Pumpwerk | 3,6 m | Basaltmassive Nord (x −21…1,5) und Süd | 290 m² |
| 3 Nadel | 7,2 m | Achteck um die Nadel, zwei Diagonalbrücken, Podeste NO und SW | 250 m² |
| 4 Labor | 10,8 m | Terrassen Ost und West, je ein Absatz nach Süd bzw. Nord | 180 m² |
| 5 Kraterring | 14,4 m | Stege Süd und Nord, 3,1 m breit, Eckpodeste SO und NW | 165 m² |
| 6 Krone | 18 m | Achteck auf der Nadel | 61 m² |

Mehr Fläche als im Auftrag (rund 1.110 m²) auf Ebene 1 bis 5: Rampen mit höchstens 20° brauchen auf jeder Ebene Anschluss an den Umlauf von 126 m je Helix.

## Sprungplatten (Planung)
Je Zeile ein Vertreter, der zweite entsteht durch Drehung um 180°.

| Pads | Start | Ziel | Scheitel über Ziel | Tempo waagrecht |
|---|---|---|---:|---:|
| 2 × 1 → 2 | (3,4 / 0 / −7,8) | (−2 / 3,6 / −15) | 2,0 m | 7,1 m/s |
| 2 × 1 → 3 | (11,4 / 0 / 1,5) | (4,4 / 7,2 / 0) | 1,6 m | 5,1 m/s |
| 2 × 3 → 5 | (−3 / 7,2 / −6,9) | (−4,6 / 14,4 / −19,4) | 2,0 m | 8,5 m/s |
| 2 × 4 → 6 | (15,4 / 10,8 / −2,6) | (3 / 18 / −0,2) | 1,6 m | 9,0 m/s |

## Dreiecksbudget vor dem Bau

| Teil | Balanced | Performance |
|---|---:|---:|
| Schlotwände, Kraterrand | 11.000 | 6.500 |
| Lavasee, Lavafall | 4.000 | 2.500 |
| Ebene 1 Inseln, Dämme | 7.000 | 4.500 |
| Ebene 2 Massive, Pumpenhäuser | 9.500 | 6.000 |
| Ebene 3 Plattform, Brücken, Nadel | 7.500 | 5.000 |
| Ebene 4 Labore | 6.500 | 4.000 |
| Ebene 5 Ring, Rampen | 4.500 | 3.000 |
| Ebene 6 Krone | 1.500 | 1.000 |
| Pickup-Sockel, Pads | 2.500 | 2.000 |
| **Ziel** | **≤ 54.000** | **≤ 34.500** |

## Prüfungen
Ausgangslage auf `f5d6836`: `npm run typecheck` bestanden, `npm test` 1.319 bestanden, 17 übersprungen.
