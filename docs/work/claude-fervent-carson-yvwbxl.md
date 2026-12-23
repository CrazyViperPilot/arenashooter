# Paket 10: Hauptmenü, Lobby und Präsentation

- Branch: `claude/fervent-carson-yvwbxl` · Basis: `0ea018b` · Datum: 2026-12-23
- Status: in Arbeit

## Ziel
Alles außerhalb des laufenden Matches in der Designsprache des HUD-Pakets („Shear & Notch“): Startbildschirm, Marke, Hauptmenü, Arena-Auswahl, Matchkonfiguration, Einstellungen, VR-Lobby, Ladebildschirm, Pause, Ergebnis. Nicht dazu gehören Spielregeln, Balance, Bots, Arenen und das Ingame-HUD.

## Beanspruchte Dateien
- `src/ui/menu/*` (neu), `src/render/lobby/*` (neu), `src/ui/{MatchSetup,LoadingScreen}.ts` (neu)
- `src/ui/{MainMenu,SettingsMenu,PauseMenu,ResultsScreen,UiManager,DesktopOverlay,widgets,theme}.ts`, `src/render/LobbyView.ts` (geändert)
- `src/ui/hud/type.ts` (ergänzt: Kleinbuchstaben), `src/input/MenuKeys.ts` (neu)
- `index.html`, `src/main.ts` (Startbildschirm), `public/previews/*` (neu, aus dem Spielrenderer)
- `scripts/{arena-previews,menu-screenshots,menu-flow}.mjs` (neu), `docs/menu-lobby/` (neu)
- `tests/ui/*` (Menü-Tests), `tests/render/lobby*.test.ts` (neu)

## Änderungen an gemeinsam genutzten Dateien
- `src/app/App.ts`: Screens, Ladeschritte, Übergänge, Freigabe der Menütexturen im Match
- `src/app/GameSession.ts`: Matchzusammenfassung, vorgebautes `LevelView`
- `src/debug/debugHook.ts`: Menüsteuerung für Aufnahmen
- `src/render/themes.ts`: nur der Eintrag `lobby`
