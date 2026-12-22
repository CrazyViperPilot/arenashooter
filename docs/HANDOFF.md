# ArenaShooter — Handoff (status 2026-12-22)

Private hobby project of the owner: a fast VR arena shooter for **Meta Quest 3**, built as a **WebXR app (three.js + Vite + TypeScript)** for the Quest Browser. No public release, no store, no marketing. Load times of 1–5 s are fine; in-match frame rate (72–90 Hz, no hitches) matters.

This file is the entry point for an agent taking over. Read it fully, then the documents in the order given below.

## 1. Where things are

| What | Where | Status |
|---|---|---|
| Architecture (binding design, budgets, interfaces) | `ARCHITECTURE.md` (§2 budgets incl. §2.7 measured numbers, §4 interfaces, §11 testing) | Updated to the code as of 2026-12-20 (README/architecture pass). The code wins on conflicts; check the audio-in-XR, explosion-cap and loudness lines against the T5.4 entry in INTEGRATION_NOTES. |
| Implementation plan, milestones, task ownership, review notes | `TASKS.md` | M1–M4 done, M5: T5.1–T5.4 done, T5.5 + T5.R open. "Playtest notes" holds every review's findings. |
| Actual APIs and deviations per task | `docs/INTEGRATION_NOTES.md` | Per-task change log, up to date through T5.4. |
| This handoff | `docs/HANDOFF.md` | — |

Code layout (details in ARCHITECTURE §3): `src/sim` (deterministic 60 Hz simulation, no DOM/random/time), `src/ai` (nav graph, A*, bot brains), `src/maps` (3 arenas + proto, builders, bake), `src/render` (renderer, level/bot/pickup views, effects, viewmodels), `src/xr`, `src/input`, `src/ui` (canvas-texture panels), `src/audio` (WebAudio engine, synthesized SFX, announcer), `src/app` (App, GameSession, AppAudio), `src/debug` (`window.__game` hook used by smoke/screenshot scripts), `src/config` (weapons, pickups, difficulty, settings, bot names/colours, announcer lines).

Arenas: SLAGWORKS (`foundry`), CRYO REACTOR (`reactor`), VOID SPIRE (`spire`); `proto` is a test map (debug only).

## 2. How to build, test and deploy

```bash
npm ci
npm run typecheck && npm test && npm run build
npm run smoke                       # headless Chromium, 90 s per arena with bots; asserts draw calls, programs constant (≤ 24), no leaks, no page errors
npm run smoke -- --firefight --perf # 8 shooters + perf scenario
npm run screenshots                 # 11 PNGs → test-results/screenshots/
npm run dev                         # https dev server with --host (open on the Quest via LAN IP)
```

- Playwright/Chromium are pre-installed in the cloud container; scripts find Playwright via `NODE_PATH=/opt/node22/lib/node_modules`. `vite preview` refuses a second instance for the same project — kill leftover previews before smoke/screenshots.
- Balance sweep (slow, gated): `BALANCE_SWEEP=1 npx vitest run tests/balance/sweep.test.ts --disableConsoleIntercept`.
- Long soak (slow, gated, ~1 min wall for 6 x 1800 s): `SOAK=1 NODE_OPTIONS=--expose-gc npx vitest run tests/balance/soak.test.ts --disableConsoleIntercept` (env `SOAK_SECONDS`, default 1800 per arena; `SOAK_SEED`). The short soak always runs in `npm test`. Last run 2026-12-22, seeds 1-48: 273 of 288 runs clean, seed 1 clean on every arena (see §4.1 for the rest).
- Deploy: GitHub Pages via `.github/workflows/static.yml` (typecheck + test → build → upload `dist`). Pushes to `main` (and the working branch) deploy. URL most likely `https://crazyviperpilot.github.io/arenashooter/`.
- Branch: work was developed on `claude/dreamy-dirac-b0e096`; `main` is at the same state. Commit per task, push, then fast-forward `main` when a step is verified.
- Debug URL params: `?debug=1` (keys F = spawn all FX, G = play all sounds), `?stats=1`, `?nav=1`, `?mute=1`, `?autotest=1` (starts directly in a match, used by smoke).

## 3. Current state (verified 2026-12-22)

- 818 unit tests pass (9 gated skipped). Smoke passes on all arenas: draw calls 24–26 (peak 27; budget 80), triangles 50k–68k (budget 150k), shader programs constant 24 during a match, no geometry/texture growth.
- Features done: VR lobby/match setup (arena, bots, difficulty, frag/time limit), 5 weapons with weapon wheel and quick-switch, pickups with respawn timers, jump pads, bots (nav graph, patrol/chase/strafe/item goals, 4 difficulties), kill feed, scoreboard, results with rematch, desktop fallback controls, Quest Touch controls (smooth locomotion, snap/smooth turn, comfort vignette, snap blink, seated mode, left-handed, recenter), stylized PBR arenas with baked lighting, effects, synthesized spatial audio + announcer, quality presets, colour-blind bot palette, settings persistence.
- **Nothing has been tested on a real Quest 3.** All "feel" values (aim offset, haptics, audio levels, vignette, explosion brightness, pulse damage) are numeric guesses.

## 4. Open work (in order)

### 4.1 T5.4 Bug bash — done (2026-12-20), small remainder
Done (details in INTEGRATION_NOTES "T5.4", dated note in TASKS "Playtest notes"):
1. Long soak run: 6 x 1800 s sim (7 Nightmare bots, continuous + chained matches, every arena): no NaN, no leak, rules / overtime clean. Fixed foundry wall ribs that pinned bots and an engage <-> chase flicker.
2. Explosion comfort (items 2-4): near explosions dim / lift / cap, ring and scorch capped at ~2 x radius with view-angle fade (no new programs or draw calls).
3. Loudness (death_bot 0.5, ricochet 0.3, jumppad 0.5).
4. Audio in VR: `document.hidden` is ignored while an XR session presents (`AudioEngine.setXrActive`), test added.
5. Wall panels: `wall` / `dark` slots repeat every 4 m (`getWideTexture`).
6. Desktop flow sweep (compact, via `__game`, 3 presets x 5 cycles, rematch included): clean. The menu cards themselves are not scripted.
Remaining (all optional):
- Bots pinned > 4.5 s: the reactor case (seed 1), the retreat / seekItem shuttle and the drop link beside a parapet are fixed (INTEGRATION_NOTES "Bot on the wrong level" and "Two pinned bots"). Rarer, older mechanisms remain: a finished path is never renewed for the same goal, and walk links do not notice that the way is barred. Seeds, times and the side effect of the retreat fix are listed in "Two pinned bots".
- `sim/damage.ts`: a hit below 1 damage heals an armored actor by up to almost 1 (armor share rounded up); same section.
- Explosion / panel / loudness values are guesses until a Quest session (the screenshots were looked at on desktop only).
- Lobby card text truncation (from the T5.1 follow-ups) was not looked at.

### 4.2 T5.5 README — done
`README.md` exists (controls, comfort, run on Quest, deploy, layout, debug params, credits). Optional left: CI smoke job in `static.yml`.

### 4.3 T5.R Final review (`[Opus-high]`)
All checks green; ARCHITECTURE.md was brought up to the code on 2026-12-20 — re-check §4.17/§6.9/§10.1 (audio XR visibility) and §9 effects against the T5.4 changes; `GAME_VERSION` in `src/debug/debugHook.ts` still says `0.3.0-m3`; optionally drop the old working branch from `static.yml` triggers; move remaining ideas to TASKS "Backlog".

### 4.4 Needs the owner with a Quest 3 (cannot be done in the cloud)
Collected in TASKS.md Playtest notes (M1–M4 "Pending (no headset)"). Short list:
- Enter VR over HTTPS, steady 72 Hz (90 Hz in performance preset) with 7 Nightmare bots on each arena; any hitch on the first XR frame (possible shader compile for the XR render target), first explosion, first pickup.
- Gun alignment with the controller (`XR_OFFSET[2]`, `GRIP_RAKE` in `src/render/viewmodels/`), reticle on target, haptics per weapon.
- Floor height standing/seated, seated calibration, recenter with the Meta button, left-handed play and hand switch from the pause menu.
- Snap/smooth turn, vignette levels, snap blink, explosion flash comfort.
- Wrist HUD and weapon wheel readability; menus with the laser pointer; pause via Y and via the Meta button; trigger held through the Resume click.
- Audio by ear (levels, HRTF direction, announcer over gunfire, ambience) and whether audio survives entering/leaving VR.
- Feel of the balance: pulse rifle 4 damage (5 was tested: bots then over-use it on Nightmare), rocket 85 direct damage, weapons close to spawns.
- Foveation / framebuffer scale / refresh rate per preset; pickups drawn in one call (needs `WEBGL_multi_draw`).

### 4.5 Known minor balance gaps (optional)
Pulse kill share: 8 % on Medium (target ≥ 10 %), 34 % on Nightmare (cap 35 %). Nightmare vs Hard frag share 63–64 % (target ≥ 60 %). Details in INTEGRATION_NOTES "T5.2".

## 5. Pitfalls learned the hard way
- three r187 keeps every compiled program until `material.dispose()`; any lazily created instance colour/matrix texture (BatchedMesh/InstancedMesh) after the load-time `precompile()` causes a mid-match compile. Smoke catches this (programs start ≠ end).
- three r187 uses physical light units: hemi/sun intensities are multiplied by π.
- Autotest/smoke starts directly in a match, not the menu, so menu-only paths (e.g. `syncMenuQuality`) are not exercised there.
- `src/sim` and `src/ai` must stay deterministic (no `Math.random`, `Date`, `performance`); `tests/architecture.test.ts` enforces it. No allocations in per-tick/per-frame hot paths.
- Pickup `pos` in sim state is already the item centre (no extra render float offset).
- Weapon/balance numbers are pinned by `tests/balance/*`; after tuning, run the balance tests (and the sweep for real numbers).
