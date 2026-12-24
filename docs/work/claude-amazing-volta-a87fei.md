# Achte Arena: DEEP CALDERA

- Branch: `claude/amazing-volta-a87fei` · Basis: `f5d6836` · Datum: 2026-12-24
- Status: fertig, bereit zur Integration · Bericht: [`docs/deep-caldera`](../deep-caldera/README.md)

## Ziel
Neue Arena DEEP CALDERA (id und theme `caldera`): eine verlassene Forschungsstation im Schlot eines Vulkans, sechs Ebenen, zwei Rampenwege als Doppelhelix, zwanzig Sprungplatten (beauftragt waren acht, der Eigentümer wünschte danach mehr), tödliche Lava. Mit Grafik, Licht, Ton, Bot-Paletten, Menü, Übersetzungen, Tests, Skripten und Bericht. Nicht Teil: Änderungen an bestehenden Arenen, Waffenwerten oder Spiellogik, Integration in `main`.

## Geänderte Dateien
- neu: `src/maps/caldera.ts`, `src/maps/builders/caldera{Details,Lava,Parts,Rock,Skin,Station}.ts`, `src/render/effects/lava.ts`, `src/audio/synth/caldera.ts`, `tests/maps/caldera*.ts`, `tests/render/lava.test.ts`, `docs/deep-caldera/`, `public/previews/caldera.jpg`
- Einträge für `caldera`: `src/maps/registry.ts`, `src/config/botNames.ts`, `src/render/JumpPadViews.ts`, `src/audio/{Ambience,acoustics,arenaSounds,mix}.ts`, `src/audio/synth/recipes.ts`, `src/app/AppAudio.ts`, `src/ui/menu/arenaInfo.ts`, `src/i18n/{de,pl}.ts`, Arenalisten in `tests/` und `scripts/`
- `src/ui/ArenaSelect.ts`: zwei Reihen mit je vier Karten, Greybox als Knopf in der Fußzeile
- `scripts/arena-previews.mjs`, `scripts/lighting-screenshots.mjs`: Aufruf von `items.sync` an die aktuelle Signatur angepasst, beide liefen vorher nicht
- Doku: `ARCHITECTURE.md`, `docs/HANDOFF.md`, `TASKS.md`, `README.md`, `AGENTS.md`

## Änderungen an gemeinsam genutzten Dateien
Alle additiv, die sieben alten Arenen und `proto` bleiben bitgleich (Geometrie und Bake, beide Rasterweiten).
- `src/core/types.ts`, `src/maps/builders/{geometry,steelwork}.ts`, `src/render/themes.ts`: neue Einträge
- `src/maps/MapDef.ts`: optionales Feld `lava` (Höhe des Spiegels), nur für die Darstellung, und `nav.holdFlight`
- `src/ai/BotBrain.ts`: mit `nav.holdFlight` lenken Bots im Plattenflug nicht. Bots der anderen Arenen bleiben bitgleich
- `src/maps/builders/bake.ts`: optionales Profilfeld `climb` (Grundlicht nach Höhe gefärbt)
- `src/render/{materials,Sky,environment}.ts`: Bewegungsart `lava`, Himmelszweig `ash` im vorhandenen Shader
- `src/app/GameSession.ts`, `src/ui/{KillFeed,Announcements}.ts`: Lava-Texte, wenn `map.lava` gesetzt ist
- `src/audio/GameAudio.ts`, `src/render/{ProjectileViews,effects/FxDirector}.ts`: Zischen, Glutstoß, Geschosse enden am Spiegel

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

| Ebene | Höhe | Lage | geplant | gebaut |
|---|---:|---|---:|---:|
| 1 Lavaufer | 0 m | Inseln West und Ost (innen, unter offenem Himmel), Dämme Nord und Süd | 320 m² | 544 m² |
| 2 Pumpwerk | 3,6 m | Basaltmassive Nord (x −21…1,5) und Süd | 290 m² | 316 m² |
| 3 Nadel | 7,2 m | Achteck um die Nadel, zwei Diagonalbrücken, Podeste NO und SW | 250 m² | 293 m² |
| 4 Labor | 10,8 m | Terrassen Ost und West, je ein Absatz nach Süd bzw. Nord | 180 m² | 205 m² |
| 5 Kraterring | 14,4 m | Stege Süd und Nord, 3,1 m breit, Eckpodeste SO und NW | 165 m² | 168 m² |
| 6 Krone | 18 m | Achteck auf der Nadel | 61 m² | 61 m² |

Mehr Fläche als im Auftrag (rund 1.110 m²) auf Ebene 1 bis 5: Rampen mit höchstens 20° brauchen auf jeder Ebene Anschluss an den Umlauf von 126 m je Helix.

## Sprungplatten
Je Zeile ein Vertreter, der zweite entsteht durch Drehung um 180°.

| Pads | Weg | Start | Ziel | Scheitel über Ziel | Tempo waagrecht |
|---|---|---|---|---:|---:|
| 2 × 1 → 2 | Damm → Pumpwerk | (3,4 / 0 / −7,8) | (−2 / 3,6 / −15) | 2,0 m | 7,1 m/s |
| 2 × 1 → 3 | Insel → Nadel | (11,2 / 0 / 0) | (4,1 / 7,2 / 0,5) | 2,1 m | 4,7 m/s |
| 2 × 1 → 3 | Ufer → Ecke | (9 / 0 / −4,9) | (18 / 7,2 / −17,4) | 4,0 m | 8,6 m/s |
| 2 × 1 → 4 | Landzunge → Labor | (−8 / 0 / 0,2) | (−15,8 / 10,8 / −6,2) | 2,4 m | 5,8 m/s |
| 2 × 1 → 5 | Ufer → Kraterring | (−6 / 0 / −7,7) | (−6,8 / 14,4 / −19,45) | 3,0 m | 6,0 m/s |
| 2 × 2 → 4 | Pumpwerk → Laborsims | (−7,2 / 3,6 / −15,4) | (−15,3 / 10,8 / −13,3) | 2,4 m | 5,4 m/s |
| 2 × 3 → 4 | Nadel → Labor | (−4,8 / 7,2 / 1,95) | (−15,7 / 10,8 / −0,9) | 4,0 m | 7,1 m/s |
| 2 × 3 → 5 | Horn → Kraterring | (−3,05 / 7,2 / −7) | (−3,9 / 14,4 / −19,45) | 2,6 m | 7,9 m/s |
| 2 × 4 → 5 | Laborsims → Ringecke | (14,4 / 10,8 / 9) | (17,45 / 14,4 / 16,85) | 2,4 m | 6,3 m/s |
| 2 × 4 → 6 | Labor → Krone | (15,6 / 10,8 / −2,4) | (3 / 18 / −0,2) | 1,6 m | 9,1 m/s |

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
| **Gebaut** | **48.168** | **30.807** |

## Ergebnis und Hinweise für andere
- **Bots weichen auch im Flug aus**, solange die Arena nicht `nav.holdFlight` setzt. Ein Geländer neben der Landezone fängt sie von außen ab, sie fallen dann daneben. Öffnungen breiter bauen als das Landefeld und unter der Flugbahn festen Boden vorsehen.
- **Wege unter 3,3 m Breite** lassen kämpfende Bots auf der Stelle pendeln, der Soak zählt das als festgefahren. Zwei Spuren im Navigationsraster entstehen ab 3,4 m und kosten Knoten.
- **Flache Oberseiten im Abgrund** (Säulen, Rinnen) werden irgendwann erreicht. Entweder steiler als 45° bauen oder so kurz, dass darüber keine Kopffreiheit bleibt.
- **Kleine Stichproben täuschen:** Eigene Fehltritte schwanken bei 32 Matches um das Dreifache. Erst ab 96 Matches je Stufe waren Vergleiche brauchbar.
- **Soak filtern:** `-t "caldera: one"` oder `-t "caldera: chained"`. Ein falscher Filter überspringt alles und meldet trotzdem Erfolg.

## Prüfungen
Ausgangslage auf `f5d6836`: `npm run typecheck` bestanden, `npm test` 1.319 bestanden, 17 übersprungen.

Endstand: Tabelle im [Bericht §10](../deep-caldera/README.md#10--prüfungen).

## Offen
Siehe [Bericht §11](../deep-caldera/README.md#11--offene-punkte).
