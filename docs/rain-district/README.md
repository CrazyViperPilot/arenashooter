# RAIN DISTRICT · Stadtviertel über den Wolken

![Nordstraße mit Lieferwagen, Laternen und Hologramm-Fisch](streetNorth.jpg)

Fünfte Arena für ArenaShooter (`district`), gebaut auf `main` bei `ded5ce8`, Branch `claude/relaxed-brown-mdtn66`. Alle Formen, Texturen und Töne entstehen im Code. **Keine echte Quest 3 war verfügbar.** Alle Messwerte stammen aus Desktop-Chromium mit Software-Renderer und aus Node. Sie belegen Budgets und Abläufe, aber keine Bildrate auf dem Headset.

[Bereiche](#1--bereiche) · [Layout](#2--layout) · [Sprungplatten und Kanten](#3--sprungplatten-und-markierte-kanten) · [Gestaltung](#4--gestaltung-und-licht) · [Durchläufe](#5--verbesserungsdurchläufe) · [Bots](#6--bots) · [Messwerte](#7--messwerte) · [Prüfungen](#8--prüfungen) · [Offen](#9--offene-punkte)

## 1 · Bereiche

**Straße (0 m) und Unterführung (−3,2 m)**

| Kreuzung | Oststraße | Blick nach oben |
| --- | --- | --- |
| ![](crossing.jpg) | ![](streetEast.jpg) | ![](streetUp.jpg) |

| Gasse mit Feuerleiter | Gasse mit Sprungplatte | Unterführung | Rampe |
| --- | --- | --- | --- |
| ![](alley.jpg) | ![](alleyNorth.jpg) | ![](underpass.jpg) | ![](ramp.jpg) |

**Innenräume (+4 m)**

| Nudelbar (NO) | Wäscherei (SO) |
| --- | --- |
| ![](noodles.jpg) | ![](laundry.jpg) |
| **Werkstatt (SW)** | **Spielhalle (NW)** |
| ![](workshop.jpg) | ![](arcade.jpg) |

| Dachluke | Schießfenster | Balkon | Steg |
| --- | --- | --- | --- |
| ![](noodlesBack.jpg) | ![](window.jpg) | ![](balcony.jpg) | ![](bridge.jpg) |

**Dächer (+7,5 m)**

| Dach Nordost | Dach Nordwest |
| --- | --- |
| ![](roofEast.jpg) | ![](roofWest.jpg) |
| **Schwebebahn-Wagen mit Mega Health** | **Dachsteg** |
| ![](car.jpg) | ![](roofBridge.jpg) |

| Hologramm-Fisch | Skyline | Überblick |
| --- | --- | --- |
| ![](fish.jpg) | ![](skyline.jpg) | ![](overview.jpg) |

## 2 · Layout

Außenmaß 44 × 44 m, Kollision 180° rotationssymmetrisch, vier Ebenen. 351 Kollisionskörper, 10 Spawns, 55 Pickups, 4 Pads, 64 Bake-Lichter. Die Navigation hat 400 von höchstens 420 Knoten bei `spacing` 3,3 und meldet keine Warnungen.

| Ebene | Höhe | Inhalt |
| --- | --- | --- |
| Unterführung | −3,2 m | Ost-West unter der Kreuzung, zwei Rampen, kleine Halle mit Heavy Armor |
| Straße | 0 m | zwei Straßen von 9 m Breite, vier Marktstände, zwei Lieferwagen, ringsum Gassen von 5 m |
| Räume | +4 m | vier Häuser von 12 × 12 m, verbunden durch vier Stege, dazu Balkone, Schießfenster und Dachluken |
| Dächer | +7,5 m | Lüftungen, Wassertanks, Aufzughäuser, zwei Dachstege von 2,6 m Breite, Wagen als Brücke mit Mega Health |

**Zugänge ohne Pad:** Jedes Haus hat eine Innentreppe von der Straße in den Raum und eine Feuerleiter von der Gasse über den Raum aufs Dach, alle höchstens 32° steil. Ein Test belegt, dass jeder Spawn, jedes Item und jede Ebene ohne Pad und ohne Drop erreichbar ist.

**Begründete Abweichungen vom Ausgangsplan**
- Die Reklamegerüste stehen auf den Außenfassaden statt auf den Dächern. Dort bleiben sie über Kopfhöhe und verstellen keine Laufwege.
- Fallweite der Drops: Die Knoten von Absprung und Landung liegen bis 5 m auseinander, weil der Bot erst zur Kante läuft. Die Fallhöhe bleibt bei höchstens 8 m.

**Items:** Mega liegt auf dem Wagen, Heavy Armor in der Unterführung genau darunter. Durch die Luft sind das 10,7 m, zu laufen mindestens 25 m, in beide Richtungen und über jede Abkürzung (Test). Shotgun und Plasma liegen je viermal, Raketenwerfer und Railgun je dreimal. Neben jeder Waffe liegt leichte Rüstung oder eine zweite Waffe, sonst warten Bots neben einem leeren Sockel.

## 3 · Sprungplatten und markierte Kanten

| Pads | Start | Ziel | Scheitel Füße | Flugzeit | Tempo waagrecht |
| --- | --- | --- | ---: | ---: | ---: |
| 2 × Straße → Wagen | (−1,3 / 0 / −6,9) | (−1,75 / 7,5 / 0) | 8,60 m | 1,33 s | 5,2 m/s |
| 2 × Gasse → Dach | (12,9 / 0 / −19,7) | (12 / 7,5 / −14,2) | 11,30 m | 1,77 s | 3,1 m/s |

Je Zeile ein Vertreter, der zweite entsteht durch Drehung um 180°. Beide Flüge landen mittig und von acht Randpunkten aus im Zielfeld von 3 × 3 m und halten 2,12 m Kopffreiheit gegen die Schmuckgeometrie (Test).

| Scheitel über dem Wagen | Scheitel über dem Dach |
| --- | --- |
| ![](apexCar.jpg) | ![](apexRoof.jpg) |

**Markierte Kanten:** Wo ein Geländer fehlt, zeigen säuregelbe Winkel und zwei Leuchtpfosten den Absprung. Elf Arten von Kanten führen vom Dach auf Balkon, Steg, Straße, Gasse oder Feuerleiter, durch die Dachluke in den Raum, vom Raum auf Straße und Gasse und vom Wagen auf die Kreuzung. Ein Test läuft jede davon an drei Stellen ab, in allen Häusern, und prüft Landung und Schadensfreiheit. Bots kennen 170 Drop-Verbindungen.

Fassaden und unsichtbare Clips bis 18 m schließen das Viertel. Ein Sturz in die Tiefe ist nicht möglich, auch nicht durch Explosionen (Test).

## 4 · Gestaltung und Licht

- **Farben:** nachtblaue Fassaden, nasser dunkler Asphalt, Säuregelb für Kanten, Pads und Wegzeichen, wenige warme Fenster als Gegenpol.
- **Vier Straßenzüge:** Norden Kreis und Welle in Cyan, Osten Dreieck und Flamme in Koralle, Süden Quadrat und Zahnrad in Weiß, Westen Sechseck und Schlüssel in Violett. Form, Zeichen und Farbe stehen auf Schildern und Boden.
- **Schrift:** sieben erfundene Zeichen aus Mast, Haken und Punkt, ohne Bedeutung und ohne Vorbild.
- **Hologramm-Fisch:** undurchsichtige leuchtende Lamellen ab 12,6 m Höhe. Er schwimmt im vorhandenen Leuchtprogramm.
- **Nässe:** neues Relief `asphalt`, Vertexfarben und vorberechnetes Licht. Pfützen zeigen gemalte Lichtstreifen in den Farben der nächsten Schilder. Keine Spiegelung, kein Partikelregen.
- **Skyline:** Zweig im vorhandenen Himmel-Shader plus vier sehr einfache Nachbarhäuser.
- **Lesbarkeit:** Helle Schilder, Lampen und Fenster bleiben außerhalb der Körperhöhe (Test). Laternen und Schilder hängen über den Köpfen.
- **Ton:** `ambience_district` aus fernem Verkehr, Tropfen und summendem Neon. Im Weihnachtsmodus hat die Arena eine eigene Liederfolge.

| Standard | Farbenblind | 25 m Entfernung |
| --- | --- | --- |
| ![](bots-standard.jpg) | ![](bots-colorblind.jpg) | ![](bots-25m.jpg) |

**Vergleich mit den anderen Arenen**, gleiche Szene mit sieben Bots, Balanced, unten rechts zusätzlich das Dach Nordwest:

![SLAGWORKS, CRYO REACTOR, VOID SPIRE, GALE TEMPLE und RAIN DISTRICT](arenas.jpg)

**Qualitätsprofile**

| | Performance | Balanced | Quality |
| --- | --- | --- | --- |
| Kampf | ![](performance-fight.jpg) | ![](fight.jpg) | ![](quality-fight.jpg) |
| Nordstraße | ![](performance-streetNorth.jpg) | ![](streetNorth.jpg) | ![](quality-streetNorth.jpg) |
| Nudelbar | ![](performance-noodles.jpg) | ![](noodles.jpg) | ![](quality-noodles.jpg) |
| Dach | ![](performance-roofEast.jpg) | ![](roofEast.jpg) | ![](quality-roofEast.jpg) |
| Unterführung | ![](performance-underpass.jpg) | ![](underpass.jpg) | ![](quality-underpass.jpg) |

**Im Spiel:** [Match mit HUD](match.jpg)

**Menü:** Mit fünf Karten in einer Reihe schrumpften die Namen auf etwa 20 px, mit `?debug=1` noch weiter. Die Karten stehen jetzt in zwei Reihen zu drei, 315 × 92 px groß, mit Namen ab 24 px. Der freie sechste Platz beschreibt die gewählte Arena. Das betrifft die Karten aller Arenen.

| Fünf Karten | Sechs Karten mit `?debug=1` |
| --- | --- |
| ![](menu.jpg) | ![](menu-debug.jpg) |

## 5 · Verbesserungsdurchläufe

![Erster Stand, Zwischenstand und Endstand](passes.jpg)

Links der erste Stand, in der Mitte der vierte, rechts der Endstand (neunter). Für jeden Stand wurden die festen Ansichten neu gerendert.

1. **Lampen zu grell, Pfützen ohne Aussage, 66.700 Dreiecke.** Schwächere Lampen statt weißer Flecken, Pfützen mit Lichtstreifen in den Farben der Schilder, Schmuck auf das Budget gekürzt.
2. **Räume kahl.** Bodenbeläge und Einrichtung je Raum. Der erste Belag war zu hell, die Nudelbar wirkte wie bei Tag (Bild in der Mitte).
3. **Böden und Neon.** Dunklere Beläge, die das vorberechnete Licht über die Fläche abfallen lassen. Marktstände aus den Landefeldern der Drops gerückt.
4. **Leuchtfarben.** Helle und gedämpfte Leuchtflächen auf zwei Slots verteilt. Harte Blöcke in den Pfützenstreifen beseitigt, Pfützen ins Blaue gerückt, Bot-Farben mit Abstand zum Neon.
5. **Bots und Budget.** Vier Engstellen beseitigt (siehe unten), eigene Sockel ohne verdeckte Flächen sparen rund 4.000 Dreiecke, Menü zweizeilig.

## 6 · Bots

Zehn Matches von je 180 s mit sieben Bots pro Schwierigkeit.

| Aufenthalt in % | Easy | Medium | Hard | Nightmare |
| --- | ---: | ---: | ---: | ---: |
| Haus NO / SO | 9,2 / 7,5 | 8,8 / 8,3 | 7,1 / 9,5 | 7,5 / 11,8 |
| Haus SW / NW | 11,5 / 7,6 | 8,4 / 6,8 | 7,1 / 9,4 | 6,9 / 11,6 |
| Straßen N / O / S / W | 5,1 / 7,2 / 4,1 / 6,5 | 4,3 / 7,5 / 4,1 / 7,8 | 3,0 / 9,8 / 2,8 / 9,0 | 1,9 / 9,1 / 2,0 / 9,3 |
| Gassen N / O / S / W | 5,3 / 3,2 / 4,2 / 3,3 | 5,7 / 5,2 / 5,1 / 5,3 | 5,8 / 3,6 / 6,5 / 4,0 | 6,0 / 4,4 / 7,1 / 4,3 |
| Kreuzung | 25,2 | 22,7 | 22,2 | 18,1 |
| Unterführung / Straße | 0,9 / 37,5 | 3,0 / 41,1 | 4,5 / 37,1 | 2,4 / 37,2 |
| Räume / Dächer | 27,2 / 34,4 | 23,3 / 32,5 | 28,6 / 29,7 | 31,1 / 29,3 |

| Nutzung pro Minute | Easy | Medium | Hard | Nightmare |
| --- | ---: | ---: | ---: | ---: |
| Wagenpads N / S | 5,6 / 4,6 | 7,1 / 6,5 | 9,0 / 9,7 | 5,5 / 7,0 |
| Dachpads N / S | 6,5 / 5,4 | 6,5 / 5,0 | 7,1 / 8,3 | 7,7 / 9,6 |
| Drops Dach → Raum | 3,6 | 6,1 | 7,3 | 8,3 |
| Drops Raum → Straße | 8,2 | 9,1 | 9,3 | 9,2 |
| Drops Dach → Straße | 2,3 | 1,6 | 1,7 | 1,3 |
| Mega Health / Heavy Armor | 1,1 / 0,1 | 1,3 / 1,1 | 0,9 / 1,3 | 0,8 / 1,3 |
| Frags | 7,7 | 11,9 | 17,3 | 22,5 |

Kein Bereich bleibt leer, alle vier Pads und alle Arten von Drops sind in Gebrauch.

**Festhänger:** Der lange Soak fand vier Stellen, an denen je ein Bot länger als 4,5 s feststeckte. Alle vier sind im Grundriss behoben, die KI ist unverändert:
- Lücke im Steggeländer zu schmal für Bots, die schräg darauf zulaufen: 4,4 statt 2,8 m breit.
- Bots warteten in der Gasse neben einer gerade genommenen Plasma: leichte Rüstung in der Nähe.
- Türpfosten 0,2 m vor dem Fuß der Feuerleiter: Tür 0,4 m breiter.
- Lieferwagen 5 cm neben dem Laufweg: 0,3 m näher an den Bordstein.

Danach liefen 20 Seeds mit je 30 Minuten fortlaufend und verkettet auf Nightmare: 40 Läufe, kein Festhänger.

**Balance-Sweep:** bestanden. Medium gegen Easy 77 %, Hard gegen Medium 67 %, Nightmare gegen Hard 64 % der Frags. Auf Nightmare verteilen sich die Kills auf Pulse 14 %, Shotgun 23 %, Plasma 30 %, Rakete 12 % und Railgun 21 %.

## 7 · Messwerte

| Budget | RAIN DISTRICT | Auftrag | Hartes Limit |
| --- | ---: | ---: | ---: |
| Statische Dreiecke, Balanced und Quality | 54.706 | 55.000 | 60.000 |
| Statische Dreiecke, Performance | 33.026 | 35.000 | 38.000 |
| Statische Draw Calls | 9 | 10 | 10 |
| Draw Calls im Match, Spitze | 33 | – | 80 |
| Dreiecke im Match, Balanced / Performance | 70.112 / 48.302 | – | 150.000 |
| Shader-Programme, Balanced und Quality / Performance | 24 / 23, konstant | 24 | 24 |
| Texturdaten, Spitze | 30,4 MB | – | 48 MB |
| Additive / normale Partikel, Spitze mit sieben Nightmare-Bots | 321 / 44, nichts verworfen | – | 512 / 64 |
| Laden (Desktop, Software-Renderer) | 0,8–1,3 s | – | – |
| Navigationsknoten | 400 | 420 | – |

**Dreiecke nach Bereich** (Balanced / Performance): Kollisionshülle 15.882 / 6.298, Straße und Fassaden 17.310 / 10.061, Räume 6.578 / 5.151, Dächer mit Kanten 5.546 / 3.938, Wagen, Fisch und Nachbarhäuser 1.372 / 1.120, Rest (Geländer, Pads, Sockel, Feuerleitern) 8.018 / 6.458.

Die Texturen aller Arenen zusammen stehen bei 15,90 von 16,00 MB. Für das neue Relief teilen sich Reliefs desselben Musters jetzt ihre Pixel zwischen beiden Kachelgrößen.

## 8 · Prüfungen

Alle Prüfungen liefen auf dem Endstand. Nur Balance-Sweep, zusätzlicher Soak und Bot-Auswertung liefen vor der Umstellung der Menükarten, die den Spielablauf nicht berührt.

| Prüfung | Ergebnis |
| --- | --- |
| `npm run typecheck`, `npm run build` | bestanden |
| `npm test` | 971 bestanden, 13 übersprungen (Sweep und Soak, separat gelaufen) |
| `npm run smoke` | bestanden, 25 Draw Calls (Spitze 27), 24 → 24 Programme |
| `npm run test:lighting` | bestanden, 5 Arenen × 5 Ladevorgänge |
| `npm run smoke -- --firefight --perf` | bestanden, keine verworfenen Partikel |
| `lighting-benchmark.mjs … --check-layout` | Kollision, Navigation und Sichtlinien der vier alten Arenen unverändert |
| Geometrie, Bake und Themen der vier alten Arenen | bitgleich zu `ded5ce8`, beide Rasterweiten |
| Balance-Sweep | bestanden |
| Langer Soak, alle fünf Arenen | bestanden |
| Zusätzlicher Soak, 20 Seeds, RAIN DISTRICT | 40 von 40 Läufen sauber |

Neue Tests in `tests/maps/district*.test.ts`: Symmetrie, Zugänge je Ebene und Raum ohne Pads, zwei Ausgänge je Raum, alle markierten Kanten, Pad-Flüge mittig und von acht Randpunkten, Kopffreiheit gegen die Schmuckgeometrie, Laufwege frei von Schmuck, geschlossene Außengrenze, frühere Engstellen der Bots, Helligkeit in Körperhöhe, Budgets und Bot-Nutzung.

**Aufnahmen wiederholen**

```bash
npm run build && export NODE_PATH=/opt/node22/lib/node_modules
node scripts/lighting-screenshots.mjs <label> balanced '.*' district   # auch performance, quality
node scripts/bot-screenshots.mjs <label> district
node scripts/polish-match.mjs <label>
```

## 9 · Offene Punkte

**Nur auf einer Quest 3 prüfbar**
- 72 Hz in Balanced und 90 Hz in Performance mit sieben Bots, vor allem auf der Kreuzung und mit Blick über alle Dächer.
- Helligkeit der Nacht im Headset: dunkle Ecken in Gassen und unter den Stegen, Blendung durch Neon.
- Komfort der Drops aus 7,5 m und des Gassenpads mit 1,77 s Flugzeit.
- Flimmern feiner Linien: Geländer, Gitterböden, Schriftzeichen in der Ferne.
- Lesbarkeit der zweizeiligen Menükarten, Wirkung des Fischs in Stereo, Lautstärke der Ambience.

**Spielgefühl**
- Es fallen weniger Frags als in den drei offenen Arenen: auf Nightmare 22 pro Minute, ähnlich wie in GALE TEMPLE (23), gegenüber 37 bis 41. Vier Ebenen und Häuser brechen die Sicht. Empfohlen sind vier bis sieben Bots.
- Easy-Bots holen die Heavy Armor kaum und meiden die Unterführung.
- Nord- und Südstraße sind auf Nightmare mit je 2 % der ruhigste Bereich.

**Bekannt und nicht Teil des Auftrags**
- `sim/damage.ts`: Ein Treffer unter 1 Schaden heilt einen gepanzerten Akteur um bis zu 1 Punkt. Ein früherer Soak-Lauf dieser Arena traf darauf (Health 200,43). Betroffen ist jede Arena, siehe HANDOFF §4.1.
