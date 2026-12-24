# Zufällige Powerups

- Branch: `claude/nifty-planck-wl3pke` · Basis: `584ae93` · Datum: 2026-12-24
- Status: in Arbeit

## Ziel
Seltene, zeitlich begrenzte Powerups (doppelter Schaden, unverwundbar, Lebensraub, endlos Munition). Immer höchstens eines in der Arena, an einem zufälligen Munitionsplatz. Nicht dazu: neue Plätze in den Maps, Änderungen an Waffen, Tempo-Boost (Komfort in VR).

## Beanspruchte Dateien
- `src/config/powerups.ts`, `src/sim/powerups.ts`, `src/render/powerModels.ts`, `src/ui/hud/power.ts` (neu), Tests dazu
- `src/config/pickups.ts`, `src/sim/{Actor,damage,pickups,weapons,status}.ts`, `src/ai/{goals,combat,BotBrain}.ts`
- `src/render/{PickupViews,BotViews}.ts`, `src/render/effects/FxDirector.ts`
- `src/audio/GameAudio.ts`, `src/xr/GameHaptics.ts`, `src/ui/{Hud,Announcements,minimap}.ts`, `src/ui/hud/{icons,messages,layout}.ts`, `src/i18n/{de,pl}.ts`

## Änderungen an gemeinsam genutzten Dateien
- `src/core/types.ts`: vier neue `PickupKind`s, `PowerKind`
- `src/sim/World.ts`: Zustand des Powerups, ein Aufruf in `step()`; `src/sim/events.ts`: `powerupEnd`
- `src/debug/debugHook.ts`, `src/app/GameSession.ts`: nur falls nötig, additiv
