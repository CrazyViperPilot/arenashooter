# Fünfte Arena: RAIN DISTRICT

- Branch: `claude/relaxed-brown-mdtn66` · Basis: `ded5ce8` · Datum: 2026-12-23
- Status: bereit zur Integration

## Ziel
Neue Arena RAIN DISTRICT (id und theme `district`): nächtliches Stadtviertel über den Wolken mit Straßenkreuzung, Unterführung, vier Häusern und vier Dächern. Mit Grafik, Licht, Ambience, Bot-Paletten, Menü, Tests, Skripten und Bericht. Nicht Teil: Änderungen an bestehenden Arenen, Waffenwerten oder Spiellogik, Integration in `main`.

## Beanspruchte Dateien
- neu: `src/maps/district.ts`, `src/maps/builders/district*.ts`, `tests/maps/district*.ts`, `docs/rain-district/`
- geändert (jeweils nur die Einträge für `district`): `src/maps/registry.ts`, `src/maps/helpers.ts`, `src/config/botNames.ts`, `src/render/JumpPadViews.ts`, `src/render/effects/impactMaterial.ts`, `src/render/Sky.ts`, `src/audio/Ambience.ts`, `src/audio/synth/recipes.ts`, `src/app/AppAudio.ts`, Arenalisten in `tests/` und `scripts/`
- `src/ui/MainMenu.ts`: Eintrag für `district`, Arenakarten in zwei Reihen zu drei
- Doku: `ARCHITECTURE.md`, `docs/HANDOFF.md`, `TASKS.md`, `README.md`, `AGENTS.md` (Tabellenzeile, Arenazahl)

## Änderungen an gemeinsam genutzten Dateien
Geometrie und Bake der vier alten Arenen bleiben gleich.
- `src/core/types.ts`, `src/render/themes.ts`, `src/maps/builders/{geometry,steelwork}.ts`: neue Einträge. `geometry.ts` lässt für `district` die Standardsockel weg
- `src/maps/builders/bake.ts`: `district` in der Liste der Arenen mit gemalten Vertexfarben
- `src/render/materials.ts`: Bewegungsart `neon` im vorhandenen Leuchtprogramm
- `src/render/Sky.ts`, `src/render/environment.ts`: optionales Feld `city` für die ferne Skyline im vorhandenen Himmel-Shader
- `src/render/textures.ts`: Muster `asphalt`. Reliefs desselben Musters teilen sich jetzt ihre Pixel zwischen den beiden Kachelgrößen (spart 1,4 MB, Bild unverändert)
- `scripts/{smoke,lighting-*}.mjs`: Arenaliste, Kameras

## Grundriss
Außenmaß 44 × 44 m, 180° symmetrisch. Zwei Straßen von 9 m Breite kreuzen sich, vier Häuser von 12 × 12 m, dahinter ringsum Gassen von 5 m.

| Ebene | Höhe | Inhalt |
|---|---|---|
| Unterführung | −3,2 m | Ost-West unter der Kreuzung, zwei Rampen, kleine Halle in der Mitte |
| Straße | 0 m | Kreuzung, vier Straßenzüge, Ringgasse, Lieferwagen, vier Marktstände |
| Räume | +4 m | je Haus ein Raum mit Innentreppe, Gassentür, zwei Stegen, Balkon und Fenstern |
| Dächer | +7,5 m | je Haus ein Dach, Stege über Nord- und Südstraße, Schwebebahn-Wagen als Brücke mit Mega Health |

Aufstieg ohne Pad: vier Innentreppen und vier Feuerleitern (0 → 4 → 7,5). Vier Pads: zwei von der Straße auf den Wagen, zwei aus der Gasse auf ein Dach.

## Ergebnis und Hinweise für andere
- **Dreiecke:** 54.706 / 33.026 bei einem Ziel von 55.000 / 35.000. Die Aufteilung nach Bereichen steht im Bericht, §7.
- **Texturen:** Der Test für die Texturen aller Arenen liegt bei 15,90 von 16,00 MB. Eine weitere Textur passt nur, wenn eine andere weicht.
- **Bodenraster:** Eine Zelle verschwindet, wenn ihre fünf Prüfpunkte unter einem Körper liegen. Schließt der Körper knapp vor dem Zellrand ab, fehlt ein Streifen Boden. Der Test „keeps every visible top surface“ findet das. Abhilfe ist ein anderes `cell`.
- **Drops:** Unter einer markierten Kante darf nichts stehen. Ein Marktstand im Landefeld hielt Bots fest.
- **Engstellen:** Bots schneiden Ecken bis 0,6 m vor dem Wegknoten. Türen neben Treppen, Geländerlücken und Gegenstände am Laufweg brauchen so viel Luft. Der Soak braucht viele Seeds, um das zu finden: Vier Stellen zeigten sich nur in einzelnen von vielen 30-Minuten-Läufen.
- **Warten am Sockel:** Neben jeder Waffe braucht es ein zweites lohnendes Item, siehe ARCHITECTURE §9.7.
- **Leuchtfarben:** Vertexfarben liegen in jedem Slot zwischen 0,3 und 2,5. Dunkle Leuchtflächen brauchen deshalb einen eigenen Slot mit dunkler Grundfarbe.

## Prüfungen
Siehe `docs/rain-district/README.md`.

---

# Folgeauftrag: bis zu zehn Bots

- Branch: `claude/relaxed-brown-mdtn66` · Basis: `51949e2` · Datum: 2026-12-23
- Status: bereit zur Integration

## Ziel
Der Eigentümer möchte bis zu zehn statt sieben Bots, in allen Arenen. Standard bleibt vier. Empfehlung auf der Menükarte nur für RAIN DISTRICT und GALE TEMPLE anheben. Nicht Teil: Waffenwerte, KI-Verhalten, Items, Kollision. Der Eigentümer hat die Integration in `main` beauftragt.

## Beanspruchte Dateien
- `src/config/{constants,match,botNames}.ts`, `src/render/BotViews.ts` (Streifenmuster), `src/maps/{foundry,reactor,spire,temple,district,validate}.ts` (nur Spawns und Empfehlung), `src/ui/MainMenu.ts` (eine Zeile: Obergrenze)
- `scripts/{smoke,lighting-budget}.mjs` (nur Botzahl), zugehörige Tests, betroffene Doku-Zeilen

## Hinweis für `claude/modest-faraday-l1pttw` (SUNKEN ARCHIVE)
Nach dem Merge braucht `archive` zwei weitere Bot-Farben je Palette (jetzt zehn) und mindestens zwölf Spawns. Typecheck und Tests melden beides.

## Ergebnis und Hinweise für andere
- `MAX_BOTS = 10` in `config/constants.ts`, `MAX_ACTORS` folgt daraus. Der Standard bleibt vier Bots. Empfehlung auf der Karte: GALE TEMPLE und RAIN DISTRICT 5–10, die drei offenen Arenen unverändert.
- Jede Arena hat ein neues, um 180° gedrehtes Startpaar, also zwölf Startpunkte: SLAGWORKS (18 / 0 / −5), CRYO REACTOR (5 / 0 / −20), VOID SPIRE (7 / 3 / 10), GALE TEMPLE (20 / 4,5 / −12), RAIN DISTRICT (2 / 0 / −8,5). `validateMap` verlangt jetzt `MAX_ACTORS + 1`. Kollision, Items und Geometrie sind unverändert, die Navigation erhält je Startpunkt höchstens einen Knoten mehr.
- VOID SPIRE: Der Platz neben der leichten Rüstung ist der einzige, der alle Regeln einhält, ohne ein Item zu verschieben.
- GALE TEMPLE: Die Blickrichtung (35° neben der Mitte) bestimmt, wie oft Bots die Ring-Aufwinde nehmen. Gemessen über 32 Matches: seltenster Ring-Aufwind 39 statt 26 Starts.
- Zwei Namen (Ferrule, Tarn), je Palette zwei Farben, zwei Streifenmuster. Beim Durchsehen getauscht: zwei Grüntöne in RAIN DISTRICT, ein fast schwarzer Bot in CRYO REACTOR (farbenblind).
- KI-Budgets pro Tick sind unverändert, sie reichen für zehn Nightmare-Bots.

## Prüfungen
- `npm run typecheck`, `npm run build`, `npm test`: 982 bestanden, 13 übersprungen
- Balance-Sweep: 3 bestanden
- Soak mit zehn Bots: 60 Läufe zu 1200 s ohne festhängenden Bot, dazu 1800-s-Läufe je Arena. Mit sieben Bots schlägt ein Lauf an (RAIN DISTRICT, Seed 1, verkettet): Ein kämpfender Bot bleibt 4,52 s im Umkreis von 1 m, Grenze 4,5 s (HANDOFF §4.1, Fall 2).
- `npm run smoke -- --firefight --perf` und `npm run test:lighting` mit zehn Bots: bestanden
- Bilder angesehen: alle zehn Farben je Arena und Palette, erster Blick aller neuen Startpunkte, Menü, Punktetafel mit elf Zeilen

## Offen
- Bildrate mit zehn Bots auf der Quest 3
- Bekannter Rundungsfehler in `sim/damage.ts` (Leben kurz über 200) trat in einem Soak-Lauf auf, bewusst nicht geändert
