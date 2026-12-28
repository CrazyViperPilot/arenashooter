# FROST MERIDIAN · Polarsternwarte unter Nordlichtern

![Sternwarte, Schneefeld und Gletscherspalte](preview.jpg)

Neunte Arena für ArenaShooter (`meridian`), Branch `claude/nifty-meitner-yitg3v`, gebaut auf `main` bei `8b7a107`. Alle Formen, Farben und Töne entstehen im Code. **Keine echte Quest 3 war verfügbar.** Alle Messwerte stammen aus Desktop-Chromium mit Software-Renderer und aus Node. Sie belegen Budgets und Abläufe, aber keine Bildrate auf dem Headset.

[Anregungen](#1--anregungen) · [Layout](#2--layout) · [Sprungplatten](#3--sprungplatten) · [Gestaltung](#4--gestaltung-und-licht) · [Lesbarkeit](#5--lesbarkeit) · [Durchläufe](#6--verbesserungsdurchläufe) · [Bots](#7--bots) · [Messwerte](#8--messwerte) · [Prüfungen](#9--prüfungen) · [Offen](#10--offene-punkte)

## 1 · Anregungen

Der Auftrag: im Internet nach Leveln klassischer Arena-Shooter suchen, sich von den Beschreibungen anregen lassen, nichts nachbauen. Übernommen sind Prinzipien, keine Grundrisse, Namen oder Assets.

| Prinzip aus den Beschreibungen | Hier |
| --- | --- |
| Ein Raum über mehrere Etagen ist der Mittelpunkt aller Kämpfe | Die Trommel der Sternwarte ist vom Eis bis zur Kuppel offen, Höhle, Hof und Galerie sehen sich |
| Das stärkste Item liegt am ungünstigsten Ort | Mega Health liegt ganz unten auf dem Eis, von überall einsehbar |
| Tödliche Tiefe unter langen Wegen | Die Spalte endet im offenen Himmel, darüber führen die Außenbrücken |
| Fernwaffe an einer offenen Stelle zwischen gespiegelten Hälften | Eine Railgun liegt mitten auf jedem Arm der Meridianmauer |
| Sprungplatten mit langen Flügen, in denen man angreifbar ist | Vier Flugrouten, eine davon durch das Auge der Sternwarte |
| Bergkulisse und Höhenwege | Vier Höhen auf einem Gipfel, dazu Zinnen und Felskanzeln |

Gelesen wurden die Beschreibungen im [Unreal Wiki](https://unreal.fandom.com/wiki/DM-Morpheus) ([2](https://unreal.fandom.com/wiki/DM-Deck16II), [3](https://unreal.fandom.com/wiki/DM-CurseII), [4](https://unreal.fandom.com/wiki/DM-Gothic), [5](https://unreal.fandom.com/wiki/DM-Peak), [6](https://unreal.fandom.com/wiki/DM-Phobos)), bei [bosskey.net](http://www.bosskey.net/q3a/maps/standard.html), im [Quake Wiki](https://quake.fandom.com/wiki/Q3DM17:_The_Longest_Yard) und bei [GameFAQs](https://gamefaqs.gamespot.com/pc/192047-quake-iii-arena/faqs/31332).

## 2 · Layout

![Übersicht](overview.jpg)

Außenmaß 44 × 44 m, Kollision 180° rotationssymmetrisch bis auf das Teleskop, das niemand erreicht. 200 Kollisionskörper, 14 Spawns, 53 Pickups, 8 Pads, 41 Bake-Lichter. Die Navigation hat 382 von höchstens 420 Knoten und meldet keine Warnungen.

```
     N   Terrasse 5,4 ___________
 Kanzel  |  Arm  | Steg  |Terrasse|           Eine Mauer läuft von Nord nach Süd durch die runde Sternwarte,
  2,7    | (Tor) |  Hof  | Halle  |Treppe     durch jeden Arm führt ein Tor. Die Spalte teilt den Gipfel von
---------+--\ ___|__ /---+  Hof   |           Ost nach West und weitet sich unter der Sternwarte zur Eishöhle.
Brücke    Spalte ( TROMMEL ) Absatz | Brücke  Auf jeder Seite führt ein Graben aus dem Eis hinauf.
---------+-- /‾‾‾‾‾‾\ ---+-Graben-+           Die Westhälfte ist die um 180° gedrehte Osthälfte.
 Treppe  |  Hof  | (Tor) |Schneefeld| Kanzel
 Terrasse|       |  Arm  |          |  2,7
```

| Eis (−4,2 m) | Höfe (0 m) | Mauern und Terrassen (5,4 m) |
| --- | --- | --- |
| ![](cave.jpg) | ![](drum.jpg) | ![](gallery.jpg) |
| ![](cleftOut.jpg) | ![](hall.jpg) | ![](rampart.jpg) |
| **Graben zum Eis** | **Außenbrücke über dem Abgrund** | **Terrasse** |
| ![](trench.jpg) | ![](bridge.jpg) | ![](terrace.jpg) |

- **Wege ohne Pad:** Jeder Ort ist zu Fuß erreichbar. Ein Test sperrt jeden einzelnen Navigationsknoten und belegt, dass Spawns, Items und Pads verbunden bleiben.
- **Abgrund:** Tödlich sind nur die offenen Enden der Spalte. Wer vom Absatz oder ins Auge fällt, landet auf dem Eis.
- **Items:** Mega Health auf dem Eis, Heavy Armor und eine dritte Railgun auf den beiden Felskanzeln, Raketenwerfer auf Galerie und Terrassen, Plasma in Höhle und Halle, Shotgun auf den Höfen.

## 3 · Sprungplatten

| Pads | Weg | Start | Ziel | Scheitel Füße | Flugzeit | Tempo waagrecht |
| --- | --- | --- | --- | ---: | ---: | ---: |
| 2 × | Eishöhle → Galerie, durch das Auge | (2,6 / −4,2 / 0) | (−5,7 / 5,4 / 0) | 7,4 m | 1,61 s | 5,2 m/s |
| 2 × | Außenbrücke → Balkon, über die Spalte | (19,6 / 0 / 0) | (9,7 / 5,4 / 0) | 7,6 m | 1,41 s | 7,0 m/s |
| 2 × | Schneefeld → Meridianmauer | (7,4 / 0 / 10,8) | (0 / 5,4 / 10,4) | 7,8 m | 1,45 s | 5,1 m/s |
| 2 × | Eis → Hof | (12,8 / −4,2 / −1,2) | (13,6 / 0 / −7,2) | 2,0 m | 1,30 s | 4,7 m/s |

Alle acht Flüge landen mittig und von acht Randpunkten aus im Zielfeld und halten 2,12 m Kopffreiheit gegen die Schmuckgeometrie (Test).

## 4 · Gestaltung und Licht

| Kuppel mit Teleskop | Blick aus dem Hof nach oben | Felskanzel mit Wetterhütte |
| --- | --- | --- |
| ![](galleryUp.jpg) | ![](drumUp.jpg) | ![](cragTop.jpg) |

- **Licht:** kaltes Mond- und Himmelslicht, dagegen warme Laternen und Fenster, die die geschützten Orte zeigen. Das Eis leuchtet blau von innen. Alles ist gebacken, es gibt kein dynamisches Licht.
- **Himmel:** Nordlichter, Mond, drei verschneite Bergketten und ein Wolkenmeer als Zweig `aurora` im vorhandenen Shader.
- **Schnee, Fels und Eis** sind gefaltete Flächen vor dem Kollisionskörper, in Reichweite höchstens 10 cm davor. Fallender Schnee ist ein Zweig der vorhandenen Level-Animation und kostet keinen Draw Call.
- **Gold** ist Pads, Kanten und der Meridianlinie vorbehalten. Pads sind Kompassrosen mit Richtungspfeil.
- **Ton:** Wind, das Uhrwerk des Teleskops und knackendes Eis, alles synthetisiert.

**Qualitätsprofile**

| | Performance | Balanced | Quality |
| --- | --- | --- | --- |
| Kampf am Schneefeld | ![](performance-fight.jpg) | ![](fight.jpg) | ![](quality-fight.jpg) |
| Eishöhle | ![](performance-cave.jpg) | ![](cave.jpg) | ![](quality-cave.jpg) |

**Im Spiel:** [Match mit HUD](match.jpg) · **Menü:** [neun Arenen, fünf Karten je Reihe](menu.jpg)

## 5 · Lesbarkeit

| Hof | Trommel | Eishöhle |
| --- | --- | --- |
| ![](fightYard.jpg) | ![](fightDrum.jpg) | ![](fightCave.jpg) |
| **Standard** | **Farbenblind** | **Drei Bots in 15 m Entfernung** |
| ![](bots-standard.jpg) | ![](bots-colorblind.jpg) | ![](bots-15m.jpg) |

Die Kampfbilder zeigen zehn Bots. Die Bot-Farben verzichten auf Gold und Orange, damit niemand mit Pads oder Laternen verwechselt wird.

## 6 · Verbesserungsdurchläufe

![Links der frühe Stand, rechts der Endstand](passes.jpg)

1. **Schnee sah aus wie Asphalt mit Pfützen und Rissen.** Jede Fläche liegt jetzt in einem sauberen Ausschnitt der vorhandenen Textur. Nordlichter gedämpft, Lampen kleiner.
2. **Wege, Felsen und Berge ohne Kontrast.** Trittspuren und Platten im Schnee, hellere Felsfacetten, geschlossene Kisten, feinere Berge. Einzelne weiße Eisflächen wirkten wie fehlende Texturen und sind jetzt helles Eis.
3. **Rot kollidierte mit Heavy Armor und roten Bots.** Pads, Kanten und Linien sind golden.
4. **Fels wirkte flach.** Schnee liegt jetzt auf Facetten, die sich zurückneigen, die Facetten streuen stärker.

Die Prüfungen fanden außerdem Fehler, die auf Bildern nicht auffielen:
- Vom Rand der Platte im Eis prallte man gegen die Spaltenwand. Start und Bogen sind geändert.
- Bots rieben sich an den Türpfosten der Galerie und an einer Ecke der Spalte fest, einmal 4,5 s. Eigene Wegpunkte führen sie nun mittig hindurch.
- Zwei Waffen lagen näher als 4 m an Startpunkten.
- Türrahmen teilten sich Flächen mit der Wand und hätten geflimmert.

## 7 · Bots

Je Schwierigkeit 24 Matches von 120 s.

| 7 Bots | Easy | Medium | Hard | Nightmare |
| --- | ---: | ---: | ---: | ---: |
| Pads Höhle → Galerie, pro Minute | 3,5 | 4,1 | 4,8 | 5,0 |
| Pads Brücke → Balkon | 0,4 | 3,5 | 1,1 | 1,1 |
| Pads Schneefeld → Mauer | 6,5 | 7,4 | 6,8 | 4,2 |
| Pads Eis → Hof | 2,6 | 4,8 | 6,1 | 4,6 |
| **Frags pro Minute** | 10,8 | 16,6 | 23,1 | 29,1 |
| Tode im Abgrund, alle / ohne Gegner | 2 / 0 | 2 / 0 | 6 / 2 | 3 / 0 |
| **Frags pro Minute mit 10 Bots** | 18,4 | 28,5 | 41,6 | 54,2 |

| Aufenthalt in %, 10 Bots | Easy | Medium | Hard | Nightmare |
| --- | ---: | ---: | ---: | ---: |
| Eis | 4 | 5 | 9 | 7 |
| Höfe | 65 | 60 | 55 | 55 |
| Felskanzeln | 9 | 9 | 11 | 12 |
| Mauern, Terrassen, Galerie | 22 | 26 | 25 | 26 |

Auf Nightmare verteilen sich die Kills auf Shotgun 26 %, Pulse Rifle 24 %, Plasma 19 %, Railgun 19 % und Raketenwerfer 12 %. Auf Easy führt die Shotgun mit 53 %, dem höchsten Wert aller Arenen (SUNKEN ARCHIVE 47 %).

**Balance-Sweep:** bestanden. Medium gegen Easy 79 %, Hard gegen Medium 70 %, Nightmare gegen Hard 64 % der Frags, im Mittel aller Arenen 76, 66 und 64 %.

**Langer Soak:** 12 Läufe zu 30 Minuten auf Nightmare, Seeds 1 bis 3 mit sieben und 4 bis 6 mit zehn Bots, je fortlaufend und verkettet: **alle sauber**. Längster Stillstand 1,80 s, erlaubt sind 4,5 s.

## 8 · Messwerte

| Budget | FROST MERIDIAN | Eigenes Ziel | Hartes Limit |
| --- | ---: | ---: | ---: |
| Statische Dreiecke, Balanced und Quality | 40.726 | 55.000 | 60.000 |
| Statische Dreiecke, Performance | 21.632 | 35.000 | 38.000 |
| Statische Draw Calls | 8 | 10 | 10 |
| Draw Calls im Match mit zehn Bots, Spitze | 36 | – | 80 |
| Dreiecke im Match mit zehn Bots, Balanced / Performance | 60.340 / 41.204 | – | 150.000 |
| Shader-Programme, alle Profile | 22, konstant | keine neuen | 24 |
| Texturdaten, Spitze | 33,7 MB | – | 48 MB |
| Additive / normale Partikel, Spitze mit zehn Nightmare-Bots | 380 / 48, nichts verworfen | – | 512 / 64 |
| Laden (Desktop, Software-Renderer) | 0,7–0,9 s | – | 5 s |
| Navigationsknoten | 382 | 420 | – |

Es kamen keine neue Textur und kein neues Shader-Programm dazu.

## 9 · Prüfungen

| Prüfung | Ergebnis |
| --- | --- |
| `npm run typecheck`, `npm run build` | bestanden |
| `npm test` | 1.695 bestanden, 22 übersprungen (Sweep, Soak und andere Langläufer; Sweep und Soak separat gelaufen) |
| `npm run smoke -- --firefight --perf` | bestanden, neun Arenen je 90 s und je 60 s mit zehn Nightmare-Bots, dazu das Firefight |
| `npm run test:lighting` | bestanden, alle Arenen und Profile mit zehn Bots |
| `menu-flow.mjs` mit Maus, Tastatur und simuliertem XR-Laser | bestanden, je 32 Matches ohne Lecks |
| `audio-lifecycle.mjs` | bestanden |
| `final-audit/leaks.mjs` | bestanden, 30 Wechsel |
| `final-audit/coplanar.mjs --maps=meridian` | keine flackernden Flächen |
| `lighting-benchmark.mjs … --check-layout` | Kollision, Navigation und Sichtlinien der acht alten Arenen unverändert |
| Balance-Sweep, langer Soak | siehe Abschnitt 7 |
| Langer Soak, alte Arenen | nur SLAGWORKS, CRYO REACTOR, VOID SPIRE und GALE TEMPLE mit Seed 1 wiederholt: 8 von 8 sauber |

Neue Tests in `tests/maps/meridian*.test.ts`. Der Kampagnentest nennt FROST MERIDIAN jetzt als einzige Arena ohne Kapitel, weil die Geschichte bei acht Kapiteln bleibt.

**Nebenbei repariert:** `lighting-screenshots.mjs`, `arena-previews.mjs` und `bot-screenshots.mjs` übergaben Felder nicht, die Pickup- und Bot-Darstellung seit Power-ups und Kampagne lesen. Bots waren auf den Aufnahmen aller Arenen unsichtbar oder das Skript brach ab.

**Aufnahmen wiederholen**

```bash
npm run build && export NODE_PATH=/opt/node22/lib/node_modules
node scripts/lighting-screenshots.mjs <label> balanced '.*' meridian   # auch performance, quality
node scripts/bot-screenshots.mjs <label> '^meridian'
node scripts/polish-match.mjs <label>
```

## 10 · Offene Punkte

**Nur auf einer Quest 3 prüfbar**
- 72 Hz in Balanced und 90 Hz in Performance mit zehn Bots, vor allem von Terrasse und Balkon über die ganze Arena.
- Helligkeit der Schneeflächen in den Linsen und ihr Flimmern in der Ferne.
- Höhengefühl an Außenbrücke und Balkon, Komfort des Flugs durch das Auge der Sternwarte.
- Fallender Schnee dicht vor den Augen.
- Goldene Pads gegen gelbe Panzersplitter, dünne Geländer in der Ferne, Lautstärke der Ambience.

**Sonst**
- Die Platten der Außenbrücken nutzen Bots auf Easy selten (0,4 pro Minute).
- Die Arena hat kein Kapitel in der Kampagne.
