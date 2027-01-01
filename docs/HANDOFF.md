# ArenaShooter — Handoff (status 2026-12-28)

Private hobby project of the owner: a fast VR arena shooter for **Meta Quest 3**, built as a **WebXR app (three.js + Vite + TypeScript)** for the Quest Browser. No public release, no store, no marketing. Load times of 1–5 s are fine; in-match frame rate (72–90 Hz, no hitches) matters.

Working rules for every agent, including parallel work, are in [`AGENTS.md`](../AGENTS.md); read that first. This file holds the current state, the remaining budgets and the open work. Then read the documents below as your task needs them.

## 1. Where things are

| What | Where | Status |
|---|---|---|
| Architecture (binding design, budgets, interfaces) | `ARCHITECTURE.md` (§2 budgets, §4 interfaces, §9 art direction and arenas, §11 testing) | §6.6–6.7 cover the HUD and the menus, §9.6 the lobby, §9 graphics packages 1–8, GALE TEMPLE (§9.7), RAIN DISTRICT (§9.8), SUNKEN ARCHIVE (§9.9), LAST CARAVAN (§9.10), DEEP CALDERA (§9.11), FROST MERIDIAN (§9.13), CONDOR CANYON (§9.14) and SPELLWICK HALL (§9.15). §2.7 is the historical M5 measurement; current numbers are in §3 below. The code wins on conflicts; audio is §4.17 and §10 (package 11); check the explosion-cap lines against the T5.4 entry in INTEGRATION_NOTES. |
| Implementation plan, milestones, task ownership, review notes | `TASKS.md` | M1–M4 done, M5: T5.1–T5.5 done, T5.R open. Graphics packages 1–10 and package 11 (audio, haptics) done on the desktop. "Playtest notes" holds every review's findings. |
| Actual APIs and deviations per task | `docs/INTEGRATION_NOTES.md` | Per-task change log of M1–M5 (history). New work is logged in `docs/work/`. |
| Work in progress and per-branch notes | `docs/work/` | One note per branch, see its README. |
| Graphics package reports (before / after, measurements, reproduction) | `docs/campaign`, `docs/highline` (climb), `docs/survival`, `docs/languages` (English, German, Polish), `variants-records`, `enemy-redesign`, `enemy-animation`, `lighting-materials`, `slagworks`, `cryo-reactor`, `void-spire`, `arena-polish`, `combat-fx`, `gale-temple`, `rain-district`, `sunken-archive`, `last-caravan`, `deep-caldera`, `frost-meridian`, `condor-canyon`, `spellwick-hall`, `hud-redesign`, `menu-lobby`, `audio-gamefeel`, `final-graphics-audit` | Packages 1–8 in this order, then arenas 4 to 11, then package 9 (HUD), 10 (menus, lobby, loading screen), 11 (audio and haptics, with listening samples) and 12 (final audit, gallery, headset test plan). |
| This handoff | `docs/HANDOFF.md` | — |

Code layout (details in ARCHITECTURE §3): `src/sim` (deterministic 60 Hz simulation, no DOM/random/time), `src/ai` (nav graph, A*, bot brains), `src/maps` (11 arenas, the climb course and proto, builders, bake), `src/render` (renderer, level/bot/pickup views, effects, viewmodels), `src/xr`, `src/input`, `src/ui` (canvas-texture panels), `src/audio` (WebAudio engine, synthesized SFX, announcer), `src/app` (App, GameSession, AppAudio), `src/debug` (`window.__game` hook used by smoke/screenshot scripts), `src/config` (weapons, pickups, difficulty, settings, bot names/colours, announcer lines).

Arenas: SLAGWORKS (`foundry`), CRYO REACTOR (`reactor`), VOID SPIRE (`spire`), GALE TEMPLE (`temple`), RAIN DISTRICT (`district`), SUNKEN ARCHIVE (`archive`), LAST CARAVAN (`caravan`), DEEP CALDERA (`caldera`), FROST MERIDIAN (`meridian`), CONDOR CANYON (`canyon`), SPELLWICK HALL (`academy`); the climb has HIGHLINE (`highline`); `proto` is a test map (debug only).

## 2. How to build, test and deploy

```bash
npm ci
npm run typecheck && npm test && npm run build
npm run smoke                       # headless Chromium, 90 s per arena with bots; asserts draw calls, programs constant (≤ 24), no leaks, no page errors
npm run smoke -- --firefight --perf # 8 shooters + perf scenario, more than 10 min in the cloud container: run it in the background
npm run screenshots                 # 14 PNGs → test-results/screenshots/
node scripts/hud-screenshots.mjs <label>   # every HUD state in all arenas, desktop and simulated XR (options in the file)
node scripts/hud-uploads.mjs        # canvas texture uploads of the HUD in a scripted match
node scripts/menu-screenshots.mjs <label>  # every state of menus, lobby and loading screen, desktop and simulated XR (options in the file, --lang=de-DE|pl-PL)
node scripts/menu-flow.mjs --device=mouse  # also keyboard, xr: full menu / match rounds with real input events, fails on a leak (about 1 min each)
node scripts/survival-screenshots.mjs <label>  # every state of the survival mode, desktop and simulated XR (options in the file)
node scripts/survival-perf.mjs      # wave starts, draw calls and constant programs per arena (build first, about 2 min; --maps=foundry,spire)
node scripts/highline-screenshots.mjs <label>  # HIGHLINE from fixed places, menus, flight, end, desktop and simulated XR (options in the file)
node scripts/highline-perf.mjs      # budgets of HIGHLINE at every checkpoint, all presets (build first, about 1 min)
node scripts/audio-record.mjs <label>      # records and measures weapons, hits, arenas and matches with 7 bots offline (--root=<other checkout> for a comparison)
node scripts/announcer-gains.mjs    # after new announcer clips: level trims per language (--write)
node scripts/audio-gains.mjs        # after changing a sound: recipe gains from the loudness plan in src/audio/mix.ts (--write)
node scripts/audio-lifecycle.mjs    # match starts, pause, suspended context, simulated VR sessions, controller pulses (build first)
node scripts/arena-previews.mjs     # menu pictures of the arenas → public/previews; run it after an arena changed its looks
node scripts/final-audit/leaks.mjs         # 24 switches lobby / arenas / presets, fails on any WebGL, listener, audio or DOM leak (1 min, build first)
node scripts/final-audit/coplanar.mjs      # faces that flicker because they share a plane, per arena and preset (no build needed)
node scripts/final-audit/capture.mjs <label>  # about 70 fixed views per arena; compare.py ranks the differences of two runs
node scripts/final-audit/perf.mjs <label>  # GL calls, overdraw, stereo counts; --mode=time compares two builds on an idle machine only
npm run dev                         # https dev server with --host (open on the Quest via LAN IP)
```

- Playwright/Chromium are pre-installed in the cloud container; scripts find Playwright via `NODE_PATH=/opt/node22/lib/node_modules`. `vite preview` refuses a second instance for the same project — stop your own leftover previews before smoke/screenshots. If port 4173 or 4195 is held by someone else's server, the script talks to that build, so check that the port is free first.
- Balance sweep (slow, gated): `BALANCE_SWEEP=1 npx vitest run tests/balance/sweep.test.ts --disableConsoleIntercept`.
- Survival runs (gated, about 1 min per difficulty): `SURVIVAL_SWEEP=easy SURVIVOR=medium SURVIVAL_SEEDS=3 npx vitest run tests/survival/sweep.test.ts --disableConsoleIntercept`. Campaign: `CAMPAIGN_SWEEP=medium SURVIVOR=hard npx vitest run tests/campaign/sweep.test.ts --disableConsoleIntercept` (`CAMPAIGN_SEEDS`, `CAMPAIGN_CHAPTERS`). Unchanged deathmatch: `FINGERPRINT=1 npx vitest run tests/balance/fingerprint.test.ts --disableConsoleIntercept` in both checkouts, the output must be equal.
- Long soak (slow, gated, 18 x 1800 s: every arena continuous and chained): `SOAK=1 NODE_OPTIONS=--expose-gc npx vitest run tests/balance/soak.test.ts --disableConsoleIntercept` (env `SOAK_VARIANT`, default classic; `SOAK_SECONDS`, default 1800 per arena; `SOAK_SEED`; `SOAK_BOTS`, default 7, at most 10). The short soak always runs in `npm test`. Last run 2026-12-22, seeds 1-48: 285 of 288 runs clean (273 before the fixes for finished paths, barred walk links and drop links onto jump pads), see §4.1 for the rest (three old arenas). GALE TEMPLE, 2026-12-22: 32 extra runs of 1800 s on Hard and Nightmare, none pinned. RAIN DISTRICT, 2026-12-23: 40 runs on Nightmare (20 seeds between 1 and 69), none pinned. Ten bots, 2026-12-23: 60 runs of 1200 s (seeds 1–12, every arena), none pinned. LAST CARAVAN, 2026-12-23: 40 runs of 1800 s on Nightmare (11 seeds with seven, 9 with ten bots), none pinned. DEEP CALDERA, 2026-12-24: 79 of 80 runs of 1800 s clean (20 seeds with seven and with ten bots), the one left is an engaged bot on the bridge (seed 10, seven bots, 4.517 s of 4.5 s). Chained runs of neighbouring seeds share matches (match seed = seed + 100 + match number).
- Deploy: GitHub Pages via `.github/workflows/static.yml` (typecheck + test → build → upload `dist`). Pushes to `main` deploy. Settings → Pages → Source must be "GitHub Actions": with "Deploy from a branch" a second run (`pages build and deployment`) publishes the raw sources and races the real build. URL most likely `https://crazyviperpilot.github.io/arenashooter/`.
- Branches: `main` is the only current state. As of 2026-12-22 every other remote branch is an ancestor of `main`. A fresh session can still start on an older commit: fast-forward to `origin/main` (lower case) first. Integration rules: `AGENTS.md` §3.
- Debug URL params: `?debug=1` (keys F = spawn all FX, G = play all sounds), `?stats=1`, `?perf=1` (developer view for headset tests, `docs/final-graphics-audit/QUEST-TEST.md`), `?nav=1`, `?mute=1`, `?lang=en|de|pl`, `?mode=survival`, `?mode=climb`, `?mode=campaign&chapter=<n>`, `?lives=<n>`, `?autotest=1` (starts in English directly in a match, used by smoke).

## 3. Current state (verified 2027-01-01 on `claude/peaceful-fermat-xx4xi0` with SPELLWICK HALL, based on `main` at `07b9e84`)

- Arena 11 SPELLWICK HALL (`claude/peaceful-fermat-xx4xi0`, 2027-01-01, based on `07b9e84`, [report](spellwick-hall/README.md)): typecheck and build pass, 1,809 unit tests pass (26 gated skipped), smoke with firefight and perf, lighting budget, layout comparison, menu flow (mouse, keyboard, simulated XR), leak test, audio lifecycle and balance sweep pass. Long soak of the new arena: 12 of 12 runs of 1800 s clean (seeds 1–3 with seven, 4–6 with ten bots). No simulation or AI code changed, geometry and bake of the older arenas are bit-identical; their soak was not repeated. Names, crests and colours are our own on purpose (report §1): keep it that way. The arena has no chapter in the campaign. The arena menu has one free place.
- Arena 10 CONDOR CANYON (`claude/magical-planck-uf8s6w`, 2026-12-28, based on `928c0b0`, [report](condor-canyon/README.md)): typecheck and build pass, 1,747 unit tests pass (24 gated skipped), smoke with firefight and perf, lighting budget, layout comparison, menu flow (32 matches per device), leak test, audio lifecycle and balance sweep pass. Long soak of the new arena: 12 of 12 runs of 1800 s clean (seeds 1–3 with seven, 4–6 with ten bots). No simulation or AI code changed; the soak of the older arenas was not repeated. The arena has no chapter in the campaign. The arena menu has room for twelve cards since SPELLWICK HALL.
- Arena 9 FROST MERIDIAN (`claude/nifty-meitner-yitg3v`, 2026-12-28, based on `8b7a107`, [report](frost-meridian/README.md)): typecheck and build pass, 1,695 unit tests pass (22 gated skipped), smoke with firefight and perf, lighting budget, layout comparison, menu flow (32 matches per device), leak test, audio lifecycle and balance sweep pass. Long soak of the new arena: 12 of 12 runs of 1800 s clean (seeds 1–3 with seven, 4–6 with ten bots). No simulation or AI code changed, collision, navigation and sight lines of the older arenas are the same; their soak was only repeated for the first four. The arena has no chapter in the campaign.
- Enemies on HIGHLINE (`claude/peaceful-euler-pebyjk`, 2026-12-26, based on `7ecdd92`, [report](highline/README.md#gegner)): typecheck and build pass, 1,646 unit tests pass (20 gated skipped), smoke with firefight and perf, lighting budget, HIGHLINE budgets, menu flow (32 matches per device) and balance sweep pass. Deathmatch bit-identical (96 matches), survival runs equal (2 on Medium); the long soak was not repeated. At most 41 draw calls and 62,829 triangles per eye, 23 programs. Whether the enemies are fair comes from simulated runs only.
- Campaign with the Core (`claude/kind-brahmagupta-jebkzg`, 2026-12-25, based on `31a9467`, [report](campaign/README.md)): typecheck and build pass, 1,626 unit tests pass (20 gated skipped), smoke with firefight and perf, lighting budget, menu flow (32 matches per device, campaign included), leak test, audio lifecycle and balance sweep pass. Deathmatch bit-identical (96 matches), survival runs equal (8 on Medium); the long soak was not repeated. At most 42 draw calls, 64,602 triangles and 22 programs per eye in the fight against the Core. Difficulty comes from simulated runs only.
- HIGHLINE, richer look (`claude/peaceful-euler-pebyjk`, 2026-12-26, based on `6b2ba1e`, [report](highline/README.md#grafik)): typecheck and build pass, 1,627 unit tests pass (20 gated skipped), smoke with firefight and perf, lighting budget, layout comparison and menu flow (mouse) pass. Course unchanged: six simulated runs take the same number of ticks as before.
- Climb, HIGHLINE (`claude/peaceful-euler-pebyjk`, 2026-12-25, based on `41472c9`, [report](highline/README.md)): typecheck and build pass, 1,583 unit tests pass (20 gated skipped), smoke with firefight and perf, lighting budget, layout comparison, menu flow (26 matches per device), leak test and audio lifecycle pass. Deathmatch bit-identical (96 matches), survival runs equal. At most 28 draw calls, 37,360 triangles and 23 programs.
- Survival mode (`claude/peaceful-euler-pebyjk`, 2026-12-24, based on `898ca51`, [report](survival/README.md)): typecheck and build pass, 1,543 unit tests pass (20 gated skipped), smoke with firefight and perf, lighting budget, menu flow, leak test, audio lifecycle, balance sweep and long soak pass. Deathmatch bit-identical (96 matches). Waves with ten bots: at most 35 draw calls and 77,362 triangles, 22 programs. Simulated runs reach wave 10 / 8 / 6 / 4 (median, Easy to Nightmare) with a stand-in one level above the difficulty.
- Match variants and records (`claude/nifty-planck-wl3pke`, 2026-12-24, based on `6d30f6a`, [report](variants-records/README.md)): typecheck and build pass, 1,473 unit tests pass (19 gated skipped), smoke with firefight and perf, lighting budget, menu flow and balance sweep pass, long soak clean for every variant with seeds 1 and 500. No new shader program.
- Random power-ups (`claude/nifty-planck-wl3pke`, 2026-12-24, based on `584ae93`, [report](powerups/README.md)): typecheck and build pass, 1,430 unit tests pass (19 gated skipped), smoke with firefight and perf, lighting budget, balance sweep and long soak (16 x 1800 s, none pinned) pass. No new shader program, one more draw call only while the player has an effect.
- Arena 8 DEEP CALDERA (`claude/amazing-volta-a87fei`, 2026-12-24, based on `f5d6836`): typecheck and build pass, 1,408 unit tests pass (19 gated skipped), smoke with firefight and perf, lighting budget, layout comparison, menu flow, leak test and balance sweep pass. Geometry and bake of the older arenas are bit-identical.
- Package 12 (final graphics audit, `claude/loving-mayer-c9uk8b`, 2026-12-23, based on `78fc5a3`): typecheck and build pass, 1,319 unit tests pass (17 gated skipped), smoke with firefight and perf, lighting budget, layout comparison, leak test over 24 switches and balance sweep pass. Soak: 25 of 26 runs clean, the one left (district seed 1, 4.52 s) is the same on `main`.
- Audio with 7 Nightmare bots: median 19–20 and peak 26 of 30 voices, true peak −0.8 dBTP, sound bank 14.1 MB. `node scripts/audio-lifecycle.mjs` passes.
- `npm run smoke` passes (3 bots, 90 s per arena): draw calls peak 26 / 27 / 28 / 27 / 27 / 28 / 28 / 28 / 26 / 29 / 28 (on foundry / reactor / spire / temple / district / archive / caravan / caldera / meridian / canyon / academy), shader programs constant 22, no geometry / texture growth, no console or page errors.
- `npm run test:lighting` passes (11 arenas and HIGHLINE, **10** Nightmare bots, all presets): 33 / 32 / 35 / 34 / 36 / 37 / 37 / 36 / 36 / 38 / 38 draw calls, 73,084 / 76,564 / 60,002 / 75,078 / 72,568 / 73,596 / 71,395 / 68,470 / 60,340 / 72,857 / 74,247 triangles in Balanced (52,280 / 53,862 / 50,102 / 55,422 / 50,776 / 53,603 / 40,200 / 51,099 / 41,198 / 38,763 / 49,065 in Performance), texture payload up to 33.8 MB, no growth on reload.
- `node scripts/menu-flow.mjs` passes with mouse, keyboard and the simulated XR laser (20 matches each, eight of them survival runs): textures, geometries, programs, listeners and DOM nodes of the lobby do not change from round to round.
- `npm run smoke -- --firefight --perf` (10 Nightmare bots) passes with no dropped particles (peak 416 additive / 56 alpha). Balance sweep passes. Frags per minute on Nightmare with 7 / 10 bots: about 36 / 60 in the three open arenas, 23 / 41 in GALE TEMPLE and RAIN DISTRICT, 29 / 49 in SUNKEN ARCHIVE, 33 / 56 in LAST CARAVAN, 30 / 53 in DEEP CALDERA, 30 / 55 in FROST MERIDIAN, 34 / 58 in CONDOR CANYON, 28 / 49 in SPELLWICK HALL (long soak).
- **Remaining budget. Shared by all parallel branches: re-measure after merging `main`, update this table when you change it.**

  | Budget | Used | Left |
  |---|---|---|
  | Shader programs (24) | at most 22 in every preset, 23 on HIGHLINE | 1 (2 in the arenas; the lobby has no program of its own any more): share an existing program where possible. Reticle, hit markers, damage crescents and beams share one: keep their material parameters identical |
  | Static triangles SLAGWORKS (60,000 / 38,000 Performance) | 54,898 / 34,094 | 5,102 / 3,906 |
  | Static triangles CRYO REACTOR | 58,514 / 35,828 | 1,486 / 2,172: replace or simplify, do not add |
  | Static triangles VOID SPIRE | 40,838 / 30,938 | 19,162 / 7,062 |
  | Static triangles GALE TEMPLE | 53,752 / 34,298 | 6,248 / 3,702 (1,248 / **702** to the commissioned 55,000 / 35,000) |
  | Static triangles RAIN DISTRICT | 54,374 / 32,702 | 5,626 / 5,298 (**626** / 2,298 to the commissioned 55,000 / 35,000) |
  | Static triangles HIGHLINE with its city | 49,995 / 37,850 | 10,005 / **150**: replace or simplify, do not add in Performance |
  | Static triangles SUNKEN ARCHIVE | 54,554 / 34,759 | 5,446 / 3,241 (446 / **241** to the commissioned 55,000 / 35,000) |
  | Static triangles LAST CARAVAN | 51,235 / 20,084 | 8,765 / 17,916 (3,765 / 14,916 to the commissioned 55,000 / 35,000) |
  | Static triangles DEEP CALDERA | 48,168 / 30,807 | 11,832 / 7,193 (6,832 / 4,193 to the commissioned 55,000 / 35,000) |
  | Static triangles FROST MERIDIAN | 40,726 / 21,632 | 19,274 / 16,368 (14,274 / 13,368 to its own target of 55,000 / 35,000) |
  | Static triangles CONDOR CANYON | 52,743 / 18,653 | 7,257 / 19,347 (2,257 / 16,347 to the commissioned 55,000 / 35,000) |
  | Static triangles SPELLWICK HALL | 54,377 / 29,253 | 5,623 / 8,747 (**623** / 5,747 to its own target of 55,000 / 35,000) |
  | Navigation nodes SPELLWICK HALL (420) | 408 | **12** |
  | Navigation nodes CONDOR CANYON (420) | 298 | 122 |
  | Navigation nodes FROST MERIDIAN (420) | 382 | 38 |
  | Navigation nodes DEEP CALDERA (420) | 420 | **0**: a new floor needs an entry in `nav.exclude` |
  | Level textures of all arenas together (16.0 MB, `tests/render/lighting.test.ts`) | 15.99 MB | **0.01 MB**: a new pattern must replace or share one |
  | Weapon viewmodel triangles (1,500 each) | 1,304–1,496 | 4–196 |
  | Draw calls in a match (80), triangles (150,000), texture payload (48 MB) | 42 peak (Core), 76,572 peak (10 bots), 33.4 MB | ample |
  | Particles (512 additive / 64 alpha) | 460 / 56 with 7 and 10 Nightmare bots | `FxDirector.amount()` thins sparks above 300 |

  Static and viewmodel figures come from the package 7 report, match peaks and particles from `docs/combat-fx/README.md`.
- Features done: ready room with menus (arena cards with pictures from the game, match rules, six groups of settings, keyboard operation), loading screen with real steps, 5 weapons with weapon wheel and quick-switch, pickups with respawn timers, jump pads, bots (nav graph, patrol/chase/strafe/item goals, 4 difficulties), kill feed, scoreboard, results with rematch, desktop fallback controls, Quest Touch controls (smooth locomotion, snap/smooth turn, optional turning with the gaze, comfort vignette, snap blink, seated mode, left-handed, recenter), stylized PBR arenas with baked lighting, effects, synthesized spatial audio + announcer, quality presets, colour-blind bot palette, settings persistence, optional Christmas mode (`docs/christmas/README.md`: at most 2 more draw calls, no new shader program).
- **Nothing has been tested on a real Quest 3.** All "feel" values (aim offset, haptics, audio levels, vignette, explosion brightness, pulse damage) are numeric guesses.

## 4. Open work (in order)

### 4.1 T5.4 Bug bash — done (2026-12-20), small remainder
Done (details in INTEGRATION_NOTES "T5.4", dated note in TASKS "Playtest notes"):
1. Long soak run: 6 x 1800 s sim (7 Nightmare bots, continuous + chained matches, every arena): no NaN, no leak, rules / overtime clean. Fixed foundry wall ribs that pinned bots and an engage <-> chase flicker.
2. Explosion comfort (items 2-4): near explosions dim / lift / cap, ring and scorch capped at ~2 x radius with view-angle fade (no new programs or draw calls).
3. Loudness (death_bot 0.5, ricochet 0.3, jumppad 0.5).
4. Audio in VR: `document.hidden` is ignored while an XR session presents (`AudioEngine.setXrActive`), test added.
5. Wall panels: `wall` / `dark` slots repeat every 4 m (`getWideTexture`).
6. Desktop flow sweep (compact, via `__game`, 3 presets x 5 cycles, rematch included): clean. The menus themselves are scripted since package 10 (`scripts/menu-flow.mjs`).
Remaining (all optional):
- `tests/balance/balance.test.ts`: easy "mega + heavy per minute" sits exactly on its limit (1.00) over seeds 11-13, so the next change of bot behaviour can turn it red by chance (mean over seeds 1-16: 1.17).
- Bots pinned > 4.5 s: the reactor case (seed 1), the retreat / seekItem shuttle and the drop link beside a parapet are fixed (INTEGRATION_NOTES "Bot on the wrong level" and "Two pinned bots"). Finished paths that were never renewed and barred walk links are fixed too (`docs/work/claude-elegant-einstein-9fqdx1.md`, "Auftrag 2"). A drop link that ends on a jump pad no longer keeps a bot bouncing. Left over: (1) bots waiting beside an item that is about to respawn, held up by an obstacle (`pace`, foundry seeds 12 and 44); (2) engaged bots that strafe within 1 m on a narrow spot with the enemy in view, which the soak counts as pinned (spire seed 33, district seed 1 in chained matches: 4.52 s, limit 4.5 s, the same on `main` at `998fcff` and `655467c`); (3) stretches of 3-3.5 s in short tournaments: a *walk* link that ends on a jump pad (easy spire, seed 6) and a bot on a crate right above the target of its drop link (easy foundry, seed 16).
- Explosion / panel / loudness values are guesses until a Quest session (the screenshots were looked at on desktop only).
- GALE TEMPLE: 23 frags per minute on Nightmare against 37–41 elsewhere (rooms break the view), Easy bots leave two ring pads unused.
- RAIN DISTRICT: 22 frags per minute on Nightmare, about as many as GALE TEMPLE. Easy bots hardly ever take the heavy armor in the underpass.
- SUNKEN ARCHIVE: 28 frags per minute on Nightmare. The two pads out of the reading room are used least at every difficulty (about once in two minutes each).
- LAST CARAVAN: 32 frags per minute on Nightmare. The railgun has 28–30 % of the kills on Hard and Nightmare, the highest of the newer arenas because of the long views, close to CRYO REACTOR (31–33 %) and VOID SPIRE (26–31 %).
- DEEP CALDERA: 30 frags per minute on Nightmare. Twenty jump pads. `nav.holdFlight` keeps bots on the line of a pad; without it they fell into the lava by themselves up to twice per match. The same steering is likely behind part of the falls on VOID SPIRE (not measured); setting it there would change its balance. A bot that drops from the laboratory now and then stands on a cover column for some seconds.
- `tests/maps/{temple,archive,caldera}.usage.test.ts` count rare events. They measure twelve matches each since 2026-12-24, because samples of four failed by chance (temple: 5 of 12 samples on the old `main`). Measure 48 seeds before looking for a cause.
- Fixed on 2026-12-24: bots camped at a weapon they had just taken. The goal kept the score from the time the weapon was missing, so in `roam` it beat every other item: the bot took the same weapon every 5 s and finally stood on it with full ammo (up to 9.9 s without moving). `BotBrain.onEvent` now ends the goal when the bot takes it (`tests/ai/finishedGoal.test.ts`). 256 matches old against new: frags per minute and weapon shares unchanged, stays at an owned weapon over 3 s 24 → 0 (192 matches).
- Fixed on 2026-12-24: bots, mostly on Easy, stood still for up to 15.7 s. Causes: a fight at an edge where every strafe led over it, a gap in which the bot never counts as grounded (its path request waited forever), a retreat or chase with no way left, the parapet beside a drop link, a new path that sent the bot back from the edge, a path that started on a ledge out of reach (`tests/ai/cornered.test.ts`, `steering.test.ts`). 128 matches on Easy, jumping on the spot counted as standing: stands over 3 s 102 → 8, over 5 s 17 → 1 (5.3 s). Left over: single fights on a narrow spot. The long soak with seeds 1, 500, 1000 and 2000 is clean; the old `main` failed three times over seeds 500, 1000 and 2000. With the match variants came one more case: a bot wedged in the air between two wreck parts, now it backs out (`unwedgeUntil`).

### 4.2 T5.5 README — done
`README.md` exists (controls, comfort, run on Quest, deploy, layout, debug params, credits). Optional left: CI smoke job in `static.yml`.

### 4.3 T5.R Final review (`[Opus-high]`)
All checks green; ARCHITECTURE.md was brought up to the code on 2026-12-20 — re-check §4.17/§6.9/§10.1 (audio XR visibility) and §9 effects against the T5.4 changes; `GAME_VERSION` in `src/debug/debugHook.ts` still says `0.3.0-m3`; move remaining ideas to TASKS "Backlog".

### 4.4 Needs the owner with a Quest 3 (cannot be done in the cloud)
Collected in TASKS.md Playtest notes (M1–M4 "Pending (no headset)"). Short list:
- Start with `docs/final-graphics-audit/QUEST-TEST.md`: `?perf=1` records every match, limits and next steps are listed there.
- Climb (`docs/highline`): frame rate with the view straight down (the city's shader fills the picture there), whether height, hoist and flight are pleasant, fade after a fall, medal times.
- Enter VR over HTTPS, steady 72 Hz (90 Hz in performance preset) with 7 Nightmare bots on each arena (GALE TEMPLE also: ring flights at 9.9 m/s, brightness, jade against health and rail; RAIN DISTRICT also: dark corners against bright neon, drops from 7.5 m, thin railings and grates at a distance, the two-row arena cards; SUNKEN ARCHIVE also: bots against dark wood, the 1.5 s flight to the balcony, shelf tops without railings, thin brass lines at a distance; LAST CARAVAN also: bots against red rock and the low sun, the corner pads at 9.2 m/s, violet pads against the Mega Health orb, thin ropes at a distance; DEEP CALDERA also: steep views up and down the shaft, sense of height, brightness of the lava, dark basalt floors, olivine against health pickups); any hitch on the first XR frame (possible shader compile for the XR render target), first explosion, first pickup.
- Gun alignment with the controller (`XR_OFFSET[2]`, `GRIP_RAKE` in `src/render/viewmodels/`), reticle on target, haptics per weapon.
- Floor height standing/seated, seated calibration, recenter with the Meta button, left-handed play and hand switch from the pause menu.
- Snap/smooth turn, vignette levels, snap blink, explosion flash comfort.
- HUD (package 9): wrist panel, ammo plate on the weapon and weapon wheel readable in motion, depth of reticle and message panels, damage crescents at 24°, kill feed at the upper right; pause via Y and via the Meta button; trigger held through the Resume click.
- Menus and lobby (package 10): small text through the lenses (smallest capitals 20 mm at 1.9 m), distance and size of the panel, laser on the option cells (85 mm), brightness of display and ceiling lamps, flicker of the lamp fins, hologram beside the menu, frame rate in the lobby, how the short stops of the loading screen feel.
- Languages (`docs/languages`): accents and flags through the lenses, and by ear or by a native speaker: the synthetic German and Polish announcer, the wording of the Polish texts.
- Audio by ear (package 11: levels, direction and height, announcer over gunfire, arena machines, muffled sounds behind walls), cost of ten HRTF voices, whether audio survives entering/leaving VR, and how the haptic patterns feel (Breacher pump, Lancer coils, damage side).
- Feel of the balance: pulse rifle 4 damage (5 was tested: bots then over-use it on Nightmare), rocket 85 direct damage, weapons close to spawns.
- Foveation / framebuffer scale / refresh rate per preset; pickups drawn in one call (needs `WEBGL_multi_draw`).

### 4.5 Known minor balance gaps (optional)
Pulse kill share: 8 % on Medium (target ≥ 10 %), 34 % on Nightmare (cap 35 %). Nightmare vs Hard frag share 63–64 % (target ≥ 60 %). Details in INTEGRATION_NOTES "T5.2".

## 5. Pitfalls learned the hard way
- Arena parts may end flush in one plane, `separate.ts` keeps them apart in the picture. Contact shadows of the bots clear floor detail up to 32 mm above the collision floor; higher detail hides them.
- three frees the two shader objects of a program only when it first draws. `precompile()` finishes every program for that reason; compiling elsewhere brings the leak back.
- The headset refresh rate is its own setting, the Performance preset does not switch to 90 Hz.
- three r187 keeps every compiled program until `material.dispose()`; any lazily created instance colour/matrix texture (BatchedMesh/InstancedMesh) after the load-time `precompile()` causes a mid-match compile. Smoke catches this (programs start ≠ end).
- three r187 uses physical light units: hemi/sun intensities are multiplied by π.
- Autotest/smoke starts directly in a match, not the menu, so menu-only paths (e.g. `syncMenuQuality`) are not exercised there.
- `src/sim` and `src/ai` must stay deterministic (no `Math.random`, `Date`, `performance`); `tests/architecture.test.ts` enforces it. No allocations in per-tick/per-frame hot paths.
- Pickup `pos` in sim state is already the item centre (no extra render float offset).
- Weapon/balance numbers are pinned by `tests/balance/*`; after tuning, run the balance tests (and the sweep for real numbers).
