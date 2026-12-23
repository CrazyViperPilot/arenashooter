# Paket 12 · Abschlussaudit Grafik und WebXR

Technische und visuelle Prüfung aller sieben Arenen, aller fünf Waffen und der drei Profile, Branch `claude/loving-mayer-c9uk8b` auf `main` bei `78fc5a3`. Regeln, Balance, Kollision, Navigation, Spawns und Items sind unverändert.

**Keine echte Quest 3 war verfügbar.** Alle Messwerte stammen aus Desktop-Chromium mit Software-Renderer und aus Node. Sie belegen Budgets, Aufrufe und Abläufe, aber keine Bildrate auf dem Headset. Die Abnahme mit 72 und 90 Hz steht aus, der Ablauf dafür steht in [QUEST-TEST.md](QUEST-TEST.md).

**[Interaktive Galerie](gallery.html)**: 114 Bildpaare mit Schieberegler (lokal im Browser öffnen) · [Messwerte als JSON](measurements.json)

[Ergebnis](#1--ergebnis) · [Visuelles Audit](#2--visuelles-audit) · [WebXR](#3--webxr-und-rendering) · [Profile](#4--qualitätsprofile) · [Messwerte](#5--messwerte) · [CPU und Speicher](#6--cpu-und-speicher) · [Lecks](#7--ressourcenlecks) · [Belastung](#8--belastungstests) · [Regressionen](#9--visuelle-regressionen) · [Diagnose](#10--diagnose-für-das-headset) · [Prüfungen](#11--prüfungen) · [Offen](#12--offene-punkte)

## 1 · Ergebnis

| Befund im Ausgangsstand | Nachweis | Behebung | Danach |
|---|---|---|---|
| Flächen in derselben Ebene flimmern, in allen Arenen | 211 bis 585 sichtbare Überlappungen je Arena | `separate.ts` hebt die kleinere Fläche als Ganzes um 3 mm an | 0 in fünf Arenen, 4 in CRYO REACTOR, 17 in SUNKEN ARCHIVE, zusammen 0,2 m², fast alle nur aus über 25 m sichtbar |
| Item-Sockel stecken in Treppen und Rampen | Bilder, SLAGWORKS, CRYO REACTOR, GALE TEMPLE | kein Sockel auf Schrägen, der Ring beim Wiederkehren folgt der Neigung | behoben |
| Straßenmarkierung liegt auf statt unter Pfützen | Bilder, RAIN DISTRICT | Pfützen liegen über der Markierung | behoben |
| Himmel wird hinter Wänden vollständig berechnet | 1,00 Schattierungen je Pixel in fünf Arenen | Himmel nach den festen Flächen zeichnen, der Tiefentest verwirft den Rest | 0,00 bis 0,45 |
| Bot-Schatten verschwinden auf Bodenplatten, Pfützen und Markierungen | rund 2.700 m² Boden liegen 1,5 bis 50 mm über der Kollision, der Schatten nur 1,5 mm | Schatten im Shader entlang der Blicklinie nach vorn ziehen | sichtbar bis 32 mm |
| Shader-Objekte bleiben nach jedem Match liegen | +64 je Rundgang durch alle Arenen | Programme beim Laden fertigstellen | 0 nach 24 Wechseln |
| Foveation folgte einem Profilwechsel in VR erst nach dem nächsten Betreten | Code | `XRSessionManager.setQuality` setzt sie sofort | behoben, Test |
| LAST CARAVAN fehlte im Layoutvergleich | `lighting-benchmark.mjs` | Arena ergänzt | geprüft |

| Vorher | Nachher |
|---|---|
| ![](img/caravan-balanced-centre-E-before.jpg) | ![](img/caravan-balanced-centre-E-after.jpg) |
| ![](img/foundry-balanced-platform-3-before.jpg) | ![](img/foundry-balanced-platform-3-after.jpg) |
| ![](img/district-balanced-spawn-04-before.jpg) | ![](img/district-balanced-spawn-04-after.jpg) |

Oben: Splitter der Unterkonstruktion auf dem Rumpfrücken von LAST CARAVAN. Mitte: Sockel in der Treppe von SLAGWORKS. Unten: Markierung auf der Pfütze in RAIN DISTRICT.

## 2 · Visuelles Audit

`capture.mjs` nimmt je Arena 66 bis 73 Bilder im gebauten Spiel auf: alle zwölf Spawns, Mitte in vier Richtungen, Plattformen, unter Brücken, drei Punkte jedes gewählten Jump-Pad-Flugs, Items, Bots nah und fern, alle fünf Waffen, kritische Gesundheit, Explosionen und ein echtes Match mit sieben Nightmare-Bots. Vorher und nachher zusammen gut 1.400 Bilder. `coplanar.mjs` sucht zusätzlich in den Dreiecken nach Flächen, die um den Tiefenpuffer streiten, und prüft, ob man sie von einem begehbaren Ort sieht.

**Drei Verbesserungsdurchläufe**

1. Flächen trennen, Sockel, Pfützen, Himmel. In den neuen Bildern blieben helle Splitter auf dem Rumpfrücken von LAST CARAVAN und durchbrochene Linien über Pfützen: Einzelne Teile einer Decke gewannen, andere verloren.
2. Zusammenhängende Teile gelten als eine Fläche, die ganz gewinnt oder ganz verliert. Pfützen liegen über jeder Markierung.
3. Bei der Kontrolle der Bot-Schatten fielen zwei Dinge auf. Schatten verschwanden auf erhöhten Platten, schon im Ausgangsstand, und die Trennung hatte rund 350 m² solcher Flächen ergänzt. Außerdem hatte sie in einer Pfütze 2 mm hohe Stufen erzeugt, durch die einzelne helle Pixel schienen. Jetzt steigt eine Fläche immer als Ganzes, und der Schatten liegt über allem bis 32 mm.

**Geprüft und so gelassen**

| Beobachtung | Grund |
|---|---|
| Drei Item-Sockel ragen etwas in Wände (Munition in VOID SPIRE, LAST CARAVAN und RAIN DISTRICT) | Die Item-Position gehört zum Spielinhalt, die Items sind gut sichtbar |
| Jump-Pad-Ringe in VOID SPIRE sind sehr hell | Lesbar und gewollt auffällig. Ob sie blenden, zeigt nur das Headset |
| Ventilatorflügel in GALE TEMPLE sind einfarbig | Gestaltung des Pakets, kein fehlendes Material |
| Fliesenmuster wiederholt sich auf großen Böden | Durch Einlassungen und Licht gebrochen, im Spiel nicht störend |

![Zehn Bots in Performance, Balanced und Quality](ten-bots.jpg)

**Lesbarkeit mit zehn Bots** (Spalten: Performance, Balanced, Quality): Bots heben sich in allen Arenen und Profilen vom Hintergrund ab, nah und fern. Am schwächsten ist die Trennung in SUNKEN ARCHIVE vor dunklen Regalen und in der Ferne von LAST CARAVAN.

## 3 · WebXR und Rendering

| Bereich | Befund | Folge |
|---|---|---|
| Stereo | three r187 zeichnet jedes Auge einzeln, Multiview gibt es nur im Node-Renderer (ARCHITECTURE §2.1). Mit simuliertem Zwei-Augen-Gerät höchstens 72 Draw Calls und 148.116 Dreiecke für beide Augen zusammen | unverändert, kein Wechsel des Renderers ohne GPU-Messung |
| Auflösung | Framebuffer-Skala 0,9 / 1,0 / 1,2. Sie gilt erst für die nächste Sitzung, das ist im Standard so | Anleitung im Testplan |
| Foveated Rendering | 1,0 / 0,6 / 0,3, von three nur gesetzt, wenn die Schicht es kann | folgt jetzt sofort dem Profil |
| Bildrate | 72 und 90 Hz nur, wenn `supportedFrameRates` sie nennt. Die Rate ist eine eigene Einstellung und folgt **nicht** dem Profil | Hinweis im Testplan |
| Pixel Ratio im Fenster | höchstens 2 | unverändert |
| Frustum Culling | Arena ist ein Mesh je Material, dynamische Instanzen ohne Culling | bewusst: 30 bis 37 Draw Calls, feinere Teile kosten mehr Aufrufe als sie Dreiecke sparen |
| Instancing und Batching | Bots, Waffen, Pickups, Funken, Projektile gebündelt | unverändert |
| Shader | 22 von 24 Programmen, keine Übersetzung im Match | unverändert |
| Überzeichnung | Himmel hinter Wänden, siehe §5 | behoben, 22 bis 30 % weniger Schattierungen in den fünf offenen Arenen |
| Transparenz | keine großen transparenten Flächen, HUD und Effekte klein | unverändert |
| Texturen | Mipmaps und Anisotropie 4 auf Arena und Panels, HUD-Zähler ohne Mipmaps | unverändert |
| Uploads im Match | Eine 16×16-Matrixtextur der Pickups je Bild, dazu im Mittel 4,7 kleine HUD-Uploads je Sekunde | klein, unverändert |
| Materialwechsel | 21 bis 24 Programmwechsel je Bild und Auge | unverändert |

## 4 · Qualitätsprofile

| | Performance | Balanced | Quality |
|---|---|---|---|
| Beleuchtung | Lambert, gröberes Raster beim Einbacken | PBR mit Umgebungslicht | wie Balanced, dazu ein bewegliches Punktlicht für Explosionen |
| Statische Dreiecke | 20.084 bis 35.828 | 40.838 bis 58.514 | wie Balanced |
| Auflösung im Headset | 0,9 | 1,0 | 1,2 |
| Foveation | 1,0 | 0,6 | 0,3 |

Performance ist auf jedem Bild als einfacher zu erkennen, Umrisse, Farben und Bots bleiben gleich gut lesbar. **Quality und Balanced sehen auf dem Desktop fast gleich aus.** Der Unterschied liegt in Auflösung und Foveation und zeigt sich erst im Headset.

## 5 · Messwerte

**Desktop, ein Auge, zehn Nightmare-Bots** (`npm run test:lighting`), höchste Werte als Draw Calls / Dreiecke (je nach Lauf bis zu 30 Dreiecke Unterschied):

| Arena | Performance | Balanced | Quality |
|---|---|---|---|
| SLAGWORKS | 32 / 52.094 | 32 / 72.898 | 32 / 72.898 |
| CRYO REACTOR | 33 / 53.882 | 33 / 76.572 | 33 / 76.572 |
| VOID SPIRE | 35 / 50.090 | 35 / 59.990 | 35 / 59.990 |
| GALE TEMPLE | 32 / 55.232 | 32 / 74.892 | 32 / 74.892 |
| RAIN DISTRICT | 36 / 51.344 | 36 / 73.152 | 36 / 73.154 |
| SUNKEN ARCHIVE | 37 / 53.577 | 37 / 73.556 | 37 / 73.556 |
| LAST CARAVAN | 37 / 40.410 | 37 / 71.645 | 37 / 71.645 |

Grenzen: 80 Draw Calls, 150.000 Dreiecke. Programme 22 von 24, Texturen höchstens 33,4 von 48 MB, nachdem alle Arenen und Profile einmal geladen waren.

**Statische Arena** (Balanced und Quality / Performance): 

| Arena | Dreiecke vorher | nachher | Draw Calls |
|---|---|---|---|
| SLAGWORKS | 55.558 / 34.754 | 54.898 / 34.094 | 8 |
| CRYO REACTOR | 59.394 / 36.708 | 58.514 / 35.828 | 7 |
| VOID SPIRE | 40.838 / 30.938 | unverändert | 7 |
| GALE TEMPLE | 54.412 / 34.958 | 53.752 / 34.298 | 8 |
| RAIN DISTRICT | 54.698 / 33.026 | 54.374 / 32.702 | 9 |
| SUNKEN ARCHIVE | 54.554 / 34.759 | unverändert | 9 |
| LAST CARAVAN | 51.235 / 20.084 | unverändert | 8 |

Der Rückgang kommt nur von den Sockeln auf Schrägen.

**Überzeichnung, Desktop, ein Auge** (berechnete Schattierungen je Pixel, zehn Ansichten je Arena):

| Arena | Balanced | davon Himmel | Performance |
|---|---|---|---|
| SLAGWORKS | 2,07 → 2,07 | 0 → 0 | 2,09 → 2,09 |
| CRYO REACTOR | 2,56 → 2,56 | 0 → 0 | 2,56 → 2,56 |
| VOID SPIRE | 2,54 → **1,99** (−22 %) | 1,00 → 0,45 | 2,53 → 1,98 |
| GALE TEMPLE | 3,47 → **2,47** (−29 %) | 1,00 → 0,00 | 3,48 → 2,48 |
| RAIN DISTRICT | 3,33 → **2,40** (−28 %) | 1,00 → 0,07 | 3,29 → 2,37 |
| SUNKEN ARCHIVE | 3,07 → **2,14** (−30 %) | 1,00 → 0,07 | 3,04 → 2,12 |
| LAST CARAVAN | 3,07 → **2,23** (−27 %) | 1,00 → 0,16 | 3,09 → 2,25 |

SLAGWORKS und CRYO REACTOR haben ein Dach und keinen Himmel.

**Stereo, simuliertes Zwei-Augen-Gerät, sieben Bots, Balanced** (beide Augen zusammen):

| | SLAGWORKS | CRYO | SPIRE | TEMPLE | DISTRICT | ARCHIVE | CARAVAN |
|---|---|---|---|---|---|---|---|
| Draw Calls | 64 | 66 | 72 | 66 | 72 | 70 | 68 |
| Dreiecke | 141.940 | 148.116 | 113.572 | 141.628 | 139.620 | 142.196 | 136.774 |

**Echte Leistung im Headset: nicht gemessen.**

**Zeit je Bild im Software-Renderer** (Balanced, vier Ansichten, je vier abwechselnde Läufe beider Stände auf derselben Maschine, Median). Der Prozessor übernimmt hier die Arbeit der GPU. Die Zahl sagt nur, dass Rechenarbeit entfällt, nichts über die Quest:

| Arena | Vorher | Nachher | |
|---|---|---|---|
| SUNKEN ARCHIVE | 331 ms (323 bis 372) | **266 ms** (258 bis 279) | −20 % |
| VOID SPIRE | 175 ms (174 bis 191) | **160 ms** (157 bis 165) | −9 % |
| CRYO REACTOR, ohne Himmel | 348 ms (346 bis 364) | 354 ms (342 bis 356) | gleich, Bereiche überlappen |

Einzelne, nicht abwechselnde Läufe schwanken um bis zu 16 % und taugen nicht zum Vergleich.

## 6 · CPU und Speicher

- **Simulation:** 13 bis 23 ms je Sekunde Spielzeit mit zehn Nightmare-Bots, also 0,2 bis 0,4 ms je Takt auf dem Desktop.
- **Bild ohne Zeichnen:** 0,3 bis 0,6 ms im Mittel. Bots, Effekte, HUD und Audio zusammen.
- **Müll:** Drei von vier geprüften Arenen kommen auf 1,4 bis 1,6 MB je Sekunde, vorher und nachher gleich (`alloc.mjs`). Der größte Teil sind Zahlen, die die Engine selbst als Objekte ablegt (Halos, Pads, Uniform-Vergleich in three), keine neuen Vektoren oder Matrizen je Bild. SLAGWORKS zeigte 3,7 MB, weil sie als erste gemessen wurde und die Klangbank im Hintergrund noch entstand. Ein Umbau brächte keinen belegten Gewinn und ist unterblieben.
- **Shader und Texturen im Match:** keine Übersetzung, keine Programmabfrage, keine Mipmap-Erzeugung über 1.800 Bilder.
- **Laden:** Die Trennung kostet je Arena etwa 10 bis 40 ms auf dem Desktop (erste Fassung: bis zu 160 ms), einmalig hinter dem Ladebildschirm. Auf der Quest ist mehr zu erwarten. Ladezeiten von 1 bis 5 s sind laut Projekt in Ordnung.

## 7 · Ressourcenlecks

`leaks.mjs` wechselt in drei Runden Lobby → Arena → Lobby durch alle sieben Arenen, jedes Mal mit einem anderen Profil. Zählt WebGL-Objekte, Listener, Timer, AudioNodes und DOM-Knoten direkt im Browser.

| Im Match, Runde 1 / 2 / 3 | Vorher | Nachher |
|---|---|---|
| Shader-Objekte | **80 / 132 / 196** | 0 / 0 / 0 |
| Puffer, Texturen, Framebuffer | 254 / 40 / 39 | gleich in jeder Runde |
| Programme | 23 | 23 |
| Listener, Timer, AudioNodes | 41 / 0 / 127 | gleich in jeder Runde |
| DOM-Knoten | 211 | gleich in jeder Runde |

**Ursache:** three gibt die beiden Shader-Objekte eines Programms erst frei, wenn das Programm zum ersten Mal zeichnet. Vorab übersetzte, nie gezeichnete Programme behielten sie. `GameRenderer.precompile()` stellt jetzt alle Programme hinter dem Ladebildschirm fertig.

## 8 · Belastungstests

| Test | Umfang | Ergebnis |
|---|---|---|
| Match mit zehn Nightmare-Bots im Browser | 7 Arenen, je 60 s | bestanden, höchstens 32 Draw Calls, 72.114 Dreiecke, 22 Programme, keine verworfenen Partikel |
| Firefight | acht Schützen, 60 s, alle Waffen, Explosionen, Strahlen | bestanden |
| Soak, sieben Nightmare-Bots | 26 Läufe je 1.800 s: Seed 1 in allen Arenen, Seed 2 in SLAGWORKS, CRYO REACTOR und VOID SPIRE, Seed 3 in CRYO REACTOR, GALE TEMPLE und RAIN DISTRICT | 25 sauber, 1 Fehlschlag wie im Ausgangsstand, siehe unten. Kein NaN, Speicher stabil |
| Positionen, zehn Nightmare-Bots (`positions.mjs`, neu) | 7 Arenen, je 600 s, 3.817 Abschüsse | kein Sprung über 0,8 m je Takt, alle 3.802 Respawns auf einem Spawnpunkt, niemand außerhalb |
| Balance-Sweep | alle Schwierigkeiten, Waffen und Arenen | bestanden, Nightmare gegen Hard 63 % |

Die Abschusszahlen der Browser-Matches sind in allen sieben Arenen dieselben wie im Ausgangsstand (68, 65, 66, 40, 42, 52, 53). Die Simulation ist also unverändert.

**Fehler aus CRYO REACTOR** („Bot on the wrong level“, Seed 1, Bot 3, t = 744,6 s): **Die Behebung wirkt weiter.** Seed 1, 2 und 3 mit je 1.800 s durchgehend und 1.800 s in Matchfolgen, kein festhängender Bot.

**Ein Fehlschlag, auch im Ausgangsstand:** RAIN DISTRICT, Matchfolge mit Seed 1. Ein kämpfender Bot bewegt sich 4,52 s lang weniger als einen Meter, die Grenze ist 4,5 s. Die Gegenprobe auf `78fc5a3` liefert dieselben Zahlen (708 Abschüsse, 2.580 Pickups, 4,5167 s). Der Fall steht seit dem Vortag in `docs/HANDOFF.md` §4.1. Der Test ist unverändert.

## 9 · Visuelle Regressionen

Gleiche Kameras, gleiche Uhr, gleicher Seed. `compare.py` ordnet alle Paare nach Abweichung.

| Arena | Bilder | Pixel verändert, Mittel | größte Abweichung und Ursache |
|---|---|---|---|
| SLAGWORKS | 46 | 0,06 % | 1,55 %, Sockel in der Treppe entfernt |
| CRYO REACTOR | 44 | 0,21 % | 0,53 %, getrennte Bodenplatten, Sockel auf Rampen entfernt |
| VOID SPIRE | 46 | 0,33 % | 0,74 %, Funken und Jump-Pad-Ringe (Animation) |
| GALE TEMPLE | 49 | 0,23 % | 1,24 %, Mauerwerk und Fensterrahmen getrennt |
| RAIN DISTRICT | 46 | 0,26 % | 1,13 %, Pfütze über Markierung |
| SUNKEN ARCHIVE | 48 | 0,07 % | 0,37 %, Messinglinie jetzt durchgehend sichtbar |
| LAST CARAVAN | 48 | 0,35 % | 1,87 %, Splitter auf dem Rumpfrücken entfernt |
| Performance und Quality | 224 | 0,31 % | 3,20 %, Phase eines Jump-Pad-Rings, Bot-Schatten |

Kein Objekt, Licht oder Effekt wurde vereinfacht, um Messwerte zu verbessern. Die Menübilder unter `public/previews` zeigen keine der geänderten Stellen und bleiben.

## 10 · Diagnose für das Headset

![Anzeige im Headset, simuliert](headset.jpg)

`?perf=1` oder **Settings → Show stats**. Standardmäßig aus, dann läuft keine Zeile davon. Zeigt in VR und im Fenster echte Bildabstände mit Median, p95 und p99, verspätete Bilder, CPU-, Simulations- und GPU-Zeit (nur wenn der Browser `EXT_disjoint_timer_query_webgl2` anbietet), Draw Calls und Dreiecke je Auge, Profil, Bots, Projektile, Texturschätzung, Auflösung, Foveation und Bildrate. Jedes Match wird einzeln aufgezeichnet und lässt sich als JSON sichern oder kopieren. Mit eingeschalteter Anzeige blieb die Zeit der Bildschleife innerhalb der Messstreuung (1,20 ms aus, 0,90 ms an).

## 11 · Prüfungen

Alle Läufe auf dem Endstand, sofern nicht anders vermerkt.

| Prüfung | Ergebnis |
|---|---|
| `npm run typecheck` · `npm run build` | bestanden |
| `npm test` | 1.319 bestanden, 17 übersprungen (die langen, abgeschalteten Tests). Ausgangsstand: 1.293 und 17 |
| `lighting-benchmark.mjs ../arena-reference --check-layout` | bestanden: Kollision, Navigation und Sichtlinien aller Arenen gleich, in Balanced und Performance |
| `npm run test:lighting` | bestanden, 35 Ladevorgänge |
| `npm run smoke -- --firefight --perf` | bestanden, keine Fehler in der Konsole |
| Soak, Balance-Sweep | siehe §8. Simulation und KI sind seit dem Ausgangsstand unverändert |
| `leaks.mjs` | bestanden, 24 Wechsel. Ausgangsstand: Fehlschlag |
| `diagnostics.mjs` | bestanden |
| `menu-flow.mjs --device=mouse` | bestanden |

26 neue Tests: Licht-Bake, Flächentrennung, Schrägen, Himmel, Bot-Schatten, Foveation, Diagnose. Kein Test wurde gelockert, übersprungen oder gelöscht.

Während paralleler Langzeitläufe lief `tests/render/lighting.test.ts` einmal in sein Zeitlimit von 15 s. Allein und in der ganzen Suite besteht er.

**Erste Veröffentlichung gescheitert:** Der Testlauf auf GitHub nach der Integration (`5490a7f`) brach mit drei Zeitüberschreitungen ab: Bake von LAST CARAVAN 847 statt 800 ms, `drops buried faces` über 5 s, `lighting.test.ts` über 15 s. Der Rechner dort war in diesem Lauf bei allen Tests rund 1,9-mal so langsam wie im Lauf davor, auch bei unbeteiligten. Bake und Lichttest hätten dort auch im Ausgangsstand kaum bestanden. Am zweiten Fall hatte die Trennung einen Anteil: Sie verdoppelte lokal dessen Laufzeit. Sie ist jetzt rund dreimal so schnell. Die Geometrie ist bis auf 69 Eckpunkte in CRYO REACTOR und SUNKEN ARCHIVE (höchstens 3 mm) dieselbe, die Zahl der Überlappungen auch.

Der zweite Lauf (`c55cc63`) scheiterte auf einem ähnlich langsamen Rechner nur noch am Lichttest (17,4 s). Er backt das Licht jeder Arena viermal. Das Bake sortiert Hindernisse und Lampen jetzt je Raumblock vor (`bakeRays.ts`) und braucht ein Drittel weniger Zeit. Die Farben sind in allen Arenen bitgleich, der Test braucht hier 8,3 statt 11,3 s. Die Grenzen sind unverändert.

## 12 · Offene Punkte

Nach Wichtigkeit:

1. **Abnahme auf der Quest 3.** Bildraten in Balanced und Performance, Wärme, Foveation und alle Punkte unter „Ansehen und beurteilen“ in [QUEST-TEST.md](QUEST-TEST.md). Ohne sie ist offen, ob die Ziele 72 und 90 Hz erreicht sind.
2. **Jedes Auge wird einzeln gezeichnet.** Zeigt der Test eine Überlastung der CPU, ist Multiview der größte Hebel. Das verlangt den Node-Renderer von three und ist ein eigenes Paket.
3. **Festhängen in RAIN DISTRICT** (Seed 1, 4,52 s) und die übrigen seltenen Fälle in HANDOFF §4.1. Das sind Änderungen an der KI, hier nicht beauftragt.
4. **CRYO REACTOR hat die kleinste Reserve** an statischen Dreiecken: 1.486 in Balanced. Die Leveltexturen aller Arenen stehen bei 15,99 von 16,0 MB.
5. **21 kleine Überlappungen** (zusammen 0,2 m²) in CRYO REACTOR und SUNKEN ARCHIVE, bis auf zwei nur aus mehr als 25 m sichtbar.
6. **`tests/render/lighting.test.ts` braucht 8,3 s bei 15 s Grenze** (Ausgangsstand 10,6 s). Auf einer stark belasteten Maschine läuft er in das Zeitlimit. Dasselbe gilt für das Bake-Limit von 800 ms bei LAST CARAVAN. Trifft das den Rechner von GitHub, wird nicht veröffentlicht, bis ein neuer Lauf besteht.
7. **`GAME_VERSION`** steht noch auf `0.3.0-m3` (HANDOFF §4.3).

## Reproduzieren

```bash
export NODE_PATH=/opt/node22/lib/node_modules   # nur in der Cloud
npm run build
node scripts/final-audit/capture.mjs after                       # Bilder, etwa 2 min je Arena-Hälfte und Profil
python3 scripts/final-audit/compare.py <vorher> <nachher> out.jpg
python3 scripts/final-audit/gallery.py                           # Galerie neu bauen
node scripts/final-audit/perf.mjs after --mode=calls,overdraw,stereo   # --mode=time nur allein
node scripts/final-audit/coplanar.mjs                            # flimmernde Flächen
node scripts/final-audit/leaks.mjs                               # 24 Wechsel, etwa 1 min
node scripts/final-audit/alloc.mjs --maps=reactor,district       # Müll je Sekunde
node scripts/final-audit/positions.mjs                           # Sprünge, Respawns, Grenzen
node scripts/final-audit/diagnostics.mjs                         # Entwickleranzeige
```

Alle Skripte nehmen `--root=<Checkout>` für den Vergleich mit einem anderen Stand.
