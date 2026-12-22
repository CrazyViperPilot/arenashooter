# GALE TEMPLE · Windtempel und Turbinenkraftwerk

![Zentralhalle mit Windsäule, Galerie und Treppenbrücke](hall.jpg)

Vierte Arena für ArenaShooter (`temple`), gebaut auf `main` bei `222c542`, Branch `claude/kind-carson-2ftlxw`. Alle Formen, Texturen und Töne entstehen im Code. **Keine echte Quest 3 war verfügbar.** Alle Messwerte stammen aus Desktop-Chromium mit Software-Renderer und aus Node. Sie belegen Budgets und Abläufe, aber keine Bildrate auf dem Headset.

[Räume](#1--räume-und-gänge) · [Layout](#2--layout) · [Sprungplatten](#3--sprungplatten) · [Gestaltung](#4--gestaltung-und-licht) · [Durchläufe](#5--verbesserungsdurchläufe) · [Bots](#6--bots) · [Messwerte](#7--messwerte) · [Prüfungen](#8--prüfungen) · [Offen](#9--offene-punkte)

## 1 · Räume und Gänge

Jeder Eckraum hat eine eigene Funktion, eine eigene Silhouette, ein Zeichen und eine Farbe. Zeichen und Farbe stehen auch auf den Gangwänden, die zu ihm führen.

| Raum | Boden | Galerie |
| --- | --- | --- |
| **Nordost · Turbinenhalle**, Rotorblatt, Ocker | ![](turbine.jpg) | ![](turbineUpper.jpg) |
| **Südost · Zisterne**, Wellen, Indigo | ![](cistern.jpg) | ![](cisternUpper.jpg) |
| **Südwest · Archiv**, Schriftzeilen, Weinrot | ![](archive.jpg) | ![](archiveUpper.jpg) |
| **Nordwest · Glockenkammer**, Glocke, Umbra | ![](bells.jpg) | ![](bellsUpper.jpg) |

| Gang | Laufweg | Steg |
| --- | --- | --- |
| Ost | ![](corridorEast.jpg) | ![](catwalkEast.jpg) |
| Nord / Süd | ![](corridorNorth.jpg) | ![](catwalkSouth.jpg) |

| Blick nach oben im Gang | Blick nach oben in der Halle | Stichgang Nord |
| --- | --- | --- |
| ![](corridorUp.jpg) | ![](hallUp.jpg) | ![](stubNorth.jpg) |

| Hallengalerie mit Windrotor | Hohe Plattform mit Mega Health | Lange Sichtlinie Ost-West |
| --- | --- | --- |
| ![](hallGallery.jpg) | ![](platform.jpg) | ![](longLine.jpg) |

## 2 · Layout

Außenmaß 44 × 44 m, Kollision 180° rotationssymmetrisch, drei Ebenen auf 0, 4,5 und 9 m. 363 Kollisionskörper, 10 Spawns, 57 Pickups, 12 Pads, 66 Bake-Lichter. Die Navigation hat 401 von höchstens 420 Knoten bei `spacing` 2,5 und meldet keine Warnungen.

| Bereich | Maß | Höhe | Inhalt |
| --- | --- | --- | --- |
| Eckräume (4) | 12 × 12 m | 12 m | L-Galerie auf 4,5 m, Treppe an der Innenwand, Aufwindschacht, Balkon mit Ringpad |
| Ringgänge (4) | 17 × 5 m | 10,5 m | Laufweg, seitlicher Steg 2,6 m breit, Landebucht, Querbrücke zum Stichgang |
| Stichgänge N, S | 9 × 6 m | 10,5 m | zwei versetzte Schirme unten, Steg und Flugbahn oben nebeneinander |
| Stichgänge O, W | 9 × 6 m | 12 m | unten offen für die Railgun, oben Treppe von 4,5 auf 9 m |
| Zentralhalle | 15 × 15 m | 16 m | Windsäule, zwei Galerien, Plattform mit zwei Brücken, Rotor unter dem Dachauge |

**Begründete Abweichungen vom Ausgangsplan**
- Zentralhalle 15 statt 14 m: Neben Plattform, Brücken und Galerien bleiben so zwei freie Aufstiegsschächte.
- Stichgänge 6 statt 5 m: Steg und Flugbahn passen nebeneinander.
- Stichgänge O und W 12 statt 10 m hoch: Dort führt eine Treppe auf 9 m.
- Vier niedrige Durchgänge (3,4 m) verbinden die Halle schräg mit dem Fuß der Raumtreppen. Ohne sie sammelten sich die Bots in Halle und Ringgängen.
- Die Stege haben zwischen Raumgalerie und Landebucht eine Lücke von 5,3 m. Oben ist das Ringpad der schnelle Weg. Zu Fuß geht es über die Treppen der Räume.
- Die Dachöffnungen sind für Licht und Blick offen, für Körper durch unsichtbare Clips geschlossen. Explosionen hatten Bots aufs Dach geworfen.

**Zugänge ohne Sprungplatte:** Galerieebene über vier Treppen, Plattform über zwei. Jeder Bereich ist ohne Pad erreichbar, das prüft ein Test.

**Items:** Mega auf der Plattform, Heavy Armor in der Nordostecke der Galerie, dazwischen etwa 27 m Luftlinie. Plasma liegt fünfmal, Shotgun viermal, Raketenwerfer und Railgun je dreimal. Neben jeder Waffe liegt ein lohnendes zweites Ziel. Der Grund: Bots bleiben sonst neben einer gerade genommenen Waffe stehen (siehe [Offene Punkte](#9--offene-punkte)).

## 3 · Sprungplatten

| Pads | Start | Ziel | Scheitel Füße / Kopf | Flugzeit | Tempo waagrecht |
| --- | --- | --- | ---: | ---: | ---: |
| 4 × Raum → Galerie | (13 / 0 / −13,4) | (12,4 / 4,5 / −19,95) | 6,70 / 8,82 m | 1,36 s | 4,9 m/s |
| 4 × Galerie → nächster Gang | (17,4 / 4,5 / −13,7) | (19,7 / 4,5 / −2,45) | 7,55 / 9,67 m | 1,16 s | 9,9 m/s |
| 2 × Halle → Plattform | (6,2 / 0 / 3,25) | (1,35 / 9 / 1,2) | 10,80 / 12,92 m | 1,54 s | 3,4 m/s |
| 2 × Gang N/S → Hallengalerie | (1,25 / 0 / −17,1) | (1,25 / 4,5 / −6,6) | 6,50 / 8,62 m | 1,32 s | 8,0 m/s |

Je Zeile ein Vertreter, die übrigen entstehen durch Drehung. Zwölf statt der üblichen zwei bis vier Pads sind für diese Arena beauftragt (ARCHITECTURE §9.2).

| Scheitel Ringflug | Scheitel Gang Nord | Scheitel Halle |
| --- | --- | --- |
| ![](apexRing.jpg) | ![](apexNorth.jpg) | ![](apexHall.jpg) |

Vor dem Absprung zeigen Pfeile am Boden die Flugrichtung. Jadefarbene Bögen markieren die Flugbahn, Winkel am Boden das Landefeld. Jade gehört nur Pads, Routen und Windtechnik.

Mehr als sechs Pads teilen sich die Leerlauf-Partikel von sechs. Im Gefecht mit sieben Nightmare-Bots liegt die additive Spitze bei 329 von 512 Partikeln, niedriger als in den drei anderen Arenen (335 bis 353). Verworfen wurde nichts.

## 4 · Gestaltung und Licht

- **Material:** heller Sandstein mit eigener Mauerwerkstextur, patinierte Bronze, dunkler Turbinenstahl. Die Textur `ashlar` misst 256² und ist die einzige neue.
- **Licht:** Die Sonne fällt im Bake durch echte Dachöffnungen und zeichnet Flecken auf Böden und Wände. Schatten sind kühl, Decken dunkler. Dafür hat das Bake-Profil drei optionale Felder (`cool`, `away`, `ceiling`), die nur der Tempel setzt.
- **Bewegung:** Rotor, vier Wandlüfter, laufendes Jade-Licht entlang der Routen und das Wasser der Zisterne. Alles läuft im vorhandenen Level-Shader.
- **Ton:** `ambience_temple` aus tiefen Turbinen, zwei Windbändern, angeblasenen Steinschlitzen und einer fernen Glocke.
- **Bots:** eigene Farben gegen Sandstein, Bronze und Jade, auch für die farbenblinde Palette.

| Standard | Farbenblind | 25 m Entfernung |
| --- | --- | --- |
| ![](bots-standard.jpg) | ![](bots-colorblind.jpg) | ![](bots-25m.jpg) |

**Vergleich mit den anderen Arenen**, gleiche Szene mit sieben Bots, Balanced:

![SLAGWORKS, CRYO REACTOR, VOID SPIRE und GALE TEMPLE](arenas.jpg)

**Qualitätsprofile**

| | Performance | Balanced | Quality |
| --- | --- | --- | --- |
| Kampf | ![](performance-fight.jpg) | ![](fight.jpg) | ![](quality-fight.jpg) |
| Halle | ![](performance-hall.jpg) | ![](hall.jpg) | ![](quality-hall.jpg) |
| Turbinenhalle | ![](performance-turbine.jpg) | ![](turbine.jpg) | ![](quality-turbine.jpg) |
| Zisterne | ![](performance-cisternUpper.jpg) | ![](cisternUpper.jpg) | ![](quality-cisternUpper.jpg) |
| Gang Ost | ![](performance-corridorEast.jpg) | ![](corridorEast.jpg) | ![](quality-corridorEast.jpg) |

**Im Spiel und im Menü:** [Match mit HUD](match.jpg) · [Kampf im Gang](fightCorridor.jpg)

| Vier Karten | Fünf Karten mit `?debug=1` |
| --- | --- |
| ![](menu.jpg) | ![](menu-debug.jpg) |

Mit vier und fünf Karten liefen Namen und Bot-Zahl über den Kartenrand. Der Name steht jetzt über die ganze Kartenbreite, die Bot-Zahl neben dem Vorschaubild. Das betrifft die Karten aller Arenen.

## 5 · Verbesserungsdurchläufe

![Erster Stand, nach Durchlauf 2 und Endstand](passes.jpg)

Links der erste Stand, in der Mitte nach Durchlauf 2, rechts der Endstand. Die Kamera der Glockenkammer wurde nach dem ersten Stand versetzt, weil eine Säule das Motiv verdeckte.

1. **Zu hell und leer.** Boden, Wand und Decke hatten denselben Ton. Dunklerer Stein, Kassettendecken, Laternen und bessere Kameras.
2. **Boden und Wand trennten sich nicht, Pads leuchteten weiß.** Kühler Boden, Sockel, Friese, dunkle Schachtplatten unter den Pads, damit Jade auf hellem Stein Jade bleibt.
3. **Vergleich mit den drei anderen Arenen.** Der Stein wirkte senfgelb, Sonne und Schatten lagen zu nah beieinander, die Treppenwände waren leer. Blasserer Stein, kühle Schatten, dunklere Decken, Pilaster.
4. **Orientierung.** Alle Wandzeichen waren braun. Sie tragen jetzt die Farbe des Raums, zu dem sie führen. Die Schirme der Stichgänge bekamen neutrale Rauten, weil dort ein Raumzeichen in die Irre führte.

## 6 · Bots

Zehn Matches von je 180 s mit sieben Bots pro Schwierigkeit.

| Aufenthalt in % | Easy | Medium | Hard | Nightmare |
| --- | ---: | ---: | ---: | ---: |
| Turbinenhalle NO | 2,5 | 6,4 | 6,0 | 10,4 |
| Zisterne SO | 8,8 | 7,3 | 10,9 | 10,8 |
| Archiv SW | 6,3 | 5,9 | 5,5 | 6,3 |
| Glockenkammer NW | 9,4 | 8,2 | 9,7 | 9,8 |
| Ringgänge N / O / S / W | 1,7 / 7,4 / 1,1 / 7,6 | 1,9 / 5,4 / 1,8 / 7,2 | 2,2 / 5,2 / 2,4 / 6,5 | 3,1 / 7,1 / 2,0 / 7,7 |
| Stichgänge N / O / S / W | 3,6 / 9,0 / 2,0 / 7,5 | 3,6 / 6,1 / 4,0 / 6,3 | 3,6 / 4,8 / 3,1 / 5,8 | 3,8 / 3,5 / 2,6 / 5,0 |
| Zentralhalle | 33,0 | 36,0 | 34,2 | 27,8 |
| Boden / Galerien / Plattform | 63,4 / 29,8 / 6,8 | 58,5 / 34,3 / 7,1 | 52,2 / 40,4 / 7,4 | 48,5 / 46,2 / 5,2 |

| Sprünge pro Minute | Easy | Medium | Hard | Nightmare |
| --- | ---: | ---: | ---: | ---: |
| Raumpads NO / SO / SW / NW | 0,8 / 9,3 / 5,9 / 8,2 | 4,0 / 5,4 / 3,1 / 4,5 | 5,1 / 7,8 / 2,1 / 9,2 | 13,5 / 8,4 / 1,4 / 8,0 |
| Ringpads NO / SO / SW / NW | 0,0 / 0,2 / 0,0 / 1,0 | 0,7 / 0,2 / 0,7 / 1,1 | 0,6 / 0,9 / 0,5 / 1,1 | 0,6 / 1,1 / 0,5 / 1,0 |
| Plattformpads | 6,5 / 3,9 | 9,0 / 5,7 | 8,0 / 6,0 | 5,5 / 5,1 |
| Gangpads N / S | 0,7 / 0,5 | 1,1 / 1,7 | 0,8 / 1,0 | 1,0 / 0,8 |

Kein Raum bleibt leer. Von Medium bis Nightmare nutzen die Bots alle zwölf Pads. Auf Easy bleiben zwei Ringpads nahezu ungenutzt.

**Festhänger:** Der lange Soak (je 1.800 s fortlaufend und als Matchkette) meldet keinen Bot, der länger als 4,5 s feststeckt. Zusätzlich liefen je 16 × 30 min auf Hard und Nightmare ohne Festhänger, der längste Stillstand lag bei 1,7 s.

**Balance-Sweep:** bestanden. Auf Nightmare verteilen sich die Kills auf Pulse 16 %, Shotgun 27 %, Plasma 29 %, Rakete 12 % und Railgun 16 %.

## 7 · Messwerte

| Budget | GALE TEMPLE | Auftrag | Hartes Limit |
| --- | ---: | ---: | ---: |
| Statische Dreiecke, Balanced und Quality | 54.412 | 55.000 | 60.000 |
| Statische Dreiecke, Performance | 34.958 | 35.000 | 38.000 |
| Statische Draw Calls | 8 | 10 | 10 |
| Draw Calls im Match, Spitze | 31 | – | 80 |
| Dreiecke im Match, Balanced / Performance | 70.726 / 51.122 | – | 150.000 |
| Shader-Programme, Balanced und Quality / Performance | 24 / 23, konstant | 24 | 24 |
| Texturdaten, Spitze | 30,3 MB | – | 48 MB |
| Navigationsknoten | 401 | 420 | – |
| Laden (Desktop, Software-Renderer) | 0,6–1,1 s | – | – |

## 8 · Prüfungen

Alle Prüfungen liefen auf dem Endstand. Balance-Sweep und langer Soak liefen davor. Seitdem änderten sich nur Menü, ein Aufnahmeskript und ein Kommentar.

| Prüfung | Ergebnis |
| --- | --- |
| `npm run typecheck`, `npm run build` | bestanden |
| `npm test` | 925 bestanden, 11 übersprungen (Sweep und Soak, separat gelaufen) |
| `npm run smoke` | bestanden, Tempel 26 Draw Calls, 24 → 24 Programme |
| `npm run test:lighting` | bestanden, 4 Arenen × 5 Ladevorgänge |
| `npm run smoke -- --firefight --perf` | bestanden, keine verworfenen Partikel |
| Balance-Sweep | bestanden |
| Langer Soak, alle vier Arenen | bestanden |
| `lighting-benchmark.mjs … --check-layout` | Kollision, Navigation und Sichtlinien der drei alten Arenen unverändert |
| Geometrie und Bake der drei alten Arenen | bitgleich zu `222c542`, beide Rasterweiten |

Neue Tests in `tests/maps/temple*.test.ts`: Symmetrie, Zugänge je Ebene und Raum ohne Pads, Pad-Flüge mittig und von acht Randpunkten, 2,12 m Kopffreiheit gegen die Schmuckgeometrie über den ganzen Flug, Landefelder von 3 × 3 m, Tempo, Budgets, geschlossene Dächer und Bot-Nutzung.

**Unterwegs gefunden und behoben**
- Die bemalten Flächen des Tempels hatten ein 25. Shader-Programm erzeugt, der Smoke-Test schlug an. Sie teilen sich jetzt eines mit den übrigen Materialien.
- Der Determinismus-Test des Bakes lief mit vier Arenen unter Last ins Zeitlimit. Er ist nun je Arena ein eigener Test. Zeitlimit und Erwartung sind unverändert.
- Ein vollständiger Lauf von `combat-fx.mjs` über alle Arenen wurde nach meinen 280 s Zeitgrenze abgebrochen, weil eine Szene 30 bis 40 s braucht. Nur für den Tempel lief er vollständig durch.

**Aufnahmen wiederholen**

```bash
npm run build && export NODE_PATH=/opt/node22/lib/node_modules
node scripts/lighting-screenshots.mjs <label> balanced '.*' temple   # auch performance, quality
node scripts/bot-screenshots.mjs <label> temple
node scripts/polish-match.mjs <label>
```

## 9 · Offene Punkte

**Nur auf einer Quest 3 prüfbar**
- 72 Hz in Balanced und 90 Hz in Performance mit sieben Bots, vor allem in der Halle und entlang der langen Sichtlinie.
- Komfort der Ringflüge mit 9,9 m/s und der schnellen Rundroute aus vier Flügen.
- Helligkeit: Der Tempel ist deutlich heller als die anderen Arenen.
- Trennung von Jade, Health-Pickups und grünem Railgun-Strahl im Headset.
- Wirkung der Höhe in Stereo, Lesbarkeit der Wandzeichen, Flimmern feiner Fugen.
- Lautstärke und Charakter der Ambience.

**Spielgefühl**
- Es fallen weniger Frags als in den anderen Arenen: auf Nightmare 23 pro Minute gegenüber 37 bis 41. Die Räume brechen die Sicht, die Wege sind länger. Wer mehr Tempo will, spielt mit sechs oder sieben Bots. Empfohlen sind vier bis sieben.
- Bots holen die Heavy Armor auf Easy nie, auf Hard und Nightmare nur etwa alle drei Minuten.
- Die Bot-Logik lässt Bots neben einer gerade genommenen Waffe warten, wenn kein anderes Item in der Nähe genug zählt. Im Tempel löst das die Item-Verteilung. Eine Änderung in der KI würde alle Arenen betreffen und war nicht Teil des Auftrags.
