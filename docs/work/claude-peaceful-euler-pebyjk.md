# Überlebensmodus

- Branch: `claude/peaceful-euler-pebyjk` · Basis: `898ca51` · Datum: 2026-12-24
- Status: bereit zur Integration

## Ziel
Neuer Spielmodus: ein Spieler gegen Wellen von Bots, in allen acht Arenen, Desktop und VR. Mit Leben, Sonderwellen, eigenem Ende, eigenen Bestwerten und Texten in drei Sprachen. Deathmatch und seine Balance bleiben bitgleich.

## Geänderte Dateien
- neu: `src/config/{survival,survivalRecords}.ts`, `src/sim/{survival,waveSpawns}.ts`, `src/ai/pressure.ts`, `src/ui/{EnemyLocator,SurvivalResults}.ts`, `src/ui/hud/survival.ts`, Tests dazu, `scripts/survival-{screenshots,perf}.mjs`, `docs/survival/`, 24 Ansagen in `public/audio/announcer/`
- `src/config/{match,announcer,announcerLocales}.ts`, `src/sim/{Actor,damage,hitscan,match,pickups,projectiles,spawns,status,tracking,weapons}.ts`, `src/ai/{BotBrain,BotManager,perception}.ts`
- `src/ui/{Announcements,LoadingScreen,MainMenu,MatchRules,MatchSetup,PauseMenu,RecordsScreen,Scoreboard}.ts`, `src/ui/hud/{header,icons,messages,model,vitals,wrist}.ts`, `src/ui/menu/tips.ts`, `src/i18n/{de,pl}.ts`, `src/audio/{Announcer,GameAudio}.ts`, `src/render/{BotViews,PowerAura}.ts`, `src/xr/GameHaptics.ts`, `scripts/menu-flow.mjs`

## Änderungen an gemeinsam genutzten Dateien
- `src/app/App.ts`: Parameter, Buch der Läufe, Ende eines Laufs, Pause; `src/app/GameSession.ts`: zehn Bots im Überlebensmodus, `runResult`, `endScreen`, Pfeil zum letzten Gegner
- `src/debug/{debugHook,params}.ts`: `?mode=survival`, `?lives=`, `__game.nextWave(n)`, `__game.survival()`
- `src/sim/World.ts`: `survival`, ein Aufruf in `step()`; `src/sim/events.ts`: `waveStart`, `waveClear`, `lastEnemy`, `lifeLost`

## Ergebnis und Hinweise für andere
- Bericht: `docs/survival/README.md`, Technik: `ARCHITECTURE.md` §4.9b und §8.3.
- `world.survival` ist im Deathmatch `null`. Wer Teams braucht: `hostile(world, a, b)` ist die einzige Stelle, die entscheidet, wer wem schadet.
- `Actor.trait`, `maxHealth` und `scale` gelten je Leben. Lebenswerte nie gegen `MAX_HEALTH` rechnen, sondern gegen `actor.maxHealth`, Trefferradius über `actor.hitRadius`.
- `respawnAt === Infinity` heißt: kommt nicht wieder. Die Anzeige zählt dann nicht.
- Kein neues Shader-Programm, höchstens ein Draw Call mehr (Pfeil oder Marke). Budgets der Arenen unberührt.
- `tests/balance/fingerprint.test.ts` (`FINGERPRINT=1`) belegt ein unverändertes Deathmatch: in beiden Checkouts laufen lassen und die Ausgabe vergleichen.
- Stolperfalle: Bots zogen sich auf VOID SPIRE an Sprungpads fest, weil niemand sie dort abschießt. Im Überlebensmodus halten sie deshalb in jeder Arena die Flugbahn (`inFlight`).

## Prüfungen
typecheck, `npm test` (1543 bestanden, 20 übersprungen), build, smoke, `smoke -- --firefight --perf`, `test:lighting`, Menü-Durchlauf (Maus, Tastatur, simuliertes XR), Lecktest, Audio-Lebenslauf, Balance-Sweep (3/3), Dauerlauf (16 × 30 min), Deathmatch-Vergleich (96/96 gleich) → alle bestanden. Spielcode auf `aa06463`.

## Offen
- Quest 3: siehe Bericht.
