# Neue Arena im Grand-Canyon-Stil: CONDOR CANYON

- **Branch:** `claude/magical-planck-uf8s6w`
- **Basis:** `928c0b0`
- **Stand vom:** 2026-12-28
- **Status:** in Arbeit

## Ziel

Der Eigentümer hat `docs/NEW-ARENA-PROMPT.md` als Auftrag erteilt: Schauplatz Grand Canyon, Spielgefühl Höhe und Tempo, 6 bis 10 Bots, mit Freigabe für `main` per Fast-Forward. Fertig ist die Arbeit, wenn CONDOR CANYON (`canyon`) als zehnte Arena in Menü, Ton, Übersetzungen, Bots und allen Prüfungen steht und die Budgets einhält. Spiellogik, Balance, die anderen Arenen und die Kampagne bleiben unverändert.

## Beanspruchte Dateien

- neu: `src/maps/canyon.ts`, `src/maps/builders/canyon*.ts`, `src/audio/synth/canyon.ts`, `tests/maps/canyon*`, `docs/condor-canyon/`, `public/previews/canyon.jpg`
- `src/ui/menu/arenaInfo.ts`, `src/i18n/{de,pl}.ts`, `src/render/{Sky,environment,JumpPadViews}.ts`, `src/config/botNames.ts`, `src/audio/{Ambience,acoustics,arenaSounds,mix}.ts`, `src/audio/synth/recipes.ts`, `src/app/AppAudio.ts`

## Änderungen an gemeinsam genutzten Dateien

- Nur additive Einträge für die neue Arena: `src/core/types.ts`, `src/maps/registry.ts`, `src/render/{themes,materials}.ts`, `src/maps/builders/{geometry,bake,steelwork}.ts`, Kartenlisten in `scripts/` und Tests.

## Ergebnis und Hinweise für andere

folgt

## Prüfungen

folgt

## Offen

folgt
