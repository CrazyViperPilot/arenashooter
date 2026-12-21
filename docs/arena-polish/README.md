# Grafikpaket 7 · Waffen und Arenen

[48 Bildpaare mit Schieberegler](vergleich.html) · [Messprotokoll](measurements.json) · [Reproduktion](#reproduktion)

Die Pulse zeigt die größte Änderung. Der dunkle Verschluss trennt den Lauf vom Schaft, zwei Fenster geben den Blick auf die cyanfarbene Zelle frei. Die Munitionsanzeige sitzt in einem abgeschrägten Rahmen. Griff, Zielachse, Position der Anzeige und Bildwinkel sind gleich geblieben.

| Paket 6 · af9f225 | Paket 7 |
| --- | --- |
| ![Pulse auf Void Spire vorher](before-balanced-spire-ego.jpg) | ![Pulse auf Void Spire nachher](after-balanced-spire-ego.jpg) |
| ![Pulse in Cryo vorher](before-balanced-reactor-ego.jpg) | ![Pulse in Cryo nachher](after-balanced-reactor-ego.jpg) |
| ![Pulse in Slagworks vorher](before-balanced-foundry-ego.jpg) | ![Pulse in Slagworks nachher](after-balanced-foundry-ego.jpg) |

## Abnahme in sieben Abschnitten

1. **Ausgangsstand ✓** Alle sieben Abschnitte und die letzte Zeile `=== ENDE PAKET 7 | 7 / 7 ===` waren vollständig. Der saubere Arbeitsbranch stand auf `222d8a1`. Ein Fast-forward auf `origin/main` brachte die sechs Grafikpakete in den Checkout. Referenz für alle Vergleiche ist `af9f2250ae2b9513ed709e1548c5c1b4095c82db`. Vor der Änderung wurden Spielbilder und Messwerte gesichert. Für ergänzte Kameras und die korrigierte HUD-Aufnahme wurde die Referenz separat erneut gerendert.
2. **Pulse ✓** Zuerst als Einzelmodell in den drei Lichtstimmungen geprüft. Lauf mit Bohrung, Klemmringe, Energiezelle, abgegrenzter Verschluss, Griff und absenkbares Magazin. Die gemeinsame Gestaltung ging danach auf die vier anderen Waffen über.
3. **Familie und Pickups ✓ am Desktop** Alle fünf Waffen in Ego- und Außenansicht, in Bot-Händen und die vier regulären Waffen-Pickups geprüft. Die Pulse ist die Startwaffe. Die Modelle teilen weiterhin die Geometrie für Bots und Pickups. Die Animationen, das gemeinsame Pickup-Batching und die fünf Kennfarben bleiben erhalten.
4. **Gegner ✓** Reale Gefechte und definierte Siebenergruppen mit der Standardpalette der jeweiligen Karte verglichen. Rüstung, Kontaktanimationen, Farbcodes, Tiefentest und KI unverändert.
5. **Arenen ✓** Leuchtdichte der Schmelze lokal verringert. Cryo hat vier beschriftete Puffertanks mit Frostverläufen und acht Wartungsfelder. Die Darstellung der Wege, Inseln und Abgründe von Void Spire bleibt bestehen.
6. **Spielregeln und Technik ✓ am Desktop** Alle verglichenen Gameplay-Daten und Sichtlinien stimmen überein. Alle drei Profile halten die Renderbudgets. Keine zusätzlichen Texturen, Lichtquellen, Renderpässe oder transparenten Flächen. Keine Änderung an Simulation, Eingabe, HUD oder Spielbalance.
7. **Abnahme ◐** Bildvergleich, Korrekturdurchläufe, Produktionsbuild und automatische Prüfungen sind unten dokumentiert. Die Geräteabnahme mit beiden Händen und die Quest-3-Messungen stehen aus.

## Visuelle Durchläufe

**Erster Durchlauf · Lesbarkeit der Pulse.** Im [Ausgangsbild](../void-spire/after-match.jpg) liefen Gehäuse, Laufschutz und Zelle zu einer hellen Fläche zusammen. Im [ersten Entwurf](pass1-pulse.jpg) war die Trennung besser, die Kanten unter der Brücke blieben aber zu dunkel. In der seitlichen Ansicht durchdrangen sich zwei unterschiedlich unterteilte Laufringe. Gleiche Segmentierung, hellere Fasen, ein gerippter Steg und ein kürzerer Verschluss lassen die Zelle frei. Die Fläche hinter dem Display ist jetzt mit dem Gehäuse verbunden.

Für einen einfachen Helligkeitsvergleich wurde in jedem Balanced-Bild oben derselbe Bildschirmbereich ausgewertet. Das Rechteck von 230 × 165 Pixeln beginnt bei (590, 375) und enthält Waffe und Hintergrund. Pixel mit mehr als 75 % Grauwert gingen auf Void Spire von 3.882 auf 211 zurück, in Cryo von 2.693 auf 368 und in Slagworks von 4.650 auf 2.266. Der gelbe Bodenstreifen bleibt im letzten Ausschnitt hell. Das ist eine Bildmessung am JPEG, keine Messung der Displayleuchtdichte.

**Zweiter Durchlauf · Metall und Bohrungen.** Der [erste Hammerhead](pass1-rocket.jpg) zeigte flache Facetten im Rohr. Radiale Normalen, eine schmale Helligkeitsvariation entlang der gewalzten Flächen und nach innen abfallende Vertexfarben geben der [Mündung](after-balanced-spire-inspect-rocket.jpg) Tiefe. Die Hülse bleibt durch alle drei Ringe offen. Zwei kleinere Heckprofile gaben 24 Dreiecke frei, nachdem das Modell den 1.500er-Test um 20 überschritten hatte. Der Pumpgriff erhielt eine abgesetzte Stirnkante und Rippen, die Railgun getrennte Führungen und eine schmalere Ladeanzeige. Die vereinfachten Varianten verwenden hellere Stahlflächen gegen die dunklen Handschuhe.

**Dritter Durchlauf · Kontraste im Raum.** In der [ersten Tankfassung](pass1-white.jpg) lag die Ziffer unmittelbar hinter Shims Visier. Ihre Mitte liegt jetzt bei 1,03 m. Die Nummer ist aus zwei Richtungen sichtbar. Der helle Bereich bleibt auf die Übergänge an den kalten Flanschen begrenzt. Die Wartungsfelder sind von der Pickup-Linie abgerückt. In Slagworks verschwamm eine [tiefe Leuchtspur](pass1-spill.jpg) mit der Rinne. Die schmalere, dunklere Glut lässt jetzt den hellen Kern der Spur sichtbar. Bewegungstempo und Hochofen blieben erhalten.

## Fünf Waffen

Alle normalen Ego-Bilder nutzen den unveränderten Desktop-Versatz der Kamera. In der Galerie sind die Modelle für die Inspektion der Mündungen zusätzlich gedreht. Die beiden Dreieckszahlen je Modell beziehen sich auf das volle und das vereinfachte Modell. Die schon vorhandene Displayfläche ist separat.

| Waffe | Dreiecke vorher → nachher | Paket 6 | Paket 7 |
| --- | --- | --- | --- |
| VX-9 · Klemmringe und Zelle | 632 / 132 → 1.368 / 324 | ![Pulse vorher](before-balanced-spire-inspect-pulse.jpg) | ![Pulse nachher](after-balanced-spire-inspect-pulse.jpg) |
| Breacher · zwei Läufe und Pumpgriff | 616 / 144 → 1.304 / 336 | ![Shotgun vorher](before-balanced-spire-equipped-shotgun.jpg) | ![Shotgun nachher](after-balanced-spire-equipped-shotgun.jpg) |
| Ion · drei getrennte Kammern | 684 / 240 → 1.484 / 348 | ![Plasma vorher](before-balanced-spire-equipped-plasma.jpg) | ![Plasma nachher](after-balanced-spire-equipped-plasma.jpg) |
| Hammerhead · offenes Rohr | 676 / 180 → 1.496 / 276 | ![Raketenwerfer vorher](before-balanced-spire-equipped-rocket.jpg) | ![Raketenwerfer nachher](after-balanced-spire-equipped-rocket.jpg) |
| Lancer · Schienen und Ladebalken | 564 / 96 → 1.332 / 300 | ![Railgun vorher](before-balanced-spire-equipped-rail.jpg) | ![Railgun nachher](after-balanced-spire-equipped-rail.jpg) |

[Shotgun als Pickup](vergleich.html#balanced-spire-shotgunPickup) · [Plasma](vergleich.html#balanced-spire-plasmaPickup) · [Raketenwerfer](vergleich.html#balanced-spire-rocketPickup) · [Railgun](vergleich.html#balanced-spire-railPickup)

## Gegner und Arenen

Reihenfolge der sieben Identitäten in der Aufnahmeroutine und in der Simulation laut `src/config/botNames.ts`. Die Tabelle nennt die Eingabefarben vor Beleuchtung und Tonemapping. Die alternative Farbpalette bleibt verfügbar.

| Standard | Kerf | Gloam | Patina | Shim | Ostra-9 | Halcyon | Lichen |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Slagworks | 4AA8FF | 9A6BFF | 34D6C4 | F0F4FF | FF5FB7 | 2F7BFF | 7BE05A |
| Cryo Reactor | FF9F3A | 9A6BFF | FF5FB7 | FFD23A | D25CFF | FFF0D8 | 9BE84A |
| Void Spire | 35D6FF | 5AE070 | 2FE0B0 | E8F4FF | B0FF4A | 4A7AFF | B8FFD8 |

Die Matchaufnahmen nutzen den Produktionsbuild mit HUD und sieben selbstständig agierenden Nightmare-Bots. Für die Kontrasttests stellt das Skript sieben Gegner im Spielrenderer auf. Die Aufstellung erlaubt einen reproduzierbaren Blick auf dunkle Helme, farbige Schulterpanzer und die vereinfachten Waffen. Je nach Blickrichtung können sich Figuren überdecken. Die eingefrorenen Strahlen dienen dem Kontrasttest.

| Szene | Vorher | Nachher |
| --- | --- | --- |
| Slagworks · Gefecht | ![Gefecht vorher](before-match-foundry-plasma.jpg) | ![Gefecht nachher](after-match-foundry-plasma.jpg) |
| Schmelze · orange Spur knapp über dem Kanal | ![Rinne vorher](before-balanced-foundry-spill.jpg) | ![Rinne nachher](after-balanced-foundry-spill.jpg) |
| Cryo · Gefecht | ![Gefecht vorher](before-match-reactor-shotgun.jpg) | ![Gefecht nachher](after-match-reactor-shotgun.jpg) |
| Cryo · heller Tank und Visier | ![Helm vorher](before-balanced-reactor-white.jpg) | ![Helm nachher](after-balanced-reactor-white.jpg) |
| Tank 02 · Frost am oberen und unteren Anschluss | ![Tank vorher](before-balanced-reactor-tank.jpg) | ![Tank nachher](after-balanced-reactor-tank.jpg) |
| Galerie · Wartungsfeld am Rand | ![Galerie vorher](before-balanced-reactor-access.jpg) | ![Galerie nachher](after-balanced-reactor-access.jpg) |
| Void Spire · Gefecht | ![Gefecht vorher](before-match-spire-pulse.jpg) | ![Gefecht nachher](after-match-spire-pulse.jpg) |
| Spindel · Eisweiß und Limettengrün | ![Spindel vorher](before-balanced-spire-spindle.jpg) | ![Spindel nachher](after-balanced-spire-spindle.jpg) |

- **Slagworks** behält am [Hochofen](vergleich.html#balanced-foundry-blast) einen dunklen Hintergrund unter den heißen Öffnungen. [Unter der Brücke](vergleich.html#balanced-foundry-melt) trennen die Visierlinie und die helleren Schulterkanten die Gegner vom Metall.
- **Cryo Reactor** behält die schmalen Lichtfenster des [Reaktorkerns](vergleich.html#balanced-reactor-fight). Hinter den dunklen Helmen wirken die weißen Flächen als Kontrast. Die tanknahen Ziffern sind auf die Facetten verteilt. Die optisch eingelassenen Wartungsfelder nutzen einen dunklen Innenrand mit bündiger Deckplatte, maximal 24 mm über der Spielfläche. Kürzere Stützenprofile und eine vereinfachte Deckscheibe der Tanks schaffen Platz im bestehenden Materialbudget.
- **Void Spire** trennt [goldene Pads](vergleich.html#balanced-spire-pad) durch konzentrische Flächen von den schmalen rosa Itemringen. Im [Lauf](vergleich.html#balanced-spire-route) zeigen Pfeile den Weg. Am Scheitelpunkt der Sprünge [zum Turm](vergleich.html#balanced-spire-crown) und [zur Railgun](vergleich.html#balanced-spire-rail) bleiben offene Kanten und Abgrund erkennbar. Dreieck, Raute, Kreuz, Sechseck und der ruhige Horizont blieben unverändert.

## Messwerte

Gemessen mit Chromium Headless Shell 152.0.7977.0, ANGLE/SwiftShader, Playwright 1.62.1 und Node 24.22.3. Alle Werte beziehen sich auf die Desktop-Einzelansicht. [Messprotokoll](measurements.json) enthält die statischen Daten, 15 Ladevorgänge pro Fassung, die sechs Matchzustände jeder Karte pro Fassung sowie den Standard-Smoke-Test, die Belastungstests und den Cryo-Fehlervergleich. Die Lade- und Bake-Zeiten darin sind Einzelmessungen auf einem geteilten Rechner. Sie eignen sich nicht für eine Aussage zur Bildrate auf dem Headset.

### Statische Geometrie

| Karte | Draw Calls in allen Profilen | Dreiecke Performance | Dreiecke Balanced und Quality | Rest bis 60.000 in Balanced |
| --- | ---: | ---: | ---: | ---: |
| Slagworks | 8 → 8 | 34.754 → 34.754 | 55.558 → 55.558 | 4.442 |
| Cryo Reactor | 7 → 7 | 35.940 → 36.708 | 59.298 → 59.394 | **606** |
| Void Spire | 7 → 7 | 30.938 → 30.938 | 40.838 → 40.838 | 19.162 |

Die Modelle nutzen die bisherigen Lambert- und unbeleuchteten Materialien. Kanten, Bohrungen und Glanzstreifen entstehen beim Geometrieaufbau. Es gibt keine zusätzliche Arbeit für dynamische Reflexionen. Das schwerste Bot-Modell kommt mit dem Ion auf 898 + 348 = 1.246 Dreiecke. Für die Vollmodelle greift der strengere bestehende Test von 1.500 Dreiecken je Waffe.

### Produktionsbuild mit sieben Nightmare-Bots

`test:lighting` misst nach fünf Sekunden Simulationsfortschritt einschließlich Countdown bei 480 × 270, Seed 3. Die Draw Calls stimmen zwischen beiden Versionen überein. Performance nutzt 23 Programme, Balanced und Quality jeweils 24. Die Wiederholungen von Balanced nach Quality zeigten kein Wachstum bei Texturen, Texturbytes, Geometrien oder Programmen zwischen den letzten beiden Ladevorgängen.

| Karte | Draw Calls | Dreiecke Performance | Dreiecke Balanced und Quality | Größte Texturschätzung |
| --- | ---: | ---: | ---: | ---: |
| Slagworks | 30 | 45.708 → 47.988 | 66.516 → 68.796 | 28,71 MB |
| Cryo Reactor | 34 | 47.496 → 51.076 | 70.870 → 73.778 | 28,71 MB |
| Void Spire | 30 | 42.968 → 46.152 | 52.868 → 56.052 | 28,71 MB |

**Teuerste Waffe im Schuss.** Der Hammerhead hat 1.496 Dreiecke. Das Aufnahmeskript misst auch zwei Simulationstakte nach Feuerbeginn bei 960 × 540 in Balanced. Die helle Mündungswirkung verdeckt das Ziel kurzzeitig. Für den Vergleich der Gegner dienen zusätzlich die Ansichten ohne den eigenen Blitz.

| Karte | Draw Calls | Dreiecke | Programme |
| --- | ---: | ---: | ---: |
| [Slagworks](vergleich.html#match-foundry-rocket-fire) | 31 → 31 | 67.042 → 70.026 | 24 |
| [Cryo Reactor](vergleich.html#match-reactor-rocket-fire) | 31 → 31 | 70.222 → 73.292 | 24 |
| [Void Spire](vergleich.html#match-spire-rocket-fire) | 32 → 32 | 52.576 → 55.506 | 24 |

Über die 18 Matchaufnahmen pro Version stiegen die maximal erfassten Dreiecke von 71.184 auf **75.354** bei der Pulse in Cryo. Die höchste Zahl der Draw Calls blieb bei **35** mit der Shotgun in Slagworks. Die Zahl der Programme blieb während jedes Waffenwechsels konstant. Das Shaderlimit von **24** ist ausgeschöpft. Die Messung im Lichttest schätzt die Nutzdaten aktiver 2D-Texturen einschließlich erfasster Mipstufen auf maximal **28.711.163 Byte** in beiden Versionen. Das Budget beträgt 48.000.000 Byte. Treiberoverhead, Ausrichtung, Multisampling und temporäre Renderbuffer sind dabei nicht erfasst.

## Funktionsprüfung

| Prüfung | Ergebnis |
| --- | --- |
| TypeScript und Produktionsbuild | Beide erfolgreich. JS-Bundle 1.073,64 → 1.076,76 kB, gzip 312,97 → 314,64 kB. |
| Vitest | 810 bestanden, 9 optionale Tests im Standardlauf übersprungen. Drei neue Prüfungen zu Lauföffnungen, Pumpgriff und wechselnden virtuellen Controllerstrahlen. Keine gelockerten Grenzwerte. |
| Layoutvergleich gegen `af9f225` | Gameplay-Daten einschließlich Spawns, Items und Pads, Kollisionskörper, Kartenlichter und Navigation identisch. Slagworks 101 Körper und 416 Knoten, Cryo 60 und 394, Void Spire 43 und 394, Testkarte 14 und 245. |
| Sicht- und Schusslinien | Unveränderte Kollisionsgeometrie. Zusätzlich je 450 / 430 / 480 Strahlen von Spawn- zu Itempositionen in den beiden Geometrievarianten. Alle 2.720 Vergleiche der Sichtbarkeit am gerenderten Mesh stimmen mit Paket 6 überein. Das ist eine Stichprobe. |
| Slagworks und Cryo | Alle vier Flugbahnen pro Arena vom Start bis zur Landung ohne Konflikt mit den Detailflächen. Cryo landet nach 78 bzw. 87 Ticks. |
| Void Spire | Sechs freie Flugbahnen mit 2,12 m Kopffreiheit im Testvolumen. Vier Sprünge erreichen 8,000306 m und landen auf 6 m bei Tick 74. Zwei erreichen 15,0005 m und landen auf 11 m bei Tick 101. Zielabweichung beim zentralen Start unter 2 mm. Auch die acht versetzten Starts je Pad bestanden. |
| Void Spire, fünf Minuten Simulation | 18.000 Ticks mit sieben Bots. Alle 126.000 Botpositionen und der eine Absturz sind identisch zur Referenz. Beide Läufe ergaben 218 Kills, einen Suizid und 568 Itemaufnahmen. |
| Standard-Smoke | Desktop-Fallback, Testkarte und 90 Sekunden je Arena mit drei Bots erfolgreich. Spitzen 27 / 25 / 26 Draw Calls bei 11 / 9 / 10 Frags. Keine NaNs, verlorenen Partikel, Browser- oder Konsolenfehler. Keine Zunahme von Texturen oder Geometrien beim Wiederladen. |

**Erweiterter Smoke-Test bestanden.** Mit sieben Nightmare-Bots über je 60 s und einem Render alle 0,5 s lagen die Spitzen bei 29 / 27 / 29 Draw Calls. Es gab 35 / 36 / 45 Kills und durchgehend 24 Programme. Der geskriptete Belastungstest auf der Testkarte mit acht Schützen erfasste in 900 Bildern maximal 34 Draw Calls, 22.650 Dreiecke und 31 gleichzeitige Strahlen. In beiden Belastungstests wurden keine Partikel verworfen oder aus laufenden Effekten abgezogen. Die 90 Hz für die Aktualisierung der Darstellung sind im Test vorgegeben.

**Ein reproduzierbarer Altfehler im optionalen Dauertest.** Die neun im Standardlauf deaktivierten Tests wurden separat eingeschaltet. Alle drei Balanceprüfungen und fünf von sechs 30-Minuten-Läufen bestanden. In Cryo Reactor meldet der Einzelmatch-Test mit Seed 1 ab Sekunde 744,583 für Bot 3 rund 4,517 s ohne ausreichenden Fortschritt bei (−17,6 / 0,0 / −9,5). Ein separater Lauf desselben Tests pro Checkout lieferte auf `af9f225` und Paket 7 eine identische Fehlermeldung samt Bewegungsverlauf. Der Befund bleibt offen. KI und Navigation sind gemäß Auftrag unverändert. Damit sind über beide Testgruppen 818 von 819 verschiedenen Tests bestanden. Der kurze Dauertest lief in beiden Gruppen.

## Reproduktion

Die [Galerie](vergleich.html) lässt sich direkt aus dem Verzeichnis mit den JPEGs öffnen. Ein Bildpaar hat jeweils 960 × 540 Pixel und 75° vertikalen Bildwinkel. Die Bilder stammen aus dem Spielrenderer und wurden als JPEG gespeichert. Die vier verlinkten Zwischenstände dienen der Entwurfsdokumentation.

- **Kontrollierte Ansichten** verwenden `GameRenderer`, `LevelView`, `BotViews` und bei Ego-Aufnahmen das echte `Viewmodel`. Die Kameras stehen in [lighting-screenshots.mjs](../../scripts/lighting-screenshots.mjs). Levelzeit 2 s, markierte Items verfügbar, feste Anzeige im Leerlauf. Den echten Munitionsstand zeigt das HUD der Matchaufnahmen. Die Sprungansichten verwenden Kamerapositionen an den berechneten Scheitelpunkten. Die Simulation der Flüge erfolgt separat in den Tests.
- **Matchaufnahmen** verwenden [polish-match.mjs](../../scripts/polish-match.mjs) mit dem Produktionsbuild in Balanced. Die Simulation wird schrittweise vorgerückt. Nach dem Countdown läuft sie zunächst eine Sekunde. Das Skript versetzt den Spieler in Cryo und Void Spire einmal in einen freien Gang und richtet die Kamera vor jedem Bild zum nächsten lebenden Bot. Nach dem Pulse-Bild ist der Spieler für die Aufnahme unverwundbar und erhält nacheinander die übrigen Waffen mit jeweils 0,6 s Vorlauf. Die Bots handeln selbständig. Für den 10-Hz-HUD-Takt folgen sechs Bildaktualisierungen bei angehaltener Simulation. Kein Aufnahmecode läuft im normalen Spielbetrieb.
- **Paarvergleich** der 18 Zustände in `matches.json` ergab identische Werte für Zeit, Kameraposition, Pitch, Yaw und sämtliche erfassten Akteursdaten einschließlich Positionen, Waffen und Lebenspunkten. Sechs dieser Paare sind in der Galerie. Zufällige Partikel und zeitabhängige Effekte können voneinander abweichen. Die kontrollierten Bilder sind für Materialvergleiche besser geeignet.

### Befehle

Aus dem Projektverzeichnis in Bash, mit einem freien Verzeichnis für den Referenz-Checkout. Playwright und eine passende Chromium Headless Shell müssen für beide Checkouts verfügbar sein. Hier war Playwright über `NODE_PATH` erreichbar, die Shell über `PLAYWRIGHT_BROWSERS_PATH`. Die normalen Projektabhängigkeiten haben sich nicht geändert.

```bash
npm ci
git worktree add --detach ../arena-reference af9f225
(cd ../arena-reference && npm ci)
cp scripts/{lighting-screenshots,polish-match}.mjs ../arena-reference/scripts/

npm run typecheck
npm test -- --maxWorkers=1
node scripts/lighting-benchmark.mjs ../arena-reference --check-layout
node scripts/spire-soak.mjs ../arena-reference

capture_polish() {
  npm run build &&
  npm run test:lighting &&
  node scripts/polish-match.mjs "$1" &&
  node scripts/lighting-screenshots.mjs "$1" balanced 'ego|equipped|inspect|melt|blast|spill|tank|access|white|porcelain|fight|spindle|pad|Pickup$|route|^rail$|^crown$' &&
  node scripts/lighting-screenshots.mjs "$1" 'performance|quality' 'ego|^fight$'
}
(cd ../arena-reference && capture_polish before)
capture_polish after
npm run smoke
npm run smoke -- --firefight --perf
SOAK=1 BALANCE_SWEEP=1 NODE_OPTIONS=--expose-gc npm test -- --maxWorkers=1 tests/balance/soak.test.ts tests/balance/sweep.test.ts --disableConsoleIntercept
```

Die Aufnahmeskripte schreiben unter `test-results/lighting/<label>/` im jeweiligen Checkout. Die statischen Messdaten jeder Serie stehen auch auf stdout, `metrics.json` enthält nur den letzten Aufruf. Der Dateiname in der Galerie hat zusätzlich das Präfix `before-` oder `after-`. So lassen sich die Matchzustände nach dem Rendern vergleichen.

```bash
node --input-type=module <<'JS'
import { readFileSync } from 'node:fs';
import { deepStrictEqual } from 'node:assert';
function snapshots(root, label) {
  const path = root + '/test-results/lighting/' + label + '/matches.json';
  return JSON.parse(readFileSync(path, 'utf8')).flatMap(({mapId,frames}) =>
    frames.map(({name,time,camera,pitch,yaw,actors}) =>
      ({mapId,name,time,camera,pitch,yaw,actors})));
}
const after = snapshots('.', 'after');
deepStrictEqual(after.length, 18);
deepStrictEqual(after, snapshots('../arena-reference', 'before'));
JS
```

Der folgende isolierte Gegenvergleich reproduziert den bekannten Fehler in beiden Checkouts. Beide Befehle liefern jeweils einen fehlgeschlagenen Test.

```bash
for checkout in ../arena-reference .; do
  (cd "$checkout" && SOAK=1 NODE_OPTIONS=--expose-gc npm test -- --maxWorkers=1 tests/balance/soak.test.ts --disableConsoleIntercept -t 'reactor: one continuous match')
done
```

## Offene Prüfungen

- [ ] **Quest 3** unter anhaltender Last mit sieben Bots messen. Ziel sind 72 Hz in Balanced und 90 Hz in Performance. GPU-Zeit, thermische Stabilität, Stereo-Kosten und tatsächlicher Texturspeicher sind offen. Die Desktop-Stichproben belegen die Zählerstände, keine garantierte Bildrate.
- [ ] **Beide realen VR-Handpositionen** mit allen fünf Waffen testen. Griff, Sicht auf die Anzeige, Schulteranschlag, Nahbereich, Handwechsel, Mündungswirkung und Stereo-Komfort in Bewegung prüfen. Die Tests bestätigen die Ausrichtung an zwei virtuellen Zielstrahlen. Ein Controller- oder Headset-Test fand nicht statt.
