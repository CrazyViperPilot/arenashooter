# Spielvarianten und Bestwerte

Auftrag des Eigentümers: Varianten als Schalter im Menü und Bestwerte pro Map und Stufe mit „Neuer Rekord!“ am Matchende.

## Varianten

Zu wählen unter **Spielregeln → Variante**, in jeder Arena und auf jeder Stufe.

| Variante | Regel |
|---|---|
| Klassisch | wie bisher |
| Ein Treffer | nur die Railgun, endlos Munition, jeder Treffer ist ein Abschuss; keine Items |
| Raketen | nur der Raketenwerfer, endlos Munition; Leben und Rüstung liegen weiter aus |
| Mondsprung | halbe Schwerkraft: doppelt so hohe und lange Sprünge, Sprungpads treffen dieselben Ziele |
| Power pur | fast immer liegt ein Power-up in der Arena |

![Ein Treffer, Raketen, Mondsprung, Power pur](varianten.jpg)

Die Bots spielen nach denselben Regeln und finden im Mondsprung auch die Wege, die erst mit höheren Sprüngen möglich sind. Klassisch ist unverändert: 16 Matches (alle Arenen, Leicht und Schwer) endeten bitgenau wie auf `main`. Danach kam nur noch die Korrektur für Streifschüsse dazu (siehe unten, Punkt 4).

## Bestwerte

- Eigene Seite im Hauptmenü: Siege, beste Serie in einem Leben, Trefferquote, Abschüsse pro Minute und meistgenutzte Waffe je Arena, getrennt nach Stufe und Variante.
- Am Matchende sind übertroffene Werte hervorgehoben, dazu „Neuer Rekord!“. Sonst steht dort die Siegbilanz dieser Arena.
- Das erste Match setzt die Werte, ohne sie Rekord zu nennen. Trefferquote zählt ab 20 Schüssen, Abschüsse pro Minute ab einer Minute. Abgebrochene Matches zählen nicht.
- Gespeichert im Browser des Geräts. Quest und PC haben getrennte Bestwerte, und wer die Browserdaten löscht, löscht auch sie.

![Hauptmenü, Spielregeln, Bestwerte, Matchende](menues.jpg)

## Verbesserungsdurchläufe

1. **Texte:** „Powerrausch“ war im Menü abgeschnitten, Ergebnis- und Ladebildschirm liefen über. Kürzere Namen, eigene Kurzfassung für Pause und Matchende.
2. **Endlose Munition:** Die Waffe zeigte dauerhaft „20“. Jetzt steht dort das Endlos-Zeichen, am PC, auf der Waffe in VR und im Waffenrad. Ringe an leeren Item-Plätzen sind weg.
3. **Power pur auf Leicht:** Leichte Bots übersehen Power-ups absichtlich, damit nahmen sie dort nur 0,3 pro Minute. In dieser Variante gehen sie jetzt hin: 1,0 pro Minute.
4. **Dauerläufe je Variante** deckten drei Dinge auf: Mit nur einer Waffe blieben Bots in langen Duellen auf gut einem Meter Breite, jetzt wechseln sie nach 2 s die Stellung. Ein Bot klemmte in LAST CARAVAN sechs Sekunden in der Luft zwischen zwei Wrackteilen, jetzt befreit er sich. Und ein älterer Fehler ist behoben: Streifschüsse unter 1 Schaden heilten Ziele mit Rüstung um Bruchteile.

## Messwerte

Abschüsse pro Minute, fünf Bots, alle Arenen, 16 Matches zu 180 s je Feld:

| Variante | Leicht | Mittel | Schwer | Albtraum |
|---|---|---|---|---|
| Klassisch | 6,0 | 9,7 | 14,4 | 18,2 |
| Ein Treffer | 9,7 | 18,7 | 28,1 | 36,8 |
| Raketen | 8,9 | 11,6 | 14,1 | 15,9 |
| Mondsprung | 6,5 | 9,9 | 14,2 | 18,8 |
| Power pur | 5,8 | 10,0 | 13,8 | 17,6 |

In „Ein Treffer“ lebt ein Bot auf Leicht im Schnitt 28 s, auf Albtraum 6 s. In „Power pur“ nehmen die Bots zusammen 1,1 bis 2,3 Power-ups pro Minute, sonst 0,1 bis 0,5; wie oft sie treffen, ändert das kaum. Den größten Unterschied merkt also, wer sie selbst einsammelt.

Shader-Programme 22 wie bisher, höchstens 33 Draw Calls in den vier Aufnahmen oben. Der Start eines Matches in DEEP CALDERA dauert in jeder Variante gleich lang (rund 2 s im Container).

## Prüfungen

Auf dem fertigen Stand, im Container (Software-Renderer), nicht auf einer Quest 3:

- typecheck, 1473 Unit-Tests bestanden (19 übersprungen wie bisher), build
- Balance-Sweep 3/3, Dauerlauf jeder Variante mit Seed 1 und 500 (je 16 × 30 Minuten, sieben Albtraum-Bots): alle sauber
- `npm run smoke`, `npm run test:lighting`, `npm run smoke -- --firefight --perf`: bestanden
- `scripts/menu-flow.mjs` mit Maus, Tastatur und simuliertem VR-Laser: bestanden, mit Varianten und Bestwerte-Seite, kein Leck
- Rekorde bleiben nach dem Neuladen der Seite erhalten

## Offen (nur auf der Quest 3 prüfbar)

- Mondsprung: Sind die langen Flüge angenehm?
- Spielregeln mit sieben Zeilen: Trifft der Laser die etwas niedrigeren Felder gut?
- Endlos-Zeichen auf der Waffe lesbar?

Aufnahmen: `node scripts/menu-screenshots.mjs <label> --shots=home,rules-variant,records,victory`, `node scripts/hud-screenshots.mjs <label> --variant=oneHit --shots=normal`.
