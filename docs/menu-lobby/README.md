# Paket 10 · Hauptmenü, Lobby und Präsentation

[Messprotokoll](measurements.json) · [Reproduktion](#reproduktion) · [Offen](#offen)

Alles außerhalb des laufenden Matches in der Designsprache des HUD-Pakets: Startbildschirm, Marke, Hauptmenü, Arena-Auswahl, Matchregeln, Einstellungen, VR-Lobby, Ladebildschirm, Pause und Ergebnis. Referenz für alle Vergleiche ist `0ea018b`. Alle Bilder stammen aus dem Produktionsbuild in Chromium mit Software-Rendering, die VR-Bilder aus einer simulierten XR-Sitzung (linkes Auge). **Ein Test auf einer echten Quest 3 fand nicht statt.**

Der Auftrag nennt drei Arenen. Im Spiel gibt es sieben, alle sieben sind gleich behandelt. Spielregeln, Balance, Bots, Arenen und das Ingame-HUD sind unverändert: `src/sim`, `src/ai`, `src/maps`, `src/input` und `src/config` haben keine Änderung.

![Hauptmenü und Einstellungen vorher und nachher](vergleich-menue.jpg)

## 1. Bestandsaufnahme

### Bildschirme und Wege vorher

```
Startseite (HTML) → Titel (DOM: Enter VR, Play on desktop) → Hauptmenü ─ START → schwarzer Bildschirm → Match
                                                              ├ Seite 1/2, 2/2 (Arenakarten)
                                                              └ SETTINGS (Comfort, Controls, Graphics, Audio)
Match ─ Y / Esc → Pause ─ Resume · Settings · Restart (zweiter Klick) · Quit (zweiter Klick) → Hauptmenü
Match ─ Ende → Ergebnis ─ Rematch → Match · Menu → Hauptmenü
```

| Bereich | Vorher | Schwäche |
| --- | --- | --- |
| Start, Titel | Systemschrift, zwei Knöpfe über dem abgedunkelten Menü | keine Marke, Menütext scheint durch |
| Hauptmenü | Arenakarten, acht Drehfelder und zwei Knöpfe auf einer Tafel | alles gleich wichtig, sehr kleine Kartentexte, siebte Arena auf einer zweiten Seite |
| Arena-Auswahl | Grundriss als Vorschau | zeigt nicht, wie eine Arena aussieht |
| Matchregeln | Werte nur schrittweise mit `<` und `>` | andere Werte unsichtbar, keine Rückmeldung zur Bedeutung |
| Einstellungen | vier Reiter, keine Erklärung | Barrierefreiheit und Spielverhalten über Grafik, Audio und Steuerung verteilt |
| Lobby | runde Plattform, Sternenhimmel, Schild, Hologramm | kein Raum, kein Material, vom Menü verdeckt |
| Laden | schwarzes Bild | keine Rückmeldung |
| Pause | vier Knöpfe | kein Matchstand |
| Ergebnis | Banner und Tabelle | kein Grund für das Ende, Verlängerung nicht genannt, bei Gleichstand ein Zweiter |
| Tastatur | nur Esc | Menüs ohne Maus nicht bedienbar |

### Wege jetzt

```
Startseite → Titel → Lobby mit Hauptmenü ─ START MATCH → Laden (5 echte Schritte) → Match
                                          ├ ARENA → Karte wählen · START MATCH · BACK
                                          ├ MATCH RULES → sechs Zeilen · START MATCH · BACK
                                          ├ SETTINGS → sechs Reiter · RESET DEFAULTS (zweiter Klick) · BACK
                                          └ TITLE SCREEN (Desktop) / LEAVE VR (Headset)
Pause → RESUME · SETTINGS · RESTART MATCH (zweiter Klick) · BACK TO LOBBY (zweiter Klick)
Ergebnis → REMATCH · LOBBY
```

### Verbleib jeder Funktion

| Funktion | Vorher | Jetzt |
| --- | --- | --- |
| Arena, Bots, Schwierigkeit, Frag- und Zeitlimit, Tempo, Rückstoß | Hauptmenü | Arena · Match Rules |
| Drehen, Vignette | Hauptmenü und Comfort | Settings › VR Comfort |
| Drehwinkel, Blinzeln, Drehtempo, Sitzen, Höhe, Kalibrieren | Comfort | VR Comfort |
| Waffenhand, Laufrichtung | Comfort | Controls |
| Sprungtaste, Vibration, Maus, Y-Achse | Controls | Controls |
| Fadenkreuz, Form, Rückstoß, Waffenwechsel | Controls | Gameplay |
| Weihnachtsmodus | Graphics | Gameplay |
| Qualität, Bildrate, Statistik | Graphics | Graphics |
| Bot-Farben, HUD-Größe, Kontrast, weniger Bewegung | Graphics | Accessibility |
| Untertitel | Audio | Accessibility |
| Lautstärken | Audio | Audio |
| Auf Standard zurücksetzen | Settings, zweiter Klick | gleich |

Kein Wert ist entfallen und keiner dazuerfunden. Nur „Reticle: on + beam“ steht nicht mehr zur Wahl, weil es den Strahl im Spiel nie gab. Ein gespeicherter Wert bleibt gültig und wird als „On“ gezeigt.

## 2. Marke

![Titelbildschirm, Startbildschirm und Fehlerfall](marke.jpg)

- **Name unverändert:** ArenaShooter. ARENA steht kräftig und weiß, SHOOTER schlank in Cyan. Die Buchstaben sind die Strichschrift des HUDs.
- **Emblem:** eine Arenawand von oben, an zwei gegenüberliegenden Toren offen. Darin zwei Klingen als „A“, ein Schuss bildet den Querstrich. Es funktioniert einfarbig und als Favicon mit 16 px.
- **Eine Quelle:** `src/ui/menu/brand.ts` liefert Emblem und Schriftzug für Canvas, SVG und Relief. `index.html` enthält dieselben Pfade, ein Test vergleicht beide.
- Der Startbildschirm ist ab dem ersten Bild gestaltet, ohne Skript und ohne Nachladen. Lädt das Skript nicht, erscheint an derselben Stelle ein Hinweis mit „Reload“.

## 3. Menüs

![Hauptmenü mit Hover und Tastaturfokus, Matchregeln](hauptmenue.jpg)

Alle Menüs sind Tafeln im Raum und teilen sich **eine** Zeichenfläche von 1440 × 900 Pixeln. Das Hauptmenü ist links eine geneigte Spalte, rechts bleibt der Blick auf die Lobby und die Anzeige mit der gewählten Arena frei.

| Zustand | Form | Farbe |
| --- | --- | --- |
| normal | Klinge mit heller Kante links | dunkel |
| Hover | aufgehellte Klinge mit Lichtfuß | heller |
| Tastaturfokus | Umriss mit gekappter Ecke | weiß |
| gedrückt | invertiert | weiß |
| gewählt | gefüllt, mit Haken | Cyan |
| Bestätigung nötig | Warnstreifen, neuer Text („Really leave?“) | Orangerot |
| gesperrt | schraffiert | blass |

**Matchregeln:** Jeder Wert ist mit einem Klick erreichbar, der aktuelle ist gefüllt. Die Zeile darunter sagt, was er bedeutet, etwa „This arena plays best with 3-6 bots“ oder „10 minutes, a tie goes on“.

![Alle sechs Einstellungsseiten](einstellungen.jpg)

**Einstellungen:** höchstens acht Zeilen je Seite, jede mit einer kurzen Erklärung. Technische Werte sind übersetzt, etwa „Full materials and reflections. Made for Quest 3 at 72 Hz“. Performance, Balanced und Quality sind unverändert. Jede Änderung wird sofort gespeichert.

## 4. Arenen

![Arena-Auswahl](arena-auswahl.jpg)
![Die sieben Vorschaubilder](arenen.jpg)

`scripts/arena-previews.mjs` rendert die Bilder mit dem Spielrenderer aus den ausgelieferten Arenen (Quality, 1280 × 800). Jede Kamera steht dort, wo ein Spieler hinkommt.

| Arena | Motiv |
| --- | --- |
| SLAGWORKS | Hochofen über der glühenden Schmelze |
| CRYO REACTOR | Fusionskern im Magnetring |
| VOID SPIRE | schwebende Plattformen mit Gravitationsspindel vor dem Planeten |
| GALE TEMPLE | Sandsteinhalle mit Windrad |
| RAIN DISTRICT | nasse Neonstraße |
| SUNKEN ARCHIVE | gefluteter Lesesaal mit Messingglobus |
| LAST CARAVAN | zerbrochener Frachter in der Abendsonne |

Die Karten nennen Name und Motto, daneben stehen Beschreibung, empfohlene Botzahl, Größe und Zahl der Sprungfelder. Alle Zahlen kommen aus den Kartendaten.

## 5. Lobby

![Lobby vorher und nachher](lobby.jpg)
![Lobby in alle Richtungen, simuliertes Headset](lobby-vr.jpg)

Ein achteckiger Bereitschaftsraum, 10,4 m breit und 4,15 m hoch.

- **Vorn** die große Anzeige (3,98 × 2,14 m) mit dem Bild der gewählten Arena. Sie blendet beim Wechsel über, die Lichter daneben nehmen die Farbe der Arena an.
- **Rechts** das Waffengestell mit den fünf echten Waffenmodellen in der Reihenfolge der Tasten 1 bis 5.
- **Links** der Planungstisch mit dem Grundriss als Hologramm.
- **Hinten** das Tor zur Arena mit dem Schriftzug, daneben sechs Spinde.
- **Boden** aus geriffelten Platten mit Gitterring und eingelassenem Emblem. **Decke** mit acht Rasterleuchten zwischen Rippen und einem Oberlicht, durch das ein Stationsring langsam vorbeizieht.
- **Licht:** Das indirekte Licht wird beim Aufbau mit derselben Funktion gebacken wie in den Arenen. Die Lobby nutzt deren Materialien und braucht kein eigenes Shader-Programm.
- **Bewegung:** nur Hologramm, Anzeige und Stationsring. „Reduce motion“ hält sie an. Die Kamera bewegt nie etwas anderes als der Kopf.

Der Auftrag nennt eine vorhandene Teleportation. **In der Lobby gab es sie auch vorher nicht:** Man steht fest und dreht sich. Das ist so geblieben, ebenso Laserzeiger, Handwechsel und Neuzentrieren.

## 6. Laden

![Alle fünf Ladeschritte](laden.jpg)

Der Balken hat fünf Felder für die fünf echten Arbeitsschritte: Platz schaffen, Wände und Wege, Arena mit Licht, Kämpfer und Effekte, Materialien. Ein Feld füllt sich erst, wenn sein Schritt fertig ist. Ist der Wegegraph einer Arena noch im Speicher, entfällt sein Schritt. Es gibt keine Mindestdauer und keine Bewegung nach Zeit. Der Bildschirm blendet in 0,2 s ein und gibt den Blick aufs Match beim Aufblenden frei. Die Tipps richten sich nach Headset oder Desktop, ihre Zahlen kommen aus der Konfiguration.

## 7. Pause und Ergebnis

![Pause, Sieg, Niederlage, Gleichstand](pause-ergebnis.jpg)

- **Pause** zeigt Arena, Regeln, eigenen Platz mit Abstand und die Restzeit.
- **Sieg** füllt die Klinge und hat ein dichtes Strahlenfeld. **Niederlage** hat nur eine Kante und wenige Strahlen. **Gleichstand** steht zwischen zwei gleichen Kanten. Die Wörter und Symbole tragen die Aussage auch ohne Farbe.
- Darunter steht, was entschieden hat: Fraglimit, Zeit, der nächste Frag in der Verlängerung oder „Still level after two minutes of overtime“.
- Bei Gleichstand teilen sich alle Führenden Platz 1. Vorher war der mit mehr Toden Zweiter.

## 8. Bedienung

![Menüs im simulierten Headset](vr.jpg)

| Prüfung | Ergebnis |
| --- | --- |
| Kleinste Schrift | 15 px Versalhöhe, im Headset 20 mm in 1,9 m, 0,6° |
| Kleinstes Ziel | 64 px, 85 mm, 2,6° |
| Abgeschnittene Texte | ein Test misst jeden Text jedes Bildschirms mit der echten Schrift, auch mit den längsten Werten |
| Doppelauslösung | nach jedem Bildschirmwechsel 0,25 s Sperre, im Ergebnis 0,7 s, weil man eben noch geschossen hat |
| Versehentliches Verlassen | Neustart, Verlassen und Zurücksetzen brauchen einen zweiten Klick binnen 3 s |
| Tastatur (neu) | Pfeile oder WASD, Enter oder Leertaste, Esc zurück. Jede Schaltfläche ist erreichbar |

**Behobener Altfehler:** Wer am Desktop beim Hoch- oder Runtersehen pausierte, bekam das Menü schräg oder außerhalb des Bildes. Es steht jetzt immer gerade in der Bildmitte.

## 9. Durchläufe

![Lobby und Menüs in den drei Durchläufen](durchlaeufe.jpg)

1. **Erster Durchlauf:** Lobby viel zu hell, grobes Plattenmuster auf kleinen Teilen, Schriftzug auf dem Titel zu hoch, HUD schien durch die Pause, Schwelle am Tor überstrahlt. Behoben: dunkleres Lichtprofil, fugenfreie Flächen für gefertigte Teile, warmes Licht am Tor, HUD hinter Menüs ausgeblendet.
2. **Zweiter Durchlauf:** Anzeige von einem Pfosten angeschnitten, Beschriftungen zu eng, „2nd“ bei Gleichstand. Behoben: Anzeige verkleinert, Abstände vereinheitlicht, geteilter erster Platz.
3. **Dritter Durchlauf:** Deckenlampen im Headset grell und flach, Wandkranz und Hologramm zu hell, „Access“ unklar, „Clearing the last match“ falsch beim ersten Start, Controller-Hinweis noch im alten Stil, helle leere Platte am linken Handgelenk. Behoben: Rasterleuchten mit Lamellen, dunklerer Kranz, klare Beschriftungen, neuer Hinweis, Emblem auf der Platte, solange ein Menü das Handgelenk-HUD verdrängt.

## 10. Messwerte

Höchstwerte der Aufnahmen. VR-Werte zählen beide Augen.

| | Vorher | Nachher | Budget |
| --- | ---: | ---: | ---: |
| Lobby und Menüs, Desktop: Draw Calls / Dreiecke | 11 / 5.474 | 15 / 26.307 | 80 / 150.000 |
| Lobby und Menüs, VR | 30 / 12.188 | 38 / 53.920 | 160 / 300.000 |
| Pause und Ergebnis, Desktop | 30 / 74.580 | 27 / 74.572 | 80 / 150.000 |
| Pause und Ergebnis, VR | 64 / 150.392 | 62 / 150.450 | 160 / 300.000 |
| Shader-Programme im Match | 24 | **22** | 24 |
| Texturen in der Lobby / im Match | 17 / 31 | 13 / 26 | – |
| Texturdaten, Höchstwert mit zehn Bots | 33,2 MB | 33,4 MB | 48 MB |

Die Lobby kostet mehr als vorher, weil sie jetzt ein Raum ist. Sie bleibt weit unter einem Match.

**Durchläufe mit echten Eingaben** (`scripts/menu-flow.mjs`): Start → Einstellungen ändern, neu laden, prüfen, zurücksetzen → Arena wählen → Regeln → Match → Pause → Einstellungen → weiter → Ergebnis → Rematch → Pause → Lobby → nächstes Match. Je 14 Matches mit Maus, Tastatur und simuliertem VR-Laser, dazu ein langer Lauf mit 38 Matches.

| Lobby nach jeder Runde | Runde 1 | Runde 2 | Runde 9 |
| --- | ---: | ---: | ---: |
| Texturen | 15 | 15 | 15 |
| Geometrien | 29 | 29 | 29 |
| Shader-Programme | 12 | 12 | 12 |
| Event-Listener | 57 | 57 | 57 |
| DOM-Knoten | 165 | 165 | 165 |
| Speicher nach Aufräumen | 12,4 MB | 12,8 MB | 13,7 MB |

Der Speicher wächst immer langsamer, zuletzt um 0,06 MB je Runde mit vier Matches. Alles andere bleibt gleich, auch nach dem Wechsel aller drei Grafikprofile.

**Prüfungen** auf Commit `52701e5`:

| Prüfung | Ergebnis |
| --- | --- |
| `npm run typecheck`, `npm run build` | bestanden |
| `npm test` | 1.159 bestanden, 17 übersprungen (vorher 1.123) |
| `npm run smoke` | bestanden, Spitzen 26 / 25 / 26 / 26 / 27 / 29 / 27 Draw Calls, konstant 22 Programme |
| `npm run test:lighting` | bestanden, höchstens 37 Draw Calls, 77.452 Dreiecke, 22 Programme |
| `scripts/menu-flow.mjs` mit Maus, Tastatur, VR-Laser | bestanden |
| `npm run smoke -- --firefight --perf` | bestanden auf `c2b4829`, höchstens 32 Draw Calls, keine verworfenen Partikel |

Der letzte Test dauert lange und lief vor zwei kleinen Commits, die nur den Controller-Hinweis und das Emblem am Handgelenk betreffen.

## Offen

Nur auf der Quest 3 prüfbar:

- Lesbarkeit der Menüs durch die Linsen, Bedienabstand von 1,9 m, Treffsicherheit des Laserzeigers.
- Bildrate in der Lobby und beim ersten Bild nach „Enter VR“, Flimmern der Lamellen und dünnen Kanten.
- Helligkeit der Anzeige und der Lampen, räumliche Wirkung des Hologramms direkt neben dem Menü.
- Ladebildschirm: Während der Arbeitsschritte steht das Bild kurz. Wie sich das im Headset anfühlt, ist offen.

Sonst:

- Der Aufbau der Lobby kostet hier rund 0,3 s beim Spielstart.
- Nach einer Änderung am Aussehen einer Arena muss `scripts/arena-previews.mjs` neu laufen, sonst veraltet ihr Bild.

## Reproduktion

```bash
npm run build
export NODE_PATH=/opt/node22/lib/node_modules
node scripts/menu-screenshots.mjs nachher --sizes=1920x1080,1280x720   # alle Zustände, Desktop und simuliertes XR
node scripts/menu-flow.mjs --device=mouse                              # auch keyboard, xr: Durchläufe mit Leckprüfung
node scripts/arena-previews.mjs                                        # Vorschaubilder der Arenen
```

Der alte Stand lässt sich mit `--legacy --dist=<Referenz-Build>` aufnehmen.
