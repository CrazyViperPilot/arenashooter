# Sprachen: Englisch, Deutsch, Polnisch

Alle Texte des Spiels und der Ansager in drei Sprachen. Referenz für Vergleiche ist `750af39`. Alle Bilder stammen aus dem Produktionsbuild in Chromium mit Software-Rendering, die VR-Bilder aus einer simulierten XR-Sitzung. **Ein Test auf einer echten Quest 3 fand nicht statt. Weder die polnischen Texte noch die Ansagen hat ein Muttersprachler geprüft.**

![Hauptmenü vorher und jetzt in drei Sprachen](hauptmenue.jpg)

## Sprache wechseln

Ein Klick, ohne ein Wort der aktuellen Sprache zu verstehen: Flagge plus Eigenname (English, Deutsch, Polski). Dieser Schalter wird nie übersetzt.

| Ort | Aussehen |
| --- | --- |
| Titelbild, Hauptmenü, Pause | oben rechts, Flagge und Name |
| Arena-Auswahl, Spielregeln, Optionen | oben rechts, Flagge und Kürzel |
| Ergebnis | neben den Knöpfen, Flagge |
| Optionen › Bedienhilfen, oberste Zeile | zusätzlich als normale Einstellung |

- Der Wechsel wirkt sofort, auch in der Pause eines laufenden Matches, und bleibt gespeichert. „Zurücksetzen“ lässt die Sprache stehen.
- Der erste Start richtet sich nach der Browsersprache, sonst Englisch. Mit `?lang=de` lässt sie sich in der Adresse vorgeben.
- Jede Fläche ist mindestens 64 px groß (85 mm in VR) und mit Maus, Tastatur und Laser erreichbar.

![Menüs auf Polnisch](polnisch.jpg)

## Texte

- Der englische Text ist der Schlüssel, `src/i18n/de.ts` und `pl.ts` sind die Tabellen. Ein fehlender Text ist ein Typfehler.
- Mehrzahl nach den Regeln der Sprache (1 bot, 2 boty, 5 botów), Dezimalkomma, Plätze als „2.“.
- Namen von Arenen, Waffen und Bots bleiben, ebenso Entwickleranzeigen.
- Die selbst gezeichnete Schrift hat jetzt Umlaute, ß und alle polnischen Buchstaben.

![Anzeigen im Match auf Deutsch und Polnisch](match.jpg)

## Ansager

Je 27 Ansagen auf Deutsch und Polnisch, erzeugt wie die englischen mit `espeak-ng` und derselben Filterkette.

| | Dateien | Länge | Größe |
| --- | --- | --- | --- |
| Englisch (unverändert) | 27 | 0,46–1,65 s | 134 KB |
| Deutsch | 27 | 0,47–1,51 s | 135 KB |
| Polnisch | 27 | 0,37–1,85 s | 148 KB |

Die Lautstärken sind gemessen und angeglichen. Geladen ist immer nur die gewählte Sprache.

## Durchläufe

1. **Tests messen jeden Bildschirm:** Zu lange deutsche Texte gekürzt (Arenabeschreibung, Ergebnis, „Sprungpads“). Lange Ergebniswörter wie UNENTSCHIEDEN werden kleiner, damit der Text daneben Platz hat.
2. **Aufnahmen Deutsch:** DEUTSCH stieß im Schalter an den Rand, die Zellen sind jetzt breiter. In Tabelle und Abschussliste stand noch YOU, jetzt DU und TY.
3. **Aufnahmen Polnisch:** In der Arena-Auswahl klebte „5-10 BOTY“ am nächsten Symbol, die Angaben sind neu verteilt.
4. **Aufnahmen im Match:** „2. - 7 HINTER KERF“ las sich wie eine Zahl, jetzt „2. PLATZ, 7 HINTER KERF“.

![VR-Ansicht, simuliert](vr.jpg)

## Prüfungen

Ausgeführt auf `9fd72c2`, das `origin/main` (`750af39`) enthält.

| Befehl | Ergebnis |
| --- | --- |
| `npm run typecheck`, `npm run build` | bestanden |
| `npm test` | 1.293 bestanden, 17 wie bisher übersprungen (vorher 1.247). Bei drei gleichzeitigen Teilläufen liefen zwei Tests (`bake`, `lighting`) in die Zeitgrenze, einzeln und im normalen Lauf bestehen sie |
| `npm run smoke` | bestanden, höchstens 29 Draw Calls, 22 Programme |
| `npm run test:lighting` | bestanden, alle drei Profile: 37 Draw Calls, 77.452 Dreiecke, 33,4 MB, 22 Programme, wie vorher |
| `scripts/menu-flow.mjs` mit `mouse`, `keyboard`, `xr` | bestanden, Sprachwechsel in jedem Menü, nach dem Neuladen gespeichert. Der Heap wächst wie in der Referenz um etwa 0,4 MB je Runde |
| `scripts/audio-lifecycle.mjs` | bestanden |

Menüs: 27 Draw Calls und 26 Texturen, wie vorher. Nicht gelaufen: `smoke -- --firefight --perf` und Balance-Sweep, weil sich weder Rendering noch Spiellogik geändert haben.

## Reproduktion

```bash
npm run build
node scripts/menu-screenshots.mjs <label> --lang=de-DE     # oder pl-PL
node scripts/hud-screenshots.mjs <label> --maps=foundry --settings='{"language":"de"}'
node scripts/menu-flow.mjs --device=mouse                  # auch keyboard, xr: wechselt die Sprache in jedem Menü
node scripts/gen-announcer.mjs --lang=pl --force && node scripts/announcer-gains.mjs --write
```

## Offen

- Polnische Texte und Ansagen von einem Muttersprachler prüfen lassen.
- Auf der Quest 3: Akzente und Flaggen durch die Linsen, Verständlichkeit des Ansagers im Gefecht.
