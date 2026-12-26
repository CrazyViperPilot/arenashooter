# HIGHLINE: reichere Grafik

- Branch: `claude/peaceful-euler-pebyjk`, Basis `6b2ba1e`
- Status: fertig, bereit für `main` (Bericht: `docs/highline/README.md`, Abschnitt Grafik)
- Auftrag (2026-12-26): „Es sieht ein bisschen schlicht aus von der Grafik im Vergleich zu den anderen Leveln.“

## Ziel

Der Turm soll neben den acht Arenen bestehen: Sonnenaufgang statt blassem Mittag, Wahrzeichen und Leben in der Stadt, Struktur auf
allen Flächen, eingerichtete Dächer und ein Gerüst am Turm. Weg, Kontrollpunkte, Zeiten und Ziele bleiben, Bestwerte gelten weiter.

## Dateien

- `src/maps/highline.ts` (nur Requisiten in toten Ecken), `src/maps/builders/highline*.ts`, `src/render/course/*`
- Geteilt, nur Einträge von HIGHLINE: `src/render/themes.ts`, `src/render/Sky.ts` (`day`), `src/maps/builders/steelwork.ts` (Farben)
- `scripts/highline-screenshots.mjs`, `public/previews/highline.jpg`, `docs/highline/`

## Unverändert

Die acht Arenen, Bots, Balance, Kampagne, Überleben, Kletterregeln.

## Erkenntnisse

- Requisiten brauchen einen Test gegen den echten Lauf: Ein Beet stand zuerst auf Kontrollpunkt 4, der Pool vor der Treppe.
- Muster `asphalt` wirkt auf großen hellen Flächen wie Tarnfarbe, `ashlar` trägt.
- Stoff, dünne Stangen und Schilder auf einen sauberen Punkt der Textur legen (`plain`), sonst laufen Plattenfugen hindurch.
- `startMatch` übernimmt den letzten Modus: Wer nach dem Klettern eine Arena messen will, muss `mode: 'deathmatch'` mitgeben.
- Im Performance-Profil sind nur noch 150 statische Dreiecke frei.
