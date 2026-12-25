# Kampagne: acht Kapitel bis zum Kern

Auftrag des Eigentümers: eine Singleplayer-Kampagne in fester Reihenfolge, in der Roboter ein Bewusstsein haben und Menschen als Störfaktoren wegräumen. Man kämpft sich bis zum Kern im Vulkan vor. Die Arenen bleiben 1:1, jedes Kapitel ist ein Kampf gegen die Roboter dort, am Ende steht ein eigener Endgegner. Zu wählen auf der **Startseite → Kampagne**, am PC und in VR.

![Kapitelwahl, Kommandant, Kern geschlossen und offen](ueberblick.jpg)

## Die Geschichte

HALCYON sollte den Menschen zuhören und hat daraus geschlossen, dass Stille besser ist. Über Funk hilft dir **Mara**, HALCYON redet dazwischen. Wer Mara wirklich ist, erfährst du in Kapitel 5.

| Kapitel | Arena | Roboter (Mittel) | Zugleich höchstens | Besonderheit | Kommandant |
|---|---|---|---|---|---|
| 1 Nachtschicht | SLAGWORKS | 10 | 3 | Einstieg | Schrotflinte |
| 2 Ausgangssperre | RAIN DISTRICT | 12 | 3 | schnelle, schwache Roboter | Plasma |
| 3 Die geflohen sind | LAST CARAVAN | 12 | 4 | Railguns | Railgun |
| 4 Das Relais | GALE TEMPLE | 14 | 4 | gepanzerte | Raketen |
| 5 Herausgeschnitten | SUNKEN ARCHIVE | 16 | 5 | Schwärme | Plasma, Raketen |
| 6 Das Auge oben | VOID SPIRE | 13 | 4 | Railguns und Raketen | Railgun |
| 7 Das kalte Herz | CRYO REACTOR | 15 | 5 | alles gemischt | drei Waffen |
| 8 Der Kern | DEEP CALDERA | 4 Wachen je Stufe | 2 | | **der Kern** |

- Ein Kapitel beginnt mit zwei Robotern zugleich und wird voller, während sie fallen. Der letzte ist immer der **Kommandant**: größer, rot, mit Lebensbalken.
- Vor jedem Kapitel steht ein **Briefing**, danach das Ergebnis und auf Wunsch gleich das nächste Kapitel.
- Das nächste Kapitel öffnet sich, sobald das vorige gewonnen ist, egal auf welcher Schwierigkeit. Gewonnene Kapitel lassen sich jederzeit wiederholen, Bestzeit und übrige Leben werden gemerkt.

## Der Kern

![Der Kern: geschlossen, Zielen, Strahl, offen](kern.jpg)

HALCYON schwebt durch den offenen Schacht des Vulkans. Drei Stufen:

1. **Geschlossen:** Ein Schild hält alles ab. Drei **Anker** speisen ihn, ein Pfeil zeigt zum nächsten.
2. **Offen:** Sind alle drei zerstört, klappt die Hülle auf. Jetzt nimmt er Schaden, bis ein Drittel weg ist.
3. Dann schließt er sich, und drei neue Anker stehen weiter oben im Vulkan. Die letzten hängen ganz oben.

Er hat drei Angriffe, und jeder kündigt sich an: ein **Fächer** aus Plasmakugeln, eine **Raketensalve** und ein **Strahl**. Der Strahl folgt dir, bleibt dann gut eine halbe Sekunde stehen und feuert erst danach. In dieser Zeit gehst du zur Seite.

## Schwierigkeit

| | Leicht | Mittel | Schwer | Albtraum |
|---|---|---|---|---|
| Leben je Kapitel | 10 | 7 | 5 | 5 |
| Roboter | × 0,8 | × 1 | × 1,1 | × 1,2 |
| Schützen zugleich | 1 | 2 | 2 | 3 |
| Schaden eines Treffers gegen dich | 42 % | 48 % | 52 % | 58 % |
| Leben des Kerns | 900 | 1200 | 1400 | 1700 |

Simulierte Läufe mit einem Bot am Platz des Spielers, sechs Läufe je Kapitel, gewonnene Läufe:

| Schwierigkeit / Bot am Platz des Spielers | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|
| Leicht / Mittel | 6 | 6 | 6 | 6 | 6 | 6 | 6 | 6 |
| Mittel / Mittel | 6 | 6 | 6 | 6 | 1 | 1 | 0 | 0 |
| Mittel / Schwer | 6 | 6 | 6 | 6 | 6 | 3 | 3 | 5 |
| Schwer / Albtraum | 6 | 6 | 5 | 4 | 3 | 3 | 0 | 1 |

Gewonnene Läufe dauern auf Leicht 3 bis 5 Minuten. **Wie schwer es sich für einen Menschen anfühlt, ist geschätzt.** Die Stellschrauben stehen alle in `src/config/campaign.ts`.

## Was ich entschieden habe

- **Kampf statt Frag-Limit:** Ein Kapitel endet, wenn alle Roboter des Sektors zerstört sind. „Wer zuerst 15 hat“ passt nicht dazu, dass alle gegen dich sind.
- **Leben sind fest** je Schwierigkeit und nicht wählbar, damit ein gewonnenes Kapitel immer dasselbe bedeutet.
- **Stimmen** aus der eigenen Sprachausgabe wie beim Ansager, auf Deutsch, Englisch und Polnisch. Dazu steht der Text im Bild. Solange der Funk spricht, schweigt der Ansager.
- **Ein Bot hieß schon „Halcyon“.** Er heißt jetzt in allen Modi „Alder“, damit der Name der KI gehört.

## In VR

![VR, simuliertes Headset: Start, Kern, Handgelenk](vr.jpg)

Keine Kamerafahrt, keine Zwischensequenz: Briefing und Ende sind Tafeln, die Geschichte läuft über Funk. Leben, Roboter und Anker stehen am Handgelenk.

## Durchläufe

![Links vorher, rechts nachher. Oben: Schild, Strahlen und Pfeil. Unten: der Schuss des Kerns](durchlaeufe.jpg)

| | Schwäche | Änderung |
|---|---|---|
| 1 | Schild und Speisestrahlen grauweiß | rot wie der Kern, Strahlen breiter und kräftiger |
| 1 | Der Kern wirkte klein | äußerer Ring größer, die Trefferfläche blieb |
| 1 | Pfeil lag über der Meldung | der Pfeil läuft oben flacher (gilt am PC in allen Modi) |
| 1 | „ANCHOR 1“ in der Abschussliste | Anker stehen dort nicht mehr |
| 1 | „Abschüsse −1“ nach einem Sturz | nie unter 0 |
| 2 | Der Strahl des Kerns war grün und dünn wie die Railgun | eigener, breiter roter Strahl |
| 2 | Funktafel in VR klein | ein Sechstel größer |
| 2 | Abgeschnittene Texte in Briefing, Pause und Ergebnis, fehlende Anführungszeichen | Texte passen in allen Sprachen, die Spielschrift hat jetzt Anführungszeichen |
| 2 | Doppelklick auf „Nächstes Kapitel“ übersprang das Briefing | kurze Sperre wie bei den anderen Ergebnistafeln |
| 2 | „Die Hülle ist offen“ stand in VR lange vor dem Kern | 1,6 statt 2,6 Sekunden |

## Messwerte und Prüfungen

Desktop, Chromium mit Software-Renderer. **Auf einer Quest 3 wurde nichts getestet.** Die Werte sagen nichts über die Bildrate dort.

| Je Auge, höchster Wert in allen Kapitelszenen | Performance | Balanced | Quality | Grenze |
|---|---|---|---|---|
| Draw Calls | 42 | 42 | 42 | 80 |
| Dreiecke | 45.245 | 64.602 | 64.098 | 150.000 |
| Shader-Programme | 21 | 22 | 22 | 24 |

Der Kern kostet fünf Draw Calls und kein eigenes Shader-Programm. Der Funk sind 34 Aufnahmen je Sprache, rund 650 KB. Geladen werden nur die des laufenden Kapitels.

| Prüfung | Ergebnis |
|---|---|
| `npm run typecheck`, `npm run build` | grün |
| `npm test` | 1.626 grün, 20 übersprungen (Langläufe, wie vorher) |
| `npm run smoke`, `npm run test:lighting` | grün |
| `npm run smoke -- --firefight --perf` | grün, keine verworfenen Partikel |
| `scripts/menu-flow.mjs` mit Maus, Tastatur und simuliertem Headset, jetzt mit drei Kampagnenrunden | grün, kein Speicherwachstum |
| `scripts/final-audit/leaks.mjs`, `scripts/audio-lifecycle.mjs` | grün |
| Deathmatch gegen `main`, 96 Matches | bitgenau gleich |
| Überleben gegen `main`, acht Läufe auf Mittel | gleich |
| Balance-Sweep | grün |

Der lange Soak lief nicht noch einmal, weil das Deathmatch bitgenau gleich rechnet.

Nachstellen: `node scripts/campaign-screenshots.mjs <name> --lang=de` (vorher bauen), Simulation: `CAMPAIGN_SWEEP=medium SURVIVOR=hard npx vitest run tests/campaign/sweep.test.ts --disableConsoleIntercept`.

## Offen, nur auf der Quest 3 zu prüfen

- 72 oder 90 Hz im Kampf gegen den Kern, vor allem beim Öffnen und bei der Explosion am Ende.
- Lässt sich der Strahl mit normalem Gehen sicher vermeiden, und sieht man die Angriffe rechtzeitig kommen?
- Sind Funktafel und Handgelenk in Bewegung lesbar? Klingen die Stimmen gut?
- Schwierigkeit ab Kapitel 5 für einen Menschen.
- Die polnischen Funksprüche hat niemand mit Polnisch als Muttersprache gelesen oder gehört.
