# Grafikpaket 8 · Combat Visual Effects

[Interaktiver Vergleich mit Zeitregler](vergleich.html) · [Messprotokoll](measurements.json) · [Reproduktion](#reproduktion)

Referenz für alle Vergleiche ist `002f913` (Paket 7). Beide Seiten zeigen denselben Simulationsstand und dieselbe Kamera. Alle Bilder stammen aus dem Produktionsbuild in Chromium mit Software-Rendering. **Ein Test auf einer echten Quest 3 fand nicht statt.**

## Raketenwerfer: Ursache des weißen Blitzes

![Hammerhead, erste 250 ms, vorher und nachher](rakete-foundry.jpg)

Der Blitz vor dem Gegner war nicht das Mündungsfeuer. Die Simulation startet die Rakete am Auge, und genau dort wurde sie auch gezeichnet. Sie flog also auf der Sichtachse vor dem Gegner her. Das Diagnoseskript blendet die Ebenen einzeln aus und misst, welchen Teil der Gegnerfläche jede verändert:

| Slagworks, vorher | 17 ms | 33 ms | 50 ms | 100 ms | 250 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mündungsfeuer | 0 % | 0 % | 0 % | 0 % | 0 % |
| Raketenmodell | 88 % | 85 % | 61 % | 22 % | 4 % |
| Triebwerksglühen | 0 % | 98 % | 63 % | 26 % | 2 % |
| Additive Partikel | 0 % | 90 % | 89 % | 69 % | 4 % |
| Rauch | 0 % | 0 % | 0 % | 14 % | 28 % |
| **Gegner verdeckt, vorher** | **88 %** | **100 %** | **100 %** | **71 %** | **29 %** |
| **Gegner verdeckt, nachher** | **0 %** | **0 %** | **0 %** | **0 %** | **2 %** |

Die Explosion spielt in diesem Zeitfenster keine Rolle. Cryo Reactor und Void Spire zeigen dasselbe Muster.

**Behebung:** Die gezeichnete Rakete verlässt jetzt das sichtbare Rohr und nähert sich auf den ersten 9 m der simulierten Flugbahn an. Position, Geschwindigkeit und Treffer in der Simulation sind unverändert. Die Ionenkugel hatte denselben Fehler und nutzt dieselbe Lösung.

Zwei weitere Fehler kamen dabei zum Vorschein:

- **Falsche Kachel im Effekt-Atlas.** Ein interpolierter Index von 11,9999 wurde abgerundet. Stoßringe, Rauch und ein Feuerbild bekamen dadurch gepunktete Löcher.
- **Strahlen neben der Mündung.** Der Rückstoß hebt die Waffe zwischen Schuss und Bild an. Leuchtspuren begannen bis zu 100 Pixel neben dem Lauf. Sie werden jetzt im ersten Bild an die gezeichnete Mündung gesetzt.

## Mündungseffekte

![Fünf Waffen im ersten Bild nach dem Schuss](muendungen.jpg)

| Waffe | Effekt |
| --- | --- |
| VX-9 Pulse | kurzer cyanfarbener Impuls mit schmaler Lichtkante und Ring |
| Breacher | versetzter Doppelblitz an beiden Läufen, wenige Funken |
| Ion | violette Bögen zwischen den drei Emissionselementen, danach die Kugel |
| Hammerhead | gerichteter heißer Abschussimpuls, die Rakete tritt sichtbar aus dem Rohr |
| Lancer | sehr kurzer, konzentrierter Impuls, präziser weißer Strahlkern mit kurzem grünem Nachleuchten |

![Simulierte linke und rechte Hand](haende.jpg)

Für die Handbilder montiert die Debug-Funktion `poseHand` die Waffe am Desktop in VR-Größe an eine linke und eine rechte Handposition. Das prüft die Ausrichtung an der Mündung. Stereobild, Griffgefühl und Tracking prüft es nicht.

## Explosionen

![Explosion beim Gegner in Slagworks](explosion-foundry.jpg)
![Explosion in 2,4 m Entfernung im Cryo Reactor](nah-reactor.jpg)

Ablauf: heißer Kern, aufreißende Feuerstruktur, gerichtete Funken und Splitter, dunkler Rauch, kurze Restglut. Druckring und Brandspur liegen auf der getroffenen Fläche und entfallen bei einer Explosion in der Luft. Nahe am Auge werden Partikel ausgeblendet statt aufgehellt. Es gibt keine Kamerabewegung, keinen Vollbildblitz, keine neue Lichtquelle und keinen neuen Renderpass.

## Treffer

![Wand- und Bodentreffer in drei Arenen](flaechen.jpg)
![Treffer auf Panzerung](panzerung-foundry.jpg)

- **Metall:** warme Funken entlang des Abprallwinkels.
- **Keramik:** helle Splitter und feiner Staub.
- **Technische Bodenplatten:** flach über den Boden laufende Funken.
- **Beton und Energieflächen:** Staub beziehungsweise farbige Entladung.
- **Panzerung:** cyanfarbene Welle, passend dazu ein cyanfarbener Treffermarker. Ohne Panzerung entstehen warme Funken.
- **Eliminierung:** Entladung in der Farbe des Gegners, dazu ein größerer roter Marker.

Getroffene Gegner wurden bisher für 80 ms fast weiß. Jetzt leuchten sie in ihrer eigenen Farbe auf. Energieschilde gibt es im Spiel nicht, deshalb hat dafür auch nichts einen Effekt bekommen.

## Anfliegende Raketen

![Rakete im Anflug auf Void Spire](anflug-spire.jpg)

Die Rakete hat vorne einen roten Schein und ist ab dem Abschuss zu erkennen, vorher erst in den letzten Metern. Dafür verdeckt sie den Schützen etwas stärker: höchstens 16–19 % statt 5–7 % seiner Fläche.

## Messwerte

Höchstwert je Szene in den drei Arenen, aus zwei Nachher-Läufen. Funken und Feuer streuen zufällig, deshalb schwanken die Werte zwischen den Läufen. „Weiß“ ist der Anteil ausgebrannter Pixel am ganzen Bild.

| Szene | Gegner verdeckt vorher → nachher | Weiß vorher → nachher |
| --- | --- | --- |
| Hammerhead abfeuern | 100 % → 1,6–2,3 % | 0,44–0,79 % → 0,08–0,42 % |
| Ion abfeuern | 100 % → 4,7–6,6 % | 0,41–0,90 % → 0,06–0,16 % |
| Breacher abfeuern | 7–13 % → 3–4 % | 0,26–0,75 % → 0,12–0,34 % |
| Explosion beim Gegner | 87–100 % → 53–94 % | 0,43–3,86 % → 0,09–0,44 % |
| Explosion in 2,4 m | 100 % → 53–100 % | 0,62–3,08 % → 0,23–0,50 % |
| Rakete im Anflug | 5–7 % → 16–19 % | 0–0,03 % → 0,01–0,11 % |

Eine nahe Explosion verdeckt den Gegner im stärksten Bild also weiterhin, im Mittel über die Szene aber weniger (Slagworks 46 → 28 %, Cryo 51 → 19–27 %, Void Spire 52 → 39 %).

### Technische Budgets

| Messung | Budget | Vorher | Nachher |
| --- | ---: | ---: | ---: |
| Zeichenaufrufe, Spitze über alle Prüfungen | 80 | 34 | 34 |
| Dreiecke, Spitze im Gefecht | 150.000 | 75.524 | 75.480 |
| Shaderprogramme | 24 | 24 | 24 |
| Texturen (Balanced, je nach Arena) | 48 MB | 23,1–25,9 MB | 24,3–27,1 MB |
| Texturen (Quality, höchster Wert) | 48 MB | 28,7 MB | 29,8 MB |
| Verworfene Partikel im Siebener-Gefecht | 0 | 19 / 0 / 75 | 0 / 0 / 0 |
| Additive Partikel, Spitze (Pool 512) | – | 512 | 460 |
| Effekt-Update je Bild, Firefight | – | 0,063 ms | 0,066 ms |
| JavaScript-Bundle | – | 1.077 kB | 1.093 kB |

Die drei Partikelwerte stehen für Slagworks, Cryo Reactor und Void Spire. Der Texturwert ist eine Schätzung aus den angelegten Texturen und wächst um 1,1 MB durch den größeren Effekt-Atlas mit Mipmaps. Die Zeit wurde je einmal auf dem Desktop gemessen, der Unterschied liegt im Bereich normaler Schwankung.

## Visuelle Durchläufe

1. **Erster Durchlauf, Void Spire.** Der Gegner war frei, aber Leuchtspuren und Rakete saßen neben dem Lauf, und Ring und Brandspur waren zu klein. Behoben durch die Verankerung an der gezeichneten Mündung und das Aufsetzen der Effekte auf die Fläche.
2. **Zweiter Durchlauf, alle Arenen.** Die Mündungsblitze waren auf dem Desktop zu schwach, das Feuer zu gleichförmig. Kräftigere Rezepte je Waffe, kürzere Flammen und die korrigierte Atlas-Kachel.
3. **Dritter Durchlauf, Gegner und Anflug.** Der weiße Trefferblitz überdeckte Farbe und Einschlag, die anfliegende Rakete war kaum zu sehen. Aufleuchten in der Gegnerfarbe, eine sichtbare Panzerungswelle und der rote Schein an der Raketenspitze.
4. **Vierter Durchlauf, Qualitätsprofile.** Performance und Balanced waren sauber. In Quality bleichte das schon vorhandene Explosionslicht den weißen Tank im Cryo Reactor aus. Es wird jetzt bei Explosionen nahe am Auge gedimmt. Der ausgebrannte Bildanteil im ersten Bild fiel von 0,98–1,41 % auf 0,21–0,29 %.

## Tests

Alle Prüfungen liefen auf dem endgültigen Code, zusammengeführt mit `main` bis `714d5d7` (Bot-Fixes und VR-Eingabe).

| Prüfung | Ergebnis |
| --- | --- |
| Typprüfung und Produktionsbuild | bestanden |
| Vitest | 848 bestanden, 9 übersprungen (davon 23 neu in diesem Paket; die 9 sind bestehende Langläufer) |
| `npm run smoke` | bestanden, keine Konsolenfehler |
| `npm run smoke -- --firefight --perf` | bestanden, neu und Referenz |
| `npm run test:lighting` | bestanden, 15 Sitzungen, kein Anstieg der Programme oder Texturen im Wiederholungslauf |

**Spielregeln unverändert.** Die Dateien unter `src/sim`, `src/ai` und `src/config` sind nicht angefasst. Smoke in drei Arenen und das Firefight mit acht Schützen liefern vorher und nachher exakt dieselbe Zahl an Schüssen, Treffern, Schaden, Abschüssen und Pickups, sowohl gegen `002f913` als auch nach den Bot-Fixes gegen `main` (`8b7f0e4`).

23 neue Tests in `tests/render/combatFx.test.ts` prüfen unter anderem die Startposition an der gezeichneten Mündung, die Ausrichtung an beiden Händen, die Materialzuordnung in allen Arenen und die Atlas-Rundung. In `tests/render/effects.test.ts` leiten zwei Hilfsfunktionen die Kachelgröße jetzt aus der Atlasgröße ab, die Prüfungen selbst sind gleich streng.

## Offene Punkte

- [ ] **Quest 3:** Stereo-Wirkung, Komfort bei nahen Explosionen, echte Handhaltung sowie 72 Hz (Balanced) und 90 Hz (Performance) mit sieben Bots messen. Die Zähler hier belegen die Budgets, keine Bildrate.
- [ ] **Helligkeit im Headset:** Mündungsblitze und der Schein anfliegender Raketen sind am Monitor abgestimmt.
- [ ] **Nahe Explosionen** verdecken das Ziel im stärksten Bild weiter. Weniger wäre möglich, würde die Wucht aber sichtbar verringern.

## Reproduktion

Playwright muss über `NODE_PATH` erreichbar sein.

```bash
git worktree add --detach ../arena-reference 002f913
(cd ../arena-reference && npm ci)
cp scripts/combat-fx.mjs ../arena-reference/scripts/

(cd ../arena-reference && npm run build && node scripts/combat-fx.mjs before)
npm run build && node scripts/combat-fx.mjs after
node scripts/combat-fx.mjs after-diag --diag --scenes=fire-rocket   # Ebenen einzeln

node scripts/combat-fx-gallery.mjs ../arena-reference/test-results/combat-fx/before test-results/combat-fx/after

npm test
npm run smoke
npm run smoke -- --firefight --perf
npm run test:lighting
```

Die Aufnahmen landen unter `test-results/combat-fx/<label>/`. Mit `--maps=` und `--scenes=` lässt sich die Serie eingrenzen, mit `--port=` laufen mehrere Serien parallel.
