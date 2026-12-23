# Paket 11: Audio, Atmosphäre, Spielgefühl

- Branch: `claude/friendly-heisenberg-zgpq48` · Basis: `6b3c489` · Datum: 2026-12-23
- Status: bereit zur Integration

## Ziel
Waffenklänge, Treffer- und Explosionsfeedback, räumliches Audio, Arena-Atmosphäre (SLAGWORKS, CRYO REACTOR, VOID SPIRE), Pickups und Bewegung, Announcer, Haptik und Mixing überarbeiten. Nicht dazu gehören: Waffenbalance, Bewegung, KI, Matchregeln, neue Sprachaufnahmen, Grafik.

## Beanspruchte Dateien
- `src/audio/**` (geändert, neue Dateien), `src/config/announcer.ts`
- `src/xr/haptics.ts` (geändert), `src/xr/GameHaptics.ts` (neu)
- `src/app/AppAudio.ts`
- `tests/audio/**`, `tests/xr/gameHaptics.test.ts` (neu)
- `scripts/audio-*.mjs`, `scripts/lib/audio*` (neu), `docs/audio-gamefeel/` (neu)

## Änderungen an gemeinsam genutzten Dateien
- `src/app/GameSession.ts`: `Acoustics` an `GameAudio` übergeben, `GameHaptics` statt `subscribeHaptics`, `clear()` beim Öffnen eines Menüs
- `scripts/lib/fakeXr.mjs`: `__xrDevice.session` lesbar (additiv)
- `src/app/App.ts` und `src/debug/debugHook.ts` waren angemeldet und blieben unverändert

## Ergebnis und Hinweise für andere
Bericht mit Messwerten und Hörproben: [`docs/audio-gamefeel/README.md`](../audio-gamefeel/README.md).

- Pegel stehen nur in `src/audio/mix.ts`. Nach jeder Klangänderung `node scripts/audio-gains.mjs --write`, sonst schlägt `tests/audio/mix.test.ts` an.
- Neuer Klang: Id und Rezept in `synth/recipes.ts`, Ziel in `mix.ts`, Liste in ARCHITECTURE §10.3 und `tests/audio/recipes.test.ts`.
- Neue Arena: Theme in `acoustics.ts: THEME` eintragen, sonst klingt alles nach Metall. Maschinen optional in `arenaSounds.ts`.
- `AudioEngine.setVoiceOver` ruft `AppAudio.update` jedes Bild auf.
- Dauerhafte oder ausblendende Quellen ohne `onended` abräumen: `menu-flow.mjs` zählt Listener in der Lobby.
- Der erste Messwert von `DynamicsCompressorNode.reduction` liegt bei etwa −31 dB und ist kein Pegel. Er pendelt sich in 0,3 s ein.
- Keine Budgets für Dreiecke, Draw Calls, Shader oder Texturen verbraucht.

## Prüfungen
Siehe Bericht §11.

## Offen
Abhören durch einen Menschen, Prüfung auf der Quest 3, neue Sprachaufnahmen, Maschinen für vier weitere Arenen.
