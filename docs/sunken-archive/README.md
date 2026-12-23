# SUNKEN ARCHIVE · Bibliothek in der Tiefsee

![Blick vom Balkon über Brücke, Globus und Lesesaal](apexBalcony.jpg)

Sechste Arena für ArenaShooter (`archive`), Branch `claude/modest-faraday-l1pttw`, gebaut auf `main` bei `26f6487` und zusammengeführt mit `998fcff` (bis zu zehn Bots). Alle Formen, Texturen und Töne entstehen im Code. **Keine echte Quest 3 war verfügbar.** Alle Messwerte stammen aus Desktop-Chromium mit Software-Renderer und aus Node. Sie belegen Budgets und Abläufe, aber keine Bildrate auf dem Headset.

[Bereiche](#1--bereiche) · [Layout](#2--layout) · [Sprungplatten](#3--sprungplatten) · [Gestaltung](#4--gestaltung-und-licht) · [Lesbarkeit](#5--lesbarkeit-der-bots) · [Durchläufe](#6--verbesserungsdurchläufe) · [Bots](#7--bots) · [Messwerte](#8--messwerte) · [Prüfungen](#9--prüfungen) · [Offen](#10--offene-punkte)

## 1 · Bereiche

**Lesesaal (−2 m) und Hauptebene (0 m)**

| Lesesaal | Haupttreppe | Umgang unter der Galerie |
| --- | --- | --- |
| ![](room.jpg) | ![](stairs.jpg) | ![](walkNorth.jpg) |

**Vier Sammlungen**

| Kompass (NO) | Wellen (SO) |
| --- | --- |
| ![](rowsNE.jpg) | ![](rowsSE.jpg) |
| **Nautilus (SW)** | **Mond (NW)** |
| ![](rowsSW.jpg) | ![](rowsNW.jpg) |

**Studierzimmer (+4,5 m)**

| Kompass | Wellen |
| --- | --- |
| ![](studyNE.jpg) | ![](studySE.jpg) |
| **Nautilus** | **Mond** |
| ![](studySW.jpg) | ![](studyNW.jpg) |

**Regaldächer (+3 m), Galerie (+4,5 m) und Brücken (+9 m)**

| Regaldächer | Galerie Ost | Galerie Nordost |
| --- | --- | --- |
| ![](tops.jpg) | ![](galleryEast.jpg) | ![](galleryNE.jpg) |
| **Lange Sichtlinie** | **Balkon** | **Brückenkreuz mit Mega Health** |
| ![](longLine.jpg) | ![](balcony.jpg) | ![](hub.jpg) |

| Globus von unten | Fenster mit Wal | Überblick |
| --- | --- | --- |
| ![](up.jpg) | ![](sea.jpg) | ![](overview.jpg) |

## 2 · Layout

Achteck mit 21,2 m Abstand von der Mitte zu jeder Wand, Außenmaß 44 × 44 m, Kollision 180° rotationssymmetrisch, fünf Höhen. 322 Kollisionskörper, 12 Spawns, 57 Pickups, 6 Pads, 67 Bake-Lichter. Die Navigation hat 389 von höchstens 420 Knoten bei `spacing` 3,4 und meldet keine Warnungen.

| Ebene | Höhe | Inhalt |
| --- | --- | --- |
| Lesesaal | −2 m | Achteck unter dem Globus, zwei Treppen, zwei Lesetische, Heavy Armor, zwei Pads. Das Wasser ist nur gemalt |
| Hauptebene | 0 m | Ring um den Lesesaal, je Viertel drei radiale Regalreihen mit Lücken, acht Gassen, äußerer Umgang |
| Regaldächer | +3 m | Reihen in NO und SW mit Planken verbunden, ohne Geländer |
| Rundgalerie | +4,5 m | ringsum 4,2 m breit, vier Studierzimmer mit je zwei Türen |
| Brücken | +9 m | gekreuzt über dem Globus mit Mega Health, Balkone im Norden und Süden |

**Zugänge ohne Pad:** zwei Treppen in den Lesesaal, vier zur Galerie, vier kurze von der Galerie auf die Regaldächer, zwei von der Galerie auf die Brücken. Ein Test sperrt jeden einzelnen Navigationsknoten und belegt, dass Spawns, Items und Pads verbunden bleiben. Es gibt also keine Sackgasse.

**Begründete Abweichungen vom Auftrag**
- Begehbar sind die 3 m hohen Reihen in NO und SW. Die Reihen in SO und NW sind 3,6 m hoch und geschlossen. So bleibt der Weg über die Dächer eine erkennbare Abkürzung zwischen zwei Seiten der Galerie und kein zweites Stockwerk.
- Die Studierzimmer liegen hinter den vier schrägen Wänden, innerhalb der 44 × 44 m. Die Galerie bleibt dadurch frei für die lange Sichtlinie von rund 38 m.

**Items:** Mega liegt auf dem Brückenkreuz, Heavy Armor im Lesesaal darunter. Shotgun und Plasma liegen je viermal, Raketenwerfer und Railgun je dreimal. Neben jeder Waffe liegt leichte Rüstung oder eine zweite Waffe, sonst warten Bots neben einem leeren Sockel.

## 3 · Sprungplatten

| Pads | Start | Ziel | Scheitel Füße | Flugzeit | Tempo waagrecht |
| --- | --- | --- | ---: | ---: | ---: |
| 2 × Hauptebene → Balkon | (−4,4 / 0 / −10,8) | (−2,2 / 9 / −19,2) | 10,6 m | 1,51 s | 5,8 m/s |
| 2 × Lesesaal → Galerie SO / NW | (4,5 / −2 / 2,95) | (13,9 / 4,5 / 13,9) | 8,0 m | 1,68 s | 8,6 m/s |
| 2 × Gasse → Galerie O / W | (12,6 / 0 / −2,9) | (19,5 / 4,5 / −3) | 7,1 m | 1,43 s | 4,8 m/s |

Je Zeile ein Vertreter, der zweite entsteht durch Drehung um 180°. Alle sechs Flüge landen mittig und von acht Randpunkten aus im Zielfeld und halten 2,12 m Kopffreiheit gegen die Schmuckgeometrie (Test). Dieser Test fand zwei Lampen in der Flugbahn, beide sind entfernt.

| Scheitel über dem Balkon | Scheitel über der Galerie | Scheitel über der Gasse |
| --- | --- | --- |
| ![](apexBalcony.jpg) | ![](apexGallery.jpg) | ![](apexAisle.jpg) |

## 4 · Gestaltung und Licht

- **Farben:** dunkles Eichenholz, Messing und heller Stein. Leitfarbe ist Ultramarin (`0x3f6fff`) für Meer, Wasser, Pads und Wegzeichen, warme Leselampen sind der Gegenpol. Kein Cyan, keine Keramik, keine Laborformen.
- **Vier Sammlungen** zur Orientierung, auf Regalen, Bannern, Fenstern, Teppichen und Medaillons:

| Ecke | Zeichen | Farbe | Regalform | Lampe |
| --- | --- | --- | --- | --- |
| NO | Kompass | Ocker | Schubladen, flacher Abschluss | Laterne |
| SO | Wellen | Grün | Waben mit Schriftrollen, Rundgiebel | Kugel |
| SW | Nautilus | Weinrot | beleuchtete Nischen | Fächer |
| NW | Mond | Violett | Gitter, Spitzgiebel | Kegel |

- **Globus:** Messingringe, gemalte Kontinente, leuchtendes Gradnetz, das im vorhandenen Leuchtprogramm langsam pulsiert.
- **Kuppel:** undurchsichtige Rippen und Ringe, dazwischen offene Felder zum vorhandenen Himmel-Shader mit neuem Zweig `sea` (Lichtstrahlen, bewegte Oberfläche, Dunkelheit in der Tiefe). Kein transparentes Glas.
- **Wasser:** undurchsichtige dunkle Fläche mit gemalten, bewegten Lichtlinien.
- **Meer:** drei Riffketten und zwei Wale, die langsam ziehen, als einfache Silhouetten.
- **Bücher:** Blöcke mit Farbvariation in den Vertexfarben. Neues Muster `wood` (128²), für die Buchrücken feiner wiederholt.
- **Ton:** `ambience_archive` aus dumpfem Wasserdruck, knarrendem Metall und einzelnen Tropfen. Im Weihnachtsmodus hat die Arena eine eigene Liederfolge.

**Vergleich mit den anderen Arenen**, gleiche Szene mit sieben Bots, Balanced:

![SLAGWORKS, CRYO REACTOR, VOID SPIRE, GALE TEMPLE, RAIN DISTRICT und SUNKEN ARCHIVE](arenas.jpg)

**Qualitätsprofile**

| | Performance | Balanced | Quality |
| --- | --- | --- | --- |
| Kampf | ![](performance-fight.jpg) | ![](fight.jpg) | ![](quality-fight.jpg) |
| Lesesaal | ![](performance-roomFight.jpg) | ![](roomFight.jpg) | ![](quality-roomFight.jpg) |
| Galerie | ![](performance-galleryFight.jpg) | ![](galleryFight.jpg) | ![](quality-galleryFight.jpg) |
| Studierzimmer | ![](performance-studyNE.jpg) | ![](studyNE.jpg) | ![](quality-studyNE.jpg) |

**Im Spiel:** [Match mit HUD](match.jpg)

**Menü:** Sechs Karten füllen die beiden Reihen. Mit `?debug=1` sind es sieben, dann blättert ein Knopf von 130 × 64 px in der Titelzeile. Alle Karten behalten ihre Größe von 96 px Höhe, die gewählte Arena bestimmt die Seite beim Öffnen.

| Sechs Karten | Sieben Karten mit `?debug=1` |
| --- | --- |
| ![](menu.jpg) | ![](menu-debug.jpg) |

## 5 · Lesbarkeit der Bots

Dunkles Holz war das Hauptrisiko. Dagegen wirken heller Steinboden, Lampen an den Regalenden, gedämpfte Buchrücken und zehn eigene Bot-Farben je Palette ohne Braun, Gold und Blau. Geprüft wurden sieben Bots in allen acht Gassen und in allen drei Profilen, dazu ein volles Match mit zehn Bots.

![Sieben Bots in allen acht Regalgassen, Performance](aisles-performance.jpg)

![Sieben Bots in allen acht Regalgassen, Balanced](aisles-balanced.jpg)

![Sieben Bots in allen acht Regalgassen, Quality](aisles-quality.jpg)

| Zehn Bots, Performance | Zehn Bots, Balanced | Zehn Bots, Quality |
| --- | --- | --- |
| ![](performance-tenAisle.jpg) | ![](tenAisle.jpg) | ![](quality-tenAisle.jpg) |
| **Standard** | **Farbenblind** | **Drei Bots in 25 m Entfernung** |
| ![](bots-standard.jpg) | ![](bots-colorblind.jpg) | ![](bots-25m.jpg) |

## 6 · Verbesserungsdurchläufe

![Erster Stand, Stand nach Durchlauf 3 und Endstand](passes.jpg)

Links der erste Stand mit Schmuck, in der Mitte der Stand nach dem dritten Durchlauf, rechts der Endstand. Nach jedem Durchlauf wurden feste Ansichten neu gerendert und angesehen.

1. **Bücher schwarz, Mauerwerk fehlte.** Die Bake-Strahlen starteten im Inneren der Regalkörper. Alle Schreinerarbeiten stehen jetzt 10 cm vor ihrem Körper. Messing ohne Plattenfugen, dunklerer Stein, Küstenlinien statt Blöcken auf dem Globus.
2. **Schlitze hinter den Regalböden, leeres Meer, 62.000 Dreiecke.** Durchgehende Rückwände, Riffe und Lichtstrahlen, Stoffe ohne Holzmaserung, Raster und Medaillons vereinfacht.
3. **Lampen flach, Brückentreppen als dunkle Mauer, Kameras zu weit weg.** Verlauf auf den Lampenschirmen, Eichenverkleidung, Gassenkameras direkt an den Regalen.
4. **Teppiche flach und zu hell, Treppen als kahle Kästen über den Gassen, ein Bot in Holzfarbe.** Gerahmte Teppiche in der Farbe der Sammlung, Messingkanten unter den Treppen, blassrosa Bot-Farbe durch helles Violett ersetzt.

## 7 · Bots

Zehn Matches von je 180 s mit sieben Bots pro Schwierigkeit, auf dem zusammengeführten Stand.

| Aufenthalt in % | Easy | Medium | Hard | Nightmare |
| --- | ---: | ---: | ---: | ---: |
| Lesesaal | 7,4 | 10,8 | 7,9 | 6,0 |
| Innerer Ring | 13,4 | 16,7 | 13,2 | 12,0 |
| Regale NO / SO | 6,3 / 4,2 | 9,4 / 7,3 | 7,3 / 7,6 | 7,3 / 6,6 |
| Regale SW / NW | 6,8 / 3,8 | 9,6 / 7,0 | 6,5 / 5,9 | 6,9 / 6,9 |
| Regaldächer NO / SW | 1,8 / 2,0 | 1,8 / 1,5 | 1,7 / 1,7 | 1,1 / 1,6 |
| Galerie N / O / S / W | 6,7 / 4,1 / 5,0 / 4,7 | 2,1 / 2,5 / 2,1 / 2,1 | 3,5 / 1,1 / 3,2 / 1,3 | 3,2 / 1,4 / 3,6 / 1,1 |
| Galerie NO / SO / SW / NW | 3,7 / 4,8 / 3,4 / 5,0 | 2,3 / 2,5 / 2,3 / 2,4 | 2,9 / 3,7 / 3,0 / 3,7 | 3,6 / 4,2 / 4,2 / 4,6 |
| Zimmer NO / SO / SW / NW | 0,7 / 1,0 / 0,8 / 1,0 | 1,3 / 1,2 / 1,2 / 1,3 | 2,0 / 1,4 / 1,8 / 1,7 | 2,3 / 1,9 / 2,2 / 2,0 |
| Treppen | 5,5 | 5,4 | 5,8 | 4,9 |
| Brücken / Balkone | 6,2 / 1,9 | 5,9 / 1,3 | 9,9 / 3,2 | 8,9 / 3,5 |

| Nutzung pro Minute | Easy | Medium | Hard | Nightmare |
| --- | ---: | ---: | ---: | ---: |
| Balkonpads N / S | 1,8 / 1,3 | 3,1 / 2,6 | 12,5 / 7,8 | 10,2 / 9,0 |
| Lesesaalpads O / W | 0,3 / 0,6 | 1,1 / 0,5 | 0,8 / 0,5 | 0,5 / 0,4 |
| Gassenpads O / W | 3,8 / 3,6 | 4,8 / 3,3 | 1,5 / 1,3 | 1,7 / 0,7 |
| Sprünge Regaldach → Boden | 3,0 | 6,3 | 6,8 | 6,3 |
| Sprünge in den Lesesaal | 4,3 | 8,5 | 9,4 | 9,1 |
| Mega Health / Heavy Armor | 0,9 / 0,6 | 0,9 / 1,5 | 1,0 / 1,6 | 0,8 / 1,4 |
| Frags | 8,0 | 13,9 | 21,5 | 28,5 |

Kein Bereich bleibt leer, alle sechs Pads sind auf jeder Stufe in Gebrauch, niemand stürzt aus der Arena. Kein Bot stand in diesen 40 Matches länger als 2,4 s fest.

**Balance-Sweep:** bestanden. Medium gegen Easy 79 %, Hard gegen Medium 69 %, Nightmare gegen Hard 67 % der Frags. Auf Nightmare verteilen sich die Kills auf Pulse 24 %, Shotgun 19 %, Plasma 29 %, Rakete 9 % und Railgun 20 %.

**Langer Soak:** zehn Seeds mit sieben und zehn Seeds mit zehn Nightmare-Bots, je 30 Minuten fortlaufend und verkettet: 40 von 40 Läufen sauber, längster Stillstand 2,5 s.

## 8 · Messwerte

| Budget | SUNKEN ARCHIVE | Auftrag | Hartes Limit |
| --- | ---: | ---: | ---: |
| Statische Dreiecke, Balanced und Quality | 54.554 | 55.000 | 60.000 |
| Statische Dreiecke, Performance | 34.759 | 35.000 | 38.000 |
| Statische Draw Calls | 9 | 10 | 10 |
| Draw Calls im Match mit zehn Bots, Spitze | 36 | – | 80 |
| Dreiecke im Match mit zehn Bots, Balanced / Performance | 73.466 / 53.473 | – | 150.000 |
| Shader-Programme, Balanced und Quality / Performance | 24 / 23, konstant | 24 | 24 |
| Texturdaten, Spitze | 30,5 MB | – | 48 MB |
| Additive / normale Partikel, Spitze mit zehn Nightmare-Bots | 371 / 49, nichts verworfen | – | 512 / 64 |
| Laden (Desktop, Software-Renderer) | 1,0–1,8 s | – | – |
| Navigationsknoten | 389 | 420 | – |

Die Texturen aller Arenen zusammen stehen bei 15,99 von 16,00 MB. Holz und Buchrücken teilen sich ein Muster von 128 × 128 Pixeln.

## 9 · Prüfungen

Alle Prüfungen liefen nach dem Zusammenführen mit `main` bei `998fcff`.

| Prüfung | Ergebnis |
| --- | --- |
| `npm run typecheck`, `npm run build` | bestanden |
| `npm test` | 1.030 bestanden, 15 übersprungen (Sweep und Soak, separat gelaufen) |
| `npm run smoke -- --firefight --perf` | bestanden, alle sechs Arenen: 90 s mit drei Bots, 60 s mit zehn Nightmare-Bots und 60 s Dauerfeuer, keine verworfenen Partikel, keine Lecks |
| `npm run test:lighting` | bestanden, 6 Arenen × 5 Ladevorgänge mit zehn Bots |
| `lighting-benchmark.mjs … --check-layout` | Kollision, Navigation und Sichtlinien der fünf alten Arenen unverändert |
| Geometrie, Bake und Themen der fünf alten Arenen | bitgleich zu `998fcff`, beide Rasterweiten |
| Balance-Sweep | bestanden |
| Langer Soak, SUNKEN ARCHIVE | 40 von 40 Läufen sauber |
| Langer Soak, fünf alte Arenen, Seed 1 | 9 von 10 Läufen sauber, siehe Abschnitt 10 |

`npm run smoke -- --firefight --perf` braucht in der Cloud über zehn Minuten. Zwei frühere Läufe brachen an einem Zeitlimit der Kommandozeile ab, nicht am Spiel.

Neue Tests in `tests/maps/archive*.test.ts`: Symmetrie, Zugänge je Ebene ohne Pads, keine Sackgassen, zwei Türen je Zimmer, Abstände der Spawns und Items, Pad-Flüge mittig und von acht Randpunkten, Kopffreiheit gegen die Schmuckgeometrie, Laufwege frei von Schmuck, sichtbarer Boden unter jedem Knoten, bewegte Wale, Helligkeit in Körperhöhe, Budgets und Bot-Nutzung.

**Aufnahmen wiederholen**

```bash
npm run build && export NODE_PATH=/opt/node22/lib/node_modules
node scripts/lighting-screenshots.mjs <label> balanced '.*' archive   # auch performance, quality
node scripts/bot-screenshots.mjs <label> archive
node scripts/polish-match.mjs <label>
```

## 10 · Offene Punkte

**Nur auf einer Quest 3 prüfbar**
- 72 Hz in Balanced und 90 Hz in Performance mit zehn Bots, vor allem vom Balkon mit Blick über den ganzen Saal.
- Dunkles Holz im Headset: Bots in den Gassen und unter der Galerie.
- Komfort des Flugs auf den Balkon (9 m Höhe) und des Lesesaalpads mit 8,6 m/s.
- Flimmern feiner Linien: Messinggeländer, Fenstersprossen, Holzmaserung in der Ferne.
- Bewegung der Lichtlinien im Wasser direkt unter den Füßen, Wirkung der Wale in Stereo, Lautstärke der Ambience.

**Spielgefühl**
- Die beiden Pads im Lesesaal nutzen Bots am wenigsten, etwa einmal je zwei Minuten und Pad. Als Fluchtweg für Spieler bleiben sie sinnvoll.
- Auf Easy meiden Bots die Studierzimmer weitgehend (je rund 1 %).
- Empfohlen sind fünf bis zehn Bots.

**Gefunden, nicht Teil des Auftrags**
- RAIN DISTRICT, langer Soak mit Seed 1, verkettete Matches: Ein kämpfender Bot bewegt sich 4,52 s lang auf dem Balkon kaum vom Fleck, die Grenze liegt bei 4,5 s. `main` bei `998fcff` zeigt ohne diesen Branch denselben Befund. Vorhandene Arenen sollten unverändert bleiben, deshalb ist nichts angepasst.
