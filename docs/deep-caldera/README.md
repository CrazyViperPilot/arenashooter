# DEEP CALDERA · Forschungsstation im Vulkanschlot

![Lavafall, Nadel und Ufer](overview.jpg)

Achte Arena für ArenaShooter (`caldera`), Branch `claude/amazing-volta-a87fei`, gebaut auf `main` bei `f5d6836`. Alle Formen, Farben und Töne entstehen im Code. **Keine echte Quest 3 war verfügbar.** Alle Messwerte stammen aus Desktop-Chromium mit Software-Renderer und aus Node. Sie belegen Budgets und Abläufe, aber keine Bildrate auf dem Headset.

[Ebenen](#1--ebenen) · [Layout](#2--layout) · [Sprungplatten](#3--sprungplatten) · [Lava](#4--lava) · [Gestaltung](#5--gestaltung-und-licht) · [Lesbarkeit](#6--lesbarkeit) · [Durchläufe](#7--verbesserungsdurchläufe) · [Bots](#8--bots) · [Messwerte](#9--messwerte) · [Prüfungen](#10--prüfungen) · [Offen](#11--offene-punkte)

## 1 · Ebenen

| 1 Lavaufer (0 m) | 1 Damm | 1 Lavasee |
| --- | --- | --- |
| ![](island.jpg) | ![](dam.jpg) | ![](lake.jpg) |
| **2 Pumpwerk (3,6 m)** | **2 Terrasse über dem Damm** | **2 vom Ufer aus** |
| ![](works.jpg) | ![](worksFront.jpg) | ![](padWorks.jpg) |
| **3 Nadel (7,2 m), Brücke** | **3 Eckpodest** | **3 im Anflug** |
| ![](needle.jpg) | ![](corner.jpg) | ![](apexNeedle.jpg) |
| **4 Labor (10,8 m)** | **4 Absatz mit Heavy Armor** | **4 bis 6 vom Ufer aus** |
| ![](lab.jpg) | ![](shelf.jpg) | ![](pads.jpg) |
| **5 Kraterring (14,4 m)** | **5 Ecke** | **5 im Anflug** |
| ![](ring.jpg) | ![](ringCorner.jpg) | ![](apexRing.jpg) |
| **6 Krone (18 m)** | **Von der Krone in die Lava** | **6 im Anflug** |
| ![](crown.jpg) | ![](crownDown.jpg) | ![](apexCrown.jpg) |

| Vom Ufer nach oben | Unter der Brücke | Lavafall |
| --- | --- | --- |
| ![](shoreUp.jpg) | ![](shoreUp2.jpg) | ![](fall.jpg) |

## 2 · Layout

Außenmaß 44 × 44 m, Kollision 180° rotationssymmetrisch, sechs Ebenen im Abstand von 3,6 m. 229 Kollisionskörper, 14 Spawns auf fünf Ebenen, 53 Pickups, 8 Pads, 41 Bake-Lichter. Die Navigation hat 419 von höchstens 420 Knoten bei `spacing` 2,6 und meldet keine Warnungen.

```
 NW [L2]===== L2 Nord =====/R2/==[L3] NO      Helix A: Ufer West - R1 - Pumpwerk Nord - R2 - Eckpodest NO - R3 -
  |                               |  \                 Labor Ost - R4 - Ring Süd - R5 - Krone
 R1       Damm Nord    .-Brücke--'   R3       Helix B: dieselbe, um 180° gedreht
  |     /          \  /               |
[L1 W]     Lava  (NADEL)  Lava     [L1 O]     Mitte: offener Schacht, Nadel mit Plattform (L3) und Krone (L6)
  R3 B    \         /                [L4 O]
  |        Damm Süd                  R4
 SW [L3]==/R2 B/===== L2 Süd =====[L2] SO
```

| Ebene | Lauffläche | Auftrag ca. | Besonderheit |
| --- | ---: | ---: | --- |
| 1 Lavaufer | 544 m² | 300 m² | zwei Inseln, Dämme mindestens 3 m breit, Shotgun |
| 2 Pumpwerk | 316 m² | 250 m² | zwei Terrassen mit überdachtem Pumpenhaus, Plasma |
| 3 Nadel | 293 m² | 200 m² | Plattform, zwei Brücken, zwei Eckpodeste, Raketenwerfer |
| 4 Labor | 205 m² | 170 m² | zwei Terrassen, Glaswand als Deckung, Heavy Armor |
| 5 Kraterring | 168 m² | 130 m² | zwei Ringstücke, 3,1 m breit, Railgun |
| 6 Krone | 61 m² | 60 m² | Mega Health, keine Deckung |
| Rampen | 401 m² | – | höchstens 20° steil |

**Mehr Fläche als geplant:** Eine Helix mit gut begehbaren Rampen ist 126 m lang, und jede Ebene braucht Anschluss daran. Ebene 1 fängt außerdem Spieler auf, die im Flug umkehren. Terrasse 2 reicht aus demselben Grund unter die ganze Flugbahn zum Ring.

**Wege:** Jede Ebene hat zwei getrennte Zugänge ohne Pad. Ein Test sperrt jeden einzelnen Navigationsknoten und belegt, dass Spawns, Items und Pads verbunden bleiben. Von jedem Ort sieht man mindestens zwei andere Ebenen.

**Sprungkanten:** helle olivgrüne Linie mit Pfeilspitzen. Dort geht es eine oder zwei Ebenen tiefer. An allen anderen Kanten steht ein Geländer oder eine helle Randmarkierung.

## 3 · Sprungplatten

| Pads | Start | Ziel | Scheitel Füße | Flugzeit | Tempo waagrecht |
| --- | --- | --- | ---: | ---: | ---: |
| 2 × 1 → 2 | (3,4 / 0 / −7,8) | (−2 / 3,6 / −15) | 5,6 m | 1,26 s | 7,1 m/s |
| 2 × 1 → 3 | (11,2 / 0 / 0) | (4,1 / 7,2 / 0) | 9,3 m | 1,50 s | 4,7 m/s |
| 2 × 3 → 5 | (−3,05 / 7,2 / −7) | (−3,9 / 14,4 / −19,45) | 17,0 m | 1,58 s | 7,9 m/s |
| 2 × 4 → 6 | (15,6 / 10,8 / −2,4) | (3 / 18 / −0,2) | 19,6 m | 1,41 s | 9,1 m/s |

Je Zeile ein Vertreter, der zweite entsteht durch Drehung um 180°. Alle acht Flüge landen mittig und von acht Randpunkten aus im Zielfeld und halten 2,12 m Kopffreiheit gegen die Schmuckgeometrie (Test). Die Landefelder sind mindestens 3 × 3 m groß und vor dem Absprung zu sehen.

## 4 · Lava

| Sturz in die Lava | Meldung |
| --- | --- |
| ![](lava-death.jpg) | „KERF VERGLÜHT“, dazu Glutstoß, Ring und Zischen. Der Frag geht an den, der gestoßen hat. |

- **Kein Boden, sondern `killY`:** Der Lavaspiegel liegt bei −1,2 m, `killY` bei −1,4 m. Es gibt keine neue Schadensmechanik.
- **Neues Feld `MapDef.lava`:** Nur die Darstellung liest es, für Texte in Englisch, Deutsch und Polnisch, Glut und Zischen. Geschosse enden sichtbar am Spiegel. Ohne das Feld bleibt alles wie bisher.
- **Was glüht, tötet:** Ein Test vergleicht jede Lavafläche mit der Kollision.
- **Kein Halt über der Lava:** Abgebrochene Säulen im See und die Rinnen unter der Krone lassen niemanden stehen (Test). Eine Rinne hielt im Soak tatsächlich einen Bot fest und ist deshalb gekürzt.

## 5 · Gestaltung und Licht

- **Material:** schwarze sechseckige Basaltsäulen als echte Geometrie, Pflaster aus Sechsecken, helle angesengte Hitzeschilde, Obsidian. Keine Halle, kein Rost, keine Gießerei.
- **Licht zeigt die Höhe:** unten glutrot, oben kühl und blau. Der neue Bake-Wert `climb` färbt das Grundlicht nach Höhe, es gibt kein dynamisches Licht.
- **Olivingrün** (`0x6cff3a`) ist Pads, Routen und Kristallen vorbehalten.
- **Lava:** überwiegend dunkle Kruste mit wandernden Rissen, als Zweig der vorhandenen Level-Animation.
- **Wahrzeichen:** die Nadel mit dem Lavafall, von jeder Ebene aus zu sehen.
- **Zeichen je Ebene:** Ziffer und Symbol, Welle, Pumpenrad, Nadel, Kolben, Ring und Krone.
- **Himmel:** Aschewolken mit Mond als Zweig `ash` im vorhandenen Shader.
- **Ton:** Grollen, blubbernde Lava, Wind am Kraterrand, dazu ortsfeste Quellen für Lavafall und Pumpen. Im Weihnachtsmodus hat die Arena eine eigene Liederfolge.

**Vergleich mit den anderen Arenen**, dieselbe Szene, Balanced. Links oben SLAGWORKS, rechts unten DEEP CALDERA:

![Alle acht Arenen](arenas.jpg)

**Qualitätsprofile**

| | Performance | Balanced | Quality |
| --- | --- | --- | --- |
| Kampf am Ufer | ![](performance-fight.jpg) | ![](fight.jpg) | ![](quality-fight.jpg) |
| Kampf im Schacht | ![](performance-fightDown.jpg) | ![](fightDown.jpg) | ![](quality-fightDown.jpg) |
| Brücke | ![](performance-needle.jpg) | ![](needle.jpg) | ![](quality-needle.jpg) |
| Blick in die Lava | ![](performance-crownDown.jpg) | ![](crownDown.jpg) | ![](quality-crownDown.jpg) |

**Im Spiel:** [Match mit HUD](match.jpg)

**Menü:** Alle acht Karten stehen auf einer Seite in zwei Reihen. Der Greybox-Test liegt mit `?debug=1` als Knopf in der Fußzeile.

| Acht Karten | Mit `?debug=1` |
| --- | --- |
| ![](menu.jpg) | ![](menu-debug.jpg) |

## 6 · Lesbarkeit

Die Bot-Farben verzichten auf Rot, Orange und Olivingrün, auch in der Farbenblind-Palette.

| Standard | Farbenblind | Drei Bots in 15 m Entfernung |
| --- | --- | --- |
| ![](bots-standard.jpg) | ![](bots-colorblind.jpg) | ![](bots-15m.jpg) |

**Pads ohne Farbe erkennbar:** Sechseck mit hellem Rand, Ringe, heller Kern und Richtungspfeil. Health-Pickups sind Kreuze in hellem Mint, der Railgun-Strahl ist weißblau. Beide sind auf den Aufnahmen gut vom Olivingrün zu unterscheiden.

## 7 · Verbesserungsdurchläufe

![Drei Stände von Ufer, Pumpwerk und Kampf](passes.jpg)

Links der erste vollständige Stand, in der Mitte der Stand nach vier Durchläufen, rechts der Endstand.

1. **Deckungssäulen waren glatte schwarze Blöcke, der Himmel zu rot.** Säulen in Bündel mit gefalteten Flanken zerlegt, Wolken nach oben abgekühlt, Kristalle an die Nadel gesetzt.
2. **Bots in Grün und Orange gingen vor Pads und Lava unter.** Paletten auf Magenta, Violett, Petrol, Weiß und Blau umgestellt.
3. **Rauschen im Basalt, blendende Kristalle auf Körperhöhe, Lücken in Säulen.** Texturmaßstab verkleinert, Kristalle über Kopfhöhe, Säulen geschlossen.
4. **Dunkle Böden auf Ebene 1 und 2.** Pflaster aufgehellt und Fugen betont.
5. **Performance wirkte verwaschen.** Fugen, gefaltete Säulen und volle Kristalle gelten jetzt in allen Profilen: 29.489 statt 19.700 Dreiecke, Grenze 35.000. Zwei flackernde Flächen am Antennenmast sind behoben.
6. **Unfaire Flüge.** Wer beim Flug 3 → 5 seitlich auswich, prallte von außen ans Ringgeländer und fiel in die Lava. Die Öffnung ist jetzt 6,5 m breit, der Bogen höher, und darunter liegt die verlängerte Terrasse.

## 8 · Bots

Je Schwierigkeit 96 Matches von 180 s.

| Aufenthalt in %, 7 Bots | Easy | Medium | Hard | Nightmare |
| --- | ---: | ---: | ---: | ---: |
| 1 Lavaufer | 20 | 21 | 17 | 16 |
| 2 Pumpwerk | 20 | 18 | 19 | 19 |
| 3 Nadel | 21 | 27 | 29 | 27 |
| 4 Labor | 19 | 18 | 19 | 21 |
| 5 Kraterring | 15 | 14 | 12 | 14 |
| 6 Krone | 5 | 4 | 3 | 3 |
| Längster Aufenthalt auf der Krone | 73 s | 19 s | 21 s | 16 s |

| Nutzung pro Minute, 7 Bots | Easy | Medium | Hard | Nightmare |
| --- | ---: | ---: | ---: | ---: |
| Pads 1 → 2 | 5,8 | 5,1 | 4,9 | 3,6 |
| Pads 1 → 3 | 4,9 | 8,9 | 13,8 | 12,1 |
| Pads 3 → 5 | 0,8 | 2,3 | 2,0 | 2,7 |
| Pads 4 → 6 | 1,8 | 2,3 | 1,9 | 1,6 |
| Sprünge 5 → 4 / 4 → 2 | 2,9 / 1,3 | 5,4 / 2,8 | 6,2 / 3,1 | 7,1 / 2,9 |
| Sprünge 3 → 1 / 2 → 1 | 1,5 / 5,4 | 1,8 / 5,9 | 2,6 / 6,7 | 1,9 / 6,8 |
| **Frags mit 7 Bots** | 10,5 | 15,8 | 21,6 | 29,6 |
| **Frags mit 10 Bots** | 17,1 | 27,3 | 36,9 | 51,6 |

Jede Ebene und jedes Pad wird auf jeder Stufe genutzt. Auf Nightmare liegt DEEP CALDERA mit 29,6 Frags pro Minute über SUNKEN ARCHIVE (28,3).

**Krone:** kein Dauerposten. Auf Easy blieb einmal ein Bot 73 s, fast durchgehend im Gefecht.

**Stürze im Vergleich zu VOID SPIRE**, 96 Matches je Feld:

| | Easy | Medium | Hard | Nightmare | Summe |
| --- | ---: | ---: | ---: | ---: | ---: |
| DEEP CALDERA, 7 Bots, alle Lavatode | 32 | 71 | 26 | 21 | **150** |
| VOID SPIRE, 7 Bots, alle Stürze | 110 | 190 | 137 | 123 | **560** |
| DEEP CALDERA, 7 Bots, ohne Gegner | 14 | 35 | 4 | 2 | **55** |
| VOID SPIRE, 7 Bots, ohne Gegner | 3 | 17 | 7 | 7 | **34** |
| DEEP CALDERA, 10 Bots, ohne Gegner | 21 | 21 | 4 | 1 | **47** |
| VOID SPIRE, 10 Bots, ohne Gegner | 10 | 34 | 15 | 6 | **65** |

Das Ziel ist erreicht, wenn man die Lavatode ohne Gegner mit allen Stürzen auf VOID SPIRE vergleicht. **Zählt man auf beiden Seiten nur Fälle ohne Gegner, gilt das mit 7 Bots auf Easy und Medium nicht.** Über alle acht Messungen stehen 102 gegen 99. Meist weicht ein Bot im Flug seitlich aus, obwohl niemand trifft. Auf Medium passiert das etwa einmal in drei Matches.

**Waffen:** Auf Nightmare führt die Railgun mit 30 % der Kills vor Pulse Rifle (25 %) und Plasma (21 %). Das entspricht LAST CARAVAN.

**Balance-Sweep:** bestanden. Medium gegen Easy 78 %, Hard gegen Medium 71 %, Nightmare gegen Hard 63 % der Frags.

**Langer Soak:** 20 Seeds mit 7 und mit 10 Nightmare-Bots, je 30 Minuten fortlaufend und verkettet: **79 von 80 Läufen sauber**. Im letzten Fall (Seed 56, zehn Bots, verkettet) pendelt ein Bot im Gefecht länger als 4,5 s auf der Brücke, dieselbe Art wie in HANDOFF §4.1. 30 Frags pro Minute mit sieben und 52 mit zehn Bots.

## 9 · Messwerte

| Budget | DEEP CALDERA | Auftrag | Hartes Limit |
| --- | ---: | ---: | ---: |
| Statische Dreiecke, Balanced und Quality | 46.614 | 55.000 | 60.000 |
| Statische Dreiecke, Performance | 29.489 | 35.000 | 38.000 |
| Statische Draw Calls | 9 | 10 | 10 |
| Draw Calls im Match mit zehn Bots, Spitze | 38 | – | 80 |
| Dreiecke im Match mit zehn Bots, Balanced / Performance | 66.606 / 49.451 | – | 150.000 |
| Shader-Programme, alle Profile | 22, konstant | keine neuen | 24 |
| Texturdaten, Spitze | 33,4 MB | – | 48 MB |
| Level-Texturen aller Arenen | 15,99 MB, unverändert | keine neuen Muster | 16 MB |
| Additive / normale Partikel, Spitze mit zehn Nightmare-Bots | 372 / 50, nichts verworfen | – | 512 / 64 |
| Laden (Desktop, Software-Renderer) | 0,6–0,8 s | – | – |
| Navigationsknoten | 419 | 420 | – |

Es kamen keine neue Textur und kein neues Shader-Programm dazu.

## 10 · Prüfungen

`origin/main` stand während der gesamten Arbeit bei `f5d6836`, der Branch enthält diesen Stand.

| Prüfung | Ergebnis |
| --- | --- |
| `npm run typecheck`, `npm run build` | bestanden |
| `npm test` | 1.374 bestanden, 19 übersprungen (Sweep und Soak, separat gelaufen) |
| `npm run smoke -- --firefight --perf` | bestanden, alle acht Arenen je 90 s und je 60 s mit zehn Nightmare-Bots, dazu das Firefight |
| `npm run test:lighting` | bestanden, 8 Arenen × 5 Ladevorgänge mit zehn Bots |
| `menu-flow.mjs` mit Maus, Tastatur und simuliertem XR-Laser | bestanden, je 14 Matches ohne Lecks |
| `final-audit/leaks.mjs` | bestanden, 27 Wechsel zwischen Lobby, Arenen und Profilen |
| `final-audit/coplanar.mjs` | keine flackernden Flächen in DEEP CALDERA |
| `lighting-benchmark.mjs … --check-layout` | Kollision, Navigation und Sichtlinien der alten Arenen unverändert |
| Geometrie und Bake der sieben alten Arenen und von `proto` | bitgleich zu `f5d6836`, alle drei Profile |
| Balance-Sweep | bestanden |
| Langer Soak, DEEP CALDERA | 79 von 80 Läufen sauber, siehe Abschnitt 8 |
| Langer Soak, sieben alte Arenen | 7 Bots, Seed 1: 13 von 14 sauber. 10 Bots, Seeds 1 bis 3: 42 von 42 sauber |

Neue Tests in `tests/maps/caldera*.test.ts` und `tests/render/lava.test.ts`: Symmetrie, Fläche und Maße, zwei Zugänge je Ebene, keine Sackgassen, Sicht zwischen den Ebenen, Spawn-Abstand zur Lava, Pad-Flüge mittig und von acht Randpunkten, sicherer Boden unter dem Flug zum Ring, Kopffreiheit gegen die Schmuckgeometrie, Geländer, Lavatod und Zurechnung des Frags, kein Halt über der Lava, Lava nur dort, wo sie tötet, Budgets und Bot-Nutzung.

**Aufnahmen wiederholen**

```bash
npm run build && export NODE_PATH=/opt/node22/lib/node_modules
node scripts/lighting-screenshots.mjs <label> balanced '.*' caldera   # auch performance, quality
node scripts/bot-screenshots.mjs <label> caldera
node scripts/polish-match.mjs <label>
```

## 11 · Offene Punkte

**Nur auf einer Quest 3 prüfbar**
- 72 Hz in Balanced und 90 Hz in Performance mit zehn Bots, vor allem beim Blick von der Krone hinunter und vom Ufer hinauf.
- Steile Blicke nach oben: Auf Ebene 1 liegen Gegner bis zu 18 m höher. Ist das für den Nacken auf Dauer angenehm?
- Höhengefühl auf Ring und Krone, vor allem an den offenen Kanten.
- Helligkeit der Lava in den Linsen und Lesbarkeit der dunklen Basaltböden.
- Komfort des Pads zur Krone (9,1 m/s) und des höheren Bogens zum Ring (9,8 m Steighöhe).
- Olivingrün gegen Health-Pickups, dünne Geländer und Seile in der Ferne, Lautstärke der Ambience.

**Spielgefühl**
- Empfohlen sind sechs bis zehn Bots.
- Bots weichen auch im Flug aus und fallen dadurch gelegentlich ohne Treffer in die Lava (Abschnitt 8). Abhilfe wäre eine Änderung der Bot-KI für alle Arenen, die nicht Teil des Auftrags war.
- Selten landet ein Bot nach dem Sprung vom Labor auf einer 1,5 m hohen Deckungssäule und braucht einige Sekunden, bis er herunterfindet (7 Fälle in 192 Matches auf Medium, höchstens 7,8 s).

**Für weitere Arbeit**
- Navigation: noch ein Knoten bis zur Grenze von 420. Neue Laufflächen brauchen Ausschlüsse an anderer Stelle.

**Gefunden, nicht Teil des Auftrags**
- `scripts/arena-previews.mjs` und `scripts/lighting-screenshots.mjs` riefen `items.sync` noch mit alter Signatur auf. Beide sind angepasst, sonst wären keine Aufnahmen möglich gewesen.
- RAIN DISTRICT, langer Soak mit Seed 1, verkettet: derselbe bekannte Befund wie auf `main` (HANDOFF §4.1).
- `scripts/final-audit/coplanar.mjs` meldet kleine überlappende Flächen in CRYO REACTOR und SUNKEN ARCHIVE. Beide Arenen sind unverändert, DEEP CALDERA ist frei davon.
