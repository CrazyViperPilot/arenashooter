# Neue Arena FROST MERIDIAN

- **Branch:** `claude/nifty-meitner-yitg3v`
- **Basis:** `8b7a107`
- **Stand vom:** 2026-12-28
- **Status:** bereit zur Integration

## Ziel

Der Eigentümer möchte eine neue, eigenständige Arena, angeregt durch Beschreibungen klassischer Arena-Shooter-Level, direkt nach `main`. Fertig ist sie, wenn FROST MERIDIAN (Polarsternwarte auf einem Berggipfel unter Nordlichtern) als neunte Arena in Menü, Ton, Übersetzungen, Bots und allen Prüfungen steht und die Budgets einhält.

## Beanspruchte Dateien

- neu: `src/maps/meridian.ts`, `src/maps/builders/meridian*.ts`, `src/audio/synth/meridian.ts`, `tests/maps/meridian*`, `docs/frost-meridian/`, `public/previews/meridian.jpg`
- `src/ui/ArenaSelect.ts` (Raster für neun Arenen), `src/ui/menu/arenaInfo.ts`, `src/i18n/{de,pl}.ts`
- `src/render/{Sky,environment,JumpPadViews}.ts`, `src/config/botNames.ts`, `src/audio/{Ambience,acoustics,arenaSounds,mix}.ts`, `src/audio/synth/recipes.ts`, `src/app/AppAudio.ts`

## Änderungen an gemeinsam genutzten Dateien

- Nur additive Einträge für die neue Arena: `src/core/types.ts`, `src/maps/registry.ts`, `src/render/{themes,materials}.ts` (Animation `snow`, neue `ANIM_KIND` 18), `src/maps/builders/{geometry,bake,steelwork}.ts`, Kartenlisten in `scripts/` und Tests.
- `src/ui/ArenaSelect.ts`: fünf statt vier Karten je Reihe, Kurztext zweizeilig. Platz für zehn Arenen auf einer Seite.
- `tests/balance/harness.ts` (`ARENAS`): Die neue Arena läuft in allen arenaübergreifenden Tests mit.
- `tests/campaign/campaign.test.ts`: nennt `meridian` ausdrücklich als einzige Arena ohne Kapitel, die Geschichte bleibt bei acht.
- `scripts/{lighting-screenshots,arena-previews,bot-screenshots}.mjs`: übergeben jetzt `powerup`, `scale` und `orb`. Ohne diese Felder fehlten die Bots auf den Aufnahmen aller Arenen.

## Ergebnis und Hinweise für andere

Bericht mit Bildern und Messwerten: [`docs/frost-meridian/README.md`](../frost-meridian/README.md). Architektur: §9.13.

- Kein neues Shader-Programm, keine neue Textur. Der Himmel ist ein Zweig der Kuppel, der Schnee ein Zweig des Glühprogramms.
- Rot scheidet als Akzentfarbe aus, wenn Heavy Armor und rote Bots im Bild sind. Der Theme-Test verlangt außerdem genug Farbabstand zu den Nachbar-Themes.
- Navigation: Links, die eine Innenecke über einem Abgrund knapp schneiden, halten Bots mit Kantenschutz fest. Abhilfe ohne Eingriff in die KI: Rasterknoten dort ausschließen und Wegpunkte setzen.

## Prüfungen

Siehe Abschnitt 9 des Berichts.

## Offen

Alles, was nur auf einer Quest 3 prüfbar ist, siehe Abschnitt 10 des Berichts.
