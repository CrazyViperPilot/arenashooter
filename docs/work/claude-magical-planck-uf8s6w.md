# Neue Arena im Grand-Canyon-Stil: CONDOR CANYON

- **Branch:** `claude/magical-planck-uf8s6w`
- **Basis:** `928c0b0`
- **Stand vom:** 2026-12-28
- **Status:** abgeschlossen, nach `main` integriert

## Ziel

Der Eigentümer hat `docs/NEW-ARENA-PROMPT.md` als Auftrag erteilt: Schauplatz Grand Canyon, Spielgefühl Höhe und Tempo, 6 bis 10 Bots, mit Freigabe für `main` per Fast-Forward. Fertig ist die Arbeit, wenn CONDOR CANYON (`canyon`) als zehnte Arena in Menü, Ton, Übersetzungen, Bots und allen Prüfungen steht und die Budgets einhält. Spiellogik, Balance, die anderen Arenen und die Kampagne bleiben unverändert.

## Beanspruchte Dateien

- neu: `src/maps/canyon.ts`, `src/maps/builders/canyon*.ts`, `src/audio/synth/canyon.ts`, `tests/maps/canyon*`, `docs/condor-canyon/`, `public/previews/canyon.jpg`
- `src/ui/menu/arenaInfo.ts`, `src/i18n/{de,pl}.ts`, `src/render/{Sky,environment,JumpPadViews}.ts`, `src/config/botNames.ts`, `src/audio/{Ambience,acoustics,arenaSounds,mix}.ts`, `src/audio/synth/recipes.ts`, `src/app/AppAudio.ts`

## Änderungen an gemeinsam genutzten Dateien

- Nur additive Einträge für die neue Arena: `src/core/types.ts`, `src/maps/registry.ts`, `src/render/{themes,materials}.ts`, `src/maps/builders/{geometry,bake,steelwork}.ts`, Kartenlisten in `scripts/` und Tests.
- `src/maps/builders/caravanSkin.ts`: `Skin` nimmt optional eine eigene Sonnenrichtung (`key`), Standard wie bisher.
- `src/render/materials.ts`: Animation `river` (`ANIM_KIND` 20) mit Strömung, Wellen und kreisenden Kondoren. `src/render/Sky.ts`: Zweig `noon`.
- `src/ui/RecordsScreen.ts`: Die Zeilenhöhe richtet sich nach der Zahl der Arenen, sonst lief die zehnte Zeile in den Zurück-Knopf.
- `tests/ai/holdFlight.test.ts`: Neben `caldera` verlangt jetzt auch `canyon` die Flugbahn-Treue. `tests/campaign/campaign.test.ts` nennt `canyon` als zweite Arena ohne Kapitel.

## Ergebnis und Hinweise für andere

Bericht mit Bildern und Messwerten: [`docs/condor-canyon/README.md`](../condor-canyon/README.md). Architektur: §9.14.

- Kein neues Shader-Programm, keine neue Textur.
- Der Bake hält jede Vertexfarbe zwischen 0,3 und 2,5. Dunkle Töne auf `trim` oder `pad` brauchen eine dunklere Slot-Farbe im Theme, kein kleineres Tint.
- Flächen, die unter Fels liegen, müssen mit und ohne `cull` gleich entfallen, sonst meldet der Höhenkarten-Test Löcher (hier: Wasser im Inneren des Felsens).
- Das Menü fasst zehn Arenen je Seite und ist damit voll. Eine elfte braucht eine zweite Seite oder kleinere Karten.

## Prüfungen

Siehe Abschnitt 9 des Berichts.

## Offen

Alles, was nur auf einer Quest 3 prüfbar ist, siehe Abschnitt 10 des Berichts.
