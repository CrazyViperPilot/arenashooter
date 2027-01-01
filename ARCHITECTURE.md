# ArenaShooter — Architecture

Game title **ArenaShooter** (repo/package `arenashooter`; the title lives in `GAME_TITLE` in src/core/types.ts). Private hobby project for the owner only — no public release, store listing or marketing work.
A fast, single-player VR arena shooter (deathmatch vs. bots) for **Meta Quest 3**, running as a **WebXR app in the Quest Browser**, with a full desktop fallback (mouse + keyboard) used for development and headless tests.

Working rules for agents are in `AGENTS.md`, the current state in `docs/HANDOFF.md`.

**Status: this document reflects the code as of 2026-12-20** (M1–M5 implemented), **with the module layout and §9 updated for graphics packages 1–8, GALE TEMPLE (2026-12-22), RAIN DISTRICT, SUNKEN ARCHIVE, LAST CARAVAN (2026-12-23), DEEP CALDERA (2026-12-24), FROST MERIDIAN, CONDOR CANYON (2026-12-28) and SPELLWICK HALL (2026-12-31)** (file names, signatures and numbers were checked against `src/`). `docs/INTEGRATION_NOTES.md` is the per-task change log: it records, task by task, why and when something deviated from the original design; its content is folded in below, so read it only for history and rationale. Where the two differ, the code wins. Areas the bug-bash task (T5.4) may still change (explosion and glow comfort caps, SFX loudness, audio / visibility handling in XR) are described generically; check the code for exact numbers there. Nothing has been tested on a real Quest 3 yet; all "feel" values (aim offset, haptics, loudness, vignette, explosion brightness) are guesses.

Originally this document was the contract for all implementation agents: file names, type names, function signatures and numbers in here are binding, and a contract change goes into this file in the same commit as the code change.

Conventions used below: units are **metres, seconds, radians** (degrees only where a field name ends in `Deg`). Y is up, three.js right-handed coordinates, "forward" is −Z. **Yaw** is rotation about +Y as in `Object3D.rotation.y` (positive = counter-clockwise seen from above). Forward vector for yaw θ: `(-sin θ, 0, -cos θ)`; right vector: `(cos θ, 0, -sin θ)`.

---

## 1. Overview, goals, non-goals

### 1.1 Product
- Deathmatch vs. 1–10 bots on 8 original arenas (plus a greybox test map), difficulty Easy / Medium / Hard / Nightmare, frag limit and/or time limit, rematch.
- Survival: the player alone against waves of bots, with lives instead of limits (§4.9b).
- Climb: a course of its own (HIGHLINE), against the clock or without one, with guards and drones or alone (§4.9c).
- Campaign: eight chapters with a story through eight of the arenas, the last one against the Core (§4.9d).
- 5 weapons (Pulse Rifle, Shotgun, Plasma Gun, Rocket Launcher, Railgun), pickups (health, mega health, 3 armor tiers, weapons, ammo) with respawn timers, jump pads, multi-level arenas.
- Bots with nav-graph pathfinding, item seeking, strafing, skill-scaled aim.
- VR comfort: snap/smooth turn (snap blink), comfort vignette, seated mode with height calibration, left-handed mode, selectable locomotion speed, reduced knockback by default, colour-blind bot palette.
- Original look and sound: everything (geometry, textures, SFX, ambience) is generated in code; announcer clips are generated offline with espeak-ng + ffmpeg and committed.

### 1.2 Goals (priority order)
1. **Stable 72 Hz on Quest 3** in the Quest Browser (90 Hz with the "performance" preset). Frame rate beats visual richness. Load time does not matter much: 1–5 s for the menu or an arena is fine (owner decision, 2026-12-20); what counts is no hitch during a match.
2. **Comfort**: no forced camera motion, no head bob, no camera shake in VR, short acceleration ramps, optional vignette.
3. **Arena feel**: fast, readable fights, strong audio-visual feedback, item control, verticality.
4. **Testability**: the simulation runs headless in Node (Vitest) and in headless Chromium via a debug hook; it is deterministic for a given seed.
5. **Originality**: no names, maps, art, sounds or announcer lines from existing games. Forbidden examples: "Quake", "Unreal", "Tournament", "BFG", "Flak", "Shock Rifle", "Redeemer", "Lightning Gun", map names of existing games, and the lines "Impressive", "Excellent", "Humiliation", "Godlike", "Monster Kill", "Ludicrous", "Wicked Sick", "Dominating", "Rampage", "Holy Shit". Generic genre phrases ("First Blood", "Double Kill", "Triple Kill") are fine.

### 1.3 Non-goals (v1)
Multiplayer / netcode, teams / CTF, hand-tracking gameplay (controllers only; hands show a "use controllers" notice), touch / phone play, physics libraries, downloaded or third-party assets (including `XRControllerModelFactory`, which fetches from a CDN), post-processing (bloom etc.), realtime shadows, ragdolls / gibs, music tracks (ambience loops only), localisation (UI is English), level editor, WebGPU renderer, native APK.

---

## 2. Quest 3 performance budget

### 2.1 Renderer decision (checked against three r187, `three@0.187.0`)
- **Use the classic `THREE.WebGLRenderer`** (WebGL2) with `renderer.xr`.
- **No multiview.** In r187, `OVR_multiview2` multiview exists only in the node-based renderer (`three/webgpu` `WebGPURenderer` with the WebGL fallback backend, option `multiview: true`; see `src/renderers/common/XRManager.js`). That renderer needs node materials (no `ShaderMaterial` / `onBeforeCompile`), is less proven on Quest and its WebGPU-XR path does not support multiview yet. The classic `WebXRManager` renders the `ArrayCamera` **once per eye**: every draw call is issued twice. **All draw-call budgets below are per eye.**
- The classic manager automatically uses `XRProjectionLayer` (WebXR Layers) when available, so `fixedFoveation` and the framebuffer scale work. We request `'layers'` as an optional feature.
- Context attributes: `antialias: true` (MSAA on the XR layer, cheap on the tiled Adreno GPU), `alpha: false`, `stencil: false`, `depth: true`, `powerPreference: 'high-performance'`.
- `renderer.outputColorSpace = SRGBColorSpace`, `toneMapping = ACESFilmicToneMapping`, exposure from theme (default 1.0). Tone mapping is applied in-shader for XR render targets; no post-processing passes. UI materials use `toneMapped: false`.
- The M5 performance pass met the desktop budgets with the instancing and merging rules (§2.7), so the multiview decision stays closed unless the Quest GPU measurements say otherwise (§13).

### 2.2 Frame time budget
| | 72 Hz (13.9 ms) | 90 Hz (11.1 ms) |
|---|---|---|
| Input sampling + command building | 0.2 ms | 0.2 ms |
| Simulation incl. bots (per frame average; one 60 Hz tick ≈ 1.2 frames) | ≤ 2.0 ms (AI ≤ 1.0) | ≤ 1.6 ms |
| View sync (interpolation, instanced matrix updates, particles) | ≤ 1.0 ms | ≤ 0.8 ms |
| UI canvas redraws (amortised, throttled) | ≤ 0.5 ms | ≤ 0.4 ms |
| Audio scheduling | ≤ 0.3 ms | ≤ 0.3 ms |
| three.js render submission (CPU, both eyes) | ≤ 4.0 ms | ≤ 3.5 ms |
| Browser / compositor overhead (reserve) | ~3 ms | ~2.5 ms |
| **GPU frame** | **≤ 11 ms** | **≤ 9 ms** |

### 2.3 Scene budgets
| Item | Target | Hard limit |
|---|---|---|
| Draw calls per eye (×2 issued in XR) | ≤ 80 | 120 |
| Triangles per eye (visible) | ≤ 150 k | 250 k |
| Static level triangles per arena | ≤ 60 k | 90 k |
| Bot triangles (each, incl. held weapon) | ≤ 1,500 (898 body + 276–348 held) | 2.5 k |
| Viewmodel triangles | ≤ 4 k (1,304–1,496 built, tested cap 1,500) | 6 k |
| Shader programs (`renderer.info.programs.length`) | ≤ 24 | 32 |
| GPU texture memory | ≤ 48 MB | 64 MB |
| Realtime lights | 1 `HemisphereLight` + 1 `DirectionalLight` (no shadows) | + 1 pooled `PointLight` in "quality" preset only |
| Particles (additive / alpha-blended) | 512 / 64 | — |
| Simultaneous audio voices | 30 (10 HRTF) | — |
| Bots | 7 (default setting of all measurements) | 10 (`MAX_BOTS`) |
| JS heap | ≤ 150 MB | — |
| Load time to menu / map load on Quest | 1–5 s is fine (no hard target; the earlier ≤ 4 s / ≤ 2 s and ≤ 150 ms nav targets were dropped) | — |

Draw-call allocation guide (per eye), as built: static level ≈ 7 (one merged mesh per used material slot), sky ≤ 1 (no dome in the roofed arenas), jump pads and pedestal rings 1 (`FloorDiscs`), pickups 1 (one `BatchedMesh`; falls back to one call per pickup if the browser lacks `WEBGL_multi_draw`, to be checked on Quest), bots ≤ 10 (5 instanced body parts + 1 batch per equipped weapon type), effects 7 (`Beams`, `GlowSprites`, additive and alpha particle pools, rocket mesh, plus the two above), viewmodel + controllers ≤ 6, UI panels (HUD, feed, announcements, wheel, reticle, laser, vignette, fader) ≤ 8. Measured totals are 22–25 calls per eye in a match, peak ≤ 28 (§2.7); the budget above leaves ample headroom.

### 2.4 Rules (mandatory)
1. **Merged static geometry**: one `Mesh` per material slot per arena (`mergeGeometries` from `three/examples/jsm/utils/BufferGeometryUtils.js`), `matrixAutoUpdate = false` on the level group and its meshes.
2. **Instancing** for everything that repeats: bot body parts and held weapons (`InstancedMesh`), pickups (`BatchedMesh`), glow sprites (muzzle flashes, impact flashes, rings, pickup halos, plasma bolts), floor discs (pad rings, pedestal respawn rings), particles. Dynamic instanced meshes use `frustumCulled = false` (arenas are compact) and upload only the active range (`render/effects/updateRange.ts: persistentRange()` for attributes always uploaded as `[0, count)`).
3. **Pools** for projectiles, particles, beams, audio voices, events consumers. Everything is allocated at load / map load.
4. **Zero allocations in per-tick and per-frame hot paths** (physics, AI tick, view sync, particles, audio update): use module-level scratch objects named `_v1`, `_q1`, … that are never returned to callers. Allowed allocations: `GameEvent` objects (< 200 / s), `AudioBufferSourceNode`s (WebAudio requires new ones), UI redraw strings.
5. **No shader compiles or texture uploads during play**: `GameRenderer.precompile()` (env map ensured at construction, then `compileAsync` with a `compile` fallback, then `finishPrograms` (reads logs and uniforms and frees the shader objects, which three otherwise leaves to the first use), then `initTexture` over `allTextures()` and every scene material / uniform texture) runs after the map is built, with all pooled effects present (hidden via `count = 0`, not `visible = false` alone). Anything created lazily afterwards (instance colour / matrix textures of `InstancedMesh` / `BatchedMesh`, a light-count change) causes a mid-match compile: create such resources before the precompile. three r187 keeps every compiled program until `material.dispose()`, so `GameRenderer.releasePrograms()` is called before a recompile whose program keys change (quality change, direct start with a different quality). The smoke test asserts `programsStart === programs`.
6. **No long tasks while presenting**: map loading is split into steps with `await nextFrame()` (60 ms timeout fallback) between them, behind the fader (§6.9). Nav generation stays one synchronous call (cold 63–95 ms in Node); time-slicing it was dropped with the load-time target.
7. Materials: `MeshStandardMaterial` (roughness/metalness, small PMREM env map) for the "balanced"/"quality" presets; `MeshLambertMaterial` for "performance"; emissive trims, holograms and effects use `MeshBasicMaterial` or small `ShaderMaterial`s. Avoid transparency on large surfaces (overdraw). No `MeshPhysicalMaterial`. Transparent `DoubleSide` materials set `forceSinglePass = true` (no second program). Persistent materials that outlive a match register with `registerPersistentMaterial`; never share one material between an `InstancedMesh` and a plain `Mesh` (three keeps both programs). Geometries that should share a program carry the same attribute set (e.g. glow / trim / pad / visor geometries have no normals).
8. Fog (`THREE.Fog`, linear) per theme; camera `near = 0.05`, `far = 150`.
9. No `scene.traverse` per frame, no `Raycaster` against the level (use `CollisionWorld`), UI raycasts only against the handful of panel meshes.

### 2.5 Quality presets (`Settings.quality`)
| Preset | Framebuffer scale | Foveation | Level material | Point light | Particle caps | Bake AO |
|---|---|---|---|---|---|---|
| `performance` | 0.9 | 1.0 | Lambert | no | density 0.6 (pool capacities 512 / 64 kept) | yes, 2 m cells |
| `balanced` (default) | 1.0 | 0.6 | Standard + env, packed relief on floors and walls | no | 512 / 64 | yes |
| `quality` | 1.2 | 0.3 | Standard + env, packed relief also on metal | yes | 512 / 64 | yes |

Foveation and framebuffer scale come from `XR_QUALITY` in `xr/XRSession.ts`; `setFramebufferScaleFactor` only applies to the next XR session. Foveation follows a preset change at once (`XRSessionManager.setQuality`), so a new framebuffer scale needs leaving and entering VR. Quality changes made in the menu apply to the next match (`App.syncMenuQuality`). `Settings.refreshRate` (72 | 90) is applied via `session.updateTargetFrameRate()` if `session.supportedFrameRates` contains it, live in XR. The pooled point light of the `quality` preset is added by `FxDirector.setQuality()` before the precompile; `App` keeps a zero-intensity `menuLight` in the lobby and during loading frames in that preset so the lobby, transition and match have the same light count (a changed light count recompiles every lit material).

### 2.6 Measuring
- `debug/StatsPanel.ts`: FPS, frame interval, sim ms, draw calls, triangles, programs, geometries, textures as DOM overlay of the browser window (`?stats=1`, `?debug=1`, setting `showStats`). In VR its counts are both eyes together.
- `debug/PerfMonitor.ts`: developer view for headset tests, `?perf=1` or the setting `showStats`. `App.perf` is null otherwise, so a normal game runs none of it. Records every match on its own: real frame intervals (median, p95, p99, max, late frames), script and sim time, GPU time where `EXT_disjoint_timer_query_webgl2` exists (feature detected), draw calls and triangles **per eye**, active bots and projectiles, programs, texture estimate, framebuffer size, foveation, heap. Fixed-memory histograms (`debug/frameStats.ts`, 0.1 ms steps). Head-locked readout in VR (one draw call per eye, `debug/PerfPanel.ts`), "Save report" / "Copy report" in the window, `__game.perf()` for scripts. Test plan: `docs/final-graphics-audit/QUEST-TEST.md`.
- `scripts/final-audit/`: pictures of ten kinds of views per arena (`capture.mjs`, `compare.py`), overdraw, GL calls and stereo counts (`perf.mjs`), garbage (`alloc.mjs`), leaks over 24 switches (`leaks.mjs`), coplanar surfaces (`coplanar.mjs`), developer view (`diagnostics.mjs`).
- `renderer.info.render.calls` after a desktop render equals the **per-eye** count; the smoke test asserts it (§11).

### 2.7 Measured (desktop headless, 2026-12-20) - T5.1
Environment: headless Chromium (SwiftShader, so **no GPU timings**), Node 22 for sim / nav / bake. Draw calls are per eye (desktop render). "Before" = the M4/M5 tree at the start of T5.1, "after" = this pass. Rows marked **Quest** cannot be measured here and still need a headset (`chrome://inspect`, Stats panel with `showStats`).

| Metric | Budget (§2.2/§2.3) | Before | After (desktop) | Quest |
|---|---|---|---|---|
| Shader programs, in a match (`renderer.info.programs`) | <= 24 target, 32 limit | 28-29 (35 with real menu to match flow) | **21-22** balanced (smoke: 22 on every arena + proto + firefight) | check first XR frame compile |
| Programs after menu preset changes (balanced, quality, performance, balanced) | no growth | 11, 22, 24, 24 in the menu; 41, 49, 52 after full flows | **11, 11, 11, 11** in the menu; match 21-24 in every preset | - |
| Draw calls, proto scripted run | <= 80 | 28 (peak 29) | 26 (peak 27) | x2 issued (no multiview) |
| Draw calls, firefight proto (8 shooters, 60 s) | <= 60 | avg 33.1, peak 35 | avg 31.1, peak 33 | - |
| Draw calls, arenas, 3 medium bots, 90 s (foundry / reactor / spire) | <= 80 | 24 / 24 / 26 (peak 25 / 25 / 26) | 22 / 23 / 25 (peak 24 / 24 / 25) | - |
| Draw calls, arenas, 7 nightmare bots, 60 s | <= 80 | 24 / 25 / 26 (peak 28 / 28 / 29) | 23 / 24 / 25 (peak 27 / 27 / 28) | - |
| Triangles per eye (arena, balanced) | <= 150 k | 48.9 k / 57.6 k / 29.0 k | 48.9 k / 57.6 k / 29.0 k (unchanged) | - |
| Particle peak, 7 nightmare bots (additive / alpha) | 512 / 64 | 314-469 / 46-60 | 315-403 / 46-57 (firefight 481 / 54); **0 dropped, 0 stolen** on every arena, seeds 1-4 | - |
| Allocation rate, firefight proto (8 shooters, 30 s window, V8 sampling heap profiler, per sim-second) | ~0 in hot paths | 1.56 MB/s | **~0.97 MB/s (-38 %)** (includes the harness and three.js uniform upload boxing at ~15 renders / s) | JS heap / GC pauses in the Chrome timeline |
| Allocation rate, 7 nightmare bots on foundry (per sim-second) | - | not measured | 1.3 MB/s, dominated by the AI tick and V8 number boxing in cold (non-optimised) code | - |
| Nav generation, first call in a fresh process (Node; foundry / reactor / spire) | no hard target (was <= 150 ms on Quest; dropped, 1-5 s load is fine) | 127 / 212 / 148 ms | **94 / 95 / 63 ms** (browser first build: 26 / 43 / 13 ms vs 43 / 71 / 21 ms before) | desktop x 3-4: warm 70-90 ms, cold 190-380 ms; **measure** |
| Nav generation, warm median | - | 34 / 48 / 18 ms | 24 / 22 / 15 ms | - |
| Geometry build (1 m cells; foundry / reactor / spire) | - | 18 / 19 / 9 ms (2 m cells 10 / 8 / 5 ms) | unchanged | x 3-4 |
| Vertex bake (foundry / reactor / spire) | <= 800 ms on Quest | 65 / 40 / 16 ms | unchanged | x 3-4 = 60-230 ms expected |
| `scene.updateMatrixWorld()` per call (95 objects, 82 auto-update) | - | 8-13 us | unchanged (level group is already static) | - |

Where the programs went (T5.1): hit indicators, beams and every other transparent `DoubleSide` material now render single-pass (`forceSinglePass`, no BackSide program); the weapon / pickup / viewmodel glow material shares the level trim program (`shareGlowProgram`); glow, charge, trim, pad, visor and hit-marker geometries carry the same attribute set (no normals) so they hit the same program; instanced bot weapons use their own Lambert material (a material alternating between `InstancedMesh` and `Mesh` re-derived its program every draw and held two programs); lobby pylons carry a 1x1 white map to join the platform program; the debug draw lines are built only when `?debug` / `?nav` asks for them (2 LineBasic programs and the collider mesh build). On a preset change `GameRenderer.releasePrograms()` disposes every scene material and the persistent weapon / level materials before the recompile, because three keeps every program a material ever compiled until `dispose()`.

Allocation fixes (T5.1): `BufferAttribute.addUpdateRange` / `clearUpdateRanges` (new range object, `length = 0` array reallocation, sort comparator) replaced by `persistentRange()` for the particle pools, glow sprites and floor discs; pickup `look()` cached; `for...of` removed from `World.step`, match / status / projectile / movement / weapon loops and `BotViews.sync` (iterator objects in non-optimised tiers); `GameAudio` fills one scratch `PlayOptions` per call (the engine reads it synchronously and never keeps it). UI panels already redraw only when their snapshot changed (HUD 10 Hz, feed 10 Hz, announcements 20 Hz, scoreboard 5 Hz, wheel and ammo display on change).

Overdraw: `Particles` caps round sprites at 0.8 of the view distance in size (`PARTICLE_SCREEN_CAP`), so a rocket explosion at point blank no longer fills the screen with additive overdraw (cost cap only; the comfort side of the flash is T5.4). Static level meshes are not re-matrixed (`matrixAutoUpdate = false`); `scene.updateMatrixWorld()` costs 8-13 us per call, so no further culling work was needed.

**Quality presets, measured** (7 nightmare bots, 60 s, per eye): draw calls are identical in every preset (23 / 24 / 25 on foundry / reactor / spire); `performance` cuts what the GPU pays per frame instead: triangles 26.7 k / 28.1 k / 18.7 k vs 51.3 k / 59.6 k / 29.4 k in `balanced` (-48 % / -53 % / -36 %, 2 m bake cells), Lambert instead of Standard + env, particle density 0.6 (additive peak 234-303 vs 315-422), no pooled point light, and 0.81x the pixels of `balanced` (framebuffer scale 0.9) with foveation 1.0; `quality` renders 1.44x the pixels (scale 1.2) with the pooled point light and the same geometry as `balanced`. Programs stay 21-24 in all presets.

**Expected 90 Hz headroom (to confirm on Quest).** CPU per frame, desktop: view update 0.08 ms (firefight), simulation plus views 3.7-4.4 ms per sim-second with 3 medium bots and 9-14 ms per sim-second with 7 nightmare bots (0.15-0.25 ms per 60 Hz tick), 22-28 draw calls per eye. Even x4 for the Quest CPU this is well inside the 11.1 ms budget of §2.2; the open question is the GPU: 29-60 k triangles per eye, 0.81x-1.44x of the base resolution and the additive overdraw. Expectation: `performance` holds 90 Hz with margin (fewest pixels, fewest triangles, Lambert), `balanced` is the 72 Hz default with likely 90 Hz headroom in the smaller arenas (spire), `quality` is expected to need 72 Hz.

**Still needs Quest measurement:** GPU frame time per preset and arena at 72 / 90 Hz; real nav / bake / map-build times on the device (nav is a single long task of 60-300 ms behind the fader; acceptable under the 1-5 s load-time decision, so no time-slicing is planned); first-XR-frame shader compile (XR render target colour space); GC pauses and JS heap in a 10 minute match; overdraw cost of explosions and ring / glow sprites (GPU) and whether the 0.8 screen cap is enough; foveation level and framebuffer scale per preset; BatchedMesh multi-draw support for the pickups.

---

## 3. Module layout

```
src/
  main.ts                    Bootstrap: create App, parse URL params, install debug hook.
  app/
    App.ts                   Owns GameRenderer, XRSessionManager, PlayerRig, inputs, UiManager, AppAudio, menus, lobby;
                             top-level state machine (boot→menu→loading→match→results); the frame loop (§5);
                             settings persistence and application; per-map collider + nav cache.
    GameSession.ts           One match: World, BotManager, level / bot / pickup / projectile views, FxDirector, Viewmodel,
                             HUD, wheel, kill feed, announcements, scoreboard, results, vignette, fader, GameAudio, haptics
                             wiring; buildMapAssets(mapId) (colliders + nav, reused across rematches); advance / stepSim /
                             updateViews / dispose; rematch = dispose + new session.
    AppAudio.ts              App-lifetime audio: AudioEngine + Ambience + Announcer; prepare() at boot, unlock() on the first gesture.
    ControllerNotice.ts      "Use your controllers" panel (hand tracking only / no controller).
    playerCommand.ts         PlayerCommandBuilder: InputActions (per frame) → ActorCommand (per tick), edge latching, recenter.
  core/
    types.ts                 Shared string unions & ids (ActorId, MapId, WeaponId, …), Vec3T, WEAPON_ORDER, MAP_IDS / THEME_IDS / DIFFICULTY_IDS / MOVE_SPEED_IDS.
    loop.ts                  FixedStepper (accumulator, max steps, alpha).
    events.ts                EventBus<E> (typed, generic, no sim imports).
    pool.ts                  Pool<T>, RingBuffer<T>.
    rng.ts                   Rng (mulberry32) + helpers; the only randomness source for sim/ai.
    math.ts                  clamp, lerp, damp, wrapAngle, angleDiff, yawOf, forwardFromYaw, rightFromYaw, smoothstep.
    time.ts                  FrameClock (performance.now based, client only), FpsMeter.
  config/
    constants.ts             Simulation, movement, combat and AI-budget constants (§4.2).
    weapons.ts               WeaponDef + WEAPONS table (§4.8).
    pickups.ts               PickupDef + PICKUPS table (§4.9).
    powerups.ts              Random power-ups: times, strengths, colours (§4.9).
    variants.ts              Match variants: the one table of what each of them changes (§4.9a).
    survival.ts              Survival: lives, pauses, pace per difficulty, special waves, bot traits, skill ladder (§4.9b).
    climb.ts                 Climb: map, fall, target bonus, medal times per move speed (§4.9c).
    campaign.ts              Campaign: chapters, squads, commanders, scale per difficulty, the Core (§4.9d).
    radio.ts                 Radio lines in three languages and which moment they belong to.
    difficulty.ts            DifficultyProfile + DIFFICULTY table (§8.6).
    match.ts                 MatchConfig defaults, option lists, validateMatchConfig().
    settings.ts              Settings type, defaults, load/save/validate (localStorage adapter).
    records.ts               Best values per arena, difficulty and variant (§4.15a).
    survivalRecords.ts       Best survival runs, a store of their own (§4.15a).
    climbRecords.ts          Best climb per move speed with its times at the checkpoints and its ghost (§4.15a).
    campaignRecords.ts       Progress of the campaign: wins, best time and lives per chapter and difficulty (§4.15a).
    ghost.ts                 Recorder and player of a way: five positions a second, 7 bytes each, base64.
    botNames.ts              Original bot names + identity colours.
    announcer.ts             Announcer line ids → text (used by Announcer and scripts/gen-announcer.mjs).
    announcerLocales.ts      German and Polish announcer texts with their level trims.
    language.ts              Language list, own names, detection from the browser.
  i18n/                      Texts in German and Polish (`de.ts`, `pl.ts`), lookup and plural forms (`i18n.ts`, §4.20), story of the campaign (`story.ts`).
  sim/                       Pure simulation. May import three math classes only (Vector3, Quaternion, Box3…).
    World.ts                 World state + step() orchestration (fixed order, §4.6).
    Actor.ts                 Actor class (player, bot, dummy).
    ActorCommand.ts          ActorCommand type + create/copy/clearEdges.
    events.ts                GameEvent union.
    tracking.ts              Player rig resolution: turn pivot, roomscale follow, world aim/eye (§6.3). Also bot aim resolution.
    movement.ts              Quake-style movement: friction, accel, jump, step-slide, ground snap (§7).
    collision/Brush.ts       Convex brush (planes + AABB) and builders: box, ramp, cylinder, obb.
    collision/trace.ts       TraceResult, box-vs-brush and ray-vs-brush trace.
    collision/CollisionWorld.ts  Static brushes + uniform XZ grid; traceBox/traceRay/testBox.
    collision/capsule.ts     Ray vs capsule, segment/point helpers (actor hit volumes).
    weapons.ts               Per-actor weapon state machine: switch, reload, cooldown, fire dispatch, ammo regen.
    hitscan.ts               Hitscan rays (spread, pellets, pierce) vs world + actors.
    projectiles.ts           Projectile pool, swept movement, impact, splash.
    damage.ts                applyDamage (armor, self-damage, spawn protection, knockback) → match.killActor.
    pickups.ts               Pickup instances, touch, give rules, respawn timers.
    powerups.ts              Random power-ups: when, where, which; effect start and end.
    jumpPads.ts              Pad triggers + launch velocity computation.
    spawns.ts                Spawn point selection, respawnActor().
    status.ts                Decay, pulse ammo regen, spawn protection expiry, kill volume, respawn timers.
    survival.ts              Waves, reinforcements, lives, end of a run; `hostile` (§4.9b).
    climb.ts                 Checkpoints, clock, falls, targets, flight back down (§4.9c).
    campaign.ts              A chapter on top of the survival rules: commander, moments of the story, end (§4.9d).
    core.ts                  The Core: circle, stages, anchors, three attacks.
    lifts.ts                 Platforms that move their brushes and carry whoever stands on them.
    waveSpawns.ts            Spawn choice in survival: out of the player's sight, never beside them.
    match.ts                 Match phases, scoring, kill bookkeeping, multi-kills/sprees/lead/frags-left events.
  ai/
    navgraph/NavGraph.ts     Nodes, links, nearest-node grid, findPath (wraps AStar).
    navgraph/generate.ts     generateNavGraph(map, col): sampling + link tests + pad links + hints.
    navgraph/astar.ts        AStar with binary heap and reusable typed-array buffers.
    BotManager.ts            Owns brains and the PathQueue; per-tick scheduling of think slices, LOS budget, path budget.
    BotBrain.ts              State machine (roam / seekItem / engage / chase / retreat / dead) → ActorCommand.
    perception.ts            Time-sliced LOS checks, visibility cache, memory, hearing.
    pressure.ts              Survival: who may shoot at the player at the same time (§8.3).
    aim.ts                   Aim model (reaction delay, error process, turn-rate limit, leading).
    combat.ts                Weapon choice by range, strafing / dodging, fire decision.
    goals.ts                 Item desirability scoring.
    steering.ts              Path following, corner smoothing, stuck detection, ledge safety.
  maps/
    MapDef.ts                Map definition types (§4.12).
    helpers.ts               Authoring helpers: box(), ramp(), platform(), rotate180(), mirrorX(), ring8(), …
    registry.ts              MAPS: Record<MapId, MapDef>, MENU_MAPS list.
    proto.ts                 Greybox test map (debug only).
    foundry.ts               Arena "SLAGWORKS".
    reactor.ts               Arena "CRYO REACTOR".
    spire.ts                 Arena "VOID SPIRE".
    temple.ts                Arena "GALE TEMPLE".
    district.ts              Arena "RAIN DISTRICT".
    archive.ts               Arena "SUNKEN ARCHIVE".
    caravan.ts               Arena "LAST CARAVAN".
    caldera.ts               Arena "DEEP CALDERA".
    meridian.ts              Arena "FROST MERIDIAN".
    canyon.ts                Arena "CONDOR CANYON".
    academy.ts               Arena "SPELLWICK HALL".
    highline.ts              Course "HIGHLINE" of the climb: decks, railings, checkpoints, targets as tables.
    validate.ts              validateMap(map, col): structural checks used by tests and ?debug.
    builders/colliders.ts    MapDef → Brush[].
    builders/geometry.ts     MapDef → merged BufferGeometry per MatSlot (uv, normals, vertex colours, edge glow).
    builders/separate.ts     Lifts coplanar overlapping faces apart (no depth fighting); last step of geometry.ts.
    slope.ts                 Slope of the ramp / stairs under a floor point: no item base there, respawn ring lies along it.
    builders/bake.ts         Vertex lighting / AO bake into vertex colours.
    builders/bakeCache.ts    Table of baked vertices: equal position and normal are traced once.
    builders/bakeRays.ts     Rays of the bake: solids and lamps presorted per block of space, results equal traceRay.
    builders/steelwork.ts    Shared low-poly fabrication tools (Frame, faces, finishes) that write into the level streams.
    builders/foundry*.ts     SLAGWORKS visuals: Details (entry), Plant (furnace, exhaust, cooling, cargo), Structure.
    builders/reactor*.ts     CRYO REACTOR visuals: Details (entry), Core, Sectors.
    builders/spire*.ts       VOID SPIRE visuals: Details (entry), Forge, Stations, Parts (shared pieces).
    builders/temple*.ts      GALE TEMPLE visuals: Details (entry), Rooms, Halls, Parts (masonry, signs, wind fittings).
    builders/district*.ts    RAIN DISTRICT visuals: Details (entry, glow slots), Streets, Rooms, Roofs (monorail, fish, skyline), Parts.
    builders/archive*.ts     SUNKEN ARCHIVE visuals: Details (entry, railings, pedestals), Hall (floors, walls, studies, dome, sea), Shelves, Globe (with bridges and tables), Parts.
    builders/caravan*.ts     LAST CARAVAN visuals: Details (entry), Rock (canyon, cliffs, grass), Wreck (hulls, spine, engine, cockpit), Post (market, towers, bridges, pads), Skin (rock strata, shadow-aligned grid), Parts.
    builders/caldera*.ts     DEEP CALDERA visuals: Details (entry), Rock (vent, islands, needle), Skin (basalt columns, hexagonal paving), Lava (lake and fall), Station (shields, girders, pumps, laboratory, crystals), Parts (railings, pads, numerals, signs).
    builders/meridian*.ts    FROST MERIDIAN visuals: Details (entry), Snow (snow, rock, ice, lake, flakes), Masonry (drum, arms, terraces, bridges, props), Dome (shell, telescope), Parts (lamps, windows, railings, pads).
    builders/canyon*.ts      CONDOR CANYON visuals: Details (entry), Rock (strata, ground, boulders), River (water, fall, condors), Vista (far walls, buttes, plain), Works (skywalks, bridges, ruin, boat, props, pads).
    builders/academy*.ts     SPELLWICK HALL visuals: Details (entry), Hall (dais, tables, fireplaces, trusses, floating candles), Wings (cellar, library, stairs, galleries), Castle (battlements, towers), Parts (arches, windows, sconces, banners, portraits, pads).
    builders/highline*.ts    HIGHLINE visuals: Details (tower, roofs, decks, railings, cranes), Parts (bars, lattice, slabs, rings).
  render/
    Renderer.ts              GameRenderer: WebGLRenderer, scene, camera, quality, stats, precompile.
    themes.ts                Theme table per ThemeId (palette, fog, lights, material specs).
    materials.ts             Shared material library per theme & quality.
    textures.ts              Procedural DataTextures built from greyscale buffers, no canvas needed (panels, grate, hazard, tiles, grid, plain, noise, glow).
    environment.ts           Lights, fog, shared PMREM env map (from three's RoomEnvironment), per theme; exposure.
    Sky.ts                   Gradient sky dome ShaderMaterial (+ stars, nebula, ringed planet for spire, city skyline for the district, light shafts and surface for the archive, low sun and mesas for the caravan, moon behind ash clouds for the caldera, northern lights and snowy ridges for the meridian, midday sun and clouds for the canyon, moon and a violet river of stars for the academy; no dome in the roofed arenas).
    LevelView.ts             Builds / disposes the arena meshes from MapDef + theme.
    course/SkylineView.ts    City below HIGHLINE: one mesh, one shader without textures (§9.12).
    course/landmarks.ts      What stands and moves in that city: crowns, neon, three towers, bridge, wheel, airship, birds. Pure geometry.
    course/CourseView.ts     Hoist, balloons, light over the next checkpoint, glass panes, ghost.
    LobbyView.ts             Ready room around the menus: display with the chosen arena, weapon rack, floor plan hologram.
    lobby/                   Its construction, pure: kit (finishes, plates, bars), room, fittings, build (geometry + baked
                             light), armory (the five weapons merged into two draw calls).
    BotViews.ts              Instanced robot parts, grip transforms and event routing.
    BotAnimation.ts          Per-actor gait, posture and combat response.
    BotLegIK.ts              Two-link solve and joint centres shared with the armour shader.
    BotGround.ts             Visible support brushes and tread queries.
    BotShadows.ts            One instanced batch of soft receiver-clipped contacts.
    botArmor.ts              Faceted hulls, indexed geometry, paint mask and Lambert patch.
    botSurface.ts            Deterministic mipmapped R8 armour atlas.
    PickupViews.ts           One BatchedMesh of pickup holograms, bob/spin, respawn visibility; halos / pedestal rings via GlowSprites / FloorDiscs.
    powerModels.ts           Holograms of the four random power-ups.
    PowerAura.ts             Glow, floor ring and sparks around opponents with a power-up (quads in GlowSprites).
    JumpPadViews.ts          Animated pad rings (FloorDiscs).
    ProjectileViews.ts       Rocket mesh, plasma bolts (sprites), trail emission.
    Reticle.ts               Weapon reticle at the real hit point, opponent cue, hit markers.
    reticleShapes.ts         Reticle and marker geometry (one buffer, state = index range).
    interp.ts                Interpolation helpers (lerpVec3, lerpAngle).
    effects/Particles.ts     Instanced billboard particle systems (additive 512 + alpha 64).
    effects/GlowSprites.ts   One additive InstancedMesh for every non-simulated glow quad (flashes, rings, halos, plasma, rocket flares).
    effects/FloorDiscs.ts    One additive InstancedMesh of floor discs (jump-pad rings, pedestal respawn rings).
    effects/FxAtlas.ts       Procedural 4×4 effect atlas shared by particles and glow sprites.
    effects/Beams.ts         Rail beams and hitscan tracers (ribbon pool, 32).
    effects/MuzzleFlash.ts   Muzzle flashes (drawn through GlowSprites).
    effects/updateRange.ts   persistentRange(): allocation-free partial attribute uploads.
    effects/Snow.ts          Christmas mode only: snowball model and the balls drawn along hitscan shots.
    effects/FxDirector.ts    Owns the effect objects plus Pickup/Pad/ProjectileViews; GameEvent → effect spawning (impacts, explosions, beams, flashes).
    viewmodels/weaponModels.ts  Procedural geometry for the 5 weapons (viewmodel, pickup and bot LODs).
    viewmodels/Viewmodel.ts  Player weapon: attachment, switch/recoil/reload animation, on-gun ammo display.
  xr/
    XRSession.ts             XRSessionManager: support check, enter/exit, frame rate, foveation, visibility.
    PlayerRig.ts             Rig hierarchy (root / offset / camera), follows the player actor, tracking↔world.
    XRInput.ts               XRInputSource gamepads → InputActions (handedness, deadzones, snap turn, wheel).
    wristBadge.ts            Emblem on the wrist dock while a menu is open (pure geometry).
    ControllerModels.ts      Procedural off-hand controller ("bracer wand" with wrist dock under the HUD) — no CDN models.
    Vignette.ts              Comfort vignette mesh + strength model.
    Fader.ts                 Full-view fade (black / red) for respawn, loading, pause.
    haptics.ts               Haptic pulse helper (gamepad.hapticActuators[0].pulse), UI ticks.
    GameHaptics.ts           GameEvent → short pulse patterns with priorities per hand.
  input/
    InputActions.ts          InputActions type + createInputActions/resetEdges.
    DesktopInput.ts          Keyboard, mouse, pointer lock → InputActions.
    bindings.ts              Button index tables (xr-standard mapping) and desktop key codes.
    stick.ts                 Deadzone, snap-turn trigger state machine, flick detection (pure).
    gazeTurn.ts              Turning with the gaze: head-to-body angle, turn rate, learned controller angle (pure).
    wheel.ts                 wheelSectorFromStick() (pure).
  ui/
    Panel.ts                 Canvas-texture panel base class (dirty flag, max redraw rate, widget hit test).
    widgets.ts               Widget rectangles: hit test, slider values (pure).
    theme.ts                 Small text helpers (clock, colour to CSS).
    UiManager.ts             Screen stack, routes pointer rays to the active panels.
    Pointer.ts               Laser pointer visuals + ray-vs-panel intersection.
    menu/                    Menu design kit: kit (plate, blade buttons, options, sliders, text), brand (emblem, word mark),
                             icons, focus (keyboard navigation), arenaInfo, previews (public/previews), tips.
    MainMenu.ts              Home: start, arena, rules, records, settings, leave; owns the match setup.
    ArenaSelect.ts           Arena cards with pictures from the game.
    RecordsScreen.ts         Best values of all arenas for one mode, difficulty and variant.
    MatchRules.ts            Variant, bots, difficulty, limits, speed, knockback: every value directly selectable.
    MatchSetup.ts            Options, steps and wording of the match setup (pure).
    SettingsMenu.ts          Graphics / audio / controls / VR comfort / gameplay / accessibility.
    LoadingScreen.ts         Arena picture, description, tip and the real steps of the load.
    PauseMenu.ts             Resume / settings / restart / back to the lobby, state of the match.
    Hud.ts                   Player HUD: three screen panels (desktop) or one wrist panel (VR) over shared state.
    hud/                     Design system "shear & notch": tokens, type (stroke font), shapes, icons, layout;
                             state logic: model, messages, survival; panels: vitals, weapon, header, wrist, gunPlate.
    WeaponWheel.ts           Radial weapon wheel at the dominant hand.
    KillFeed.ts              Kill feed panel.
    Announcements.ts         Headline and ticker lane with priorities (countdown, lead, streaks, subtitles).
    Scoreboard.ts            Hold-to-show scoreboard.
    ResultsScreen.ts         Match end: outcome, how it was decided, table, own summary with new records, Rematch / Lobby.
    SurvivalResults.ts       End of a survival run: wave, frags, time, hit rate, new records.
    ChapterSelect.ts, Briefing.ts, CampaignResults.ts  Campaign: chapters, briefing, end of a chapter with the next briefing.
    RadioPanel.ts            Who speaks on the radio, and what.
    ClimbResults.ts          End of a climb: time, medal, falls, targets, distance to the best run.
    HitIndicators.ts         Damage direction crescents (light / heavy).
    EnemyLocator.ts          Survival: arrow or marker to the last enemy of a wave.
    minimap.ts               Top-down map thumbnail drawn from MapDef.
    DesktopOverlay.ts        Title screen (DOM): word mark, "Enter VR", "Play on desktop", controls, errors.
  audio/
    AudioEngine.ts           AudioContext, buses, listener, voice pool with priorities, ducks, output stage.
    GameAudio.ts             GameEvent → positioned SFX; footsteps; local player feedback sounds.
    acoustics.ts             Material per map surface and theme; one-ray occlusion.
    spatial.ts               Pure functions: distance level, air and direction lowpass, bearing, soft clip curve.
    mix.ts                   Loudness plan: tier and target loudness of every match sound.
    Announcer.ts             Queue + priorities + cooldowns; clip playback (WebAudioAnnouncerPlayer); speechSynthesis fallback.
    MusicPlayer.ts, songs.ts Christmas mode only: synthesized songs, scheduled ahead on the ambience bus (started by AppAudio).
    Ambience.ts              Per-theme looping ambience (lobby + 7 arenas), owns ArenaSound.
    ArenaSound.ts            Machines and hall events of an arena, outside the voice pool.
    arenaSounds.ts           Their positions, ranges and pauses (SLAGWORKS, CRYO REACTOR, VOID SPIRE).
    synth/dsp.ts             Pure DSP on Float32Array (oscillators, noise, envelopes, biquads, distortion).
    synth/recipes.ts         SfxId union + table of all sounds; menu sounds and beds.
    synth/{weapons,impacts,arena,parts}.ts  Recipes of package 11 and their shared parts.
    synth/sfxBank.ts         Renders all recipes into AudioBuffers at load.
  debug/
    debugHook.ts             window.__game API (§4.19).
    params.ts                URL parameters.
    StatsPanel.ts            Performance overlay.
    PerfMonitor.ts           Developer view for headset tests (§2.6), with PerfPanel.ts (VR readout), frameStats.ts, gpuTimer.ts, textureMemory.ts.
    DebugDraw.ts             Line rendering of nav graph, colliders, bot paths.
  types/
    webxr-augment.d.ts       Reserved for missing XR typings; currently empty (`@types/webxr` covers what is used).
scripts/
  smoke.mjs                  Headless Playwright smoke test (§11.2).
  gen-announcer.mjs          Offline announcer clip generation (espeak-ng + ffmpeg).
  gen-radio.mjs              The same for the radio of the campaign, two voices.
  campaign-screenshots.mjs   Every state of the campaign, desktop and simulated XR, with draw calls (options in the file).
  screenshots.mjs            Headless per-arena screenshots (11 PNGs) for visual review.
  lighting-screenshots.mjs   Fixed cameras in the game renderer: arenas, weapons, pickups (label, preset, shot, map filters).
  lighting-budget.mjs        `npm run test:lighting`: 30 loads with 10 bots, asserts draw calls, triangles, programs, texture bytes, no growth.
  lighting-benchmark.mjs     Compares with a reference checkout: layout equality (`--check-layout`) and build times.
  bot-screenshots.mjs        Fixed enemy poses.
  animation-screenshots.mjs  Fixed-step enemy animation sequences.
  polish-match.mjs           Match captures from the production build, all weapons.
  spire-match.mjs            Match captures of VOID SPIRE.
  spire-soak.mjs             Five-minute bot simulation compared tick by tick with a reference checkout.
  survival-screenshots.mjs   Every state of the survival mode, desktop and simulated XR (options in the file).
  survival-perf.mjs          Cost of wave starts, draw calls and constant programs during waves, per arena (build first).
  highline-screenshots.mjs   Fixed views along the course, menus, flight and end of a climb, desktop and simulated XR.
  highline-perf.mjs          Budgets of HIGHLINE at every checkpoint in all presets, a fall and the flight (build first).
public/audio/announcer/*.ogg Generated announcer clips (35 files per language, Ogg Opus, mono, 36 kbps).
tests/                       Vitest, mirrors src/ (tests/sim/…, tests/ai/…, tests/balance/… incl. gated soak / sweep), environment "node".
docs/                        HANDOFF.md (state, open work), INTEGRATION_NOTES.md (M1–M5 change log), work/ (one note per branch), one report folder per graphics package.
.github/workflows/static.yml Typecheck + test + build → GitHub Pages on push to main (§12).
```

### 3.1 Dependency rules
```
core  ←  config  ←  maps(MapDef, data, helpers)  ←  sim  ←  ai
                                    ↑               ↑
                     maps/builders/colliders ──────┘ (imports sim/collision)
render, xr, input, ui, audio   →  may import core, config, maps, sim, ai (read sim state; never mutate it,
                                   except via ActorCommand)
app, debug                     →  anything
```
- `core`, `config`, `maps` (except `builders/geometry.ts`, `builders/bake.ts`), `sim`, `ai` **must not** import `render/`, `xr/`, `input/`, `ui/`, `audio/`, `app/`, `debug/`, and must not touch `window`, `document`, `performance`, `localStorage`, `Math.random` or `Date`. They run under Vitest's `node` environment. `tests/architecture.test.ts` enforces this by scanning import lines and globals.
- three.js math classes are allowed everywhere. `maps/builders/geometry.ts` may use `BufferGeometry` (works in Node) but not materials. `maps/builders/colliders.ts` and `maps/validate.ts` may import `sim/` (never `ai/`); map data files import only `maps/MapDef.ts`, `maps/helpers.ts` and `core/`.
- No default exports, no barrel `index.ts` files, no TypeScript `enum` / `const enum` (use string unions), no circular imports.
- Stateful systems are classes; simulation subsystems are plain functions `updateX(world: World): void` operating on `World`.

---

## 4. Key interfaces

### 4.1 Shared types — `core/types.ts`
```ts
export type Vec3T = readonly [number, number, number];
export type ActorId = number;                       // index into World.actors; -1 = none / world
export type MapId = 'proto' | 'foundry' | 'reactor' | 'spire' | 'temple' | 'district' | 'archive' | 'caravan' | 'caldera' | 'meridian' | 'canyon' | 'academy';
export type ThemeId = 'grey' | 'foundry' | 'reactor' | 'spire' | 'temple' | 'district' | 'archive' | 'caravan' | 'caldera' | 'meridian' | 'canyon' | 'academy' | 'lobby';
export type WeaponId = 'pulse' | 'shotgun' | 'plasma' | 'rocket' | 'rail';
export const WEAPON_ORDER: readonly WeaponId[] = ['pulse', 'shotgun', 'plasma', 'rocket', 'rail']; // slots 1..5
export type DifficultyId = 'easy' | 'medium' | 'hard' | 'nightmare';
export type MoveSpeedId = 'comfort' | 'standard' | 'fast';
export type Hand = 'left' | 'right';
export type SurfaceKind = 'metal' | 'grate' | 'concrete' | 'energy';
export type PowerKind = 'powerDamage' | 'powerShield' | 'powerDrain' | 'powerAmmo'; // random power-ups, never placed by a map
export type ItemKind =
  | 'health' | 'mega' | 'armorShard' | 'armorLight' | 'armorHeavy'
  | 'weaponShotgun' | 'weaponPlasma' | 'weaponRocket' | 'weaponRail'
  | 'ammoPulse' | 'ammoShells' | 'ammoCells' | 'ammoRockets' | 'ammoSlugs';
export type PickupKind = ItemKind | PowerKind;
export type DamageCause = WeaponId | 'void' | 'world';
export type MatchPhase = 'countdown' | 'playing' | 'overtime' | 'ended';
export const GAME_TITLE = 'ArenaShooter';
// Also exported: MAP_IDS, THEME_IDS, DIFFICULTY_IDS, MOVE_SPEED_IDS (validation / menus).
```

### 4.2 Constants — `config/constants.ts`
```ts
// Simulation
export const SIM_HZ = 60;
export const SIM_DT = 1 / SIM_HZ;
export const MAX_STEPS_PER_FRAME = 4;          // beyond that, drop time (hitch protection)
// Body
export const HULL_HALF_WIDTH = 0.3;            // movement AABB half extent on x and z
export const HULL_HEIGHT = 1.7;                // AABB from feet (actor.pos.y) to +1.7
export const HIT_RADIUS = 0.32;                // hit capsule radius
export const BOT_EYE_HEIGHT = 1.6;
export const PLAYER_EYE_MIN = 0.9;             // clamp for tracked eye height (crouching shrinks the hit capsule)
export const PLAYER_EYE_MAX = 2.0;
// Movement (see §7)
export const GRAVITY = 18;
export const MOVE_SPEED: Readonly<Record<MoveSpeedId, number>> = { comfort: 3.5, standard: 5.0, fast: 6.5 };
export const GROUND_ACCEL = 30;
export const AIR_ACCEL = 3;
export const FRICTION = 20;                    // M1 review (VR comfort): stop from 5 m/s in ≈ 0.1 s; was 10 (≈ 0.21 s)
export const STOP_SPEED = 1.5;
export const JUMP_VELOCITY = 5.4;              // apex ≈ 0.81 m, airtime ≈ 0.6 s
export const STEP_HEIGHT = 0.45;
export const MIN_WALK_NORMAL_Y = 0.7;          // ≈ 45.6°
export const GROUND_PROBE = 0.06;
export const GROUND_SNAP = 0.5;                // max downward snap while walking down slopes/steps
export const COYOTE_TIME = 0.1;
export const JUMP_BUFFER = 0.12;
export const MAX_FALL_SPEED = 40;
export const PAD_AIR_LOCK = 0.35;              // after a pad launch: no ground snap / friction
export const PAD_RETRIGGER = 0.5;
export const ROOMSCALE_MAX_STEP = 2.0;         // larger head jumps (recenter) move the rig, not the body
// Combat
export const MAX_HEALTH = 100;
export const OVERHEAL_CAP = 200;
export const ARMOR_SOFT_CAP = 100;             // above: decays
export const ARMOR_CAP = 200;
export const ARMOR_ABSORB = 0.66;
export const DECAY_PER_SEC = 1;
export const SELF_DAMAGE_SCALE = 0.5;
export const SPAWN_PROTECTION = 1.0;           // s; cancelled when the actor fires
export const BOT_RESPAWN_DELAY = 2.0;
export const PLAYER_RESPAWN_MIN = 1.5;         // player may respawn with fire after this
export const PLAYER_RESPAWN_AUTO = 5.0;
export const DUMMY_RESPAWN_DELAY = 2.0;
export const VOID_CREDIT_WINDOW = 4.0;         // void death credited to last attacker within this window
export const MULTIKILL_WINDOW = 3.0;
export const COUNTDOWN_SECONDS = 3;
export const OVERTIME_MAX = 120;               // sudden death cap, then draw
export const MAX_BOTS = 10;                    // per match
export const MAX_ACTORS = MAX_BOTS + 1;        // player + bots (dummies only in debug, count against this)
export const MAX_PROJECTILES = 64;
// AI budgets
export const MAX_LOS_CHECKS_PER_TICK = 12;
export const MAX_PATHS_PER_TICK = 2;
export const MAX_THINKS_PER_TICK = 3;
export const ASTAR_MAX_EXPANSIONS = 2000;
```

### 4.3 InputActions — `input/InputActions.ts`
Produced once per **render frame** by `DesktopInput` or `XRInput`. All poses are in **tracking space** (= XR reference space = the local space of `PlayerRig.offset` minus the height offset; see §6.1).
```ts
import type { Vector2, Vector3, Quaternion } from 'three';
export interface TrackedPose { readonly position: Vector3; readonly quaternion: Quaternion; valid: boolean }
export interface TrackedRay { readonly origin: Vector3; readonly direction: Vector3; valid: boolean }

export interface InputActions {
  source: 'desktop' | 'xr';
  // Locomotion / turning
  readonly move: Vector2;          // x = strafe right, y = forward; deadzoned, |v| ≤ 1
  moveBasisYaw: number;            // tracking-space yaw of the gaze (XR) or 0 (desktop); the builder may swap in the body heading
  turnDelta: number;               // rad to turn this frame (snap step, smooth-turn rate × dt, desktop mouse X)
  snapTurn: boolean;               // turnDelta came from a snap
  gazeTurnDelta: number;           // XR, moveDirection 'head': rad to turn towards the gaze; applied only while the player can move (§6.4)
  pitchDelta: number;              // desktop only (mouse Y); XR: 0
  // Held
  fireHeld: boolean;
  jumpHeld: boolean;
  wheelHeld: boolean;
  scoreboardHeld: boolean;
  // Edges (true only in the frame they happened)
  firePressed: boolean;
  jumpPressed: boolean;
  quickSwitchPressed: boolean;
  reloadPressed: boolean;
  nextWeaponPressed: boolean;
  prevWeaponPressed: boolean;
  pausePressed: boolean;
  selectWeapon: WeaponId | null;   // desktop 1–5 or weapon-wheel release
  readonly wheelStick: Vector2;    // dominant stick while wheelHeld (for the wheel highlight)
  // Poses (tracking space)
  readonly head: TrackedPose;
  readonly aim: TrackedRay;        // XR: dominant controller target ray; desktop: camera forward
  readonly dominantGrip: TrackedPose;
  readonly offhandGrip: TrackedPose;
  // UI pointer (menus). XR: last hand that pulled its trigger; desktop: mouse ray. Tracking space.
  readonly pointer: PointerRay;    // TrackedRay & { hand: Hand | 'mouse'; selectPressed: boolean; selectHeld: boolean }
}
export function createInputActions(): InputActions;
export function resetFrameEdges(a: InputActions): void;   // clears edge fields, turnDelta + snapTurn, gazeTurnDelta, pitchDelta, selectWeapon, pointer.selectPressed
```

### 4.4 ActorCommand — `sim/ActorCommand.ts`
Consumed once per **sim tick** by the simulation. Written by `PlayerCommandBuilder` (player) or `BotBrain.tick` (bots).
```ts
export interface ActorCommand {
  // Movement: wish vector in the frame given by moveYaw.
  moveForward: number;             // -1..1
  moveRight: number;               // -1..1, |(moveRight, moveForward)| ≤ 1
  moveYaw: number;                 // tracked: tracking-space yaw (world = actor.rigYaw + moveYaw); bots: world yaw
  jumpHeld: boolean;
  jumpPressed: boolean;
  // View / aim
  tracked: boolean;                // true for the local player (VR or desktop)
  turnDelta: number;               // tracked only; applied at tick start, pivot = head
  snapTurn: boolean;               // tracked only; disables rig interpolation for this tick
  readonly head: Vector3;          // tracked: head position, tracking space
  headYaw: number;                 // tracked: head yaw, tracking space
  readonly aimOrigin: Vector3;     // tracked: tracking space; bots: ignored (eye position is used)
  readonly aimDir: Vector3;        // unit; tracked: tracking space; bots: world space
  heightOffset: number;            // tracked only (seated / height setting)
  // Weapons
  fireHeld: boolean;
  firePressed: boolean;
  selectWeapon: WeaponId | null;
  cycleWeapon: -1 | 0 | 1;
  quickSwitch: boolean;
  reload: boolean;
}
export function createCommand(): ActorCommand;
export function copyCommand(src: ActorCommand, dst: ActorCommand): void;
export function clearEdges(cmd: ActorCommand): void; // jumpPressed, firePressed, selectWeapon, cycleWeapon, quickSwitch, reload, turnDelta, snapTurn
```
`PlayerCommandBuilder` (`app/playerCommand.ts`):
```ts
export class PlayerCommandBuilder {
  constructor(getSettings: () => Settings);
  /** Per render frame: OR edges, sum turnDelta, keep latest held states and poses. */
  accumulate(a: InputActions): void;
  /** Per sim tick: write into cmd. Edges and turnDelta go to the first tick after they happened, then reset. */
  writeTo(cmd: ActorCommand, canMove?: boolean): void; // canMove false (dead, countdown, match over): drops the gaze turn
  /** While menus / wheel are open: suppress fire, movement, weapon edges (turning is never suppressed). */
  setSuppressed(s: Suppression): void;                 // Suppression = { fire?, move?, weapons? }
  /** Recenter (reference-space reset): the head jump is absorbed by the rig, not read as roomscale walking. */
  markRecenter(): void;
  takeRecenter(): RecenterDelta | null;                // consumed by GameSession → applyRecenter(player, delta) (xr/PlayerRig.ts)
}
```

### 4.5 Actor — `sim/Actor.ts`
Plain class, allocated once per match (no ECS). Ids are stable indices; the player, if present, is id 0.
```ts
export type ActorKind = 'player' | 'bot' | 'dummy';
export type WeaponPhase = 'idle' | 'cooldown' | 'lowering' | 'raising' | 'reloading';
export interface WeaponSlot { owned: boolean; mag: number; reserve: number }

export class Actor {
  readonly id: ActorId; readonly kind: ActorKind; name: string; color: number;
  alive = false; respawnAt = 0; deathTime = 0;
  readonly pos = new Vector3();          // feet centre
  readonly prevPos = new Vector3();
  readonly vel = new Vector3();
  grounded = false; readonly groundNormal = new Vector3(0, 1, 0); groundSurface: SurfaceKind = 'metal';
  lastGroundedTime = -1; jumpBufferUntil = -1; padLockUntil = -1; padCooldownUntil = -1; takeoffSpeed = 0;
  // Tracked rig (player only)
  readonly rigOrigin = new Vector3(); readonly prevRigOrigin = new Vector3();
  rigYaw = 0; prevRigYaw = 0; heightOffset = 0;
  // Resolved view (world space, every tick, all kinds)
  eyeHeight = BOT_EYE_HEIGHT;
  readonly eyePos = new Vector3(); readonly aimOrigin = new Vector3(); readonly aimDir = new Vector3(0, 0, -1);
  viewYaw = 0; viewPitch = 0;
  // Status
  health = 0; armor = 0;
  readonly weapons: Record<WeaponId, WeaponSlot>;
  weapon: WeaponId = 'pulse'; pendingWeapon: WeaponId | null = null; lastWeapon: WeaponId = 'pulse';
  weaponPhase: WeaponPhase = 'idle'; weaponTimer = 0; ammoRegenTimer = 0;
  spawnProtectUntil = 0; lastAttacker: ActorId = -1; lastAttackerTime = -1; god = false;
  power: PowerKind | null = null; powerUntil = 0;   // active random power-up (§4.9)
  // Score / stats
  frags = 0; deaths = 0; kills = 0; suicides = 0; shotsFired = 0; shotsHit = 0; damageDealt = 0;
  spree = 0; multiKill = 0; lastKillTime = -1;
  stepAccum = 0;                          // footstep distance accumulator
  readonly cmd: ActorCommand = createCommand();
  readonly home = new Vector3(); homeYaw = 0;   // dummies: fixed spot
  // Additions to the original design: movement bookkeeping and bot speed scale
  readonly lastFreePos = new Vector3();   // last position known to be outside solid (stuck recovery)
  lastSpawn = -1;                         // index into map.spawns of the previous spawn (no immediate repeat)
  moveSpeedScale = 1;                     // bots: DifficultyProfile.moveSpeedScale; multiplies world.moveSpeed

  constructor(id: ActorId, kind: ActorKind, name: string, color: number);
  savePrev(): void;                      // prevPos, prevRigOrigin, prevRigYaw
  resetLoadout(): void;                  // spawn loadout: pulse (mag 40, reserve 80), health 100, armor 0
  hullCenter(out: Vector3): Vector3;     // pos + (0, HULL_HEIGHT / 2, 0)
  capsule(outA: Vector3, outB: Vector3): void; // a = pos + (0, r, 0); b = eyePos-level: pos + (0, eyeHeight + 0.1 - r, 0)
}
```

### 4.6 World — `sim/World.ts`
```ts
export interface Projectile {
  active: boolean; id: number; weapon: WeaponId; owner: ActorId;
  readonly pos: Vector3; readonly prevPos: Vector3; readonly vel: Vector3;
  spawnTime: number; radius: number;
}
export interface PickupState { readonly index: number; kind: PickupKind; readonly pos: Vector3; available: boolean; respawnAt: number }
export interface JumpPadState { readonly index: number; readonly pos: Vector3; readonly radius: number; readonly launch: Vector3; readonly target: Vector3 }

export class World {
  readonly map: MapDef; readonly col: CollisionWorld; readonly config: MatchConfig;
  readonly rng: Rng;                     // sim randomness (spread, spawns)
  readonly moveSpeed: number;            // MOVE_SPEED[config.moveSpeed]
  tick = 0; time = 0;
  readonly actors: Actor[] = [];
  readonly projectiles: Projectile[];    // MAX_PROJECTILES, preallocated, `active` flag
  readonly pickups: PickupState[];
  readonly powerup: PowerupState;        // the one random power-up (§4.9)
  readonly pads: JumpPadState[];
  readonly match: MatchState;
  readonly events: GameEvent[] = [];     // appended during step(); drained by the caller after each tick

  constructor(map: MapDef, col: CollisionWorld, config: MatchConfig);
  addActor(kind: ActorKind, name: string, color: number): Actor;
  start(): void;                         // spawns everyone, phase = 'countdown'
  step(): void;
  emit(e: GameEvent): void;
  drainEvents(out: GameEvent[]): void;   // push all into out, clear
  player(): Actor | null;
}
```
`step()` order (fixed; each subsystem file exports exactly the function named here):
```ts
step(): void {
  this.tick++; this.time = this.tick * SIM_DT;
  for (const a of this.actors) a.savePrev();             // (the code uses indexed loops instead of for…of: no iterator allocation)
  for (const p of this.projectiles) if (p.active) p.prevPos.copy(p.pos);
  updateMatch(this);                                     // sim/match.ts: phase timers, countdown events
  const frozen = this.match.phase === 'countdown' || this.match.phase === 'ended';
  for (const a of this.actors) {
    resolveView(this, a, frozen);                        // sim/tracking.ts: rig turn + roomscale (player), eye/aim (all)
    if (a.alive && !frozen) moveActor(this, a);          // sim/movement.ts
  }
  if (!frozen) {
    updateJumpPads(this);                                // sim/jumpPads.ts
    updatePowerups(this);                                // sim/powerups.ts: appear, disappear
    updatePickups(this);                                 // sim/pickups.ts
    for (const a of this.actors) if (a.alive) updateWeapon(this, a);   // sim/weapons.ts (→ hitscan.ts / projectiles.ts)
    updateProjectiles(this);                             // sim/projectiles.ts
  }
  updateStatus(this, frozen);                            // sim/status.ts: decay, regen, kill volume, respawns (spawns.ts)
  postStepMatch(this);                                   // sim/match.ts: limits, lead, frags left, end
  for (const a of this.actors) clearEdges(a.cmd);
}
```
Commands are written into `actor.cmd` **before** `step()` (player by `GameSession`, bots by `BotManager.update()`). `World` has no `Settings`: the player's auto-switch on pickup is done by `GameSession` on the `pickup` event (`autoSwitchOnPickup(player, PICKUPS[kind].weapon, settings.autoSwitch)`); bots use `'better'`. `start()` creates the player (id 0, unless `config.spectate`) and dummies only when no actors were added beforehand; callers that add actors themselves add the player first.

Subsystem exports (exact names):
| File | Exports |
|---|---|
| `sim/tracking.ts` | `resolveView(world, actor, frozen)`, `followRig(actor, delta: Vector3)`, `placeRigAtSpawn(actor, pos: Vector3, yawRad: number)` |
| `sim/movement.ts` | `moveActor(world, actor)` |
| `sim/weapons.ts` | `updateWeapon(world, actor)`, `giveWeapon(actor, id: WeaponId, ammo: number): boolean`, `giveAmmo(actor, id: WeaponId, amount: number): boolean`, `requestWeaponSwitch(actor, id)`, `autoSwitchOnPickup(actor, id, 'never' \| 'better' \| 'always')`, `totalAmmo(actor, id)`; pulse ammo regen lives in `updateWeapon` |
| `sim/hitscan.ts` | `fireHitscan(world, actor, def: WeaponDef)` |
| `sim/projectiles.ts` | `spawnProjectile(world, owner: Actor, def: WeaponDef, origin: Vector3, dir: Vector3): Projectile \| null`, `updateProjectiles(world)` |
| `sim/damage.ts` | `applyDamage(world, victim, info)`, `createDamageInfo(): DamageInfo` |
| `sim/pickups.ts` | `createPickupStates(map): PickupState[]`, `updatePickups(world)`, `canTakePickup(actor, def)` (also used by bot goals) |
| `sim/powerups.ts` | `createPowerupState(seed, enabled): PowerupState`, `updatePowerups(world)`, `takePowerup(world, actor, pickup)`, `expirePower(world, actor)` |
| `sim/jumpPads.ts` | `createPadStates(map): JumpPadState[]`, `updateJumpPads(world)`, `computeLaunch(from, to, apex, g, out)` |
| `sim/spawns.ts` | `pickSpawn(world, actor): SpawnDef`, `respawnActor(world, actor)` |
| `sim/status.ts` | `updateStatus(world, frozen)` |
| `sim/match.ts` | `createMatchState()`, `updateMatch(world)`, `postStepMatch(world)`, `killActor(world, victim, killer, cause)`, `standings(world)` |

### 4.7 Collision — `sim/collision/*`
Level collision is a set of **convex brushes** (Quake-style). Movement uses an AABB hull trace against brushes; hitscan and LOS use ray traces (hull of size 0). Algorithm in §7.1.
```ts
// trace.ts
export interface TraceResult {
  fraction: number;                // 0..1 of the move completed
  readonly endPos: Vector3;        // start + (end - start) * fraction
  readonly normal: Vector3;        // hit plane normal (valid when fraction < 1)
  startSolid: boolean; allSolid: boolean;
  brush: number;                   // -1 if no hit
  surface: SurfaceKind;
}
export function createTrace(): TraceResult;
export const TRACE_EPSILON = 0.001;

// Brush.ts — plane i: (planes[4i], planes[4i+1], planes[4i+2]) · p = planes[4i+3]; inside means < d for all planes
export interface Brush { readonly planes: Float64Array; readonly planeCount: number; readonly min: Vector3; readonly max: Vector3; readonly surface: SurfaceKind }
export type RampDir = '+x' | '-x' | '+z' | '-z';        // direction in which the top surface rises
export function brushFromBox(min: Vec3T, max: Vec3T, surface: SurfaceKind): Brush;
export function brushFromRamp(min: Vec3T, max: Vec3T, up: RampDir, surface: SurfaceKind): Brush;
export function brushFromCylinder(base: Vec3T, radius: number, height: number, sides: number, surface: SurfaceKind): Brush;
export function brushFromObb(center: Vec3T, half: Vec3T, yawDeg: number, surface: SurfaceKind): Brush;
export function pointInBrush(b: Brush, p: Vector3): boolean;
// Every builder appends the brush's 6 axial bounding planes as bevels when not already present.

// CollisionWorld.ts
export class CollisionWorld {
  constructor(brushes: Brush[], cellSize?: number);   // default cell 4 m, 2D grid over XZ
  readonly brushes: readonly Brush[];
  // also: traceBoxBruteForce(...) (test reference)
  /** start/end are box CENTRES. half = box half extents. */
  traceBox(start: Vector3, end: Vector3, half: Vector3, out: TraceResult): TraceResult;
  traceRay(start: Vector3, end: Vector3, out: TraceResult): TraceResult;
  testBox(center: Vector3, half: Vector3): boolean;    // true if overlapping any brush
}

// capsule.ts
/** Distance along unit dir to the first hit on capsule (a, b, radius), or -1. */
export function rayCapsule(origin: Vector3, dir: Vector3, maxDist: number, a: Vector3, b: Vector3, radius: number): number;
export function closestPointOnSegment(a: Vector3, b: Vector3, p: Vector3, out: Vector3): Vector3;
```
`maps/builders/colliders.ts`: `export function buildColliders(map: MapDef): Brush[]` and `surfaceForMat(mat)` — box → box, ramp → ramp, stairs → **ramp** (smooth in VR), cylinder → 12-sided prism (always 12 sides, whatever the render sides), obb → obb; prims with `collide === false` are skipped; `visible === false` prims (clip brushes) are included. Surface per `MatSlot`: `grate → 'grate'`, `pad → 'energy'`, everything else `'metal'` (the theme's `surfaces` table is used for the footstep / impact sounds, not for collision).

Trace result conventions: a start inside a brush gives `startSolid`, `fraction = 0`, `endPos = start`, `normal = (0,0,0)` (so velocity clipping does nothing and movement must handle `startSolid` explicitly); `allSolid` when start and end are inside the same brush. A miss gives `fraction = 1`, `brush = -1`, zero normal. Touching counts as overlap (`dist <= 0`); a box `TRACE_EPSILON` in front of a surface is not solid; ties go to the lowest brush index. `rayCapsule` returns 0 if the origin is inside, −1 on miss.

### 4.8 Weapons — `config/weapons.ts`
```ts
export interface WeaponDef {
  readonly id: WeaponId; readonly name: string; readonly shortName: string; readonly slot: 1 | 2 | 3 | 4 | 5;
  readonly color: number;                 // identity colour: viewmodel accents, pickup hologram, HUD, kill feed
  readonly kind: 'hitscan' | 'projectile';
  readonly damage: number;                // per pellet / direct hit
  readonly pellets: number;
  readonly spreadRad: number;             // cone half-angle; uniform-disk sampling with world.rng
  readonly range: number;                 // hitscan max distance
  readonly cooldown: number;              // s between shots
  readonly magSize: number;               // 0 = no magazine (fires from reserve)
  readonly reloadTime: number;
  readonly ammoPerShot: number;
  readonly spawnAmmo: number;             // reserve given on spawn (pulse only; others 0)
  readonly pickupWeaponAmmo: number;      // ammo granted with the weapon pickup
  readonly pickupAmmo: number;            // ammo pack amount
  readonly maxAmmo: number;               // cap for mag + reserve
  readonly projectileSpeed: number; readonly projectileRadius: number; readonly projectileLifetime: number;
  readonly splashRadius: number; readonly splashDamage: number; readonly selfDamageScale: number;
  readonly knockback: number;             // m/s impulse per 100 damage
  readonly pierce: boolean;               // passes through actors (rail)
  readonly bot: { readonly minRange: number; readonly idealRange: number; readonly maxRange: number; readonly preference: number };
  readonly haptic: { readonly intensity: number; readonly ms: number };
  readonly recoil: number;                // viewmodel kick (rad), cosmetic only
}
export const WEAPON_LOWER_TIME = 0.12;
export const WEAPON_RAISE_TIME = 0.18;
export const PULSE_REGEN_THRESHOLD = 20;  // if pulse mag + reserve < 20: +1 reserve every interval
export const PULSE_REGEN_INTERVAL = 0.5;
export const AUTO_SWITCH_PRIORITY: readonly WeaponId[] = ['rocket', 'plasma', 'shotgun', 'rail', 'pulse']; // when empty
export const WEAPONS: Readonly<Record<WeaponId, WeaponDef>>;
```
| id | name / short | kind | dmg × pellets | spread | range | cooldown | mag / reload | spawn / pickupW / pickup / max | projectile speed / radius / life | splash r / dmg / self | knock | bot min/ideal/max/pref | colour | haptic |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| pulse | VX-9 Pulse Rifle / PULSE | hitscan | 4 × 1 | 0.012 | 120 | 0.09 | 40 / 1.3 | 80 / 0 / 60 / 240 | — | — | 3 | 0 / 12 / 40 / 0.25 | `0x3ef0ff` | 0.15 / 20 |
| shotgun | Breacher Shotgun / BREACHER | hitscan | 7 × 12 | 0.07 | 60 | 0.95 | 0 / — | 0 / 12 / 10 / 40 | — | — | 6 | 0 / 6 / 15 / 0.8 | `0xffa630` | 0.9 / 60 |
| plasma | Ion Plasma Gun / ION | projectile | 12 | 0.0 | — | 0.10 | 40 / 1.6 | 0 / 50 / 40 / 200 | 38 / 0.10 / 3.0 | 0.8 / 10 / 0.5 | 3 | 2 / 10 / 25 / 0.8 | `0xa65bff` | 0.3 / 25 |
| rocket | Hammerhead Rocket Launcher / HAMMERHEAD | projectile | 85 direct | 0.0 | — | 0.95 | 0 / — | 0 / 8 / 5 / 25 | 22 / 0.12 / 6.0 | 3.2 / 50 / 0.5 | 16 | 4 / 12 / 30 / 0.75 | `0xff4a3d` | 0.7 / 80 |
| rail | Lancer Railgun / LANCER | hitscan | 90 × 1 | 0.0 | 200 | 1.5 | 0 / — | 0 / 8 / 5 / 20 | — | — | 4 | 6 / 22 / 200 / 0.8 | `0x6dff7a` | 1.0 / 90 |

The table is the balanced result of the M3 and M5 reviews (the original design had pulse 8, plasma 14, rocket 100 / splash 85 / cooldown 0.85 / knockback 10, rail 100): no weapon one-shots a fresh 100 hp spawn (the rocket needs a direct hit plus splash or chip damage, two rails or rail + chip damage), the pulse rifle is a 44 DPS sidearm so that bots do not over-use it, and `tests/balance/*` pins the numbers (after tuning, run the balance tests and the gated sweep). `WeaponDef.haptic` is the nominal value; the per-weapon fire pulses actually played are in `xr/haptics.ts` (first pulse, `FIRE_PATTERNS`) and `xr/GameHaptics.ts` (what follows it). `range` is 0 for projectile weapons, `projectile*` / `splash*` are 0 for hitscan, `reloadTime` is 0 without a magazine.

Ammo rules: with `magSize > 0`, shots consume `mag`; reload moves `min(magSize - mag, reserve)` from reserve to mag (auto-reload when mag is 0 and reserve > 0; manual reload when mag < magSize). With `magSize = 0` shots consume `reserve` directly (the long Railgun cooldown is its "reload"; Viewmodel shows a charge bar). No firing while lowering/raising/reloading. When a weapon is fully empty: `dryFire` event, then auto-switch to the first owned weapon with ammo in `AUTO_SWITCH_PRIORITY`. Weapon pickups set `owned` and add `pickupWeaponAmmo` (clamped to `maxAmmo`); new weapons auto-switch per `Settings.autoSwitch` (player) or bot logic.

### 4.9 Pickups — `config/pickups.ts`
```ts
export interface PickupDef {
  readonly kind: PickupKind; readonly respawn: number; readonly initialDelay: number; readonly radius: number;
  readonly health?: { readonly amount: number; readonly cap: number };
  readonly armor?: { readonly amount: number; readonly cap: number };
  readonly weapon?: WeaponId;
  readonly ammo?: WeaponId;               // amount = WEAPONS[ammo].pickupAmmo
  readonly power?: number;                // seconds a random power-up lasts
  readonly botValue: number;              // base desirability 0..1
}
export const PICKUP_FLOAT_HEIGHT = 0.6;   // item centre above its floor spot
export const PICKUP_TOUCH_RADIUS = 0.8;
export const PICKUPS: Readonly<Record<PickupKind, PickupDef>>;
```
| kind | effect | respawn | initial delay | botValue |
|---|---|---|---|---|
| health | +25 hp, cap 100 | 20 | 0 | 0.5 |
| mega | +100 hp, cap 200 (decays to 100) | 45 | 20 | 1.0 |
| armorShard | +5 armor, cap 200 | 20 | 0 | 0.15 |
| armorLight | +50 armor, cap 200 | 25 | 0 | 0.6 |
| armorHeavy | +100 armor, cap 200 | 35 | 20 | 0.9 |
| weaponShotgun / Plasma / Rocket / Rail | weapon + ammo | 5 | 0 | 0.7 / 0.75 / 0.85 / 0.8 |
| ammoPulse / Shells / Cells / Rockets / Slugs | ammo for pulse / shotgun / plasma / rocket / rail | 20 | 0 | 0.3 |

The initial delay counts from `world.time` 0, i.e. it includes the 3 s countdown. `PickupState.pos` is already the item centre (floor spot + `PICKUP_FLOAT_HEIGHT`); views use it as is. Weapon pickups respawn quickly (5 s) on purpose, and every arena has at least three of each weapon pickup placed 4–8 m from the spawns, so a fresh spawn is armed within a few seconds (with one pickup per weapon, bots held a power weapon only ~5 % of their life and the pulse rifle took 85–99 % of the kills). Touch radius 0.8 m around `pos` (distance from the actor's capsule segment); dead actors and dummies do not pick up. "Can take" rules: health only if hp < cap; mega/armor if below cap; weapon if not owned or ammo < max; ammo if ammo < max (ammo is stored even without the weapon). Overcap health/armor decays by `DECAY_PER_SEC` toward 100.

**Random power-ups** (`config/powerups.ts`, `sim/powerups.ts`, report `docs/powerups`): rare on purpose, at most one in the arena.
| kind | effect | lasts |
|---|---|---|
| powerDamage | ×2 damage to others, own splash unchanged | 12 s |
| powerShield | no damage from anybody (knockback stays; the abyss and lava still kill, with the frag credit of the last attacker) | 6 s |
| powerDrain | half of the damage dealt comes back as health, cap 150 | 15 s |
| powerAmmo | shots cost no ammo | 12 s |

- The first one appears 40–60 s after the start, each next one 60–90 s after the last was taken or left. It takes the place of a random ammo spot with nobody alive within 8 m (`POWER_CLEAR_RADIUS`), stays 25 s, then the spot is itself again with its own timer. So no map places them, `validateMap` and navigation do not change, and every arena has them. Never the same kind twice in a row.
- One effect per actor: a new one replaces the old one, death ends it, `powerupEnd` is sent only when it runs out.
- Own random stream (`fork`), so spread, spawns and bots draw the same numbers as without them. `MatchConfig.powerups: false` turns them off; there is no menu entry. The bot usage tests of the arenas (`tests/maps/*Usage.ts`) run without them because they measure the fixed items; balance, soak and determinism run with them.
- No speed boost: sudden faster movement is a comfort problem in VR.

### 4.9a Match variants — `config/variants.ts` (report `docs/variants-records`)
| id (menu) | weapon | gravity | fixed items | power-ups |
|---|---|---|---|---|
| classic | all five | 1 | all | rare |
| oneHit (One hit) | railgun, endless, a hit kills | 1 | none | none |
| rockets (Rockets) | rocket launcher, endless | 1 | health and armor | rare, without powerAmmo |
| lowGravity (Moon jump) | all five | 0.5 | all | rare |
| powerRush (Power rush) | all five | 1 | all | first after 5–8 s, then 4–8 s after the last |

- `MatchConfig.variant` picks a row of `VARIANTS`; `World.variant` and `World.gravity` hold it. Sim, bots and navigation read the row, nobody asks for the name of a variant. A new variant is a new row, a label and a note in `ui/MatchSetup.ts`.
- `classic` computes what the game did before variants (tested bit by bit against the version before), except for a bot wedged in the air.
- Items a variant leaves out keep their index (navigation, power-up spots) with `available = false`, `respawnAt = Infinity`. Views draw nothing there. A rocket match still uses the empty ammo spots for power-ups.
- One hit: a railgun hit does `ONE_HIT_DAMAGE`, past any health and armor. Spawn protection still holds.
- Lower gravity: jump speed stays, so jumps reach twice as high and last twice as long. Jump pads keep their apex and landing and only take longer (`createPadStates(map, gravity)`). The navigation graph depends on gravity: `buildMapAssets(mapId, variant)`, and `App` reuses assets only for the same gravity.
- Bots with a single weapon have no minimum range (`inFireRange(…, only)`) and change their position sooner when a duel keeps them in a narrow spot (`HOLD_NARROW_RADIUS_ONLY`, `HOLD_NARROW_TIME_ONLY`). In `powerRush` Easy bots go for power-ups too (`bestItem(…, powersForAll)`); otherwise they overlook them.
- HUD, gun plate and weapon wheel show the endless sign instead of the ammo count (`endless`).

### 4.9b Survival — `config/survival.ts`, `sim/survival.ts`, `ai/pressure.ts` (report `docs/survival`)
- `MatchConfig.mode` is `'deathmatch'`, `'survival'`, `'climb'` (§4.9c) or `'campaign'` (§4.9d). `World.survival` holds the state and is null in a deathmatch; every branch in sim, bots and HUD asks for that. A deathmatch computes exactly what it did before (`tests/balance/fingerprint.test.ts`, gated: 96 matches bit by bit against another checkout).
- `actors[0]` is the survivor, all others are one team. `hostile(world, a, b)` is the only place that knows: perception, damage, knockback and credit read it.
- All `MAX_BOTS` bot actors exist from the start. A wave only respawns them, so its start creates nothing: no mesh, program or texture. What a bot is this time (`BotTrait`: level, health, armor, speed, damage, size, weapons) is set on the actor right before the respawn. `scale` enlarges body and hit shape, not the movement hull, so a boss fits through every door.
- Flow: 1 s after the countdown wave 1, then per wave `waveDef(wave, difficulty, seed)`. Bots appear one by one (`SPAWN_GAP`), the rest moves up when a place is free (`REINFORCE_DELAY`), nobody while the player is down. After the last kill `WAVE_PAUSE` 8 s; ordinary items lie there again, Mega Health, heavy armor and power-ups keep their timers.
- Every fifth wave is special: 10, 20, 30 … a boss (later with company), the others railguns, swarm, rockets or armored in turn, the first one chosen by the seed. It returns a lost life, at most `LIVES_BACK_MAX` 3 in a run and never above the number at the start.
- `PACE` is the one table for tuning: how fast count, places, skill and shooters climb per difficulty, health of a boss, and the damage a bot deals to the player. Bot skill moves in quarter steps between the four profiles (`levelProfile`), built once.
- `pickBotSpawn` leaves out places within 9 m or in view (130° around the gaze with a free line of sight; in VR the head counts, not the weapon). When only such places are free the bot waits up to 3 s and then takes the farthest.
- No limit of frags or time. The last life ends the match (`endMatch`), `SurvivalResults` shows the run. The variants oneHit and rockets are not offered (reason at `SURVIVAL_VARIANTS`).
- Tuning: `SURVIVAL_SWEEP=easy,medium npx vitest run tests/survival/sweep.test.ts --disableConsoleIntercept` plays whole runs with a bot in the player's place.

### 4.9c Climb — `config/climb.ts`, `sim/climb.ts`, `sim/lifts.ts` (report `docs/highline`)
- `MatchConfig.mode` `'climb'` always runs on `CLIMB_MAP` (`mapOf`), and no other mode ever does. `World.climb` holds the state and is null otherwise; `MapDef.course` marks such a map. It is not in `MENU_MAPS`, has one spawn, no items and an empty navigation graph.
- The clock starts when the player leaves `course.start`. Standing in a checkpoint sets it; one may be skipped, but the finish needs the last one before it. `clock: false`: no time, the way starts again at the finish.
- **Fall**: more than `FALL_DEPTH` (3.5 m) below the last floor (or the target of a pad). The view fades to black, after `FALL_TIME` (0.35 s) the player stands at the last checkpoint. No life, no damage. Falls into the void do not exist here.
- **Flight** (`course.glides`): inside the box the sink rate is capped, so the leap from the jib ends softly on the terrace and never counts as a fall.
- **Lifts** move the planes of their own brushes, which `colliders.ts` appends behind those of the map. A lift goes up when somebody stands on it and comes back down when it is empty.
- **Targets** are hit by hitscan only (`hitTarget`), do nothing and take `TARGET_BONUS` (2 s) off the clock.
- **Enemies** (`sim/posts.ts`, `maps/highlinePosts.ts`, `MatchConfig.enemies`, on by default; null state and an unchanged climb without them): ten posts. Four guards are ordinary bots on Easy that stand on broad roofs and stay within `GUARD_LEASH` of their post (`BotManager.keepPost`; there is no graph to walk on). Six drones are actors of kind `dummy` with `orb` > 0 like the Core, hover on a line beside a narrow stretch, follow the climber, glow `DRONE.windup` s (`droneAim`) and then fire three bolts.
- A post may shoot only while the last checkpoint is within its `from..to` or after it was hit. One guard at a time (`CLIMB_SHOOTERS`), never two drones. A hit from an enemy never moves the climber. Knocked out: back at the checkpoint after `DOWN_TIME`, counted as a fall. A new checkpoint heals. An enemy down stays down for the run and takes `KILL_BONUS` (3 s) off the clock.
- Best runs with enemies are kept apart (`climbRecords.ts`, key `<speed>:enemies`); entries from before are runs without.
- Medal times per move speed are tied to a perfect run of the pilot in `tests/climb/pilot.ts`, which climbs both ways of every fork in every speed.

### 4.9d Campaign — `config/campaign.ts`, `sim/campaign.ts`, `sim/core.ts` (report `docs/campaign`)
- `MatchConfig.mode` `'campaign'` with `chapter` 1–8; the chapter decides the map. A chapter is one long wave: `World.survival` holds lives, reinforcements and sides as in survival, `World.campaign` the rest (commander, half time, Core). Code that is about waves only asks `mode`, code about sides and lives `World.survival`.
- `CHAPTERS` lists map, robots, how many at once, squad mix, level and the weapons of the commander; `CAMPAIGN_SCALE` what the difficulty makes of it. A chapter starts with two robots at once and grows while they fall. The commander is the last robot and comes when at most one other stands. Lives are fixed per difficulty (`CAMPAIGN_LIVES`), so progress always means the same.
- The Core (chapter 8) and its three anchors are actors of kind `dummy` with `Actor.orb` > 0 = radius of a ball: hits, splash and the locator work as with bots, they have no movement, weapon or navigation. It circles in the open shaft on `CORE_ORBIT` (test: free along the whole circle). Closed it is `god` until its anchors of this stage (`ANCHOR_SPOTS`) are gone; open it takes damage down to the next third, then it closes and three new anchors stand further up. Attacks: fan of bolts, rockets, beam. The eye always glows `WINDUP` s before, the beam stands still `BEAM_LOCK` s before it fires.
- Events: `chapter` (start, half, commander, won, lost), `core` (closed, open, dead), `anchor`, `coreAttack`. `app/CampaignRadio.ts` turns them into radio lines: it waits for the announcer, drops lines older than 8 s, and lets important ones cut in. `app/CampaignSession.ts` holds everything a match only has in the campaign.
- View: `render/BossView.ts` with `coreArmor.ts`: five draw calls, no shader program of its own (twins of the robot armour and glow materials). `BotViews` skips actors with `orb` > 0.
- Tuning: `CAMPAIGN_SWEEP=medium SURVIVOR=medium npx vitest run tests/campaign/sweep.test.ts --disableConsoleIntercept` plays whole chapters with a bot in the player's place.

### 4.10 Damage — `sim/damage.ts`
```ts
export interface DamageInfo {
  attacker: ActorId;          // -1 = world
  cause: DamageCause;
  amount: number;             // raw damage before armor / self scaling
  dir: Vector3 | null;        // knockback direction (unit), null = none
  knockback: number;          // m/s at this amount (before receiver scaling)
  point: Vector3 | null;      // hit point (effects)
  splash: boolean;
}
/** Returns health damage actually dealt. Emits 'damage'; calls killActor() from sim/match.ts on death. */
export function applyDamage(world: World, victim: Actor, info: DamageInfo): number;
```
Order: ignore if victim dead or `god`; ignore damage from others during spawn protection; double the amount for others while the attacker has `powerDamage`, no damage while the victim has `powerShield` (knockback and `lastAttacker` stay), `powerDrain` heals the attacker by half of what was removed (§4.9); self-inflicted → `amount *= weapon.selfDamageScale` (knockback unscaled); `armorTake = min(armor, ceil(amount * ARMOR_ABSORB))`; `health -= amount - armorTake`; knockback `vel += dir * knockback * receiverScale` where `receiverScale = config.playerKnockbackScale` for the player, 1 for bots; record `lastAttacker` / `lastAttackerTime`; stats (`damageDealt` = armor absorbed + health lost, no overkill, others only; `shotsHit` counted once per shot per victim). Knockback sets `vel` **and** `takeoffSpeed = |vel.xz|` (otherwise the air speed clamp eats it). Health may be fractional (round for display). A shot whose aim origin lies inside geometry hits nothing.

### 4.11 Game events — `sim/events.ts`, bus — `core/events.ts`
```ts
export type GameEvent =
  | { type: 'matchPhase'; phase: MatchPhase }
  | { type: 'countdown'; seconds: number }                    // 3, 2, 1, then 0 = start
  | { type: 'timeWarning'; secondsLeft: 300 | 60 | 10 }
  | { type: 'fragsLeft'; frags: 3 | 2 | 1 }
  | { type: 'leadChange'; leader: ActorId; tied: boolean }
  | { type: 'matchEnd'; winner: ActorId; draw: boolean }
  | { type: 'spawn'; actor: ActorId; pos: Vec3T }
  | { type: 'fire'; actor: ActorId; weapon: WeaponId; origin: Vec3T; dir: Vec3T }
  | { type: 'hitscan'; actor: ActorId; weapon: WeaponId; from: Vec3T; to: Vec3T; hitActor: ActorId; normal: Vec3T; surface: SurfaceKind | null }
  | { type: 'projectileFired'; id: number; weapon: WeaponId; owner: ActorId; pos: Vec3T }
  | { type: 'projectileHit'; id: number; weapon: WeaponId; owner: ActorId; pos: Vec3T; normal: Vec3T; hitActor: ActorId; radius: number }
  | { type: 'damage'; victim: ActorId; attacker: ActorId; cause: DamageCause; amount: number; health: number; armor: number; dir: Vec3T | null; point: Vec3T | null }  // amount = health + armor actually removed; dir = direction the damage travelled (HUD indicators invert it)
  | { type: 'kill'; victim: ActorId; killer: ActorId; cause: DamageCause; suicide: boolean }
  | { type: 'firstBlood'; actor: ActorId }
  | { type: 'multiKill'; actor: ActorId; count: number }      // 2, 3, 4, 5+
  | { type: 'spree'; actor: ActorId; count: 5 | 10 | 15 }
  | { type: 'pickup'; actor: ActorId; index: number; kind: PickupKind }
  | { type: 'pickupRespawn'; index: number; kind: PickupKind }   // also: a random power-up appeared
  | { type: 'powerupEnd'; actor: ActorId; kind: PowerKind }      // ran out (not on death)
  | { type: 'jumpPad'; actor: ActorId; index: number }
  | { type: 'jump'; actor: ActorId }
  | { type: 'land'; actor: ActorId; speed: number }
  | { type: 'footstep'; actor: ActorId; surface: SurfaceKind }
  | { type: 'weaponSwitch'; actor: ActorId; weapon: WeaponId }
  | { type: 'reload'; actor: ActorId; weapon: WeaponId; phase: 'start' | 'end' }
  | { type: 'dryFire'; actor: ActorId; weapon: WeaponId }
  | { type: 'weaponReady'; actor: ActorId; weapon: WeaponId }  // emitted only for cooldown ≥ 1 s (rail)
  // survival only (§4.9b)
  | { type: 'waveStart'; wave: number; kind: WaveKind; count: number }
  | { type: 'waveClear'; wave: number; lifeBack: boolean; lives: number }
  | { type: 'lastEnemy'; actor: ActorId }                       // the only one left of a wave of several
  | { type: 'lifeLost'; lives: number }                         // lives left
  // campaign only (§4.9d)
  | { type: 'chapter'; part: 'start' | 'half' | 'commander' | 'won' | 'lost'; chapter: number }
  | { type: 'core'; part: 'closed' | 'open' | 'dead'; stage: number; pos: Vec3T }
  | { type: 'anchor'; actor: ActorId; left: number; pos: Vec3T }
  | { type: 'coreAttack'; attack: CoreAttack; pos: Vec3T }      // its eye begins to glow
  // climb only (§4.9c)
  | { type: 'droneAim'; actor: ActorId; pos: Vec3T };           // the eye of a drone begins to glow
export type GameEventType = GameEvent['type'];
export type EventOf<T extends GameEventType> = Extract<GameEvent, { type: T }>;
```
Events about an actor do not carry its position; consumers read `world.actors[id]` (events are drained right after the tick that produced them). `hitscan` is emitted once per ray (shotgun: one per pellet); damage is aggregated per victim per shot (one `damage` event, one knockback); `matchEnd` is always preceded by `matchPhase: ended`. `projectileHit.radius` is the splash radius (rocket 3.2, plasma 0.8), `hitActor` is −1 for wall / expiry.
```ts
// core/events.ts — generic, knows nothing about the sim
export class EventBus<E extends { type: string }> {
  on<T extends E['type']>(type: T, fn: (e: Extract<E, { type: T }>) => void): () => void; // returns unsubscribe
  onAny(fn: (e: E) => void): () => void;
  emit(e: E): void;
  clear(): void;
}
```

### 4.12 Map definition — `maps/MapDef.ts`
Maps are TypeScript data built from primitives. Floors are slabs whose **top** is the walking height (ground floor: box from y = -0.5 to 0).
```ts
export type MatSlot = 'floor' | 'grate' | 'wall' | 'metal' | 'dark' | 'trim' | 'accent' | 'hazard' | 'pad';
export interface PrimBase {
  mat: MatSlot;
  collide?: boolean;        // default true
  visible?: boolean;        // default true; false = invisible clip brush (railings, smoothing)
  bare?: boolean;           // collides, casts baked shade and carries bots, but geometry.ts draws nothing: a detail builder draws the surface (SUNKEN ARCHIVE, LAST CARAVAN, DEEP CALDERA, FROST MERIDIAN, CONDOR CANYON, SPELLWICK HALL)
  glow?: number;           // linear multiplier on merged trim / accent vertices
  edgeGlow?: boolean;       // builder adds emissive 'trim' strips along the top outer edges
  uvScale?: number;         // texture metres per repeat, default 2
}
export interface BoxPrim extends PrimBase { kind: 'box'; min: Vec3T; max: Vec3T }
export interface RampPrim extends PrimBase { kind: 'ramp'; min: Vec3T; max: Vec3T; up: RampDir }   // solid wedge, low edge at min.y
export interface StairsPrim extends PrimBase { kind: 'stairs'; min: Vec3T; max: Vec3T; up: RampDir; steps: number } // visual steps, ramp collider
export interface CylinderPrim extends PrimBase { kind: 'cylinder'; base: Vec3T; radius: number; height: number; sides?: number } // render sides default 16
export interface ObbPrim extends PrimBase { kind: 'obb'; center: Vec3T; half: Vec3T; yawDeg: number }
export interface PrismPrim extends PrimBase { kind: 'prism'; a: readonly Vec3T[]; b: readonly Vec3T[] } // convex body between two parallel outlines with the same corner count (tapered rocks, hull plates); a notched outline is refused by validateMap
export type Prim = BoxPrim | RampPrim | StairsPrim | CylinderPrim | ObbPrim | PrismPrim;

export interface SpawnDef { pos: Vec3T; yawDeg: number }
export interface PickupSpot { kind: PickupKind; pos: Vec3T }           // floor point; item floats at +PICKUP_FLOAT_HEIGHT
export interface JumpPadDef { pos: Vec3T; radius: number; target: Vec3T; apex: number } // apex: metres above max(pos.y, target.y)
export interface BakeLight { pos: Vec3T; color: number; intensity: number; range: number } // baked into vertex colours
export interface NavHints {
  spacing?: number;                                                    // default 2.0 (auto-grows above ~420 nodes); the arenas pin explicit values (the auto-spacing result), so generation does one build. Re-derive or delete if a map's geometry changes
  links?: { from: Vec3T; to: Vec3T; kind: 'walk' | 'jump' | 'drop' }[];
  exclude?: { min: Vec3T; max: Vec3T }[];
  holdFlight?: boolean; // bots keep the line of a jump pad until they land (§9.11)
}
export interface MapDef {
  id: MapId; name: string; description: string; theme: ThemeId;
  bounds: { min: Vec3T; max: Vec3T };   // all geometry inside; grid extent
  killY: number;                        // below → 'void' death
  lava?: number;                        // height of a lava mirror above killY; presentation only (texts, embers, hiss, projectiles end there)
  prims: Prim[];
  spawns: SpawnDef[];                   // ≥ MAX_ACTORS + 1 = 12 (proto ≥ 4)
  dummySpots?: SpawnDef[];              // debug target dummies (proto)
  pickups: PickupSpot[];
  jumpPads: JumpPadDef[];
  lights: BakeLight[];
  nav?: NavHints;
  minimapTop?: number;                  // menu thumbnail: leaves out prims that start at or above this height
  recommendedBots: readonly [number, number];
  course?: CourseDef;                   // climb only (§4.9c): start, checkpoints, targets, lifts, glides, height of the street
}
```
Jump-pad launch velocity (`sim/jumpPads.ts`, `export function computeLaunch(from: Vector3, to: Vector3, apex: number, g: number, out: Vector3): Vector3`):
`apexY = max(from.y, to.y) + apex; vy = sqrt(2g(apexY − from.y)); T = vy/g + sqrt(2(apexY − to.y)/g); vxz = (to.xz − from.xz)/T`.
Use `apex ≥ 1.5` when the landing is on a platform whose edge is crossed from below. `createPadStates` precomputes `launch`; `updateJumpPads` triggers on actors that are alive, off cooldown, within `radius` horizontally and −0.1..`PAD_TRIGGER_HEIGHT` (0.6) vertically, grounded or falling.

### 4.13 Match — `config/match.ts`, `sim/match.ts`
```ts
export interface MatchConfig {
  mapId: MapId; botCount: number;          // 0..MAX_BOTS (menu: 1..MAX_BOTS; 0 only for debug)
  difficulty: DifficultyId;
  fragLimit: number;                       // 0 = off
  timeLimitMin: number;                    // 0 = off; at least one limit non-zero
  moveSpeed: MoveSpeedId;                  // applies to ALL actors
  seed: number;
  playerKnockbackScale: number;            // from Settings.knockback: full 1, reduced 0.5, off 0
  spectate: boolean;                       // debug/autotest: no player actor
  dummies: number;                         // debug: target dummies at map.dummySpots
  powerups: boolean;                       // random power-ups (§4.9), default true
  variant: VariantId;                      // §4.9a, default 'classic'
  chapter: number;                         // campaign (§4.9d): 1–8, decides mapId
  mode: ModeId;                            // §4.9b–§4.9d, default 'deathmatch'; survival ignores botCount and both limits
  clock: boolean;                          // climb: against the clock (default) or without
  lives: number;                           // survival: 0 = default of the difficulty (10 / 5 / 3 / 3)
}
export const DEFAULT_MATCH: MatchConfig;   // foundry, 4 bots, medium, 15 frags, 10 min, standard, seed 1, 0.5, false, 0, true, classic
// `MatchState` is declared in config/match.ts (next to MatchConfig); sim/match.ts imports it and owns the functions below.
export const FRAG_LIMIT_OPTIONS = [0, 5, 10, 15, 20, 25, 30, 50] as const;
export const TIME_LIMIT_OPTIONS = [0, 3, 5, 10, 15, 20] as const;
export function validateMatchConfig(c: Partial<MatchConfig>): MatchConfig;  // clamps; both limits 0 → fragLimit 15; dummies clamped so player + bots + dummies ≤ MAX_ACTORS

export interface MatchState {
  phase: MatchPhase; phaseStart: number; playTime: number;
  leader: ActorId; tied: boolean; firstBlood: boolean;
  winner: ActorId; draw: boolean;
  warnedMask: number;                      // bit per timeWarning sent
  fragsLeftSent: number;                   // lowest frags-left value announced
}
// sim/match.ts
export function createMatchState(): MatchState;
export function updateMatch(world: World): void;
export function postStepMatch(world: World): void;
export function killActor(world: World, victim: Actor, killer: ActorId, cause: DamageCause): void;
export function standings(world: World): Actor[];   // sorted: frags desc, deaths asc, id asc
```
Rules: countdown 3 s (movement and firing frozen, turning allowed; the rig still follows roomscale) → `playing`. Kill: killer +1 frag; suicide or world death −1 frag, except a `void` death within `VOID_CREDIT_WINDOW` of being damaged by another actor credits that actor. Multi-kill: kills by the same actor within `MULTIKILL_WINDOW` of the previous one. Spree: kills without dying, events at 5/10/15. First blood: first kill of the match by an actor on another actor. Frag limit reached → `ended`. Time limit reached: unique leader → `ended`; tie → `overtime` (sudden death: next frag that breaks the tie ends it; after `OVERTIME_MAX` → draw). `timeWarning` at 300 / 60 / 10 s left (only if the limit is longer than that), `fragsLeft` 3/2/1 for the leader. Dummies are excluded from leader / limits but count for first blood, multi-kill and spree. Respawn delays: bot and dummy 2 s, player may respawn with fire after 1.5 s and automatically after 5 s. Spawn choice (`pickSpawn`): score = distance to the nearest living non-dummy enemy + up to 4 m jitter, random among the best 3, never an occupied spawn or the previous one; `respawnActor` sets `spawnProtectUntil = time + 1`. A rematch builds a new `World` with seed + 1.

### 4.14 Bots — `ai/*`
```ts
// navgraph/NavGraph.ts
export type NavLinkKind = 'walk' | 'jump' | 'drop' | 'pad';
export interface NavNode {
  readonly id: number; readonly pos: Vector3;            // pos = floor point (feet)
  readonly links: number[];                              // outgoing link ids
  pickup: number; spawn: number;                         // index into map.pickups / map.spawns at this node, -1 = none
  pad: number; padTarget: number;                        // pad index whose centre / landing target this node is, -1 = none
  cover: number; exposure: number; ledge: number;        // tactics: 8-direction bitmasks (NAV_DIRS) and 0..1 exposure
}
export interface NavLink {
  readonly id: number; readonly from: number; readonly to: number; readonly kind: NavLinkKind;
  readonly cost: number; readonly pad: number;           // pad index for 'pad' links, else -1
  readonly length: number; readonly action: Vector3;     // where the traversal action happens (jump take-off, ledge exit, pad centre)
  readonly speed: number;                                // validated horizontal approach speed (Infinity for walk / pad)
  readonly hint: boolean;                                // came from map.nav.links
}
export class NavGraph {                                  // implements NavAdjacency (CSR arrays linkStart / linkTo / linkCost / linkId, posX/Y/Z)
  readonly nodes: NavNode[]; readonly links: NavLink[]; readonly stats: NavGenStats | null;
  readonly pickupNode: Int32Array; readonly spawnNode: Int32Array; readonly padNode: Int32Array; readonly padTargetNode: Int32Array;
  readonly mainScc: number; readonly mainNodes: Int32Array;   // largest strongly connected component (nodes outside are pruned)
  constructor(nodes: NavNode[], links: NavLink[], opts?: NavGraphOptions);
  nearest(p: Vector3, maxDist = 6, checkLos = true): number;  // -1 if none (grid accelerated, vertical-weighted, LOS-checked)
  findPath(start: number, goal: number, out: number[], outLinks?: number[]): boolean; // out = node ids start..goal, zero-alloc
  searchPath(start: number, goal: number, out: number[], outLinks?: number[]): number; // cost or -1
  pathCost(start: number, goal: number): number;         // Infinity if unreachable (cached Dijkstra)
  costsFrom(start: number): Float64Array;
  linkBetween(from: number, to: number): number;         // link id or -1
  sameComponent(a: number, b: number): boolean; inMain(id: number): boolean;
}
// navgraph/generate.ts
export function generateNavGraph(map: MapDef, col: CollisionWorld, opts?: { moveSpeed?: number; spacing?: number; maxNodes?: number }): NavGraph;
// navgraph/astar.ts
export class AStar { constructor(graph: NavAdjacency); search(start: number, goal: number, out: number[], outLinks?: number[]): number /* cost or -1 */; dijkstra(start: number, dist: Float64Array): void }

// BotBrain.ts
export type BotState = 'roam' | 'seekItem' | 'engage' | 'chase' | 'retreat' | 'dead';
export interface PathService { request(actor: ActorId, goalNode: number): void; result(actor: ActorId): readonly number[] | null }
export interface BotPathService extends PathService { resultLinks(actor: ActorId): readonly number[] | null; version(actor: ActorId): number; pending(actor: ActorId): boolean }
export interface BotContext { readonly world: World; readonly nav: NavGraph; readonly perception: Perception; readonly paths: BotPathService; readonly rng: Rng; readonly dt: number; readonly goals: GoalTables }
export class BotBrain {
  readonly actor: Actor; readonly profile: DifficultyProfile; state: BotState;
  constructor(actor: Actor, profile: DifficultyProfile, rng: Rng);
  think(ctx: BotContext): void;                     // at profile.thinkHz: goals, state transitions, path requests
  tick(ctx: BotContext, out: ActorCommand): void;   // every tick: steering, aim, fire → writes the full command
  onEvent(e: GameEvent, ctx: BotContext): void;     // hearing, damage taken, spawn/death resets
  reset(): void;
}
// perception.ts
export class Perception {
  constructor(world: World);
  addObserver(id: ActorId, p: DifficultyProfile): void;
  request(observer: ActorId, target: ActorId): void;         // queued LOS check
  process(maxChecks: number): number;                        // called by BotManager each tick
  canSee(observer: ActorId, target: ActorId): boolean;       // cached (age ≤ 1/thinkHz)
  lastSeen(observer: ActorId, target: ActorId): SeenRecord | null;   // { time, pos, … }
  hear(observer: ActorId, pos: Vector3 | Vec3T, time: number, source?: ActorId): void;
  lastHeard(observer: ActorId): HeardRecord | null;          // also noteDamage / sinceDamage / forget / resetObserver
}
// BotManager.ts
export class BotManager {
  constructor(world: World, nav: NavGraph, difficulty: DifficultyId, seed: number);
  addBot(actor: Actor, difficulty?: DifficultyId): BotBrain;
  addBots(count: number, difficulty?: DifficultyId): Actor[];   // creates the actors (names / colours from config/botNames.ts)
  brainOf(actor: ActorId): BotBrain | null;
  update(): void;                                   // before world.step(): perception budget, think slices, tick → actor.cmd (no args)
  onEvents(events: readonly GameEvent[]): void;     // after world.step(), every tick: hearing, damage, deaths, spawns
  debug(): BotDebugInfo[];                          // per bot: name, state, target, goal, goalKind, moveMode, path, weapon, health, armor, stuckFor, metrics
}
```
Wiring order per match (also documented in the `BotManager.ts` header): nav graph generated once per map load (`buildMapAssets`, cached across rematches) → `new World(...)` → add the player first (unless spectating) → `new BotManager(world, nav, difficulty, seed)` → `bots.addBots(botCount)` → `new GameAudio(...)` (before `start()`) → `world.start()`. Per tick: `builder.writeTo(player.cmd)` → `bots.update()` → `world.step()` → `world.drainEvents` → `bus.emit` each → `bots.onEvents(events)`. A new `BotManager` is created for every match including rematches.

Nav link traversal (steering): `walk` → steer to `to`; `drop` → speed ≤ `link.speed`, push past `action`, ledge safety off; `jump` → speed ≤ `link.speed`, press jump within `JUMP_TAKEOFF_RADIUS` (0.25 m) of `action` (or once past it), steer to `to`; `pad` → walk onto the pad node, zero input until grounded near `to`.

### 4.15 Settings — `config/settings.ts`
```ts
export interface Settings {
  version: 1;
  dominantHand: Hand;                              // default 'right'
  jumpButton: 'primary' | 'offhandTrigger' | 'dominantGrip'; // VR only, default 'primary' (A/X); 'dominantGrip' swaps quick-switch to A/X
  turnMode: 'snap' | 'smooth';                     // default 'snap'
  snapAngleDeg: 30 | 45 | 60 | 90;                 // default 45
  snapBlink: boolean;                              // brief edge darkening on snap turns, default true
  smoothTurnDegPerSec: number;                     // 60..180, default 120
  moveDirection: 'stick' | 'head' | 'headFixed';   // VR only, default 'stick' (body heading turned by the turn stick); 'head' = gaze + turning with it (§6.4), 'headFixed' = gaze only; legacy 'controller' → default
  vignette: 'off' | 'low' | 'medium' | 'high';     // default 'medium'
  seated: boolean;                                 // default false
  heightOffset: number;                            // m, -0.5..1.0, default 0
  knockback: 'full' | 'reduced' | 'off';           // default 'reduced'
  reticle: 'dot' | 'dotBeam' | 'off';              // default 'dot' (shape: reticleStyle); 'dotBeam' has no beam yet and equals 'dot'
  autoSwitch: 'never' | 'better' | 'always';       // default 'better' (higher slot than current)
  quality: 'performance' | 'balanced' | 'quality'; // default 'balanced'
  refreshRate: 72 | 90;                            // default 72
  masterVolume: number; sfxVolume: number; announcerVolume: number; ambienceVolume: number; // 0..1; 0.8/1/1/0.5
  subtitles: boolean;                              // default true (subtitle-only announcer lines: sudden_death, prepare, respawn_ready)
  botPalette: 'standard' | 'colorblind';           // bot identity colours (config/botNames.ts), default 'standard', applies to the next match
  christmas: boolean;                              // Christmas mode (docs/christmas): Santa hats, snowballs, songs; default false, looks apply to the next match
  haptics: number;                                 // 0..1, default 1
  mouseSensitivity: number;                        // default 1
  invertY: boolean;
  showStats: boolean;
  hudScale: number;                                // 0.8..1.3, default 1 (screen panels, wrist HUD, messages, kill feed)
  hudContrast: 'standard' | 'high';                // 'high': nearly opaque plates, stronger outlines; default 'standard'
  reducedMotion: boolean;                          // HUD without moving or pulsing parts, default false
  reticleStyle: 'weapon' | 'dot';                  // default 'weapon'
  language: 'en' | 'de' | 'pl';                    // texts and announcer, default 'en'; a first start takes the browser's language (app/startSettings.ts)
}
export const SETTINGS_KEY = 'arenashooter.settings.v1';
export const LAST_MATCH_KEY = 'arenashooter.match.v1';
export interface KeyValueStore { getItem(key: string): string | null; setItem(key: string, value: string): void }
export const DEFAULT_SETTINGS: Settings;
export function validateSettings(raw: unknown): Settings;           // merge onto defaults, clamp, drop unknown keys
export function defaultSettings(): Settings;                        // fresh copy of the defaults ("Reset defaults")
export function loadSettings(store: KeyValueStore | null, language?: Language): Settings; // never throws; null store → defaults; `language` when none is stored
export function saveSettings(s: Settings, store: KeyValueStore | null): void;
export function loadLastMatch(store: KeyValueStore | null): MatchConfig;
export function saveLastMatch(c: MatchConfig, store: KeyValueStore | null): void;
```
`App` passes `window.localStorage` (wrapped in try/catch; private mode → null; `?autotest=1` uses no store at all). Settings are saved immediately on every change from either menu (`App.changeSettings`); the last match config is saved when a match starts. Older saves load with defaults for new keys; `tests/config/settings.test.ts` round-trips every key. The settings menu has "RESET DEFAULTS" on every tab (two-step confirm) and a 3 s seated-height calibration. Runtime-changeable settings (vignette, knockback, dominant hand, stats panel, seated height, volumes, all four HUD settings) apply live; quality applies to the next match (menu) and refresh rate live in XR.

### 4.15a Records — `config/records.ts`, `app/matchTally.ts`, `ui/RecordsScreen.ts`
- One `RecordEntry` per arena, difficulty and variant (`recordKey`): matches, wins, best streak in one life, best accuracy, best frags per minute, frags per weapon. Stored under `arenashooter.records.v1` in the same store as the settings, so none with `?autotest=1`. `validateRecords` drops broken or unknown entries.
- `MatchTally` counts streak and weapons from the events of a match. `App.showResults` adds the match once with `addMatch`, which returns the values beaten. A match that was left does not count, nor do matches as spectator, with `god` or on `proto`.
- Survival runs have their own book `arenashooter.survival.v1` (`config/survivalRecords.ts`): runs, best wave, frags, time, accuracy. A run with more lives than the default of its difficulty is not entered. A run the player leaves counts as far as it got, from wave 2.
- Climbs have `arenashooter.climb.v1` (`config/climbRecords.ts`): one entry per move speed with runs, best time, fewest falls, most targets, the times at the checkpoints and the ghost of the best run. Only finished climbs against the clock count.
- The campaign has `arenashooter.campaign.v1` (`config/campaignRecords.ts`): wins, best time and most lives left per chapter and difficulty. Only won chapters are entered. A chapter is open when the one before it was won on any difficulty.
- The first match of an entry sets the values without calling them a record. Accuracy needs 20 shots (`RECORD_MIN_SHOTS`), frags per minute 60 s (`RECORD_MIN_SECONDS`).

### 4.16 Theme — `render/themes.ts`
```ts
export type TexturePattern = 'alloy' | 'ashlar' | 'asphalt' | 'deck' | 'plain' | 'panels' | 'grate' | 'hazard' | 'tiles' | 'grid';
export interface MaterialSpec { color: number; roughness: number; metalness: number; emissive?: number; emissiveIntensity?: number; pattern: TexturePattern }
export interface Theme {
  id: ThemeId;
  sky: { top: number; horizon: number; bottom: number; stars: boolean; dome?: boolean; glow?: number; planet?: boolean; city?: boolean }; // dome false = no sky pass (roofed arenas)
  fog: { color: number; near: number; far: number };
  hemi: { sky: number; ground: number; intensity: number };
  sun: { color: number; intensity: number; dir: Vec3T };
  accent: number; secondary: number; padColor: number;
  exposure: number;
  bake?: { base: Vec3T; ao: number; reach: number; shade: number; spread: number; gain: number; cool?: Vec3T; away?: number; ceiling?: number };
  envIntensity: number;                               // scale of the shared PMREM env map; 0 = off
  anim: 'none' | 'slag' | 'core' | 'pulse';           // animated emissive style of the trim / accent slots (shared time uniform)
  surfaces: Partial<Record<MatSlot, SurfaceKind>>;    // footstep / impact sound per slot
  materials: Record<MatSlot, MaterialSpec>;
}
export const THEMES: Readonly<Record<ThemeId, Theme>>;
```

### 4.17 Audio — `audio/*`
```ts
export type Bus = 'sfx' | 'ui' | 'announcer' | 'ambience';
export interface PlayOptions {
  pos?: Vector3;            // static world position (spatialised)
  follow?: Object3D;        // object whose world position the voice follows every update()
  followPos?: Vector3;      // live position reference followed every update() (e.g. Projectile.pos; never mutated)
  volume?: number; rate?: number; priority?: number; bus?: Bus; loop?: boolean;
  delay?: number;           // start after this many seconds (audio clock)
  variant?: number;         // fixed variant index (default random, never the same twice in a row)
  ref?: number;             // panner refDistance override
  noJitter?: boolean;       // skip rate / gain randomisation
  own?: boolean;            // from the player: panned voice, no distance filter, no occlusion
}
export type VoiceHandle = number;          // -1 = not played
export class AudioEngine {
  constructor(bank?: SfxBank);
  readonly ready: boolean; readonly context: AudioContext | null; readonly now: number; readonly stats: AudioStats;
  prepare(opts?): Promise<void>;           // pure-DSP bank render (≈ 1.5 s in 5 ms slices); fight and menu sounds first (`ready`), then the scenery; no gesture needed
  init(): Promise<void>;                   // MUST run in a user gesture handler (desktop click, Enter VR): creates / resumes the AudioContext, then prepare(); idempotent
  resume(): Promise<void>;                 // resumes a suspended context (any user gesture)
  setSuspended(s: boolean): void;          // system menu / hidden tab: suspend / resume the context
  setXrActive(active: boolean): void;      // while an immersive session presents, document.hidden is ignored (XR visibilityState decides)
  setPaused(p: boolean): void;             // silences sfx, ducks ambience (0.4); rendering and the context keep running
  setVolumes(s: Pick<Settings, 'masterVolume' | 'sfxVolume' | 'announcerVolume' | 'ambienceVolume'>): void;
  setListenerFromMatrix(m: Matrix4): void; // every frame from camera.matrixWorld
  play(id: SfxId, opts?: PlayOptions): VoiceHandle;
  playBuffer(buf: AudioBuffer, opts?: PlayOptions): VoiceHandle; // announcer clips
  stop(h: VoiceHandle, fadeSec?: number): void; stopId(id: SfxId, fadeSec?: number): void;
  isPlaying(h: VoiceHandle): boolean; setVoicePosition(h: VoiceHandle, p: Vector3): void;
  occlusion: ((x, y, z) => boolean) | null; // is a point behind something solid (GameAudio sets it from Acoustics)
  readonly ear: Listener;                  // head position and axes of this frame
  setVoiceOver(on: boolean): void;         // announcer speaks: fight and ambience step back (AppAudio, every frame)
  stopFight(fadeSec?: number): void;       // end of a match: all sfx voices end
  busNode(b: Bus): GainNode | null;        // the announcer player connects to the announcer bus
  update(dt: number): void;                // follow targets, recycle ended voices
  playAll() / cancelPlayAll(): …           // debug (?debug=1, key G)
  dispose(): void;
}
```
`SfxId` is the string-literal union exported by `audio/synth/recipes.ts` (list in §10.3). The engine reads a `PlayOptions` object synchronously and never keeps it, so callers (`GameAudio`) may reuse one scratch object. App-level wiring is in `app/AppAudio.ts` (§10.1). `GameAudio(engine, bus, world, { getOwnMuzzle, acoustics })` must be constructed **before** `world.start()`, otherwise the first events (countdown, spawn) are missed. Levels follow `audio/mix.ts`: change a target there, run `node scripts/audio-gains.mjs --write`; `tests/audio/mix.test.ts` measures the result.

### 4.18 UI panel — `ui/Panel.ts`
```ts
export interface Widget { id: string; x: number; y: number; w: number; h: number; enabled?: boolean } // canvas px
export interface PointerEvent3D { type: 'hover' | 'press' | 'release' | 'leave'; widget: string | null; hand: Hand | 'mouse' }
export abstract class Panel {
  readonly mesh: Mesh;                     // PlaneGeometry(widthM, widthM * h / w), MeshBasicMaterial(toneMapped false)
  protected readonly ctx: CanvasRenderingContext2D;
  protected widgets: Widget[];
  constructor(opts: { widthPx: number; heightPx: number; widthM: number; maxHz?: number; transparent?: boolean; mipmaps?: boolean });
  markDirty(): void;
  update(dt: number): boolean;             // redraw via draw() if dirty and allowed by maxHz (pure RedrawGate); sets texture.needsUpdate; true if it redrew
  protected abstract draw(ctx: CanvasRenderingContext2D): void;
  hitTest(uv: Vector2): string | null;     // widget id under uv (uv from raycast, origin bottom-left)
  onPointer(e: PointerEvent3D): void;      // default: hover highlight + markDirty
  dispose(): void;
}
```
Menus (home, arena, rules, settings, pause, results, loading) share **one** 1440×900 canvas and texture, 1.92 m wide (`ui/menu/kit.ts: MENU`, `createPanelSurface`): only one of them is up at a time, and a screen draws itself again when it is shown. Smallest capitals 15 px (20 mm, 0.6° at 1.9 m), smallest target 64 px (85 mm, 2.6°); both are tested for every screen. HUD panels keep their sizes next to their drawing code: `ui/hud/layout.ts: HUD_SIZES` (design px on a 1080 px high screen, canvas 1.5×, 2× above 1500 lines), `WRIST_SIZE` 640×320 (0.14 m), `WHEEL_SIZE` 512×460 (0.21 m), `SCORE_SIZE`. Menus extend `MenuScreen` (`UiScreen` with per-frame `tick`, `onClick`, `onAdjust`, `focusStart`, `pressDelay`) and are pushed on `UiManager`. HUD and menus draw their own stroke font (`ui/hud/type.ts`, lower case in `typeLower.ts`) and icons (`ui/hud/icons.ts`, `ui/menu/icons.ts`) as canvas paths; no web fonts. The system font remains for glyphs the font lacks and for DOM text. Texture: `colorSpace = SRGBColorSpace`, mipmaps on for menus, `anisotropy = 4`.

### 4.19 Debug hook — `debug/debugHook.ts`
`scripts/smoke.mjs` waits for `window.__game.ready === true` and drives the API below. `GAME_VERSION` in the file is a debug label only (`'0.3.0-m3'`, not kept in step with the milestones). Shapes are abbreviated; see the file for the full types.
```ts
export interface SmokeStats {            // returned by runSmoke
  map: MapId; simSeconds: number; ticks: number; msPerSimSecond: number;
  frags: number; kills: number; deaths: number; eventCounts: Record<string, number>;
  nan: boolean; drawCalls: number; drawCallsPeak: number; triangles: number;
  programs: number; programsStart: number;               // programs after the load-time precompile; must equal `programs`
  geometries: number; textures: number;
  bots?: number; navMs?: number; leak?: { geometries: [number, number]; textures: [number, number] };
  particlePeak: { additive: number; alpha: number }; beamPeak: number;
  particleDropped?: …; particleStolen?: …; errors: string[];
}
export interface GameDebugApi {
  ready: boolean; version: string;
  getState(): DebugSnapshot;             // { appState, paused, match, actors[], fps, drawCalls, triangles, programs }
  startMatch(cfg?: Partial<MatchConfig>): Promise<void>;     // builds the map; the countdown runs as normal (use step() to fast-forward)
  endMatch(): void; step(seconds: number): void;             // step: synchronous sim fast-forward incl. bots, no rendering
  renderFrame(): void; setPaused(paused: boolean): void;
  setPlayerCommand(cmd): void; clearPlayerCommand(): void;   // scripted player input (moveForward/Right, fireHeld, jumpHeld, aimAt)
  runSmoke(opts?: { map?, bots?, seconds?, difficulty?, renderEverySec? }): Promise<SmokeStats>;
  runFirefight(opts?: { seconds?, bots?, viewHz? }): Promise<FirefightStats>;   // 8 scripted shooters on proto (perf)
  recentEvents(n?: number): GameEvent[];                     // ring buffer of the last 512 events
  give(weapon), setGod(on), teleport(x, y, z), teleportActor(id, x, y, z), selectWeapon(w), setYaw(rad), setPitch(rad | null), holdSim(on), showWheel(stick | null), showScoreboard(on | null), spawnFx(), explodeAt(x, y, z, nx, ny, nz);
  getUi(), uiClick(widget), sceneInfo();                     // menu / flow driving for the desktop flow tests
  uiPoint(widget), uiTracked(widget), uiFocus(), uiRoute(widget), getSettings(), getLoading();   // real mouse, laser and keyboard (menu-flow.mjs)
  setSettings(partial: Partial<Settings>): void;             // like a menu change (quality applies to the next match / the lobby)
  audioStats(), audioReady();
  nextWave(n), survival();                                   // survival: jump to a wave during a pause, read its state
  climb();                                                   // climb: phase, seconds, checkpoint, falls, targets
  campaign(), campaignHit('robots' | 'anchors' | 'core');    // campaign: read its state, destroy what stands
  sceneReport(), programReport();                            // diagnostics: matrix cost, compiled programs and their materials
}
declare global { interface Window { __game?: GameDebugApi; __fx?: …; __perfMark?: (label: string) => void } }
```
URL parameters (`debug/params.ts`): `autotest=1` (mute, no menu, start a match directly with `spectate` unless `player=1`, 3 bots, seed 1, no localStorage), `player=1`, `map=<MapId>`, `bots=<n>`, `difficulty=<id>`, `mode=survival|climb|campaign`, `chapter=<n>`, `lives=<n>`, `seed=<n>`, `dummies=<n>`, `mute=1` (master 0, all audio code still runs), `stats=1`, `nav=1` (draw nav graph), `god=1`, `debug=1` (proto map selectable in the menu, collider wireframe, key F spawns every effect, key G plays every sound). The map / bots / difficulty / seed / dummies parameters also set the default match config of the menu.

`runSmoke` behaviour: `map: 'proto'` keeps the scripted run (player present, 1 dummy, aim at the dummy and fire for 6 s → `kills ≥ 1`, plus pickup / jump pad / projectile events). Arena runs use `map` (default `foundry`), `bots` (default 3), `seconds` (default 5 via the API, 90 s in `npm run smoke`), spectate → `frags ≥ 1`; the smoke script loads each arena twice for the leak check. Always renders at the end to fill draw-call stats. `npm run smoke -- --perf` runs 7 Nightmare bots per arena for 60 s with a render every 0.5 sim-s.

### 4.20 Languages — `i18n/i18n.ts`, `config/language.ts` (`docs/languages`)
```ts
export function setLanguage(l: Language): void; export function getLanguage(): Language;
export function t(text: MessageKey, params?): string;   // t('BACK'), t('{n} bot|{n} bots', { n })
export function tr(text: string, params?): string;      // for texts that are data; unknown texts stay as they are
```
- The English text is the key. `MessageKey` comes from `de.ts`: a text without a translation is a type error, and `pl.ts` must hold the same keys. Plural forms are separated by `|` (de 2, pl 3). Names of arenas, weapons and bots are not translated.
- Texts are looked up while drawing. Never store a translated text beyond a redraw: `App.applyLanguage` sets the language and has the menus, the HUD (`GameSession.redrawTexts`), the title screen and the announcer renew themselves.
- `ui/menu/languages.ts` draws the switch: a flag plus the language's own name, never translated, on every menu, one press. `MenuScreen.onLanguage` reports it. A new menu must carry it (`tests/i18n/screens.test.ts`).
- The typeface covers the umlauts, ß and the Polish letters (`ui/hud/typeAccents.ts`). `tests/i18n/screens.test.ts` measures every screen in every language: no cut, overlapping or too small text.
- New text: key in both tables, then `npm test`. New language: `config/language.ts`, a table, announcer texts and clips, a flag, the start texts in `index.html`.

---

## 5. Game loop and data flow

```
requestAnimationFrame (renderer.setAnimationLoop; XR or desktop) → App.frame(time, xrFrame)
 │
 ├─ 1. input:   XRInput.sample(frame, dt) | DesktopInput.sample()   → InputActions (tracking space)
 ├─ 2. ui:      pause / back handling (pausePressed); lobby update in the menu; UiManager.update(dt, actions, rig)
 │              (pointer rays, menu clicks)
 ├─ 3. command: session.builder.accumulate(actions)   (state 'match', not paused)
 ├─ 4. sim (only in state 'match', not paused):
 │      session.advance(frameDt) = stepper.advance(frameDt) → n ticks (0..4), each:
 │          builder.writeTo(player.cmd)        (+ recenter delta → applyRecenter)
 │          botManager.update()                → bot cmds
 │          world.step()
 │          world.drainEvents(tickEvents) → bus.emit(e) for each; botManager.onEvents(tickEvents)
 │      alpha = stepper.alpha; matchEnd → results screen after RESULTS_DELAY (2.5 s)
 ├─ 5. views:   session.updateViews(alpha, frameDt, pitch, actions): rig.followActor(player, alpha, frameDt);
 │              bot / pickup / pad / projectile views sync(world, alpha); viewmodel, reticle, fx (particles, beams, flashes),
 │              vignette, fader, hit indicators, wheel, HUD, kill feed, announcements, scoreboard (throttled canvas redraws)
 ├─ 6. audio:   audio.engine.setListenerFromMatrix(camera.matrixWorld); gameAudio.update(dt); audio.update(dt)
 │              (engine voices, announcer, ambience)
 └─ 7. render:  gameRenderer.render() (renderer.render(scene, camera)); stats panel update
```
- `FixedStepper` (`core/loop.ts`):
  ```ts
  export class FixedStepper {
    constructor(dt: number, maxSteps: number);
    advance(frameDt: number): number;   // frameDt clamped to [0, 0.25]; returns ticks to run; drops excess time
    readonly alpha: number;             // accumulator / dt after advance
    reset(): void;
  }
  ```
- **Event consumers** subscribe to the `EventBus` owned by `GameSession`: `FxDirector` (and through it the pickup / pad / projectile views), `GameAudio`, `Announcer` (via AppAudio), `KillFeed`, `Announcements`, `Hud`, `HitIndicators`, `Reticle` (hit marker), `Viewmodel` (recoil / reload), `BotViews` (spawn, fire, damage, jump pad and landing reactions, death pose), `Haptics`, vignette / fader. They must tolerate several ticks of events arriving in one frame. `fx.clear()` and `hitIndicators.clear()` run only on the player's own `spawn` event (not on every spawn: it would wipe live particles and beams).
- **Interpolation**: render state = `lerp(prev, curr, alpha)` for actor positions, rig origin/yaw (§6.3) and projectiles (`render/interp.ts`; positions snap beyond 4 m). Effects are spawned at event positions (no interpolation). The display lags the sim by ≤ 1 tick (16.7 ms); head and controllers are never delayed (they are tracking-space children of the rig). Any camera-facing effect must read the camera's **world** quaternion (the camera is a child of the yawed rig, so `camera.quaternion` is local).
- **Pause**: no ticks; rendering, UI and audio continue (an XR app must keep submitting frames). Triggers: Esc / Y, pointer-lock loss, hidden tab, XR visibility change; the pause menu has an explicit Resume (XR and desktop).
- **Headless**: `GameSession.stepSim(n)` runs step 4's inner loop n times without rendering; used by `__game.step()`. Vitest integration tests construct `World` + `BotManager` directly, without `GameSession`.

### 5.1 App state machine (`app/App.ts`)
```
boot ──(textures, SFX bank, lobby, precompile)──► menu     (lobby + main menu behind the DOM overlay; "Play on desktop" hides it, "Enter VR" starts XR)
menu ──Start──► loading ──(LoadingScreen over the black fader: drop the old session, colliders + nav graph (cached per map), LevelView, session build, precompile, start, fade in)──► match
match ──pause (Y / Esc / session blur)──► match[paused] ──resume──► match | ──quit──► menu | ──restart──► loading
match ──matchEnd event──► results (world frozen, still rendered) ──Rematch──► loading (same config, seed+1) | ──Menu──► menu
```
Leaving a match calls `GameSession.dispose()`: dispose geometries (materials and textures are shared caches and are not disposed per match), unsubscribe the bus. `renderer.info.memory` must return to the pre-match baseline (smoke-tested). On XR end the DOM overlay shows "Resume in VR"; the last match config and the settings are persisted. Spectate (debug / autotest) uses a chase camera behind the first bot with the HUD hidden.

---

## 6. VR specifics

### 6.1 Reference space and rig hierarchy
- `renderer.xr.setReferenceSpaceType('local-floor')`. Session: `navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'], optionalFeatures: ['layers', 'bounded-floor'] })`, then `renderer.xr.setSession(session)`.
```
scene
 └─ rig.root   (Group)  position = interp(actor.rigOrigin) (+ vertical smoothing), rotation.y = interp(actor.rigYaw)
     └─ rig.offset (Group) position.y = heightOffset
         ├─ camera              (XR head; desktop: position (0, 1.6, 0), rotation.x = pitch)
         ├─ controllerRay[L/R]  (renderer.xr.getController(i)) → dominant: Viewmodel, Reticle origin; both: Pointer laser
         └─ controllerGrip[L/R] (renderer.xr.getControllerGrip(i)) → off-hand: wrist HUD, ControllerModels
```
- **Tracking space** = local space of `rig.offset` without the offset = XR reference space. `PlayerRig.trackingToWorld(p, out)` applies `rig.root.matrixWorld × translate(0, heightOffset, 0)` (render-time transform). The sim does the same math with its own `rigOrigin/rigYaw` (`sim/tracking.ts`).
- Controllers are identified by `event.data.handedness` on their `connected` event (indices are not stable). Hand-tracking input sources (`inputSource.hand`) are ignored for gameplay; show "Please use your controllers" on the announcement panel.
- Head pose for input sampling: `frame.getViewerPose(renderer.xr.getReferenceSpace())` (tracking space, current frame). Controller poses: `controllerRay.position/quaternion` (three updates them before our frame callback).

### 6.2 Height
- Standing: eye height is the real head height. Seated: the settings menu has a "Calibrate seated height" action: a 3 s countdown (hold still) averages the head height and sets `seated` plus `heightOffset` (clamped to −0.5..1.0); turning `seated` off resets the offset. The hit capsule follows the tracked eye height (`PLAYER_EYE_MIN..MAX`), so physically ducking makes the player harder to hit; the movement hull stays 1.7 m (maps keep ≥ 2.4 m clearance where walkable).

### 6.3 Rig, turning and roomscale (`sim/tracking.ts`, `xr/PlayerRig.ts`)
`resolveView(world, actor, frozen)` for the tracked player, per tick (R = rotation by `rigYaw`, h = `cmd.head`):
1. **Turn**: if `cmd.turnDelta ≠ 0`: `headW = rigOrigin + R·(h.x, 0, h.z)`; `rigYaw += turnDelta`; `rigOrigin.xz = headW.xz − R'·(h.x, h.z)` (pivot around the head). If `cmd.snapTurn`: copy `rigYaw/rigOrigin` into `prevRigYaw/prevRigOrigin` (no interpolation across a snap).
2. **Roomscale follow** (alive only): `d = headW.xz − pos.xz`. If `|d| > ROOMSCALE_MAX_STEP`: `rigOrigin.xz −= d` (recenter / tracking jump: move the rig, not the body). Else hull-trace the body by `d` (horizontal slide, no step-up); `rigOrigin.xz −= (d − moved)` so the head is pushed back out of walls.
3. **Locomotion** happens in `moveActor`; afterwards `rigOrigin += (pos − posBeforeMove)` so the rig follows the body (this is in `movement.ts` → it calls `followRig(actor, delta)` from `tracking.ts` for tracked actors).
4. **View**: `eyeHeight = clamp(h.y + heightOffset)`; `eyePos = (headW.x, pos.y + eyeHeight, headW.z)`; `aimOrigin = rigOrigin + R·(cmd.aimOrigin + (0, heightOffset, 0))`; `aimDir = R·cmd.aimDir`; `viewYaw/viewPitch` from `aimDir`.
5. **Spawn**: `rigYaw = spawnYaw − cmd.headYaw`, `rigOrigin` chosen so the current head is above the spawn point; `prev* = current`.
   Invariant: `rigOrigin.y === pos.y` at all times (the rig floor is the body's feet); roomscale only changes x/z.
6. Bots / dummies: `eyePos = pos + (0, BOT_EYE_HEIGHT, 0)`, `aimOrigin = eyePos`, `aimDir = normalize(cmd.aimDir)`.

`placeRigAtSpawn` (from `sim/tracking.ts`) is called by `spawns.ts` for the player.

**Recenter** (system recenter / reference-space `reset` event): `XRSessionManager` emits `recenter`; `PlayerCommandBuilder.markRecenter()` / `takeRecenter()` hand the head jump to `applyRecenter(player, delta)` (`xr/PlayerRig.ts`), which absorbs it in the rig instead of the roomscale follow reading it as walking; menus are re-placed in front of the head.

Render side, `PlayerRig.followActor(actor, alpha, dt)`: `root.position = lerp(prevRigOrigin, rigOrigin, alpha)`, `root.rotation.y = lerpAngle(prevRigYaw, rigYaw, alpha)`; **vertical smoothing**: when grounded and the per-frame rig height change is < 0.6 m (steps, ramps), smooth `root.position.y` with a critically damped spring (time constant 0.06 s); snap when airborne or for larger jumps. In menus `PlayerRig.setFree(pos, yaw)` plus `applyFreeTurn(delta)` (no sim).

### 6.4 Turning and locomotion input (`xr/XRInput.ts`, `input/stick.ts`)
- Deadzone 0.15 radial, rescaled to 0..1 (`MOVE_DEADZONE`).
- Snap turn: dominant stick x ≥ 0.7 inside ±45° of the x-axis fires one snap of `snapAngleDeg` (right stick right = turn right = negative yaw); re-arm when |x| < 0.3. Smooth turn: `turnDelta = −x · smoothTurnDegPerSec · dt` (deadzone 0.2).
- Weapon cycle: dominant stick flick ≥ 0.75 inside ±35° of the y-axis: up = next, down = previous; re-arm < 0.3. Disabled while the wheel is open (the stick drives the wheel).
- Locomotion: off-hand stick; `moveBasisYaw` = gaze yaw. `PlayerCommandBuilder` writes `cmd.moveYaw` = gaze yaw (`'head'`, `'headFixed'`), or for `'stick'` a body heading fixed in tracking space, so only the turn stick (`rigYaw`) rotates it in the world; it is re-anchored to the gaze on spawn (`anchorBodyToHead`), on recenter and when the mode is switched on. The sim's world wish direction is `forward(rigYaw + moveYaw) · y + right(…) · x`.
- Turning with the gaze (`'head'` only, `input/gazeTurn.ts`): pushing the move stick forward while looking aside turns the rig towards the gaze, for players who sit or do not turn around. The owner asked for this camera motion; it is opt-in (default is `'stick'`) and the vignette counts it as turning.
  - The headset only knows the head, so the off-hand controller's heading stands in for the torso. Angle = head yaw − controller yaw − learned resting angle. A real body turn moves both and causes no turn.
  - A turn starts above 15°, runs down to 5° (ending it at the start angle would leave the neck twisted) and never changes sides. Rate = angle / 40° (max 1) × forward stick × 1.5 × `smoothTurnDegPerSec`, eased with 0.05 s: a target 60° aside is ahead again (within 10°) in under 0.5 s at the default speed. The first version (20°, 60°, 1 ×, 0.1 s) took 0.8 s and trailed behind on the headset.
  - The resting angle is learned slowly outside turns and from turns longer than 4 s, so a new way of holding the controller fades out instead of turning forever.
  - `XRInput` writes it to `gazeTurnDelta`, not `turnDelta`: the lobby ignores it, and the builder drops it while movement is suppressed or `writeTo(cmd, canMove = false)` (dead, countdown, match over). No turn while the weapon wheel is open or a pose is lost.
- No acceleration curves beyond the movement constants; no head bob, no camera shake, no FOV change in VR.

### 6.5 Controller mapping (Quest Touch Plus, xr-standard gamepad: buttons 0 trigger, 1 squeeze, 3 stick press, 4 A/X, 5 B/Y; axes 2/3 stick)
| Action | Right-handed (default) | Left-handed (mirrored) | Desktop |
|---|---|---|---|
| Move | left stick | right stick | W A S D |
| Turn (snap / smooth) | right stick x | left stick x | mouse x |
| Look up/down | head | head | mouse y |
| Next / previous weapon | right stick flick up / down | left stick flick up / down | mouse wheel |
| Fire | right trigger | left trigger | left mouse |
| Jump | A (or left trigger / right grip via `jumpButton`) | X (or right trigger / left grip) | Space |
| Weapon wheel (hold, select with stick, release confirms) | B | Y | — (keys 1–5) |
| Quick-switch to last weapon | right grip (A when jump is right grip) | left grip (X when jump is left grip) | Q |
| Reload | left grip | right grip | R |
| Scoreboard (hold) | X | A | Tab |
| Pause menu | Y | B | Esc |
| Respawn when dead | fire | fire | left mouse |
| Menu pointer select | trigger of the pointing hand | same | left mouse (cursor) |
The left controller's ≡ button and the Meta button are reserved by the system and never used.

### 6.6 Weapon holding and aiming
- The Viewmodel is parented to the **dominant controller's target-ray space** (`getController`), offset so its grip sits in the hand: `XR_OFFSET = (0, 0, 0.07)` plus a per-weapon y offset of `−WEAPON_MUZZLE[id].y`, so the muzzle lies exactly on the aim ray (unit-tested), `XR_PITCH = 0`, and the pistol grip of every model raked by `GRIP_RAKE = −0.52` (~30°). This guarantees the barrel is exactly the gameplay aim ray (`InputActions.aim` = target ray origin and −Z). The headset tuning knobs are `XR_OFFSET[2]` and `GRIP_RAKE` in `render/viewmodels/`, never the pitch.
- Hitscan rays start at the aim origin; tracers are drawn from the visual muzzle point. Projectiles spawn at `aimOrigin + aimDir·0.25`; if that point is inside geometry, they spawn at the aim origin.
- Reticle: at the first surface/actor hit along the aim ray (`CollisionWorld.traceRay` + actor capsules once per frame, max 120 m), constant angular size. One shape per weapon (`reticleShapes.ts`): the ticks of the pulse rifle and the ring of the shotgun lie on the real `spreadRad` cone (unit-tested), the other weapons have no spread and show none. The opponent cue (open diamond, orange) means only "this ray meets an opponent within range". While the weapon cannot fire the shape gives way to a progress arc, without ammunition to a broken bar. VR: depth test on, drawn 5–15 % closer to the eye on the same line of sight; desktop: depth test off. Hit markers differ by shape: single ticks (hit), double ticks (armour), brackets (kill). No fog, so reticle, markers, beams and damage crescents share one shader program.
- Haptics: `xr/haptics.ts` pulses one hand (feature-detected, best effort, scaled by `Settings.haptics`) and holds the UI ticks (hover 0.1 / 10 ms, weapon wheel detents). `xr/GameHaptics.ts` maps match events to patterns of short pulses (at most 130 ms each) timed like the sound: per weapon in the gun hand (Breacher two barrels and two pump strokes, Lancer crack and coils), reload, dry fire, rail ready, elimination; damage in both hands with the attacker's side stronger, thinner with armour; power items, pads, hard landings, rockets nearby, respawn, countdown and match end in both hands; small items in the other hand. Each hand feels one thing at a time (priorities), automatic fire rests more than half the time, and a menu cancels what is still queued.
- Desktop: viewmodel attached to the camera, scale 0.45, offset `(0.17, −0.16, −0.22)`, 0.05 rad yaw inward; aim = camera forward.

### 6.7 Menus and HUD placement
- **Menus** (`docs/menu-lobby`): world-space panels at scene root. VR: 1.9 m in front of the head, 0.1 m below the eyes, placed when the screen opens, re-placed on "recenter" and after the head has been > 100° away for 3 s. Desktop: square in the middle of the view in every frame, whatever the pitch, at the distance that fits the window. They draw over everything (no depth test) and the HUD hides behind them. Laser pointer from either controller; the hand whose trigger was pulled last becomes the active pointer. Ray-vs-panel is analytic (`rayPanelHit`, no `Raycaster`) against the panels of the active screen only. `UiManager` has `push / pop / replace / clear / back`; Pause (Y / Esc) calls `back()`.
- **Menu input**: pointer, or arrows / WASD with Enter / Space (`ui/menu/focus.ts`: nearest widget ahead; left / right step a focused slider). A press counts on release over the same widget. After a change of screen presses are ignored for 0.25 s, on the results for 0.7 s (the player was firing a moment ago); restart, leaving a match and resetting the settings need a second press within 3 s.
- **Design** (`docs/hud-redesign`): one system for desktop and VR. Every state differs by shape as well as by colour, nothing blinks permanently, panels redraw only on change.
- **Wrist HUD** (VR) on the off-hand grip, inner side of the wrist, tilted toward the face (`HUD_TILT = 0.35`, must match `ControllerModels` dock): health, armour, match standing. It brightens and scales 1 → 1.4 when the user looks at it (head forward · panel normal between −0.7 and −0.9).
- **Screen HUD** (desktop): camera children at 1 m, depth test off, placed by `ui/hud/layout.ts` from field of view, aspect and `hudScale`: vitals lower left, ammo and weapon rack lower right, match header top centre, messages below it, kill feed upper right. Panels never overlap (tested from 1:1 to 32:9 at 80–130 %); on ultrawide screens the HUD stays within a 2:1 area.
- **Active power-up** (`ui/hud/power.ts`): name, seconds and a bar in the colour of the effect; desktop bottom centre (above the vitals on narrow screens), VR below the wrist panel, away from the hand. One draw call, only while an effect runs. Its headline has the same colour (`MessageMeta.tint`).
- **On-gun display** (`ui/hud/gunPlate.ts`): in VR the only ammo display, with digits, state and a tab for critical health; on desktop only the magazine or stock gauge, because the digits are in the corner (weapons without a magazine have their gauge only here). It steps aside while the VR wheel is open.
- **Messages + kill feed** in VR: world-placed at 2.0 m, facing the head, 14° above the line of sight and 22° to the right / 10° above; they lazily follow the head yaw (start following when the yaw difference exceeds 35°, rate 8 / s). Two message lanes show one message each; `ui/hud/messages.ts` holds priorities, a queue of three and the 3.5 s expiry. Messages hide while a modal or the scoreboard is open.
- **Scoreboard** (hold): appears 1.5 m in front of the head, world-locked while held; desktop: between match header and lower panels. Frame height follows the number of players, also on the results screen.
- **Weapon wheel**: five separate tiles (0.21 m) in front of the dominant controller, facing the head (scene root in XR, camera child on desktop); it ignores depth (transient modal). The selection is committed by `InputActions.selectWeapon` on release.
- **Damage direction**: head-locked crescents that point exactly at the attacker, thin for light and double for heavy hits (`HEAVY_INTENSITY`), with a bright inner rim on a dark contour, on a ring at 16° (desktop) or 24° at 2 m (VR), visible only briefly (fade 0.6 s). Only transient feedback is head-locked; nothing persistent.

### 6.8 Comfort vignette (`xr/Vignette.ts`)
- A head-locked quad (child of the camera, z = −0.2 m, `depthTest: false`, `renderOrder: 999`, transparent) with a radial `ShaderMaterial`: `alpha = smoothstep(inner, inner + 0.25, r) · strength`, tint colour uniform (black; red pulse for damage). `inner` per level: low 0.40, medium 0.30, high 0.22 (`VIGNETTE_INNER_BY_LEVEL`).
- Target strength = `clamp(horizontalSpeed / moveSpeed · 0.6 + |turnRate| / 3 · 0.6 + (airborne ? 0.3 : 0), 0, 1) × levelMax` with `levelMax` low 0.35 / medium 0.55 / high 0.75; attack 0.08 s, release 0.2 s. Snap turns add a 0.12 s pulse; with `Settings.snapBlink` a snap also triggers a 0.1 s edge blink (`snapTurnBlink`, strength 0.9). Damage adds a weak red tint at the edge (`damageFlash(amount)`, 0.35 s, strength at most 0.08; the direction crescents carry the information) that also works at level `off`. Hidden (`visible = false`) when strength < 0.01. On desktop the comfort vignette is forced off (damage flash only).
- Pure function `export function vignetteTarget(speed: number, moveSpeed: number, turnRate: number, airborne: boolean, level: Settings['vignette']): number` (unit-tested).

### 6.9 Fader, session lifecycle, desktop parity
- `xr/Fader.ts`: same quad technique, full opacity colour fade (black or dark red). Used for: loading (fade to black, build, fade in), respawn (`fader.respawn()`: 0.1 s to black / 0.25 s back), death (`fader.death()`: dark red 50 % in 0.6 s, hold 0.2 s, clears within 1 s total; the camera never moves on death), pause dim (40 %, `session.setPauseDim`). `toneMapped: false`, no allocation per fade.
- **Session start**: apply refresh rate and foveation, place menu panels in front of the head, switch PlayerRig from desktop mode (camera reset to tracking control), resume `AudioContext`. **Session end**: pause the match, restore desktop camera (position (0, 1.6, 0), pitch 0), show the DOM overlay ("Resume in VR" / "Continue on desktop"). **`session.visibilityState !== 'visible'`** (system menu): pause and suspend / duck audio; resume needs an explicit "Resume" click. While an immersive session presents, `document.hidden` must not suspend audio (the Quest Browser may report it); the XR session's own `visibilityState` decides (`AudioEngine.setXrActive`, being finalised by the bug-bash task).
- **Loading** (`ui/LoadingScreen.ts`): camera child on the desktop, world-placed in VR, over the black fader. Five steps (`clear, paths, arena, fighters, shaders`), each set right before its work starts; the bar shows finished steps only and never moves by time. `paths` is skipped when the arena's graph is still cached. No minimum duration.
- **Desktop parity**: the same App, menus (3D panels, mouse ray with the cursor unlocked), HUD (panels attached to the camera in desktop mode), sim and bots. Pointer lock on click in a match; losing pointer lock opens the pause menu. No screen shake or head bob anywhere. The DOM is limited to the startup screen in `index.html` (word mark, status, reload after a failed script; no script needed for its looks) and the title screen: language switch, Enter VR (if `navigator.xr.isSessionSupported('immersive-vr')`), Play on desktop, controls, error messages.

---

## 7. Collision and movement

### 7.1 Brush trace (Quake-style)
- **Brush** = convex set of planes `n·p ≤ d` with outward normals; builders append the AABB's six axial planes as bevels (needed for correct box traces at edges); duplicates within 1e-6 are skipped. Ramps: 5 planes (bottom, 2 sides, back, slope) + axial bevels. Cylinders: `sides = 12` vertical planes + top + bottom.
- **traceBox(start, end, half)**, per candidate brush: for each plane, `offset = |nx|·hx + |ny|·hy + |nz|·hz`, `d1 = n·start − (d + offset)`, `d2 = n·end − (d + offset)`. If `d1 > 0 && d2 > 0` → miss this brush. If both ≤ 0 → continue. If `d1 > d2` (entering): `f = (d1 − ε)/(d1 − d2)`, `enter = max(enter, f)` (remember the plane). Else (leaving): `f = (d1 + ε)/(d1 − d2)`, `leave = min(leave, f)`. Track `startOutside = any d1 > 0`, `endOutside = any d2 > 0`. After planes: if `!startOutside` → `startSolid = true` (and `allSolid` if `!endOutside`), fraction 0. Else if `enter < leave && enter > −1 && enter < out.fraction` → `out.fraction = max(0, enter)`, normal = entering plane. `ε = TRACE_EPSILON`.
- **Broadphase**: 2D grid over map XZ bounds, cell 4 m; each cell lists brushes whose AABB overlaps it. A trace collects the cells overlapped by the swept AABB (for rays longer than 16 m: 2D DDA along the ray). A per-trace stamp array (`Uint32Array` + incrementing counter) prevents testing a brush twice. Also reject brushes whose AABB (expanded by `half`) doesn't overlap the swept AABB.
- `traceRay` = `traceBox` with half (0, 0, 0).
- Typical arena: 150–400 brushes. Target cost: ≤ 3 µs per short hull trace on desktop.

### 7.2 Movement (`sim/movement.ts`, `moveActor(world, actor)`)
Hull: AABB centred at `pos + (0, 0.85, 0)`, half `(0.3, 0.85, 0.3)`. Per tick:
1. **Ground check**: trace the hull down by `GROUND_PROBE`; grounded if hit with `normal.y ≥ MIN_WALK_NORMAL_Y` and `vel.y ≤ 1` and not in pad air lock. Emit `land` when becoming grounded with `|vel.y| > 3`.
2. **Wish**: `wishDir` from the command (§6.4), `wishSpeed = |stick| · world.moveSpeed · (bot ? profile.moveSpeedScale : 1)`.
3. **Jump**: on `jumpPressed` set `jumpBufferUntil = time + JUMP_BUFFER`. If `time ≤ jumpBufferUntil` and (grounded or `time − lastGroundedTime ≤ COYOTE_TIME`) → `vel.y = JUMP_VELOCITY`, grounded = false, `takeoffSpeed = |vel.xz|`, emit `jump`. Holding jump does not auto-repeat.
4. **Ground**: friction `drop = max(speed, STOP_SPEED) · FRICTION · dt` on horizontal speed, then Quake accelerate `add = min(GROUND_ACCEL · dt · wishSpeed, wishSpeed − vel·wishDir)`; vertical velocity projected onto the ground plane.
5. **Air**: same accelerate with `AIR_ACCEL`; then clamp horizontal speed to `max(world.moveSpeed, takeoffSpeed)` (no strafe-jump speed gain; pads and knockback set `takeoffSpeed`); `vel.y −= GRAVITY · dt`, clamp to `−MAX_FALL_SPEED`.
6. **StepSlideMove**: slide-move (up to 4 bumps; clip velocity `v −= n·(v·n)·1.001` against each hit plane; two-plane crease: move along `n1 × n2`; three planes → stop). If grounded and horizontally blocked: retry from `pos + STEP_HEIGHT` up (trace up, slide, trace down) and keep the result with more horizontal progress (Quake 3 approach).
7. **Ground snap**: if grounded last tick, not jumping, not pad-locked: trace down `GROUND_SNAP`; if a walkable surface is hit, move to it (prevents airborne hops on ramps and stair colliders).
8. **Stuck recovery**: if the hull starts in solid, try offsets of ±0.05…0.3 m along the 26 grid directions; if none is free, return to the last known free position (kept per actor).
9. **Footsteps**: grounded horizontal distance accumulates in `stepAccum`; every 2.2 m (comfort speed: 1.8 m) emit `footstep` with the ground surface.
10. Tracked actor: `followRig(actor, displacement)` (§6.3).

Feel defaults (`MOVE_SPEED.standard = 5.0 m/s`): full speed within ~3 ticks, stop from 5 m/s within 6 ticks (0.1 s, ~0.13 m slide; `FRICTION = 20`, short acceleration ramps are more comfortable than inertia in VR; side effect: analog wish speeds below 1.0 m/s settle at about half, only affecting stick deflections < 0.2), jump 0.81 m, gravity 18 m/s² (snappy, short airtime). Grounded means `vel.y ≤ 1` or `vel · normal ≤ 1` against a walkable normal; grounded velocity is projected onto the ground plane keeping its speed; gravity uses the averaged velocity; stuck recovery nudges 3 mm when exactly touching. Quake-speed (≈ 8 m/s) is intentionally not offered; `fast` (6.5 m/s) is for experienced VR players. **No fall damage.** Falling below `killY` kills with cause `'void'`.

### 7.3 Jump pads, knockback, splash
- Pad trigger: cylinder `radius` × 0.6 m above the pad top; grounded or falling actors entering it get `vel = launch` (precomputed with `computeLaunch`), `padLockUntil = time + PAD_AIR_LOCK`, `padCooldownUntil = time + PAD_RETRIGGER`, `takeoffSpeed = |launch.xz|`; emit `jumpPad`. Air control stays enabled (small corrections).
- **Splash** (`projectiles.ts`): on impact, for each living actor: `dist` = distance from the explosion point to the actor's capsule segment, minus `HIT_RADIUS`, clamped ≥ 0; if `dist < splashRadius` and `traceRay(explosion + normal·0.05 → actor hull centre)` is clear: `dmg = splashDamage · (1 − dist/splashRadius)`; direct-hit victim takes `damage` instead and no splash. Knockback direction = `normalize(hullCentre − explosion + (0, 0.3, 0))`, magnitude `knockback · dmg / 100`. Self-damage scaled by `selfDamageScale` (rocket jumping works with `knockback: 'full'`, apex ≈ 2 m; the default `'reduced'` (×0.5) gives ≈ 0.5 m; the player's knockback is scaled by settings, bots always full; bots do not rocket-jump). Constants: `PROJECTILE_OWNER_GRACE = 0.1`, `KNOCKBACK_UP_BIAS = 0.3`. `spawnProjectile` returns null when the 64-projectile pool is full (ammo is still consumed) and emits `projectileFired`.
- **Projectiles**: per tick, swept from `pos` to `pos + vel·dt`: world via `traceBox(half = radius)`, actors via `rayCapsule(…, HIT_RADIUS + radius)` excluding the owner during the first 0.1 s; nearest hit wins. Lifetime expiry explodes rockets in place and silently removes plasma.

---

## 8. Bot AI

This section fixes the structure, budgets and numbers; tuning from the M5 balance pass is folded in (see "As built" in §8.5 and the table in §8.6).

### 8.1 Navigation graph (`ai/navgraph/generate.ts`)
1. **Walkable surfaces**: top faces of box / cylinder / obb prims and ramp/stairs slopes with `normal.y ≥ MIN_WALK_NORMAL_Y`, excluding `nav.exclude` boxes and `visible: false` clip brushes.
2. **Sampling**: grid with `nav.spacing` (2.0 m) per surface, inset 0.4 m from edges; drop a sample to the floor via `traceBox` down; keep if the standing hull fits (`!testBox`) and the floor is walkable. Merge samples closer than 0.8 m. Add one node at every pickup spot, spawn point, pad centre and pad target (flags `pickup` / `spawn`).
3. **Links** between nodes within 1.5 × spacing horizontally:
   - `walk`: |Δy| ≤ STEP_HEIGHT or along a ramp: hull trace along the segment at +STEP_HEIGHT, plus ground probes every 0.5 m (no gaps, no drop > STEP_HEIGHT). Bidirectional.
   - `drop`: one-way down, Δy ≤ 8 m (`NAV_MAX_DROP`), horizontal ≤ 4 m (`NAV_MAX_DROP_HORIZONTAL`), clear arc (trace out horizontally, then down); `link.speed` is the approach speed at which the ballistic fall lands on `to`.
   - `jump`: one-way up to 0.75 m Δy and ≤ 2.5 m gap, verified by simulating `moveActor` with a jump command (headless, ≤ 60 ticks), validated at `NAV_SAFE_SPEED` (= comfort speed × 0.85, the slowest bot).
   - `pad`: from the pad node to the node nearest the pad target (verify by simulating the launch).
   - `nav.links` hints are added as given (validated the same way; failures are logged, not fatal).
4. **Costs**: walk = distance; jump = distance + 1; drop = 0.8 · distance + 0.5; pad = horizontal distance + 1.
5. Nodes outside the main strongly connected component are pruned; `NODE_SOFT_MAX = 420` (auto spacing grows until the count fits, unless `nav.spacing` is given: the arenas pin explicit values, ≈ 390–420 nodes each). Nodes also carry tactical data (`cover`, `exposure`, `ledge`). Generation is one synchronous call per map load (cold 63–95 ms in Node, 23–54 ms warm; the old ≤ 150 ms Quest target was dropped). A unit test asserts that all spawn and pickup nodes of every map lie in one strongly connected component; `graph.stats.warnings` lists failed hints and pads that miss.

### 8.2 A* (`astar.ts`)
Binary heap over node ids (lazy deletion); `Float64Array` g-scores, `Int32Array` parents, `Uint32Array` visit stamps (no clearing between searches); Euclidean heuristic scaled by the graph's `heuristicScale` (keeps it admissible); `ASTAR_MAX_EXPANSIONS` cap (returns −1); `dijkstra()` for `NavGraph.costsFrom` / `pathCost`. `PathQueue` (in `BotManager.ts`) queues path requests and runs at most `MAX_PATHS_PER_TICK` searches per tick.

### 8.3 Scheduling and perception
- `BotManager.update()` per tick: `perception.process(MAX_LOS_CHECKS_PER_TICK)`; run `think()` for at most `MAX_THINKS_PER_TICK` bots whose `nextThink ≤ time` (staggered start offsets, interval `1/thinkHz`); then `tick()` for every bot (cheap: steering, aim, fire).
- LOS: `traceRay(observer eye → target chest (pos + 1.2))` plus a second ray to the head if the first fails. Visibility requires distance ≤ `visionRange` and angle to the view direction ≤ `fovDeg/2` (targets that damaged the bot in the last 2 s are always "known").
- Hearing: `fire`, `projectileHit`, `footstep` and `jumpPad` events within `hearingRange` set an investigate position (no LOS needed).
- Memory: last seen position/time per target; forgotten after `memoryTime`.
- Survival (`ai/pressure.ts`): at most `WaveDef.shooters` bots hold a turn to shoot at the player (1 in the first wave, up to 3 / 4 / 5 / 6). A turn lasts 3.5 s while others wait and ends 0.7 s after the player is out of sight. Bots without one take the goal `flank`: a place about a quarter turn around the player, rather behind cover. With nobody in sight they `hunt`: they know roughly where the player is and close in, the last two all the way. No bot shoots while a teammate stands in the line.

### 8.4 Brain states
| State | Enter when | Behaviour |
|---|---|---|
| `roam` | nothing better | walk to a random distant node or the best low-value item |
| `seekItem` | best goal score ≥ 0.35 | path to the item; abort if taken (and not tracking timers). Taking the goal item ends the goal in every state, so its old score cannot hold the bot at the empty spot |
| `engage` | target visible & reaction delay elapsed | strafe / range keeping, aim, fire; may divert to items within 6 m |
| `chase` | target lost < `memoryTime` ago or heard | path to last known / heard position, then `roam` |
| `retreat` | health < `retreatHealth` and enemy visible and a health/armor goal exists | path to it while shooting back; kept without line of sight until that enemy is dead or forgotten (`memoryTime`), the bot has recovered or its way is over. While a bot only notices an enemy it keeps its state, but a retreat without an item or a finished chase turns to `roam`: both have no way left and would stand still |
| `dead` | death | idle until respawn (bots respawn automatically after `BOT_RESPAWN_DELAY`) |
Target selection: visible enemies scored by `1/distance + recently damaged me + low health`, switch with hysteresis 0.5 s. Bots target the player and each other equally (free-for-all).

### 8.5 Aim, combat, steering
- **Aim** (`aim.ts`): desired point = target chest + lead (`targetVel · (dist / projectileSpeed) · leadAccuracy` for projectiles); splash weapons with `splashAimAtFeet` aim at the target's feet when the target is grounded. Error = angular offset (yaw, pitch) following an Ornstein-Uhlenbeck process (θ = 2/s) with σ = `aimErrorDeg · (1 + aimMovingPenalty · targetLateralSpeed) · settle`, where `settle` decays from 1 to 0.35 over `aimSettleTime` while tracking the same target and jumps back to 1 on target switch (+50 % after taking damage). The aim direction rotates toward (desired + error) limited by `aimTurnSpeedDeg` and smoothed with time constant `aimSmoothing`.
- **Fire decision**: target visible, reaction elapsed, weapon ready, distance within `[minRange·0.5, maxRange·1.2]`, angle between aim and desired < `fireConeDeg` (rail: × 0.5; splash weapons: × 2). Bots reload when the mag is empty, or when no target is seen and mag < 50 %.
- **Weapon choice** (`combat.ts`): `score = preference · rangeScore(dist) · (hasAmmo ? 1 : 0) · (rocket && dist < minRange ? 0 : 1)`; `rangeScore` is 1 at `idealRange`, linear to 0.2 at `minRange·0.5` and `maxRange`, 0 beyond `maxRange·1.3`. Noise `± (1 − weaponChoiceSkill) · 0.3`. Switch only if > 25 % better and ≥ 1.5 s since the last switch.
- **Strafing**: lateral direction perpendicular to the target, flips every `U(strafeMin, strafeMax)` s, magnitude `strafeSkill`; range keeping (approach if dist > 1.3·ideal, back off if < 0.7·ideal); random jumps with `jumpDodgeChance` per second while engaged.
- **Steering** (`steering.ts`): follow path nodes, skip ahead when the hull trace to node i+2 is clear and the floor below it never rises by more than a step (checked at think rate; the trace is raised and slanted, so from afar it clears the edge of a ledge that is too high); arrive radius 0.6 m; **ledge safety**: before moving/strafing in a direction, probe ground 1.0 m ahead (trace down 3 m); unsafe directions are zeroed unless the current link is a `drop`/`pad`. Stuck: no progress 0.5 m in 1.0 s → jump; 2.0 s → repath from the nearest node; 4.0 s → new goal (height counts as progress only while grounded, so the stuck jump itself does not restart the clock). A bot standing more than 1.2 m above or below the height range of its walk link (fell off a balcony) is off the path and repaths at once. The same goes for a bot standing above a drop link's target, more than 0.6 m off the link's line, whose straight way to it is barred (carried past the opening in a parapet), and for a grounded bot on a walk link in the same position (knocked off the side of a ramp); until the new path is there it heads for the link's near end, unless that is more than a step above it. Beside the opening of a drop link (more than 0.25 m off its line with the straight way barred) the bot heads for the link's near end, too: the new path usually starts with the same link. A drop link that ends on a jump pad is given up when the pad throws the bot: it flies without input and plans again where it lands. A path that ended without its item (carried over it in the air) is planned again as long as the item stays the goal; the final approach to an item also works from above (off a crate).
- **Goals** (`goals.ts`): `score = def.botValue · need · awareness / (1 + pathCost / 15)`; need: health `(cap − hp)/cap`, mega `0.6 + (200 − hp)/200`, armor `(200 − armor)/200`, weapon 1 if not owned / 0.2 if owned with < 50 % ammo / else 0, ammo `1 − ammo/max` (0.1 if weapon not owned), random power-up 1 (easy bots take one only when they walk over it). With `tracksItemTimers` a pickup that respawns before the bot can arrive is treated as available.

As built (T3.9, T5.2): the aim is a damped spring (`aimDamping` ζ < 1 overshoots on flicks) with a turn-rate limit; part of the target's angular velocity is fed forward (`aimFeedForward`) and the perceived target velocity is smoothed (`velEstimateTime`), so direction changes fool the lead for a moment. Each hitscan shot gets an independent trigger flinch (`shotJitterDeg`, `railJitterDeg` for the rail) that caps hit rates for VR fairness (pulse at 15 m ≈ 11 / 25 / 40 / 50 %, rail at 25 m ≈ 5 / 9 / 20 / 27 % easy → nightmare against a VR-like strafing target; `tests/ai/aim.test.ts` pins the bands). An engaged bot that strafes in place for 2 s without progress, or finds no way to strafe at all, relocates (`HOLD_RELOCATE_STUCK`): it walks toward a random node for up to 1.5 s (`RELOCATE_TIME`), and jumps off first where the nav graph has no node. Where both strafe directions and the way to the nearest node lead over an edge it steps toward the middle of the open directions. Path requests wait while a bot is airborne, except for one that hangs still in a gap between steep faces, which never counts as grounded (`WEDGED_STEP`). They start at a node at most 0.8 m above the bot (`START_MAX_UP`), not on a ledge it cannot jump to. A new path that soon leads over the link being followed goes on there (`KEEP_LINK_MAX`). A bot that dodges within 1 m for 3 s relocates, too (`HOLD_NARROW_TIME`). A bot that hangs in such a gap for 1 s backs out, then tries either side (`WEDGED_TIME`, `UNWEDGE_TIME`). An engaged bot also stops backing away from a too-close target after 0.6 s without progress (`HOLD_BACKOFF_STUCK`). Bots aim at the chest (~1.1 m), not the eyes. Bot + world cost: ≤ 0.042 ms / tick for 7 Nightmare bots (desktop Node).

### 8.6 Difficulty profiles — `config/difficulty.ts`
```ts
export interface DifficultyProfile {
  id: DifficultyId; label: string;
  reactionTime: number; aimErrorDeg: number; aimMovingPenalty: number; aimTurnSpeedDeg: number;
  aimSmoothing: number; aimSettleTime: number; leadAccuracy: number; fireConeDeg: number;
  fovDeg: number; visionRange: number; hearingRange: number; memoryTime: number; thinkHz: number;
  strafeSkill: number; strafeMin: number; strafeMax: number; jumpDodgeChance: number;
  aggression: number; retreatHealth: number; itemAwareness: number; tracksItemTimers: boolean;
  splashAimAtFeet: boolean; weaponChoiceSkill: number; moveSpeedScale: number;
  // added in T3.9: aim dynamics and VR-fairness accuracy caps (see §8.5 "As built")
  aimDamping: number; aimFeedForward: number; velEstimateTime: number; shotJitterDeg: number; railJitterDeg: number;
}
export const DIFFICULTY: Readonly<Record<DifficultyId, DifficultyProfile>>;
```
| field | easy | medium | hard | nightmare |
|---|---|---|---|---|
| reactionTime (s, ±20 % jitter) | 0.75 | 0.45 | 0.28 | 0.15 |
| aimErrorDeg (σ) | 6.0 | 3.9 | 2.0 | 1.0 |
| aimMovingPenalty (per m/s) | 0.25 | 0.16 | 0.10 | 0.05 |
| aimTurnSpeedDeg (/s) | 160 | 260 | 420 | 800 |
| aimSmoothing (s) | 0.22 | 0.14 | 0.09 | 0.04 |
| aimSettleTime (s) | 1.5 | 1.0 | 0.7 | 0.4 |
| leadAccuracy | 0.2 | 0.5 | 0.8 | 0.95 |
| fireConeDeg | 9 | 6 | 4 | 2.5 |
| fovDeg | 110 | 130 | 150 | 170 |
| visionRange (m) | 30 | 45 | 60 | 80 |
| hearingRange (m) | 12 | 20 | 28 | 36 |
| memoryTime (s) | 2 | 3 | 4 | 5 |
| thinkHz | 5 | 8 | 10 | 12 |
| strafeSkill | 0.2 | 0.5 | 0.8 | 1.0 |
| strafeMin / Max (s) | 1.2 / 2.0 | 0.8 / 1.5 | 0.5 / 1.1 | 0.35 / 0.8 |
| jumpDodgeChance (/s) | 0 | 0.1 | 0.25 | 0.4 |
| aggression | 0.35 | 0.55 | 0.75 | 0.9 |
| retreatHealth | 45 | 40 | 30 | 25 |
| itemAwareness | 0.3 | 0.6 | 0.85 | 1.0 |
| tracksItemTimers | false | false | true | true |
| splashAimAtFeet | false | false | true | true |
| weaponChoiceSkill | 0.4 | 0.7 | 0.9 | 1.0 |
| moveSpeedScale | 0.85 | 0.95 | 1.0 | 1.0 |
| aimDamping (ζ) | 0.5 | 0.58 | 0.66 | 0.74 |
| aimFeedForward | 0.45 | 0.65 | 0.8 | 0.9 |
| velEstimateTime (s) | 0.4 | 0.28 | 0.18 | 0.1 |
| shotJitterDeg / railJitterDeg | 2.0 / 3.2 | 2.0 / 2.4 | 1.6 / 1.8 | 1.5 / 1.5 |
`aggression` scales chase duration, willingness to push into a target's range and item-vs-fight priority. Easy bots with `itemAwareness 0.3` only consider health and weapons within 25 m path distance. Bots never cheat (no wallhacks, same weapons/damage as the player). Bot names (`config/botNames.ts`, original call signs): Kerf, Gloam, Patina, Shim, Ostra-9, Alder (until the campaign Halcyon, now the name of its AI), Lichen, Scoria (the player is `PLAYER_COLOR` `0xe8f4ff` in `config/botNames.ts`; the world creates the player actor with `0x3ef0ff`). Identity colours are arena-aware: every arena has its own table whose hues stay ≥ 35° away from that arena's accent / secondary / pad colours with pairwise ΔE ≥ 18, and a colour-blind table (Okabe-Ito based) selected by `Settings.botPalette`, where `BotViews` also draws per-identity pattern masks; `GameSession` calls `setBotPalette(settings.botPalette, map.theme)` before creating the bots (`tests/config/botNames.test.ts`).

---

## 9. Rendering and art direction

### 9.1 Look
Industrial science fiction with a clear order of emphasis. Actors, effects and pickups lead, then traversal cues and hazards, working lights and finally decorative strips. See the [lighting report and comparison plates](docs/lighting-materials/README.md) for the three art passes and current measurements. §2.7 retains the historical M5 baseline.
- **Procedural textures** in `render/textures.ts` use seeded, wrapping 512² albedo data with sRGB decoding. The patterns cover painted panels, rolled alloy, non-slip deck, ceramic tiles, dressed masonry (`ashlar`, 256², 2 m bond on every slot), wet asphalt (`asphalt`: dark areas are smooth instead of dull, relief at 128²), oak boards (`wood`, 128², no relief) with the same pixels repeated finer across book spines (`books`), grating and hazard stripes. Normal XYZ and roughness modulation A share a linear RGBA8 texture and one lookup on selected Standard surfaces. Three supplies the derivative tangent frame. Wide albedo clones share a Source and sample every 4 m. The relief and albedo transforms match. The existing grid, plain, noise and glow textures and FX atlas remain available.
- **Geometry builder** in `maps/builders/geometry.ts` emits one indexed mesh per occupied slot. Face culling and compaction preserve the authored linear glow multipliers. `separate.ts` then lifts surfaces that lie flush in one plane 3 mm apart, the smaller connected surface on top and always as a whole (at most 15 mm, picture only): builders may place parts flush, they no longer flicker. Two marks on one spot should still get their own heights where the order matters. Planar UVs are projected in world coordinates. Cylinders close on a whole number of repeats after the wide transform. Cell size is 1 m or 2 m in Performance. A prim can coarsen its own light grid by a factor (`Prim.cell`), meant for large quiet faces such as high ceilings. The builder adds trim around marked box edges and a pedestal with a brighter trim ring under each pickup.
- **Bake** in `maps/builders/bake.ts` traces each distinct (position, normal) once per arena and reuses the light for its duplicates (`bakeCache.ts`, 31 % of the vertices in LAST CARAVAN), so light may depend on nothing else: a term per slot or material belongs behind the cache, next to the paint. `bakeRays.ts` presorts solids and lamps per block of space and gives exactly the results of `CollisionWorld.traceRay` (`tests/maps/bakeRays.test.ts`). The bake uses one normal ray and eight fixed oblique rays with continuous distance weights. Three more rays towards the theme key attenuate ambient fill under cover. Local lights use linear tints, a smooth radial falloff and visibility rays to their actual positions. The vertex multiplier combines AO, sheltered fill, world-space variation and local energy with a soft shoulder below 2.5. A 0.30 minimum preserves dark surfaces. A theme's bake profile can add `cool` (tint of full shade), `away` (shade of faces turned from the sun) and `ceiling` (brightness of ceilings, default 0.72). Only the daylit GALE TEMPLE sets them. Only visible solids occlude. The original dynamic bot contacts remain separate.
- **Sky** (`render/Sky.ts`): inside-out sphere dome (24×12 segments) with a gradient ShaderMaterial (`depthWrite: false`, on the far plane, drawn after all solid meshes (`SKY_ORDER`) so that the depth test rejects the hidden part before its shader runs; only opaque objects without depth test may come later); `stars` adds hashed stars, `glow` a horizon band / nebula, `planet` the ringed planet of the spire, `city` two rows of lit towers in a sea of clouds (RAIN DISTRICT), `sea` light shafts, a caustic surface overhead and darkness below (SUNKEN ARCHIVE, moves with `LEVEL_TIME`), `dusk` a low sun in the direction of the theme's key light, layered clouds and rows of mesas (LAST CARAVAN), `ash` a moon behind drifting ash clouds with a red lower edge (DEEP CALDERA), `aurora` curtains of northern light, a small moon, ridges of snowy peaks and clouds below them (FROST MERIDIAN), `noon` a high sun and loose clouds (CONDOR CANYON), `moon` (a direction) a full moon with a halo, a violet river of stars, thin clouds and wooded hills around a lake (SPELLWICK HALL). Not drawn (`dome: false`) in the roofed arenas.
- **Materials per slot** use the theme and preset cache in `render/materials.ts`. Floors, grates, walls, metal, dark support steel and hazard stripes use the preset's lit path. The `trim`, `accent` and `pad` slots share the existing unlit glow program with weapon glow. Only the first two animate with the shared `LEVEL_TIME` clock. The `wind` style of GALE TEMPLE also turns the rotor and four wall fans in the vertex stage of the same program, the `neon` style of RAIN DISTRICT lets the hologram fish swim and two blade signs dip slowly, the `sea` style of SUNKEN ARCHIVE pulses the globe, paints the caustics on the water and moves two whales, the `ion` style of LAST CARAVAN pulses the core of the engine and turns the wind wheel, the `lava` style of DEEP CALDERA draws crust and cracks on the `pad` slot (§9.11). The freed program slot covers packed relief. The single RoomEnvironment PMREM, fixed ACES exposure, hemisphere, sun and linear fog use the values in `render/themes.ts`.
- **Bots** (`render/BotViews.ts`) use five shared `InstancedMesh` batches for torso, helmet, optical slit, arms and articulated legs. The last two use two instances per actor. Five weapon batches and one contact batch bring the total to **11 calls per eye**. The body costs 898 triangles, up to 1,138 with a weapon. Each visible foot contact adds two triangles. See [animation captures and measurements](docs/enemy-animation/README.md) and the [armour redesign](docs/enemy-redesign/README.md).
  - `botArmor.ts` and `botSurface.ts` build indexed flat faces, occlusion gradients, bevels and a 512 × 256 mipmapped single-channel atlas. The Lambert patch uses three normalized `finish` bytes for paint, grazing highlight and rigid segment. The visor stays unlit. Flash and darkening share an instance pair repeated twice on the limbs. Two extra per-leg quaternions rotate shin and boot positions and normals about their authored pivots before the thigh instance matrix. Rigid vertices skip both rotations.
  - `BotAnimation.ts` measures interpolated displacement, smooths local velocity components and plants staggered world-space targets. A bounded hip and `BotLegIK.ts` solve the forward-bending chain. Flight suspends the stride. Landing speed drives compression. `BotGround.ts` builds a session-local CollisionWorld grid from the visible colliders, substituting individual treads for stair wedges. The sole and its shadow share a vertical trace. `BotShadows.ts` clips soft, depth-tested, alpha-blended quads to the receiver and fades them by height and death time. The vertex shader pulls them along the line of sight until they clear floor detail up to 32 mm above the collision floor (`COVER`): the place in the picture stays, plates and puddles no longer hide them. Higher walkable detail needs its own collider.
  - Arms share the weapon's aim frame, independent of body roll, stride and recoil. Breacher forend vertices and the support glove slide together. Five weapon profiles consume actual fire events. Damage controls the directional impulse and the existing 80 ms flash. The body buckles, tips, darkens and sinks during the existing 0.8 s window. Only presentation state changes. Session disposal releases instance buffers, the atlas, the bot weapon material and the contact resources. Shared weapon geometry stays cached.
- **Weapons** (`render/viewmodels/weaponModels.ts`) use vertex-coloured Lambert metal and the shared unlit trim program. The mesh builder bakes lighter machined edges, radial normals, longitudinal highlights and darker bore interiors into the cached geometry. Sleeve rings have open centres. The display bezel is in the body batch behind the original 128 × 64 ammo panel. The separate moving meshes retain the Pulse magazine drop, Breacher pump stroke and Lancer cooldown fill.
- **Weapon geometry** in [package 7](docs/arena-polish/README.md) totals 1,368 / 1,304 / 1,484 / 1,496 / 1,332 triangles in slot order. Instanced guns and batched pickups share one simplified geometry per weapon (324 / 336 / 348 / 276 / 300). The LOD uses six-sided cylinders and a lighter steel palette for readability at distance. Only the bot shader reads the forend mask. See §6.6 for attachment and §4.8 for identity colours.
- **Effects** (`render/effects/*`, art passes and measurements in the [package 8 report](docs/combat-fx/README.md)):
  - `Particles`: one additive (512) and one alpha (64) `InstancedMesh` of a quad with premultiplied blending, billboarded in the vertex shader in view space (correct per eye). CPU struct-of-arrays simulation (velocity, gravity, drag, life, start delay), attributes uploaded for the active range only (`persistentRange`). Fire sprites run through a temperature ramp. Round sprites are capped at 0.8 of the view distance (`PARTICLE_SCREEN_CAP`) and fade out close to the eye. `FxDirector.amount()` thins sparks as the additive pool fills, so a full fight drops nothing.
  - `FxAtlas`: 512 px procedural atlas, 4 x 4 tiles with mipmaps. The tile index is a varying and must be rounded in the shader (`atlasUv`): interpolation can turn 12 into 11.9999.
  - `GlowSprites`: one additive `InstancedMesh` for muzzle flashes, impacts, rings, pickup halos and light shafts, plasma orbs and rocket plumes, written once per frame between `begin()` / `end()`. `axial.ts` orients jets around their own axis towards the eye. `FloorDiscs`: one additive mesh of floor discs, animated by a time uniform.
  - `MuzzleFlash`: one recipe per weapon, anchored every frame to the muzzle that is drawn (viewmodel on desktop or on either controller, `BotViews.getMuzzleWorld` for bots). Jets follow the shot direction, not the kicked barrel.
  - `ProjectileViews`: the simulation launches projectiles at the eye. The drawn rocket or plasma orb leaves the visible muzzle and merges with the simulated path within 9 m. Render only: position, speed and hits come from the sim. `GameSession.updateViews` therefore calls `fx.sync` after the viewmodel and the bots are posed.
  - `Beams` (32-ribbon pool, one additive mesh): start points snap to the drawn muzzle on their first frame, a minimum angular width keeps thin cores stable. The rail beam is a white core (0.16 s) inside a green afterglow (0.5 s), the glow is skipped above 20 live beams.
  - Impacts: `impactMaterialAt()` maps the collider surface and theme slot to metal, ceramic, deck, concrete or energy. Actors answer with a cool ripple while armour is left, otherwise with hot sparks and fragments in their own colour.
  - Explosions: hot core, expanding fire, directed sparks, fragments, smoke, residual glow. Ring and scorch lie on the traced surface, shrink to the supported area and are left out in mid-air. In the `quality` preset also the pooled `PointLight`.
  - Pickups (`PickupViews`, one `BatchedMesh`): floating, spinning hologram-tinted models with additive halos; health = white / teal cross, mega = large pulsing orb, armor = angular plates, ammo = small boxes in weapon colours, weapons = their pickup model. Taken pickups are invisible instances; the pedestal ring refills as the respawn timer runs. The batch's colour texture is created in the constructor (before the precompile).
  - Random power-ups (`powerModels.ts`, `PowerAura.ts`): four silhouettes in the pickup batch (crossed double chevrons blue, shield gold, drop red, endless loop yellow-green) with a taller light shaft; the instance of the ammo spot swaps geometry and colour, nothing is created during a match. The pedestal ring runs down until it leaves. Opponents with an effect glow, stand in a floor ring and are circled by two sparks, all in its colour; the invulnerable also have a closed ring around them. It fades in the last 1.5 s. The player sees the own effect only on the HUD.
  - Jump pads (`JumpPadViews`): emissive disc with animated concentric rings (shader time wraps every 50 s). Idle streams never cost more than six full pads (`STREAM_PADS`); more pads thin each stream. Colours per arena: cyan, gold in VOID SPIRE, jade in GALE TEMPLE, acid yellow in RAIN DISTRICT, ultramarine in SUNKEN ARCHIVE, violet in LAST CARAVAN, olivine green in DEEP CALDERA.
  - Hit feedback: reticle hit marker of four open ticks (double and blue on armour, bracketed and orange on a kill); a hit bot brightens in its own colour for 80 ms; damage flash = weak red vignette pulse; damage direction crescents (`ui/HitIndicators.ts`, one draw call, §6.7).

### 9.2 Arena rules (all maps)
- Playable footprint ≤ 44 × 44 m, 2–4 vertical levels, every level reachable by ≥ 2 routes, no dead ends deeper than 8 m. DEEP CALDERA has six levels by commission of the owner. What keeps it playable: the middle is an open shaft, no ceiling covers a whole level, and every level looks onto at least two others (tested).
- Ramps ≤ 32° (rise/run ≤ 0.62), stairs visually 0.25 m steps (ramp collider), walkways ≥ 2.5 m wide, clearance ≥ 2.4 m above walkable surfaces.
- Invisible clip brushes (`visible: false`, 1.1 m high) on catwalk edges where falling is not intended; visual railings are thin `collide: false` trim bars. DEEP CALDERA clips only the handrail (0.8–0.9 m, 1.2–1.3 m along ramps): it stops every body, and shots pass above and below it. A closed clip cost a fifth of its frags.
- At least 12 spawns (one per actor of a full match and one to spare, in pairs turned by 180°) spread over levels, facing into the arena, ≥ 6 m from power items (mega, heavy armor), not within 8 m line of sight of another spawn.
- Item philosophy: power items (mega, heavy armor, rocket, rail) in exposed, high-value spots, ≥ 25 m path apart, forming a circuit; +25 health in pairs near spawn clusters and route junctions; armor shards in trails of 3–5 along the risky route to a power item; ammo next to its weapon plus one extra elsewhere; shotgun and plasma in tighter areas, rail on a long sightline.
- 2–4 jump pads per arena with flat landing zones ≥ 3 × 3 m. The arenas built so far carry up to six. GALE TEMPLE has twelve by commission of the owner: its updrafts are the main transport. It stays at or below 10 m/s over the ground, keeps the discs beside the walking routes, and `JumpPadViews` caps the idle particles of any arena at the level of six pads. RAIN DISTRICT has four and adds marked edges as the fast way down. SUNKEN ARCHIVE has six, two for each level that a pad serves. LAST CARAVAN has six by commission, DEEP CALDERA twenty in ten pairs: eight were commissioned, the owner then asked for many more. `JumpPadViews` holds up to 24.
- Prefer 180° rotational symmetry (`rotate180()` helper) for fairness; deliberate asymmetry only for item variety.
- `maps/validate.ts` checks (`validateMap(map, col?) → string[]`, unit-tested for every map): spawns and dummy spots free and grounded (≤ 0.2 m), pickups grounded (≤ 1.0 m), pads and targets grounded and each pad simulated with a real `World` (lands within 1.0 m horizontally / 0.5 m vertically within 4 s), all prims inside `bounds`, `killY < bounds.min.y`, ≥ 12 spawns (proto ≥ 4), outlines of prisms convex. Nav connectivity (§8.1) is checked per map in `tests/ai/navgraph.test.ts`.

The arena sections below keep the original concept (layout sketch, palette idea). **As built** lines give the real numbers; the item lists were replaced by the T5.2 rule "every arena has at least three of each weapon pickup, 4–8 m from every spawn", with the central power-item set listed first in each `pickups` array (the map tests use the first of each kind for the "power items ≥ 6 m from spawns / rail ≥ 25 m from heavy armor" rules).

### 9.3 Arena 1 — SLAGWORKS (`foundry`, theme `foundry`)
Enclosed smelting hall, 40 × 40 m (x, z ∈ [−20, 20]), walls 12 m, roof at 12 m with paired work lights.
```
 N (−z)
 ┌──────────────────────────────────────────┐   ═ catwalk ring y=3.5 (4 m deep, along all walls)
 │═════════════ [HA] N alcove ══════════════│   ▒ pit y=−2.5 (12×12 m, centre)
 │║ ╱NW ramp                        JP NE  ║│   ▬ bridge y=7 (E–W over the pit, 3 m wide)
 │║ ╱  ▫crates     O           O    ▫      ║│   O pillars (r 0.8, floor to roof)
 │║ ╱      [SG]  ┌──────────┐              ║│   ╱ ramps floor→catwalk (NW, SE)
 │[RG]          │▒ JP▒▒▒▒▒▒│        [PG]  ║│   JP jump pads
 │▬▬▬stairs▬▬▬▬▬│▬▬[MEGA]▬▬│▬▬▬▬▬stairs▬▬▬▬│   stairs catwalk(3.5)→bridge(7), x∈[−16,−10] / [10,16]
 │║             │▒▒▒[RL]▒▒▒│              ║│
 │║             │▒▒▒▒▒▒ JP▒│      ▫       ╱║│
 │║  JP SW   O  └──────────┘  O          ╱ ║│
 │║                                     ╱SE║│
 │═════════════ [LA] S alcove ══════════════│
 └──────────────────────────────────────────┘
```
- Levels: pit −2.5, floor 0, catwalk 3.5, bridge 7. Pit exits: stair flights inside the pit on its west and east sides (rising outward). Pit pads at ≈ (−3, −2.5, −4) and (3, −2.5, 4) launch onto the bridge (apex ≥ 1.5). Floor pads NE ≈ (12, 0, −12) and SW ≈ (−12, 0, 12) launch onto the catwalk corners. Ramps NW (along the west catwalk, rising north) and SE (rotated copy).
- Items: Mega on the bridge centre (0, 7, 0) above the Rocket Launcher on the pit floor (0, −2.5, 0); Heavy Armor in the north catwalk alcove; Light Armor in the south alcove; Railgun on the west catwalk (long sightline over the hall); Plasma on the east catwalk; Shotgun on the floor among the crates (west); 6 health (2 per level), shards on both bridge stairs, ammo per §9.2.
- **As built**: interior 40×40, roof 12, bounds x/z ±21, y −3.5..13, `killY` −8, 180° symmetric collision layout with four distinct wall assemblies; levels pit −2.5 (15×12), floor 0, catwalk ring 3.5, bridge 7 (E–W over the pit, Mega on it); NW / SE ramps floor → catwalk, stairs pit → floor and catwalk → bridge; invisible 1.1 m clips with steel rails and marked ends on catwalk / bridge edges, deliberate drop gaps. 4 pads (pit → bridge ×2, apex 3; floor → catwalk corners ×2, apex 2.5), 12 spawns (spawns 2 / 3 at (∓9.5, 0, ∓15) with a +23° yaw offset so the (∓9, ∓9) pillar is off-axis), 45 pickups, 27 bake lights, `nav.exclude` volumes on crate / canopy / roof tops, `recommendedBots` [3, 6], 55,558 static triangles in Balanced and Quality, 34,754 in Performance. [Package 4 comparisons and pad measurements](docs/slagworks/README.md). Package 7 narrows and dims the animated slag only within the two troughs, preserving the original flow rate and furnace modulation.
- Palette uses rust-brown deck plates, cool overhead work lamps and amber pools along the slag channels. Warm haze spans 9–64 m. The central floor is safe.

### 9.4 Arena 2 — CRYO REACTOR (`reactor`, theme `reactor`)
Octagonal reactor chamber, 44 × 44 m (x, z ∈ [−22, 22]), octagonal outer wall (4 boxes + 4 obb corner walls), roof 16 m with a suspended 24-segment accelerator.
```
 ┌───────/‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾\───────┐   ═ mid ring y=4 (5 m deep balcony along the octagon)
 │     / ══════[RG]══════════════ \     │   ○ reactor core: column r 4.5, y −1.5→8; cap disc r 6 at y=8 (MEGA)
 │    / ║  ╱ramp        ┊bridge   ║ \   │   ┊ bridge-ramps N and S: mid ring (4) → cap (8)
 │   │  ║               ┊         ║  │  │   ░ coolant trench y=−1.5, square ring |x|,|z| ≤ 8 around the core
 │   │  ║   ░░░░░░░░░░░░┊░░░░░░   ║  │  │   JP ground E/W → cap; trench pads (diagonals) → mid ring
 │   │JP║   ░  ┌──────────┐ ░     ║JP│  │
 │   │  ║[HA]░ │  ○ CORE  │ ░[SG] ║  │  │
 │   │  ║   ░  └──────────┘ ░     ║  │  │
 │   │  ║   ░░░░░░░░░░░░┊░░░░░░   ║[PG]│  │
 │    \ ║               ┊  ramp╱  ║ /   │
 │     \ ══════════[RL]══════════ /     │   (RL on the ground ring, south)
 └───────\____________________/───────┘
```
- Levels: trench −1.5, ground ring 0, mid ring 4, core cap 8. Four ground→mid ramps (one per side, parallel to the wall, 90° rotational pattern). Bridge-ramps from the north and south mid ring rise to the core cap (≈ 20°). Pads: ground east/west → core cap (apex ≥ 1.5); two trench pads on diagonals → mid ring. Trench exits at the NE and SW corners.
- Items: Mega on the core cap; Heavy Armor in the west trench; Railgun on the north mid ring; Rocket Launcher on the south ground ring; Plasma on the east mid ring; Shotgun in the east trench; Light Armor at the far ends of the mid ring; 6 health; shards along the bridge-ramps.
- **As built**: octagon ~43 m, roof 16, bounds x/z ±22, y −3..17, `killY` −8; levels trench −1.5 (ring around the core), ground 0, continuous balcony ring 4, core cap 8 (Mega); pinwheel ground → balcony ramps (28°), N / S bridge-ramps balcony → cap (20.9°), trench exit ramps NE / SW; balcony railings are invisible clips with glow bars. 4 pads (two ground → cap, two trench → balcony), 12 spawns, 43 pickups, 35 bake lights, `recommendedBots` [3, 5], 59,394 static triangles in Balanced and Quality, 36,708 in Performance, seven static draws. Its own grid-walk connectivity test (`tests/maps/reactor.test.ts`).
- The [fusion facility](docs/cryo-reactor/README.md) uses radial ceramic magnets, blue titanium, travelling cyan channels and amber locks. The west power array introduces violet. Cool fog spans 10–62 m.
- The cylinder's optional `skinInset` reserves 26 cm for the magnetic cage on the visible surface and in the light bake. The 12-sided collision prism keeps its original 4.5 m radius. `reactorCore.ts`, `reactorSectors.ts` and `reactorDetails.ts` generate render-only faces in the same seven material streams. The existing level clock drives the core and the ceiling coils. The detail writer accepts optional per-vertex tints for the frost transitions on the four buffer tanks. Serial numbers follow the vessel facets. Each gallery has two painted access panels with a maximum offset of 24 mm.

### 9.5 Arena 3 — VOID SPIRE (`spire`, theme `spire`)

A gravity forge above a ringed planet. North is −Z. The perimeter stands at y = 0. Open gaps lead to the kill plane at −20 m. Knock-offs still use `VOID_CREDIT_WINDOW`.

```
 NW ×  ═══════ Heavy Armor ═══════ NE ⬡
   ║  ↘  mid 3            mid 3 ↙  ║
   ║           Railgun 11          ║
 Shotgun     Rocket Launcher 6   Plasma
   ║                               ║
   ║  ↗  mid 3            mid 3 ↖  ║
 SW ◇  ═══════ Mega Health ═══════ SE △
```

- The static bounds are ±24 m in X/Z and −10 to +14 m in Y. Four 14 × 14 m islands at (±16.5, ±16.5) connect to four 7 × 7 m stations over eight 3.2 m wide bridges. The four 26.6° ramps rise to the mid decks at +3 m. Each island has two health pickups, a weapon pair, ammunition and cover. Light armor sits on the NW and SE mid decks.
- Four pads launch from the mid decks to the 10 × 10 m platform at +6 m with a 2 m apex above target. The two 0.7 m radius pads there lead to the 5 × 5 m perch at +11 m with a 4 m apex above target. Player feet can reach +15 m in flight. There are 43 collision brushes, 12 spawns, 48 pickups, 17 bake lights, 396 generated nodes and 2,330 directed links. Drops use the generated graph. No clip brushes or manual links. Recommended bot count remains 3–6.
- Package 6 keeps the walkable surfaces in `spire.ts`. The rendering path adds the spindle, offset jaws and crown in `spireForge.ts`, the four distinct outer machines in `spireStations.ts` and the island assemblies, covers and routes in `spireDetails.ts`. Shared local frames and plate tools live in `steelwork.ts` and `spireParts.ts`. For recessed cladding, `BoxPrim.skinXZ` insets the liner for geometry, culling and AO. Collision uses the original box. Bridge tread materials retain the grate surface type for simulation.
- The stationary sky uses violet fog from 12 to 79 m. The bake preserves vertex paint and adds purple light reflected from the spindle. Only the spindle carries a slow pulse in the shared level shader. Gold accents use the existing pad effects. No new lights, passes or textures.
- Both geometry variants use seven static draws. Balanced and Quality use 40,838 triangles with 1 m lighting cells. Performance uses 30,938 with 2 m cells, fewer facets and simplified fittings. See [measurements, sightline comparison and flight tests](docs/void-spire/README.md) for the current package. The M5 measurements in §2.7 predate the graphics packages.

### 9.6 Proto (`proto`, theme `grey`) and lobby
- `proto`: 30 × 30 m greybox (grid texture), bounds y −1..12, `killY` −6: floor, 4 walls (4 m), a pillar, a crate, a ramp (x 0..6) to a 3 m platform, stairs (8 steps) to a 2 m ledge, a 7 m tower, a 0.4 m and a 0.6 m step (step-up tests); 6 spawns, 2 dummy spots, 2 jump pads (to the 3 m platform and onto the tower), 14 pickups (one of every kind). Selectable in the menu only with `?debug=1`.
- Lobby (`render/LobbyView.ts`, theme `lobby`, `docs/menu-lobby`): an octagonal ready room, 10.4 m across and 4.15 m high, with two window walls and a skylight onto a slow station ring. In front the 3.98 × 2.14 m display with the chosen arena, to the right the rack with the five weapon models, to the left the table with the floor plan (`ui/minimap.ts`), behind the gate with the word mark and six lockers. Turning only, no locomotion and no teleport; nothing moves the camera.
  - Built by `render/lobby/*` from plates, bars and lathe parts into one geometry per level material slot and baked with the arenas' own `bakeMapColors` (`LOBBY_LIGHTING`, a `MapDef` with lights but no gameplay). It therefore uses the arenas' shader programs and none of its own; the `pad` slot has its own material that takes the colour of the chosen arena.
  - Cost: at most 15 draw calls per frame on the desktop and 19 per eye in XR including the menu, 26,307 triangles, 11 programs (12 after a match). The geometry is limited to 20,000 triangles without the weapons (`tests/render/lobby.test.ts`).

### 9.7 Arena 4 — GALE TEMPLE (`temple`, theme `temple`)

An old wind temple rebuilt as a turbine station. North is −Z. The only daylit arena: pale sandstone, patinated bronze, dark turbine steel. Jade marks pads, flight routes and wind machinery, nothing else.

```
[NW]====N====[NE]    NE turbine hall · SE cistern · SW archive · NW bell chamber
 ||     |     ||     ring corridors: walkway below, catwalk at 4.5
 W --[HALL]-- E      E / W: open ground lane for the railgun, stairs 4.5 -> 9 above it
 ||     |     ||     N / S: offset screens below, catwalk beside the flight lane above
[SW]====S====[SE]    hall: wind column, two galleries, platform at 9 with Mega Health
```

- Bounds ±22 m in X/Z and −1 to +17 m in Y, `killY` −8, 180° symmetric collision. Rooms are 12 × 12 m and 12 m high, corridors 5 m wide and 10.5 m high, the hall 15 × 15 m and 16 m high. There are 363 collision brushes, 12 spawns, 57 pickups, 12 pads, 66 bake lights and 401 generated nodes (`spacing` 2.5). Recommended bot count 5–10.
- Four staircases in the rooms lead to the gallery level, two in the E and W stubs to the platform. Every area is reachable without a pad. Four pads lift from the rooms to their galleries, four fly along a ring corridor to the next section (9.9 m/s), two rise from the hall to the platform, two pass through the N and S stubs to the hall galleries.
- The roof openings admit light and view. Invisible clips close them for bodies, because blasts threw bots onto the roof. The bake ignores clips.
- Item rule: every weapon has light armor within about 7 m of path or another weapon within about 10–16 m. It dates from when bots kept waiting beside a weapon they had just taken (fixed 2026-12-24, §8.4); short ways between items are still good for the flow.
- `temple.ts` holds everything that collides. `templeRooms.ts`, `templeHalls.ts` and `templeParts.ts` add decoration through `templeDetails.ts`. The rotor (y 13.05–14.55) and the four fans turn by position in the shader, so nothing else that glows may enter those volumes (tested).
- Eight static draws. Balanced and Quality use 53,752 triangles, Performance 34,298. The commissioned targets are 55,000 and 35,000. `MapDef.minimapTop` leaves the roofs out of the menu thumbnail. See the [report](docs/gale-temple/README.md) for captures, flights, bot usage and open points.

### 9.8 Arena 5 — RAIN DISTRICT (`district`, theme `district`)

A city block above the clouds at night, just after the rain. North is −Z. Night-blue fronts, wet dark asphalt, acid yellow neon as the lead colour, a few warm windows against it.

```
[NW arcade]  =N=  [NE noodles]     streets 9 m wide, houses 12 x 12 m, alleys 5 m wide all around
     |       cross     |           0 street · 4 rooms, balconies, four bridges · 7.5 roofs, two bridges
 W --+----underpass----+-- E       −3.2 underpass east-west with Heavy Armor
     |       ing       |           7.5 parked monorail car above the crossing with Mega Health,
[SW workshop] =S= [SE laundry]     gangways to the NE and SW roofs
```

- Bounds ±22 m in X/Z and −4 to +18 m in Y, `killY` −12, 180° symmetric collision. One house with its share of street and alley is authored for the north-east and turned in quarter turns (`rotateQuarter`). What differs between the two pairs of houses is turned by 180°. There are 351 collision brushes, 12 spawns, 55 pickups, 4 pads, 64 bake lights and 402 generated nodes (`spacing` 3.3). Recommended bot count 5–10.
- Every house has stairs from the street into the room and a fire escape alley → room → roof, all at 32° or less. Every area is reachable without a pad or a drop. Two pads lift from the street onto the car, two from the alley to a roof.
- **Marked edges**: gaps in the railings with acid yellow chevrons. The height is always harmless, because there is no fall damage. Bots use 170 drop links, 14 of them fixed in `nav.links` where the node grid misses an edge. Street props stay out of the landing zones: a market stall there pinned bots. Bots also cut corners by up to 0.6 m (`ARRIVE_RADIUS`), so gaps, doors beside stairs and props next to a lane need that much room (tested).
- Facades 8.6 m high and invisible clips up to 18 m close the block. Nobody can fall into the clouds.
- Mega Health and Heavy Armor are only 10.7 m apart through the air but at least 25 m of running, in both directions and over every shortcut (tested).
- `district.ts` holds everything that collides. `districtStreets.ts`, `districtRooms.ts`, `districtRoofs.ts` and `districtParts.ts` add decoration through `districtDetails.ts`. The fish (above y 12.6, within 8 m of the axis) swims in the vertex stage of the glow program, so nothing else that glows may enter that volume (tested).
- **Two glow slots**: vertex colours stay within 0.3–2.5 on every slot. Lamps and tubes use `trim`, dark windows, screens and still water the dimmer `pad` slot. `splitGlow` sorts them. Lamps, signs and windows above 0.62 perceived brightness stay out of the body height of anybody nearby (tested).
- Wet ground comes from the `asphalt` relief, vertex colours and baked lamps. Puddles show painted streaks in the colours of the nearest signs. There is no reflection pass and no rain.
- Nine static draws. Balanced and Quality use 54,374 triangles, Performance 32,702. The commissioned targets are 55,000 and 35,000. `districtDetails.ts` builds its own pedestals without hidden faces instead of `addPedestal`. See the [report](docs/rain-district/README.md) for captures, bot usage and open points.

### 9.9 Arena 6 — SUNKEN ARCHIVE (`archive`, theme `archive`)

A round library under a dome in the deep sea. North is −Z. Dark oak, brass and light stone, ultramarine as the lead colour, warm reading lamps against it.

```
        N  balcony 9 · stairs 0 → 4.5          octagon, 21.2 m from the middle to every wall
  NW  \ \  |  |  |  / /  NE                     radial shelf rows at 22.5, 45 and 67.5° in every quarter
     \ \ \  ( pool )  / / /                     −2 reading room · 0 main floor · 3 tops of the NE and SW rows
 W ========= globe, Mega ========= E           4.5 ring gallery with four studies
     / / /  (      )  \ \ \                     9 two bridges crossed above the globe
  SW  / /  |  |  |  \ \  SE
        S  balcony 9 · stairs 0 → 4.5
```

- Bounds ±22 m for the hall, 180° symmetric collision. Everything is authored for one half in polar coordinates (`polar(angle, r, t, y)`) and turned by 180°. There are 322 collision brushes, 12 spawns, 57 pickups, 6 pads, 67 bake lights and 389 generated nodes. Recommended bot count 5–10.
- Every level is reachable without a pad: two stairs into the reading room, four to the gallery, four short ones from the gallery to the shelf tops, two from the gallery to the bridges. Every point of the stacks has at least two ways on, every study two doors (tested).
- **Shelf tops**: the rows in NE and SW are 3 m high, joined by planks and without railings. They are a short cut between two sides of the gallery in full view of it. The rows in SE and NW are 3.6 m high and closed.
- **Pads**: two lift from the main floor to the balconies at 9 m, two from the reading room to the gallery, two from the aisles E and W to the gallery. No lamp or bracket hangs in the 2.12 m of head room of any flight, also when a body enters the pad at its rim (tested).
- The studies stand outside the octagon behind the diagonal walls (up to 25.7 m from the middle), inside the 44 × 44 m square.
- `bare` prims: `archive.ts` holds everything that collides, `archiveDetails.ts` draws the surfaces, so nothing is drawn twice below shelves and panelling. All joinery stands `PROUD` (0.1 m) in front of its solid, otherwise the bake rays start inside it and the wood turns black.
- **Dark wood against actors**: light stone floors, lamps on the ends of the rows, book spines in muted colours and bot palettes without brown, blue and gold. All eight aisles were checked with seven bots in all presets, one aisle and the bridge cross with ten.
- The water is an opaque dark face with painted caustics on the `pad` slot, 1.4 cm above the floor of the reading room, without any effect on movement. The dome is open between opaque ribs to the sky shader. There is no transparent glass.
- The whales are moved by position in the vertex stage of the glow program: above y 6.5 and beyond 30 m from the axis on the `pad` slot. Nothing else that glows may enter that volume (tested).
- Nine static draws. Balanced and Quality use 54,554 triangles, Performance 34,759. The commissioned targets are 55,000 and 35,000. See the [report](docs/sunken-archive/README.md) for captures, bot usage and open points.

### 9.10 Arena 7 — LAST CARAVAN (`caravan`, theme `caravan`)

A freighter broken in two in a desert canyon, with a trading post in its wreck. North is −Z, the sun stands low in the west-south-west. Dark red rock, burnt white and graphite plating, an orange evening sky. Violet ion light is kept for engines and pads. The most open arena of the game.

```
 N ledge ===== bridge ========== [NE]     ledges 4.5 m high all around, four clefts with rope bridges
 | NW strip |cleft|  MARKET  /ramp/ |     canyon floor 0 m: two open grounds, two strips, the break
 W==[ BOW hull ]--.                 |     hull halves: hold 0 m, deck 4 m, back 8 m
 |              [mega]              |     spine at 8 m between the two backs
 |                '--[ STERN hull ]==E
 | WATER TOWER       |cleft| SE strip|
[SW] ========= bridge ======= S ledge
```

- Bounds ±22 m, 180° symmetric collision, authored for one half and turned (`twice`, `pair`). There are 322 collision brushes, 12 spawns, 56 pickups, 6 pads, 38 bake lights and 374 generated nodes at `spacing` 2.6. Recommended bot count 5–10.
- Every level is reachable without a pad: ramps from the canyon floor to the ledges, a ramp in each hold up to its deck, rope bridges between ledge and deck, one ramp over each nose to the backs. Every hold and every deck has at least three exits (tested).
- **Pads** stand beside the walking routes: two lift from the open grounds to the backs (9.6 m apex), two from the strips to the ledges, two from the corner platforms to the backs at 9.2 m/s. Head room of 2.12 m is clear of decoration, centred and off centre (tested).
- **Rock**: the collider is a `bare` prism with six to eight sides, the visible skin (`Skin.strata`) folds the same face into beds, at most 10 cm in front of it. A test shoots more than 5,000 rays from all nodes and accepts no surface further than 10 cm from its collider. Above 7.65 m at the rim the cliffs are free relief.
- **Long shadows** come from the bake. `Skin.surface` splits floors and tops with an adaptive grid along the azimuth of the sun, so the shadow edges run along cell edges. `SUN` in `caravan.ts` must equal `THEMES.caravan.sun.dir` (tested), because maps may not import from `render`.
- `strata` and `surface` replace the projected texture coordinates through the optional `uv` argument of `Face`: rock and sand use even patches of the existing `asphalt` pattern, no new texture was added.
- **Moving parts** are selected by position in the vertex stage of the glow program: the core of the engine on the `accent` slot (x > 17, around y 12.3 / z 3.2) and the wind wheel on the `trim` slot (within 1.73 m of x −10.8 / y 9.3, |z − 9.7| < 0.9). Nothing else that glows may enter these volumes (the wheel is tested).
- The accent is `0xb25cff` instead of the suggested `0x9a5cff`: closer to blue it falls below the hue distance to SUNKEN ARCHIVE that `tests/render/themes.test.ts` asks for.
- Eight static draws. Balanced and Quality use 51,235 triangles, Performance 20,084. The commissioned targets are 55,000 and 35,000. See the [report](docs/last-caravan/README.md) for captures, bot usage and open points.

### 9.11 Arena 8 — DEEP CALDERA (`caldera`, theme `caldera`)

An abandoned research station in the vent of a volcano. Lava below, above it two ways that wind around the open shaft like a double helix up to the crown on the rock needle. North is −Z. Black hexagonal basalt columns, pale scorched heat shields, a night sky with ash clouds. Olivine green is kept for pads and routes.

```
 NW [L2]===== L2 north =====/R2/==[L3] NE      Helix A runs clockwise along the wall: island west - R1 - pump works north - R2 -
  |                                |  \        corner north-east - R3 - laboratory east - R4 - corner south-east - ring south -
 R1       dam north     .--bridge--'   R3      R5 - crown. Helix B is the same turned by 180 degrees.
  |     /          \  /                |
[island W]  lava  (NEEDLE)  lava  [island E]   The middle is an open shaft. Around the rock needle stands the platform of level 3,
  R3 B    \         /                 [L4 E]   on top of it lies the crown.
  |        dam south                   R4
SW [L3]==/R2 B/===== L2 south ======[L2] SE
```

- Bounds ±22 m, 180° symmetric collision, authored for one half (`both`, `pair`). 225 collision brushes, 14 spawns, 53 pickups, 20 pads, 53 bake lights, 420 generated nodes at `spacing` 2.6. Recommended bot count 6–10.
- **Levels**, 3.6 m apart (`LEVEL_Y`), flat area in brackets: 1 lava shore (544 m²), 2 pump works (316), 3 needle (293), 4 laboratory (205), 5 crater ring (168), 6 crown (61), ramps 401 m² more. Each level has two separate ways without a pad. Levels 1 to 5 are larger than the commission suggests, because ramps of at most 20° need 126 m of way per helix, and level 1 and the terraces of level 2 catch those who dodge or turn round in the air. The graph is at its limit of 420: a new floor needs an entry in `nav.exclude` elsewhere.
- **Lava** is no surface. `MapDef.lava` (−1.2 m) is the mirror, `killY` lies 0.2 m below. Nothing there collides, `sim/status.ts` kills as in every abyss, with the credit of the last attacker. Only the presentation reads `lava`: texts (`killPhrase`, `causeGlyph`, `killMessage`), embers and hiss at the death, and shots that end at the mirror. Without the field all of that stays as it was. `calderaDetails.test.ts` proves that everything that glows like lava lies on the mirror or belongs to the fall.
- **Lava shader**: a branch of the glow program (`LevelAnim` `lava`) on the `pad` slot: the edges of a Voronoi pattern are the cracks, most of the lake is dark crust. The fall is the same pattern, stretched and streaming. The vertex stage lets the lake swell by 7 cm at most.
- **Light from below**: `bake.climb` tints the base light with the height, red at the lake, blue at the crown. Lamps of the lake stand in the bake. No light is dynamic.
- **Basalt** is geometry: `calderaSkin.columns` stands polygonal columns before a collider face, at most 10 cm where a body can come close, up to 30 cm out of reach. `paving` cuts hexagons into the outline of a floor. Both reuse a dry strip of the existing `asphalt` pattern.
- **Pads**: two each for 1 → 2, 1 → 4, 1 → 5, 2 → 4, 3 → 4, 3 → 5, 4 → 5 and 4 → 6, four for 1 → 3 (needle and corner), 4.7 to 9.1 m/s over the ground. Many cross the lava, so the arena sets `nav.holdFlight`: a bot thrown by a pad gives no input until it lands. Otherwise a bot that fights or has changed its path dodges in the air, or its rescue from falls sees no floor and steers back to the pad. Head room of 2.12 m is clear of decoration, centred and from eight points of the rim (tested). A pad is a hexagon with a light rim, rings and a direction arrow, so that shape and brightness mark it without colour.
- **Railings** stand where no jump is meant. Open edges carry a bright olivine line with arrow heads. Two pairs of marked drops (3 → 1, 4 → 2) are drop links of the navigation, the generator finds the others.
- The arena menu shows two rows of four cards since this arena (`ArenaSelect.ts`), the text of the selected one stands below them.
- Nine static draws. Balanced and Quality use 48,168 triangles, Performance 30,807. The commissioned targets are 55,000 and 35,000. See the [report](docs/deep-caldera/README.md) for captures, bot usage and open points.

### 9.12 Course — HIGHLINE (`highline`, theme `highline`)
- A tower under construction, 113 m from the street to the tip of the crane. Sunrise: golden light from a low sun, blue shade, lit windows. Pale concrete, yellow railings, red beams, turquoise for the way (light over the next checkpoint, edges of the beams, arrows, rings; elsewhere only on the banner, the flag and signs out of reach).
- **Two ways** at every fork: broad with railings, or narrow and faster. Railings stand on the broad way; the narrow one has none on purpose. Gaps are at most 2 m.
- **City** (`SkylineView`): 430 m of streets, river, houses and traffic in one mesh and one program. The fragment shader paints everything from the world position; every line fades before it gets finer than a pixel (`fwidth`). A thin sheet of cloud at −17 m opens right below the climber. Values that go into a hash are rounded first, an interpolated constant is not constant.
- **Landmarks** (`course/landmarks.ts`) are part of the same mesh. `aData.x` says what a face is: 0 ground, 1 windows, 2 raw storeys, 3 roof, 4 steel, 5 light, 6 airship, 7 bird, 8 wheel; the last three are moved by the vertex shader from `uTime`. Window frames, blinds and joints are drawn only where a pixel is fine enough for them.
- **Furniture** (`builders/highlineDressing.ts`): what a climber can touch has its box in `PROPS` (`highline.ts`) and stands in corners neither way uses (`tests/climb/looks.test.ts`), so times stay comparable. Scaffolds, banner and signs hang out of reach and have no collision. `plain(frame)` draws on one clean spot of the texture: cloth, thin bars and painted signs carry no plate joints.
- `SEAM` below a roof the level geometry ends and the city's walls begin, so the baked light needs no 60 m high walls.
- `CourseView` shares the level materials. Panes and ghost use the parameters of the fader (no fog, no tone curve, normals present), so they add no program. 23 programs in all, one more than an arena.
- The baked light of moving parts is a constant (`LIT`).
- **Drones** (`course/DroneView.ts`, `course/droneShape.ts`): hulls, rotors and lamps, three instanced draw calls with twins of the robots' materials, so the climb stays at 23 programs. Magenta, because nothing in the city has that colour. About as large as the ball that is hit.

### 9.13 Arena 9 — FROST MERIDIAN (`meridian`, theme `meridian`)

A polar observatory on the summit of a mountain, under northern lights. A crevasse splits the summit and ends in the open sky; under the observatory it widens to an ice cave. North is −Z. The meridian of the instrument is laid in brass over the wall that runs through the building.

```
     N   terrace 5.4 ____________            Four heights: 1 ice -4.2, 2 courts 0, 3 outcrop 2.7, 4 ramparts 5.4.
outcrop  |  arm  |walkway|terrace|           The meridian wall runs north - south through the round observatory; a gate leads
 2.7     | (gate)|  yard |  hall |stairs     through each of its arms. The crevasse cuts the summit east - west. A trench climbs
---------+--\ ___|__ /---+  court |          out of it on each side, the outer bridges cross its open ends.
bridge  crevasse( DRUM )landing   | bridge
---------+-- /------\ ---+-trench-+          The west half is the east half turned by 180 degrees.
 stairs  | court | (gate)| field  | outcrop
 terrace |  yard |  arm  |        |  2.7
```

- Bounds ±22 m, 180° symmetric collision except for the telescope under the dome, which no body can reach. 200 prims, 14 spawns, 53 pickups, 8 pads, 41 bake lights, 382 generated nodes at `spacing` 2.8. Recommended bot count 6–10.
- **Observatory**: an octagon of 16 m with an eye of 6.4 m in both floors, so that cave, court and gallery see each other. Mega Health lies on the ice below the eye, in sight from everywhere and with no cover above. Rockets lie on the gallery, one railgun in the middle of each arm of the meridian wall, Heavy Armor and a third railgun on the two outcrops.
- **Every place can be reached on foot**, without a pad, a jump or a drop, and closing any single node of the graph separates no spawn, item or pad (tested). The long stairs and the snow slopes need way points of their own (`nav.links`), the grid of nodes misses them. Two spots are kept free of grid nodes (`nav.exclude`): the gallery doors, which have a way point in their middle, and the court beside the crevasse, where a link would cut the corner and pin a bot with ledge safety.
- **Abyss**: only the ends of the crevasse beyond the ice are deadly (`killY` −9.6). Whoever falls from a landing or an inner bridge lands on the ice.
- **Pads**: two each from the cave through the eye to the gallery, from the outer bridges over the crevasse to the balconies, from the fields to the meridian wall and from the ice to the court. Head room of 2.12 m is clear of decoration, centred and from eight points of the rim (tested). Pads are compass roses in brass and gold; gold is kept for pads, the meridian and edges.
- **Surfaces** come from `builders/meridian*.ts`, all solids are `bare`. Snow, trodden snow, scree and ice are facets of folded faces over the collider (`cliff`, at most 10 cm in reach). `grain()` puts each facet into one clean patch of the existing `asphalt` and `grate` patterns, so the arena needs no texture of its own.
- **Snow drifts** hide the edges between ground and wall. They are lower than 0.3 m and do not collide.
- **Sky**: a branch of the dome shader (`aurora`): curtains of light, a small moon, three ridges of snowy peaks and a sea of clouds below the horizon. The base light is a cold blue from the north, lamps and windows are warm and mark the shelters.
- **Falling snow** is a branch of the glow program (`LevelAnim` `snow`) on the `pad` slot. The vertex stage moves each flake on a lattice of its own; flakes start far above the heads and take no draw call. In the baked mesh they lie 30 to 42 m high, which is why the bounds of the mesh exceed the arena.
- The arena menu shows five cards per row since this arena (`ArenaSelect.ts`), taglines take two lines.
- Eight static draws. Balanced and Quality use 40,726 triangles, Performance 21,632. See the [report](docs/frost-meridian/README.md) for captures, bot usage and open points.

### 9.14 Arena 10 — CONDOR CANYON (`canyon`, theme `canyon`)

A gorge in bright midday light after the Grand Canyon: a turquoise river, an arch of rock over it and two horseshoe skywalks of glass. The commission asked for height and speed. North is −Z, the river comes in from the north, turns east under the arch and leaves to the south.

```
  beach |river| rim 7.8 ____________ ramp      Four heights: 1 bank 0, 2 shelf and strip 3.6, 3 rim 7.8, 4 the flights above it.
  0  pad|skyw.|   pad       | shelf           Two bends of rock face each other: the north one with the east strip, the south
  ------+-----+--- neck --- | 3.6             one with the west strip. The south half is the north half turned by 180 degrees.
  strip |  river (  ARCH  ) river |
  3.6   |---------- neck ---------| strip     Four crossings: the ford under the arch, the arch, a bridge at each strip.
  shelf |        rim 7.8     |skyw.| pad
   ramp ‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾|river| beach
```

- Bounds ±22 m, 180° symmetric collision. 169 prims, 14 spawns, 53 pickups, 10 pads, 4 bake lights besides the sun, 298 generated nodes at `spacing` 2.8. Recommended bot count 6–10.
- **Condor line**: six of the pads lead once around the canyon, beach → strip → rim → beach of the other side, with a few steps between two flights. The other four are the short ways up to the neck and the arch. Head room is clear of decoration, centred and from the rim of each pad (tested). `nav.holdFlight` as in DEEP CALDERA, because the pads throw over the river.
- **River**: surface at −0.8 m, `killY` −2.6 m, nothing carries a body below the water. Deaths use the texts of the abyss.
- **Items**: Mega Health lies in the middle of the ford, in sight from the rim and the banks, hidden from the arch above it. Heavy Armor and one railgun lie at the outer end of the two skywalks, two more railguns on the arch.
- **Ways on foot**: every spawn, item and pad is reachable without a pad and without a dead end (tested).
- **Rock** comes from `builders/canyonRock.ts`, all solids are `bare`. The colours of the strata follow the height, so the wall next to a player tells the level: dark schist at the river, ochre, green, red sandstone, pale limestone at the rim. Beds stand up to 9 cm in front of the collider. `grain()` puts each facet into a clean patch of the `asphalt` pattern; no texture was added.
- **River and condors** are one branch of the glow program (`LevelAnim` `river`): streaks run with the flow on the `pad` slot, condors circle on the `trim` slot (`levelSpin`). No draw call of their own.
- **Sky**: a branch of the dome shader (`noon`): a high sun and loose clouds. Buttes, far canyon walls and the waterfall are geometry (`canyonVista.ts`, `canyonRiver.ts`) and keep their parallax in VR.
- **Glow colours** pass the range of the bake (0.3 to 2.5 per channel) as in every arena. A dark tint on `trim` or `pad` therefore needs a darker colour of the slot, not a smaller factor.
- Orchid (`0xf43cff`) is kept for pads and landing marks.
- Nine static draws. Balanced and Quality use 52,743 triangles, Performance 18,653. See the [report](docs/condor-canyon/README.md) for captures, bot usage and open points.

### 9.15 Arena 11 — SPELLWICK HALL (`academy`, theme `academy`)

A school of magic in an old castle at night. The owner asked for a level inspired by a famous school of wizards; names, crests, house colours, layout and sounds are our own and must stay so. Sandstone in candle light, dark oak, slate roofs and stained glass under a moonlit violet sky. North is −Z.

```
  court |aisle|   DAIS / loft  |aisle| court     Four heights: 1 cellar −4, 2 hall 0, 3 gallery 4.2, 4 towers and high bridge 8.4.
   pad  |     | tables  pad    |     | pad       The great hall runs from north to south and is open to the stars. A high bridge
  stair |gall.|~~~~ bridge ~~~~|gall.| stair     bends through it like an S. A stair tower stands on either side: its flights climb
  ======|     |     \ (O) \    |     |======     over a shaft from the cellar to the terrace.
  tower |gall.|~~~~ bridge ~~~~|gall.| tower     (O) is the well of the cauldron: two pads throw from the cellar through it onto the
  stair |     | tables  pad    |     | stair     galleries. The south half is the north half turned by 180 degrees.
```

- Bounds ±22 m, 180° symmetric collision. 166 prims, 14 spawns, 52 pickups, 6 pads, 60 bake lights besides the moon, 408 generated nodes at `spacing` 3.3. Recommended bot count 6–10. Nobody can fall out of the castle (`killY` −6 is only a safeguard).
- **Pads**: cauldron → through the well → gallery, hall → over the handrail onto the high bridge, court → through the tall window → gallery. Head room is clear of decoration from the middle and the rim of every pad (tested).
- **Items**: Mega Health lies in the middle of the high bridge, in sight from the hall and the galleries. Heavy Armor lies on the cellar floor between the two cauldron pads. Railguns lie on the tower terraces and at the foot of the cellar stairs.
- **Ways on foot**: every spawn, item and pad is reachable without a pad (tested). Handrails collide as thin bars as in DEEP CALDERA; shots pass above and below them, also below the benches.
- **Floating candles** use the bobbing of `LevelAnim` `spin` on the `trim` slot, one phase per cell of one metre. A candle has to fit into one cell, and no other `trim` may lie in the moving heights. `PAD_WAY` in `academyHall.ts` keeps the way of the hall pad free of them: move it together with the pad.
- **Wall grid**: outer walls are split at the floor of the hall and start half a cell below the cellar (`BED_Y`), otherwise the culling drops the strip above the floor.
- **Moon**: `themes.ts` `moon` places the disc; `environment.ts` hands it to the sky. The key light of the bake comes from the same side.
- Moonlight lavender is kept for pads and landing marks, brew green for the cauldron.
- Nine static draws, no new texture and no new shader program. Balanced and Quality use 54,377 triangles, Performance 29,253. See the [report](docs/spellwick-hall/README.md) for captures, bot usage and open points.

---

## 10. Audio

### 10.1 Graph
```
voices 0-9   source → gain → lowpass → PannerNode HRTF ───────────────────────┐
voices 10-23 source → gain → lowpass → PannerNode equalpower → crossfeed (one) ┼► sfx bus → compressor → fight duck ─┐
flat voices  source → gain ───────────────────────────────────────────────────┘                                     │
UI sounds                                                            → ui bus ───────────────────────────────────────┼► master → limiter → soft clip → destination
announcer clips → trim → presence EQ                                 → announcer bus ────────────────────────────────┤
beds (stereo, slow modulation) · arena machines and events (StereoPanner) → ambience bus → room duck ────────────────┘
```
Only the fight passes the compressor (−15 dB, 3:1), so it never pumps the announcer or the menu. The limiter (−4 dB, 20:1) and a soft clip curve that stays below 0.97 catch what is left. Reasons and measurements: [audio package](docs/audio-gamefeel/README.md).
- `AudioContext` is created/resumed in the first user gesture (desktop click or Enter VR). The listener is updated every frame from `camera.matrixWorld` (position, forward −Z, up +Y) via `listener.positionX.value` etc.
- **Voice pool**: 24 persistent spatial voices (gain + panner nodes created at init); voices 0–9 use `panningModel 'HRTF'`, 10–23 `'equalpower'`, plus 6 flat (non-spatial) voices. Allocation: highest priority first into HRTF slots; when full, steal the lowest priority / most distant / oldest voice (priority / proximity / age scoring); per-id caps (`maxVoices`) and an impact rate limit apply; sounds below ≈ −48 dB effective gain are not given a voice. Priorities per tier: `mix.ts: TIER_PRIORITY` (own weapon and damage 90 > explosions 80 > enemy fire 70 > own handling 60 > steps within 13 m 58 > impacts 40–50 > pads, pickups 40–50 > steps 20). HRTF voices are for priority ≥ 40 within 32 m and never for the player's own weapon. A sound from outside the field of view wins a tie.
- Distance model `'inverse'`, `refDistance 2`, `rolloffFactor 1.1`, `maxDistance 60`. On top every voice has a lowpass (`spatial.ts`): air from 5 m on, below the listener, behind the listener (panned voices only) and behind a wall (one `traceRay` per sound when it starts, loops five times a second; also −3.3 dB). Panned voices share one crossfeed, so no source sits in one ear only. Explosions use another recording within 7 m and beyond 24 m.
- Player's own weapon sound is spatialised at the dominant controller (strong VR presence), others at the event position; footsteps of the player at −12 dB.
- Ambience and machines step back in a fight (three or more voices with priority ≥ 70) and under the announcer. The context is resumed when something other than the game suspends it.
- Each play gets `rate` jitter ±4 % and gain jitter ±1.5 dB (unless `noJitter`); frequently repeated sounds have 2–4 rendered variants.
- `AppAudio` owns the engine, `Ambience` (`setTheme('lobby' | themeId, fade)`) and the announcer for the app lifetime: `prepare()` at boot, `unlock()` on the first pointerdown / click / keydown, the Play-desktop / Enter-VR click or XR start; `?mute=1` / autotest force master 0 but run all audio code. Per frame: `setListenerFromMatrix(camera.matrixWorld)` → `gameAudio.update(dt)` → `engine.update(dt)`; `ambience.update(dt)`. UI sounds are routed through `App.onUiSound` → `engine.play(id, { bus: 'ui', noJitter: true })`.

### 10.2 Synthesis (`audio/synth/*`)
- `dsp.ts`: pure functions on `Float32Array` (no WebAudio): oscillators (sine, saw, square, triangle with phase accumulator), seeded white/pink noise, ADSR and exponential envelopes, pitch sweeps, RBJ biquads (lowpass, highpass, bandpass, peaking), one-pole filters, tanh distortion, bit-crush, simple comb/allpass reverb tail, mix/normalise. Unit-testable in Node.
- `recipes.ts`: `export type SfxId = …` and `RECIPES: Record<SfxId, Recipe>` with `{ duration, variants, render(sr, rng, variant), loop?, sampleRate?, gain?, priority? }`. Peak normalised to −1 dBFS, then a per-recipe `gain`, computed from the loudness plan in `audio/mix.ts`, sets the level (measured, not judged by ear).
- `sfxBank.ts`: renders all recipes into float buffers at boot (77 sounds, 14.1 MB, ≈ 1.5 s, pure DSP, time-sliced in 5 ms slices behind the boot screen, no AudioContext needed); the engine turns them into `AudioBuffer`s once the context exists.

### 10.3 Sound list (`SfxId`)
`pulse_fire`(3), `shotgun_fire`(2), `shotgun_pump`, `plasma_fire`(2), `plasma_impact`, `rocket_fire`(2), `rocket_flight` (loop, ≤ 4 voices), `explosion`(2), `explosion_near`, `explosion_far` (chosen by distance, never played by id), `rail_fire`(2), `rail_charge` (five coils during the cooldown, own weapon only), `rail_ready`, `impact_metal`(3), `impact_ceramic`(3), `impact_stone`(2), `impact_wood`(2), `impact_armor`(2), `impact_energy`, `ricochet`(2), `weapon_switch`, `weapon_raise`, `dry_fire`, `reload_start`, `reload_end`, `footstep_metal`(4), `footstep_grate`(4), `footstep_concrete`(4), `footstep_ceramic`(4), `footstep_wood`(4), `jump`, `land`, `land_grate`, `land_stone`, `jumppad`, `pickup_health`, `pickup_mega`, `pickup_armor`(light, heavy), `pickup_shard`, `pickup_weapon`(one per weapon), `pickup_ammo`(one per kind), `item_respawn`, `hit_marker`, `hit_armor`, `kill_confirm`, `hurt`(2), `hurt_armor`(2), `death_bot`(2), `death_lava` (instead of `death_bot` when a body sinks into lava), `respawn`, `ui_hover`, `ui_click`, `ui_back`, `countdown_beep`, `match_start`, `match_end`, `ambience_foundry`, `ambience_reactor`, `ambience_spire`, `ambience_temple`, `ambience_district`, `ambience_archive`, `ambience_caravan`, `ambience_caldera`, `ambience_meridian`, `ambience_canyon`, `ambience_academy`, `ambience_lobby` (8–12 s seamless loops, crossfaded at the loop point), machines `arena_furnace`, `arena_slag`, `arena_fan`, `arena_coolant`, `arena_core`, `arena_transformer`, `arena_coil`, `arena_beam`, `arena_lavafall`, `arena_pump`, `arena_rapids`, `arena_waterfall`, `arena_cauldron`, `arena_hearth` (4 s loops), hall events (2 each) `arena_press`, `arena_groan`, `arena_steam`, `arena_arc`, `arena_relay`, `arena_surge`, `arena_cry`, `arena_rockfall`, `arena_owl`, `arena_towerbell`, `arena_charm`. Design notes: weapons layer a transient click + body (filtered noise / oscillator sweep) + tail; explosions = low sine thump + noise burst with lowpass sweep + reverb tail; pickups are bright arpeggios (health rising major, armor metallic ping, mega a chord); UI sounds are short sine blips.

### 10.4 Announcer
- Languages: English clips lie in `public/audio/announcer/`, German and Polish in its folders `de` and `pl` (35 each, texts in `config/announcerLocales.ts`). `WebAudioAnnouncerPlayer.setLanguage` drops the decoded clips and loads the other set, so only one language is in memory. Generate with `--lang=de|pl` (voices `de+m3`, `pl+m3`, same filter chain), then set the trims with `node scripts/announcer-gains.mjs --write`.
- Lines (`config/announcer.ts`, `AnnouncerLineId` → text): `three` "Three", `two` "Two", `one` "One", `engage` "Engage!", `first_blood` "First blood", `double_kill` "Double kill", `triple_kill` "Triple kill", `quad_kill` "Quad kill", `massacre` "Massacre", `streak_5` "Killing streak", `streak_10` "Relentless", `streak_15` "Untouchable", `lead_taken` "You have the lead", `lead_tied` "Tied for the lead", `lead_lost` "Lead lost", `frags_3` "Three frags left", `frags_2` "Two frags left", `frags_1` "One frag left", `time_5min` "Five minutes remaining", `time_1min` "One minute remaining", `time_10s` "Ten seconds", `sudden_death` "Sudden death", `victory` "Victory", `defeat` "Defeat", `draw` "Draw", `prepare` "Combat imminent", `respawn_ready` "Ready to respawn"; survival: `wave_new` "New wave", `wave_special` "Special wave", `wave_boss` "Boss approaching", `wave_clear` "Wave cleared", `last_enemy` "One enemy left", `life_back` "Life restored", `last_life` "Last life", `run_over` "Your run is over".
- Generation (`scripts/gen-announcer.mjs`, `npm run gen:announcer`, run locally, output committed): `espeak-ng -v en-us+m3 -s 145 -p 30 -w tmp.wav "<text>"` → `ffmpeg` filter chain (pitch down ≈ 0.9, `highpass`, EQ, `acompressor`, short `aecho` arena slap, trim, `loudnorm` −16 LUFS), encoded to `public/audio/announcer/<id>.ogg` (Ogg Opus, mono, 36 kbps; 27 clips, 0.46–1.65 s, ≈ 131 KB total). The script skips existing files unless `--force`; it is the only place that needs espeak-ng / ffmpeg.
- Playback (`audio/Announcer.ts`, `WebAudioAnnouncerPlayer`): clips are fetched and decoded at `AppAudio.unlock()` (`import.meta.env.BASE_URL + 'audio/announcer/' + id + '.ogg'`) on the announcer bus; missing clips fall back to `speechSynthesis` (rate 1.0, pitch 0.6, volume from the settings); a clip that takes longer than 0.7 s to load is skipped. Each line has a level trim (`gainDb`), because the clips differ by 3.4 dB. Mapping (`announcerLineFor`): countdown 3/2/1/0 → three / two / one / engage; first blood, multi-kills and sprees only for the player; lead taken / lost / tied relative to the player (silent when bots trade the lead); frags left and time warnings direct; overtime → sudden_death; match end → victory / defeat / draw from the player's view. `prepare` and `respawn_ready` are not mapped to events. Queue with priority, `MAX_QUEUE` 4, drop lines older than 2 s (countdown 0.6 s), min gap 0.3 s. A new line replaces queued ones of its group (kills, streak, lead, frags left), a higher multi-kill cuts the lower one that is playing, and the result clears the queue. The announcer is reset on pause / results / dispose. Subtitles are shown only for lines without on-screen text (sudden_death, prepare, respawn_ready) when `Settings.subtitles`; the big centre text for the other events comes from `Announcements`.

### 10.5 Radio of the campaign
- 34 lines per language in `public/audio/radio/<language>/<id>.ogg`, texts in `config/radio.ts`, generated with `node scripts/gen-radio.mjs` (two voices with filter chains of their own: Mara through a narrow channel, HALCYON low and with a hall). `audio/Radio.ts` loads only the lines of the current chapter and plays one at a time on the announcer bus. The announcer is silent while the radio speaks, and the radio waits for the announcer.

---

## 11. Testing strategy

### 11.1 Unit tests (Vitest, `tests/**/*.test.ts`, environment `node`; current counts in `docs/HANDOFF.md` §3)
| Area | Tests |
|---|---|
| core | FixedStepper (tick counts for 72/90 Hz frame sequences, max steps, alpha range), Rng determinism + distribution sanity, EventBus (typed subscribe/unsubscribe), Pool/RingBuffer |
| architecture | `tests/architecture.test.ts`: sim/ai/core/config/maps import rules and forbidden globals (§3.1) |
| collision | box/ramp/cylinder/obb brushes: hit fraction & normal, startSolid, bevel edge cases, grid broadphase equals brute force on 500 seeded random traces, ray vs capsule |
| movement | reaches move speed in ≤ 3 ticks, stops in ≤ 0.15 s, jump apex 0.81 m ± 2 %, step 0.4 m climbs / 0.6 m blocks, 30° ramp walkable / 50° slides, ground snap on stairs, no strafe-jump speed gain, stuck recovery |
| tracking | snap turn pivots around the head, roomscale blocked by a wall pushes the rig, > 2 m head jump moves the rig, aim/eye transforms |
| weapons | rate of fire per weapon over 10 s, ammo/mag/reload timings, switch timing (no fire while switching), auto-switch when empty, pellet count, pierce, pulse regen |
| projectiles & damage | rocket travel time, splash falloff + LOS block, self-damage ×0.5, knockback, armor absorption math, spawn protection, god mode |
| pickups | give rules/caps, respawn + initial delay, overcap decay |
| jump pads | `computeLaunch` lands within 0.1 m (analytic) and the simulated actor within 1.0 m |
| match | countdown freeze, frag limit end, time limit end, overtime → winner / draw, suicide −1, void credit, multi-kill / spree / first blood / lead / frags-left events |
| spawns | farthest-from-enemies preference, never occupied, no immediate repeat |
| maps | `validateMap` for every map in the registry (§9.2) |
| navgraph / A* | A* optimal on synthetic grids, unreachable → −1, expansions cap; per map: node count 100–500, strong connectivity of spawns/pickups, generation time logged |
| bots (integration) | `tests/ai/bots.sim.test.ts`: per arena, 4 medium bots, seed 1, 120 s headless: total frags ≥ 6, every bot travelled ≥ 150 m, no NaN, no bot stuck > 6 s, ≤ 2 ms average per tick; nightmare beats easy in a 1v1 over 180 s (M5) |
| input | deadzone, snap-turn state machine, flick detection, wheel sectors, XR and desktop input adapters, left-handed mirroring, PlayerCommandBuilder latching (edges reach exactly one tick, turnDelta summed) |
| settings | validate/merge/clamp, corrupted JSON → defaults, round trip of every key (a new key without a test value fails the suite), older saves load with defaults |
| balance (`tests/balance/`) | always-on `balance.test.ts` (~30 s, `runTournament` harness: difficulty ladder, weapon share, item control, accuracy bands, pooled over seeds 11-13; stuck time per run); gated `BALANCE_SWEEP=1` sweep and `SOAK=1` long soak (`SOAK_SECONDS` default 1800 per arena); a short soak runs in `npm test` |
| render / ui / xr | effects (billboard rotation, own-flash follow, particle drop / steal), bot views, grip contact, bore alignment, armour masks and palettes, themes, update ranges, controller models, vignette and fader math, panel redraw gate and widgets |
| survival | `tests/sim/survival.test.ts` (waves, lives, team, spawns), `tests/ai/pressure.test.ts`, `tests/config/survival*.test.ts`, `tests/ui/survivalUi.test.ts`; gated: `tests/survival/sweep.test.ts` (whole runs), `tests/balance/fingerprint.test.ts` (deathmatch unchanged) |
| climb | `tests/climb/*.test.ts`: a pilot climbs both ways at every speed, falls, hoist, targets, flight, records, ghost, menus, budgets |
| campaign | `tests/campaign/*.test.ts`: chapters, commander, lives, places and circle of the Core, stages, attacks, progress, radio, texts, model; gated: `sweep.test.ts` (whole chapters) |
| audio dsp | recipes render finite samples, peak ≤ 1, expected lengths; biquad stability |
| vignette | `vignetteTarget` monotonic and level-capped |

### 11.2 Headless smoke test (`npm run smoke`, `scripts/smoke.mjs`)
Builds, serves `dist/` via `vite preview` (port 4173, plain HTTP), opens `/?autotest=1` in headless Chromium (SwiftShader), waits for `__game.ready`, runs `__game.runSmoke()` and fails on any console error or page error. Assertions: proto scripted run `kills ≥ 1`, `pickup` / `jumpPad` / `projectileHit` events ≥ 1, draw calls (and peak) ≤ 120, no NaN; per arena (foundry / reactor / spire, 3 bots, 90 s) `frags ≥ 1`, draw calls (and peak) ≤ 80, triangles ≤ 250 000, programs ≤ 24 and constant during the match (`programsStart === programs`), and `geometries` / `textures` after loading each map twice within 10 % of the first load (leak check). `--firefight` adds the 60 s proto firefight (draw call peak ≤ 60, no dropped particles, beams < 32); `--perf` runs 7 Nightmare bots per arena for 60 s with the arena budgets and asserts no particle drops. FPS in SwiftShader is informational only (never asserted). `scripts/screenshots.mjs` (`npm run screenshots`, port 4195) writes 11 PNGs (3 per arena, effects, lobby) into `test-results/screenshots/` for visual review. Both scripts find Playwright via `NODE_PATH=/opt/node22/lib/node_modules`; only one `vite preview` per project can run at a time.

For isolated enemy captures run `npm run screenshots:bots -- current`. Playwright loads the same renderer, level and bot modules on a local Vite test page. This writes 28 PNGs under `test-results/bots/current/`, with fixed cameras and poses, no HUD, and a frozen level clock. See [enemy comparison](docs/enemy-redesign/README.md) for reproduction and paired shots.

### 11.3 Manual Quest 3 checklist (per milestone, recorded in the task report)
1. Page loads over HTTPS, Enter VR works, 72 Hz steady (Quest developer HUD / OVR Metrics Tool, or the in-game stats panel), no stutter when firing, exploding or picking up items.
2. Floor height correct standing and seated (after calibration); left-handed mode mirrors everything.
3. Snap and smooth turn feel right; vignette levels visible but not distracting; no camera motion on death/respawn other than fades.
4. Weapon aligned with the controller; reticle on target; haptics on fire/damage.
5. Menus readable at arm's length, pointer precise; HUD readable at a glance; text crisp.
6. Spatial audio direction correct (close eyes, locate a bot); announcer audible.
7. Session blur (Meta button) pauses; resume works; exit VR returns to the desktop overlay.
8. 15-minute match at 7 Nightmare bots without frame drops, heat warnings or memory growth.
9. Specific open checks (see `docs/HANDOFF.md` §4.4): hitch on the first XR frame (possible shader compile for the XR render target), first explosion and first pickup; `BatchedMesh` multi-draw support for the pickups; foveation / framebuffer scale / refresh rate per preset; audio survives entering and leaving VR; explosion flash comfort.
Without a headset, the Immersive Web Emulator browser extension can be used for manual desktop checks (not in CI).

---

## 12. Build and deploy

npm scripts: `dev` (`vite --host`, HTTPS via `@vitejs/plugin-basic-ssl`, port 5173; `HTTPS=0` for plain HTTP), `build` (`tsc --noEmit && vite build` → `dist/`), `preview` (`vite preview --host`), `typecheck`, `test` (`vitest run`), `smoke`, `gen:announcer` (`node scripts/gen-announcer.mjs`), `screenshots` (`node scripts/screenshots.mjs`). Vite has `build.target: 'es2022'`, source maps on. `README.md` is the owner-facing summary of this section.
- `vite.config.ts` uses `base: './'` (relative asset URLs work on any GitHub Pages path). Runtime asset URLs use `import.meta.env.BASE_URL`.
- **GitHub Pages**: `.github/workflows/static.yml` (Node 22) runs `npm ci`, typecheck, tests and build on push to `main` and on manual dispatch, then uploads `dist/` and deploys it with `actions/deploy-pages`. One-time repo setting: Settings → Pages → Source: "GitHub Actions". URL: `https://crazyviperpilot.github.io/arenashooter/`. HTTPS is provided by Pages (required for WebXR). No smoke job in CI.
- **Local Quest testing**:
  1. Same Wi-Fi: `npm run dev`, open `https://<PC-LAN-IP>:5173` in the Quest Browser, accept the self-signed certificate warning once.
  2. USB (developer mode): `adb reverse tcp:5173 tcp:5173`, then `https://localhost:5173` (or `HTTPS=0 npm run dev` and `http://localhost:5173` — localhost is a secure context).
  3. Remote debugging: `chrome://inspect/#devices` on the PC with the Quest connected via USB (console, performance profiles).
- Definition of done for every task: `npm run typecheck`, `npm test` and `npm run build` pass; for integration tasks also `npm run smoke`.

---

## 13. Risks and mitigations
| Risk | Impact | Mitigation |
|---|---|---|
| No multiview → every draw call twice | GPU/CPU over budget at 90 Hz | Strict merging/instancing budgets (§2.3), smoke-test draw-call assertions, `performance` preset; last resort spike (not started): `WebGPURenderer({ forceWebGL: true, multiview: true })` behind a flag (needs node-material ports of the custom shaders). |
| Fill rate / overdraw (MSAA + standard materials + transparent effects) | GPU frame > 11 ms | Fixed foveation, framebuffer scale presets, Lambert fallback, few large transparent surfaces, particle caps, smoke limited to 64. |
| Shader compile / texture upload hitches | Visible stutter in VR | `precompile()` (`compileAsync` + `initTexture`) at load with all effects present; no new materials or lazily created instance textures at runtime; smoke asserts a constant program count; the first XR frame (XR render target colour space) is still unverified on a headset. |
| GC pauses | Periodic frame drops | Pools, scratch vectors, no closures/arrays in hot loops; allocation pass done in T5.1 (≈ 1 MB per sim-second left, mostly V8 number boxing and three.js uniform uploads); JS heap / GC pauses over a 10 minute match still need a Quest timeline. |
| Motion sickness | Players quit | Comfort defaults (snap turn, medium vignette, 5 m/s, short accel, no shake/bob, reduced knockback), comfort speed option, fades instead of camera moves. |
| Custom physics bugs (tunnelling, sticking, edge snags) | Broken feel, bots stuck | Swept traces only, axial bevels, extensive unit tests, stuck recovery, map validation tests. |
| Bot quality / CPU cost | Boring or expensive bots | Time-sliced perception & planning with hard budgets, headless bot-match tests, balance tuning pass done in M5 (T5.2). |
| Canvas UI cost / blurriness | Frame spikes, unreadable text | Dirty flags + max redraw rates, panel sizes sized for Quest pixel density, mipmaps + anisotropy. |
| HRTF CPU cost | Audio glitches | 10 HRTF voices max, voice stealing, equalpower fallback. |
| espeak-ng voice sounds robotic | Weak announcer | Embrace a synthetic "arena AI" voice with processing; `speechSynthesis` fallback; clips replaceable later without code changes. |
| No headset in CI / cloud | VR-only bugs slip through | Desktop parity, shared tracking-space code paths, unit tests for rig math, manual checklist each milestone. |
| API drift (three r187, TypeScript 7, Vite 8) vs. model knowledge | Compile errors, wrong APIs | Pin versions, check `node_modules/three` source / `@types/three` when unsure, `types/webxr-augment.d.ts` for missing XR typings. |
| Quest Browser specifics (frame-rate API, haptics `pulse`, layers) | Feature silently missing | Feature-detect every call; never assume; log capabilities at session start. |
