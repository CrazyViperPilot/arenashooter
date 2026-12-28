# Neue Arena FROST MERIDIAN

- **Branch:** `claude/nifty-meitner-yitg3v`
- **Basis:** `8b7a107`
- **Stand vom:** 2026-12-28
- **Status:** in Arbeit

## Ziel

Der Eigentümer möchte eine neue, eigenständige Arena, angeregt durch Beschreibungen klassischer Arena-Shooter-Level, direkt nach `main`. Fertig ist sie, wenn FROST MERIDIAN (Polarsternwarte auf einem Berggipfel unter Nordlichtern) als neunte Arena in Menü, Ton, Übersetzungen, Bots und allen Prüfungen steht und die Budgets einhält.

## Beanspruchte Dateien

- neu: `src/maps/meridian.ts`, `src/maps/builders/meridian*.ts`, `src/audio/synth/meridian.ts`, `tests/maps/meridian*`, `docs/frost-meridian/`, `public/previews/meridian.jpg`
- `src/ui/ArenaSelect.ts` (Raster für neun Arenen), `src/ui/menu/arenaInfo.ts`, `src/i18n/{de,pl}.ts`
- `src/render/{Sky,environment,JumpPadViews}.ts`, `src/config/botNames.ts`, `src/audio/{Ambience,acoustics,arenaSounds,mix}.ts`, `src/audio/synth/recipes.ts`, `src/app/AppAudio.ts`

## Änderungen an gemeinsam genutzten Dateien

Nur additive Einträge für die neue Arena: `src/core/types.ts`, `src/maps/registry.ts`, `src/render/{themes,materials}.ts`, `src/maps/builders/{geometry,bake,steelwork}.ts`, Kartenlisten in `scripts/` und Tests.

## Ergebnis

## Prüfungen

## Offen
