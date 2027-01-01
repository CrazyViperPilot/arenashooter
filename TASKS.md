# TASKS — ArenaShooter

Milestones: **M1 MVP → M2 Core Gameplay → M3 Bots & Maps → M4 Graphics & Audio → M5 Polish**.

> **Taking over?** Start with `AGENTS.md` (rules, parallel work), then `docs/HANDOFF.md` (status, how to verify, open work, headset checklist).
Read `ARCHITECTURE.md` first; its names, signatures and numbers are binding.

## How tasks work
- **Model tags**: `[Opus-xhigh]` architecture / bot AI / escalations, `[Opus-high]` reviews and concepts, `[Sonnet-high]` / `[Sonnet-med]` main implementation, `[Haiku]` boilerplate and scripts.
- **Waves**: tasks in the same wave own disjoint files and can run in parallel. A wave starts when the previous wave is merged.
- **Owns** = the only files the task may create or edit (plus its listed tests). Everything else is read-only. If a task needs a change in a file it does not own, it must not make it; it writes the request under "Integration notes" in its report, and the milestone's integration task or the coordinator applies it.
- **Stub-first**: some files are created as stubs by an earlier task (exact exported signatures, no-op bodies) so `World.step()` and imports compile; ownership then passes to the task that fills them.
- **Definition of done (every task)**: `npm run typecheck`, `npm test`, `npm run build` pass; new logic has unit tests in `tests/` mirroring `src/`; no `any` outside `debug/`; no allocations in hot paths (ARCHITECTURE §2.4); a short report: what was done, deviations from ARCHITECTURE.md, integration notes, open issues.
- **Integration tasks** additionally run `npm run smoke`.
- **Escalation**: a bug that survives two fix attempts goes to `[Opus-xhigh]` with the failing test, logs and both attempted fixes.
- Do not edit `package.json`, `vite.config.ts`, `tsconfig.json` or `.github/` unless the task says so.

---

## M1 — MVP
Goal: walk around the greybox `proto` map on desktop and in VR (smooth locomotion, snap turn, jump, roomscale), shoot a target dummy with the Pulse Rifle, `?autotest=1` smoke test proves a kill.

### Wave A
- [x] **T1.1 Contracts and core** `[Sonnet-med]`
  - Owns: `src/core/{types,loop,events,pool,rng,math,time}.ts`, `src/config/{constants,weapons,match,settings}.ts`, `src/sim/{ActorCommand,events}.ts`, `src/input/InputActions.ts`, `src/maps/MapDef.ts`, `src/types/webxr-augment.d.ts`, `tests/core/*.test.ts`, `tests/config/settings.test.ts`, `tests/architecture.test.ts`.
  - Do: implement every type and constant exactly as in ARCHITECTURE §4.1–4.4, §4.8 (full `WEAPONS` table with all 5 weapons), §4.11, §4.12, §4.13 (config part), §4.15; `FixedStepper` (§5); `EventBus`; `Rng` (mulberry32: `float()`, `range(a, b)`, `int(n)`, `gaussian()`, `chance(p)`, `pick(arr)`, `fork(salt)`); math helpers; `webxr-augment.d.ts` (`XRSession.updateTargetFrameRate`, `supportedFrameRates`, `GamepadHapticActuator.pulse`) only where `@types/webxr` / lib.dom lack them.
  - `tests/architecture.test.ts`: scans `src/{core,config,sim,ai,maps}/**/*.ts` (excluding `maps/builders/geometry.ts`, `maps/builders/bake.ts`) for forbidden imports (`render/`, `xr/`, `input/`, `ui/`, `audio/`, `app/`, `debug/`) and forbidden globals (`window`, `document`, `localStorage`, `performance`, `Math.random`, `Date.`).
  - Done when: stepper tests (72 Hz and 90 Hz frame sequences give the right tick counts; max steps respected; 0 ≤ alpha < 1), Rng determinism, EventBus typing, settings validate/round-trip/corrupt-JSON tests pass.

### Wave B (parallel)
- [x] **T1.2 Collision** `[Sonnet-high]`
  - Owns: `src/sim/collision/{Brush,trace,CollisionWorld,capsule}.ts`, `src/maps/builders/colliders.ts`, `tests/sim/collision.test.ts`, `tests/sim/capsule.test.ts`.
  - Do: ARCHITECTURE §4.7 and §7.1 — brush builders with axial bevels (box, ramp, 12-sided cylinder, obb), Quake-style box trace, ray trace, `testBox`, uniform XZ grid broadphase with stamp array and DDA for long rays, `rayCapsule`, `closestPointOnSegment`; `buildColliders(map)` (stairs → ramp, clip brushes included, `collide: false` skipped, surface mapping).
  - Done when: tests cover hit fraction/normal for each brush type, start-solid/all-solid, edge/corner cases, ramp normal, grid result == brute force for 500 seeded random box and ray traces, ray-capsule hits/misses/inside; zero allocations inside `traceBox`/`traceRay` (scratch objects only).
- [x] **T1.3 Renderer, XR session, rig (render side), desktop overlay** `[Sonnet-med]`
  - Owns: `src/render/{Renderer,environment}.ts`, `src/xr/{XRSession,PlayerRig,ControllerModels}.ts`, `src/ui/DesktopOverlay.ts`, `src/debug/StatsPanel.ts`.
  - Do: `GameRenderer` (§2.1 context attributes, colour space, tone mapping, resize, `stats()`, `precompile()`), basic hemi + directional light + fog from a theme-like param object; `XRSessionManager` (§6.1, §6.9: support check, enter from user gesture, `local-floor`, optional `layers`, frame rate, foveation, framebuffer scale before session, visibility events, end handling); `PlayerRig` (§6.1–6.3 render side: root/offset groups, `followActor`, vertical smoothing, `setFree`/`applyFreeTurn`, `trackingToWorld`, `trackingDirToWorld`, desktop camera mode with pitch); `ControllerModels` (simple procedural off-hand controller); `DesktopOverlay` (Enter VR if supported, Play on desktop, error text); `StatsPanel` DOM overlay (fps, frame ms, draw calls, triangles).
  - Done when: typecheck passes; a temporary manual check from `main.ts` is NOT required (integration in T1.9). `PlayerRig.trackingToWorld` has a unit test (`tests/xr/playerRig.test.ts`, three objects work in Node).
- [x] **T1.4 Input adapters and command builder** `[Sonnet-med]`
  - Owns: `src/input/{DesktopInput,bindings,stick,wheel}.ts`, `src/xr/{XRInput,haptics}.ts`, `src/app/playerCommand.ts`, `tests/input/*.test.ts`, `tests/app/playerCommand.test.ts`.
  - Do: §4.3, §6.4, §6.5 mapping table incl. left-handed mirroring; `stick.ts` (radial deadzone, `SnapTurnState`, `FlickState`), `wheel.ts` (`wheelSectorFromStick(x, y, count): number`, −1 inside 0.5); `XRInput` (controllers by handedness from `connected` events, head from `getViewerPose`, tracking-space poses, snap/smooth turn per settings, wheel mode suppresses turn/cycle, pointer hand = last trigger pulled, hand-tracking sources ignored); `DesktopInput` (pointer lock, WASD, mouse look → `turnDelta`/`pitchDelta` with sensitivity/invert, keys per table, mouse ray as pointer when unlocked); `haptics.ts`; `PlayerCommandBuilder` (§4.4: latching, first-tick edges, summed turnDelta, suppression).
  - Done when: tests for deadzone, snap-turn re-arm, flick zones, wheel sectors, mirrored mapping (fake gamepad objects), builder latching (an edge in a frame with 0 ticks reaches the next tick exactly once; with 2 ticks only the first).
- [x] **T1.5 Proto map, map helpers, level rendering (greybox)** `[Sonnet-med]`
  - Owns: `src/maps/{helpers,proto,registry,foundry,reactor,spire}.ts`, `src/maps/builders/geometry.ts`, `src/render/{LevelView,materials,textures,themes}.ts`, `tests/maps/geometry.test.ts`.
  - Do: helpers (`box`, `ramp`, `stairs`, `cylinder`, `obb`, `platform(cx, cz, w, d, topY, thickness, mat)`, `rotate180(prims)`, `mirrorX(prims)`, `ring8(...)`); `proto` per ARCHITECTURE §9.6 (M1 part: no pads/pickups yet, 4 spawns, 2 dummy spots); `registry.ts` with all four MapIds; **stub** `foundry.ts` / `reactor.ts` / `spire.ts` = proto clones with their own id/name/theme (replaced in M3); `geometry.ts` (§9.1: per-prim faces with normals, box-projected UVs, vertex colours = 1, ≤ 2 m subdivision, stairs as visual steps, merged per MatSlot; no culling/bake yet); `themes.ts` with `grey` complete and placeholder entries for the other ThemeIds; `textures.ts` with `grid` and `plain`; `materials.ts` (one material per slot per theme, cached); `LevelView` (build/dispose meshes, `matrixAutoUpdate = false`).
  - Done when: geometry test checks vertex/index counts for a box, ramp, stairs and cylinder, normals unit length, total proto triangles < 10 k.

### Wave C
- [x] **T1.6 World, Actor, movement, tracking, minimal match/status/spawns** `[Sonnet-high]`
  - Owns: `src/sim/{World,Actor,movement,tracking,status,spawns,match}.ts`, stubs `src/sim/{weapons,projectiles,pickups,jumpPads}.ts`, `src/maps/validate.ts`, `tests/sim/{movement,tracking,world}.test.ts`, `tests/maps/validate.test.ts`.
  - Do: `Actor` (§4.5), `World` (§4.6, exact step order; `start()` spawns player, bots placeholder none, dummies at `map.dummySpots` when `config.dummies > 0`), `movement.ts` (§7.2 complete: friction, accelerate, jump with buffer/coyote, air clamp, step-slide, ground snap, stuck recovery, footsteps, land/jump events, `followRig` call), `tracking.ts` (§6.3 complete), minimal `match.ts` (createMatchState, countdown → playing, `killActor` with frags/deaths, `kill` event, `standings`; full rules in T3.2), minimal `status.ts` (kill volume, respawn timers incl. player fire-to-respawn and dummy respawn at home), minimal `spawns.ts` (random free spawn, `respawnActor` → `resetLoadout`, `placeRigAtSpawn`, `spawn` event); stubs with exact signatures: `updateWeapon`, `updateProjectiles`, `spawnProjectile`, `updatePickups`, `createPickupStates`, `updateJumpPads`, `createPadStates`, `computeLaunch`; `validate.ts` (spawn/dummy spots free and grounded, prims in bounds, killY).
  - Done when: movement tests from ARCHITECTURE §11.1 (speed ramp, stop time, jump apex, step 0.4/0.6, ramp 30°/50°, stairs ground snap, no strafe-jump gain, stuck recovery), tracking tests (snap pivot, roomscale blocked by wall, >2 m head jump, aim transform), world test (1000 ticks with scripted commands: no NaN, deterministic positions for same seed), `validateMap(proto)` passes.

### Wave D (parallel)
- [x] **T1.7 Pulse Rifle, hitscan, damage** `[Sonnet-med]`
  - Owns: `src/sim/{weapons,hitscan,damage}.ts` (replaces the weapons stub), `tests/sim/{weapons,damage}.test.ts`.
  - Do: weapon state machine for all `WEAPONS` (switch lower/raise, cooldown, magazine/reload, auto-reload, dry fire, auto-switch priority, quick-switch, cycle, select, pulse regen, spawn protection cancel on fire, `fire`/`weaponSwitch`/`reload`/`dryFire`/`weaponReady` events); hitscan (spread with `world.rng`, pellets, range, pierce, world + actor capsules, one `hitscan` event per ray, damage aggregated per victim per shot); projectile weapons call the `spawnProjectile` stub; `damage.ts` §4.10 complete (armor, self scaling, knockback, spawn protection, god, stats, `damage` event, `killActor`).
  - Done when: rate-of-fire, ammo/reload timing, switch timing, auto-switch, pellet count/spread bounds, pierce, armor math, knockback and kill tests pass.
- [x] **T1.8 Actor views, viewmodel, tracers, reticle (greybox)** `[Sonnet-med]`
  - Owns: `src/render/{interp,BotViews,Reticle}.ts`, `src/render/viewmodels/{Viewmodel,weaponModels}.ts`, `src/render/effects/{Beams,FxDirector}.ts`.
  - Do: `interp.ts`; `weaponModels.ts` exports `buildViewmodel(id)`, `buildPickupModel(id)`, `buildBotWeapon(id)` from the start (greybox versions; later tasks import them while T2.5/T4.3 improve them); `BotViews` M1 version (one instanced capsule-robot per non-player actor: body + visor, instance colour, interpolated, hidden when dead, white hit flash on `damage`); (Pulse Rifle greybox, other weapons simple coloured boxes); `Viewmodel` (§6.6 attach to dominant ray / desktop camera, switch lower/raise animation from actor weapon phase, recoil on own `fire`); `Beams` (tracer ribbon pool, 32 entries); `FxDirector` (subscribe to bus: `hitscan` → tracer from visual muzzle for the player / from eye for others + impact flash quad); `Reticle` (dot at first hit along the aim ray, red over actors).
  - Done when: typecheck/build pass; `FxDirector` and `BotViews` expose `sync(world, alpha)` / `update(dt)` / `dispose()`; no per-frame allocations (review).

### Wave E
- [x] **T1.9 App integration and debug hook** `[Sonnet-high]`
  - Owns: `src/main.ts`, `src/app/{App,GameSession}.ts`, `src/debug/{debugHook,params,DebugDraw}.ts`, `scripts/smoke.mjs`.
  - Do: App frame loop exactly as ARCHITECTURE §5 (boot → straight into a proto match in M1; DOM overlay start buttons; Enter VR; pause on pointer-lock loss / session blur); `GameSession` (create colliders, world with `dummies: 2`, level view, bot views, viewmodel, reticle, FxDirector; `stepSim`; `dispose`); `debugHook` (§4.19 — all methods; `runSmoke` M1 behaviour: proto, 1 dummy, scripted aim + fire 6 s, returns stats); `params.ts`; `DebugDraw` (collider wireframes, `?debug=1`); `smoke.mjs`: assert `stats.kills ≥ 1`, `stats.nan === false`, `stats.drawCalls ≤ 120`.
  - Done when: `npm run smoke` passes; on desktop you can walk, jump, climb stairs/ramp, shoot and kill the dummy; Enter VR path compiles and is wired (manual Quest check in review).

### M1 Review & test loop — T1.R `[Opus-high]` (fixes by `[Sonnet-med]`)
- [x] `npm run typecheck && npm test && npm run build && npm run smoke` green.
- [x] Contract review: code matches ARCHITECTURE §4 signatures; deviations either fixed or documented in ARCHITECTURE.md.
- [x] Hot-path allocation review (collision, movement, tracking, views); fix findings.
- [x] Perf check: proto draw calls ≤ 30, triangles ≤ 15 k (from `SmokeStats`).
- [x] Feel check: add `tests/sim/scenario.test.ts` (owned by the review) that drives the player on `proto` into a wall, up the ramp and stairs, and jumps onto the 0.6 m step — positions as expected.
- [ ] Manual Quest checklist items 1–4 (ARCHITECTURE §11.3) if a headset is available; otherwise list them as pending for the user. **Pending — no headset; listed in Playtest notes (2026-12-19).**
- [x] Record playtest notes and follow-ups at the end of this file.

---

## M2 — Core Gameplay
Goal: all 5 weapons, damage/health/armor, pickups with respawn timers, jump pads, HUD basics, weapon wheel, comfort basics — playable on an extended `proto`.

### Wave A (parallel)
- [x] **T2.1 All weapons: projectiles and splash** `[Sonnet-high]`
  - Owns: `src/sim/{weapons,hitscan,projectiles}.ts`, `src/config/weapons.ts`, `tests/sim/{weapons,projectiles}.test.ts`.
  - Do: projectile pool (`spawnProjectile`, `updateProjectiles`: swept world `traceBox(radius)`, actor `rayCapsule`, owner grace 0.1 s, lifetime), rocket and plasma impact + splash (§7.3: falloff, LOS check, self scaling, knockback with +0.3 up bias), `projectileFired` / `projectileHit` events; shotgun and rail specifics verified (12 pellets, pierce, rail `weaponReady`).
  - Done when: rocket travel time, splash falloff, splash blocked by wall, self-damage ×0.5 and rocket-jump height (full knockback ≥ 1.5 m extra apex), plasma rate/damage tests pass.
- [x] **T2.2 Damage, armor, pickups, status** `[Sonnet-med]`
  - Owns: `src/sim/{damage,pickups,status}.ts`, `src/config/pickups.ts`, `tests/sim/{damage,pickups,status}.test.ts`.
  - Do: `PICKUPS` table (§4.9), `createPickupStates`, `updatePickups` (touch radius vs capsule segment, give rules, caps, `pickup`/`pickupRespawn` events, initial delays), overcap decay, pulse regen, spawn protection, kill volume and `void` credit hook (`lastAttacker` within `VOID_CREDIT_WINDOW`).
  - Done when: all give-rule/cap/timer/decay tests pass; mega initial delay 20 s verified.
- [x] **T2.3 Jump pads, movement feel, proto extension** `[Sonnet-med]`
  - Owns: `src/sim/{jumpPads,movement}.ts`, `src/maps/{proto,validate}.ts`, `tests/sim/jumppads.test.ts`, `tests/maps/validate.test.ts`.
  - Do: `computeLaunch`, `createPadStates`, `updateJumpPads` (§7.3), knockback interplay with `takeoffSpeed`, landing event tuning; proto: 2 pads (to the 3 m platform and onto a new 7 m tower), one pickup of every kind, 6 spawns; extend `validateMap` with pickups-grounded and simulated pad-landing checks (ARCHITECTURE §9.2).
  - Done when: analytic launch hits target within 0.1 m, simulated actor lands within 1.0 m for both proto pads, `validateMap(proto)` passes.
- [x] **T2.4 Projectile, pickup, pad views and effects** `[Sonnet-med]`
  - Owns: `src/render/{ProjectileViews,PickupViews,JumpPadViews}.ts`, `src/render/effects/{Particles,MuzzleFlash,Beams,FxDirector}.ts`.
  - Do: §9.1 effects at greybox fidelity: instanced rockets/plasma (interpolated), rocket smoke emission, particle systems (additive 512 / alpha 64, view-space billboards, active-range uploads), muzzle flashes, rail beam, shotgun streaks, impacts, explosions (fireball + sparks + smoke), pickup holograms (instanced per kind, bob/spin, hidden while unavailable), pad discs with animated rings.
  - Done when: all systems pooled and preallocated; a debug key (`?debug=1`, key `F`) spawns every effect once for visual checks; draw calls added ≤ 25.
- [x] **T2.5 Viewmodels for all weapons** `[Sonnet-med]`
  - Owns: `src/render/viewmodels/{Viewmodel,weaponModels}.ts`.
  - Do: 5 distinct procedural viewmodels (§9.1 silhouettes, identity colours, ≤ 4 k tris each), simplified pickup/bot LOD builders (≤ 600 tris), switch/recoil/reload animations, Breacher pump on cooldown, Lancer charge bar, on-gun ammo display (CanvasTexture 128×64, redraw only on change).
  - Done when: the three builders keep their T1.8 signatures; triangle counts asserted in `tests/render/weaponModels.test.ts`.
- [x] **T2.6 HUD, weapon wheel, hit indicators, panel base** `[Sonnet-med]`
  - Owns: `src/ui/{Panel,widgets,theme,Hud,WeaponWheel,HitIndicators}.ts`, `src/render/Reticle.ts`.
  - Do: `Panel` base (§4.18), widgets, UI theme; wrist HUD (§6.7: health/armor bars + numbers, ammo, frags/rank placeholder, timer; look-to-expand; desktop mode attached to camera); weapon wheel (5 sectors per `WEAPON_ORDER`, owned/ammo state, highlight from `wheelStick`, confirm on release); damage direction arcs; reticle hit marker / kill marker.
  - Done when: HUD redraws ≤ 10 Hz and only when values change; wheel selection uses `wheelSectorFromStick`.
- [x] **T2.7 Comfort basics** `[Sonnet-med]`
  - Owns: `src/xr/{Vignette,Fader,haptics}.ts`, `tests/xr/vignette.test.ts`.
  - Do: §6.8 vignette mesh + `vignetteTarget`, snap-turn pulse, damage tint pulse API; §6.9 fader API (`fadeTo(color, opacity, seconds): Promise<void>`); haptics helper scaled by settings.
  - Done when: `vignetteTarget` tests pass; both meshes are hidden when inactive (0 draw calls).

### Wave B
- [x] **T2.8 Integration** `[Sonnet-high]`
  - Owns: `src/app/{App,GameSession}.ts`, `src/debug/{debugHook,DebugDraw}.ts`, `scripts/smoke.mjs`.
  - Do: wire all M2 systems into `GameSession` (views, effects, HUD, wheel, hit indicators, vignette, fader for respawn/death, haptics on fire/damage/pickup), apply `Settings.autoSwitch` and knockback scale; debug hook `give`, `setGod`, `teleport`; `runSmoke` additionally teleports the player onto the proto shotgun pickup → smoke asserts `eventCounts.pickup ≥ 1` and the draw-call budget.
  - Done when: smoke passes; desktop playthrough on proto: every weapon fires with effects, pickups work and respawn, pads launch.

### M2 Review & test loop — T2.R `[Opus-high]`
- [x] All checks green (typecheck, test, build, smoke).
- [x] Weapon feel review: rates, damage, projectile speeds vs. ARCHITECTURE table; record tuning proposals (applied in M5).
- [x] Perf: proto with all effects firing ≤ 60 draw calls; particle and beam pools never exhausted in a 60 s scripted firefight (log high-water marks). **`npm run smoke -- --firefight`: peak 39 calls, additive 385/512, alpha 54/64, beams 16/32, 0 dropped.**
- [x] Comfort review: vignette strengths, fades, haptics.
- [ ] Manual Quest checklist items 1–5 if available; playtest notes below. **Pending — no headset; listed in Playtest notes (2026-12-19, M2).**

---

## M3 — Bots & Maps
Goal: full matches vs. 1–7 bots on 3 arenas with menus, match rules, scoreboard, kill feed, results and rematch.

### Wave A (parallel)
- [x] **T3.1 Navigation graph and A*** `[Opus-xhigh]`
  - Owns: `src/ai/navgraph/{NavGraph,generate,astar}.ts`, `tests/ai/{navgraph,astar}.test.ts`.
  - Do: ARCHITECTURE §8.1–8.2 completely (sampling, merge, special nodes, walk/drop/jump/pad links validated by traces and simulated movement, hints, costs, nearest-node grid, A* with reusable buffers, `pathCost`); `DebugDraw` data accessor (`navDebugLines(graph): Float32Array`).
  - Done when: A* optimality and cap tests; for every map in the registry: 100–500 nodes, all spawn and pickup nodes in one strongly connected component, generation time logged (< 150 ms on desktop Node).
- [x] **T3.2 Match rules and spawn logic** `[Sonnet-med]`
  - Owns: `src/sim/{match,spawns}.ts`, `src/config/match.ts`, `tests/sim/{match,spawns}.test.ts`.
  - Do: §4.13 rules completely (countdown events, frag/time limits, overtime, draw, suicide, void credit, first blood, multi-kills, sprees, lead changes, frags left, time warnings, `matchEnd`); spawn selection (score = min distance to living enemies + jitter, pick randomly among the best 3, never occupied, avoid the actor's previous spawn).
  - Done when: all match/spawn tests from ARCHITECTURE §11.1 pass.
- [x] **T3.3 Arena: SLAGWORKS** `[Sonnet-high]`
  - Owns: `src/maps/foundry.ts`, `tests/maps/foundry.test.ts`.
  - Do: build ARCHITECTURE §9.3 with the helpers, following §9.2 rules; greybox materials are fine (theme art comes in M4) but assign the right `MatSlot`s and `edgeGlow`; 10 spawns; `lights` list for M4 bake.
  - Done when: `validateMap` passes (incl. simulated pad landings), triangles ≤ 60 k, item placement matches §9.3; include a top-down `minimap` sanity log in the report.
- [x] **T3.4 Arena: CRYO REACTOR** `[Sonnet-high]` — same as T3.3 for `src/maps/reactor.ts` (§9.4), `tests/maps/reactor.test.ts`.
- [x] **T3.5 Arena: VOID SPIRE** `[Sonnet-high]` — same as T3.3 for `src/maps/spire.ts` (§9.5), `tests/maps/spire.test.ts`; additionally verify `killY` and that every walkable edge facing the void has no clip brush (falling is intended).
- [x] **T3.6 Menus: pointer, UI manager, main/settings/pause menus, lobby** `[Sonnet-high]`
  - Owns: `src/ui/{Pointer,UiManager,MainMenu,SettingsMenu,PauseMenu,minimap}.ts`, `src/render/LobbyView.ts`.
  - Do: laser pointer (both hands, active hand switching, hover/click haptics + `ui_*` sound hooks via callbacks), `UiManager` screen stack and placement (§6.7), main menu (arena cards with minimap thumbnails, bots 1–7, difficulty, frag limit, time limit, move speed, Start, Settings; proto only with `?debug=1`), settings menu (every `Settings` field, grouped Comfort / Controls / Graphics / Audio; "applies on next Enter VR" note for framebuffer scale; seated height calibration button), pause menu (Resume, Settings, Restart, Quit), lobby scene. Menus emit typed callbacks (`onStart(config)`, `onSettingsChanged(s)`, `onResume()`, `onRestart()`, `onQuit()`); they never touch the App directly.
  - Done when: menus fully usable with the desktop mouse ray; all widgets have hit areas ≥ 64 px; redraw only on change.
- [x] **T3.7 Scoreboard, kill feed, announcements panel, results screen** `[Sonnet-med]`
  - Owns: `src/ui/{Scoreboard,KillFeed,Announcements,ResultsScreen}.ts`.
  - Do: kill feed (last 5 entries, 6 s lifetime, `Killer [weapon colour glyph] Victim`, player highlighted, suicides/void phrasing), announcements panel (`show(text: string, style: 'big' | 'small', seconds: number)`, countdown digits, subtitles), scoreboard (rank, name, frags, deaths, accuracy %, ping-free; player row highlighted), results (winner banner, table, Rematch / Menu buttons with callbacks `onRematch()`, `onMenu()`).
  - Done when: panels follow §6.7 placement rules and redraw only on change.
- [x] **T3.8 Bot visuals** `[Sonnet-med]`
  - Owns: `src/render/BotViews.ts`.
  - Do: §9.1 robots: instanced part meshes shared by all bots, identity colours, procedural walk/aim animation from interpolated state, held weapon instanced per weapon id (uses `buildBotWeapon`), hit flash, death hide + `onDeath` hook for FxDirector, name/colour from `config/botNames.ts` (read-only; created by T3.9 — use the actor's `name`/`color` fields instead of importing it).
  - Done when: 7 bots cost ≤ 12 draw calls and ≤ 1.5 k tris each.

### Wave B
- [x] **T3.9 Bot brain** `[Opus-xhigh]`
  - Owns: `src/ai/{BotManager,BotBrain,perception,aim,combat,goals,steering}.ts`, `src/config/{difficulty,botNames}.ts`, `tests/ai/{aim,goals,combat,steering}.test.ts`, `tests/ai/bots.sim.test.ts`.
  - Do: ARCHITECTURE §8.3–8.6 completely; deterministic with the bot Rng (`seed` fork); reload, weapon choice, item timers for hard+, ledge safety, stuck recovery, hearing, memory; `BotManager.debug()`.
  - Done when: unit tests (aim error statistics per difficulty, lead calculation, goal scoring, weapon choice by range, ledge probe) and the headless integration test (§11.1: per arena, 4 medium bots, 120 s, frags ≥ 6, travel ≥ 150 m each, no stuck > 6 s, ≤ 2 ms per tick) pass.

### Wave C
- [x] **T3.10 Integration: full match flow** `[Sonnet-high]`
  - Owns: `src/app/{App,GameSession}.ts`, `src/main.ts`, `src/debug/*`, `src/maps/registry.ts`, `scripts/smoke.mjs`.
  - Do: App state machine (§5.1) with lobby + menus, loading behind the fader in steps (`await nextFrame()`), BotManager per tick, all M3 panels, scoreboard hold, pause/resume/restart/quit, results → rematch (seed + 1) / menu, last match config persisted; `runSmoke` M3 behaviour (each arena, 3 bots, spectate, 90 s); smoke asserts frags ≥ 1 per arena, budgets, and the geometry/texture leak check (load each map twice).
  - Done when: smoke passes; a full desktop match on each arena from menu to rematch works.

### M3 Review & test loop — T3.R `[Opus-high]` (AI issues → `[Opus-xhigh]`)
- [x] All checks green; headless bot matches on all arenas and difficulties (log frags, deaths, accuracy per bot, stuck events). **typecheck, 563 tests, build, `npm run smoke -- --perf --firefight` green; 3 arenas × 4 difficulties × 120 s (5 bots, nightmare 7) in playtest notes.**
- [x] Map review per arena: flow, sightlines, item circuits, spawn safety, pad landings; fix list for map owners. **Foundry spawn 2/3 moved + turned (support column filled the first view); reactor / spire spawns OK.**
- [x] Bot behaviour review from `BotManager.debug()` traces (state durations, path failures, ledge falls on spire). **0–1 path failures, max stuck 2.9 s, 0–2 void deaths per 120 s, pads and power items used on every arena.**
- [x] Perf: 7 nightmare bots on each arena — sim ≤ 2 ms per tick average, draw calls ≤ 80. **Node 0.035–0.046 ms/tick; browser peak 33–36 calls (`npm run smoke -- --perf`).**
- [ ] Manual Quest checklist 1–8 if available; playtest notes below. **Pending — no headset; listed in Playtest notes (2026-12-20, M3).**

---

## M4 — Graphics & Audio
Goal: final arena looks, effects, viewmodels, bots, spatial SFX, ambience, announcer, comfort polish — within the performance budget.

### Wave A (parallel)
- [x] **T4.1 Arena art: themes, textures, materials, sky, bake** `[Sonnet-high]` (concept: ARCHITECTURE §9; reviewed by `[Opus-high]`)
  - Owns: `src/render/{themes,materials,textures,environment,Sky,LevelView,LobbyView}.ts`, `src/maps/builders/{geometry,bake}.ts`, `tests/maps/bake.test.ts`.
  - Do: full themes for foundry/reactor/spire/lobby/grey (§9.3–9.6 palettes), procedural textures (panels, grate, hazard, tiles, noise, glow), PMREM env from `RoomEnvironment` (once, shared), quality-dependent materials (Standard vs Lambert), sky dome + stars, geometry builder upgrades (hidden-face culling, edge glow strips, pickup pedestals, ≤ 1 m subdivision when baking), vertex AO + light bake (§9.1 budget), animated emissive (reactor core bands, foundry slag) via shared uniforms.
  - Done when: per-arena triangles ≤ 60 k, static draw calls ≤ 10, bake ≤ 800 ms per map measured in Node (report numbers), bake test checks AO range and determinism.
- [x] **T4.2 Effects polish** `[Sonnet-med]`
  - Owns: `src/render/effects/*`, `src/render/{ProjectileViews,PickupViews,JumpPadViews}.ts`.
  - Do: final effect looks per §9.1 (fireball noise flipbook, rail spiral, surface-tinted sparks, pickup halos and pedestal respawn rings, pad particles, bot death burst), pooled `PointLight` in `quality` preset (always in the scene, intensity 0 when idle).
  - Done when: effect draw calls ≤ 10 total; no new materials at runtime; particle high-water marks logged.
- [x] **T4.3 Viewmodel, bot and controller model polish** `[Sonnet-med]`
  - Owns: `src/render/viewmodels/*`, `src/render/BotViews.ts`, `src/xr/ControllerModels.ts`.
  - Do: final weapon detailing (bevels via chamfered boxes, emissive inserts), grip offset tuning constants, bot proportions/visor glow/stripe colours, death pose, off-hand controller model with wrist HUD mount.
  - Done when: triangle budgets from ARCHITECTURE §2.3 hold (tests updated).
- [x] **T4.4 Audio engine, SFX synthesis, game audio, ambience** `[Sonnet-high]` (sound concept: ARCHITECTURE §10)
  - Owns: `src/audio/{AudioEngine,GameAudio,Ambience}.ts`, `src/audio/synth/{dsp,recipes,sfxBank}.ts`, `tests/audio/{dsp,recipes}.test.ts`.
  - Do: §10.1–10.3 completely: buses, compressor, 24-voice pool (10 HRTF), priorities and stealing, listener updates, follow targets (rocket flight loops), all `SfxId` recipes with variants, time-sliced bank rendering, GameAudio event mapping (own weapon at controller, footsteps per surface, hit marker / kill confirm / hurt for the player), ambience loops per theme with crossfade.
  - Done when: DSP and recipe tests pass (finite, peak ≤ 1, lengths); a `?debug=1` key (`G`) plays every SFX in sequence.
- [x] **T4.5 Announcer** `[Haiku]` (script) + `[Sonnet-med]` (playback)
  - Owns: `scripts/gen-announcer.mjs`, `public/audio/announcer/*.ogg`, `src/config/announcer.ts`, `src/audio/Announcer.ts`, `tests/audio/announcer.test.ts`; may add one line to `package.json` scripts: `"gen:announcer": "node scripts/gen-announcer.mjs"`.
  - Do: §10.4 lines, generation pipeline (espeak-ng + ffmpeg, `--force`), committed clips (all lines), Announcer queue/priority/drop/min-gap logic as a pure class (testable with a fake clock and fake player), `speechSynthesis` fallback, subtitle callback.
  - Done when: every `AnnouncerLineId` has a clip; queue tests pass; total clip size ≤ 600 KB.
- [x] **T4.6 Comfort and feedback polish** `[Sonnet-med]`
  - Owns: `src/xr/{Vignette,Fader,haptics}.ts`, `src/ui/HitIndicators.ts`.
  - Do: tune vignette curves per level, damage edge flash, death/respawn fades, snap-turn blink option, haptic patterns (fire per weapon, damage scaled, pickup tick, wheel detent).
  - Done when: vignette tests updated; no head-locked element stays visible > 1 s.

### Wave B
- [x] **T4.7 Integration, quality presets, precompile, screenshots** `[Sonnet-high]`
  - Owns: `src/app/*`, `src/render/Renderer.ts`, `scripts/screenshots.mjs`; may add `"screenshots": "node scripts/screenshots.mjs"` to `package.json`.
  - Do: wire audio (init on first gesture, volumes from settings, pause ducking), announcer + subtitles, ambience per arena, quality presets (§2.5: framebuffer scale, foveation, materials rebuild in menu only, particle caps, point light), refresh rate, `compileAsync` + `initTexture` after map build with all pooled effects present; `screenshots.mjs` (each arena from 3 fixed cameras + lobby + an effects test shot → `test-results/screenshots/*.png`).
  - Done when: smoke passes; screenshots generated; no shader compile happens during a 90 s smoke match (count `renderer.info.programs` before/after).

### M4 Review & test loop — T4.R `[Opus-high]`
- [x] All checks green.
- [x] Visual review of screenshots per arena (readability, silhouettes, palette distinctness, emissive balance, fog); fix list → T4.1–T4.3 owners.
- [x] Audio review: event coverage (every gameplay event audible), loudness balance (render SFX to WAV with a small Node script in the scratchpad and check peak/RMS), voice-limit behaviour in a 7-bot firefight.
- [x] Perf: budgets from ARCHITECTURE §2.3 with all effects and bake (smoke stats per arena); program count ≤ 32.
- [ ] Manual Quest checklist 1–8; playtest notes below.

---

## M5 — Polish
Goal: stable 72 Hz (90 Hz in performance preset), balanced weapons and bots, complete settings and comfort, no known bugs, documented.

- [x] **T5.1 Performance pass** `[Sonnet-high]`, escalate `[Opus-xhigh]` — runs alone (may edit any file; announce the file list before starting).
  - Profile on desktop (Chrome performance + allocation sampling) and Quest (`chrome://inspect`), compare to ARCHITECTURE §2.2/§2.3; fix allocations, redundant matrix updates, canvas redraws, overdraw, nav generation time (≤ 150 ms Quest), bake time; verify 90 Hz with `performance` preset; document measured numbers in ARCHITECTURE §2 (new "Measured" column).
  - Done on desktop (ARCHITECTURE §2.7, INTEGRATION_NOTES T5.1); Quest GPU / nav / bake timings via `chrome://inspect` still open.
- [x] **T5.2 Balance and bot tuning** `[Sonnet-high]`
  - Owns: `src/config/{weapons,pickups,difficulty}.ts`, `src/ai/*` (tuning only), item positions in `src/maps/{foundry,reactor,spire}.ts`, `tests/balance/*.test.ts`.
  - Do: headless tournaments (bot vs bot, every weapon-only variant, every difficulty pair) → each difficulty clearly beats the one below (≥ 60 % frag share over 180 s), no weapon dominates (frag share per weapon 10–35 %), item control matters (mega/heavy taken ≥ 1 per minute on average); apply M2 tuning proposals.
- [x] **T5.3 Settings, comfort and accessibility completion** `[Sonnet-med]`
  - Owns: `src/config/settings.ts`, `src/ui/{SettingsMenu,Announcements}.ts`, `src/xr/PlayerRig.ts`, `tests/config/settings.test.ts`.
  - Do: persistence of every setting and the last match config verified, seated calibration flow, recenter handling, subtitles, left-handed end-to-end check, colour-blind-safe bot colour option (alternate palette with shape stripes), "reset to defaults".
- [x] **T5.4 Bug bash** `[Sonnet-high]`, escalate `[Opus-xhigh]` — runs alone after T5.1–T5.3. **Done 2026-12-20** (audio in VR, explosion comfort, loudness, 6 x 30 min soak, wall panels, desktop flow sweep; open: one reactor 4.5 s stuck, see INTEGRATION_NOTES T5.4 / HANDOFF §4.1; effects judged on screenshots only, Quest feel pending).
  - Long headless soak (30 min sim, 7 nightmare bots, every arena): no NaN, no stuck bots, no leaks; fix everything found plus the open items in "Playtest notes".
- [x] **T5.5 Final smoke tests and README** `[Haiku]` (no README yet; private project — see docs/HANDOFF.md §4.2; workflow file is `.github/workflows/static.yml`)
  - Owns: `scripts/smoke.mjs`, `README.md`; may add an optional CI smoke job to `.github/workflows/deploy.yml` (installs Playwright Chromium, runs `npm run smoke`).
  - README: what it is, controls table (ARCHITECTURE §6.5), comfort options, how to run locally / on Quest (§12), how to deploy, project layout, credits (all assets procedural / espeak-ng generated).

### M5 Review & release loop — T5.R `[Opus-high]`
- [ ] All checks green incl. smoke on every arena; GitHub Pages deployment reachable over HTTPS.
- [ ] Final Quest session: 15-minute match per arena at Nightmare, all checklist items pass, 72 Hz stable (90 Hz in performance preset).
- [ ] ARCHITECTURE.md and TASKS.md updated to the final state; remaining ideas moved to "Backlog".

---

## Playtest notes
(Reviewers append dated notes here: findings, measured numbers, follow-up task ids.)

### 2026-12-19 — M1 review (T1.R)
- Green: typecheck, 287 unit tests, build, smoke. Smoke proto: 10 draw calls, 2.6 k tris, 12 programs, kills 2, ~2–2.5 ms per sim second (SwiftShader). Desktop screenshot (proto, 2 dummies): readable greybox, 14 calls / 3.2 k tris.
- Feel: FRICTION raised 10 → 20 for VR comfort (stop 0.1 s, ~0.13 m slide); new `tests/sim/scenario.test.ts` drives the player through wall / ramp / stairs / steps / jump on proto. Walking off the 0.6 m block goes airborne (> GROUND_SNAP) — fine, the rig snaps rather than springs there.
- Fixes: per-frame allocations in `xrBindingsFor` and `XRInput.samplePointer`; negative frame dt clamp; canvas re-fit on XR `sessionend`; duplicate `WEAPON_ORDER` removed. Details in docs/INTEGRATION_NOTES.md "M1 review".
- **Pending (no headset)**: ARCHITECTURE §11.3 items 1–4 on a Quest 3 — (1) HTTPS load, Enter VR, steady 72 Hz, no stutter when firing; (2) floor height standing/seated, left-handed mirroring; (3) snap/smooth turn feel, no camera motion on death/respawn; (4) viewmodel aligned with the controller (target-ray offset `XR_OFFSET`), reticle on target, haptics on fire/damage.
- Headset-only risks to watch in that check: controller target-ray vs grip angle makes the gun look tilted (tune `XR_OFFSET`/rotation in T2.5/M4); first spawn assumes head (0, 1.6, 0) and headYaw 0 until the first XR sample (spawn yaw can be off if the user is not facing the reference-space forward at Enter VR — re-place the rig on XR start in M2); XR blur auto-resumes without a Resume click; no in-VR pause indication yet (Y toggles pause silently); hand-tracking-only shows no "use controllers" message yet.
- Follow-ups for M2: in-VR pause menu + explicit Resume after blur (T2 UI), re-prime the player command head on XR start and respawn the rig there, interpolate bot `viewYaw`, analog low-speed creep vs FRICTION (consider friction-only-when-no-wish if players notice), viewmodel looks oversized on desktop (offset/scale pass), pillar `dark` material reads as pure black under the grey theme.

### 2026-12-19 — M2 review (T2.R)
- Green: typecheck, 364 unit tests (33 files), build, smoke (proto: 29 calls / peak 31, 5.3 k tris, 23 programs, kills 2, pickup / jumpPad / projectileHit ≥ 1).
- **Perf soak** (new `__game.runFirefight`, `npm run smoke -- --firefight`): 60 s sim on proto, god-mode player + 7 scripted shooters (kind `bot`, no AI) strafing, hopping and cycling all 5 weapons; views at 90 Hz sim clock, render every 4 ticks. Result: draw calls peak 39 / avg 35 (budget 60), 8.6 k tris, 23 programs; particles additive 385/512, alpha 54/64, 0 dropped, 0 stolen; beams 16/32; muzzle flashes 6/8; projectiles 14/64; 1439 shots, 56 kills, no NaN; view update ≈ 0.06 ms per frame (desktop V8). Before the fix the alpha pool hit 64 and dropped 17 puffs (rocket smoke trails).
- **Fixes**: pickup halos and muzzle-flash stars billboarded with the camera's *local* quaternion (wrong whenever rigYaw ≠ 0 — desktop and XR); the player's own muzzle flash stayed world-fixed and trailed ~25 cm behind the gun at 5 m/s (now follows the viewmodel muzzle); particle priority (trails yield near full, explosions recycle slots); damage haptic/flash intensity ignored armor and drifted after health pickups; vignette ramp sat outside the Quest field of view (inner 0.45 → 0.3); `XR_PITCH` 0.1 → 0 (barrel = aim ray); desktop HUD / weapon wheel no longer cut by walls (depthTest off); fader not tone-mapped; jump-pad shader time wrapped. Details: docs/INTEGRATION_NOTES.md "M2 review".
- **Weapon feel** (config matches the §4.8 table exactly). Sustained DPS: plasma 140 (+ splash), rocket 118, pulse 89 (TTK 100 hp ≈ 1.1 s), shotgun 76 point-blank (≈ 72 per blast ≤ 5 m, ≈ 15 at 10 m), rail 67 (one-shot to 100 hp). Tuning proposals for M5 (not applied): (a) plasma is the DPS king at mid range → consider 12 dmg (120 DPS) or cooldown 0.11 if it dominates playtests; (b) rail one-shots are harsh in VR where hand aim is shakier than bot aim → cap bot rail accuracy per difficulty (M3) and consider 90 dmg; (c) pulse haptic 0.25 / 20 ms at 11 Hz may numb the hand over a match → 0.15 or every 2nd shot; (d) default knockback `reduced` makes rocket jumps ~0.5 m (rocket jumping effectively off) — expose `full` clearly in the M3 settings menu; (e) rocket 22 m/s / plasma 38 m/s are Q3-like and dodgeable at 5 m/s move speed: keep.
- **Comfort**: vignette levels 0.35 / 0.55 / 0.75, attack 0.08 s / release 0.25 s, snap pulse 80 % of level for 0.12 s, airborne +0.3 (pads trigger it) — sensible; the ramp radius was the real problem (fixed above, still needs a headset check). Fades: death → dark red 50 % over 1 s, respawn instant cut to black then 0.25 s fade-in (no fade-out exists because the spawn happens at once; the cut is comfortable), XR pause dim 40 %. Haptics: fire per §4.8 table (dominant), damage 80 ms both hands 0.2..1, pickup 0.2 / 30 ms off-hand — fine.
- **Pending (no headset)**: ARCHITECTURE §11.3 items 1–5 on a Quest 3 — (1) 72 Hz steady incl. the firefight load (rocket spam, 8 actors), no stutter on first explosion / first pickup (shader warm-up); (2) floor height standing/seated, left-handed mirroring (HUD moves to the right wrist, wheel to the left hand); (3) snap/smooth turn, vignette visibility at low/medium/high with the new ramp, no camera motion on death/respawn; (4) gun aligned with the controller with `XR_PITCH = 0`, reticle on target, haptics; (5) wrist HUD readable at a glance (orientation assumes grip +Y = top of the fist, panel tilted 0.35 rad toward the wrist), look-to-expand triggers, weapon wheel readable and facing the head.
- Headset-only risks: wrist HUD mount orientation (grip-space axes); vignette ramp now 37°–54° off-axis (verify it is visible but not distracting); XR billboards and hit indicators use the camera pose of the previous frame (three updates the XR camera inside `render`) — 1 frame, negligible; the weapon wheel ignores depth, so the off hand passing in front of it reads oddly in stereo.
- Follow-ups for M3: rerun `npm run smoke -- --firefight` with real bot AI (7 Nightmare bots) and keep the 0-dropped / ≤ 60 calls assertions; add an `amount` field to the `damage` event (haptics/vignette currently derive it from health + armor deltas); settings menu to drive `App.applySettings()` (vignette, knockback, haptics); still open from M1: in-VR pause menu + explicit Resume, hand-tracking "use controllers" notice, bot `viewYaw` interpolation.

### 2026-12-20 — M3 review (T3.R)
- Green: typecheck, 563 unit tests (48 files), build, `npm run smoke -- --perf --firefight` (new `--perf`: 7 Nightmare bots per arena, 60 s, render every 0.5 s of sim time). Smoke M3 (3 medium bots, 90 s): foundry / reactor / spire frags 14 / 14 / 10, peak 34 / 32 / 32 calls, 22.5k / 25.7k / 15.7k tris, 28 programs, nav 42 / 62 / 17 ms, no geometry / texture growth on reload. Firefight (proto): peak 44 calls, 0 dropped.
- **Perf, 7 Nightmare bots**: Node sim (bots + world) 0.035–0.046 ms/tick average, worst ≈ 1.2 ms (GC); browser (SwiftShader, views at 15 Hz) peak 36 / 33 / 32 draw calls, particles ≤ 212/512 additive, ≤ 29/64 alpha, beams ≤ 20/32.
- **Headless bot sweep** (3 arenas × easy/medium/hard 5 bots, nightmare 7 bots, 120 s, seed 3, after the tuning below): kills foundry 10 / 27 / 43 / 105, reactor 19 / 30 / 46 / 104, spire 16 / 23 / 40 / 102; accuracy easy 7–14 %, medium 14–22 %, hard 18–28 %, nightmare 31–41 %; travel 255–460 m per bot; max stuck 2.9 s (easy foundry), 0 stuck-goal resets; path failures 0 (1 on reactor nightmare); void deaths 0–2 (spire); spawn deaths < 2 s after spawn 0–6 per match (nightmare foundry 6 / 105 kills); mega 1–2 and heavy armor 2 per 120 s (≈ every respawn); pads used on every arena (spire easy can be 0 — easy bots only seek health and weapons ≤ 25 m). State shares: engage 55–85 %, roam 2–23 %, seekItem 0–8 % — bots fight almost all the time on 40 m arenas; nothing idle or oscillating.
- **Weapon findings**: kill shares were pulse 54–77 % at easy/medium and 85–99 % at hard/nightmare. Not a choice bug (time holding a power weapon ≈ time owning one with ammo); bots simply owned a power weapon only 2–5 % of their alive time: one spawn per weapon per arena, 12 s respawn, ~8 s lives at Nightmare. **Applied**: weapon pickups respawn 12 → 5 s (Q3 standard), plasma 14 → 12 dmg (120 DPS + splash), rail 100 → 90 (no one-shot on a fresh 100 hp spawn; VR fairness), pulse haptic 0.25 → 0.15. Result (same seeds): pulse share easy/medium 32–75 %, hard 78–88 %, Nightmare 89–96 % (lives too short) → T5.2; time holding a power weapon ×1.1–1.6 at hard and ×2–3.5 at Nightmare.
- **Map review**: foundry spawn 2/3 sat under the north catwalk 1.4 m behind a support column that filled the first view (the M3 screenshot) → moved to (∓9.5, 0, ∓15) and turned 23° past the centre so the (∓9, ∓9) pillar is not dead ahead; all foundry spawn tests still hold. Reactor spawns 0/2 have a coolant tank 2.7 m away 35–45° to the left (cover, acceptable) and 8/9 sit among the balcony columns (open view ahead) — left. Spire spawns face the island pillar 6.6 m off-axis, open. Pad landings / item circuits validated by `validateMap`; power items get taken on cooldown on all arenas.
- **Code review (M3 integration)**: no leaks on repeated load / rematch / quit (smoke reload check + dispose paths), pause/back/results input routing correct in XR and desktop (Y/Esc → pause, back from settings → pause menu, results ignores back), XR panels re-placed on XR start/end and on 100° look-away. Fixed: damage haptics / vignette pulse now use the `damage.amount` field (they derived it from health + armor deltas). Added `runSmoke({difficulty, renderEverySec})` + `npm run smoke -- --perf`.
- **Pending (no headset)**: ARCHITECTURE §11.3 items 1–8 on a Quest 3 — (1) HTTPS load, Enter VR, 72 Hz with 7 Nightmare bots on each arena; (2) floor height, left-handed mirroring; (3) snap/smooth turn + vignette; (4) gun / reticle / haptics (pulse now 0.15); (5) wrist HUD, weapon wheel; (6) menus with the laser pointer: lobby main menu, settings (seated calibration), pause via Y and via the Oculus button (visibility blur → pause menu, explicit Resume), results Rematch / Menu; (7) announcements / kill feed lazy follow and the held scoreboard (world-locked) readable at 2 m / 1.5 m; (8) full match per arena from lobby to rematch, spawn views, pad arcs and void edges on spire.
- Headset-only risks: pause / results panels are world-space at the scene root with depth test off — in stereo a panel that ends up inside a wall still draws on top (intended) but may look odd; the menu pointer clicks on trigger release, so a trigger held through Resume does not fire (verify no shot on resume); announcements follow head yaw only after > 35° (may feel laggy or jumpy); visibility blur pauses even for a quick Oculus-button peek; spectate chase cam is not meant for XR (debug only).
- Follow-ups for M4/M5: (T5.2) Nightmare pulse dominance — second rocket/plasma spawn per arena, pulse 7 dmg, or bots holding only the pulse prioritising a weapon pickup after spawning; shotgun is owned but rarely held (bots fight at 9–20 m, shotgun ideal 5 m) — consider idealRange 7 / maxRange 15 or a closing-in behaviour with the shotgun; rail 90 + plasma 12 need a VR feel check. (T5.4) The damage event allocates `dir` / `point` tuples per hit (events allocate by design; fine at current rates). (M4) foundry is dark in the floor-level spawn views (theme art + bake).

### 2026-12-20 — M4 review (T4.R)
- Green: typecheck, 709 unit tests (55 files), build, `npm run smoke` (proto 28 calls / peak 29, 11.8k tris, 29 programs), `npm run smoke -- --firefight`, `npm run screenshots` (11 PNGs). Arena smoke (3 medium bots, 90 s): foundry / reactor / spire frags 14 / 14 / 10, 24 / 22 / 24 calls (peak 25), 46.5k / 54.8k / 26.5k tris, programs 29 → 29, 2.5–6 ms per sim second (SwiftShader incl. renders), nav 43–59 / 64–94 / 19–35 ms, no geometry / texture growth on reload. Firefight (proto, 8 shooters): peak 35 / avg 33 calls, 17.6k tris, particles 447/512 + 60/64, 0 dropped / stolen, beams 29/32, view update 0.08 ms.
- **Perf per preset** (lobby boot with stored settings, then 7 Nightmare bots per arena, render every 0.5 s): calls 23–25 (peak 25–27, budget 80), tris performance 18–26k, balanced / quality 29–57k (budget 150k; static level 21.6k / 42.7k / 51.0k ≤ 60k), textures 19–21 (≈ 17 MB + PMREM ≈ 6 MB, budget 48 MB), programs 28 / 29 / 29 in every preset after the fix below (27 used by the match scene; target 24, hard 32). **Was**: quality preset 40 / 41 / 41 programs.
- **Fixes**: (1) quality preset > 32 programs: the pooled FX PointLight changes the light count in every program key, so persistent materials compiled in the lobby (UI, HUD, controllers, lobby) got a second program set in the match → App keeps a zero-intensity stand-in PointLight in the scene while in the menu (quality only) and removes it before the session builds its own (`App.menuLight`). (2) `AudioEngine` per-id voice cap could hand a voice from the other pool to a new sound: own respawn / pickup / death sounds (flat) were panned to a stale spatial position, bot sounds played non-spatial → the replaced voice now comes from the requested pool (test). (3) `Announcer.reset()` on pause cleared the lead tracking, so "Lead lost" stayed silent after any pause → lead state survives `reset()`, cleared on the countdown (test). (4) Pickup respawn ring (r 0.47) covered the map pedestal's accent rim (r 0.41, same hue on foundry) and overhung the 0.45 m pedestal → r 0.33 on the dark inner disc; the refill arc now reads. (5) debug hook: `__game.setSettings(partial)` (presets in autotest) and `__game.audioStats()`.
- **Visual review**: foundry no longer dark at floor level (M3 note resolved); all three arenas have distinct palettes (amber/rust, white/cyan, violet/magenta), readable fog and emissive trims; bots (fully saturated identity colours) separate well from the desaturated walls at ≤ 15 m on every arena. Effects read in balanced (no point light) on all arenas; the quality point light (explosion 110) lights floors convincingly without blowing out except at < 6 m. HUD legible. Lobby map cards truncate the description text.
- **Audio review**: every gameplay `GameEvent` is audible — 19 types in `GameAudio`, `timeWarning` / `fragsLeft` / `leadChange` / `firstBlood` / `multiKill` / `spree` / `matchPhase` (overtime) / `matchEnd` via the announcer (`matchPhase` other than overtime silent by design). Bank (all peaks −1.0 dBFS), effective loudness = K-weighted 100 ms max × recipe gain: explosion −2.0, rocket_fire −7.0, death_bot −8.7, shotgun −11.1, jumppad −11.2, kill_confirm −11.8, rail −12.2, hurt −13.5, countdown −13.7, ricochet −14.6, ui_click / back −15.8, plasma −17.3, pulse −18.4 (11 Hz), hit_marker −20.6, footsteps −21.9…−26.0 (player −12 dB more), ui_hover −23.1, ambience −13.7…−20.3 (bus 0.5 → another −12 dB). Rail > pulse, footsteps ≪ gunfire, UI moderate. Outliers: death_bot louder than every weapon but the rocket; ricochet louder than the pulse shot that causes it; jumppad at shotgun level with ref 4 m. **Voice load** (Node harness: real World + 7 Nightmare bots + god player firing, fake AudioContext on the sim clock, 120 s per arena): 81–86 plays/s, avg 21 active voices, pool full 16–19 % of frames, HRTF 10/10 at peak, ~38 steals/s (mostly per-id cap replacements of pulse_fire), 3.7–5 drops/s (pulse at its cap of 8, footsteps, impacts, jumps, item_respawn), no own-weapon / hurt / explosion drops (21 explosions culled > 90 m on spire = rockets into the void). The browser firefight cannot measure voices (the soak blocks the event loop while the AudioContext clock runs in real time).
- **Code review (M4 diff from b93d3af)**: hot paths (FxDirector / particles / glow / discs / projectile, pickup, pad and bot views, AudioEngine.update, GameAudio.update, Announcer.update, Ambience.update, listener) allocate nothing per frame; GameAudio builds small `PlayOptions` objects per event (~50–80/s, event-rate). Session dispose unsubscribes GameAudio (stops rocket loops), clears subtitles and the announcer queue; effect / view dispose paths free their meshes, materials and geometries (level materials / textures are shared caches by design); smoke shows no geometry / texture / program growth on reload. AudioContext: created in the first pointerdown / click / keydown (capture) and Enter VR / Play clicks; `?autotest` unlocks at boot. XR visibility blur suspends the context and pauses the match; pause ducks sfx 0.2 / ambience 0.4.
- **Follow-ups**: (T5.1) switching the quality preset in the menu keeps the old programs alive (balanced → quality → performance → balanced: 41 → 49 → 52 programs; none compiled mid-match) — dispose / recompile persistent materials on a preset change; prune toward the 24 target (27 in the match scene); GameAudio per-event option objects → scratch objects if profiling shows GC. (T5.4) rocket explosions within ~6 m white out most of the view for ~0.3 s (fireball 5.6 m wide + 3 lobes + star, additive) — a full-FOV flash in VR, shrink / cap screen coverage; surface-bound shock ring (radius × 3.2 ≈ 10 m) and scorch glow (7.7 m) on a nearby wall run past the camera at a grazing angle → stipple aliasing (atlas has no mipmaps) and a visible flat plane, cap at ~2 × radius and fade by view angle; fireball billboards hard-clip into pillars / walls (lift toward the camera); repeating 1 m "locker" panels (vents + bolts every repeat) on reactor walls / coolant tanks / bridge undersides and foundry pillars / crates / pit walls → 2 m uvScale on wall / dark slots or a 2 × 2 panel variant; lobby card text truncation; loudness by ear: death_bot gain 0.7 → ~0.5, ricochet 0.4 → ~0.3, jumppad 0.7 → ~0.5. (T5.3) bot identity colours sit next to the arena accents (Kerf orange / Shim gold vs foundry amber, Patina teal / Halcyon blue vs reactor cyan, Ostra-9 pink / Shim gold vs spire magenta / gold): include an arena-aware hue check in the colour-blind palette work (or the §9.1 dark base + emissive stripes).
- **Pending (no headset)**: ARCHITECTURE §11.3 items 1–8 plus: 72 Hz with all M4 art and effects (quality preset with the point light, HRTF voices), foveation / framebuffer scale / refresh rate per preset, BatchedMesh multi-draw for pickups (else 1 call per pickup), possible program compile on the first XR frame (XR render target), explosion flash comfort, audio by ear (HRTF placement of own weapon at the controller, balance above, announcer over gunfire, ambience levels), haptic patterns per weapon, whether Quest Browser reports `document.hidden` during immersive sessions (the engine's `visibilitychange` handler would suspend audio), XR blur → audio resume on return.

### 2026-12-20 — T5.4 bug bash
- Green: typecheck, 761 unit tests (9 gated skipped), build, `npm run smoke` x2 (22 programs constant, 22-25 draw calls, no geometry / texture growth), `smoke -- --firefight --perf` (0 particle drops / steals, peak 26-28 draw calls). Long soak: 6 x 1800 s sim (7 Nightmare bots) — no NaN, no leak (heap +0.2-0.4 MB), match end / overtime rules clean; one remaining 4.5 s stuck on reactor (open). Details: docs/INTEGRATION_NOTES.md "T5.4".
- Fixed: VR audio no longer follows `document.hidden`; rocket explosions dim / lift / cap near the camera (no white-out, no hard clip, ring / scorch <= ~2 x radius with view-angle fade); loudness tweaks; wall / dark panels repeat every 4 m; foundry wall ribs no longer pin bots; engage <-> chase flicker.
- Still needs the owner with a Quest 3: how the explosion flash reads, panel sharpness at half texel density, loudness, VR audio continuity when entering / leaving VR (items in §4.4 of HANDOFF).

## Graphics package 1 — Enemy redesign

- [x] Replace box robots with faceted armour, a recessed visor, a tapered torso, braced legs and a two-handed pose for each weapon. Preserve the existing capsule, AI, gameplay, player models and accessibility palette.
- [x] Keep five instanced body batches and up to five weapon batches. Body 528 → 898 triangles, largest equipped bot 768 → 1,138. Add tests for the rendered buffers, colour masks, flash, collapse, contact and bore direction.
- [x] Typecheck, build, smoke and the 11-image screenshot tour passed. Vitest reported 768 passing tests and nine gated skips.
- [x] Capture [paired views](docs/enemy-redesign/README.md) at 2, 5, 10, 15 and 25 m in all three arenas. Verify all five weapons at three elevations and seven bots across the three graphics presets.
- [ ] On Quest 3, profile sustained 72 Hz Balanced and 90 Hz Performance with seven active bots. Check stereo readability, foveation, hit flash, respawn and hand contact on ramps. Knee articulation shipped in package 2.

## Graphics package 2 — Enemy animation and grounding

- [x] Add distance-driven locomotion, weighted combat stance, two-link leg IK, limited foot locks and independently oriented boots. Keep all five armour batches and 898 body triangles.
- [x] Add takeoff, flight, landing compression, directional hits, five recoil profiles, Breacher pump travel and a staged collapse using presentation state only.
- [x] Project soft contacts onto visible support surfaces, slopes and individual treads. Seven bots with every weapon use 11 calls including contacts.
- [x] Extend automated coverage and review [paired fixed-step captures](docs/enemy-animation/README.md) across the three arenas with `npm run screenshots:animations`.
- [ ] Profile seven active opponents in stereo on a physical Quest 3 in Balanced at 72 Hz and Performance at 90 Hz. Inspect floor contact, aim and comfort at speed and after sustained play.

## Graphics package 3 — Lighting, materials and atmosphere

- [x] Tune the three arena palettes, static lighting, AO, fog and emissive hierarchy while preserving gameplay and enemy contacts.
- [x] Add deterministic deck, steel, ceramic and grating detail. Pack normals and roughness for selected Standard surfaces. Keep Lambert on Performance.
- [x] Stabilise the light count across Quality map transitions. Exercise 15 seven-bot loads with `npm run test:lighting` after building.
- [x] Capture and visually review [paired lighting plates](docs/lighting-materials/README.md) with `npm run screenshots:lighting`, plus movement, animation and range checks.
- [ ] Measure sustained 72 Hz Balanced and 90 Hz Performance on Quest 3. Verify stereo highlights, temporal aliasing, actual GPU memory, load times, first XR shaders and thermal stability with seven bots.

## Graphics package 4 — SLAGWORKS industrial redesign

- [x] Build four landmark walls, a stationary gantry, reinforced bridge, supports, rails, covers and slag troughs within eight static batches.
- [x] Compare collision, navigation, gameplay data and all four pad flights with the package 3 baseline. Record [paired screenshots and budgets](docs/slagworks/README.md).
- [ ] Verify sustained headset performance and stereo comfort on Quest 3 with seven bots.

## Graphics package 5 — CRYO REACTOR fusion facility

- [x] Rebuild the fusion core, upper deck and accelerator, four sectors, corner shafts, coolant trench, bridges and gallery using seven static draws.
- [x] Compare [fixed views and budgets](docs/cryo-reactor/README.md), verify generated collision and navigation, and test all four pad flights with tracked head clearance.
- [ ] On Quest 3, check stereo legibility, frame pacing, first load and sustained 72 Hz Balanced and 90 Hz Performance with seven bots.

## Graphics package 6 — VOID SPIRE gravity forge

- [x] Build the suspended spindle, shared tower and rail crown, four field generators, four distinct perimeter stations, open spans and marked launch paths. Keep seven static batches.
- [x] Verify all four maps against `59e7015`, compare 480 rendered sightlines in each mesh, sweep all six launches through landing with tracked head clearance, and compare seven bots for 18,000 ticks.
- [x] Inspect the geometry and lighting in separate passes. Record [paired views, production matches, budgets and test results](docs/void-spire/README.md).
- [ ] On a physical Quest 3, check stereo clearances, highlights and sustained 72 Hz Balanced and 90 Hz Performance with seven bots.

## Graphics package 7 — Arena polish

- [x] Rework all five viewmodels, retain controller alignment and animated groups, and verify shared bot and pickup geometry. Add tests for bore depth, pump travel mask and alternating controller poses.
- [x] Review seven-bot contrast with each arena palette, tune the slag channels and add Cryo frost, tank IDs and service hatches. Preserve Spire navigation cues and open edges.
- [x] Compare all four layouts against `af9f225`, check 1,360 rendered rays per geometry profile and run the existing 14 launch sweeps. Record [paired captures, test results and budgets](docs/arena-polish/README.md).
- [ ] Verify both hands and grip fit on physical Quest 3 controllers, stereo comfort, actual GPU memory and sustained 72 Hz Balanced / 90 Hz Performance with seven bots.

## Graphics package 8 — Combat visual effects

- [x] Trace the white rocket flash to the projectile drawn on the sight line and launch rockets and plasma from the visible muzzle. Fix the atlas tile rounding and beams that started beside a recoiling barrel.
- [x] Give each weapon its own muzzle effect, stage the explosions, separate metal, ceramic, deck, concrete, energy and armour hits, and keep the enemy colour readable while it is hit.
- [x] Record [paired time sequences, measurements and test results](docs/combat-fx/README.md) for all three arenas.
- [ ] On Quest 3, check effect brightness, near explosions and both hands in stereo, and sustained 72 Hz Balanced / 90 Hz Performance with seven bots.

## Graphics package 9 — Arena shooter HUD

- [x] One design system for desktop and VR: own stroke font, icons, weapon silhouettes and plates. Vitals, ammo with weapon rack, match header, kill feed, message lanes, scoreboard, results, wheel, wrist panel and the plate on the weapon.
- [x] Reticle per weapon on the real spread, hit markers by shape, damage crescents that point at the attacker, a much weaker red edge tint.
- [x] Settings for HUD size, contrast, reduced motion and reticle shape. Layout tested without overlaps from 1:1 to 32:9 at 80–130 %.
- [x] Two visual passes, checked in all seven arenas. Record [captures, measurements and test results](docs/hud-redesign/README.md).
- [ ] On Quest 3, check legibility through the lenses, depth of reticle and panels, crescents at 24°, reading the weapon plate and the wrist in motion, and sustained 72 / 90 Hz.

## Graphics package 10 — Main menu, lobby and presentation

- [x] Word mark and emblem for the existing name, startup screen, title screen, home, arena selection with pictures from the game renderer, match rules, settings in six groups with explanations, pause and results in the HUD's design. No option lost, none invented.
- [x] Lobby as an octagonal ready room with display, weapon rack, plan table and gate, baked with the arenas' light and without a shader program of its own (22 instead of 24 programs in a match).
- [x] Loading screen that shows the real steps of the load, no minimum duration.
- [x] Keyboard operation, press locks after a change of screen, desktop menus square in the view at any pitch, shared first place in a draw.
- [x] Three visual passes, scripted rounds with mouse, keyboard and simulated XR laser without a leak. Record [captures, measurements and test results](docs/menu-lobby/README.md).
- [ ] On Quest 3, check legibility and distance of the menus, laser accuracy, brightness of display and lamps, flicker of the lamp fins, and the frame rate in the lobby.

## Package 11 — Audio, atmosphere and game feel

- [x] Overview of all sounds, levels and priorities, reproducible recordings of the state before.
- [x] New weapon sounds, hits by material and armour, explosions by distance, items per kind, steps and landings by surface.
- [x] Direction, distance and occlusion per voice, machines and hall events in SLAGWORKS, CRYO REACTOR and VOID SPIRE.
- [x] Loudness plan with tests, separate fight compressor, limiter and soft clip, announcer over the fight.
- [x] Announcer timing, haptic patterns with priorities, lifecycle check. Record [measurements and listening samples](docs/audio-gamefeel/README.md).
- [ ] Judge the samples by ear; check loudness, direction, haptics and audio cost on Quest 3.
- [ ] New announcer recordings (text list and requirements in the report). Machines for the other four arenas.

## Package 12 — Final graphics audit and WebXR optimisation

- [x] Audit every arena, weapon and preset with 1,400 fixed-camera captures and a search for coplanar faces. Fix flickering surfaces, item bases inside stairs, road paint above puddles and bot shadows hidden by floor plates.
- [x] Draw the sky after the solid scene (22–30 % fewer shaded pixels in the five open arenas), free the shader objects of unused programs, apply foveation at once.
- [x] Developer view for headset tests (`?perf=1`), leak test over 24 switches, position audit with ten Nightmare bots, soak, balance sweep, firefight. Record [measurements, gallery and open list](docs/final-graphics-audit/README.md).
- [ ] On Quest 3, run the [test plan](docs/final-graphics-audit/QUEST-TEST.md): sustained 72 Hz Balanced and 90 Hz Performance, heat, foveation, flicker.

## Arena 4 — GALE TEMPLE

- [x] Build the playable temple: four rooms, tall two-level corridors, central hall, twelve commissioned updrafts. Verify symmetry, pad-free access, flights, head clearance, navigation and bot usage with tests.
- [x] Add masonry, room machines, daylight bake, wind animation, ambience and bot palettes within 55,000 / 35,000 static triangles, eight draw calls and the 24 shared programs. Keep geometry and bake of the other arenas bit-identical.
- [x] Four visual passes, menu cards for four and five arenas. Record [captures, measurements and bot usage](docs/gale-temple/README.md).
- [ ] On Quest 3, check frame rate with seven bots, comfort of the ring flights (9.9 m/s), brightness, jade against health pickups and the rail beam, and the ambience.

## Arena 5 — RAIN DISTRICT

- [x] Build the playable block: crossing with underpass, four houses with rooms, roofs, monorail car, marked drops, four pads. Verify symmetry, pad-free access, exits, drops, flights, head clearance, item routes, navigation and bot usage with tests.
- [x] Add streets, rooms, roofs, neon signs in an invented script, hologram fish, skyline, wet asphalt, ambience and bot palettes within 55,000 / 35,000 static triangles, nine draw calls and the 24 shared programs. Keep geometry and bake of the other arenas bit-identical.
- [x] Five visual passes, menu cards in two rows for five and six arenas. Record [captures, measurements and bot usage](docs/rain-district/README.md).
- [ ] On Quest 3, check frame rate with seven bots, readability in the dark, neon against pickups, comfort of the drops, sign flicker at a distance, and the ambience.

## Arena 6 — SUNKEN ARCHIVE

- [x] Build the playable library: flooded reading room, shelf labyrinth, walkable shelf tops, ring gallery with four studies, crossed bridges, six pads. Verify symmetry, pad-free access, exits, flights, head clearance, navigation and bot usage with tests.
- [x] Add shelves and books, brass globe, dome open to a deep-sea sky, caustics, whales and reef, ambience and bot palettes within 55,000 / 35,000 static triangles, nine draw calls and the 24 shared programs. Keep geometry and bake of the other arenas bit-identical.
- [x] Four visual passes, arena cards with a page button for more than six maps. Record [captures, measurements and bot usage](docs/sunken-archive/README.md).
- [ ] On Quest 3, check frame rate with ten bots, bots against dark wood, comfort of the flight to the balcony (9 m), brass lines at a distance, and the ambience.

## Arena 7 — LAST CARAVAN

- [x] Build the playable canyon: two open grounds, two hull halves with hold and deck, ledges with rope bridges, hull backs with Mega Health, six pads. Verify symmetry, pad-free access, exits, flights, head clearance, navigation and bot usage with tests.
- [x] Add stratified rock, wreck, torn engine, market, water tower, dusk sky with long baked shadows, ambience and bot palettes within 55,000 / 35,000 static triangles, eight draw calls and the 24 shared programs. Keep geometry and bake of the other arenas bit-identical.
- [x] Five visual passes, second menu page with seven and eight cards. Record [captures, measurements and bot usage](docs/last-caravan/README.md).
- [ ] On Quest 3, check frame rate with ten bots in the long views, bots against red rock and the low sun, comfort of the corner pads (9.2 m/s), thin ropes at a distance, and the ambience.

## Arena 8 — DEEP CALDERA

- [x] Build the playable vent: six levels on a double helix around a rock needle, twenty pads (eight commissioned, more on request), marked drops, lava as `killY` with frag credit. Verify symmetry, two ways per level, flights centred and off centre, head clearance, navigation, slips into the lava and bot usage with tests.
- [x] Add basalt columns, lava lake and fall, station, ash sky, light that turns from red to blue with the height, ambience, lava texts, embers and hiss, bot palettes within 55,000 / 35,000 static triangles, nine draw calls and the 24 shared programs. Keep geometry and bake of the other arenas bit-identical.
- [x] Six visual passes, arena menu with two rows of four cards. Record [captures, measurements and bot usage](docs/deep-caldera/README.md).
- [ ] On Quest 3, check frame rate with ten bots when looking up and down the shaft, sense of height on ring and crown, brightness of the lava, dark basalt floors, comfort of the pad to the crown (9.1 m/s), olivine against health pickups, and the ambience.

## Arena 9 — FROST MERIDIAN

- [x] Read descriptions of classic arena shooter levels and design an arena of its own from what makes them work: a polar observatory on a summit with four heights, an ice cave under the open eye of the building, a crevasse that ends in the sky, prizes at the bottom and in the open. Verify symmetry, ways on foot without dead ends, flights centred and off centre, head clearance, navigation, falls and bot usage with tests.
- [x] Add snow, folded rock and ice, masonry, dome with telescope, northern lights, falling snow, ambience and bot palettes within 55,000 / 35,000 static triangles, eight draw calls and the 24 shared programs, without a new texture.
- [x] Four visual passes, arena menu with five cards per row. Record [captures, measurements and bot usage](docs/frost-meridian/README.md).
- [ ] On Quest 3, check frame rate with ten bots on the terraces, brightness of the snow, the view down from the landings into the crevasse, comfort of the pad through the eye of the observatory, gold pads against yellow armor shards, falling snow close to the eyes, and the ambience.
- [ ] Idea: a chapter of the campaign in this arena.

## Arena 10 — CONDOR CANYON

- [x] Research classic arena levels and the rock of the Grand Canyon, then design a level for height and speed: three heights around an arch over a deadly river, four crossings, six pads that lead once around the canyon. Verify symmetry, ways on foot, flights centred and off centre, head clearance, navigation and bot usage with tests.
- [x] Add rock strata, river and waterfall, glass skywalks, bridges, ruin, far canyon, midday sky, condors, ambience and bot palettes within 55,000 / 35,000 static triangles, nine draw calls and the shared programs, without a new texture. The records table fits ten arenas.
- [x] Visual passes in all presets. Record [captures, measurements and bot usage](docs/condor-canyon/README.md).
- [ ] On Quest 3, check frame rate with ten bots on the rim and the arch, sense of height on the glass skywalks, comfort of three flights in a row, brightness of the pale rim, orchid pads against Mega Health, thin railings and ropes in the distance, and the ambience.

## Arena 11 — SPELLWICK HALL

- [x] Design a school of magic of our own, inspired by the owner's wish and free of protected names, crests, colours and layouts: a great hall under the stars with galleries and a high bridge, two stair towers over a shaft, a cauldron cellar, six pads. Verify symmetry, ways on foot, flights centred and off centre, head clearance, navigation and bot usage with tests.
- [x] Add floating candles, fireplaces, stained glass, library, potion shelves, portraits, castle towers, moonlit sky, ambience and bot palettes within 55,000 / 35,000 static triangles, nine draw calls and the shared programs, without a new texture. Arena menu with six cards per row.
- [x] Visual passes in all presets. Record [captures, measurements and bot usage](docs/spellwick-hall/README.md).
- [ ] On Quest 3, check frame rate with ten bots along the hall, floating candles close to the eyes, shimmer of roof tiles and thin handrails, brightness of flames and windows, the flight through the well, sense of height on the bridge, and the ambience.

## Up to ten bots

- [x] Raise the limit from seven to ten bots in every arena (`MAX_BOTS`): twelve spawns per arena, ten names, colours and stripe patterns, menu, tests, soak and budgets with ten bots. The owner reports that RAIN DISTRICT runs smoothly with seven bots.
- [ ] On Quest 3, check sustained 72 Hz Balanced and 90 Hz Performance with ten bots in every arena.

## Languages

- [x] English, German and Polish for every text and the announcer. Language switch with flags on the title screen and in every menu. [Report](docs/languages/README.md).
- [ ] On Quest 3: accents and flags through the lenses. A native speaker reads the Polish texts and listens to the announcer.

## Random power-ups

- [x] Double damage, invulnerability, life drain and endless ammo: one at a time on a random ammo spot, bots use them, hologram, aura, HUD timer, sound, haptics, three languages. [Report](docs/powerups/README.md).
- [ ] On Quest 3: timer below the wrist panel, auras of opponents in both eyes, haptics, and whether 60–90 s between two of them feels right.

## Match variants and records

- [x] Four variants in the match rules (one hit, rockets, moon jump, power rush), bots and navigation adapted, best values per arena, difficulty and variant with a menu page and "new record" at the end of a match, three languages. [Report](docs/variants-records/README.md).
- [ ] On Quest 3: long flights in the moon jump variant (comfort), laser on the option cells of seven rows (64 px high), endless sign on the weapon.
- [ ] Ideas: team deathmatch.

## Survival

- [x] Player alone against waves of bots in all arenas: lives, special waves with a boss, limited number of shooters, own HUD, announcements, results and records, three languages. Paced with simulated runs, deathmatch bit-identical. [Report](docs/survival/README.md).
- [ ] On Quest 3: 90 Hz with ten bots and at the start of a wave, wrist panel in motion, arrow and marker to the last enemy, announcer by ear, and whether the pace fits a human, above all on Easy.

## Climb

- [x] HIGHLINE, a tower above the city as a third mode: 15 checkpoints, two ways, hoist, crane, flight back down, targets, medals, best run as a ghost, a walk without a clock. The mode is chosen on the home screen. [Report](docs/highline/README.md).
- [x] HIGHLINE, richer look: sunrise, lit city with landmarks and traffic of its own in the air, scaffolds, banner, furnished terrace and roofs. Course and times unchanged. [Report](docs/highline/README.md#grafik).
- [ ] On Quest 3: frame rate with the view straight down, height and flight for the stomach, hoist, beams with real steps, wind, and whether the medal times fit a human.
- [x] Enemies on HIGHLINE: four guards and six drones, one shooter of each kind at a time, no push, healing checkpoints, seconds for a kill, switch in the match rules, records of their own. [Report](docs/highline/README.md#gegner).
- [ ] On Quest 3: frame rate with enemies, whether drones are seen and heard in time, whether they are fair on a beam.
- [ ] Ideas: a second course.

## Campaign

- [x] Eight chapters with a story through all arenas, commanders, the Core as final boss with three stages and three attacks, radio in three languages, briefing, progress. [Report](docs/campaign/README.md).
- [ ] On Quest 3: frame rate in the fight against the Core, whether its beam can be dodged by walking, reading the radio panel in motion, voices by ear, difficulty for a human from chapter 5 on.
- [ ] A native speaker reads and listens to the Polish radio lines.

## Backlog (post-v1 ideas, not scheduled)
- Teleporters, hazard volumes, more arenas, team deathmatch, bot taunts/emotes, per-weapon alt-fire, music tracks, replay/kill-cam (desktop only), multiview renderer spike.

- 2026-12-20 (coordinator): owner decision — 1–5 s arena load time is acceptable for this hobby project; the ≤ 150 ms Quest nav-generation target is dropped (no time-slicing needed). In-match frame rate (no mid-match shader compiles / GC hitches) remains a priority.
