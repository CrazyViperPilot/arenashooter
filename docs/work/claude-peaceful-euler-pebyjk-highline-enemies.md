# HIGHLINE: Gegner im Turm

- Branch: `claude/peaceful-euler-pebyjk`, Basis `94273ea`
- Status: in Arbeit
- Auftrag (2026-12-26): „Mach die Gegner jetzt dazu und Push nach main.“ Übernahme in `main` ist damit beauftragt.

## Ziel

Zwei Arten Gegner auf der Strecke, nicht zu schwer: Wachen (Roboter) auf den breiten Dächern, Drohnen neben den schmalen Stellen in
der Luft. Immer schießt nur einer, kein Treffer schiebt über eine Kante, wer ausgeschaltet wird, steht am letzten Kontrollpunkt.
Abschaltbar: Der ruhige Aufstieg, seine Bestzeiten und Geister bleiben, Läufe mit Gegnern haben eigene.

## Dateien

- Neu: `src/maps/highlinePosts.ts`, `src/sim/posts.ts`, `src/render/course/DroneView.ts`, `tests/climb/enemies.test.ts`
- Eigene: `src/{config,sim}/climb.ts`, `src/config/climbRecords.ts`, `src/ui/{ClimbResults,RecordsScreen}.ts`, `src/ui/hud/climb.ts`,
  `scripts/highline-*.mjs`, `docs/highline/`
- Geteilt, klein und additiv: `src/config/match.ts` (Feld `enemies`), `src/sim/{World,damage,match,status,survival,campaign,events}.ts`,
  `src/maps/MapDef.ts`, `src/ai/{BotBrain,BotManager}.ts`, `src/app/{App,GameSession}.ts`, `src/debug/debugHook.ts`,
  `src/audio/GameAudio.ts`, `src/ui/{Hud,MatchSetup,MatchRules,MainMenu,Announcements}.ts`, `src/i18n/{de,pl}.ts`

## Unverändert

Arenen, Deathmatch, Überleben, Kampagne, Weg und Zeiten des Aufstiegs ohne Gegner.
