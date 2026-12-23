# Paket 9: Arena-Shooter-HUD für Desktop und WebXR

- Branch: `claude/awesome-euler-j16vo1` · Basis: `655467c` · Datum: 2026-12-23
- Status: in Arbeit (Abschlussprüfung läuft)

## Ziel
Vollständige visuelle Überarbeitung des Ingame-HUDs: Gesundheit und Rüstung, Waffe und Munition, Waffenwahl, Fadenkreuz und Treffer, Schadensrichtung, Matchinformationen, Meldungen, Killfeed, Scoreboard und Ergebnis, jeweils für Desktop und VR in einer gemeinsamen Designsprache. Nicht Teil: Spielregeln, Balance, Eingabelogik, Lobby- und Pausenmenüs (nur neue Einstellungszeilen).

## Beanspruchte Dateien
- `src/ui/hud/*` (neu): Schrift, Formen, Icons, Farben, Layout, Zustandslogik, Panels
- `src/ui/{Hud,Announcements,KillFeed,Scoreboard,ResultsScreen,WeaponWheel,HitIndicators,theme}.ts` (geändert), `src/ui/Panel.ts` (nur `setDepthTest`)
- `src/render/Reticle.ts`, `src/render/reticleShapes.ts` (neu), `src/render/viewmodels/Viewmodel.ts` (nur die Munitionsanzeige), `src/render/effects/Beams.ts` (eine Zeile: `fog: false`)
- `src/ui/SettingsMenu.ts` (neue Zeilen), `src/xr/Vignette.ts` (Stärke des Schadensblitzes)
- `scripts/hud-screenshots.mjs`, `scripts/hud-uploads.mjs`, `scripts/lib/fakeXr.mjs` (neu), `tests/ui/*`, `tests/render/reticle.test.ts` (neu), `docs/hud-redesign/*` (neu)

## Änderungen an gemeinsam genutzten Dateien
- `src/config/settings.ts`: `hudScale`, `hudContrast`, `reducedMotion`, `reticleStyle` (additiv, mit Standardwerten)
- `src/app/GameSession.ts`: Einbindung, Platzierung und Einstellungen der HUD-Panels
- `src/app/App.ts`: eine Zeile, Ergebnisbildschirm am Monitor näher (1,35 m)
- `src/debug/debugHook.ts` blieb entgegen der Anmeldung unverändert

## Ergebnis und Hinweise für andere
Bericht mit Bildern und Messwerten: [`docs/hud-redesign`](../hud-redesign/README.md).

- **Shader-Programme stehen bei 24 von 24.** Fadenkreuz, Marker, Schadenssicheln und Strahlen teilen sich ein Programm. Dafür brauchen alle vier dieselben Parameter (Vertexfarbe mit Alpha, kein Nebel, `toneMapped: false`, `DoubleSide`, `forceSinglePass`). Wer eines davon ändert, erzeugt das 25. Programm.
- **Neue Meldung:** Text in `Announcements.announcementFor`, Aussehen und Vorrang in `ui/hud/messages.ts: messageMeta`. Nicht an den Zeilen vorbei zeichnen.
- **Neue Waffe:** Silhouette in `ui/hud/icons.ts`, Fadenkreuz in `render/reticleShapes.ts`.
- Panels zeichnen nur bei Änderungen. Zustände kommen aus `*State`-Klassen, deren `sync` und `tick` melden, ob sich das Bild geändert hat.
- Ein `HudStyle` je Match, `GameSession.applySettings` ändert ihn an Ort und Stelle.
- Die Strichschrift kennt A–Z, 0–9 und die Satzzeichen in `ui/hud/type.ts`. Andere Zeichen (Umlaute in Namen) zeichnet sie in der Systemschrift.

## Prüfungen
Vor dem Merge von `main` waren auf `026bc86` alle Prüfungen grün. Die Wiederholung auf dem zusammengeführten Stand `b0de771` läuft noch, ihre Ergebnisse sind hier noch nicht eingetragen.

## Offen
- Alles, was nur auf einer Quest 3 prüfbar ist, siehe Bericht.
- `Settings.reticle = 'dotBeam'` hatte schon vorher keine Wirkung.
