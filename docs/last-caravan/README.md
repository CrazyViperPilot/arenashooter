# LAST CARAVAN · Karawanenposten im Frachterwrack

![Blick vom Rückgrat auf Triebwerk, Markt und Heckrücken](hub.jpg)

Siebte Arena für ArenaShooter (`caravan`), Branch `claude/stoic-cray-s3zlsz`, gebaut auf `main` bei `655467c`. Alle Formen, Texturen und Töne entstehen im Code. **Keine echte Quest 3 war verfügbar.** Alle Messwerte stammen aus Desktop-Chromium mit Software-Renderer und aus Node. Sie belegen Budgets und Abläufe, aber keine Bildrate auf dem Headset.

[Bereiche](#1--bereiche) · [Layout](#2--layout) · [Sprungplatten](#3--sprungplatten) · [Gestaltung](#4--gestaltung-und-licht) · [Lesbarkeit](#5--lesbarkeit-der-bots) · [Durchläufe](#6--verbesserungsdurchläufe) · [Bots](#7--bots) · [Messwerte](#8--messwerte) · [Prüfungen](#9--prüfungen) · [Offen](#10--offene-punkte)

## 1 · Bereiche

**Schluchtboden (0 m)**

| Markt (NO, Waage) | Wasserturm (SW, Tropfen) |
| --- | --- |
| ![](market.jpg) | ![](water.jpg) |
| **Bug (Winkel)** | **Heck (Ring)** |
| ![](bow.jpg) | ![](stern.jpg) |

**Wrackinneres (0 und +4 m)**

| | Bug | Heck |
| --- | --- | --- |
| Laderaum | ![](holdBow.jpg) | ![](holdStern.jpg) |
| Oberdeck | ![](deckBow.jpg) | ![](deckStern.jpg) |

**Felssims und Hängebrücken (+4,5 m)**

| Nord | Ost | Süd |
| --- | --- | --- |
| ![](ledgeNorth.jpg) | ![](ledgeEast.jpg) | ![](ledgeSouth.jpg) |
| **West** | **Brücke zum Oberdeck** | **Bruchstelle von unten** |
| ![](ledgeWest.jpg) | ![](bridgeNorth.jpg) | ![](break.jpg) |

**Rumpfrücken (+8 m)**

| Bugrücken mit Cockpit | Heckrücken | Triebwerk |
| --- | --- | --- |
| ![](backBow.jpg) | ![](backStern.jpg) | ![](engine.jpg) |

![Überblick von Nordosten](overview.jpg)

Die Kamera im Überblick steht außerhalb der Schlucht. Die Felskrone ist von dort offen, im Spiel sieht man nur ihre Vorderseite.

## 2 · Layout

Außenmaß 44 × 44 m, Kollision 180° rotationssymmetrisch, vier Höhen. 322 Kollisionskörper, 12 Spawns, 56 Pickups, 6 Pads, 38 Bake-Lichter. Die Navigation hat 374 von höchstens 420 Knoten bei `spacing` 2,6 und meldet keine Warnungen.

| Ebene | Höhe | Inhalt |
| --- | --- | --- |
| Schluchtboden | 0 m | zwei offene Flächen (Markt NO, Wasserturm SW), zwei Streifen (NW, SO), Bruchstelle in der Mitte mit Heavy Armor |
| Wrackinneres | 0 / +4 m | je Hälfte Laderaum mit Rampe und Oberdeck, jeweils mindestens drei Ausgänge |
| Felssims | +4,5 m | ringsum, vier Hängebrücken über Klüfte, vier Rampen vom Boden |
| Rumpfrücken | +8 m | zwei Rücken und das verbogene Rückgrat mit Mega Health, Rampen über Bugnase und Heck |

**Zugänge ohne Pad:** Boden, Laderäume, Decks und Simse haben je mindestens vier begehbare Zugänge, die Rücken zwei Rampen. Ein Test sperrt jeden einzelnen Navigationsknoten und belegt, dass Spawns, Items und Pads verbunden bleiben. Es gibt also keine Sackgasse.

**Deckung und Sicht:** Mega Health ist von mindestens drei Vierteln aller Orte außerhalb des Wracks zu sehen. Von jedem Ort auf dem Schluchtboden steht Deckung höchstens 5 m entfernt, das ergibt die geforderten 6 bis 8 m Abstand. Beides sichert ein Test.

**Grenzen:** Felswände ringsum. Unsichtbare Körper gibt es nur über den Oberkanten der Wände, vor dem Triebwerk ab 8,6 m Höhe, als Decke der Schlucht und entlang der sichtbaren Seile der Hängebrücken. Keine dieser Stellen sieht wie ein Weg aus.

**Items:** Mega liegt auf dem Rückgrat, Heavy Armor in der Bruchstelle darunter. Shotgun und Plasma liegen je viermal, Raketenwerfer und Railgun je dreimal.

## 3 · Sprungplatten

| Pads | Start | Ziel | Scheitel Füße | Flugzeit | Tempo waagrecht |
| --- | --- | --- | ---: | ---: | ---: |
| 2 × offene Fläche → Rücken | (10,6 / 0 / −4,9) | (9,6 / 8 / 2,6) | 9,6 m | 1,45 s | 5,2 m/s |
| 2 × Streifen → Sims | (−6,6 / 0 / −12,6) | (2,2 / 4,5 / −19,2) | 6,5 m | 1,32 s | 8,3 m/s |
| 2 × Eckplattform → Rücken | (−16,4 / 4,5 / −16,4) | (−10,2 / 8 / −3,8) | 11,6 m | 1,52 s | 9,2 m/s |

Je Zeile ein Vertreter, der zweite entsteht durch Drehung um 180°. Alle sechs Flüge landen mittig und von acht Randpunkten aus im Zielfeld und halten 2,12 m Kopffreiheit gegen die Schmuckgeometrie (Test). Der Test fand zu hohe Triebwerksränder an den Pads und einen Pickup-Sockel im Landefeld auf dem Rücken. Beides ist behoben. Die Leerlauf-Partikel bleiben auf dem Stand von sechs Pads begrenzt.

| Scheitel über dem Rücken | Scheitel über dem Sims | Scheitel von der Eckplattform |
| --- | --- | --- |
| ![](apexSand.jpg) | ![](apexStrip.jpg) | ![](apexCorner.jpg) |

## 4 · Gestaltung und Licht

- **Farben:** dunkelroter Fels, verbranntes Weiß und Graphit am Rumpf, orangefarbener Abendhimmel. Violett (`0xb25cff`) kommt nur aus Triebwerken und Pads. Der Richtwert `0x9a5cff` lag im Themes-Test zu nah am Ultramarin von SUNKEN ARCHIVE, deshalb ist der Ton etwas wärmer.
- **Vier Bereiche** mit eigener Silhouette und eigenem Zeichen auf Bannern und Türmen:

| Bereich | Zeichen | Farbe | Silhouette |
| --- | --- | --- | --- |
| Bug | Winkel | Petrol und Knochenweiß | Cockpit auf dem Westrand vor der Sonne |
| Heck | Ring | Graphit und Knochenweiß | Haupttriebwerk in der Ostwand |
| Markt | Waage | Krapprot und Safran | Laternenturm mit Spitzdach |
| Wasserturm | Tropfen | Leinen und Petrol | Holztank mit Windrad |

- **Wahrzeichen:** das aufgerissene Haupttriebwerk mit pulsierendem Kern, geborstener Verkleidung und Einschlagkrater.
- **Fels:** Kollision und Optik sind getrennt. Der Körper ist ein einfaches Prisma, die sichtbare Haut faltet dieselbe Fläche zu Gesteinsbändern und steht höchstens 10 cm davor. Ein Test schießt über 5.000 Strahlen von allen Laufwegen und findet keine sichtbare Lücke über 10 cm. Oberhalb von 7,65 m am Rand ist die Felskrone freies Relief.
- **Lange Schatten** entstehen im Bake. Boden und Dächer sind entlang der Sonnenrichtung unterteilt und verfeinern sich an Schattenkanten.
- **Himmel:** Zweig `dusk` im vorhandenen Shader mit tiefer Sonne, Wolkenbändern und Tafelbergen.
- **Stoffe** sind undurchsichtige Geometrie. Kein Partikelsand, der Staub steckt in Nebel und Farbe.
- **Ton:** `ambience_caravan` aus Wind, knackendem Metall und fernen Glocken. Im Weihnachtsmodus hat die Arena eine eigene Liederfolge.

**Vergleich mit den anderen Arenen**, gleiche Szene mit sieben Bots, Balanced:

![SLAGWORKS, CRYO REACTOR, VOID SPIRE, GALE TEMPLE, RAIN DISTRICT, SUNKEN ARCHIVE und LAST CARAVAN](arenas.jpg)

**Qualitätsprofile**

| | Performance | Balanced | Quality |
| --- | --- | --- | --- |
| Kampf im Markt | ![](performance-fight.jpg) | ![](fight.jpg) | ![](quality-fight.jpg) |
| Laderaum | ![](performance-fightHold.jpg) | ![](fightHold.jpg) | ![](quality-fightHold.jpg) |
| Sims | ![](performance-ledgeSouth.jpg) | ![](ledgeSouth.jpg) | ![](quality-ledgeSouth.jpg) |

**Im Spiel:** [Match mit HUD](match.jpg)

**Menü:** Die siebte Karte steht auf der zweiten Seite, mit `?debug=1` zusammen mit `proto`. Die Karten behalten ihre 96 px Höhe, der Blätterknopf misst 130 × 64 px.

| Sieben Karten | Acht Karten mit `?debug=1` |
| --- | --- |
| ![](menu.jpg) | ![](menu-debug.jpg) |

## 5 · Lesbarkeit der Bots

Roter Fels und Abendhimmel waren das Hauptrisiko. Die Bot-Farben verzichten deshalb auf Rot, Orange, Gold und Braun. Für die Farbenblind-Palette gilt dasselbe mit Streifenmustern.

| Schattenseite | Sims vor dem Abendhimmel | Laderaum |
| --- | --- | --- |
| ![](fightShade.jpg) | ![](fightLedge.jpg) | ![](fightHold.jpg) |
| **Zehn Bots, Performance** | **Zehn Bots, Balanced** | **Zehn Bots, Quality** |
| ![](performance-ten.jpg) | ![](ten.jpg) | ![](quality-ten.jpg) |
| **Standard** | **Farbenblind** | **Drei Bots in 15 m Entfernung** |
| ![](bots-standard.jpg) | ![](bots-colorblind.jpg) | ![](bots-15m.jpg) |

## 6 · Verbesserungsdurchläufe

![Drei Stände des Rückgrats und des Westsimses](passes.jpg)

Links der erste Stand mit Fels und Himmel, in der Mitte der Stand mit Wrack, rechts der Endstand. Nach jedem Durchlauf wurden feste Ansichten neu gerendert und angesehen.

1. **Fels sah aus wie Ziegelmauern, Texturschlieren, Schlitz zwischen Wand und Felskrone.** Blöcke durch gefaltete Gesteinsbänder ersetzt, eigene Texturkoordinaten, Krone auf die Wandoberkante gesetzt, Wolken in Bändern statt Strahlen.
2. **Wrack leer, Stoffe grau, schwarze Containerrippen.** Rippen, Bullaugen, aufgerissene Kanten, Markierungen und Ausrüstung ergänzt, Stoffe auf eine dunklere Grundfarbe mit kräftigeren Tönen gestellt, Schmuck vor die Kollisionskörper gerückt.
3. **Sichtbare Lücken bis 30 cm.** Der neue Strahlentest fand sie an Markisen, Turmdach, Kisten und einer eingekerbten Deckplatte. Alle geschlossen. `validateMap` lehnt eingekerbte Prismen jetzt ab.
4. **Schlitz an der hohen Felsnadel, kahler Boden, verstellte Kameras.** Felsschichten dicht gesetzt, trockenes Gras und Teppiche ergänzt, Containernummern auf Schilder gesetzt.
5. **Triebwerk halb unsichtbar, Decks zu dunkel.** Mantel und Trichter waren falsch herum gewickelt, Fels stach durch den Kern. Neu aufgebaut, mit Krater, Ruß und Glutlicht. Stärkere Lampen in Laderäumen und Decks.

## 7 · Bots

Zehn Matches von je 180 s mit sieben Bots pro Schwierigkeit.

| Aufenthalt in % | Easy | Medium | Hard | Nightmare |
| --- | ---: | ---: | ---: | ---: |
| Markt / Wasserturm | 9,7 / 9,8 | 9,9 / 11,3 | 9,0 / 9,5 | 8,2 / 7,8 |
| Streifen NW / SO | 6,9 / 5,3 | 4,5 / 4,7 | 6,0 / 5,9 | 5,9 / 5,1 |
| Bruchstelle | 2,6 | 4,5 | 3,9 | 2,4 |
| Laderaum Bug / Heck | 2,5 / 2,6 | 3,9 / 3,7 | 5,4 / 5,6 | 5,0 / 5,4 |
| Oberdeck Bug / Heck | 1,4 / 1,2 | 1,1 / 0,9 | 1,9 / 2,7 | 1,7 / 2,6 |
| Simse N / O / S / W | 3,6 / 5,0 / 3,5 / 4,8 | 2,6 / 3,5 / 2,1 / 3,0 | 3,8 / 2,4 / 3,4 / 2,3 | 3,7 / 2,7 / 3,8 / 2,9 |
| Eckplattformen NO / SO / SW / NW | 3,1 / 2,9 / 3,2 / 2,1 | 2,4 / 1,9 / 2,1 / 1,9 | 2,7 / 2,9 / 2,5 / 2,9 | 3,0 / 3,8 / 2,9 / 3,7 |
| Hängebrücken | 10,2 | 10,2 | 8,5 | 8,6 |
| Rücken Bug / Heck | 5,3 / 6,2 | 8,1 / 8,2 | 5,0 / 4,6 | 5,5 / 5,6 |
| Rückgrat mit Mega Health | 2,1 | 2,0 | 1,0 | 0,8 |
| Rampen und Oberseiten | 5,9 | 7,7 | 8,0 | 9,1 |

| Nutzung pro Minute | Easy | Medium | Hard | Nightmare |
| --- | ---: | ---: | ---: | ---: |
| Pads Markt / Wasserturm → Rücken | 6,3 / 4,5 | 7,6 / 9,4 | 6,3 / 6,2 | 6,1 / 4,8 |
| Pads Streifen NW / SO → Sims | 1,2 / 1,3 | 1,5 / 1,3 | 2,3 / 1,5 | 1,8 / 1,9 |
| Pads Eckplattform NW / SO → Rücken | 1,7 / 1,8 | 2,3 / 2,6 | 1,3 / 1,6 | 2,2 / 2,3 |
| Sprünge Sims → Schluchtboden | 5,4 | 9,5 | 13,5 | 12,4 |
| Mega Health / Heavy Armor | 1,1 / 0,4 | 1,2 / 1,4 | 1,2 / 1,6 | 1,0 / 1,3 |
| Frags | 8,6 | 14,1 | 22,4 | 31,8 |

Kein Bereich bleibt leer, alle sechs Pads sind auf jeder Stufe in Gebrauch, niemand stürzt aus der Arena. Kein Bot stand in diesen 40 Matches länger als 3,1 s fest.

**Railgun:** Offene Sichtlinien waren das zweite Hauptrisiko. Im Balance-Sweep kommt sie von Easy bis Nightmare auf 11 / 11 / 28 / 30 % der Kills. Das liegt unter CRYO REACTOR (31 / 33 % auf Hard und Nightmare) und auf dem Stand von VOID SPIRE (26 / 31 %). Auf Nightmare führt das Pulse Rifle mit 35 %, auf Hard liegt die Railgun knapp vor der Shotgun (24 %).

**Balance-Sweep:** bestanden. Medium gegen Easy 74 %, Hard gegen Medium 72 %, Nightmare gegen Hard 62 % der Frags.

**Langer Soak:** elf Seeds mit sieben und neun Seeds mit zehn Nightmare-Bots, je 30 Minuten fortlaufend und verkettet: 40 von 40 Läufen sauber, längster Stillstand 3,0 s, 33 Frags pro Minute mit sieben und 56 mit zehn Bots.

## 8 · Messwerte

| Budget | LAST CARAVAN | Auftrag | Hartes Limit |
| --- | ---: | ---: | ---: |
| Statische Dreiecke, Balanced und Quality | 51.235 | 55.000 | 60.000 |
| Statische Dreiecke, Performance | 20.084 | 35.000 | 38.000 |
| Statische Draw Calls | 8 | 10 | 10 |
| Draw Calls im Match mit zehn Bots, Spitze | 36 | – | 80 |
| Dreiecke im Match mit zehn Bots, Balanced / Performance | 71.555 / 40.318 | – | 150.000 |
| Shader-Programme, Balanced und Quality / Performance | 24 / 23, konstant | 24 | 24 |
| Texturdaten, Spitze | 30,5 MB | – | 48 MB |
| Additive / normale Partikel, Spitze mit zehn Nightmare-Bots | 368 / 48, nichts verworfen | – | 512 / 64 |
| Laden (Desktop, Software-Renderer) | 0,6–1,4 s | – | – |
| Navigationsknoten | 374 | 420 | – |

Es kamen keine neue Textur und kein neues Shader-Programm dazu.

## 9 · Prüfungen

`origin/main` stand während der gesamten Arbeit bei `655467c`, der Branch enthält diesen Stand.

| Prüfung | Ergebnis |
| --- | --- |
| `npm run typecheck`, `npm run build` | bestanden |
| `npm test` | 1.073 bestanden, 17 übersprungen (Sweep und Soak, separat gelaufen) |
| `npm run smoke` | bestanden, alle sieben Arenen je 90 s |
| `npm run smoke -- --firefight --perf` | bestanden, zehn Nightmare-Bots je Arena, keine verworfenen Partikel |
| `npm run test:lighting` | bestanden, 7 Arenen × 5 Ladevorgänge mit zehn Bots |
| `lighting-benchmark.mjs … --check-layout` | Kollision, Navigation und Sichtlinien der alten Arenen unverändert |
| Geometrie und Bake der sechs alten Arenen | bitgleich zu `655467c`, beide Rasterweiten |
| Balance-Sweep | bestanden |
| Langer Soak, LAST CARAVAN | 40 von 40 Läufen sauber |
| Langer Soak, sechs alte Arenen, Seed 1 | 11 von 12 Läufen sauber, siehe Abschnitt 10 |

Der Bitvergleich fand eine versehentlich geänderte Lampenfarbe in SUNKEN ARCHIVE. Sie ist zurückgesetzt, danach waren alle sechs Arenen gleich.

Neue Tests in `tests/maps/caravan*.test.ts`: Symmetrie, Zugänge je Ebene ohne Pads, drei Ausgänge je Laderaum und Deck, keine Sackgassen, Sicht auf Mega Health, Deckungsabstand, Pad-Flüge mittig und von acht Randpunkten, Kopffreiheit gegen die Schmuckgeometrie, Laufwege frei von Schmuck, sichtbarer Boden unter jedem Knoten, Optik höchstens 10 cm neben der Kollision, Windrad, Helligkeit in Körperhöhe, Sonnenrichtung, Budgets und Bot-Nutzung. Dazu ein Test, dass `validateMap` eingekerbte Prismen ablehnt.

**Aufnahmen wiederholen**

```bash
npm run build && export NODE_PATH=/opt/node22/lib/node_modules
node scripts/lighting-screenshots.mjs <label> balanced '.*' caravan   # auch performance, quality
node scripts/bot-screenshots.mjs <label> caravan
node scripts/polish-match.mjs <label>
```

## 10 · Offene Punkte

**Nur auf einer Quest 3 prüfbar**
- 72 Hz in Balanced und 90 Hz in Performance mit zehn Bots, vor allem vom Rückgrat und vom Sims mit Blick über die ganze Schlucht.
- Lesbarkeit im Headset: Bots vor rotem Fels im Schatten und gegen die tiefe Sonne.
- Komfort der Eckpads mit 9,2 m/s und 11,6 m Scheitelhöhe.
- Flimmern feiner Linien: Seile, Brückenplanken, Windrad in der Ferne.
- Pulsieren des Triebwerks und Lautstärke der Ambience.

**Spielgefühl**
- Empfohlen sind fünf bis zehn Bots.
- Violette Pads und Mega Health liegen im Farbton nah beieinander. Form und Höhe unterscheiden sie, im Headset bitte gegenprüfen.

**Gefunden, nicht Teil des Auftrags**
- RAIN DISTRICT, langer Soak mit Seed 1, verkettete Matches: ein Bot steht 4,52 s, die Grenze liegt bei 4,5 s. `main` bei `655467c` zeigt ohne diesen Branch denselben Befund (HANDOFF §4.1). Vorhandene Arenen sollten unverändert bleiben, deshalb ist nichts angepasst.
