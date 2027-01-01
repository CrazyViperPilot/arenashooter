# ArenaShooter

Private hobby project, just for me: a fast single-player VR arena shooter (deathmatch against bots) for the Meta Quest 3. It is a WebXR app (three.js, Vite, TypeScript) that runs in the Quest Browser, with a mouse and keyboard fallback on the desktop for development and tests. No multiplayer, no store release.

- 11 arenas: SLAGWORKS, CRYO REACTOR, VOID SPIRE, GALE TEMPLE, RAIN DISTRICT, SUNKEN ARCHIVE, LAST CARAVAN, DEEP CALDERA, FROST MERIDIAN, CONDOR CANYON, SPELLWICK HALL (plus a greybox `proto` map, debug only).
- 5 weapons: Pulse Rifle, Breacher Shotgun, Ion Plasma Gun, Hammerhead Rocket Launcher, Lancer Railgun.
- 1 to 10 bots, 4 difficulties (Easy, Medium, Hard, Nightmare), frag limit and/or time limit, rematch.
- Pickups with respawn timers, jump pads, multi-level maps.
- Match variants: classic, one hit (railgun only), rockets only, moon jump (half gravity), power rush.
- Best values per arena, difficulty and variant, kept in the browser.
- Random power-ups, at most one at a time: double damage, invulnerable, life drain, endless ammo.

Status: everything is implemented and passes the desktop tests, but nothing has been tried on a real Quest 3 yet. All "feel" values (aim offset, haptics, loudness, vignette) are guesses until then. See `docs/HANDOFF.md` for the current state and open work.

## Controls

Right-handed is the default. Left-handed mirrors every hand (setting "dominant hand", also switchable from the pause menu).

| Action | Quest (right-handed) | Quest (left-handed) | Desktop |
|---|---|---|---|
| Move | left stick | right stick | W A S D |
| Turn (snap or smooth) | right stick left / right | left stick left / right | mouse |
| Look up / down | head | head | mouse |
| Next / previous weapon | right stick flick up / down | left stick flick up / down | mouse wheel |
| Fire | right trigger | left trigger | left mouse button |
| Jump | A (or left trigger / right grip in Controls) | X (or right trigger / left grip) | Space |
| Weapon wheel (hold, pick with the stick, release to select) | B | Y | keys 1 to 5 |
| Quick-switch to last weapon | right grip (A when jump is right grip) | left grip (X when jump is left grip) | Q |
| Reload | left grip | right grip | R |
| Scoreboard (hold) | X | A | Tab |
| Pause menu | Y | B | Esc |
| Respawn when dead | fire | fire | left mouse button |
| Menus | point and pull the trigger | same | mouse, or arrow keys (W A S D) and Enter |

The Meta button and the left menu button belong to the system and are not used. Hand tracking is not supported; without controllers the game shows a "use your controllers" notice.

## Language

English, German and Polish, texts and announcer. The first start follows the browser. To switch, press a flag: on the title screen, at the top of every menu, in the pause menu, or beside the buttons of the results. The flags carry the languages' own names, so you find the way back out of a language you cannot read. Also in the settings under Accessibility.

## Comfort options

All in the settings menu (main menu or pause menu) in six groups: Graphics, Audio, Controls, VR Comfort, Gameplay, Accessibility. Saved in the browser (`localStorage`):

| Setting | Options (default) |
|---|---|
| Dominant hand | right, left (right) |
| Jump button (VR) | A button, left trigger, right grip — mirrored left-handed (A button) |
| Turn mode | snap, smooth (snap) |
| Snap angle | 30, 45, 60, 90 degrees (45) |
| Snap blink (brief edge darkening on snap turns) | on, off (on) |
| Turn speed (smooth turning, and turning with the gaze) | 60 to 180 degrees/s (120) |
| Move direction (VR) | turn stick; gaze (run where you look, and the game turns you there while you push forward: for playing seated or without turning around; really turning around works too); gaze, no turn (turn stick) |
| Comfort vignette | off, low, medium, high (medium) |
| Seated mode, height offset, height calibration | off, -0.5 to +1.0 m (off, 0) |
| Knockback on the player | full, reduced, off (reduced) |
| Move speed (per match) | comfort 3.5, standard 5.0, fast 6.5 m/s (standard) |
| Reticle | on, on + beam (no beam yet), off (on) |
| Reticle shape | per weapon, dot (per weapon) |
| HUD size, HUD contrast | 80 to 130 %, standard or high (100 %, standard) |
| Reduce motion in HUD, menus and lobby | on, off (off) |
| Auto-switch on pickup | never, better, always (better) |
| Haptics | 0 to 1 (1) |
| Christmas mode | on, off (off): Santa hats for the bots, snowballs from every weapon, Christmas songs (volume: ambience) |
| Bot colours | standard, colour-blind palette (standard) |
| Subtitles for announcer lines | on, off (on) |
| Quality | performance, balanced, quality (balanced) |
| Refresh rate | 72, 90 Hz (72) |
| Volumes | master 0.8, effects 1, announcer 1, ambience 0.5 |
| Mouse sensitivity, invert Y (desktop) | 0.1 to 5, off (1, off) |
| Stats panel | on, off (off) |

No head bob, no camera shake in VR, no forced camera motion: death and respawn use fades only. Quality, refresh rate, the colour-blind palette and the looks of the Christmas mode apply at the next match or the next Enter VR.

## Run it

Needs Node 22.

```bash
npm ci
npm run dev
```

`npm run dev` starts Vite with `--host` over HTTPS (self-signed certificate via `@vitejs/plugin-basic-ssl`, port 5173). WebXR needs a secure context, which is why it is HTTPS even on the LAN.

- On the desktop: open `https://localhost:5173`, accept the certificate warning, click "Play on desktop".
- On the Quest: same Wi-Fi as the PC, open `https://<PC-LAN-IP>:5173` in the Quest Browser, accept the certificate warning once, press "Enter VR". Use the address Vite prints under "Network".
- Over USB (developer mode): `adb reverse tcp:5173 tcp:5173`, then `https://localhost:5173` on the Quest. `HTTPS=0 npm run dev` serves plain HTTP; `http://localhost` is still a secure context through the reverse tunnel.
- Remote debugging with the Quest connected by USB: `chrome://inspect/#devices` on the PC.
- Deployed version: https://crazyviperpilot.github.io/arenashooter/ (opens on the Quest as well).

## Deploy

`.github/workflows/static.yml` runs typecheck, tests and the Vite build on every push to `main` (it can also be started by hand from the Actions tab) and publishes `dist/` to GitHub Pages. Repo setting: Settings, Pages, Source "GitHub Actions". The build uses relative asset paths (`base: './'`), so the Pages sub-path works.

## npm scripts

| Script | What it does |
|---|---|
| `npm run dev` | Vite dev server, HTTPS, `--host` (LAN) |
| `npm run build` | `tsc --noEmit` and `vite build` into `dist/` |
| `npm run preview` | serve `dist/` (plain HTTP, `--host`) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest (simulation, AI, maps, input, audio DSP, settings, balance; slow soak and sweep tests are gated by env vars) |
| `npm run smoke` | headless Chromium on a preview build: 90 s per arena with bots, asserts draw calls, constant shader program count, no leaks, no page errors. Options: `-- --firefight`, `-- --perf` |
| `npm run screenshots` | headless per-arena PNGs into `test-results/screenshots/` |
| `npm run gen:announcer` | regenerate the announcer clips (needs `espeak-ng` and `ffmpeg` with libopus; `-- --force` overwrites existing clips) |

Smoke and screenshots need Playwright and Chromium (pre-installed in the cloud container; the scripts look in `NODE_PATH=/opt/node22/lib/node_modules`). Only one `vite preview` per project can run at a time.

Long tests, only on request:

```bash
BALANCE_SWEEP=1 npx vitest run tests/balance/sweep.test.ts --disableConsoleIntercept
SOAK=1 NODE_OPTIONS=--expose-gc npx vitest run tests/balance/soak.test.ts --disableConsoleIntercept
```

## Project layout

```
src/
  main.ts          bootstrap (App, URL params, debug hook)
  app/             App (state machine, frame loop), GameSession (one match), AppAudio, player command builder
  core/            shared types, fixed-step loop, event bus, pools, seeded RNG, math
  config/          constants, weapons, pickups, difficulty, match config, settings, bot names, announcer lines
  sim/             deterministic 60 Hz simulation: World, movement, collision, weapons, projectiles, pickups, match rules
  ai/              nav graph, A*, bot brain, perception, aim, combat
  maps/            map data (foundry, reactor, spire, proto), helpers, collider / geometry / bake builders, validation
  render/          renderer, materials, themes, level / bot / pickup views, effects, viewmodels
  xr/              XR session, player rig, XR input, comfort vignette, fader, haptics
  input/           input actions, desktop input, bindings, stick helpers
  ui/              canvas-texture panels: menus, HUD, weapon wheel, kill feed, scoreboard, results
  audio/           WebAudio engine, synthesized SFX, ambience, announcer
  debug/           URL params, stats panel, debug draw, window.__game hook
scripts/           smoke, screenshots, announcer generation
public/audio/announcer/   generated announcer clips (Ogg Opus)
tests/             Vitest, mirrors src/
docs/              HANDOFF.md (state and open work), INTEGRATION_NOTES.md (per-task change log)
ARCHITECTURE.md    design, budgets, interfaces (reflects the code as of 2026-12-20)
TASKS.md           implementation plan, review notes, backlog
```

`src/sim` and `src/ai` stay deterministic: no `Math.random`, `Date`, `performance`, DOM (`tests/architecture.test.ts` enforces it).

## Debug URL parameters

Append to the URL, for example `/?debug=1&map=spire`. Parsed in `src/debug/params.ts`.

| Parameter | Effect |
|---|---|
| `autotest=1` | skip the menu and start a match directly, muted, spectating with bots (used by smoke) |
| `player=1` | with `autotest`: keep the player actor instead of spectating |
| `map=<proto\|foundry\|reactor\|spire>` | map (default of the menu and of the direct start) |
| `bots=<n>` | bot count |
| `difficulty=<easy\|medium\|hard\|nightmare>` | bot difficulty |
| `seed=<n>` | match seed (matches are deterministic per seed) |
| `dummies=<n>` | target dummies (proto map only) |
| `lang=<en\|de\|pl>` | language at the start |
| `mute=1` | master volume 0 (audio code still runs) |
| `stats=1` | performance stats panel |
| `perf=1` | developer view for headset tests: frame times with percentiles, load per eye, one record per match to save as JSON ([test plan](docs/final-graphics-audit/QUEST-TEST.md)). Same as Settings → Show stats |
| `nav=1` | draw the bot navigation graph |
| `god=1` | god mode for the player |
| `debug=1` | show the proto map in the menu, collider wireframes, key F spawns every effect, key G plays every sound |

`window.__game` (see `src/debug/debugHook.ts`) exposes `startMatch`, `step`, `runSmoke`, `runFirefight` and more for the scripts.

## Credits

Everything is original and generated in code: level geometry, textures, bot and weapon models, effects, and all sound effects and ambience (synthesized with WebAudio DSP at load time). The announcer clips are generated offline with `espeak-ng` and `ffmpeg` via `npm run gen:announcer` and committed under `public/audio/announcer/`. The only runtime dependency is three.js. No third-party assets.
