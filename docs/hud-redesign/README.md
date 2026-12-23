# Paket 9 · Arena-Shooter-HUD

[Messprotokoll](measurements.json) · [Reproduktion](#reproduktion) · [Offen](#offen)

Neues Ingame-HUD für Desktop und WebXR in einer gemeinsamen Designsprache. Referenz für alle Vergleiche ist `655467c`. Alle Bilder stammen aus dem Produktionsbuild in Chromium mit Software-Rendering, die VR-Bilder aus einer simulierten XR-Sitzung (linkes Auge). **Ein Test auf einer echten Quest 3 fand nicht statt.**

Der Auftrag nennt drei Arenen. Im Spiel gibt es inzwischen sieben, geprüft sind alle sieben. LAST CARAVAN kam erst während der Arbeit über `main` dazu, deshalb gibt es dort keine Vorher-Aufnahmen. Spielregeln, Schaden, Balance, Matchlogik und Eingabe sind unverändert: `src/sim`, `src/ai`, `src/maps`, `src/input` und `src/config/{weapons,match}.ts` haben keine Änderung.

![Kampf vorher und nachher in Slagworks](vergleich-kampf.jpg)

## 1. Bestandsaufnahme

| Element | Vorher | Schwäche |
| --- | --- | --- |
| Spieler-HUD | eine Tafel 512 × 256 für alles, am Desktop unten links, in VR am Handgelenk | Gesundheit, Munition und Match gleich laut, Rahmen, Systemschrift, keine Symbole |
| Gesundheit | Zahl grün, orange oder rot, Balken endet bei 100 | Übergesundheit nicht erkennbar, kritisch nur über Farbe |
| Rüstung | blaue Zahl, Balken bis 100 | Werte über 100 nicht erkennbar |
| Waffe, Munition | Kürzel und Zahl in Gelb | doppelt zur Anzeige auf der Waffe, kein niedriger Munitionsstand |
| Waffenwahl | geschlossenes Rad mit Text | verdeckt die Bildmitte, in VR die Waffe |
| Fadenkreuz | Punkt für alle Waffen, Gegner nur über Rot | sagt nichts über Streuung, im Nebel verwaschen, verschwindet vor dem Himmel |
| Treffer | vier Striche, Farbe unterscheidet Rüstung und Kill | nur Farbe |
| Schadensrichtung | acht feste Segmente, starke rote Vollbildfläche | auf 45° gerundet, leichte und schwere Treffer gleich, unangenehm im Headset |
| Meldungen | zwei Textzeilen, neue ersetzt alte | wichtige Meldungen gehen verloren, in VR mitten im Blickfeld |
| Killfeed | farbige Textzeilen | eigene Beteiligung kaum erkennbar |
| Scoreboard, Ergebnis | Tabelle mit Rang, Name, Frags, Toden, Trefferquote | Schaden und Serie fehlen, Gleichstand unklar, bei zwei Spielern fast leer |
| Zuschauer | nur Killfeed und Meldungen | kein Matchstand |

Dieselben Zustände sind vor und nach der Änderung mit identischem Skript, Startwert und Blickrichtung aufgenommen.

## 2. Designsprache „Shear & Notch“

- **Form:** Klingen mit 12° Neigung und einer gekappten Ecke. Keine Rahmen. Eine schmale Kante links trägt die Kennfarbe, die Fläche dahinter läuft zur Bildmitte aus.
- **Schrift:** eigene Strichschrift aus Code mit gebrochenen Rundungen (`src/ui/hud/type.ts`). Zahlen haben feste Breite, damit nichts springt.
- **Symbole:** eigene Polygone für Gesundheit (geteilter Kern), Rüstung (gestapelte Platten), Matchereignisse und die fünf Waffensilhouetten, die den Spielmodellen folgen.
- **Hierarchie:** Zahl zuerst, dann Balken, dann Beschriftung. Dauerhaftes sitzt am Rand, Ereignisse stehen kurz auf zwei Zeilen unter dem Matchkopf.
- **Asymmetrie:** links Vitalwerte als breiter Block, rechts Munition mit senkrechter Waffenleiste, oben ein schmaler Kopf ohne Kasten.
- **Farbe ist nie allein.** Jeder Zustand hat zusätzlich eine eigene Form.
- **Kein Dauerblinken.** Reaktionen laufen einmal in wenigen Stufen ab und enden.

| Farbe | Bedeutung | Kontrast auf der Platte |
| --- | --- | ---: |
| Weiß `#f4f7fb` | Zahlen, neutraler Text | 18,2 : 1 |
| Cyan `#3ef0ff` | eigene Person, Führung | 14,1 : 1 |
| Mint `#5dffd0` | Gesundheit | 15,5 : 1 |
| Magenta `#ff7ae8` | Übergesundheit | 8,6 : 1 |
| Blau `#8fb8ff` | Rüstung | 9,8 : 1 |
| Gelb `#ffc24a` | niedrig, Zeit, Rückstand | 12,2 : 1 |
| Orangerot `#ff6a45` | kritisch, leer, Treffer | 6,9 : 1 |

## 3. Gesundheit und Rüstung

![Vitalwerte in allen Zuständen](vitalwerte.jpg)

| Zustand | Farbe | Form | Bewegung |
| --- | --- | --- | --- |
| normal | Mint | Kernsymbol, zehn Segmente | – |
| Übergesundheit | Magenta | Symbol mit Zusatzring, zweite Balkenreihe, Pfeil nach unten | Zahl zählt ab, ohne Treffereffekt |
| kritisch (≤ 25) | Orangerot | ganze Fläche gefüllt, dunkle Zahl, gebrochener Kern, Warnstreifen | ein kurzer Impuls beim Eintritt |
| Treffer | Weiß | verlorene Segmente bleiben 0,35 s stehen | laufen in fünf Stufen ab |
| Aufnahme | Wertfarbe | `+50` mit Pfeil | steht 1,1 s |
| Rüstung | Blau | eine, zwei oder drei Platten (bis 50, bis 100, darüber), vier Segmente, zweite Reihe über 100 | wie oben |

## 4. Waffe, Munition und Waffenwahl

![Waffenanzeige](waffen.jpg)

- **Desktop:** Zahlen stehen in der Ecke, die Anzeige auf der Waffe zeigt nur den Füllstand. **VR:** Zahlen stehen nur auf der Waffe, das Handgelenk wiederholt sie nicht. Es gibt keine doppelte Zahl mehr. Breacher, Hammerhead und Lancer haben kein Magazin: Ihr Vorratsbalken steht nur auf der Waffe, die Ecke zeigt nur die Zahl.
- Nachladen und Ladevorgang der Lancer laufen als Fortschritt unter der Zahl und am Fadenkreuz.
- Niedrig (≤ 25 % im Magazin oder ≤ 15 % Vorrat): gelb mit Pfeil. Leer: gefüllte Fläche, durchgestrichene Waffe, gebrochener Querbalken im Fadenkreuz.
- Die Waffenleiste zeigt Besitz, Auswahl und Vorrat jeder Waffe. Nach einem Wechsel erscheint 1,6 s lang der Name.
- Das Rad besteht aus fünf getrennten Kacheln um eine offene Mitte. In VR schwebt es näher an der Hand, und die Munitionsanzeige der Waffe tritt solange zurück. Eingabe und Belegung sind unverändert.

## 5. Fadenkreuz und Trefferfeedback

![Fadenkreuze der fünf Waffen](fadenkreuze.jpg)

| Waffe | Form | Aussage |
| --- | --- | --- |
| VX-9 Pulse | vier Striche | innere Enden liegen auf dem echten Streukegel |
| Breacher | gebrochener Ring | Radius ist der echte Schrotkegel |
| Ion | seitliche Klammern | keine Streuung, Projektil |
| Hammerhead | offenes V mit Seitenstrichen | keine Streuung, Projektil |
| Lancer | lange Haarlinien | keine Streuung |

- `tests/render/reticle.test.ts` vergleicht die Radien mit `spreadRad` aus `config/weapons.ts`.
- Die offene Raute über einem Gegner heißt: Der Zielstrahl trifft ihn, und er ist in Reichweite. Sie verspricht keinen Treffer.
- Kann die Waffe nicht schießen, verschwindet ihre Form. Ein dunkler Saum hält das Zeichen auf hellen und dunklen Flächen lesbar.
- **Treffermarker:** einzelne Striche (Treffer), doppelte Striche (Rüstung), Klammern (Eliminierung). Ein laufender Kill-Marker wird nicht von einem Treffer ersetzt.
- **VR:** Das Zeichen liegt auf dem echten Zielstrahl in der Tiefe des getroffenen Punkts und wird von Wänden verdeckt. Es ist auf derselben Sichtlinie 5 bis 15 % näher am Auge gezeichnet, damit schräge Flächen es nicht anschneiden.

## 6. Schadensrichtung

![Leichte und schwere Treffer](schaden.jpg)

Kurze Sicheln zeigen genau auf den Angreifer statt auf eines von acht Segmenten. Leichte Treffer sind schmal, schwere (ab etwa 28 Schaden) dick mit zweiter Klinge. Eine helle Innenkante und ein dunkler Saum halten beide auf jedem Untergrund lesbar. Nach 0,6 s sind sie weg. Die rote Randtönung sinkt von höchstens 0,50 auf höchstens 0,08. In VR liegt der Ring bei 24° in 2 m Entfernung, außerhalb des zentralen Blickfelds.

## 7. Matchinformationen und Meldungen

![Matchkopf, Meldungen und Overtime](match.jpg)

- **Dauerhaft:** Platz, eigene Punkte, Uhr, Punkte des Führenden (oder des Verfolgers), Abstand, Weg zum Fraglimit. Teilt man sich den Platz, steht `=` daneben.
- **Kurzfristig:** eine große und eine kleine Zeile, je eine Meldung. Vorrang haben Countdown, Overtime und Ergebnis, dann Serien, dann Führungswechsel. Bis zu drei Meldungen warten, nach 3,5 s verfallen sie. Tests belegen, dass sich nichts überlagert.
- **Overtime:** gefüllte Uhr mit Warnsymbol und Restzeit. Die letzten Sekunden der Spielzeit sind ebenfalls gefüllt.
- **Killfeed:** Waffensilhouette zwischen den Namen, eigene Beteiligung mit gefüllter Kante.
- **Zuschauer:** Der Matchkopf zeigt die beiden Führenden. Vorher gab es keinen Stand.

## 8. Scoreboard und Ergebnis

![Scoreboard und Ergebnis](scoreboard.jpg)

Spalten: Frags, Tode, Differenz, Schaden, Trefferquote und laufende Serie, alles vorhandene Matchdaten. Die eigene Zeile hat Kante, Fläche und Linie. Bei gleichen Frags entscheiden wie bisher die Tode. Sind auch die gleich, steht der geteilte Platz mit `=` da. Lange Namen werden gekürzt, der Rahmen wächst mit der Spielerzahl. Sieg, Niederlage und Unentschieden unterscheiden sich in Wort, Symbol und Farbe.

## 9. WebXR

![Simulierte VR-Ansicht](vr.jpg)

| Element | Ort | Begründung |
| --- | --- | --- |
| Vitalwerte und Stand | Handgelenk, wird beim Hinsehen größer | dauerhaft verfügbar, nie im Bild |
| Munition, Warnung bei kritischer Gesundheit | auf der Waffe | dort ist der Blick beim Zielen |
| Meldungen | 2 m, 14° über der Blicklinie | Kampfbereich bleibt frei |
| Killfeed | 2 m, 22° rechts, 10° oben | in beiden Augen vollständig sichtbar |
| Scoreboard | 1,5 m, steht fest im Raum | ruhige Tabelle |
| Schadensrichtung, Marker | kopffest, höchstens 0,6 s | nur kurze Rückmeldung |

Die Tafeln folgen dem Kopf wie bisher erst ab 35° Abweichung. Vignette, Snap-Blink, linke Hand und Sitzmodus gelten unverändert.

## 10. Barrierefreiheit

![Simulierte Farbsehschwächen](farbsehen.jpg)

- Neue Einstellungen im Reiter mit den Anzeigeoptionen: **HUD-Größe** 80 bis 130 %, **Kontrast** (Standard, hoch), **reduzierte Bewegung**, **Fadenkreuz** (je Waffe oder Punkt). Alle wirken sofort.
- Reduzierte Bewegung lässt Verluste stehen und dann verschwinden, statt sie ablaufen zu lassen, und schaltet Impulse und wachsende Marker ab.
- Das Layout ist für 1:1, 4:3, 16:10, 16:9, 21:9 und 32:9 bei 80, 100 und 130 % auf Überschneidungen getestet. Auf Ultrawide bleibt das HUD in einem 2:1-Bereich, damit die Ecken nah genug sind.
- In 4:3 ist das Bild so schmal, dass die Munitionszahl vor dem Waffenmodell steht. Sie bleibt durch die dunkle Platte lesbar.
- Der Farbtest rechnet die Aufnahmen nach Machado et al. (2009) um. Er ersetzt keine Prüfung mit Betroffenen.

![Vier Bildschirmformate](formate.jpg)

## 11. Sieben Arenen

![HUD in allen Arenen](arenen.jpg)

## 12. Verbesserungsdurchläufe

![Durchläufe](durchlaeufe.jpg)

**Erster Durchlauf.** Schwächen: Waffenleiste lag über dem Waffenmodell, rote Randtönung noch zu stark, Fadenkreuz im Nebel verwaschen, Killfeed und Meldungen in VR zu klein, Killfeed im linken Auge angeschnitten, Rad überdeckte die Munitionsanzeige, Scoreboard bei zwei Spielern leer. Behoben durch senkrechte Leiste am Rand, schwächere Tönung, Zeichen ohne Nebel, größere und weiter innen liegende VR-Tafeln, zurücktretende Munitionsanzeige und eine Rahmenhöhe nach Spielerzahl.

**Zweiter Durchlauf.** Schwächen: Platten liefen auf hellen Böden (GALE TEMPLE, RAIN DISTRICT) zu früh aus, `+50` und die untere Kopfzeile verloren Kontrast, Ergebnis am Desktop zu klein, kleine Zahlen in der Leiste bei 720p, Ergebnis im Duell halb leer, Uhr im Countdown ohne Wert. Behoben durch dichtere Platten, Konturen, näheres Ergebnis, größere Zahlen, mitwachsenden Ergebnisrahmen und die Startzeit im Countdown.

**Nachkontrolle an den endgültigen Aufnahmen.** Der Vorratsbalken der Ecke lag bei Lancer und Hammerhead über der Anzeige auf der Waffe, leichte Treffer waren vor dunklen Wänden zu blass, die Tafeln luden in VR mehr Pixel hoch als vorher, und ein Menütext lief unter seinen Schalter. Nach der Integration von LAST CARAVAN gingen die orangeroten Schadenssicheln auf dem orangefarbenen Sand unter. Alle fünf Punkte sind behoben.

## 13. Technik und Messwerte

| Budget je Auge | Grenze | Vorher | Nachher |
| --- | ---: | ---: | ---: |
| Draw Calls, zehn Nightmare-Bots (`test:lighting`) | 80 | 31–36 | 32–37 |
| Dreiecke, dieselben Läufe | 150.000 | 77.442 | 77.452 |
| Shader-Programme im Match | 24 | 24 | 24 |
| Shader-Programme mit Ergebnisbildschirm | 24 | 25 | 24 |
| Texturdaten | 48 MB | 30,5 MB | 33,2 MB |

Textur-Uploads der Canvas-Tafeln in einem Match von 60 s mit sieben Bots (`scripts/hud-uploads.mjs`). Beide Stände spielen dabei dasselbe Match: je 31 Frags, 5 eigene Kills, 4 eigene Tode.

| | Vorher | Nachher |
| --- | ---: | ---: |
| VR, Uploads je Sekunde | 16,03 | 13,03 |
| VR, Megapixel je Sekunde | 2,38 | 2,15 |
| Desktop, Uploads je Sekunde | 16,03 | 19,30 |
| Desktop, Megapixel je Sekunde | 2,38 | 3,48 |

- In VR sinkt der Aufwand, obwohl mehr angezeigt wird. Am Desktop steigt er, weil die Tafeln schärfer sind und Vitalwerte, Waffe und Match getrennt zeichnen.
- Die größte Menge in einem einzelnen Bild steigt in VR von 0,66 auf 0,77 Megapixel. Das tritt auf, wenn mehrere Tafeln im selben Bild neu zeichnen.
- Tafeln zeichnen nur, wenn sich ihr Inhalt ändert, höchstens 10- bis 30-mal je Sekunde. Leere Tafeln kosten keinen Draw Call. Canvas und Texturen entstehen einmal beim Laden.
- Fadenkreuz, Marker, Schadenssicheln und Strahlen teilen sich ein Shader-Programm. Dadurch bleibt es bei 24.
- Rechenzeit der Simulation, alter und neuer Build nacheinander: 11,6 und 12,4 ms je Sim-Sekunde in SLAGWORKS, 7,6 und 7,5 ms in VOID SPIRE, mit identischem Matchverlauf (68 und 66 Kills).
- Desktop-Messungen mit Software-Rendering belegen keine Bildrate auf der Quest 3.

## 14. Tests

Alle Läufe auf `b0de771`, also nach dem Merge von LAST CARAVAN. Danach kam nur noch Dokumentation dazu.

| Prüfung | Ergebnis |
| --- | --- |
| `npm run typecheck`, `npm run build` | bestanden |
| `npm test` | 1.122 bestanden, 17 wie bisher nur auf Abruf, 0 fehlgeschlagen (nur lokal, siehe unten) |
| `npm run smoke` (drei Bots, 90 s je Arena) | bestanden, höchstens 29 Draw Calls, 24 Programme durchgehend, kein Wachstum bei Geometrie und Texturen, keine Fehler in der Konsole |
| `npm run smoke -- --firefight --perf` (zehn Nightmare-Bots) | bestanden, höchstens 32 Draw Calls, 24 Programme, keine verworfenen Partikel |
| `npm run test:lighting` (35 Ladevorgänge, drei Qualitätsprofile) | bestanden, 32–37 Draw Calls, höchstens 77.452 Dreiecke, 24 Programme (23 in Performance) |
| Aufnahmen in sieben Arenen, 1280 × 720, 1920 × 1080, 2560 × 1080 und simuliertes XR | 38 Zustände am Desktop und 41 in XR je Arena, höchstens 36 Draw Calls je Auge |

**Nachtrag Veröffentlichung:** Auf dem langsameren CI-Runner scheiterten zwei Zeitgrenzen in `tests/maps/bake.test.ts`, und zwar schon beim Lauf von LAST CARAVAN (`a8ea7a3`): Das Backen von Caravan brauchte 993 ms statt höchstens 800 ms, und der AO-Test überschritt 30 s. Dadurch wurde auch das HUD zunächst nicht veröffentlicht. `71f6542` berechnet Vertices mit gleicher Position und Normale nur noch einmal (Caravan 0,96 statt 1,44 Mio. Strahlen, Farben in allen sieben Arenen bitgleich) und prüft im Test weiterhin jeden Wert gegen dieselben Grenzen, aber mit einer Zusicherung je Material. Grenzwerte und Timeouts sind unverändert.

Neue Tests: `tests/ui/hud.test.ts` (Layout, Zustände, Meldungen, Rang), `tests/render/reticle.test.ts` (Streukegel, Marker, Sicheln), dazu Ergänzungen in `tests/ui` und `tests/config`. Balance-Sweep und Soak sind nicht gelaufen, weil sich an Bots, Bewegung und Balance nichts geändert hat.

## Offen

- **Nur auf einer Quest 3 prüfbar:** Bildrate, Schärfe der Schrift durch die Linsen, räumliche Tiefe von Fadenkreuz und Tafeln, Sicheln bei 24°, Ablesen von Waffe und Handgelenk in Bewegung, Größe des Rads an der Hand.
- Die Einstellung `On + beam` beim Fadenkreuz hatte schon vorher keine Wirkung und hat sie weiterhin nicht. Den Strahl zu ergänzen war nicht Teil des Auftrags.
- Menüs in Lobby und Pause behalten ihr bisheriges Aussehen, nur neue Einstellungszeilen kamen dazu.

## Reproduktion

```bash
npm run build
export NODE_PATH=/opt/node22/lib/node_modules
node scripts/hud-screenshots.mjs after --sizes=1280x720,1920x1080,2560x1080   # alle Arenen, dazu XR
node scripts/hud-screenshots.mjs check --maps=spire --shots=combat,critical --no-xr
node scripts/hud-screenshots.mjs access --settings='{"hudScale":1.3,"hudContrast":"high","reducedMotion":true}'
node scripts/hud-uploads.mjs                                                  # Textur-Uploads im Match
```

Ausgabe unter `test-results/hud/<label>/`. Für Vorher-Aufnahmen den Build von `655467c` mit `--dist=<ordner>` angeben. Die Skripte laufen auf beiden Ständen unverändert.
