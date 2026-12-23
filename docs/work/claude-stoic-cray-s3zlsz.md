# Siebte Arena: LAST CARAVAN

- Branch: `claude/stoic-cray-s3zlsz` · Basis: `655467c` · Datum: 2026-12-23
- Status: bereit zur Integration, nicht in `main` integriert

## Ziel
Neue Arena LAST CARAVAN (id und theme `caravan`): ein in zwei Teile zerbrochener Frachter in einer Wüstenschlucht, darin ein Karawanenposten, Sonnenuntergang. Mit Grafik, Licht, Ambience, Bot-Paletten, Menü, Tests, Skripten und Bericht. Nicht Teil: Änderungen an bestehenden Arenen, Waffenwerten oder Spiellogik, Integration in `main`.

## Beanspruchte Dateien
- neu: `src/maps/caravan.ts`, `src/maps/builders/caravan*.ts`, `tests/maps/caravan*.ts`, `docs/last-caravan/`
- geändert (jeweils nur die Einträge für `caravan`): `src/maps/registry.ts`, `src/config/botNames.ts`, `src/render/JumpPadViews.ts`, `src/render/effects/impactMaterial.ts`, `src/audio/Ambience.ts`, `src/audio/synth/recipes.ts`, `src/app/AppAudio.ts`, Arenalisten in `tests/` und `scripts/`
- `src/ui/MainMenu.ts`: Eintrag für `caravan`, Anordnung für sieben und acht Karten
- Doku: `ARCHITECTURE.md`, `docs/HANDOFF.md`, `TASKS.md`, `README.md`, `AGENTS.md` (Tabellenzeile, Arenazahl)

## Änderungen an gemeinsam genutzten Dateien
Alle additiv, die sechs alten Arenen bleiben bitgleich.
- `src/core/types.ts`, `src/render/themes.ts`, `src/maps/builders/{geometry,bake,steelwork}.ts`: neue Einträge
- `src/maps/MapDef.ts`: Körperart `prism` (konvexes Vieleck, entlang einer Achse gezogen, verjüngt). `validate.ts` prüft zusätzlich auf Konvexität. Damit haben Felsen und Rumpf schräge Flächen und die Optik liegt auf der Kollision. Dazu je ein Zweig in `helpers.ts`, `validate.ts`, `builders/{colliders,geometry}.ts`, `sim/collision/Brush.ts`, `ai/navgraph/generate.ts`, `ui/minimap.ts`, `render/effects/impactMaterial.ts`
- `src/render/{materials,Sky,environment}.ts`: Bewegungsart `ion`, Himmelszweig `dusk` im vorhandenen Shader

## Grundriss
Außenmaß 44 × 44 m, Kollision 180° symmetrisch. Norden ist −Z, die Sonne steht tief im Westsüdwesten.

```
 N ledge ====== bridge ============= [NE]      ledges 4.5 m high, 3 m wide, all around
 |  NW strip  |cleft|   MARKET  /ramp/  |      four clefts with rope bridges
 | ramp    rope bridge   open sand      |
 W==[ BOW  hull  ]--.                   |      hull halves 11.6 x 7.8 m, hold 0, deck 4, back 8
 |                 [mega]               |      spine 8 m up between the backs
 |                   '--[ STERN hull ]==E
 |      open sand   rope bridge   ramp  |
 | WATER TOWER          |cleft| SE strip|
[SW] ============ bridge ====== S ledge
```

| Ebene | Höhe | Inhalt |
|---|---|---|
| Schluchtboden | 0 m | zwei offene Flächen von rund 17 × 17 m (Markt NO, Wasserturm SW), zwei Streifen von rund 15 × 10 m (NW, SO), Bruchstelle in der Mitte mit Heavy Armor |
| Wrackinneres | 0 / +4 m | je Hälfte Laderaum mit Rampe und Oberdeck. Unten offenes Bruchende, Schott, zwei Risse. Oben Bruchkante, Riss, Hängebrücke zum Sims |
| Felssims | +4,5 m | ringsum, vier Hängebrücken über Klüfte, vier Rampen vom Boden |
| Rumpfrücken | +8 m | zwei Rücken und das verbogene Rückgrat mit Mega Health, Rampen über Bugnase und Triebwerk |

## Sprungplatten
Je Zeile ein Vertreter, der zweite entsteht durch Drehung um 180°. Endwerte.

| Pads | Start | Ziel | Scheitel Füße | Flugzeit | Tempo waagrecht |
|---|---|---|---|---|---|
| 2 × offene Fläche → Rücken | (10,6 / 0 / −4,9) | (9,6 / 8 / 2,6) | 9,6 m | 1,45 s | 5,2 m/s |
| 2 × Streifen → Sims | (−6,6 / 0 / −12,6) | (2,2 / 4,5 / −19,2) | 6,5 m | 1,32 s | 8,3 m/s |
| 2 × Eckplattform → Rücken | (−16,4 / 4,5 / −16,4) | (−10,2 / 8 / −3,8) | 11,6 m | 1,52 s | 9,2 m/s |

## Budgets vor dem Bau
Navigation: höchstens 420 Knoten, Ziel 400 (Boden 170, Simse 90, Wrack 80, Rücken 40).

| Teil | Balanced | Performance |
|---|---|---|
| Sandboden mit Schattenkanten | 7.500 | 3.500 |
| Felswände, Simse, Felsen | 14.000 | 9.000 |
| Zwei Rumpfhälften, Rückgrat | 15.000 | 10.000 |
| Triebwerk, Bugnase | 4.000 | 3.000 |
| Markt, Wasserturm, Zelte, Container | 7.500 | 5.000 |
| Hängebrücken, Geländer | 3.000 | 1.500 |
| Sockel der Pickups | 3.000 | 3.000 |
| **Ziel** | **≤ 55.000** | **≤ 35.000** |
| **Gebaut** | **51.235** | **20.084** |

## Ergebnis und Hinweise für andere
- **`prism`** ist ein konvexer Körper. Eine Kerbe im Umriss wäre zu sehen, aber nicht zu betreten, `validateMap` lehnt sie deshalb ab.
- **Optik gegen Kollision messen:** Der Strahlentest in `tests/maps/caravanDetails.test.ts` fand Lücken bis 30 cm, die auf Bildern nicht auffielen. Er lässt sich für andere Arenen übernehmen.
- **`Frame.lathe` ist einseitig:** Das Profil muss so laufen, dass die Flächen nach außen zeigen, sonst fehlt der Körper im Bild ohne Fehlermeldung.
- **Gemeinsame Palette in `steelwork.ts`:** Alte Arenen vor der Abgabe bitweise vergleichen (Positionen, Normalen, UV, Farben). `--check-layout` prüft nur Kollision, Navigation und Sichtlinien.
- **`npm run build` bricht bei Typfehlern in `tests/` ab** und lässt das alte `dist/` stehen. Vor Browser-Prüfungen den Zeitstempel ansehen.
- Statische Dreiecke: noch 3.765 / 14.916 bis zum Auftragsziel. Keine neue Textur, kein neues Programm.

## Prüfungen
Endstand: Tabelle im [Bericht §9](../last-caravan/README.md#9--prüfungen).

Ausgangslage auf `655467c`: `npm run typecheck` bestanden, `npm test` 1.030 bestanden, 15 übersprungen.

## Offen
Siehe [Bericht §10](../last-caravan/README.md#10--offene-punkte).
