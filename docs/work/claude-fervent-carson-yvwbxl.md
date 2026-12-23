# Paket 10: Hauptmenü, Lobby und Präsentation

- Branch: `claude/fervent-carson-yvwbxl` · Basis: `0ea018b` · Datum: 2026-12-23
- Status: bereit zur Integration

## Ziel
Alles außerhalb des laufenden Matches in der Designsprache des HUD-Pakets („Shear & Notch“): Startbildschirm, Marke, Hauptmenü, Arena-Auswahl, Matchkonfiguration, Einstellungen, VR-Lobby, Ladebildschirm, Pause, Ergebnis. Nicht dazu gehören Spielregeln, Balance, Bots, Arenen und das Ingame-HUD. Bericht: `docs/menu-lobby/README.md`.

## Beanspruchte Dateien
- Menüs: `src/ui/menu/*`, `src/ui/{ArenaSelect,MatchRules,MatchSetup,LoadingScreen}.ts` (neu), `src/ui/{MainMenu,SettingsMenu,PauseMenu,ResultsScreen,UiManager,DesktopOverlay,Panel,widgets,theme}.ts` (geändert)
- Schrift und Symbole: `src/ui/hud/typeLower.ts` (neu), `src/ui/hud/{type,icons}.ts` (ergänzt), `src/ui/hud/wrist.ts` (`setOpacity` steht jetzt in `Panel`)
- Lobby: `src/render/lobby/*` (neu), `src/render/LobbyView.ts` (neu geschrieben)
- Start: `index.html`, `src/main.ts`, `src/app/ControllerNotice.ts`
- Controller: `src/xr/wristBadge.ts` (neu), `src/xr/ControllerModels.ts` (Emblem auf dem Handgelenk-Dock in Menüs)
- Bilder: `public/previews/*` (aus dem Spielrenderer)
- Skripte: `scripts/{arena-previews,menu-screenshots,menu-flow}.mjs` (neu), `scripts/lib/fakeXr.mjs` (Uhr, Tempo und Controller an/aus ergänzt)
- Tests: `tests/ui/{canvasStub,brand.test,menuScreens.test}.ts`, `tests/render/lobby.test.ts`, `tests/xr/wristBadge.test.ts` (neu), `tests/render/controllerModels.test.ts` (ergänzt), `tests/ui/{menus,settingsMenu,hud}.test.ts` (an die neuen Menüs angepasst)

## Änderungen an gemeinsam genutzten Dateien
Sie stecken teils in Commit `3810525`, der wegen der Verzahnung mit den Menüs nicht geteilt ist.
- `src/app/App.ts`: Bildschirme, Ladeschritte, gemeinsame Menüfläche, Tasten für Menüs, HUD hinter Menüs aus
- `src/app/GameSession.ts`: Zusammenfassung fürs Ergebnis, gemeinsame Menüfläche
- `src/debug/debugHook.ts`: `uiPoint`, `uiTracked`, `uiFocus`, `uiRoute`, `getSettings`, `getLoading`
- `src/render/themes.ts`: nur der Eintrag `lobby`
- `scripts/smoke.mjs`: Der Mausklick auf START MATCH fragt seine Position ab (vorher feste Pixel des alten Menüs)

## Ergebnis und Hinweise für andere
- **Neues Menü:** von `MenuScreen` (`ui/menu/kit.ts`) ableiten und die gemeinsame Fläche übergeben. Jeder Bildschirm zeichnet sich beim Einblenden neu. `tests/ui/menuScreens.test.ts` prüft Textbreiten und Erreichbarkeit per Tastatur, neue Bildschirme dort eintragen.
- **Neue Einstellung:** eine Zeile in `SettingsMenu.ts`. Ein Test verlangt, dass jedes Feld von `Settings` genau einmal vorkommt.
- **Neue Arena:** Motto in `arenaInfo.ts`, Kamera in `scripts/arena-previews.mjs`, danach das Skript laufen lassen. Mehr als sieben Arenen brauchen ein anderes Kartenraster.
- **Lobby** nutzt die Materialien der Arenen. Frei wurden zwei Shader-Programme (22 statt 24).
- **Aufnahmen in XR:** Der Canvas ist direkt nach dem Gerätebild zu lesen, sonst ist er schwarz.
- **Lauf mit echtem Laser:** Zielpunkte müssen in den Tracking-Raum umgerechnet werden (`uiTracked`), weil der Rig versetzt steht.
- **Behobener Altfehler:** Desktop-Menüs standen beim Hoch- oder Runtersehen schräg oder außerhalb des Bildes.
- `vitest` nicht in parallele Teile aufspalten: Zwei Tests messen Zeit und werden dann rot (Bake 800,08 ms bei Grenze 800).

## Prüfungen
Auf Commit `52701e5`:
- `npm run typecheck`, `npm run build` → bestanden
- `npm test` → 1.159 bestanden, 17 übersprungen
- `npm run smoke` → PASS, höchstens 29 Draw Calls, 22 Programme
- `npm run test:lighting` → bestanden, 37 Draw Calls, 77.452 Dreiecke, 33,4 MB Texturdaten
- `node scripts/menu-flow.mjs --device=mouse|keyboard|xr` → PASS, je 14 Matches

Auf Commit `c2b4829`: `npm run smoke -- --firefight --perf` → PASS, keine verworfenen Partikel.

## Offen
- Keine Prüfung auf der Quest 3. Liste in `docs/menu-lobby/README.md` und `docs/HANDOFF.md` §4.4.
