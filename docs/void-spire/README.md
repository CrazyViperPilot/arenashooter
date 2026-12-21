# VOID SPIRE · Die Gravitationsschmiede

[22 Bildpaare im Browser vergleichen](vergleich.html) · [Produktionsbuild mit HUD](after-match.jpg) · [Flugbahnen und Sichtlinien](#4--spielregeln-und-flugbahnen)

![Blick vom südöstlichen Spawn über Rampe und Brücke zur Schmiede](after-spawn.jpg)

Grundlage ist Paket 5 auf `feature/cryo-reactor-redesign`, Commit `59e70151cd54401cb783524733d9b2c3a9141d09`. Der ursprüngliche lokale Checkout `222d8a1` enthielt die Grafikpakete noch nicht. Die Arbeit liegt auf `feature/void-spire`. Alle Formen entstehen im Projekt aus prozeduraler Geometrie.

## 1 · Gestaltung

Vom Spawn zeigt die nächste Rampe zum Mitteldeck. Daneben bleibt die offene Brücke als zweiter Weg sichtbar. Die Spindel reicht bis −9,92 m. Sie verbindet die vier Feldgeneratoren optisch mit dem Turm. Die Ziffern 06 und 11 sind von unten lesbar. Das geteilte goldene Zeichen oben auf der Krone markiert die Railgun-Ebene.

## 2 · Aufbau und Orientierung

Die vier Inselzeichen sind Dreieck im Südosten, Raute im Südwesten, Kreuz im Nordwesten und Sechseck im Nordosten. Die Zeichen erscheinen auf der Deckung, unter den Inseln, auf der Rampe und am Mitteldeck. Unter den [Inselplatten](after-coils.jpg) sitzen Diagonalträger, drei Spulen und zwölf Kühlrippen. Stahlplatten teilen die acht Brücken in sechs Abschnitte. Kurze helle Einsätze kennzeichnen die offenen Ränder. Die [Pfeile auf dem Mitteldeck](after-route.jpg) weisen zum Mittelpunkt des Sprungpads.

| Station | Dauerhafte Kennzeichnung | Unterbau |
| --- | --- | --- |
| Süd · Mega Health | Mintfarbenes Plus | [Druckbehälter](after-medical.jpg) |
| Nord · Heavy Armor | Goldener Schild | [Panzerkeil mit V-Streben](after-shield.jpg) |
| Ost · Plasma | Violetter Blitz | [Vier Kondensatorscheiben](after-capacitor.jpg) |
| West · Shotgun | Zwei Patronen | [Zwei lange Läufe](after-barrels.jpg) |

Alle Stationszeichen sind Teil der statischen Geometrie und bleiben während des Item-Respawns sichtbar.

## 3 · Material und Sichtprüfung

- **Erster Durchgang** · Die durchgehenden pinken Konturen der Referenz wichen Metallprofilen. Beim Blick [von unten](pass1-underside.jpg) wirkte der Kern noch flach. Querreifen, dunkle Stege, eine gerillte Leuchtfläche und violettes Reflexlicht auf den Panzerplatten geben ihm nun Tiefe. Die Spindel trägt eine langsame aufsteigende Welle. Planet, Sterne, Nebel und Horizont bleiben fest.
- **Zweiter Durchgang** · Die Pfeile führten zuerst seitlich am Pad vorbei. Sie folgen jetzt der Diagonalen vom Rampenausgang. Die vorhandenen Pad-Effekte nutzen auf dieser Karte Gold. Im [Kontrasttest](pass2-duel.jpg) verlief der helle Kanal direkt hinter Ostra-9. Die Fuge ist jetzt auf Körperhöhe unterbrochen. Shim steht vor einem dunklen Pylon mit kurzen Goldmarken.
- **Schlussprüfung** · Die neue Verkleidung ragte an einer Deckung in sechs streifende Blickrichtungen. Ein innenliegender Träger mit bündigen Enden, geschlossene Mitteldeck-Unterbauten und vier Eckstützen am Turm stellen die geprüften Sichtlinien wieder her. Die abschließenden Aufnahmen zeigen diese Fassung.

Das Spiel nutzt für Shim und Ostra-9 die kartenspezifischen Farben Eisweiß und Limettengrün. Für den zusätzlichen Härtetest verwendet nur die Aufnahmeroutine die goldene und pinke Stammfarbe. Die Bot-Paletten bleiben unverändert.

| Performance | Balanced | Quality |
| --- | --- | --- |
| ![Kontrast Performance](duel-performance.jpg) | ![Kontrast Balanced](duel-balanced.jpg) | ![Kontrast Quality](duel-quality.jpg) |

## 4 · Spielregeln und Flugbahnen

Der erweiterte Layoutvergleich lädt beide Stände unabhängig und vergleicht die erzeugten Kollisionskörper samt Oberflächentypen, Navigation, Spawns, Itemdaten, Sprungpads, Beleuchtungsdaten und übrigen Gameplay-Felder. Alle vier Karten stimmen überein.

| Karte | Kollisionskörper | Knoten | Gerichtete Verbindungen |
| --- | ---: | ---: | ---: |
| SLAGWORKS | 101 | 416 | 2.466 |
| CRYO REACTOR | 60 | 394 | 2.399 |
| VOID SPIRE | 43 | 394 | 2.304 |
| Proto | 14 | 245 | 1.675 |

Auf VOID SPIRE bleiben 10 Spawns, 48 Pickups, 6 Pads, 17 Bake-Lichter und `killY = -20` erhalten. Für die optische Kontrolle schneidet ein Raycaster die tatsächlich erzeugten Dreiecke von jedem Spawn auf 1,60 m Augenhöhe zu jedem Itemstandort auf 1,35 m Körperhöhe. Pro Detailstufe bleiben dieselben 251 von 480 Strahlen frei und 229 verdeckt. Das ist eine Stichprobe. Die Spielsimulation nutzt für Treffer und Bot-Sicht weiter die vollständig verglichenen Kollisionskörper.

Der neue Test setzt den Spieler mittig und ohne Anlauf auf jedes Pad. Bei jedem Schritt mit 60 Hz prüft er das von Start- und Endposition umschlossene Volumen mit 0,60 × 0,60 m Grundfläche. Die Höhe von 2,12 m enthält die maximalen 2 m Augenhöhe und 12 cm Reserve. Die Prüfung umfasst die Ausstattung beider Detailstufen und die festen Körper über dem 1,70-m-Spielerkörper. Für Einlagen an den Füßen gelten 25 mm Toleranz. Der bestehende Test prüft zusätzlich acht außermittige Starts pro Pad auf sichere Landung.

| Start (X, Z) in m | Zielhöhe | Höchster Fußpunkt | Höchstes Prüfvolumen | Erster Bodenkontakt | Horizontaler Zielfehler |
| --- | ---: | ---: | ---: | ---: | ---: |
| SE (+6, +8,5) | 6 m | 8,0003 m | 10,1203 m | Tick 74 | 0,54 mm |
| SW (−6, +8,5) | 6 m | 8,0003 m | 10,1203 m | Tick 74 | 0,54 mm |
| NW (−6, −8,5) | 6 m | 8,0003 m | 10,1203 m | Tick 74 | 0,54 mm |
| NE (+6, −8,5) | 6 m | 8,0003 m | 10,1203 m | Tick 74 | 0,54 mm |
| Ost (+4,3, 0) | 11 m | 15,0005 m | 17,1205 m | Tick 101 | < 0,01 mm |
| West (−4,3, 0) | 11 m | 15,0005 m | 17,1205 m | Tick 101 | < 0,01 mm |

Alle sechs mittigen Flüge sind bis einschließlich Landung frei. Die Kopffreiheit wurde simuliert. Seitliches Steuern, reale Kopfbewegungen und Explosionen können den Flug verändern.

## 5 · Technik und Messwerte

Der Karten-Builder schreibt die Bauteile direkt in die sieben vorhandenen Materialpuffer. Die gemeinsame Geometrie nutzt die Platten-, Profil- und Drehwerkzeuge aus den vorherigen Paketen. Die vertieften Verkleidungen berücksichtigen dieselben Innenmaße bei Beleuchtung und Entfernung verdeckter Flächen. Alle markanten Umrisse bleiben in Performance erhalten. Dort entfallen kleine Lamellen, Schrauben und Schlitze. Rundungen erhalten weniger Facetten. Keine neuen Renderpässe, Echtzeitlichter, Texturen oder Projektabhängigkeiten.

| Profil | Statische Dreiecke vorher → nachher | Statische Aufrufe | Sieben Bots vorher → nachher | Aufrufe im Match | Programme | Texturbytes beim ersten Laden |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Performance | 12.770 → 30.938 | 7 | 24.800 → 42.968 | 30 | 23 | 25.914.963 |
| Balanced | 23.790 → 40.838 | 7 | 35.820 → 52.868 | 30 | 24 | 25.914.963 |
| Quality | 23.790 → 40.838 | 7 | 35.820 → 52.868 | 30 | 24 | 28.711.163 |

`test:lighting` misst den Produktionsbuild in Chromium mit SwiftShader bei 480 × 270, sieben Nightmare-Bots, Seed 3, fünf Sekunden nach Simulationsstart. Die 15 Kartenladungen enthalten zwei wiederholte Balanced-Zyklen. Die höchste geschätzte Texturmenge liegt vor und nach dem Umbau bei 28.711.163 Bytes. Die Schätzung umfasst die Nutzdaten der WebGL-Texturen ohne Treiber- und Renderpuffer. Die letzten zwei Balanced-Läufe blieben bei 45 Geometrien, 29 Texturen und 24 Programmen auf VOID SPIRE. Die Messwerte beschreiben Stichproben auf Desktop-WebGL.

Die Spire-Ladezeiten im finalen Budgetlauf lagen zwischen 389 und 1.205 ms. Die separate Aufnahme mit 960 × 540 meldete für den Licht-Bake 122 ms in Performance, 153 ms in Balanced und 108 ms in Quality. Dies sind Einzelmessungen auf einem geteilten Rechner. Die Grenzwerte von 38.000 bzw. 60.000 statischen Dreiecken, 10 statischen Aufrufen, 80 Match-Aufrufen, 150.000 Match-Dreiecken, 24 Programmen und 48 MB Texturen wurden eingehalten.

## 6 · Vergleich und Abnahme

### Balanced

15 kontrollierte Paare aus dem Three.js-Spielrenderer mit identischen Kameras, 75° vertikalem Sichtfeld, 960 × 540 Pixeln und zwei Sekunden Levelzeit. Das Skript setzt die Pickups für diese Aufnahmen auf verfügbar und zeichnet die echten Modelle und Pad-Effekte. Das Kreuzfeuer stellt sieben Gegner und zwei Strahlen reproduzierbar auf. Die beiden Sprungkameras liegen 1,60 m über den gemessenen Scheitelpunkten. Einige Außenansichten nutzen freie Kameras im Fallraum. Die JPEGs sind direkte Ausgaben des Renderers.

| Blick | Paket 5 | Paket 6 |
| --- | --- | --- |
| Spawn · Südost | ![Spawn · Südost vorher](before-spawn.jpg) | ![Spawn · Südost nachher](after-spawn.jpg) |
| Rampe · Dreieck | ![Rampe · Dreieck vorher](before-ramp.jpg) | ![Rampe · Dreieck nachher](after-ramp.jpg) |
| Brücke · Südring | ![Brücke · Südring vorher](before-bridge.jpg) | ![Brücke · Südring nachher](after-bridge.jpg) |
| Süd · Mega Health | ![Süd · Mega Health vorher](before-mega.jpg) | ![Süd · Mega Health nachher](after-mega.jpg) |
| Nord · Heavy Armor | ![Nord · Heavy Armor vorher](before-armor.jpg) | ![Nord · Heavy Armor nachher](after-armor.jpg) |
| Ost · Plasma | ![Ost · Plasma vorher](before-plasma.jpg) | ![Ost · Plasma nachher](after-plasma.jpg) |
| West · Shotgun | ![West · Shotgun vorher](before-shotgun.jpg) | ![West · Shotgun nachher](after-shotgun.jpg) |
| Mitteldeck · Südwest | ![Mitteldeck · Südwest vorher](before-approach.jpg) | ![Mitteldeck · Südwest nachher](after-approach.jpg) |
| Turm · von Süden | ![Turm · von Süden vorher](before-tower.jpg) | ![Turm · von Süden nachher](after-tower.jpg) |
| Spindel · von unten | ![Spindel · von unten vorher](before-underside.jpg) | ![Spindel · von unten nachher](after-underside.jpg) |
| Turmdeck · +6 m | ![Turmdeck · +6 m vorher](before-deck.jpg) | ![Turmdeck · +6 m nachher](after-deck.jpg) |
| Sprung zum Turm | ![Sprung zum Turm vorher](before-crown.jpg) | ![Sprung zum Turm nachher](after-crown.jpg) |
| Sprung zur Railgun | ![Sprung zur Railgun vorher](before-rail.jpg) | ![Sprung zur Railgun nachher](after-rail.jpg) |
| Blick von +11 m | ![Blick von +11 m vorher](before-above.jpg) | ![Blick von +11 m nachher](after-above.jpg) |
| Kreuzfeuer · sieben Bots | ![Kreuzfeuer · sieben Bots vorher](before-fight.jpg) | ![Kreuzfeuer · sieben Bots nachher](after-fight.jpg) |

### Alle drei Grafikprofile

| Profil | Spawn | Kreuzfeuer mit sieben Bots |
| --- | --- | --- |
| Performance | [Vorher](before-performance-spawn.jpg) · [Nachher](after-performance-spawn.jpg) | [Vorher](before-performance-fight.jpg) · [Nachher](after-performance-fight.jpg) |
| Balanced | [Vorher](before-spawn.jpg) · [Nachher](after-spawn.jpg) | [Vorher](before-fight.jpg) · [Nachher](after-fight.jpg) |
| Quality | [Vorher](before-quality-spawn.jpg) · [Nachher](after-quality-spawn.jpg) | [Vorher](before-quality-fight.jpg) · [Nachher](after-quality-fight.jpg) |

Die drei weiteren Paare zeigen ein echtes Match im Produktionsbuild mit HUD, sieben Nightmare-Bots, Seed 3, unverändertem Itemverhalten und zwei Sekunden Matchzeit nach dem Countdown. Die Kamera befindet sich bei (−12,5 / 1,609 / −20,5) m. Partikel und andere Echtzeiteffekte können zwischen Aufnahmen abweichen. Die Gegner bewegen sich selbstständig und verteilen sich über die Arena.

| Profil | Paket 5 | Paket 6 |
| --- | --- | --- |
| Performance | ![Performance vorher](before-performance-match.jpg) | ![Performance nachher](after-performance-match.jpg) |
| Balanced | ![Balanced vorher](before-match.jpg) | ![Balanced nachher](after-match.jpg) |
| Quality | ![Quality vorher](before-quality-match.jpg) | ![Quality nachher](after-quality-match.jpg) |

### Testergebnisse

- Typecheck und Produktionsbuild bestanden. 807 Tests bestanden, neun optionale Tests übersprungen. Die Langläufe für Balance und Soak waren im regulären Testlauf deaktiviert.
- Der Layoutvergleich, die sechs Kopf- und Landetests, die Budgettests und der Test der acht Brückenkanten bestanden. Die übrigen Karten verwenden ihre bisherigen Designs.
- Der Smoke-Test bestand für den Desktop-Einstieg, den Prototyp und alle drei Arenen ohne Konsolen- oder Seitenfehler. In 90 Sekunden auf VOID SPIRE mit drei Bots gab es 10 Frags, 83 Itemaufnahmen und 20 Pad-Ereignisse. Spitze 26 Draw Calls, konstant 24 Programme, keine verworfenen Partikel. Nach erneutem Laden weiterhin 45 Geometrien und 28 Texturen.
- Der separate Fünf-Minuten-Test lief mit sieben Nightmare-Bots und Seed 1 in beiden Checkouts. Alle 126.000 Bot-Positionen stimmten tickgenau überein. Beide Läufe zählten 218 Todesereignisse, einen Suizid, 568 Itemaufnahmen und einen Sturz unter die Kill-Ebene. Derselbe Bot stürzte im selben Tick ab. Das bestehende Risiko offener Kanten blieb erhalten. Keine ungültigen Werte, Programmabstürze, Regelverletzungen oder feststeckenden Bots über 4,5 s. Das längste Intervall ohne 0,5 m Fortschritt auf einem Pfad betrug 1,10 s. Die interne Blockadeerkennung erreichte höchstens 1,27 s.
- [Messprotokoll](measurements.json) mit Laufzeitdaten zu beiden Ständen und den abschließenden Smoke-Werten. Die Galerie wurde bei 380 und 1.080 Pixeln Breite in Chromium geprüft. Alle 22 Paare ließen sich laden.

### Reproduktion

Node 24, Projektabhängigkeiten und für die WebGL-Skripte ein über `NODE_PATH` auflösbares Playwright mit Chromium. Alle Befehle im Projektstamm ausführen. Für die Vergleichsbilder die beiden Aufnahmeskripte auch im separaten Referenz-Checkout ausführen. Dadurch sind dieselben Kameras, Bots und Pickups definiert. Keine Laufzeitdatei von Paket 6 in den Referenzstand kopieren.

```sh
npm ci
git worktree add --detach ../spire-base 59e7015
(cd ../spire-base && npm ci)
node scripts/lighting-benchmark.mjs ../spire-base --check-layout
node scripts/spire-soak.mjs ../spire-base
npm run typecheck
npm test -- --maxWorkers=1
npm run build
npm run test:lighting
npm run smoke
npm run screenshots:lighting -- release balanced '' spire
npm run screenshots:lighting -- releaseProfiles 'performance|quality' 'spawn|fight|duel' spire
node scripts/spire-match.mjs

cp scripts/lighting-screenshots.mjs scripts/spire-match.mjs ../spire-base/scripts/
(cd ../spire-base && npm run build && npm run test:lighting &&
  npm run screenshots:lighting -- before balanced '' spire &&
  npm run screenshots:lighting -- beforeProfiles 'performance|quality' 'spawn|fight' spire &&
  node scripts/spire-match.mjs)
```

Die Aufnahmen liegen je Checkout unter `test-results/lighting/<Label>` und `test-results/spire-match`. Bei der Brücke dient das erste Bild ohne numerischen Zusatz als Referenz. Für die Galerie im lokalen Projekt `vergleich.html` mit den JPEGs im selben Ordner öffnen.

### Offene Prüfungen

Kein Quest-3-Headset verfügbar. Dauerbetrieb mit sieben Bots bei **72 Hz Balanced** und **90 Hz Performance**, thermische Stabilität, tatsächlicher GPU-Speicher, erster XR-Frame, Stereo-Flimmern an Einlagen sowie Kopffreiheit beim aktiv gesteuerten Sprung sind offen. Die WebGL- und Simulationstests liefern dafür keine Bildfrequenzgarantie. Die optionalen Smoke-Erweiterungen `--perf` und `--firefight` sowie der vollständige 30-Minuten-Soak und der Balance-Sweep wurden nicht ausgeführt.
