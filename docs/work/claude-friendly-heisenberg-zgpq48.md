# Paket 11: Audio, Atmosphäre, Spielgefühl

- Branch: `claude/friendly-heisenberg-zgpq48` · Basis: `6b3c489` · Datum: 2026-12-23
- Status: in Arbeit

## Ziel
Waffenklänge, Treffer- und Explosionsfeedback, räumliches Audio, Arena-Atmosphäre (SLAGWORKS, CRYO REACTOR, VOID SPIRE), Pickups und Bewegung, Announcer, Haptik und Mixing überarbeiten. Nicht dazu gehören: Waffenbalance, Bewegung, KI, Matchregeln, neue Sprachaufnahmen, Grafik.

## Beanspruchte Dateien
- `src/audio/**` (geändert, neue Dateien), `src/config/announcer.ts`
- `src/xr/haptics.ts` (geändert), `src/xr/GameHaptics.ts` (neu)
- `src/app/AppAudio.ts`
- `tests/audio/**`, `tests/xr/haptics*` (neu)
- `scripts/audio-*.mjs` (neu), `docs/audio-gamefeel/` (neu)

## Änderungen an gemeinsam genutzten Dateien
- `src/app/GameSession.ts`, `src/app/App.ts`: nur Verdrahtung von Ton und Haptik
- `src/debug/debugHook.ts`: Zähler für Tonquellen (additiv)
