# CONDOR CANYON · Schlucht mit Felsbogen und Glasstegen

![Blick vom Glassteg über den Bogen](preview.jpg)

Zehnte Arena für ArenaShooter (`canyon`), Branch `claude/magical-planck-uf8s6w`, gebaut auf `main` bei `928c0b0`. Wunsch des Eigentümers: Grand Canyon, Höhe und Tempo, 6 bis 10 Bots. Alle Formen, Farben und Töne entstehen im Code. **Keine echte Quest 3 war verfügbar.** Alle Messwerte stammen aus Desktop-Chromium mit Software-Renderer und aus Node. Sie belegen Budgets und Abläufe, aber keine Bildrate auf dem Headset.

[Anregungen](#1--anregungen) · [Layout](#2--layout) · [Sprungplatten](#3--sprungplatten) · [Gestaltung](#4--gestaltung-und-licht) · [Lesbarkeit](#5--lesbarkeit) · [Durchläufe](#6--verbesserungsdurchläufe) · [Bots](#7--bots) · [Messwerte](#8--messwerte) · [Prüfungen](#9--prüfungen) · [Offen](#10--offene-punkte)

## 1 · Anregungen

Übernommen sind Prinzipien, keine Grundrisse, Namen oder Assets. Die Fachseiten waren aus dieser Umgebung nicht abrufbar. **Gelesen wurden nur die Auszüge der Suchergebnisse, nicht die vollständigen Seiten.**

| Prinzip aus den Beschreibungen | Hier |
| --- | --- |
| Drei Ebenen, die sich sehen und über Rampen verbunden sind | Ufer, Terrasse und Kante, dazu die Flüge darüber |
| Offene Karten werden für Sackgassen kritisiert | Keine Sackgassen: Ein Test sperrt jeden einzelnen Knoten der Navigation, alles bleibt erreichbar |
| Das beste Item liegt am ungünstigsten Ort | Mega Health liegt mitten in der Furt, einsehbar von der Kante und vom Ufer |
| Sprungplatten mit langen, angreifbaren Flügen | Sechs Platten tragen einmal rund um die Schlucht |
| Tödliche Tiefe unter schmalen Wegen | Der Fluss unter Bogen, Brücken und Glasstegen |
| Nahe und weite Kämpfe wechseln sich ab | Höhle und Pfeiler unten, freie Sicht oben |

Quellen, Arenen: [DM-Tempest](https://unrealarchive.org/wikis/the-liandri-archives/DM-Tempest.html), [DM-Turbine](https://unrealarchive.org/wikis/the-liandri-archives/DM-Turbine.html), [DM-Fractal](https://liandri.beyondunreal.com/DM-Fractal), [DM-HyperBlast](https://unreal.fandom.com/wiki/DM-HyperBlast), [DM-Phobos](https://unreal.fandom.com/wiki/DM-Phobos), [DM-Morpheus](https://unrealarchive.org/wikis/the-liandri-archives/DM-Morpheus.html), [DM-Peak](https://unrealarchive.org/wikis/the-liandri-archives/DM-Peak.html), [DM-Antalus](https://unrealarchive.org/wikis/the-liandri-archives/DM-Antalus.html) mit [Kritik](https://beyondunreal.com/articles/bu-reviews-ut2003-part-2), [DM-Rankin](https://unreal.fandom.com/wiki/DM-Rankin), [Q3DM17](https://lvlworld.com/review/id:1876), [Q3DM13](https://quake.fandom.com/wiki/Q3DM13:_Lost_World), [Analyse von Deck16](https://sites.google.com/view/leveldesigner/english-version/case-studies/deck16-analysis), [Shacknews über Quake 3](https://shacknews.com/article/101156/rocket-jump-quake-and-the-golden-age-of-first-person-shooters?page=16).
Leveldesign: [UT3 Map Theory](https://docs.unrealengine.com/udk/Three/UT3MultiplayerMapTheory.html), [Map Design](https://unrealarchive.org/wikis/unreal-wiki/Legacy:Map_Design.html), [Map Flow](https://unrealarchive.org/wikis/unreal-wiki/Legacy:Map_Flow.html).
Gestein: [National Park Service, Formationen](https://nps.gov/grca/learn/nature/geologicformations.htm), [Schichten](https://www.nps.gov/articles/000/grcatime-layered-paleozoic-rock.htm), [Grand Canyon Trust](https://www.grandcanyontrust.org/?p=13476).

## 2 · Layout

![Übersicht](overview.jpg)

Außenmaß 44 × 44 m, 180° rotationssymmetrisch. 169 Kollisionskörper, 14 Spawns, 53 Pickups, 10 Pads. Die Navigation hat 298 Knoten und meldet keine Warnungen.

```
  Strand|Fluss| Kante 7,8 __________ Rampe     Zwei Felsbögen liegen sich gegenüber, der nördliche mit der Osttrasse,
   0  Pad|Steg |   Pad       |Terrasse         der südliche mit der Westtrasse. Die Südhälfte ist die gedrehte Nordhälfte.
  ------+-----+--- Hals --- | 3,6
  Trasse|  Fluss (  BOGEN  ) Fluss |           Vier Übergänge: Furt unter dem Bogen, der Bogen selbst,
   3,6  |--------- Hals ---------| Trasse      je eine Seilbrücke an den Trassen.
 Terrasse|     Kante 7,8     |Steg | Pad
   Rampe ‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾|Fluss| Strand
```

| Ufer (0 m) | Terrasse und Trasse (3,6 m) | Kante (7,8 m) |
| --- | --- | --- |
| ![](bank.jpg) | ![](shelf.jpg) | ![](neck.jpg) |
| ![](ford.jpg) | ![](bridge.jpg) | ![](skywalk.jpg) |
| **Höhle durch den Hals** | **Ruine** | **Strand** |
| ![](cave.jpg) | ![](ruin.jpg) | ![](beach.jpg) |

- **Zu Fuß:** Jeder Spawn, jedes Item und jedes Pad ist ohne Sprungplatte erreichbar (Test).
- **Fluss:** Wer hineinfällt, ist raus. Der letzte Angreifer bekommt den Frag.
- **Items:** Mega Health in der Furt, Heavy Armor und eine Railgun außen auf den Glasstegen, zwei Railguns auf dem Bogen, Raketenwerfer an Strand und Ufer. Von jedem Startpunkt aus liegt die nächste Waffe 4,7 bis 8,5 m entfernt.

## 3 · Sprungplatten

**Die Besonderheit: die Kondorlinie.** Sechs Platten tragen einen Läufer einmal rund um die Schlucht: Strand → Trasse → Kante → Strand der anderen Seite. Eine Runde dauert unter 25 s (Test). Zwischen zwei Flügen liegen nur ein paar Schritte. Vier weitere sind die Abkürzungen nach oben.

| Pads | Weg | Start | Ziel | Scheitel Füße | Flugzeit | Tempo waagrecht |
| --- | --- | --- | --- | ---: | ---: | ---: |
| 2 × | Strand → Trasse | (18,6 / 0 / 17) | (18,6 / 3,6 / 2) | 7,6 m | 1,59 s | 9,5 m/s |
| 2 × | Trasse → Kante | (18,4 / 3,6 / −6) | (6,5 / 7,8 / −17) | 12,1 m | 1,66 s | 9,7 m/s |
| 2 × | Kante → Strand | (−7,6 / 7,8 / −19,9) | (−18,4 / 0 / −19,6) | 10,8 m | 1,67 s | 6,5 m/s |
| 2 × | Ufer → Hals | (6 / 0 / −9,6) | (0,2 / 7,8 / −11,4) | 10,8 m | 1,67 s | 3,6 m/s |
| 2 × | Bastion → Bogen | (−8,2 / 3,6 / −3,8) | (−0,1 / 7,8 / −2,4) | 10,0 m | 1,34 s | 6,1 m/s |

| Flug zur Trasse | Flug zur Kante | Flug zum Strand |
| --- | --- | --- |
| ![](apexStrip.jpg) | ![](apexRim.jpg) | ![](apexBeach.jpg) |

Alle Flüge landen mittig und vom Rand der Platte aus im Ziel und halten Kopffreiheit gegen die Schmuckgeometrie (Test).

## 4 · Gestaltung und Licht

- **Fels als Höhenmesser:** Die Farbe der Schicht hängt an der Höhe. Dunkler Schiefer am Fluss, dann Ocker, Grün, roter Sandstein und heller Kalk an der Kante. Ein Blick auf die Wand sagt, auf welcher Ebene man steht.
- **Licht:** hohe Mittagssonne, gebacken. In der Höhle hängen zwei warme Lampen, am Bogen spiegelt der Fluss türkis.
- **Ferne:** Tafelberge, Canyonwände und Wasserfall sind Geometrie und behalten in VR ihre Tiefe. Himmel und Wolken sind ein Zweig des vorhandenen Shaders.
- **Leben:** Der Fluss strömt, drei Kondore kreisen. Beides läuft im vorhandenen Glühprogramm ohne eigenen Draw Call.
- **Orchidee** ist Pads und Landemarken vorbehalten.
- **Ton:** Wind, Stromschnellen, Wasserfall, Kondorrufe und Steinschlag, alles synthetisiert.

**Qualitätsprofile**

| | Performance | Balanced | Quality |
| --- | --- | --- | --- |
| Kampf mit zehn Bots | ![](performance-fightFar.jpg) | ![](fightFar.jpg) | ![](quality-fightFar.jpg) |
| Glassteg | ![](performance-skywalk.jpg) | ![](skywalk.jpg) | ![](quality-skywalk.jpg) |

**Im Spiel:** [Match mit HUD](match.jpg) · **Menü:** [zehn Arenen](menu.jpg)

## 5 · Lesbarkeit

| Kampf am Ufer | Standard | Farbenblind | Drei Bots in 15 m |
| --- | --- | --- | --- |
| ![](fight.jpg) | ![](bots-standard.jpg) | ![](bots-colorblind.jpg) | ![](bots-15m.jpg) |

Die Bot-Farben meiden Orange, Rotbraun und Orchidee. Der Fels ist überall heller oder wärmer als die dunklen Rüstungen.

## 6 · Verbesserungsdurchläufe

![Links der frühe Stand, rechts der Endstand](passes.jpg)

1. **Glasstege von oben schwarz, Felswände mit Lücken, Schatten zu dunkel, Felsbrocken wie Eimer.** Falsch herum gebaute Flächen gedreht. Schichten haben jetzt ein geschlossenes Profil mit Absätzen, Felsbrocken eine Kappe. Schatten aufgehellt.
2. **Ferne ohne Dunst, marmorierte Wolken, violetter Schiefer, fleckige Ruine, graues Holz.** Dunst für die Tiefe, ruhigere Wolken, warmes Braun, saubere Ausschnitte der Textur, wärmeres Holz.
3. **Kahler Himmel, Kiesel auf dem Glas.** Lockere Wolken, die Glasstege bleiben frei.
4. **Farben außerhalb des erlaubten Bereichs, drei fast gleiche Töne in der Farbenblind-Palette.** Wasser, Lampen und Kondore neu abgestimmt, Palette umsortiert.

Die Tests fanden außerdem:
- Eine Platte stand so nah an der Wand, dass Körper am Rand im Fels gestanden hätten.
- Zwei Bot-Farben lagen zu nah an der Akzentfarbe.
- Die Rekordtabelle lief mit zehn Arenen in den Zurück-Knopf. Ihre Zeilen passen sich jetzt an.

## 7 · Bots

Je Schwierigkeit 24 Matches von 120 s.

| 7 Bots | Easy | Medium | Hard | Nightmare |
| --- | ---: | ---: | ---: | ---: |
| Pads Strand → Trasse, pro Minute | 0,3 | 0,2 | 2,9 | 3,1 |
| Pads Trasse → Kante | 2,7 | 5,4 | 8,0 | 6,9 |
| Pads Kante → Strand | 0,4 | 0,6 | 0,6 | 0,7 |
| Pads Ufer → Hals | 5,8 | 9,9 | 9,6 | 9,7 |
| Pads Bastion → Bogen | 2,0 | 4,7 | 3,4 | 3,6 |
| **Frags pro Minute** | 10,6 | 17,9 | 23,7 | 31,8 |
| Stürze in den Fluss ohne Gegner, gesamt | 5 | 0 | 0 | 1 |
| **Frags pro Minute mit 10 Bots** | 19,0 | 30,2 | 41,6 | 55,6 |

| Aufenthalt in %, 10 Bots (8 Matches) | Easy | Medium | Hard | Nightmare |
| --- | ---: | ---: | ---: | ---: |
| Ufer | 19 | 21 | 23 | 24 |
| Terrasse und Trasse | 34 | 34 | 36 | 38 |
| Kante | 43 | 40 | 33 | 29 |
| Darüber, im Flug | 3 | 6 | 8 | 9 |

Auf Nightmare mit sieben Bots verteilen sich die Kills auf Pulse Rifle 36 %, Plasma 19 %, Shotgun 18 %, Raketenwerfer 16 % und Railgun 12 %.

**Balance-Sweep:** bestanden. Medium gegen Easy 76 %, Hard gegen Medium 65 %, Nightmare gegen Hard 64 % der Frags, im Mittel aller Arenen 76, 66 und 64 %.

**Langer Soak:** 12 Läufe zu 30 Minuten auf Nightmare, Seeds 1 bis 3 mit sieben und 4 bis 6 mit zehn Bots, je fortlaufend und verkettet: **alle sauber**. Längster Stillstand 2,22 s, erlaubt sind 4,5 s.

## 8 · Messwerte

| Budget | CONDOR CANYON | Eigenes Ziel | Hartes Limit |
| --- | ---: | ---: | ---: |
| Statische Dreiecke, Balanced und Quality | 52.743 | 55.000 | 60.000 |
| Statische Dreiecke, Performance | 18.653 | 35.000 | 38.000 |
| Statische Draw Calls | 9 | 10 | 10 |
| Draw Calls im Match mit zehn Bots, Spitze | 38 | – | 80 |
| Dreiecke im Match mit zehn Bots, Balanced / Performance | 72.857 / 38.763 | – | 150.000 |
| Shader-Programme, alle Profile | 22, konstant | keine neuen | 24 |
| Texturdaten, Spitze | 33,7 MB | – | 48 MB |
| Additive / normale Partikel, Spitze mit zehn Nightmare-Bots | 370 / 51, nichts verworfen | – | 512 / 64 |
| Laden (Desktop, Software-Renderer) | 0,8–1,2 s | – | 5 s |
| Navigationsknoten | 298 | 420 | – |

Es kamen keine neue Textur und kein neues Shader-Programm dazu.

## 9 · Prüfungen

| Prüfung | Ergebnis |
| --- | --- |
| `npm run typecheck`, `npm run build` | bestanden |
| `npm test` | 1.747 bestanden, 24 übersprungen (Sweep, Soak und andere Langläufer; Sweep und Soak separat gelaufen) |
| `npm run smoke -- --firefight --perf` | bestanden, zehn Arenen je 90 s und je 60 s mit zehn Nightmare-Bots, dazu das Firefight |
| `npm run test:lighting` | bestanden, alle Arenen und Profile mit zehn Bots |
| `menu-flow.mjs` mit Maus, Tastatur und simuliertem XR-Laser | bestanden, je 32 Matches ohne Lecks |
| `audio-lifecycle.mjs` | bestanden |
| `final-audit/leaks.mjs` | bestanden, 33 Wechsel |
| `final-audit/coplanar.mjs --maps=canyon` | keine flackernden Flächen |
| `lighting-benchmark.mjs … --check-layout` | Kollision, Navigation und Sichtlinien der neun alten Arenen unverändert |
| Balance-Sweep, langer Soak | siehe Abschnitt 7 |
| Langer Soak, alte Arenen | nicht wiederholt, an Simulation und KI wurde nichts geändert |

Im Smoke-Lauf brauchte die Simulation in DEEP CALDERA und FROST MERIDIAN einmalig 389 und 230 ms je Spielsekunde statt rund 15. Eine Wiederholung im Browser ergab 15,8 und 18,8 ms, in Node sind Branch und `main` gleich schnell. Die Ursache des Ausreißers ist nicht geklärt, vermutlich war es Last auf dem Rechner.

Geänderte Tests: Der Test zu `nav.holdFlight` und der Kampagnentest nennen CONDOR CANYON jetzt ausdrücklich. Grenzwerte blieben unverändert.

**Aufnahmen wiederholen**

```bash
npm run build && export NODE_PATH=/opt/node22/lib/node_modules
node scripts/lighting-screenshots.mjs <label> balanced '.*' canyon   # auch performance, quality
node scripts/bot-screenshots.mjs <label> '^canyon'
node scripts/polish-match.mjs <label>
```

## 10 · Offene Punkte

**Nur auf einer Quest 3 prüfbar**
- 72 Hz in Balanced und 90 Hz in Performance mit zehn Bots, vor allem von Kante und Bogen über die ganze Schlucht.
- Höhengefühl auf den Glasstegen, Komfort von drei langen Flügen nacheinander.
- Helligkeit des Kalks an der Kante in den Linsen.
- Orchideenfarbene Pads gegen Mega Health, dünne Seile und Geländer in der Ferne, Lautstärke der Ambience.

**Sonst**
- Bots laufen die Kondorlinie nicht als Ganzes. Den Flug zurück zum Strand nehmen sie auf jeder Stufe selten, den Flug vom Strand zur Trasse auf Easy und Medium.
- Die Arena hat kein Kapitel in der Kampagne.
