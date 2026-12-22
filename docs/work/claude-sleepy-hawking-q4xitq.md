# Weihnachtsmodus

- Branch: `claude/sleepy-hawking-q4xitq` · Basis: `bce4c4e` · Datum: 2026-12-22
- Status: integriert in `main` (Code `7911899`)

## Ziel
Zuschaltbarer Weihnachtsmodus (Einstellung, Standard aus): Bots tragen eine Weihnachtsmütze, alle Waffen verschießen sichtbar Schneebälle, dazu die Weihnachtslieder aus dem Repository Christmas3D des Eigentümers. Nur Darstellung und Musik; Simulation, Balance, Trefferregeln, Arenen, Pickups und Waffensounds bleiben unverändert.

## Beanspruchte Dateien
- `src/audio/{songs,MusicPlayer}.ts`, `src/render/effects/Snow.ts` (neu)
- `src/render/{botArmor,BotViews,ProjectileViews}.ts`, `src/render/effects/{FxDirector,MuzzleFlash}.ts` (geändert)
- `src/app/AppAudio.ts`, `src/ui/SettingsMenu.ts` (geändert)

## Änderungen an gemeinsam genutzten Dateien
- `src/config/settings.ts`: neues Feld `christmas`
- `src/app/GameSession.ts`: reicht die Einstellung an `BotViews` und `FxDirector` weiter

## Ergebnis und Hinweise für andere
Siehe [Bericht](../christmas/README.md). `BotViews`, `FxDirector`, `MuzzleFlash` und `ProjectileViews` haben je einen optionalen letzten Parameter, ohne ihn ist alles wie zuvor.

## Prüfungen
Auf `7911899`: `typecheck`, `test`, `build`, `smoke -- --firefight --perf`, `test:lighting` grün. Balance-Sweep und Soak nicht gelaufen, weil Simulation und KI unverändert sind.

## Offen
Quest-3-Prüfung, siehe Bericht.
