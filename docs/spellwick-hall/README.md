# SPELLWICK HALL · Zauberschule unter Sternen

![Blick von der Galerie in den großen Saal](preview.jpg)

Elfte Arena für ArenaShooter (`academy`), Branch `claude/peaceful-fermat-xx4xi0`, gebaut auf `main` bei `07b9e84`. Wunsch des Eigentümers: eine Arena im Geist von Hogwarts, nur inspiriert, ohne Verletzung von Urheberrechten. Alle Formen, Farben, Texte und Töne entstehen im Code. **Keine echte Quest 3 war verfügbar.** Alle Messwerte stammen aus Desktop-Chromium mit Software-Renderer und aus Node. Sie belegen Budgets und Abläufe, aber keine Bildrate auf dem Headset.

[Eigenständigkeit](#1--eigenständigkeit) · [Layout](#2--layout) · [Sprungplatten](#3--sprungplatten) · [Gestaltung](#4--gestaltung-licht-und-ton) · [Lesbarkeit](#5--lesbarkeit) · [Durchläufe](#6--verbesserungsdurchläufe) · [Bots](#7--bots) · [Messwerte](#8--messwerte) · [Prüfungen](#9--prüfungen) · [Offen](#10--offene-punkte)

## 1 · Eigenständigkeit

Übernommen ist nur das allgemeine Motiv „Zauberschule in einer alten Burg“: Saal, Kerzen, Treppen, Kessel, Bücher, Türme. Eigenständig sind:

| Bereich | Hier |
| --- | --- |
| Namen | SPELLWICK HALL. Keine Namen, Orte, Sprüche oder Figuren aus Büchern, Filmen oder Spielen, auch nicht im Code |
| Wappen | Vier neutrale Zeichen: Falter, Schlüssel, Komet, Pilz. Keine Wappentiere, keine Buchstaben |
| Farben der Banner | Pflaume, Petrol, Kupfer und Rosé. Keine Farbpaare bekannter Häuser |
| Grundriss | Für zehn Bots entworfen und um 180° gedreht, keinem Set und keinem Drehort nachgebaut |
| Ton | Kessel, Kaminfeuer, Eulen, Turmuhr und Zauberklang sind synthetisiert. Keine Melodie |

Das ist eine Gestaltungsregel, keine Rechtsberatung. Wer die Arena erweitert, hält sich an diese Tabelle.

## 2 · Layout

![Übersicht](overview.jpg)

Außenmaß 44 × 44 m, 180° rotationssymmetrisch. 166 Kollisionskörper, 14 Spawns, 52 Pickups, 6 Pads. Die Navigation hat 408 Knoten und meldet keine Warnungen.

```
  Hof  |Gang |  Podest, Empore |Gang | Hof      Vier Höhen: Keller −4, Saal 0, Galerie 4,2, Türme und hohe Brücke 8,4.
   Pad |     | Tische  Pad     |     | Pad      Der Saal läuft von Nord nach Süd und ist oben offen. Die hohe Brücke
 Treppe|Gal. |~~~~ Brücke ~~~~~|Gal. |Treppe    zieht sich als S hindurch. An jeder Seite steigt ein Treppenturm
 ======|     |     \ (O) \     |     |======    über einem Schacht vom Keller bis zur Terrasse.
  Turm |Gal. |~~~~ Brücke ~~~~~|Gal. | Turm     (O) ist der Kesselbrunnen: Zwei Pads werfen aus dem Keller
 Treppe|     | Tische  Pad     |     |Treppe    hindurch auf die Galerien.
```

| Keller (−4 m) | Saal (0 m) | Galerie (4,2 m) | Türme und Brücke (8,4 m) |
| --- | --- | --- | --- |
| ![](cellar.jpg) | ![](hall.jpg) | ![](loft.jpg) | ![](bridge.jpg) |
| ![](workshop.jpg) | ![](fire.jpg) | ![](library.jpg) | ![](towerDown.jpg) |

- **Zu Fuß:** Jeder Spawn, jedes Item und jedes Pad ist ohne Sprungplatte erreichbar (Test).
- **Kein Abgrund:** Aus der Burg kann niemand fallen. Fallschaden gibt es im Spiel nicht, also ist jeder Sprung von Brücke oder Galerie ein Weg.
- **Items:** Mega Health liegt mitten auf der hohen Brücke, einsehbar aus Saal und Galerien. Heavy Armor liegt im Keller zwischen den beiden Kessel-Pads. Railguns liegen auf den Turmterrassen und unten an den Kellertreppen.

## 3 · Sprungplatten

**Die Besonderheit: der Kessel wirft durch den Boden.** Aus dem Keller geht es durch den Brunnen im Saalboden, an der Brücke vorbei, auf die Galerie.

| Pads | Weg | Start | Ziel | Scheitel Füße | Flugzeit | Tempo waagrecht |
| --- | --- | --- | --- | ---: | ---: | ---: |
| 2 × | Kessel → Galerie | (2,2 / −4 / 0) | (−10,6 / 4,2 / 0) | 6,4 m | 1,57 s | 8,2 m/s |
| 2 × | Saal → hohe Brücke | (0 / 0 / −12) | (−4,6 / 8,4 / −6,75) | 10,4 m | 1,55 s | 4,5 m/s |
| 2 × | Hof → Galerie | (17,4 / 0 / −17) | (10,4 / 4,2 / −16,6) | 5,6 m | 1,18 s | 5,9 m/s |

| Aus dem Kessel | Aus dem Saal |
| --- | --- |
| ![](apexCellar.jpg) | ![](apexHall.jpg) |

Alle Flüge landen mittig und vom Rand der Platte aus im Ziel und halten Kopffreiheit gegen die Schmuckgeometrie, auch gegen die schwebenden Kerzen (Test).

## 4 · Gestaltung, Licht und Ton

- **Licht:** Mond von Norden, dazu 60 gebackene Lichter für Wandleuchter, Kerzenwolken, Kamine und Kessel. Warm heißt Weg, Grün heißt Kessel, Lavendel heißt Sprungplatte.
- **Schwebende Kerzen** wippen im vorhandenen Glühprogramm, ohne eigenen Draw Call.
- **Himmel:** Vollmond mit Hof, violetter Sternenfluss, dünne Wolken, bewaldete Hügel um einen See. Ein Zweig des vorhandenen Shaders. Türme und Zinnen sind Geometrie und behalten in VR ihre Tiefe.
- **Einrichtung:** lange Tische mit Büchern und Pergament, Kamine, Bibliothek, Trankregale, Kräuterbündel, Porträts, Buntglas, Mondphasen am Brunnen, eine Turmuhr.
- **Ton:** Burgwind, Kessel, Kaminfeuer, Eulen, Turmuhr und verirrte Zauber, alles synthetisiert.

**Qualitätsprofile**

| | Performance | Balanced | Quality |
| --- | --- | --- | --- |
| Kampf im Saal | ![](performance-fight.jpg) | ![](fight.jpg) | ![](quality-fight.jpg) |
| Brücke | ![](performance-bridge.jpg) | ![](bridge.jpg) | ![](quality-bridge.jpg) |

**Im Spiel:** [Match mit HUD](match.jpg) · **Menü:** [elf Arenen](menu.jpg)

## 5 · Lesbarkeit

| Kampf im Saal | Standard | Farbenblind | Drei Bots in 15 m |
| --- | --- | --- | --- |
| ![](fight.jpg) | ![](bots-standard.jpg) | ![](bots-colorblind.jpg) | ![](bots-15m.jpg) |

Die Bot-Farben meiden Kerzengelb, Sandstein und das Lavendel der Pads.

## 6 · Verbesserungsdurchläufe

![Links der frühe Stand, rechts der Endstand](passes.jpg)

1. **Mond fehlte, Lücken an den Wandfüßen, Bodenplatten wie in einer Raumstation, blasse Flammen, winziger Kamin.** Mond an den Himmel übergeben, Wände am Saalboden geteilt, Steinplatten statt Technikmuster, Flammen mit Kern und Spitze, Kamin vergrößert.
2. **Flaschen und Kräuter unkenntlich, Brunnenrand leer, Kerzen flackerten in der Bewegung auseinander.** Formen neu gebaut, Mondphasen am Brunnen, jede Kerze passt in eine Zelle der Bewegung.
3. **Truhen wirkten wie Blöcke, eine Kiste im Keller passte nicht, Efeublätter lagen flimmernd ineinander.** Beschläge und gewölbter Deckel, Fässer statt Kiste, Blätter mit festem Abstand.

Die Tests fanden außerdem:
- Der Flug auf die hohe Brücke endete vom hinteren Rand der Platte aus auf dem Handlauf.
- Ein Fensterbogen ragte in den Flug aus dem Hof.
- Schüsse unter den Tischen trafen unsichtbare Kanten, weil der Kollisionskörper bis zum Boden reichte.
- Das Arenamenü war mit zehn Arenen voll. Es hat jetzt sechs Karten je Reihe.

## 7 · Bots

Je Schwierigkeit 12 Matches von 120 s mit sieben Bots.

| 7 Bots | Easy | Medium | Hard | Nightmare |
| --- | ---: | ---: | ---: | ---: |
| Pads Kessel → Galerie, pro Minute | 1,8 | 3,6 | 5,9 | 5,3 |
| Pads Saal → hohe Brücke | 4,6 | 5,4 | 5,0 | 2,8 |
| Pads Hof → Galerie | 0,8 | 3,3 | 5,7 | 5,0 |
| **Frags pro Minute** | 9,0 | 14,3 | 21,0 | 27,4 |
| Längster Stillstand | 2,0 s | 2,0 s | 1,7 s | 1,6 s |

| Aufenthalt in % | Easy | Medium | Hard | Nightmare |
| --- | ---: | ---: | ---: | ---: |
| Keller | 12 | 9 | 15 | 19 |
| Saal | 55 | 57 | 39 | 42 |
| Galerie | 25 | 26 | 36 | 32 |
| Türme und Brücke | 8 | 8 | 10 | 7 |

Auf Nightmare verteilen sich die Kills auf Railgun 30 %, Plasma 22 %, Pulse Rifle 22 %, Shotgun 14 % und Raketenwerfer 11 %.

**Balance-Sweep:** bestanden. In SPELLWICK HALL holt Medium gegen Easy 74 %, Hard gegen Medium 70 % und Nightmare gegen Hard 68 % der Frags, im Mittel aller Arenen 76, 66 und 65 %.

**Langer Soak:** 12 Läufe zu 30 Minuten auf Nightmare, Seeds 1 bis 3 mit sieben und 4 bis 6 mit zehn Bots, je fortlaufend und verkettet: **alle sauber**. Längster Stillstand 2,03 s, erlaubt sind 4,5 s. Mit sieben Bots fallen dabei 27 bis 29 Frags pro Minute, mit zehn 47 bis 51.

## 8 · Messwerte

| Budget | SPELLWICK HALL | Eigenes Ziel | Hartes Limit |
| --- | ---: | ---: | ---: |
| Statische Dreiecke, Balanced und Quality | 54.377 | 55.000 | 60.000 |
| Statische Dreiecke, Performance | 29.253 | 35.000 | 38.000 |
| Statische Draw Calls | 9 | 10 | 10 |
| Draw Calls im Match mit zehn Bots, Spitze | 38 | – | 80 |
| Dreiecke im Match mit zehn Bots, Balanced / Performance | 74.247 / 49.065 | – | 150.000 |
| Shader-Programme, alle Profile | 22, konstant | keine neuen | 24 |
| Texturdaten, Spitze | 33,7 MB | – | 48 MB |
| Additive / normale Partikel, Spitze mit zehn Nightmare-Bots | 357 / 58, nichts verworfen | – | 512 / 64 |
| Laden (Desktop, Software-Renderer) | 0,6–0,8 s | – | 5 s |
| Navigationsknoten | 408 | 420 | – |

Es kamen keine neue Textur und kein neues Shader-Programm dazu.

## 9 · Prüfungen

| Prüfung | Ergebnis |
| --- | --- |
| `npm run typecheck`, `npm run build` | bestanden |
| `npm test` | 1.809 bestanden, 26 übersprungen (Sweep, Soak und andere Langläufer; Sweep und Soak separat gelaufen) |
| `npm run smoke -- --firefight --perf` | bestanden, elf Arenen je 90 s und je 60 s mit zehn Nightmare-Bots, dazu das Firefight |
| `npm run test:lighting` | bestanden, alle Arenen und Profile mit zehn Bots |
| `menu-flow.mjs` mit Maus, Tastatur und simuliertem XR-Laser | bestanden |
| `audio-lifecycle.mjs` | bestanden |
| `final-audit/leaks.mjs` | bestanden, 36 Wechsel |
| `final-audit/coplanar.mjs --maps=academy` | keine flackernden Flächen |
| `lighting-benchmark.mjs … --check-layout` | Kollision, Navigation und Sichtlinien der zehn alten Arenen unverändert |
| Geometrie und gebackenes Licht der alten Arenen | bitgleich mit `main` (Performance und Balanced) |
| Balance-Sweep, langer Soak | siehe Abschnitt 7 |
| Langer Soak, alte Arenen | nicht wiederholt, an Simulation und KI wurde nichts geändert |

Im Smoke-Lauf mit zehn Bots brauchte die Simulation in DEEP CALDERA und FROST MERIDIAN 399 und 237 ms je Spielsekunde, in allen anderen Arenen unter 20. Derselbe Ausreißer steht schon im Bericht zu CONDOR CANYON. Die Ursache ist weiter offen.

Geänderte Tests: Der Kampagnentest nennt SPELLWICK HALL als Arena ohne Kapitel, Kartenlisten und Menütest kennen elf Arenen. Der Test zur Flächenausblendung in `bake.test.ts` prüft jede Arena jetzt als eigenen Test, weil alle elf zusammen nahe an das Zeitlimit eines einzelnen Tests kamen. Prüfungen und Grenzwerte blieben unverändert.

**Aufnahmen wiederholen**

```bash
npm run build && export NODE_PATH=/opt/node22/lib/node_modules
node scripts/lighting-screenshots.mjs <label> balanced '' academy   # auch performance, quality
node scripts/bot-screenshots.mjs <label> '^academy'
node scripts/arena-previews.mjs academy
```

## 10 · Offene Punkte

**Nur auf einer Quest 3 prüfbar**
- 72 Hz in Balanced und 90 Hz in Performance mit zehn Bots, vor allem längs durch den Saal.
- Schwebende Kerzen nah am Auge, Flimmern von Dachziegeln und dünnen Geländern in der Ferne.
- Helligkeit von Flammen und Buntglas in den Linsen, Lautstärke der Ambience.
- Komfort des Flugs durch den Brunnen, Höhengefühl auf der Brücke.

**Sonst**
- Die Arena hat kein Kapitel in der Kampagne.
- Heavy Armor im Keller holen Easy-Bots fast nie (0,06 pro Minute), ab Medium 0,7 bis 0,9 pro Minute.
- Nur noch 12 freie Navigationsknoten: Neue Böden brauchen einen Eintrag in `nav.exclude`.
