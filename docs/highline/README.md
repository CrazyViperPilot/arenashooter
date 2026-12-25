# HIGHLINE: Klettern über der Stadt

Auftrag des Eigentümers: ein Ort nur für die Höhe, spannend mit Höhenangst, nicht zu schwer, erstmal ohne Gegner. Zu wählen auf der **Startseite → Klettern**, am PC und in VR.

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

## Menü

![Oben: Startseite vorher (englisch) und jetzt. Unten: Spielregeln und Bestwerte, Zeiten nur als Beispiel](menue.jpg)

- Ganz oben auf der Startseite stehen jetzt die drei Modi: **Deathmatch, Überleben, Klettern**. Die Tasten darunter behalten ihre Reihenfolge.
- Die Spielregeln zeigen nur noch Zeilen, die im gewählten Modus zählen. Die Zeile „Modus“ ist dort weg.
- Beim Klettern gibt es keine Arena zu wählen. An dieser Stelle steht die Uhr.
- Anzeige unterwegs: Zeit, Höhe, Ziele, Fortschritt. In VR am Handgelenk. Lebensanzeige und Punktetafel entfallen.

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

![Erster Durchlauf links, Ergebnis rechts](durchlaeufe.jpg)

## Messwerte

Am Desktop ohne Grafikkarte gemessen, pro Auge. **Das belegt keine Bildrate auf der Quest.**

| | Grenze | Balanced | Performance | Quality |
|---|---|---|---|---|
| Draw Calls, höchstens | 80 | 28 | 28 | 28 |
| Dreiecke im Bild, höchstens | 150.000 | 37.360 | 31.086 | 37.354 |
| Shader-Programme, konstant | 24 | 23 | 23 | 23 |
| Texturdaten | 48 MB | 32,3 MB | 32,3 MB | 33,7 MB |
| Rechenzeit je Bild ohne Zeichnen, Median / 99 % | | 0,3 / 4,7 ms | 0,2 / 4,5 ms | 0,3 / 4,6 ms |
| Laden | | 1,1 bis 1,6 s | | |

In VR sind es für beide Augen zusammen höchstens 56 Draw Calls und 76.492 Dreiecke.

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

## Offen

- **Nur auf der Quest 3 prüfbar:** Bildrate mit Blick senkrecht nach unten (dort malt der Shader der Stadt das ganze Bild), ob Höhe, Aufzug und Flug angenehm sind, der Wind nach Gehör, das Flimmern feiner Gitter.
- **Medaillen:** nach deinen ersten Läufen anpassen.
- **Gegner:** wie besprochen noch keine.

## Nachstellen

```bash
npm run build
node scripts/highline-screenshots.mjs neu          # feste Plätze, Menü, Flug, Ende
node scripts/highline-perf.mjs                     # Budgets an jedem Kontrollpunkt
npx vitest run tests/climb                         # Kletterer, Sturz, Aufzug, Ziele, Bestzeiten
```
