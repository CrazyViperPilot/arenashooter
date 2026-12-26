# HIGHLINE: Klettern über der Stadt

Auftrag des Eigentümers: ein Ort nur für die Höhe, spannend mit Höhenangst, nicht zu schwer. Erst ohne Gegner gebaut, seit dem 26.12.2026 auch mit. Zu wählen auf der **Startseite → Klettern**, am PC und in VR.

![HIGHLINE: Start, Glasboden, Träger, Kran](ueberblick.jpg)

## Der Weg

Ein Hochhaus im Rohbau, 113 m von der Straße bis zur Spitze des Krans. Start auf einer Terrasse, 15 Kontrollpunkte:

1. Treppe außen hoch, über Gitter und **Glasboden** um das Haus.
2. Über einen **Stahlträger** oder den breiten Steg zum Nachbardach.
3. Vier **Platten an Seilen** hinauf zum nächsten Dach, dort das erste Sprungfeld zurück ans Haus.
4. Mit dem offenen **Bauaufzug** 18 m nach oben, oder über die Treppe daneben.
5. Bohlen, Träger, zweites Sprungfeld auf ein Dach, zurück über den **Abgrund** und quer über den **Schacht**.
6. Auf den **Kran**, den Ausleger hinaus bis zur Spitze, und mit einem **Sprung über 50 m** gebremst zurück auf die Terrasse.

## Regeln

- **Sturz:** Nach 3,5 m wird es schwarz, eine Drittelsekunde später stehst du am letzten Kontrollpunkt. Kein langer Fall, kein Leben weg.
- **Zwei Wege:** breit mit Geländer oder schmal und schneller. Lücken sind höchstens 2 m breit.
- **14 Ballons** sind Ziele. Jeder zieht 2 Sekunden ab, keiner muss sein.
- **Uhr:** Sie startet, wenn du die Terrasse verlässt. Ohne Uhr gehst du einfach spazieren, der Weg beginnt nach dem Sprung von vorn.
- **Dein bester Lauf** klettert als durchsichtige Figur mit. An jedem Kontrollpunkt steht der Abstand zu ihm.
- **Wind:** wird mit der Höhe lauter, schiebt aber nie.

| Medaille | Gemütlich | Standard | Schnell |
|---|---|---|---|
| Gold | 1:55 | 1:30 | 1:18 |
| Silber | 2:45 | 2:15 | 1:58 |
| Bronze | 4:30 | 3:40 | 3:15 |

Ein simulierter Kletterer ohne Fehler und ohne Ziele braucht 1:31, 1:08 und 0:56. **Wie lange ein Mensch braucht, ist geschätzt**, für den ersten Lauf etwa 3 Minuten. Die Zeiten stehen in `src/config/climb.ts`.

## Gegner

Auftrag (2026-12-26): „Mach die Gegner jetzt dazu.“

![Drohne von nah, Wache auf Dach E, Salve am Kran, Abschuss](gegner.jpg)

- **4 Wachen** stehen auf den breiten Dächern, **6 Drohnen** schweben neben den schmalen Stellen.
- **Nicht zu schwer:** Es schießt höchstens eine Wache und höchstens eine Drohne gleichzeitig, und nur an deinem Abschnitt. Jede Drohne leuchtet fast eine Sekunde auf, bevor sie schießt.
- **Kein Treffer stößt dich hinunter.** Wer ausgeschaltet wird, steht am letzten Kontrollpunkt. Das zählt als Sturz.
- **Jeder neue Kontrollpunkt heilt** dich ganz.
- **Ein Abschuss spart 3 Sekunden.** Einfach vorbeilaufen geht auch.
- **Abschaltbar** in den Spielregeln. Läufe mit und ohne Gegner haben eigene Bestzeiten und eigene Geister, deine alten bleiben als „Ohne Gegner“ erhalten. Die Medaillenzeiten sind gleich.

![Spielregeln, Bestwerte, Ergebnis](gegner-menue.jpg)

Zwölf simulierte Läufe (beide Wege, drei Tempi, je zwei Zufallsfolgen) mit einem Kletterer, der **nie zurückschießt**: alle im Ziel, keiner ausgeschaltet, kein Sturz. Knapp wird es für ihn nur beim Warten auf den Bauaufzug im Tempo „Gemütlich“ (noch 2 und 14 von 100). Ein Mensch steht öfter still, schießt aber auch zurück.

## Menü

![Oben: Startseite vorher (englisch) und jetzt. Unten: Spielregeln und Bestwerte, Zeiten nur als Beispiel](menue.jpg)

- Ganz oben auf der Startseite stehen jetzt die drei Modi: **Deathmatch, Überleben, Klettern**. Die Tasten darunter behalten ihre Reihenfolge.
- Die Spielregeln zeigen nur noch Zeilen, die im gewählten Modus zählen. Die Zeile „Modus“ ist dort weg.
- Beim Klettern gibt es keine Arena zu wählen. An dieser Stelle steht die Uhr.
- Anzeige unterwegs: Zeit, Höhe, Ziele, Fortschritt, mit Gegnern auch die Gesundheit. In VR am Handgelenk. Die Punktetafel entfällt.

## Grafik

Anlass (2026-12-26): „Es sieht ein bisschen schlicht aus von der Grafik im Vergleich zu den anderen Leveln.“ Links vorher, rechts jetzt:

![Vorher und nachher: Start, Seilplatten, Dach E, Kranspitze](vergleich.jpg)

- **Stimmung:** Sonnenaufgang statt blassem Mittag. Goldenes Licht, blaue Schatten, Wolken von unten beleuchtet.
- **Stadt:** erleuchtete Fenster mit Rahmen und Rollos, Straßenlaternen, Autos mit Licht, Turmspitzen, Masten, Leuchtreklamen. Dazu drei markante Türme, eine Hängebrücke, ein Riesenrad, ein Luftschiff und drei Vogelschwärme, alle in Bewegung bis auf Türme und Brücke.
- **Turm:** Gerüste mit Netzen, ein 16 m hohes Banner, spiegelnde und erleuchtete Fenster.
- **Terrasse:** zweiter Container, Mulde, Generator, Kabeltrommel, Mischer, Pflanzkästen, Flutlicht, Lichterketten.
- **Dächer:** Leuchttafel, Wassertank, Funkmast, Solarfelder, Beete, ein Pool mit Sonnenschirm.
- **Flächen:** Bohlen aus Holz, Platten am Boden, Lack mit Gebrauchsspuren.

**Der Weg ist derselbe.** Neue Möbel stehen nur in toten Ecken. Ein Test hält fest, dass keines einem Kontrollpunkt, einem Sprungfeld oder einem der beiden Wege zu nahe kommt. Sechs simulierte Läufe (beide Wege, drei Tempi) dauern Tick für Tick gleich lang wie vorher, Bestwerte gelten also weiter.

![Neue Ecken: Terrasse, Dach B, Dach C, Riesenrad](ecken.jpg)

## In VR

![VR, simuliertes Headset: Start, Glasboden, Handgelenk, Flug](vr.jpg)

Es gibt keine Kamerafahrt: Aufzug und Flug bewegen dich, den Blick nie. Die Komfort-Vignette rechnet hier auch die Bewegung nach oben und unten mit.

## Durchläufe

| | Schwäche | Änderung |
|---|---|---|
| 1 | Stadt vom Kran aus fast weiß, Sonne auf der falschen Seite der Häuser | Licht richtig herum, Dunst weiter weg und bläulich, Wolken unter dir offen |
| 1 | Rasterflecken in Fenstern | Zufallswerte gerundet, bevor gerechnet wird |
| 1 | 25 Shader-Programme statt höchstens 24 | Glas und Geist teilen sich ein vorhandenes, jetzt 23 |
| 1 | Lebensanzeige und Punktetafel ohne Sinn | ausgeblendet |
| 2 | Häuser blass, Tiefe kaum zu spüren | dunklere Fassaden, mehr Farbe, Luft erst in der Ferne |
| 2 | Terrasse leer, kein Maßstab | Baubüro, Bohlen und Träger am Rand |
| 2 | Kein Vorschaubild | Bild aus dem Spiel |
| Grafik 1 | Asphalt sah aus wie Tarnmuster, nahe Fassaden flach, Neon blass, Fugen quer durch Banner und Gitter | Platten, Fenster mit Rahmen und Rollos, kräftigere Farben, glatter Stoff |
| Grafik 1 | Performance-Profil mit 42.391 statischen Dreiecken über der Grenze | einfachere Gerüste und Häuser, 37.850 |
| Grafik 1 | Beet auf Kontrollpunkt 4, Pool vor der Treppe (vom Test gefunden) | versetzt, eigener Test |
| Grafik 2 | Stadt verwaschen, Fluss flimmert | weniger Dunst, ruhigeres Wasser |
| Grafik 2 | Schlitze in den Containern, Mulde schwebt, Büsche wie Steine | Rückwand, auf den Boden gesetzt, dunkler und unregelmäßig |
| Gegner 1 | Violette Drohnen gehen vor der Stadt unter und sind zu klein | Magenta, 20 % größer samt Trefferfläche, Auge leuchtet auch in Ruhe |
| Gegner 1 | Drohne unter dem Nachbardeck zu dicht am Beton (vom Test gefunden) | versetzt |
| Gegner 2 | Am Bauaufzug wird ausgeschaltet, wer im Tempo Gemütlich wartet und nie schießt | Wachen machen ein Viertel weniger Schaden |

![Erster Durchlauf links, Ergebnis rechts](durchlaeufe.jpg)

![Drohnen im ersten Durchlauf und jetzt](gegner-durchlauf.jpg)

## Messwerte

Am Desktop ohne Grafikkarte gemessen, pro Auge. **Das belegt keine Bildrate auf der Quest.**

| | Grenze | Balanced | Performance | Quality |
|---|---|---|---|---|
| Draw Calls, höchstens | 80 | 28 | 28 | 28 |
| Dreiecke im Bild, höchstens | 150.000 | 54.093 | 41.936 | 54.091 |
| Statische Dreiecke mit Stadt | 60.000 / 38.000 | 49.995 | 37.850 | 49.995 |
| Shader-Programme, konstant | 24 | 23 | 23 | 23 |
| Texturdaten | 48 MB | 32,3 MB | 32,3 MB | 33,7 MB |
| Rechenzeit je Bild ohne Zeichnen, Median / 99 % | | 0,3 / 4,3 ms | 0,3 / 4,3 ms | 0,3 / 4,1 ms |
| Laden | | 0,9 bis 2,0 s | | |

In VR sind es für beide Augen zusammen höchstens 56 Draw Calls und 109.958 Dreiecke.

Zeit je Bild im Software-Renderer (800 × 800, Balanced, 20 Blicke je Karte), nur als Verhältnis zu lesen:

| HIGHLINE | LAST CARAVAN | RAIN DISTRICT | DEEP CALDERA | SLAGWORKS | GALE TEMPLE |
|---|---|---|---|---|---|
| 133 ms | 180 ms | 207 ms | 228 ms | 231 ms | 236 ms |

Gegen den alten Stand kostet die neue Optik an sechs festen Blicken 6 bis 28 % mehr, senkrecht nach unten 18 %.

## Prüfungen

| Prüfung | Ergebnis |
|---|---|
| Typprüfung, Build | bestanden |
| Einheitentests | 1.583 bestanden, 20 nur auf Abruf, 0 Fehler |
| Kletterer im Test, beide Wege, drei Tempi | jeder Lauf ohne Sturz im Ziel |
| `highline-perf.mjs`: alle Kontrollpunkte, Aufzug, Sturz, Flug, drei Profile | bestanden |
| Lichttest `test:lighting`, neun Karten | bestanden |
| Menü und Spiel mit Maus, Tastatur, simuliertem VR-Zeiger | je 26 Partien bestanden, kein Speicherleck |
| Speichertest über 27 Wechsel (alte Arenen) | bestanden |
| Smoke mit Gefecht und zehn Bots | bestanden |
| Ton beim Start, in der Pause, in VR | bestanden |
| Flimmernde Flächen am Turm | keine gefunden |
| Kollision, Wege, Sichtlinien der acht Arenen gegen `main` | unverändert |
| Deathmatch gegen `main`, 96 Partien | Bit für Bit gleich |
| Überlebensmodus gegen `main`, 8 Läufe auf Schwer | gleiche Ergebnisse |

Nach der neuen Grafik (2026-12-26, Basis `6b2ba1e`) wiederholt:

| Prüfung | Ergebnis |
|---|---|
| Typprüfung, Build | bestanden |
| Einheitentests | 1.627 bestanden, 20 nur auf Abruf, 0 Fehler |
| `highline-perf.mjs`, drei Profile | bestanden, Budgets eingehalten, Programme und Texturen konstant |
| Lichttest `test:lighting`, neun Karten | bestanden |
| Smoke mit Gefecht und zehn Bots | bestanden |
| Kollision, Wege, Sichtlinien der acht Arenen gegen `main` | unverändert |
| Menü und Spiel mit der Maus, 32 Partien | bestanden (Tastatur und VR-Zeiger nicht wiederholt, am Menü hat sich nur das Vorschaubild geändert) |
| Simuliertes VR, 37 Ansichten | aufgenommen, höchstens 23 Programme |
| Flimmernde Flächen am Turm | keine gefunden |

Mit den Gegnern (2026-12-26, auf `main` bei `7ecdd92`):

| | Grenze | Balanced | Performance | Quality |
|---|---|---|---|---|
| Draw Calls, höchstens | 80 | 41 | 41 | 41 |
| Dreiecke im Bild, höchstens | 150.000 | 62.829 | 50.656 | 62.829 |
| Shader-Programme, konstant | 24 | 23 | 23 | 23 |

| Prüfung | Ergebnis |
|---|---|
| Typprüfung, Build | bestanden |
| Einheitentests | 1.646 bestanden, 20 nur auf Abruf, 0 Fehler |
| `highline-perf.mjs`, drei Profile | bestanden, Programme und Texturen konstant |
| Lichttest `test:lighting`, neun Karten | bestanden, zählt auf dem Turm jetzt 4 Wachen und 6 Drohnen statt keiner Bots |
| Smoke mit Gefecht und zehn Bots | bestanden |
| Menü und Spiel mit Maus, Tastatur, simuliertem VR-Zeiger | je 32 Partien bestanden, erster Aufstieg ohne, die anderen mit Gegnern |
| Balance-Sweep | bestanden |
| Deathmatch gegen `main`, 96 Partien | Bit für Bit gleich |
| Überlebensmodus gegen `main`, 2 Läufe auf Mittel | gleiche Ergebnisse |

Ein früherer Menülauf mit der Maus meldete im Kampagnen-Match eine Geometrie mehr als in der Runde davor. In den drei Läufen danach kam das nicht wieder, in der Lobby blieb der Stand immer gleich. Der lange Soak lief nicht noch einmal.

## Offen

- **Nur auf der Quest 3 prüfbar:** Bildrate mit Blick senkrecht nach unten (dort malt der Shader der Stadt das ganze Bild), ob Höhe, Aufzug und Flug angenehm sind, der Wind nach Gehör, das Flimmern feiner Gitter.
- **Medaillen:** nach deinen ersten Läufen anpassen.
- **Gegner:** Ob sie für einen Menschen fair sind, ist nur simuliert. Auf der Quest zu prüfen: Bildrate mit Gegnern, ob man die Drohnen früh genug sieht und hört.

## Nachstellen

```bash
npm run build
node scripts/highline-screenshots.mjs neu          # feste Plätze, Menü, Flug, Ende
node scripts/highline-perf.mjs                     # Budgets an jedem Kontrollpunkt
npx vitest run tests/climb                         # Kletterer, Sturz, Aufzug, Ziele, Bestzeiten
```
