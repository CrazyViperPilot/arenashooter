# Weihnachtsmodus

- Branch: `claude/sleepy-hawking-q4xitq` · Basis: `bce4c4e` · Datum: 2026-12-22
- Status: in Arbeit

## Ziel
Zuschaltbarer Weihnachtsmodus (Einstellung, Standard aus): Bots tragen eine Weihnachtsmütze, alle Waffen verschießen sichtbar Schneebälle, dazu die Weihnachtslieder aus dem Repository Christmas3D des Eigentümers. Nur Darstellung und Musik; Simulation, Balance, Trefferregeln, Arenen, Pickups und Waffensounds bleiben unverändert.

## Beanspruchte Dateien
- `src/audio/{songs,MusicPlayer}.ts`, `src/render/effects/Snow.ts` (neu)
- `src/render/{botArmor,BotViews,ProjectileViews}.ts`, `src/render/effects/FxDirector.ts` (geändert)
- `src/app/AppAudio.ts`, `src/ui/SettingsMenu.ts` (geändert)

## Änderungen an gemeinsam genutzten Dateien
- `src/config/settings.ts`: neues Feld `christmas`
- `src/app/GameSession.ts`: reicht die Einstellung an `BotViews` und `FxDirector` weiter
