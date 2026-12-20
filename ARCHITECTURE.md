# ArenaShooter — Architecture

Game title **ArenaShooter** (repo/package `arenashooter`; the title lives in `GAME_TITLE` in src/core/types.ts). Private hobby project for the owner only — no public release, store listing or marketing work.
A fast, single-player VR arena shooter (deathmatch vs. bots) for **Meta Quest 3**, running as a **WebXR app in the Quest Browser**, with a full desktop fallback (mouse + keyboard) used for development and headless tests.

This document is the contract for all implementation agents. **File names, type names, function signatures and numbers in here are binding.** If something is missing, choose the simplest solution consistent with this document and mention it in your task report. Contract changes are made by the coordinator, in this file, in the same commit as the code change.

Conventions used below: units are **metres, seconds, radians** (degrees only where a field name ends in `Deg`). Y is up, three.js right-handed coordinates, "forward" is −Z. **Yaw** is rotation about +Y as in `Object3D.rotation.y` (positive = counter-clockwise seen from above). Forward vector for yaw θ: `(-sin θ, 0, -cos θ)`; right vector: `(cos θ, 0, -sin θ)`.

---

## 1. Overview, goals, non-goals

### 1.1 Product
- Deathmatch vs. 1–7 bots on 3 original arenas (plus a greybox test map), difficulty Easy / Medium / Hard / Nightmare, frag limit and/or time limit, rematch.
- 5 weapons (Pulse Rifle, Shotgun, Plasma Gun, Rocket Launcher, Railgun), pickups (health, mega health, 3 armor tiers, weapons, ammo) with respawn timers, jump pads, multi-level arenas.
- Bots with nav-graph pathfinding, item seeking, strafing, skill-scaled aim.
- VR comfort: snap/smooth turn, comfort vignette, seated mode, left-handed mode, selectable locomotion speed.
- Original look and sound: everything (geometry, textures, SFX) is generated in code; announcer clips are generated offline with espeak-ng and committed.

### 1.2 Goals (priority order)
1. **Stable 72 Hz on Quest 3** in the Quest Browser (90 Hz with the "performance" preset). Frame rate beats visual richness.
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
- Context attributes: `antialias: true` (4× MSAA on the XR layer, cheap on the tiled Adreno GPU), `alpha: false`, `stencil: false`, `depth: true`, `powerPreference: 'high-performance'`.
- `renderer.outputColorSpace = SRGBColorSpace`, `toneMapping = ACESFilmicToneMapping`, exposure from theme (default 1.0). Tone mapping is applied in-shader for XR render targets; no post-processing passes. UI materials use `toneMapped: false`.
- Revisit the multiview decision only if the M5 performance pass misses the budget after the instancing and merging rules are followed (see §13).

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
| Bot triangles (each, incl. held weapon) | ≤ 1.5 k | 2.5 k |
| Viewmodel triangles | ≤ 4 k | 6 k |
| Shader programs (`renderer.info.programs.length`) | ≤ 24 | 32 |
| GPU texture memory | ≤ 48 MB | 64 MB |
| Realtime lights | 1 `HemisphereLight` + 1 `DirectionalLight` (no shadows) | + 1 pooled `PointLight` in "quality" preset only |
| Particles (additive / alpha-blended) | 512 / 64 | — |
| Simultaneous audio voices | 24 (10 HRTF) | — |
| Bots | 7 | 7 |
| JS heap | ≤ 150 MB | — |
| Load time to menu / map load on Quest | ≤ 4 s / ≤ 2 s | — |

Draw-call allocation guide (per eye): static level ≤ 10 (one merged mesh per material slot), sky 1, jump pads 2, pickups ≤ 14, bots ≤ 12 (6 instanced body parts + 5 instanced held weapons + 1 visor), projectiles + trails + particles + beams + muzzle flashes ≤ 7, viewmodel + controllers ≤ 6, UI (HUD, feed, announcements, reticle, laser, vignette, fader) ≤ 8. Sum ≈ 60.

### 2.4 Rules (mandatory)
1. **Merged static geometry**: one `Mesh` per material slot per arena (`BufferGeometryUtils.mergeGeometries` from `three/addons/utils/BufferGeometryUtils.js`), `matrixAutoUpdate = false`, `matrixWorldAutoUpdate` disabled after placement.
2. **Instancing** for everything that repeats: bot body parts, held weapons, pickups, projectiles, muzzle flashes, particles, jump-pad rings. Dynamic `InstancedMesh` uses `frustumCulled = false` (arenas are compact) and only uploads changed ranges.
3. **Pools** for projectiles, particles, beams, audio voices, events consumers. Everything is allocated at load / map load.
4. **Zero allocations in per-tick and per-frame hot paths** (physics, AI tick, view sync, particles, audio update): use module-level scratch objects named `_v1`, `_q1`, … that are never returned to callers. Allowed allocations: `GameEvent` objects (< 200 / s), `AudioBufferSourceNode`s (WebAudio requires new ones), UI redraw strings.
5. **No shader compiles or texture uploads during play**: after building a map, call `renderer.compileAsync(scene, camera)` with all pooled effects present (hidden via `count = 0`, not `visible = false` alone), and `renderer.initTexture()` for every texture.
6. **No long tasks while presenting**: map loading is split into steps with `await nextFrame()` between them, behind the fader (§6.9).
7. Materials: `MeshStandardMaterial` (roughness/metalness, small PMREM env map) for the "balanced"/"quality" presets; `MeshLambertMaterial` for "performance"; emissive trims, holograms and effects use `MeshBasicMaterial` or small `ShaderMaterial`s. Avoid transparency on large surfaces (overdraw). No `MeshPhysicalMaterial`.
8. Fog (`THREE.Fog`, linear) per theme; camera `near = 0.05`, `far = 150`.
9. No `scene.traverse` per frame, no `Raycaster` against the level (use `CollisionWorld`), UI raycasts only against the handful of panel meshes.

### 2.5 Quality presets (`Settings.quality`)
| Preset | Framebuffer scale | Foveation | Level material | Point light | Particle caps | Bake AO |
|---|---|---|---|---|---|---|
| `performance` | 0.9 | 1.0 | Lambert | no | density 0.6 (pool capacities 512 / 64 kept) | yes, 2 m cells |
| `balanced` (default) | 1.0 | 0.6 | Standard + env | no | 512 / 64 | yes |
| `quality` | 1.2 | 0.3 | Standard + env | yes | 512 / 64 | yes |

`setFramebufferScaleFactor` only applies to the next XR session (UI says "applies on next Enter VR"). `Settings.refreshRate` (72 | 90) is applied via `session.updateTargetFrameRate()` if `session.supportedFrameRates` contains it.

### 2.6 Measuring
- `debug/StatsPanel.ts`: FPS / frame ms (CPU), sim ms, draw calls, triangles, programs, geometries, textures; DOM overlay on desktop, small world-space panel in VR (toggle in settings `showStats`).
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
| Nav generation, first call in a fresh process (Node; foundry / reactor / spire) | <= 150 ms on Quest | 127 / 212 / 148 ms | **94 / 95 / 63 ms** (browser first build: 26 / 43 / 13 ms vs 43 / 71 / 21 ms before) | desktop x 3-4: warm 70-90 ms, cold 190-380 ms; **measure** |
| Nav generation, warm median | - | 34 / 48 / 18 ms | 24 / 22 / 15 ms | - |
| Geometry build (1 m cells; foundry / reactor / spire) | - | 18 / 19 / 9 ms (2 m cells 10 / 8 / 5 ms) | unchanged | x 3-4 |
| Vertex bake (foundry / reactor / spire) | <= 800 ms on Quest | 65 / 40 / 16 ms | unchanged | x 3-4 = 60-230 ms expected |
| `scene.updateMatrixWorld()` per call (95 objects, 82 auto-update) | - | 8-13 us | unchanged (level group is already static) | - |

Where the programs went (T5.1): hit indicators, beams and every other transparent `DoubleSide` material now render single-pass (`forceSinglePass`, no BackSide program); the weapon / pickup / viewmodel glow material shares the level trim program (`shareGlowProgram`); glow, charge, trim, pad, visor and hit-marker geometries carry the same attribute set (no normals) so they hit the same program; instanced bot weapons use their own Lambert material (a material alternating between `InstancedMesh` and `Mesh` re-derived its program every draw and held two programs); lobby pylons carry a 1x1 white map to join the platform program; the debug draw lines are built only when `?debug` / `?nav` asks for them (2 LineBasic programs and the collider mesh build). On a preset change `GameRenderer.releasePrograms()` disposes every scene material and the persistent weapon / level materials before the recompile, because three keeps every program a material ever compiled until `dispose()`.

Allocation fixes (T5.1): `BufferAttribute.addUpdateRange` / `clearUpdateRanges` (new range object, `length = 0` array reallocation, sort comparator) replaced by `persistentRange()` for the particle pools, glow sprites and floor discs; pickup `look()` cached; `for...of` removed from `World.step`, match / status / projectile / movement / weapon loops and `BotViews.sync` (iterator objects in non-optimised tiers); `GameAudio` fills one scratch `PlayOptions` per call (the engine reads it synchronously and never keeps it). UI panels already redraw only when their snapshot changed (HUD 10 Hz, feed 10 Hz, announcements 20 Hz, scoreboard 5 Hz, wheel and ammo display on change).

Overdraw: `Particles` caps round sprites at 0.8 of the view distance in size (`PARTICLE_SCREEN_CAP`), so a rocket explosion at point blank no longer fills the screen with additive overdraw (cost cap only; the comfort side of the flash is T5.4). Static level meshes are not re-matrixed (`matrixAutoUpdate = false`); `scene.updateMatrixWorld()` costs 8-13 us per call, so no further culling work was needed.

**Quality presets, measured** (7 nightmare bots, 60 s, per eye): draw calls are identical in every preset (23 / 24 / 25 on foundry / reactor / spire); `performance` cuts what the GPU pays per frame instead: triangles 26.7 k / 28.1 k / 18.7 k vs 51.3 k / 59.6 k / 29.4 k in `balanced` (-48 % / -53 % / -36 %, 2 m bake cells), Lambert instead of Standard + env, particle density 0.6 (additive peak 234-303 vs 315-422), no pooled point light, and 0.81x the pixels of `balanced` (framebuffer scale 0.9) with foveation 1.0; `quality` renders 1.44x the pixels (scale 1.2) with the pooled point light and the same geometry as `balanced`. Programs stay 21-24 in all presets.

**Expected 90 Hz headroom (to confirm on Quest).** CPU per frame, desktop: view update 0.08 ms (firefight), simulation plus views 3.7-4.4 ms per sim-second with 3 medium bots and 9-14 ms per sim-second with 7 nightmare bots (0.15-0.25 ms per 60 Hz tick), 22-28 draw calls per eye. Even x4 for the Quest CPU this is well inside the 11.1 ms budget of §2.2; the open question is the GPU: 29-60 k triangles per eye, 0.81x-1.44x of the base resolution and the additive overdraw. Expectation: `performance` holds 90 Hz with margin (fewest pixels, fewest triangles, Lambert), `balanced` is the 72 Hz default with likely 90 Hz headroom in the smaller arenas (spire), `quality` is expected to need 72 Hz.

**Still needs Quest measurement:** GPU frame time per preset and arena at 72 / 90 Hz; real nav / bake / map-build times on the device (nav is a single long task of 60-300 ms behind the fader; time-slicing it into frames is the fix if the Quest figure exceeds 150 ms); first-XR-frame shader compile (XR render target colour space); GC pauses and JS heap in a 10 minute match; overdraw cost of explosions and ring / glow sprites (GPU) and whether the 0.8 screen cap is enough; foveation level and framebuffer scale per preset; BatchedMesh multi-draw support for the pickups.

---

## 3. Module layout

```
src/
  main.ts                    Bootstrap: create App, parse URL params, install debug hook.
  app/
    App.ts                   Owns GameRenderer, XRSessionManager, PlayerRig, inputs, UiManager, AudioEngine;
                             top-level state machine (boot→menu→loading→match→results); the frame loop (§5).
    GameSession.ts           One match: CollisionWorld, World, NavGraph, BotManager and all match views/HUD;
                             create(config) / step / sync / dispose(); rematch = dispose + create.
    playerCommand.ts         PlayerCommandBuilder: InputActions (per frame) → ActorCommand (per tick), edge latching.
  core/
    types.ts                 Shared string unions & ids (ActorId, MapId, WeaponId, …), Vec3T, WEAPON_ORDER.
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
    difficulty.ts            DifficultyProfile + DIFFICULTY table (§8.6).
    match.ts                 MatchConfig defaults, option lists, validateMatchConfig().
    settings.ts              Settings type, defaults, load/save/validate (localStorage adapter).
    botNames.ts              Original bot names + identity colours.
    announcer.ts             Announcer line ids → text (used by Announcer and scripts/gen-announcer.mjs).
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
    jumpPads.ts              Pad triggers + launch velocity computation.
    spawns.ts                Spawn point selection, respawnActor().
    status.ts                Decay, pulse ammo regen, spawn protection expiry, kill volume, respawn timers.
    match.ts                 Match phases, scoring, kill bookkeeping, multi-kills/sprees/lead/frags-left events.
  ai/
    navgraph/NavGraph.ts     Nodes, links, nearest-node grid, findPath (wraps AStar).
    navgraph/generate.ts     generateNavGraph(map, col): sampling + link tests + pad links + hints.
    navgraph/astar.ts        AStar with binary heap and reusable typed-array buffers.
    BotManager.ts            Owns brains; per-tick scheduling of think slices, LOS budget, path budget.
    BotBrain.ts              State machine (roam / seekItem / engage / chase / retreat / dead) → ActorCommand.
    perception.ts            Time-sliced LOS checks, visibility cache, memory, hearing.
    aim.ts                   Aim model (reaction delay, error process, turn-rate limit, leading).
    combat.ts                Weapon choice by range, strafing / dodging, fire decision.
    goals.ts                 Item desirability scoring.
    steering.ts              Path following, corner smoothing, stuck detection, ledge safety.
  maps/
    MapDef.ts                Map definition types (§4.12).
    helpers.ts               Authoring helpers: box(), ramp(), platform(), rotate180(), mirrorX(), ring8(), …
    registry.ts              MAPS: Record<MapId, MapDef>, MENU_MAPS list.
    proto.ts                 Greybox test map (M1/M2).
    foundry.ts               Arena "SLAGWORKS".
    reactor.ts               Arena "CRYO REACTOR".
    spire.ts                 Arena "VOID SPIRE".
    validate.ts              validateMap(map, col): structural checks used by tests and ?debug.
    builders/colliders.ts    MapDef → Brush[].
    builders/geometry.ts     MapDef → merged BufferGeometry per MatSlot (uv, normals, vertex colours, edge glow).
    builders/bake.ts         Vertex lighting / AO bake into vertex colours (M4).
  render/
    Renderer.ts              GameRenderer: WebGLRenderer, scene, camera, quality, stats, precompile.
    themes.ts                Theme table per ThemeId (palette, fog, lights, material specs).
    materials.ts             Shared material library per theme & quality.
    textures.ts              Procedural CanvasTextures (panels, grate, hazard, tiles, grid, noise, glow sprite).
    environment.ts           Lights, fog, PMREM env map (from three's RoomEnvironment), per theme.
    Sky.ts                   Gradient sky dome ShaderMaterial (+ stars for spire).
    LevelView.ts             Builds / disposes the arena meshes from MapDef + theme.
    LobbyView.ts             Menu environment (small platform + sky).
    BotViews.ts              Instanced robot parts, procedural animation, hit flash, death burst trigger.
    PickupViews.ts           Instanced pickup holograms, bob/spin, respawn visibility.
    JumpPadViews.ts          Instanced animated pad rings.
    ProjectileViews.ts       Instanced rockets / plasma bolts + trail emission.
    Reticle.ts               Aim dot at hit point, optional laser beam, hit marker.
    interp.ts                Interpolation helpers (lerpVec3, lerpAngle).
    effects/Particles.ts     Instanced billboard particle systems (additive + alpha).
    effects/Beams.ts         Rail beams and hitscan tracers (ribbon pool).
    effects/MuzzleFlash.ts   Instanced muzzle flash sprites.
    effects/FxDirector.ts    GameEvent → effect spawning (impacts, explosions, beams, flashes).
    viewmodels/weaponModels.ts  Procedural geometry for the 5 weapons (viewmodel, pickup and bot LODs).
    viewmodels/Viewmodel.ts  Player weapon: attachment, switch/recoil/reload animation, on-gun ammo display.
  xr/
    XRSession.ts             XRSessionManager: support check, enter/exit, frame rate, foveation, visibility.
    PlayerRig.ts             Rig hierarchy (root / offset / camera), follows the player actor, tracking↔world.
    XRInput.ts               XRInputSource gamepads → InputActions (handedness, deadzones, snap turn, wheel).
    ControllerModels.ts      Procedural controller stand-ins (off-hand) — no CDN models.
    Vignette.ts              Comfort vignette mesh + strength model.
    Fader.ts                 Full-view fade (black / red) for respawn, loading, pause.
    haptics.ts               Haptic pulse helper (gamepad.hapticActuators[0].pulse).
  input/
    InputActions.ts          InputActions type + createInputActions/resetEdges.
    DesktopInput.ts          Keyboard, mouse, pointer lock → InputActions.
    bindings.ts              Button index tables (xr-standard mapping) and desktop key codes.
    stick.ts                 Deadzone, snap-turn trigger state machine, flick detection (pure).
    wheel.ts                 wheelSectorFromStick() (pure).
  ui/
    Panel.ts                 Canvas-texture panel base class (dirty flag, max redraw rate, widget hit test).
    widgets.ts               Button / stepper / toggle / slider drawing + hit areas.
    theme.ts                 UI colours, fonts, sizes.
    UiManager.ts             Screen stack, routes pointer rays to the active panels.
    Pointer.ts               Laser pointer visuals + ray-vs-panel intersection.
    MainMenu.ts              Match setup screen.
    SettingsMenu.ts          Comfort / controls / graphics / audio settings.
    PauseMenu.ts             Resume / settings / restart / quit.
    Hud.ts                   Wrist HUD (health, armor, ammo, frags, rank, time).
    WeaponWheel.ts           Radial weapon wheel at the dominant hand.
    KillFeed.ts              Kill feed panel.
    Announcements.ts         Big centre messages (countdown, announcer subtitles).
    Scoreboard.ts            Hold-to-show scoreboard.
    ResultsScreen.ts         Match end: winner, table, Rematch / Menu.
    HitIndicators.ts         Damage direction arcs.
    minimap.ts               Top-down map thumbnail drawn from MapDef.
    DesktopOverlay.ts        DOM overlay: "Enter VR", "Play on desktop", errors, pointer-lock hint.
  audio/
    AudioEngine.ts           AudioContext, buses, listener, voice pool with priorities.
    GameAudio.ts             GameEvent → positioned SFX; footsteps; local player feedback sounds.
    Announcer.ts             Queue + priorities + cooldowns; clip playback; speechSynthesis fallback.
    Ambience.ts              Per-theme looping ambience.
    synth/dsp.ts             Pure DSP on Float32Array (oscillators, noise, envelopes, biquads, distortion).
    synth/recipes.ts         SfxId union + parametric recipe per sound.
    synth/sfxBank.ts         Renders all recipes into AudioBuffers at load.
  debug/
    debugHook.ts             window.__game API (§4.19).
    params.ts                URL parameters.
    StatsPanel.ts            Performance overlay.
    DebugDraw.ts             Line rendering of nav graph, colliders, bot paths.
  types/
    webxr-augment.d.ts       Missing typings: XRSession.updateTargetFrameRate/supportedFrameRates, GamepadHapticActuator.pulse.
scripts/
  smoke.mjs                  Headless Playwright smoke test (exists).
  gen-announcer.mjs          Offline announcer clip generation (espeak-ng + ffmpeg).
  screenshots.mjs            Headless per-map screenshots for visual review (M4).
public/audio/announcer/*.ogg Generated announcer clips (Ogg Opus, mono, 48 kbps).
tests/                       Vitest, mirrors src/ (tests/sim/movement.test.ts …), environment "node".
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
export type MapId = 'proto' | 'foundry' | 'reactor' | 'spire';
export type ThemeId = 'grey' | 'foundry' | 'reactor' | 'spire' | 'lobby';
export type WeaponId = 'pulse' | 'shotgun' | 'plasma' | 'rocket' | 'rail';
export const WEAPON_ORDER: readonly WeaponId[] = ['pulse', 'shotgun', 'plasma', 'rocket', 'rail']; // slots 1..5
export type DifficultyId = 'easy' | 'medium' | 'hard' | 'nightmare';
export type MoveSpeedId = 'comfort' | 'standard' | 'fast';
export type Hand = 'left' | 'right';
export type SurfaceKind = 'metal' | 'grate' | 'concrete' | 'energy';
export type PickupKind =
  | 'health' | 'mega' | 'armorShard' | 'armorLight' | 'armorHeavy'
  | 'weaponShotgun' | 'weaponPlasma' | 'weaponRocket' | 'weaponRail'
  | 'ammoPulse' | 'ammoShells' | 'ammoCells' | 'ammoRockets' | 'ammoSlugs';
export type DamageCause = WeaponId | 'void' | 'world';
export type MatchPhase = 'countdown' | 'playing' | 'overtime' | 'ended';
export const GAME_TITLE = 'ArenaShooter';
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
export const FRICTION = 10;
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
export const MAX_ACTORS = 8;                   // player + 7 bots (dummies only in debug, count against this)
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
  moveBasisYaw: number;            // tracking-space yaw of the locomotion reference (head or off-hand controller)
  turnDelta: number;               // rad to turn this frame (snap step, smooth-turn rate × dt, desktop mouse X)
  snapTurn: boolean;               // turnDelta came from a snap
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
  readonly pointer: TrackedRay & { hand: Hand | 'mouse'; selectPressed: boolean; selectHeld: boolean };
}
export function createInputActions(): InputActions;
export function resetFrameEdges(a: InputActions): void;   // clears edge fields, turnDelta, pitchDelta, selectWeapon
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
  writeTo(cmd: ActorCommand): void;
  /** While menus / wheel are open: suppress fire, movement, weapon edges. */
  setSuppressed(s: { fire?: boolean; move?: boolean; weapons?: boolean }): void;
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
  // Score / stats
  frags = 0; deaths = 0; kills = 0; suicides = 0; shotsFired = 0; shotsHit = 0; damageDealt = 0;
  spree = 0; multiKill = 0; lastKillTime = -1;
  stepAccum = 0;                          // footstep distance accumulator
  readonly cmd: ActorCommand = createCommand();
  readonly home = new Vector3(); homeYaw = 0;   // dummies: fixed spot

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
export interface PickupState { readonly index: number; readonly kind: PickupKind; readonly pos: Vector3; available: boolean; respawnAt: number }
export interface JumpPadState { readonly index: number; readonly pos: Vector3; readonly radius: number; readonly launch: Vector3; readonly target: Vector3 }

export class World {
  readonly map: MapDef; readonly col: CollisionWorld; readonly config: MatchConfig;
  readonly rng: Rng;                     // sim randomness (spread, spawns)
  readonly moveSpeed: number;            // MOVE_SPEED[config.moveSpeed]
  tick = 0; time = 0;
  readonly actors: Actor[] = [];
  readonly projectiles: Projectile[];    // MAX_PROJECTILES, preallocated, `active` flag
  readonly pickups: PickupState[];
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
  for (const a of this.actors) a.savePrev();
  for (const p of this.projectiles) if (p.active) p.prevPos.copy(p.pos);
  updateMatch(this);                                     // sim/match.ts: phase timers, countdown events
  const frozen = this.match.phase === 'countdown' || this.match.phase === 'ended';
  for (const a of this.actors) {
    resolveView(this, a, frozen);                        // sim/tracking.ts: rig turn + roomscale (player), eye/aim (all)
    if (a.alive && !frozen) moveActor(this, a);          // sim/movement.ts
  }
  if (!frozen) {
    updateJumpPads(this);                                // sim/jumpPads.ts
    updatePickups(this);                                 // sim/pickups.ts
    for (const a of this.actors) if (a.alive) updateWeapon(this, a);   // sim/weapons.ts (→ hitscan.ts / projectiles.ts)
    updateProjectiles(this);                             // sim/projectiles.ts
  }
  updateStatus(this, frozen);                            // sim/status.ts: decay, regen, kill volume, respawns (spawns.ts)
  postStepMatch(this);                                   // sim/match.ts: limits, lead, frags left, end
  for (const a of this.actors) clearEdges(a.cmd);
}
```
Commands are written into `actor.cmd` **before** `step()` (player by `GameSession`, bots by `BotManager.update()`).

Subsystem exports (exact names; stubs created in M1 use these signatures):
| File | Exports |
|---|---|
| `sim/tracking.ts` | `resolveView(world, actor, frozen)`, `followRig(actor, delta: Vector3)`, `placeRigAtSpawn(actor, pos: Vector3, yawRad: number)` |
| `sim/movement.ts` | `moveActor(world, actor)` |
| `sim/weapons.ts` | `updateWeapon(world, actor)`, `giveWeapon(actor, id: WeaponId, ammo: number): boolean`, `giveAmmo(actor, id: WeaponId, amount: number): boolean` |
| `sim/hitscan.ts` | `fireHitscan(world, actor, def: WeaponDef)` |
| `sim/projectiles.ts` | `spawnProjectile(world, owner: Actor, def: WeaponDef, origin: Vector3, dir: Vector3): Projectile \| null`, `updateProjectiles(world)` |
| `sim/damage.ts` | `applyDamage(world, victim, info)`, `createDamageInfo(): DamageInfo` |
| `sim/pickups.ts` | `createPickupStates(map): PickupState[]`, `updatePickups(world)` |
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
`maps/builders/colliders.ts`: `export function buildColliders(map: MapDef): Brush[]` — box → box, ramp → ramp, stairs → **ramp** (smooth in VR), cylinder → 12-sided prism, obb → obb; prims with `collide === false` are skipped; `visible === false` prims (clip brushes) are included. Surface per `MatSlot`: `grate → 'grate'`, `pad → 'energy'`, `floor`/`wall`/`dark` → theme-defined (default `'metal'`), others `'metal'`.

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
| pulse | VX-9 Pulse Rifle / PULSE | hitscan | 8 × 1 | 0.012 | 120 | 0.09 | 40 / 1.3 | 80 / 0 / 60 / 240 | — | — | 3 | 0 / 12 / 40 / 0.45 | `0x3ef0ff` | 0.25 / 20 |
| shotgun | Breacher Shotgun / BREACHER | hitscan | 6 × 12 | 0.07 | 60 | 0.95 | 0 / — | 0 / 12 / 10 / 40 | — | — | 6 | 0 / 5 / 12 / 0.7 | `0xffa630` | 0.9 / 60 |
| plasma | Ion Plasma Gun / ION | projectile | 14 | 0.0 | — | 0.10 | 40 / 1.6 | 0 / 50 / 40 / 200 | 38 / 0.10 / 3.0 | 0.8 / 10 / 0.5 | 3 | 2 / 10 / 25 / 0.7 | `0xa65bff` | 0.3 / 25 |
| rocket | Hammerhead Rocket Launcher / HAMMERHEAD | projectile | 100 direct | 0.0 | — | 0.85 | 0 / — | 0 / 8 / 5 / 25 | 22 / 0.12 / 6.0 | 3.2 / 85 / 0.5 | 10 | 4 / 12 / 30 / 0.85 | `0xff4a3d` | 0.7 / 80 |
| rail | Lancer Railgun / LANCER | hitscan | 100 × 1 | 0.0 | 200 | 1.5 | 0 / — | 0 / 8 / 5 / 20 | — | — | 4 | 10 / 30 / 200 / 0.8 | `0x6dff7a` | 1.0 / 90 |

Ammo rules: with `magSize > 0`, shots consume `mag`; reload moves `min(magSize - mag, reserve)` from reserve to mag (auto-reload when mag is 0 and reserve > 0; manual reload when mag < magSize). With `magSize = 0` shots consume `reserve` directly (the long Railgun cooldown is its "reload"; Viewmodel shows a charge bar). No firing while lowering/raising/reloading. When a weapon is fully empty: `dryFire` event, then auto-switch to the first owned weapon with ammo in `AUTO_SWITCH_PRIORITY`. Weapon pickups set `owned` and add `pickupWeaponAmmo` (clamped to `maxAmmo`); new weapons auto-switch per `Settings.autoSwitch` (player) or bot logic.

### 4.9 Pickups — `config/pickups.ts`
```ts
export interface PickupDef {
  readonly kind: PickupKind; readonly respawn: number; readonly initialDelay: number; readonly radius: number;
  readonly health?: { readonly amount: number; readonly cap: number };
  readonly armor?: { readonly amount: number; readonly cap: number };
  readonly weapon?: WeaponId;
  readonly ammo?: WeaponId;               // amount = WEAPONS[ammo].pickupAmmo
  readonly botValue: number;              // base desirability 0..1
}
export const PICKUP_FLOAT_HEIGHT = 0.6;   // item centre above its floor spot
export const PICKUPS: Readonly<Record<PickupKind, PickupDef>>;
```
| kind | effect | respawn | initial delay | botValue |
|---|---|---|---|---|
| health | +25 hp, cap 100 | 20 | 0 | 0.5 |
| mega | +100 hp, cap 200 (decays to 100) | 60 | 20 | 1.0 |
| armorShard | +5 armor, cap 200 | 20 | 0 | 0.15 |
| armorLight | +50 armor, cap 200 | 25 | 0 | 0.6 |
| armorHeavy | +100 armor, cap 200 | 45 | 20 | 0.9 |
| weaponShotgun / Plasma / Rocket / Rail | weapon + ammo | 12 | 0 | 0.7 / 0.75 / 0.85 / 0.8 |
| ammoPulse / Shells / Cells / Rockets / Slugs | ammo for pulse / shotgun / plasma / rocket / rail | 20 | 0 | 0.3 |

Touch radius 0.8 m around `pos` (distance from the actor's capsule segment). "Can take" rules: health only if hp < cap; mega/armor if below cap; weapon if not owned or ammo < max; ammo if ammo < max (ammo is stored even without the weapon). Overcap health/armor decays by `DECAY_PER_SEC` toward 100.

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
Order: ignore if victim dead or `god`; ignore damage from others during spawn protection; self-inflicted → `amount *= weapon.selfDamageScale` (knockback unscaled); `armorTake = min(armor, ceil(amount * ARMOR_ABSORB))`; `health -= amount - armorTake`; knockback `vel += dir * knockback * receiverScale` where `receiverScale = config.playerKnockbackScale` for the player, 1 for bots; record `lastAttacker` / `lastAttackerTime`; stats (`damageDealt`, `shotsHit` counted once per shot per victim).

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
  | { type: 'damage'; victim: ActorId; attacker: ActorId; cause: DamageCause; health: number; armor: number; dir: Vec3T | null; point: Vec3T | null }
  | { type: 'kill'; victim: ActorId; killer: ActorId; cause: DamageCause; suicide: boolean }
  | { type: 'firstBlood'; actor: ActorId }
  | { type: 'multiKill'; actor: ActorId; count: number }      // 2, 3, 4, 5+
  | { type: 'spree'; actor: ActorId; count: 5 | 10 | 15 }
  | { type: 'pickup'; actor: ActorId; index: number; kind: PickupKind }
  | { type: 'pickupRespawn'; index: number; kind: PickupKind }
  | { type: 'jumpPad'; actor: ActorId; index: number }
  | { type: 'jump'; actor: ActorId }
  | { type: 'land'; actor: ActorId; speed: number }
  | { type: 'footstep'; actor: ActorId; surface: SurfaceKind }
  | { type: 'weaponSwitch'; actor: ActorId; weapon: WeaponId }
  | { type: 'reload'; actor: ActorId; weapon: WeaponId; phase: 'start' | 'end' }
  | { type: 'dryFire'; actor: ActorId; weapon: WeaponId }
  | { type: 'weaponReady'; actor: ActorId; weapon: WeaponId };  // emitted only for cooldown ≥ 1 s (rail)
export type GameEventType = GameEvent['type'];
export type EventOf<T extends GameEventType> = Extract<GameEvent, { type: T }>;
```
Events about an actor do not carry its position; consumers read `world.actors[id]` (events are drained right after the tick that produced them). Shotgun emits one `hitscan` event per pellet.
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
  edgeGlow?: boolean;       // builder adds emissive 'trim' strips along the top outer edges
  uvScale?: number;         // texture metres per repeat, default 2
}
export interface BoxPrim extends PrimBase { kind: 'box'; min: Vec3T; max: Vec3T }
export interface RampPrim extends PrimBase { kind: 'ramp'; min: Vec3T; max: Vec3T; up: RampDir }   // solid wedge, low edge at min.y
export interface StairsPrim extends PrimBase { kind: 'stairs'; min: Vec3T; max: Vec3T; up: RampDir; steps: number } // visual steps, ramp collider
export interface CylinderPrim extends PrimBase { kind: 'cylinder'; base: Vec3T; radius: number; height: number; sides?: number } // render sides default 16
export interface ObbPrim extends PrimBase { kind: 'obb'; center: Vec3T; half: Vec3T; yawDeg: number }
export type Prim = BoxPrim | RampPrim | StairsPrim | CylinderPrim | ObbPrim;

export interface SpawnDef { pos: Vec3T; yawDeg: number }
export interface PickupSpot { kind: PickupKind; pos: Vec3T }           // floor point; item floats at +PICKUP_FLOAT_HEIGHT
export interface JumpPadDef { pos: Vec3T; radius: number; target: Vec3T; apex: number } // apex: metres above max(pos.y, target.y)
export interface BakeLight { pos: Vec3T; color: number; intensity: number; range: number } // baked into vertex colours (M4)
export interface NavHints {
  spacing?: number;                                                    // default 2.0
  links?: { from: Vec3T; to: Vec3T; kind: 'walk' | 'jump' | 'drop' }[];
  exclude?: { min: Vec3T; max: Vec3T }[];
}
export interface MapDef {
  id: MapId; name: string; description: string; theme: ThemeId;
  bounds: { min: Vec3T; max: Vec3T };   // all geometry inside; grid extent
  killY: number;                        // below → 'void' death
  prims: Prim[];
  spawns: SpawnDef[];                   // ≥ 8 (proto ≥ 4)
  dummySpots?: SpawnDef[];              // debug target dummies (proto)
  pickups: PickupSpot[];
  jumpPads: JumpPadDef[];
  lights: BakeLight[];
  nav?: NavHints;
  recommendedBots: readonly [number, number];
}
```
Jump-pad launch velocity (`sim/jumpPads.ts`, `export function computeLaunch(from: Vector3, to: Vector3, apex: number, g: number, out: Vector3): Vector3`):
`apexY = max(from.y, to.y) + apex; vy = sqrt(2g(apexY − from.y)); T = vy/g + sqrt(2(apexY − to.y)/g); vxz = (to.xz − from.xz)/T`.
Use `apex ≥ 1.5` when the landing is on a platform whose edge is crossed from below.

### 4.13 Match — `config/match.ts`, `sim/match.ts`
```ts
export interface MatchConfig {
  mapId: MapId; botCount: number;          // 0..7 (menu: 1..7; 0 only for debug)
  difficulty: DifficultyId;
  fragLimit: number;                       // 0 = off
  timeLimitMin: number;                    // 0 = off; at least one limit non-zero
  moveSpeed: MoveSpeedId;                  // applies to ALL actors
  seed: number;
  playerKnockbackScale: number;            // from Settings.knockback: full 1, reduced 0.5, off 0
  spectate: boolean;                       // debug/autotest: no player actor
  dummies: number;                         // debug: target dummies at map.dummySpots
}
export const DEFAULT_MATCH: MatchConfig;   // foundry, 4 bots, medium, 15 frags, 10 min, standard, seed 1, 0.5, false, 0
export const FRAG_LIMIT_OPTIONS = [0, 5, 10, 15, 20, 25, 30, 50] as const;
export const TIME_LIMIT_OPTIONS = [0, 3, 5, 10, 15, 20] as const;
export function validateMatchConfig(c: Partial<MatchConfig>): MatchConfig;  // clamps; both limits 0 → fragLimit 15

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
Rules: countdown 3 s (movement and firing frozen, turning allowed) → `playing`. Kill: killer +1 frag; suicide or world death −1 frag, except a `void` death within `VOID_CREDIT_WINDOW` of being damaged by another actor credits that actor. Multi-kill: kills by the same actor within `MULTIKILL_WINDOW` of the previous one. Spree: kills without dying, events at 5/10/15. First blood: first kill of the match by an actor on another actor. Frag limit reached → `ended`. Time limit reached: unique leader → `ended`; tie → `overtime` (sudden death: next frag that breaks the tie ends it; after `OVERTIME_MAX` → draw). `timeWarning` at 300 / 60 / 10 s left (only if the limit is longer than that), `fragsLeft` 3/2/1 for the leader.

### 4.14 Bots — `ai/*`
```ts
// navgraph/NavGraph.ts
export type NavLinkKind = 'walk' | 'jump' | 'drop' | 'pad';
export interface NavNode { readonly id: number; readonly pos: Vector3; readonly links: number[]; pickup: number; spawn: number } // pos = floor point; -1 = none
export interface NavLink { readonly from: number; readonly to: number; readonly kind: NavLinkKind; readonly cost: number; readonly pad: number }
export class NavGraph {
  readonly nodes: NavNode[]; readonly links: NavLink[];
  constructor(nodes: NavNode[], links: NavLink[]);
  nearest(p: Vector3, maxDist?: number): number;           // -1 if none (grid accelerated, prefers nodes with LOS-free vertical)
  findPath(start: number, goal: number, out: number[]): boolean; // out = node ids start..goal
  pathCost(start: number, goal: number): number;           // Infinity if unreachable (cached per query)
}
// navgraph/generate.ts
export function generateNavGraph(map: MapDef, col: CollisionWorld): NavGraph;
// navgraph/astar.ts
export class AStar { constructor(graph: NavGraph); search(start: number, goal: number, out: number[]): number /* cost or -1 */ }

// BotBrain.ts
export type BotState = 'roam' | 'seekItem' | 'engage' | 'chase' | 'retreat' | 'dead';
export interface BotContext { readonly world: World; readonly nav: NavGraph; readonly perception: Perception; readonly paths: PathService; readonly rng: Rng; readonly dt: number }
export interface PathService { request(actor: ActorId, goalNode: number): void; result(actor: ActorId): readonly number[] | null }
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
  request(observer: ActorId, target: ActorId): void;         // queued LOS check
  process(maxChecks: number): void;                          // called by BotManager each tick
  canSee(observer: ActorId, target: ActorId): boolean;       // cached (age ≤ 1/thinkHz)
  lastSeen(observer: ActorId, target: ActorId): { time: number; readonly pos: Vector3 } | null;
  hear(observer: ActorId, pos: Vector3, time: number): void;
}
// BotManager.ts
export class BotManager {
  constructor(world: World, nav: NavGraph, difficulty: DifficultyId, seed: number);
  addBot(actor: Actor): void;
  update(): void;                                   // before world.step(): perception budget, think slices, tick → actor.cmd
  onEvents(events: readonly GameEvent[]): void;     // after world.step()
  debug(): { actor: ActorId; state: BotState; target: ActorId; goal: number; path: readonly number[] }[];
}
```

### 4.15 Settings — `config/settings.ts`
```ts
export interface Settings {
  version: 1;
  dominantHand: Hand;                              // default 'right'
  turnMode: 'snap' | 'smooth';                     // default 'snap'
  snapAngleDeg: 30 | 45 | 60 | 90;                 // default 45
  smoothTurnDegPerSec: number;                     // 60..180, default 120
  moveDirection: 'head' | 'controller';            // default 'controller' (off-hand controller)
  vignette: 'off' | 'low' | 'medium' | 'high';     // default 'medium'
  seated: boolean;                                 // default false
  heightOffset: number;                            // m, -0.5..1.0, default 0
  knockback: 'full' | 'reduced' | 'off';           // default 'reduced'
  reticle: 'dot' | 'dotBeam' | 'off';              // default 'dot'
  autoSwitch: 'never' | 'better' | 'always';       // default 'better' (higher slot than current)
  quality: 'performance' | 'balanced' | 'quality'; // default 'balanced'
  refreshRate: 72 | 90;                            // default 72
  masterVolume: number; sfxVolume: number; announcerVolume: number; ambienceVolume: number; // 0..1; 0.8/1/1/0.5
  subtitles: boolean;                              // default true (announcer text on the announcement panel)
  haptics: number;                                 // 0..1, default 1
  mouseSensitivity: number;                        // default 1
  invertY: boolean;
  showStats: boolean;
}
export const SETTINGS_KEY = 'arenashooter.settings.v1';
export const LAST_MATCH_KEY = 'arenashooter.match.v1';
export interface KeyValueStore { getItem(key: string): string | null; setItem(key: string, value: string): void }
export const DEFAULT_SETTINGS: Settings;
export function validateSettings(raw: unknown): Settings;           // merge onto defaults, clamp, drop unknown keys
export function loadSettings(store: KeyValueStore | null): Settings; // never throws; null store → defaults
export function saveSettings(s: Settings, store: KeyValueStore | null): void;
export function loadLastMatch(store: KeyValueStore | null): MatchConfig;
export function saveLastMatch(c: MatchConfig, store: KeyValueStore | null): void;
```
`App` passes `window.localStorage` (wrapped in try/catch; private mode → null). Settings are saved on every change in the settings menu (debounced 300 ms).

### 4.16 Theme — `render/themes.ts`
```ts
export type TexturePattern = 'plain' | 'panels' | 'grate' | 'hazard' | 'tiles' | 'grid';
export interface MaterialSpec { color: number; roughness: number; metalness: number; emissive?: number; emissiveIntensity?: number; pattern: TexturePattern }
export interface Theme {
  id: ThemeId;
  sky: { top: number; horizon: number; bottom: number; stars: boolean };
  fog: { color: number; near: number; far: number };
  hemi: { sky: number; ground: number; intensity: number };
  sun: { color: number; intensity: number; dir: Vec3T };
  accent: number; secondary: number; padColor: number;
  exposure: number;
  surfaces: Partial<Record<MatSlot, SurfaceKind>>;    // footstep / impact sound per slot
  materials: Record<MatSlot, MaterialSpec>;
}
export const THEMES: Readonly<Record<ThemeId, Theme>>;
```

### 4.17 Audio — `audio/*`
```ts
export type Bus = 'sfx' | 'ui' | 'announcer' | 'ambience';
export interface PlayOptions { pos?: Vector3; follow?: Object3D; volume?: number; rate?: number; priority?: number; bus?: Bus; loop?: boolean }
export type VoiceHandle = number;          // -1 = not played
export class AudioEngine {
  readonly ready: boolean;
  init(): Promise<void>;                   // call from a user gesture; creates/resumes AudioContext, renders sfxBank
  setListenerFromMatrix(m: Matrix4): void; // every frame from camera.matrixWorld
  play(id: SfxId, opts?: PlayOptions): VoiceHandle;
  playBuffer(buf: AudioBuffer, opts?: PlayOptions): VoiceHandle; // announcer clips
  stop(h: VoiceHandle, fadeSec?: number): void;
  setVolumes(s: Settings): void;
  update(dt: number): void;                // follow targets, recycle ended voices
  setPaused(p: boolean): void;             // ducks sfx/ambience during pause
}
```
`SfxId` is the string-literal union exported by `audio/synth/recipes.ts` (list in §10.3).

### 4.18 UI panel — `ui/Panel.ts`
```ts
export interface Widget { id: string; x: number; y: number; w: number; h: number; enabled?: boolean } // canvas px
export interface PointerEvent3D { type: 'hover' | 'press' | 'release' | 'leave'; widget: string | null; hand: Hand | 'mouse' }
export abstract class Panel {
  readonly mesh: Mesh;                     // PlaneGeometry(widthM, widthM * h / w), MeshBasicMaterial(toneMapped false)
  protected readonly ctx: CanvasRenderingContext2D;
  protected widgets: Widget[];
  constructor(opts: { widthPx: number; heightPx: number; widthM: number; maxHz?: number; transparent?: boolean });
  markDirty(): void;
  update(dt: number): void;                // redraw via draw() if dirty and allowed by maxHz; sets texture.needsUpdate
  protected abstract draw(ctx: CanvasRenderingContext2D): void;
  hitTest(uv: Vector2): string | null;     // widget id under uv (uv from raycast, origin bottom-left)
  onPointer(e: PointerEvent3D): void;      // default: hover highlight + markDirty
  dispose(): void;
}
```
Canvas sizes: menus 1024×768 (1.6 m wide at 1.8 m), HUD 512×256 (0.14 m), kill feed 1024×256, announcements 1024×256, wheel 512×512, scoreboard 1024×768. Fonts: `system-ui, sans-serif` (bold for headings) and `ui-monospace, monospace` for numbers; no web fonts. Texture: `colorSpace = SRGBColorSpace`, mipmaps on for menus, `anisotropy = 4`.

### 4.19 Debug hook — `debug/debugHook.ts`
`scripts/smoke.mjs` waits for `window.__game.ready === true` and calls `runSmoke()` if present.
```ts
export interface SmokeStats {
  map: MapId; simSeconds: number; ticks: number; msPerSimSecond: number;
  frags: number; kills: number; deaths: number; eventCounts: Record<string, number>;
  nan: boolean; drawCalls: number; triangles: number; programs: number; geometries: number; textures: number;
  errors: string[];
}
export interface DebugSnapshot {
  appState: 'boot' | 'menu' | 'loading' | 'match' | 'results'; paused: boolean;
  match: { map: MapId; phase: MatchPhase; time: number } | null;
  actors: { id: ActorId; name: string; kind: ActorKind; alive: boolean; pos: Vec3T; health: number; armor: number; frags: number; weapon: WeaponId }[];
  fps: number; drawCalls: number; triangles: number;
}
export interface GameDebugApi {
  ready: boolean; version: string;
  getState(): DebugSnapshot;
  startMatch(cfg?: Partial<MatchConfig>): Promise<void>;     // builds the map; the countdown runs as normal (use step() to fast-forward)
  endMatch(): void;
  step(seconds: number): void;                               // synchronous sim fast-forward incl. bots, no rendering
  renderFrame(): void;                                       // one desktop render now (updates stats)
  setPaused(paused: boolean): void;
  setPlayerCommand(cmd: Partial<Pick<ActorCommand, 'moveForward' | 'moveRight' | 'fireHeld' | 'jumpHeld'>> & { aimAt?: Vec3T }): void; // scripted player input
  runSmoke(opts?: { map?: MapId; bots?: number; seconds?: number }): Promise<SmokeStats>;
  recentEvents(n?: number): GameEvent[];                     // ring buffer of the last 512 events
  give(weapon: WeaponId): void; setGod(on: boolean): void; teleport(x: number, y: number, z: number): void;
}
declare global { interface Window { __game?: GameDebugApi } }
```
URL parameters (`debug/params.ts`): `autotest=1` (mute, skip menu, start match with `spectate` unless `player=1`, seed 1), `map=<MapId>`, `bots=<n>`, `difficulty=<id>`, `seed=<n>`, `dummies=<n>`, `mute=1`, `stats=1`, `nav=1` (draw nav graph), `god=1`, `debug=1` (shows proto map in menu, enables DebugDraw toggles).

`runSmoke` behaviour: M1–M2: proto map, player present, 1 dummy, scripted aim at the dummy and fire for 6 s → `kills ≥ 1`. M3+: `map` (default `foundry`), `bots` (default 3), `seconds` (default 90), spectate → `frags ≥ 1`. Always renders 3 frames at the end to fill draw-call stats.

---

## 5. Game loop and data flow

```
requestAnimationFrame (renderer.setAnimationLoop; XR or desktop)
 │
 ├─ 1. input:   XRInput.sample(frame) | DesktopInput.sample()      → InputActions (tracking space)
 ├─ 2. ui:      UiManager.update(actions)  (pointer rays, menu clicks, wheel/scoreboard visibility)
 ├─ 3. command: PlayerCommandBuilder.accumulate(actions)
 ├─ 4. sim (only in state 'match' and not paused):
 │      stepper.advance(frameDt) → n ticks (0..4):
 │        for each tick:
 │          builder.writeTo(player.cmd)
 │          botManager.update()                 → bot cmds
 │          world.step()
 │          world.drainEvents(tickEvents) → bus.emit(e) for each; botManager.onEvents(tickEvents)
 │      alpha = stepper.alpha
 ├─ 5. views:   rig.followActor(player, alpha, frameDt); botViews/pickupViews/padViews/projectileViews.sync(world, alpha);
 │              viewmodel.update(); reticle.update(); fx.update(frameDt); particles.update(frameDt)
 ├─ 6. hud/ui:  hud, killFeed, announcements, hitIndicators .update(frameDt) (throttled canvas redraws)
 ├─ 7. audio:   audio.setListenerFromMatrix(camera.matrixWorld); gameAudio.update(); audio.update(frameDt)
 └─ 8. render:  renderer.render(scene, camera)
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
- **Event consumers** subscribe to the `EventBus` owned by `GameSession`: `FxDirector`, `GameAudio`, `Announcer`, `KillFeed`, `Hud`, `HitIndicators`, `Viewmodel` (recoil/reload), `BotViews` (hit flash), `haptics`. They must tolerate several ticks of events arriving in one frame.
- **Interpolation**: render state = `lerp(prev, curr, alpha)` for actor positions, rig origin/yaw (§6.3) and projectiles. Effects are spawned at event positions (no interpolation). The display lags the sim by ≤ 1 tick (16.7 ms); head and controllers are never delayed (they are tracking-space children of the rig).
- **Pause**: no ticks; rendering, UI and audio continue (an XR app must keep submitting frames).
- **Headless**: `GameSession.stepSim(n)` runs steps 4's inner loop n times without rendering; used by `__game.step()` and Vitest integration tests (which construct `World` + `BotManager` directly, without `GameSession`).

### 5.1 App state machine (`app/App.ts`)
```
boot ──(textures, SFX bank, lobby, precompile)──► menu
menu ──Start──► loading ──(colliders, world, nav graph, level view, bots, precompile; fader black)──► match
match ──pause (Y / Esc / session blur)──► match[paused] ──resume──► match | ──quit──► menu | ──restart──► loading
match ──matchEnd event──► results (world frozen, still rendered) ──Rematch──► loading (same config, seed+1) | ──Menu──► menu
```
Leaving a match calls `GameSession.dispose()`: dispose geometries, materials owned by the session, textures, unsubscribe the bus. `renderer.info.memory` must return to the pre-match baseline (smoke-tested).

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
- Standing: eye height is the real head height. Seated: `Settings.seated = true` shows a "Calibrate height" button that sets `heightOffset = 1.65 − currentHeadY` (clamped to −0.5..1.0). The hit capsule follows the tracked eye height (`PLAYER_EYE_MIN..MAX`), so physically ducking makes the player harder to hit; the movement hull stays 1.7 m (maps keep ≥ 2.4 m clearance where walkable).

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

Render side, `PlayerRig.followActor(actor, alpha, dt)`: `root.position = lerp(prevRigOrigin, rigOrigin, alpha)`, `root.rotation.y = lerpAngle(prevRigYaw, rigYaw, alpha)`; **vertical smoothing**: when grounded and the per-frame rig height change is < 0.6 m (steps, ramps), smooth `root.position.y` with a critically damped spring (time constant 0.06 s); snap when airborne or for larger jumps. In menus `PlayerRig.setFree(pos, yaw)` plus `applyFreeTurn(delta)` (no sim).

### 6.4 Turning and locomotion input (`xr/XRInput.ts`, `input/stick.ts`)
- Deadzone 0.15 radial, rescaled to 0..1.
- Snap turn: dominant stick x ≥ 0.7 inside ±45° of the x-axis fires one snap of `snapAngleDeg` (right stick right = turn right = negative yaw); re-arm when |x| < 0.3. Smooth turn: `turnDelta = −x · smoothTurnDegPerSec · dt` (deadzone 0.2).
- Weapon cycle: dominant stick flick ≥ 0.75 inside ±35° of the y-axis: up = next, down = previous; re-arm < 0.3. Disabled while the wheel is open (the stick drives the wheel).
- Locomotion: off-hand stick; `moveBasisYaw` = yaw of the head (`'head'`) or of the off-hand controller ray (`'controller'`). The sim's world wish direction is `forward(rigYaw + moveBasisYaw) · y + right(…) · x`.
- No acceleration curves beyond the movement constants; no head bob, no camera shake, no FOV change in VR.

### 6.5 Controller mapping (Quest Touch Plus, xr-standard gamepad: buttons 0 trigger, 1 squeeze, 3 stick press, 4 A/X, 5 B/Y; axes 2/3 stick)
| Action | Right-handed (default) | Left-handed (mirrored) | Desktop |
|---|---|---|---|
| Move | left stick | right stick | W A S D |
| Turn (snap / smooth) | right stick x | left stick x | mouse x |
| Look up/down | head | head | mouse y |
| Next / previous weapon | right stick flick up / down | left stick flick up / down | mouse wheel |
| Fire | right trigger | left trigger | left mouse |
| Jump | A | X | Space |
| Weapon wheel (hold, select with stick, release confirms) | B | Y | — (keys 1–5) |
| Quick-switch to last weapon | right grip | left grip | Q |
| Reload | left grip | right grip | R |
| Scoreboard (hold) | X | A | Tab |
| Pause menu | Y | B | Esc |
| Respawn when dead | fire | fire | left mouse |
| Menu pointer select | trigger of the pointing hand | same | left mouse (cursor) |
The left controller's ≡ button and the Meta button are reserved by the system and never used.

### 6.6 Weapon holding and aiming
- The Viewmodel is parented to the **dominant controller's target-ray space** (`getController`), offset so its grip sits in the hand (start: `position (0, −0.035, 0.07)`, tuned in M4). This guarantees the barrel is exactly the gameplay aim ray (`InputActions.aim` = target ray origin and −Z).
- Hitscan rays start at the aim origin; tracers are drawn from the visual muzzle point. Projectiles spawn at `aimOrigin + aimDir·0.25`; if that point is inside geometry, they spawn at the aim origin.
- Reticle: dot on the first surface/actor hit along the aim ray (`CollisionWorld.traceRay` + actor capsules once per frame), constant angular size (0.3°), red over enemies. `dotBeam` adds a thin fading beam from the muzzle.
- Haptics: firing (`WeaponDef.haptic`, dominant hand), taking damage (both hands, intensity ∝ damage), pickups (off-hand, 0.2/30 ms), UI hover (0.1/10 ms) — all scaled by `Settings.haptics`.
- Desktop: viewmodel attached to the camera at `(0.18, −0.16, −0.35)`; aim = camera forward.

### 6.7 Menus and HUD placement
- **Menus**: world-space panels 1.8 m in front of the head at eye height −0.1 m, placed when the screen opens and re-placed on "recenter". Laser pointer from either controller; the hand whose trigger was pulled last becomes the active pointer. Ray-vs-panel via `Raycaster` against the panel meshes of the active screen only.
- **Wrist HUD** on the off-hand grip, inner side of the wrist, tilted toward the face; it brightens and scales 1 → 1.4 when the user looks at it (head forward · panel normal < −0.8).
- **On-gun display**: ammo (mag / reserve) or rail charge bar on the viewmodel.
- **Announcements + kill feed**: world-locked near-field panels at 2.0 m, head height −0.15 m; they lazily follow the head yaw (re-centre over 0.4 s when the yaw difference exceeds 35°). Kill feed above the announcement panel.
- **Scoreboard** (hold): appears 1.5 m in front of the head, world-locked while held.
- **Weapon wheel**: 0.25 m panel in front of the dominant controller, facing the head.
- **Damage indicators**: head-locked ring of 8 arc segments at 1.0 m, visible only briefly (fade 0.6 s). Only transient feedback is head-locked; nothing persistent.

### 6.8 Comfort vignette (`xr/Vignette.ts`)
- A head-locked quad (child of the camera, z = −0.2 m, 1.0 × 1.0 m, `depthTest: false`, `renderOrder: 999`, transparent) with a radial `ShaderMaterial`: `alpha = smoothstep(inner, inner + 0.25, r) · strength`, tint colour uniform (black; red pulse for damage).
- Target strength = `clamp(horizontalSpeed / moveSpeed · 0.6 + |turnRate| / 3 · 0.6 + (airborne ? 0.3 : 0), 0, 1) × levelMax` with `levelMax` low 0.35 / medium 0.55 / high 0.75; attack 0.08 s, release 0.25 s. Snap turns add a 0.12 s pulse. `off` keeps only damage flashes. Hidden (`visible = false`) when strength < 0.01.
- Pure function `export function vignetteTarget(speed: number, moveSpeed: number, turnRate: number, airborne: boolean, level: Settings['vignette']): number` (unit-tested).

### 6.9 Fader, session lifecycle, desktop parity
- `xr/Fader.ts`: same quad technique, full opacity colour fade (black or dark red). Used for: loading (fade to black, build, fade in), respawn (0.15 s out / 0.25 s in), death (to dark red 50 % over 1 s; the camera never moves on death), pause dim (40 %).
- **Session start**: apply refresh rate and foveation, place menu panels in front of the head, switch PlayerRig from desktop mode (camera reset to tracking control), resume `AudioContext`. **Session end**: pause the match, restore desktop camera (position (0, 1.6, 0), pitch 0), show the DOM overlay ("Resume in VR" / "Continue on desktop"). **`session.visibilityState !== 'visible'`** (system menu): pause and duck audio; resume needs an explicit "Resume" click.
- **Desktop parity**: the same App, menus (3D panels, mouse ray with the cursor unlocked), HUD (panels attached to the camera in desktop mode), sim and bots. Pointer lock on click in a match; losing pointer lock opens the pause menu. Screen shake only on desktop (never in XR). The DOM overlay is limited to: Enter VR (if `navigator.xr.isSessionSupported('immersive-vr')`), Play on desktop, error messages.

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

Feel defaults (`MOVE_SPEED.standard = 5.0 m/s`): full speed within ~2 ticks, stop within ~0.1 s (short acceleration ramps are more comfortable than inertia in VR), jump 0.81 m, gravity 18 m/s² (snappy, short airtime). Quake-speed (≈ 8 m/s) is intentionally not offered; `fast` (6.5 m/s) is for experienced VR players. **No fall damage.** Falling below `killY` kills with cause `'void'`.

### 7.3 Jump pads, knockback, splash
- Pad trigger: cylinder `radius` × 0.6 m above the pad top; grounded or falling actors entering it get `vel = launch` (precomputed with `computeLaunch`), `padLockUntil = time + PAD_AIR_LOCK`, `padCooldownUntil = time + PAD_RETRIGGER`, `takeoffSpeed = |launch.xz|`; emit `jumpPad`. Air control stays enabled (small corrections).
- **Splash** (`projectiles.ts`): on impact, for each living actor: `dist` = distance from the explosion point to the actor's capsule segment, minus `HIT_RADIUS`, clamped ≥ 0; if `dist < splashRadius` and `traceRay(explosion + normal·0.05 → actor hull centre)` is clear: `dmg = splashDamage · (1 − dist/splashRadius)`; direct-hit victim takes `damage` instead and no splash. Knockback direction = `normalize(hullCentre − explosion + (0, 0.3, 0))`, magnitude `knockback · dmg / 100`. Self-damage scaled by `selfDamageScale` (rocket jumping works with `knockback: 'full'`; the player's knockback is scaled by settings, bots always full).
- **Projectiles**: per tick, swept from `pos` to `pos + vel·dt`: world via `traceBox(half = radius)`, actors via `rayCapsule(…, HIT_RADIUS + radius)` excluding the owner during the first 0.1 s; nearest hit wins. Lifetime expiry explodes rockets in place and silently removes plasma.

---

## 8. Bot AI

The detailed design is owned by the senior AI task (M3); this section fixes the structure, budgets and numbers.

### 8.1 Navigation graph (`ai/navgraph/generate.ts`)
1. **Walkable surfaces**: top faces of box / cylinder / obb prims and ramp/stairs slopes with `normal.y ≥ MIN_WALK_NORMAL_Y`, excluding `nav.exclude` boxes and `visible: false` clip brushes.
2. **Sampling**: grid with `nav.spacing` (2.0 m) per surface, inset 0.4 m from edges; drop a sample to the floor via `traceBox` down; keep if the standing hull fits (`!testBox`) and the floor is walkable. Merge samples closer than 0.8 m. Add one node at every pickup spot, spawn point, pad centre and pad target (flags `pickup` / `spawn`).
3. **Links** between nodes within 1.5 × spacing horizontally:
   - `walk`: |Δy| ≤ STEP_HEIGHT or along a ramp: hull trace along the segment at +STEP_HEIGHT, plus ground probes every 0.5 m (no gaps, no drop > STEP_HEIGHT). Bidirectional.
   - `drop`: one-way down, Δy ≤ 8 m, horizontal ≤ 3 m, clear arc (trace out horizontally, then down).
   - `jump`: one-way up to 0.75 m Δy and ≤ 2.5 m gap, verified by simulating `moveActor` with a jump command (headless, ≤ 60 ticks).
   - `pad`: from the pad node to the node nearest the pad target (verify by simulating the launch).
   - `nav.links` hints are added as given (validated the same way; failures are logged, not fatal).
4. **Costs**: walk = distance; jump = distance + 1; drop = 0.8 · distance + 0.5; pad = horizontal distance + 1.
5. Target 150–400 nodes per arena; generation ≤ 150 ms on Quest (measured in M5). A unit test asserts that all spawn and pickup nodes of every map lie in one strongly connected component.

### 8.2 A* (`astar.ts`)
Binary heap over node ids; `Float64Array` g-scores, `Int32Array` parents, `Uint32Array` visit stamps (no clearing between searches); Euclidean heuristic; `ASTAR_MAX_EXPANSIONS` cap (returns −1). `PathService` queues requests and runs at most `MAX_PATHS_PER_TICK` searches per tick.

### 8.3 Scheduling and perception
- `BotManager.update()` per tick: `perception.process(MAX_LOS_CHECKS_PER_TICK)`; run `think()` for at most `MAX_THINKS_PER_TICK` bots whose `nextThink ≤ time` (staggered start offsets, interval `1/thinkHz`); then `tick()` for every bot (cheap: steering, aim, fire).
- LOS: `traceRay(observer eye → target chest (pos + 1.2))` plus a second ray to the head if the first fails. Visibility requires distance ≤ `visionRange` and angle to the view direction ≤ `fovDeg/2` (targets that damaged the bot in the last 2 s are always "known").
- Hearing: `fire`, `projectileHit`, `footstep` and `jumpPad` events within `hearingRange` set an investigate position (no LOS needed).
- Memory: last seen position/time per target; forgotten after `memoryTime`.

### 8.4 Brain states
| State | Enter when | Behaviour |
|---|---|---|
| `roam` | nothing better | walk to a random distant node or the best low-value item |
| `seekItem` | best goal score ≥ 0.35 | path to the item; abort if taken (and not tracking timers) |
| `engage` | target visible & reaction delay elapsed | strafe / range keeping, aim, fire; may divert to items within 6 m |
| `chase` | target lost < `memoryTime` ago or heard | path to last known / heard position, then `roam` |
| `retreat` | health < `retreatHealth` and enemy visible and a health/armor goal exists | path to it while shooting back |
| `dead` | death | idle until respawn (bots respawn automatically after `BOT_RESPAWN_DELAY`) |
Target selection: visible enemies scored by `1/distance + recently damaged me + low health`, switch with hysteresis 0.5 s. Bots target the player and each other equally (free-for-all).

### 8.5 Aim, combat, steering
- **Aim** (`aim.ts`): desired point = target chest + lead (`targetVel · (dist / projectileSpeed) · leadAccuracy` for projectiles); splash weapons with `splashAimAtFeet` aim at the target's feet when the target is grounded. Error = angular offset (yaw, pitch) following an Ornstein-Uhlenbeck process (θ = 2/s) with σ = `aimErrorDeg · (1 + aimMovingPenalty · targetLateralSpeed) · settle`, where `settle` decays from 1 to 0.35 over `aimSettleTime` while tracking the same target and jumps back to 1 on target switch (+50 % after taking damage). The aim direction rotates toward (desired + error) limited by `aimTurnSpeedDeg` and smoothed with time constant `aimSmoothing`.
- **Fire decision**: target visible, reaction elapsed, weapon ready, distance within `[minRange·0.5, maxRange·1.2]`, angle between aim and desired < `fireConeDeg` (rail: × 0.5; splash weapons: × 2). Bots reload when the mag is empty, or when no target is seen and mag < 50 %.
- **Weapon choice** (`combat.ts`): `score = preference · rangeScore(dist) · (hasAmmo ? 1 : 0) · (rocket && dist < minRange ? 0 : 1)`; `rangeScore` is 1 at `idealRange`, linear to 0.2 at `minRange·0.5` and `maxRange`, 0 beyond `maxRange·1.3`. Noise `± (1 − weaponChoiceSkill) · 0.3`. Switch only if > 25 % better and ≥ 1.5 s since the last switch.
- **Strafing**: lateral direction perpendicular to the target, flips every `U(strafeMin, strafeMax)` s, magnitude `strafeSkill`; range keeping (approach if dist > 1.3·ideal, back off if < 0.7·ideal); random jumps with `jumpDodgeChance` per second while engaged.
- **Steering** (`steering.ts`): follow path nodes, skip ahead when the hull trace to node i+2 is clear (checked at think rate); arrive radius 0.6 m; **ledge safety**: before moving/strafing in a direction, probe ground 1.0 m ahead (trace down 3 m); unsafe directions are zeroed unless the current link is a `drop`/`pad`. Stuck: no progress 0.5 m in 1.0 s → jump; 2.0 s → repath from the nearest node; 4.0 s → new goal.
- **Goals** (`goals.ts`): `score = def.botValue · need · awareness / (1 + pathCost / 15)`; need: health `(cap − hp)/cap`, mega `0.6 + (200 − hp)/200`, armor `(200 − armor)/200`, weapon 1 if not owned / 0.2 if owned with < 50 % ammo / else 0, ammo `1 − ammo/max` (0.1 if weapon not owned). With `tracksItemTimers` a pickup that respawns before the bot can arrive is treated as available.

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
}
export const DIFFICULTY: Readonly<Record<DifficultyId, DifficultyProfile>>;
```
| field | easy | medium | hard | nightmare |
|---|---|---|---|---|
| reactionTime (s, ±20 % jitter) | 0.75 | 0.45 | 0.28 | 0.15 |
| aimErrorDeg (σ) | 6.0 | 3.5 | 2.0 | 1.0 |
| aimMovingPenalty (per m/s) | 0.25 | 0.16 | 0.10 | 0.05 |
| aimTurnSpeedDeg (/s) | 160 | 260 | 420 | 640 |
| aimSmoothing (s) | 0.22 | 0.14 | 0.09 | 0.05 |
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
`aggression` scales chase duration, willingness to push into a target's range and item-vs-fight priority. Easy bots with `itemAwareness 0.3` only consider health and weapons within 25 m path distance. Bots never cheat (no wallhacks, same weapons/damage as the player). Bot names/colours: `config/botNames.ts` — Rivet `0xff9f3a`, Gloam `0x9a6bff`, Sable `0x34d6c4`, Torque `0xffd23a`, Nyx-9 `0xff5fb7`, Halcyon `0x5ab8ff`, Brakk `0x7be05a`, Ember `0xff5a4a`; the player is `0xe8f4ff`.

---

## 9. Rendering and art direction

### 9.1 Look
"Clean stylised industrial sci-fi": large readable shapes, dark low-saturation bases, **strong emissive trims** in each arena's accent colour, crisp silhouettes against fogged backgrounds. PBR-ish via `MeshStandardMaterial` with procedural textures; light comes from hemisphere + one directional light + baked vertex colour pools (M4) — no realtime shadows; contact darkness comes from baked AO.
- **Procedural textures** (`render/textures.ts`, 512² CanvasTextures, mipmapped, anisotropy 4): `panels` (panel seams, bevel highlights, bolts), `grate` (diagonal mesh, alpha-free — dark gaps painted), `hazard` (diagonal stripes), `tiles`, `grid` (greybox, 1 m lines), `noise` (fireball/smoke), `glow` (radial sprite). Albedo textures stay mid-grey and are tinted by `MaterialSpec.color`.
- **Geometry builder** (`maps/builders/geometry.ts`): per prim: positions, normals, world-space box-projected UVs (`uvScale` metres per repeat), vertex colours (1.0 until baked). Faces are subdivided to ≤ 2 m cells (≤ 1 m when `bake` is on) so vertex lighting has resolution. Faces whose centre lies inside another solid brush are dropped (hidden-face culling). `edgeGlow` adds 0.05 m emissive strips along top outer edges (into the `trim` slot). Each pickup spot gets a small pedestal (0.9 m disc, 0.08 m high, `metal` + `accent` ring) — authors don't place them. Output: `Map<MatSlot, BufferGeometry>`.
- **Bake** (`maps/builders/bake.ts`, balanced/quality): vertex colour = `AO × (1 + Σ local lights)`, clamped to 2.5. AO: 6 short rays (1.5 m) over the hemisphere via `CollisionWorld.traceRay`, `ao = 1 − 0.55·hits/6`. Local light: `max(0, n·l) · intensity · (1 − (d/range)²)²`, tinted. Budget ≤ 800 ms per map on Quest (else lower the subdivision).
- **Sky** (`render/Sky.ts`): inside-out sphere (radius 120, 24×12 segments) with a gradient ShaderMaterial (`depthWrite: false`, rendered first); `stars` adds hash-based stars in the fragment shader.
- **Materials per slot**: `floor` (panels/tiles), `grate`, `wall` (panels), `metal` (plain, metalness 0.6), `dark` (near-black structure), `trim` (`MeshBasicMaterial`, accent colour, the "glow"), `accent` (secondary emissive), `hazard`, `pad` (animated pad shader, in JumpPadViews).
- **Bots** (`render/BotViews.ts`): segmented humanoid robots (~1.75 m) from boxes/cylinders: pelvis+torso, head with emissive visor, 2 arms, 2 legs; each part type is one `InstancedMesh` shared by all bots (instance colour = identity colour on stripes; dark gunmetal base). Procedural animation: legs swing with speed, torso yaws to the movement direction, head and weapon arm follow the aim pitch/yaw. Held weapon: 5 `InstancedMesh`es (low-poly weapon models). Hit flash: instance colour → white for 80 ms. Death: hide instances, FxDirector spawns a spark/debris burst in the bot colour.
- **Weapons** (`render/viewmodels/weaponModels.ts`): each has a distinct silhouette and its identity colour (§4.8): Pulse Rifle — long rectangular body, top rail, cyan coils; Breacher — chunky twin-barrel block, amber accents, pump slide animates on cooldown; Ion — bulbous canister with 3 prongs, violet glowing core; Hammerhead — wide tube with box magazine, red bands; Lancer — long slim twin rails, green coils filling with the cooldown. Viewmodel ≤ 4 k tris; pickup and bot-held versions are simplified (≤ 600 tris).
- **Effects** (`render/effects/*`):
  - `Particles`: one additive and one alpha `InstancedMesh` of a quad, billboarded in the vertex shader in view space (correct per eye), per-instance `vec4 posSize` and `vec4 color` attributes updated for the active range only; CPU struct-of-arrays simulation (velocity, gravity, drag, life).
  - Muzzle flash: two crossed quads + star sprite in the weapon colour, 50 ms, random roll/scale; viewmodel emissive boost.
  - Tracers: pulse — short bright streak travelling at 150 m/s; shotgun — 12 faint streaks (40 ms); rail — full-length beam ribbon (camera-facing), fades over 0.7 s, plus up to 60 spiral sparkles; plasma — glowing sphere sprite + velocity-stretched streak.
  - Impacts: 8–12 sparks + small flash (surface-tinted); plasma impact: violet burst; rocket explosion: expanding fireball billboard (noise texture), 24 sparks, 6 smoke puffs (alpha), ground ring flash; in the `quality` preset also the pooled `PointLight` (intensity envelope 0.25 s). Rockets emit smoke puffs every 30 ms + an exhaust sprite.
  - Pickups: floating, rotating hologram-tinted models with an additive halo; health = white/teal cross capsule, mega = large pulsing magenta-white orb, armor = angular plates (shard small yellow, light amber, heavy crimson), ammo = small boxes in weapon colours. When taken: hidden; the pedestal ring dims and refills as the respawn timer runs (M4).
  - Jump pads: emissive disc with animated concentric rings (uniform time) and a faint upward particle stream.
  - Hit feedback: reticle hit marker (X, 120 ms; bigger + red on kill); damage flash = red vignette pulse; damage direction arcs (`ui/HitIndicators.ts`).

### 9.2 Arena rules (all maps)
- Playable footprint ≤ 44 × 44 m, 2–4 vertical levels, every level reachable by ≥ 2 routes, no dead ends deeper than 8 m.
- Ramps ≤ 32° (rise/run ≤ 0.62), stairs visually 0.25 m steps (ramp collider), walkways ≥ 2.5 m wide, clearance ≥ 2.4 m above walkable surfaces.
- Invisible clip brushes (`visible: false`, 1.1 m high) on catwalk edges where falling is not intended; visual railings are thin `collide: false` trim bars.
- 8–10 spawns spread over levels, facing into the arena, ≥ 6 m from power items (mega, heavy armor), not within 8 m line of sight of another spawn.
- Item philosophy: power items (mega, heavy armor, rocket, rail) in exposed, high-value spots, ≥ 25 m path apart, forming a circuit; +25 health in pairs near spawn clusters and route junctions; armor shards in trails of 3–5 along the risky route to a power item; ammo next to its weapon plus one extra elsewhere; shotgun and plasma in tighter areas, rail on a long sightline.
- 2–4 jump pads per arena with flat landing zones ≥ 3 × 3 m.
- Prefer 180° rotational symmetry (`rotate180()` helper) for fairness; deliberate asymmetry only for item variety.
- `maps/validate.ts` checks (unit-tested for every map): spawns and dummy spots free and grounded (≤ 0.2 m), pickups grounded (≤ 1.0 m), pads land within 1.0 m of their target (simulated with `moveActor`), all prims inside `bounds`, `killY < bounds.min.y`, ≥ 8 spawns. Nav connectivity (§8.1) is checked per map in `tests/ai/navgraph.test.ts`.

### 9.3 Arena 1 — SLAGWORKS (`foundry`, theme `foundry`)
Enclosed smelting hall, 40 × 40 m (x, z ∈ [−20, 20]), walls 12 m, roof at 12 m with emissive skylight strips.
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
- Palette: gunmetal walls `0x2a2d33`, rust-brown floor panels `0x5a3a28`, grate catwalks `0x3a3f46`, accent amber `0xff8a1f`, secondary hot yellow `0xffd27a`, hazard stripes around the pit rim, glowing slag channels (emissive orange) at the pit walls; fog `0x1a120c` 25–70 m; hemi `0xffd2a0`/`0x2a1a10`; sun dim orange from the skylights. Surfaces: floor metal, catwalks grate. Ambience: machine hum, distant clanks, steam hiss.

### 9.4 Arena 2 — CRYO REACTOR (`reactor`, theme `reactor`)
Octagonal reactor chamber, 44 × 44 m (x, z ∈ [−22, 22]), octagonal outer wall (4 boxes + 4 obb corner walls), roof 16 m with ring lights.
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
- Levels: trench −1.5, ground ring 0, mid ring 4, core cap 8. Four ground→mid ramps (one per side, parallel to the wall, 90° rotational pattern). Bridge-ramps from the north and south mid ring rise to the core cap (≈ 20°). Pads: ground east/west → core cap (apex ≥ 1.5); two trench pads on diagonals → mid ring. Trench exits: ramps at the 4 trench corners.
- Items: Mega on the core cap; Heavy Armor in the west trench; Railgun on the north mid ring; Rocket Launcher on the south ground ring; Plasma on the east mid ring; Shotgun in the east trench; Light Armor at the far ends of the mid ring; 6 health; shards along the bridge-ramps.
- Palette: white/light-grey panels `0xc9d2dc` with darker `0x4b5663` structure, accent cyan `0x3ee8ff`, secondary ice blue `0x9fdcff`, core with pulsing cyan bands (emissive, animated via `emissiveIntensity`); fog `0x0b1a24` 30–80 m; hemi `0xd8f0ff`/`0x1a2430`; cool white sun from above. Surfaces: floor metal, trench grate. Ambience: deep reactor drone, coolant hiss, occasional electrical crackle.

### 9.5 Arena 3 — VOID SPIRE (`spire`, theme `spire`)
Floating platforms in open space, starfield sky, no outer walls; `killY = −20`. Footprint 48 × 48 m.
```
   [ISL NW]════bridge══[▣ HA]══bridge════[ISL NE]      ISL corner islands 12×12 at y=0 (centres (±16, 0, ±16))
      ║  ╲                          ╱  ║                ▣ bridge landings 6×6 at y=0 (bridge centres)
      ║   ◇ mid y=3            mid ◇   ║                ◇ mid platforms y=3 on the diagonals (ramps from islands)
   [▣ SG]       ┌────────────┐      [▣ PG]             ■ central spire platform 10×10 at y=6 (RL), pads from each island
      ║         │ ■ SPIRE y=6│         ║                ▲ rail perch 4×4 at y=11 above the centre (pad from the spire)
      ║         │  ▲ y=11 RG │         ║                bridges 2.5 m wide along the square's edges at y=0
   [▣ LA]       └────────────┘      [▣ ..]
      ║   ◇                    ◇   ║
   [ISL SW]════bridge══[▣ MEGA]═bridge════[ISL SE]
```
- Levels: islands/bridges 0, mid platforms 3, spire 6, perch 11. Each island has a pad to the spire (4 pads) — the spire has a pad to the perch; drops back down are free. Falling is the main hazard: knock-offs into the void are credited to the last attacker (`VOID_CREDIT_WINDOW`).
- Items: Mega on the south bridge landing, Heavy Armor on the north landing (pulling players across the void), Rocket Launcher on the spire, Railgun on the perch, Plasma east landing, Shotgun west landing, Light Armor on mid platforms, health on islands (2 per island pair), shards along bridges.
- Palette: graphite platforms `0x24212b`, dark violet structure `0x2e2340`, accent magenta `0xff3ec8`, secondary gold `0xffc857`, `edgeGlow` on all platform edges (silhouettes against the sky), sky violet-to-black gradient with stars; fog `0x120a1e` 40–110 m (keeps the void readable); hemi `0xc8a8ff`/`0x0a0610`; pale gold sun. Surfaces: metal, bridges grate. Ambience: low wind, slow shimmering pad, distant hum. Bots must respect ledge safety (§8.5).

### 9.6 Proto (`proto`, theme `grey`) and lobby
- `proto`: 30 × 30 m greybox (grid texture): floor, 4 walls (4 m), a 2 × 1.5 × 2 m box, a 6 m ramp to a 6 × 6 m platform at 3 m, stairs (8 steps) to a 2 m ledge, a pillar, a 0.4 m and a 0.6 m step (step-up tests), 4 spawns, 2 dummy spots. M2 adds 2 jump pads (one to the platform, one onto a 7 m tower) and one pickup of every kind. Selectable in the menu only with `?debug=1`.
- Lobby (`render/LobbyView.ts`, theme `lobby`): an 8 m round platform with emissive rim, starfield sky, slowly rotating holographic arena minimap; no locomotion (turning only).

---

## 10. Audio

### 10.1 Graph
```
voices (AudioBufferSourceNode → GainNode → PannerNode HRTF | equalpower) ─► sfx bus ┐
UI sounds (non-spatial)                                                     ─► ui bus  ├─► master Gain ─► DynamicsCompressor ─► destination
announcer clips (non-spatial)                                               ─► announcer bus ┘   (master volume)
ambience loops (stereo, slow random gain/filter modulation)                ─► ambience bus ┘
```
- `AudioContext` is created/resumed in the first user gesture (desktop click or Enter VR). The listener is updated every frame from `camera.matrixWorld` (position, forward −Z, up +Y) via `listener.positionX.value` etc.
- **Voice pool**: 24 persistent voices (gain + panner nodes created at init); voices 0–9 use `panningModel 'HRTF'`, 10–23 `'equalpower'`. Allocation: highest priority first into HRTF slots; when full, steal the lowest priority / most distant / oldest voice. Priorities: announcer (separate bus) > own weapon & own damage 90 > explosions 80 > enemy fire 70 > impacts 50 > pickups 40 > jump pads 40 > footsteps 20.
- Distance model `'inverse'`, `refDistance 2`, `rolloffFactor 1.1`, `maxDistance 60`. No occlusion in v1.
- Player's own weapon sound is spatialised at the dominant controller (strong VR presence), others at the event position; footsteps of the player at −12 dB.
- Each play gets `rate` jitter ±4 % and gain jitter ±1.5 dB; frequently repeated sounds have 2–4 rendered variants.

### 10.2 Synthesis (`audio/synth/*`)
- `dsp.ts`: pure functions on `Float32Array` (no WebAudio): oscillators (sine, saw, square, triangle with phase accumulator), seeded white/pink noise, ADSR and exponential envelopes, pitch sweeps, RBJ biquads (lowpass, highpass, bandpass, peaking), one-pole filters, tanh distortion, bit-crush, simple comb/allpass reverb tail, mix/normalise. Unit-testable in Node.
- `recipes.ts`: `export type SfxId = …` and `export const RECIPES: Record<SfxId, { duration: number; variants: number; render(sr: number, rng: Rng, variant: number): Float32Array }>`. Peak normalised to −1 dBFS.
- `sfxBank.ts`: renders all recipes at 44.1 kHz mono into `AudioBuffer`s at boot (target < 300 ms on Quest; time-sliced across frames behind the boot screen).

### 10.3 Sound list (`SfxId`)
`pulse_fire`(3), `shotgun_fire`, `shotgun_pump`, `plasma_fire`(2), `plasma_impact`, `rocket_fire`, `rocket_flight` (loop, ≤ 4 voices), `explosion`(2), `rail_fire`, `rail_charge` (rising whine during cooldown, own weapon only), `rail_ready`, `impact_metal`(3), `impact_energy`, `ricochet`(2), `weapon_switch`, `weapon_raise`, `dry_fire`, `reload_start`, `reload_end`, `footstep_metal`(4), `footstep_grate`(4), `footstep_concrete`(4), `jump`, `land`, `jumppad`, `pickup_health`, `pickup_mega`, `pickup_armor`, `pickup_shard`, `pickup_weapon`, `pickup_ammo`, `item_respawn`, `hit_marker`, `kill_confirm`, `hurt`, `death_bot`, `respawn`, `ui_hover`, `ui_click`, `ui_back`, `countdown_beep`, `match_start`, `match_end`, `ambience_foundry`, `ambience_reactor`, `ambience_spire`, `ambience_lobby` (8–12 s seamless loops, crossfaded at the loop point). Design notes: weapons layer a transient click + body (filtered noise / oscillator sweep) + tail; explosions = low sine thump + noise burst with lowpass sweep + reverb tail; pickups are bright arpeggios (health rising major, armor metallic ping, mega a chord); UI sounds are short sine blips.

### 10.4 Announcer
- Lines (`config/announcer.ts`, `AnnouncerLineId` → text): `three` "Three", `two` "Two", `one` "One", `engage` "Engage!", `first_blood` "First blood", `double_kill` "Double kill", `triple_kill` "Triple kill", `quad_kill` "Quad kill", `massacre` "Massacre", `streak_5` "Killing streak", `streak_10` "Relentless", `streak_15` "Untouchable", `lead_taken` "You have the lead", `lead_tied` "Tied for the lead", `lead_lost` "Lead lost", `frags_3` "Three frags left", `frags_2` "Two frags left", `frags_1` "One frag left", `time_5min` "Five minutes remaining", `time_1min` "One minute remaining", `time_10s` "Ten seconds", `sudden_death` "Sudden death", `victory` "Victory", `defeat` "Defeat", `draw` "Draw", `prepare` "Combat imminent", `respawn_ready` "Ready to respawn".
- Generation (`scripts/gen-announcer.mjs`, run locally, output committed): `espeak-ng -v en-us+m3 -s 145 -p 30 -w tmp.wav "<text>"` → `ffmpeg` filter chain (pitch down ≈ 0.9 via `asetrate`+`aresample`, `highpass=f=90`, `lowpass=f=7500`, light `acompressor`, short `aecho` arena slap, `loudnorm`), encoded to `public/audio/announcer/<id>.ogg` (Ogg Opus, mono, 48 kbps). The script skips existing files unless `--force`; it is the only place that needs espeak-ng/ffmpeg.
- Playback (`audio/Announcer.ts`): fetch + `decodeAudioData` at boot (`import.meta.env.BASE_URL + 'audio/announcer/' + id + '.ogg'`); missing clips fall back to `speechSynthesis` (rate 1.0, pitch 0.6). Triggers: countdown, first blood (global), multi-kills / sprees / lead changes only for the local player, frags left (global), time warnings, sudden death, match end (victory/defeat/draw from the player's view). Queue with priority, drop lines older than 2 s, min gap 0.3 s. Subtitles go to `ui/Announcements.ts` when `Settings.subtitles`.

---

## 11. Testing strategy

### 11.1 Unit tests (Vitest, `tests/**/*.test.ts`, environment `node`)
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
| input | deadzone, snap-turn state machine, flick detection, wheel sectors, PlayerCommandBuilder latching (edges reach exactly one tick, turnDelta summed) |
| settings | validate/merge/clamp, corrupted JSON → defaults, round trip |
| audio dsp | recipes render finite samples, peak ≤ 1, expected lengths; biquad stability |
| vignette | `vignetteTarget` monotonic and level-capped |

### 11.2 Headless smoke test (`npm run smoke`, `scripts/smoke.mjs`)
Builds, serves `dist/` via `vite preview`, opens `/?autotest=1` in headless Chromium (SwiftShader), waits for `__game.ready`, runs `__game.runSmoke()` and fails on any console error or page error. From M1 it also asserts on `SmokeStats` (M1/M2: `kills ≥ 1`; M3+: `frags ≥ 1` on each arena, `nan === false`, `drawCalls ≤ 120`, `triangles ≤ 250000`, `programs ≤ 32`), and (M3+) that `geometries`/`textures` after loading each map twice return to within 10 % of the first load (leak check). FPS in SwiftShader is informational only (printed, never asserted). M4 adds `scripts/screenshots.mjs` (per-arena PNGs from fixed cameras into `test-results/screenshots/`) for visual review.

### 11.3 Manual Quest 3 checklist (per milestone, recorded in the task report)
1. Page loads over HTTPS, Enter VR works, 72 Hz steady (Quest developer HUD / OVR Metrics Tool, or the in-game stats panel), no stutter when firing, exploding or picking up items.
2. Floor height correct standing and seated (after calibration); left-handed mode mirrors everything.
3. Snap and smooth turn feel right; vignette levels visible but not distracting; no camera motion on death/respawn other than fades.
4. Weapon aligned with the controller; reticle on target; haptics on fire/damage.
5. Menus readable at arm's length, pointer precise; HUD readable at a glance; text crisp.
6. Spatial audio direction correct (close eyes, locate a bot); announcer audible.
7. Session blur (Meta button) pauses; resume works; exit VR returns to the desktop overlay.
8. 15-minute match at 7 Nightmare bots without frame drops, heat warnings or memory growth.
Without a headset, the Immersive Web Emulator browser extension can be used for manual desktop checks (not in CI).

---

## 12. Build and deploy

npm scripts (already scaffolded): `dev` (`vite --host`, HTTPS via `@vitejs/plugin-basic-ssl`; `HTTPS=0` for plain HTTP), `build` (`tsc --noEmit && vite build` → `dist/`), `preview`, `typecheck`, `test` (`vitest run`), `smoke`. Added later: `gen:announcer` (`node scripts/gen-announcer.mjs`, M4), `screenshots` (`node scripts/screenshots.mjs`, M4).
- `vite.config.ts` uses `base: './'` (relative asset URLs work on any GitHub Pages path). Runtime asset URLs use `import.meta.env.BASE_URL`.
- **GitHub Pages**: `.github/workflows/deploy.yml` runs typecheck, tests and build on push to `main` (and manual dispatch) and deploys `dist/` with `actions/deploy-pages`. One-time repo setting: Settings → Pages → Source: "GitHub Actions". URL: `https://<owner>.github.io/<repo>/`. HTTPS is provided by Pages (required for WebXR).
- **Local Quest testing**:
  1. Same Wi-Fi: `npm run dev`, open `https://<PC-LAN-IP>:5173` in the Quest Browser, accept the self-signed certificate warning once.
  2. USB (developer mode): `adb reverse tcp:5173 tcp:5173`, then `https://localhost:5173` (or `HTTPS=0 npm run dev` and `http://localhost:5173` — localhost is a secure context).
  3. Remote debugging: `chrome://inspect/#devices` on the PC with the Quest connected via USB (console, performance profiles).
- Definition of done for every task: `npm run typecheck`, `npm test` and `npm run build` pass; for integration tasks also `npm run smoke`.

---

## 13. Risks and mitigations
| Risk | Impact | Mitigation |
|---|---|---|
| No multiview → every draw call twice | GPU/CPU over budget at 90 Hz | Strict merging/instancing budgets (§2.3), smoke-test draw-call assertions, `performance` preset; last resort M5 spike: `WebGPURenderer({ forceWebGL: true, multiview: true })` behind a flag (needs node-material ports of the custom shaders). |
| Fill rate / overdraw (MSAA + standard materials + transparent effects) | GPU frame > 11 ms | Fixed foveation, framebuffer scale presets, Lambert fallback, few large transparent surfaces, particle caps, smoke limited to 64. |
| Shader compile / texture upload hitches | Visible stutter in VR | `compileAsync` + `initTexture` at load with all effects present; no new materials at runtime. |
| GC pauses | Periodic frame drops | Pools, scratch vectors, no closures/arrays in hot loops; allocation profiling in M5. |
| Motion sickness | Players quit | Comfort defaults (snap turn, medium vignette, 5 m/s, short accel, no shake/bob, reduced knockback), comfort speed option, fades instead of camera moves. |
| Custom physics bugs (tunnelling, sticking, edge snags) | Broken feel, bots stuck | Swept traces only, axial bevels, extensive unit tests, stuck recovery, map validation tests. |
| Bot quality / CPU cost | Boring or expensive bots | Time-sliced perception & planning with hard budgets, headless bot-match tests, tuning pass in M5. |
| Canvas UI cost / blurriness | Frame spikes, unreadable text | Dirty flags + max redraw rates, panel sizes sized for Quest pixel density, mipmaps + anisotropy. |
| HRTF CPU cost | Audio glitches | 10 HRTF voices max, voice stealing, equalpower fallback. |
| espeak-ng voice sounds robotic | Weak announcer | Embrace a synthetic "arena AI" voice with processing; `speechSynthesis` fallback; clips replaceable later without code changes. |
| No headset in CI / cloud | VR-only bugs slip through | Desktop parity, shared tracking-space code paths, unit tests for rig math, manual checklist each milestone. |
| API drift (three r187, TypeScript 7, Vite 8) vs. model knowledge | Compile errors, wrong APIs | Pin versions, check `node_modules/three` source / `@types/three` when unsure, `types/webxr-augment.d.ts` for missing XR typings. |
| Quest Browser specifics (frame-rate API, haptics `pulse`, layers) | Feature silently missing | Feature-detect every call; never assume; log capabilities at session start. |
