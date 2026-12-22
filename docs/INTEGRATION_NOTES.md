# Integration notes (coordinator-maintained)

Running log of deviations from ARCHITECTURE.md and cross-task notes reported by implementation tasks. This is the history of M1–M5; its content is folded into ARCHITECTURE.md, and where they differ the code wins. New work is logged per branch in [`docs/work/`](work/README.md) so parallel agents do not edit the same file.

## T1.1 Contracts and core
- `core/time.ts` is exempt from the architecture scan (uses `performance.now`). The architecture test also bans default exports and enums in all of `src`.
- No `@types/node`: tests that read sources use `import.meta.glob(..., { query: '?raw' })`.
- `RampDir` is defined in `maps/MapDef.ts`; `sim/collision/Brush.ts` should import/re-export it.
- `MatchState` interface lives in `config/match.ts` (next to `MatchConfig`); `sim/match.ts` imports it and owns `createMatchState` etc.
- `types/webxr-augment.d.ts` is empty (`@types/webxr` already has the needed members).
- `core/types.ts` adds `MAP_IDS`, `THEME_IDS`, `DIFFICULTY_IDS`, `MOVE_SPEED_IDS`. `DEFAULT_SETTINGS: Readonly<Settings>`, `DEFAULT_MATCH: MatchConfig`; validate functions return fresh objects.
- WEAPONS: `range` 0 for projectile weapons; `projectile*`/`splash*` 0 for hitscan; `reloadTime` 0 without magazine; `selfDamageScale` 0.5 for all; recoil 0.02/0.12/0.03/0.1/0.15.
- Math helpers: `yawOf(x, z)`, `forwardFromYaw(yaw, out)`, `rightFromYaw(yaw, out)`, `angleDiff(from, to)`, `wrapAngle` → (-π, π], `damp(cur, target, lambda, dt)`.
- `validateMatchConfig` clamps `dummies` so player + bots + dummies ≤ `MAX_ACTORS`.
- `FixedStepper.alpha` is a getter; 1e-9 epsilon; excess time beyond `maxSteps` is dropped.
- `Pool<T>`: `acquire()`, `release()`, `items`, `activeCount`, `releaseAll()`. `EventBus.emit` allocation-free. `Rng.fork(salt)` derives from the seed, does not consume the parent stream.
- `resetFrameEdges` also clears `snapTurn` and `pointer.selectPressed`.
- `config/pickups.ts` and `config/difficulty.ts` do not exist yet (created by their owning tasks in M2/M3).

## T1.3 Renderer, XR session, rig
- `GameRenderer(container)`: `renderer`, `scene`, `camera` (near 0.05, far 150, already added to scene), `environment`, `resize()`, `render(cam?)`, `stats()` (reused object), async `precompile()`, `setEnvironment(p)`, `dispose()`. No animation-loop wrapper: call `gameRenderer.renderer.setAnimationLoop` directly.
- `EnvironmentParams` is a structural subset of `Theme` → `setEnvironment(THEMES[id])` works. `DEFAULT_ENVIRONMENT` exported.
- `XRSessionManager(renderer)`: `isSupported()`, `enter(settings)` (call directly from a click handler; rejects with Error → `DesktopOverlay.showError`), `end()`, `setRefreshRate(hz)`, `presenting`, `visibility`, `on(fn)` → unsubscribe. Events `{type:'start'|'end'}`, `{type:'visibility', state}`. Optional features `layers`, `bounded-floor`.
- `PlayerRig(camera, renderer.xr | null)`: `root`, `offset`, `controllerRay[2]`, `controllerGrip[2]`, `addTo(scene)` (caller must call), `setDesktopMode(bool)` (call false on XR start, true on end), `setPitch`, `setHeightOffset`, `followActor(actorLike, alpha, dt)` with structural `RigActorLike` (`rigOrigin, prevRigOrigin, rigYaw, prevRigYaw, heightOffset, grounded`), `resetSmoothing()` (call after respawn/teleport), `setFree(pos, yaw)`, `applyFreeTurn(delta)`, `trackingToWorld`, `trackingDirToWorld`, `worldDirToTracking`.
- Vertical smoothing: critically damped spring (0.06 s), only when grounded and step < 0.6 m, else snaps.
- `ControllerModels(rig, dominantHand)`: off-hand procedural controller; `setDominantHand`, `dispose`.
- `DesktopOverlay(parent, title, {onEnterVR, onPlayDesktop})`: `setVRSupported`, `setVRLabel`, `showError`, `show`, `hide`, `dispose`.
- `StatsPanel(parent)`: `setVisible`, `setSimMs`, `update(dt, renderStats)`.

## T1.5 Proto map, helpers, level rendering
- Helpers take tuple args + optional `PrimOpts`. `rotate180(prims, cx=0, cz=0)` / `mirrorX(prims, cx=0)` return only the transformed copies (write `[...a, ...rotate180(a)]`); they flip ramp/stairs `up` and adjust obb yaw. `ring8(cx, cz, r, make(x, z, angleDeg, i)) → Prim[]`.
- `MAPS: Record<MapId, MapDef>`, `MENU_MAPS = ['foundry','reactor','spire']`. Arena stubs are `{...proto, id, name, theme}` (shared prims array) until M3.
- `buildMapGeometry(map) → Map<MatSlot, BufferGeometry>` (position/normal/uv/color; includes a pedestal per pickup spot). `buildPrimGeometry(prims)`, `countTriangles(geos)`, `MAX_CELL = 2`. No culling/bake yet, no options arg.
- `THEMES` (all 5 ids; `grey` complete, others placeholders). `getTexture(pattern)` / `disposeTextures()` (only `grid` real; others → `plain`; needs `document`, browser-only).
- `getLevelMaterials(themeId, quality)`, `disposeLevelMaterials()`, `Quality`, `MAT_SLOTS`. `trim`/`pad` are MeshBasic; `performance` quality = Lambert, else Standard; all `vertexColors`.
- `new LevelView(map, quality='balanced')`: `.group`, `.meshes`, `.triangleCount`, `dispose()` frees geometries only (materials/textures are shared caches — do not dispose per match).
- `edgeGlow` strips only for box/obb. Stairs built as tread/riser/side quads.
- Proto: 30×30 m, floor y=0, bounds y −1..8, killY −6. Ramp +x (x 0..6, z −10.5..−7.5) to 3 m platform (x 6..12, z −12..−6); 8-step stairs −x (x −8.5..−4.5, z −1.5..1.5) to 2 m ledge (x −14.5..−8.5, z −3..3); pillar at origin; crate (−9..−7, 7..9); 0.4/0.6 m step blocks at z 10..13. Spawns (±13, 0, ±13) facing centre; dummy spots (−3,0,−5), (4,0,5).

## T1.4 Input adapters and command builder
- Stick convention: x right, y UP. `applyRadialDeadzone(x, y, dz, out)`, `SnapTurnState.update(x,y)` / `FlickState.update(x,y)` → −1/0/1. `wheelSectorFromStick(x, y, count)`: sector 0 = up, clockwise, −1 inside 0.5.
- `bindings.ts`: `xrBindingsFor(dominantHand)` (left-handed = hand swap), `XR_BUTTON`, `XR_AXIS`, `DESKTOP_KEYS`.
- `new XRInput(renderer.xr, getSettings)`; `sample(frame|null, dt) → InputActions` (reused object); `gamepad(hand)`, `isConnected(hand)`, `handTrackingOnly`, `dispose()`. Hands detected from `connected` events on `getController(0/1)` objects — those must be in the rig hierarchy (PlayerRig does this). Wheel release writes `selectWeapon`; turn and flick-cycle suppressed while wheel held. Move basis = gaze yaw; with `moveDirection === 'stick'` PlayerCommandBuilder replaces it by the body heading (re-anchored on spawn / recenter / mode switch).
- `new DesktopInput(getSettings)`; `attach(el)`, `detach()`, `setCamera(cam)`, `sample()` (reused), `requestLock(el)`, `isLocked`, `currentPitch`, `onPointerLockLost` callback (App pauses on it). Desktop fire only while locked; unlocked click = `pointer.selectPressed`; App calls `requestLock` for in-match clicks. PlayerRig desktop pitch should use `DesktopInput.currentPitch` (same ±89° clamp).
- `new Haptics(hand => xrInput.gamepad(hand), getSettings)`: `pulse(hand, intensity, ms)`, `pulseBoth`, `damageHapticIntensity(dmg)`. App must subscribe it to bus events (fire, damage, pickup).
- `PlayerCommandBuilder`: `accumulate`, `writeTo`, `setSuppressed` (edges of a suppressed group dropped at accumulate time; turning never suppressed).

## T1.2 Collision
- `Brush.ts`: `Brush`, `RampDir` (re-export from MapDef), `brushFromBox`, `brushFromRamp`, `brushFromCylinder(base, radius, height, sides, surface)` (always 12 sides from colliders), `brushFromObb`, `pointInBrush`. Obb yaw = `Object3D.rotation.y` sense (local +x → (cos,0,−sin)); geometry.ts matches.
- `trace.ts`: `TraceResult`, `createTrace()`, `TRACE_EPSILON = 0.001`. `CollisionWorld`: `traceBox`, `traceRay`, `testBox`, `traceBoxBruteForce` (test reference). `capsule.ts`: `rayCapsule` (0 if origin inside, −1 miss/beyond maxDist), `closestPointOnSegment`.
- `buildColliders(map)`, `surfaceForMat(mat)`: stairs → ramp brush; `collide:false` skipped; `visible:false` clips included; grate→grate, pad→energy, else metal.
- **startSolid**: `fraction=0`, `endPos=start`, brush set, **normal = (0,0,0)** → movement must handle startSolid explicitly (velocity clipping does nothing); stuck recovery keys off `testBox`/`startSolid`. `allSolid` when start and end inside the same brush. Miss: `fraction=1`, `endPos=end`, `brush=-1`, surface 'metal', zero normal.
- Touching counts as overlap (`dist <= 0`); a box `TRACE_EPSILON` in front of a surface is not solid. Ties → lowest brush index.

## T1.6 World, Actor, movement, tracking, match/status/spawns
- `World(map, col, config)`; `step()` in exact §4.6 order; `frozen` = countdown or ended. `start()`: if `actors` empty creates player (id 0 unless spectate) + up to `min(config.dummies, dummySpots.length)` dummies; pre-added actors are kept (add player first). Respawns all, resolves view, emits `matchPhase` countdown + `countdown 3`.
- `Projectile`, `PickupState`, `JumpPadState` are exported from `sim/World.ts`.
- Stubs: `weapons.ts` (`updateWeapon`, `giveWeapon`, `giveAmmo` → false), `projectiles.ts` (`spawnProjectile` → null, `updateProjectiles`), `pickups.ts` (`createPickupStates` → [], `updatePickups`), `jumpPads.ts` (`createPadStates` → [], `updateJumpPads`; `computeLaunch` is already the real §4.12 formula).
- tracking: `resolveView(world, actor, frozen)` (frozen unused: roomscale still applies during countdown), `followRig(actor, delta)`, `placeRigAtSpawn(actor, pos, yawRad)`. Player identified by `kind === 'player'`.
- match: `createMatchState`, `updateMatch`, `postStepMatch` (only leader/tied; no limits/matchEnd yet → T3.2), `killActor` (frags, deaths, suicide, void credit, `kill` event; sets `respawnAt`: bot 2 s, dummy 2 s, player 5 s; multi-kill/spree/first blood → T3.2), `standings` (skips dummies). Player respawns on `cmd.firePressed` after 1.5 s.
- spawns: `pickSpawn`, `respawnActor` (places 0.01 m above floor, `spawnProtectUntil = time + 1`). `updateStatus` per §4.
- `validateMap(map, col?) → string[]` (empty = valid): killY < bounds.min.y, prims in bounds, spawn counts (proto ≥ 4, others ≥ 8), spawns/dummies free with floor ≤ 0.2 m below, pickups floor ≤ 1 m. Pad-landing sim → T2.3.
- Actor extra fields: `lastFreePos`, `lastSpawn`, `moveSpeedScale` (default 1; AI sets from `DifficultyProfile.moveSpeedScale`).
- **Knockback (damage.ts)** must set `vel` AND `takeoffSpeed = |vel.xz|`, else the air speed clamp eats it.
- Movement: grounded unless `vel.y > 1 && vel·normal > 1`; grounded velocity projected onto ground plane keeping speed; gravity uses averaged velocity (jump apex 0.81 m). Stop from 5 m/s: <1.5 m/s in ~0.11 s, zero in ~0.21 s (§11.1 "≤0.15 s" relaxed). Stuck recovery nudges 3 mm when exactly touching.
- Test helper `tests/sim/testWorld.ts`: `makeMap`, `makeWorld`, `place`, `run`.

## T1.8 Actor views, viewmodel, tracers, reticle
- `interp.ts`: `lerpAngle`, `interpVec3` (snaps beyond `SNAP_DISTANCE` = 4 m).
- `weaponModels.ts`: `buildViewmodel(id) → {id, root: Group, muzzle: Object3D}`, `buildPickupModel(id)` / `buildBotWeapon(id)` → single merged vertex-colour Mesh (shared geometry), `WEAPON_MUZZLE`, `weaponModelTriangles`, `disposeWeaponModels()` (page end only; module-level caches).
- `new BotViews(parent, bus)`: instanced capsule body + visor + 5 instanced held weapons (7 draw calls), uses actor `viewYaw`/`viewPitch`, skips dead + player, 80 ms white flash on `damage`. `sync(world, alpha)`, `update(dt)`, `dispose()`. No limb animation in M1.
- `new Viewmodel(bus)`: `attachToController(ray)` / `attachToCamera(cam)` / `detach()` (detach before switching), `setVisible`, `getMuzzleWorld(out): boolean`, `sync`, `update`, `dispose`. Lower/raise timed by render clock on `weaponPhase` change; model swaps when lowering ends.
- `Beams`: 32-ribbon pool, one additive mesh; `spawn(ax..bz, style: BeamStyle)` with preallocated styles.
- `new FxDirector(parent, camera, bus)`: tracer + impact flash on `hitscan`; `playerMuzzle` settable fn (set `fx.playerMuzzle = o => viewmodel.getMuzzleWorld(o)`), `sync`, `update`, `clear()` (on respawn/restart), `dispose`. Bot tracers start at event `from`. No muzzle flash/particles yet (T2.4).
- `new Reticle(parent, camera)`: `update(world, origin, dir, ownerId)`; XR origin/dir = dominant controller ray world pos and −Z; desktop = camera.
- Extra tests: `tests/render/interp.test.ts`, `tests/render/weaponModels.test.ts` (T2.5 may take the latter over).

## T1.7 Weapons, hitscan, damage
- `weapons.ts`: `updateWeapon`, `giveWeapon`, `giveAmmo` (true only if state changed; ammo to reserve capped so mag+reserve ≤ maxAmmo; new magazine weapon fills mag from reserve; ammo for unowned weapon is stored), plus `requestWeaponSwitch(actor, id)`, `autoSwitchOnPickup(actor, id, 'never'|'better'|'always')`, `totalAmmo`, `WEAPON_ORDER`.
- **Pulse regen already lives in `updateWeapon`** (+1 reserve / 0.5 s while total < 20) — T2.2 must not duplicate it.
- World has no Settings: pickup code calls `giveWeapon(...)` then `autoSwitchOnPickup(actor, id, settings.autoSwitch)` (player) / `'better'` (bots).
- Switch during cooldown/raising waits; during reload cancels the reload; during lowering retargets. Empty mag auto-reloads. Last round fired → queued auto-switch by `AUTO_SWITCH_PRIORITY`. Firing clears spawn protection.
- Projectile weapons call `spawnProjectile(world, actor, def, aimOrigin, unitAimDir)`.
- `hitscan.ts`: `fireHitscan(world, actor, def)`; one `hitscan` event per ray; damage aggregated per victim per shot (one `damage` event, one knockback). Rail pierce: damages all actors to the first wall; event `hitActor` = nearest. Non-pierce actor hit → `surface: null`. Spread = uniform disk via `world.rng`.
- `damage.ts`: `applyDamage` (§4.10; returns health damage capped at remaining health), `createDamageInfo`, `DamageInfo`. Player knockback × `config.playerKnockbackScale`.
- **`damage` event `dir` = direction the damage travelled** (knockback dir), not toward the attacker → HUD indicators invert it.
- `damageDealt` = armor absorbed + health lost (no overkill, others only). Health may be fractional → round for display.
- Hit capsule spans feet → 1.7 m (radius 0.32); eye height 1.6 sits in the top hemisphere → bots should aim at chest (~1.1 m), not eyes.
- A shot whose aimOrigin is inside geometry hits nothing (trace starts solid).

## T1.9 App integration, debug hook
- `App` owns the frame loop (§5); `GameSession` owns one match (colliders, world, level view, bot views, viewmodel, reticle, fx, haptics subscription). Boot → proto match with 2 dummies behind DesktopOverlay; "Play on desktop" starts + pointer lock; pause on pointer-lock loss, tab hidden, XR visibility, Esc/Y.
- Spawn events → `fx.clear()` + `rig.resetSmoothing()`.
- `debugHook`: full §4.19 API + `clearPlayerCommand()`. `runSmoke` steps the sim synchronously (frame loop held), teleports player 6 m from the dummy, 6 s scripted chest-height fire, then 3 renders. `?debug=1` = collider AABB wireframe.
- Default match config: 0 bots, 2 dummies, map proto (also for `?map=` in M1).
- XR start doesn't re-prime the command head; first spawn assumes head (0,1.6,0).
- **Lighting**: `Environment.apply` multiplies hemi/sun intensities by π (three r187 physical lights). Theme intensities are albedo-like multipliers.
- Smoke baseline (M1): drawCalls 10, triangles 2620, programs 12, ~2 ms per sim second.

## M1 review (T1.R)
- Verification: typecheck, 287 tests (27 files), build, smoke all green. Smoke (proto, 1 dummy): drawCalls 10, triangles 2620, programs 12, kills 2, no NaN; desktop gameplay view (2 dummies + viewmodel) 14 calls / 3.2 k tris → well inside the M1 budget (≤ 30 / ≤ 15 k).
- **FRICTION 10 → 20** (`config/constants.ts`, deviation from §4.2, intentional): stop from 5 m/s in 6 ticks (0.1 s, ~0.13 m slide) instead of 0.21 s, matching §7.2 "stop within ~0.1 s" and §11.1 "≤ 0.15 s". Full speed is still reached in 3 ticks at every preset (friction drop < accel per tick). Trade-off: analog wish speeds below `STOP_SPEED·FRICTION/GROUND_ACCEL` = 1.0 m/s are not reached (they settle around half); only stick deflections < 0.2 at standard speed are affected. Ground knockback decays faster (most knockback launches the actor, so the air path is unaffected).
- `sim/weapons.ts` now re-exports `WEAPON_ORDER` from `core/types` instead of re-declaring it (single source of truth).
- `input/bindings.ts` `xrBindingsFor` returns shared frozen tables (was a new object every XR frame); `XRInput.samplePointer` no longer allocates an array per frame.
- `App.frame`: frame dt clamped to ≥ 0 (XR / window rAF timelines can differ when presentation switches).
- `GameRenderer` re-fits the canvas on `renderer.xr` `sessionend` (our session `end` listener runs before three restores the pre-session size, so `resize()` there is a no-op while `isPresenting` is still true). three r187 restores the desktop camera fov/projection itself.
- Contract check: §4 signatures match (subsystem exports, InputActions, ActorCommand, Actor, World, collision, FixedStepper, debug hook). Additive extras already noted above (`MAX_FRAME_DT`, `requestWeaponSwitch`, `autoSwitchOnPickup`, `totalAmmo`, `clearPlayerCommand`, Actor `lastFreePos`/`lastSpawn`/`moveSpeedScale`).
- Known simplifications kept for M2: XR blur auto-resumes on `visible` (§6.9 wants an explicit Resume once the pause menu exists); bots' `viewYaw` is not interpolated; hitscan origin uses the sim rig while the reticle uses the interpolated render rig (≤ 1 tick ≈ 8 cm apart at 5 m/s).
- `tests/sim/scenario.test.ts` (review-owned): proto wall stop, ramp to 3 m platform without airborne ticks, stairs to the 2 m ledge, 0.4 m step-up / 0.6 m block, run-up jump onto the 0.6 m block; checks `rigOrigin.y === pos.y` every tick.

## T2.7 Comfort basics
- `vignetteTarget(speed, moveSpeed, turnRate, airborne, level)` (levelMax low 0.35 / medium 0.55 / high 0.75, off 0). `new Vignette(settings.vignette)`: `mesh` (z −0.2, renderOrder 999, depthTest off), `attachTo(camera)`, `setLevel`, `snapTurnPulse()`, `damagePulse(intensity01)`, `update(dt, {speed, moveSpeed, turnRate, airborne})`, `dispose()`. Hidden when strength < 0.01; level off → only damage flashes.
- `new Fader()`: `mesh`, `attachTo(camera)`, `fadeTo(color, opacity, seconds): Promise<void>` (newer call supersedes/resolves previous), `update(dt)`, `current`, `dispose()`. `FADE_BLACK`, `FADE_RED`. Usage: respawn `fadeTo(BLACK,1,0.15)` → `fadeTo(BLACK,0,0.25)`; death `fadeTo(RED,0.5,1)`; pause dim `fadeTo(BLACK,0.4,0.15)`.
- Haptics additions: `damage(dmg)`, `pickup(offHand)`, `uiHover(hand)`. Call `vignette.snapTurnPulse()` when `InputActions.snapTurn !== 0`; on player damage `vignette.damagePulse(damageHapticIntensity(dmg))` + `haptics.damage(dmg)`.

## T2.2 Pickups, status
- `config/pickups.ts`: `PickupDef`, `PICKUPS` (§4.9), `PICKUP_FLOAT_HEIGHT = 0.6`, `PICKUP_TOUCH_RADIUS = 0.8`.
- `createPickupStates(map)`: `pos` = item centre (floor spot + 0.6) → views use `pos` as-is. Initial-delay kinds (mega, armorHeavy: 20 s) start unavailable with `respawnAt = 20` (counts from world.time 0, i.e. includes the 3 s countdown).
- `updatePickups(world)`: capsule-segment distance vs 0.8 m; skips dead + dummies; emits `pickup {actor,index,kind}` and `pickupRespawn {index,kind}`. `canTakePickup(actor, def)` exported for bot AI. Bots auto-switch with 'better' inside `give()`.
- **Player auto-switch** (integration): on player `pickup` event, `w = PICKUPS[e.kind].weapon`; if defined → `autoSwitchOnPickup(player, w, settings.autoSwitch)`.
- `status.ts`: health/armor > 100 decay 1/s toward 100 (paused while frozen).

## T2.3 Jump pads, proto extension
- `createPadStates` precomputes `launch`; `updateJumpPads`: alive, off cooldown, within radius horizontally and −0.1..+`PAD_TRIGGER_HEIGHT`(0.6) vertically, grounded or falling. Sets vel, grounded=false, `padLockUntil`, `padCooldownUntil`, `takeoffSpeed`; emits `jumpPad {actor, index}`. World already wires both.
- `validateMap` also checks pads/targets grounded and simulates each pad with a real World (`PAD_LANDING_TOLERANCE` 1.0 m horizontal, 0.5 m vertical, land within 4 s).
- Proto now: bounds.max.y 12; 7 m tower (x 9..13, z 6..10); 6 spawns (+ (13,0,0) yaw 90, (0,0,13) yaw 0); pad 0 (9,0,−2) → (9,3,−9); pad 1 (5,0,1) → (11,7,8) (radius 1.2, apex 1.5); 14 pickups, one per kind (shotgun at (−4,0,9), mega on the tower (12,7,9), rocket on 3 m platform (10.5,3,−10.5), rail on ledge (−12,2,0), …).
- Arena stubs share proto prims/pickups/pads (6 spawns < 8 required) until M3 replaces them.

## T2.5 Viewmodels
- Five original procedural guns (pulse/Breacher shotgun/Ion plasma/Hammerhead rocket/Lancer rail) with identity-colour emissive accents; tris full/LOD: pulse 188/120, shotgun 200/132, plasma 356/204, rocket 388/168, rail 208/84.
- Animations: shotgun pump on cooldown, pulse mag-drop reload, Lancer charge bar (time since own `fire`). On-gun ammo plate CanvasTexture 128×64, redraw on change only (skipped without `document`).
- New exports: `CHARGE_PIVOT`, `WEAPON_DISPLAY`, `XR_PITCH` (0.1 rad nose-up, visual only — tune on headset), `weaponModelTriangles(id, 'full'?)` (no 2nd arg = LOD). `ViewmodelModel` optional `pump`, `mag`, `charge`.
- Desktop: scale 0.62, offset (0.15,−0.15,−0.22), 0.05 rad yaw inward. XR: barrel along target ray, `XR_OFFSET = (0,−0.03,0.09)`.

## T2.1 Projectiles and splash
- `spawnProjectile`: at `origin + dir·0.25` (or origin if blocked), null when the 64-pool is full (ammo still consumed), emits `projectileFired {id, weapon, owner, pos}`. Per-World id counter.
- `updateProjectiles`: swept `traceBox(radius)` vs world, `rayCapsule(HIT_RADIUS + radius)` vs actors, owner skipped for `PROJECTILE_OWNER_GRACE` 0.1 s, nearest hit wins. Rocket expiry explodes; plasma expiry vanishes silently. Emits `projectileHit {id, weapon, owner, pos, normal, hitActor (−1 wall/expiry), radius (=splashRadius: rocket 3.2, plasma 0.8)}`.
- Direct hit = `def.damage`, no splash to that actor; splash to others per §7.3 with LOS check, knockback dir `normalize(hull − explosion + (0,0.3,0))` (`KNOCKBACK_UP_BIAS`). All via `applyDamage`.
- Views iterate `world.projectiles` where `active`, interpolate `prevPos`→`pos` (`prevPos = pos` at spawn).
- Default player knockback 'reduced' (×0.5) → player rocket-jump apex ≈ 0.5 m; 'full' gives ≈ 2 m (comfort-first default, intentional).

## T2.6 HUD, weapon wheel, hit indicators
- `Panel` per §4.18 with pure `RedrawGate` (default 10 Hz); `widgets.ts` pure hit-test/slider/stepper helpers + canvas drawing.
- `new Hud()` (512×256, 0.14 m): XR `hud.attachToGrip(rig.controllerGrip[offhandIndex])`, desktop `hud.attachToCamera(camera)` (2.4× scale, always expanded). Per frame `hud.sync(dt, world, 0, xrHeadForward | null)` (unit world-space head forward; null on desktop). Re-attach on XR start/end. Look-to-expand via scale/opacity only.
- `new WeaponWheel()` (512×512, 0.25 m): XR `attachToScene(scene)` (scene root untransformed) + `wheel.sync(dt, a.wheelHeld, a.wheelStick.x, a.wheelStick.y, playerActor, controllerWorldPos, headWorldPos)`; desktop `attachToCamera(camera)` with nulls for the last two. Selection still via `InputActions.selectWeapon`; `wheel.highlighted` available.
- `new HitIndicators(camera, bus, ownerId=0)`: `update(dt)` per frame, `clear()` on respawn; camera-child ring, 1 draw call.
- Reticle: `reticle.connect(bus, 0)` once (hit X 120 ms white, kill X 240 ms red); `showHit(kill)`; `dispose()` unsubscribes.
- Hud/WeaponWheel use `sync(...)` (Panel.update(dt) is the redraw method).

## T2.4 Projectile, pickup, pad views and effects
- `FxDirector` now owns Particles (additive 512 / alpha 64), MuzzleFlash (8), Beams, ProjectileViews, PickupViews, JumpPadViews. M1 API kept: `new FxDirector(scene, camera, bus)`, `playerMuzzle`, `sync(world, alpha)`, `update(dt)`, `clear()`, `dispose()`. Handles `fire`, `hitscan`, `projectileHit`, `kill`, `pickup`, `pickupRespawn`, `jumpPad`.
- Debug: bind `?debug=1` + key F → `fx.debugSpawnAll(playerPos, forwardDir)`.
- PickupViews uses `PickupState.pos` as the item centre (coordinator fixed a double 0.6 m offset). Pad disc drawn 4 cm above `JumpPadState.pos` (floor point).
- **`fx.clear()` should run only on the PLAYER's own spawn**, not every `spawn` event (it wipes live particles/beams).
- Effects add ≤ 17 draw calls (smoke: 24 total, 5k tris, 20 programs). Imports `mergeGeometries` from `three/examples/jsm/utils/BufferGeometryUtils.js` (allowed).

## T2.8 M2 integration
- GameSession wires Hud, WeaponWheel, HitIndicators, Vignette, Fader, reticle.connect, haptics, player auto-switch, knockback scale. `fx.clear()`/`hitIndicators.clear()` only on player spawn. Fader red on death, black in/out on respawn; `session.setPauseDim` in XR pause.
- `updateViews(..., actions?)` 4th arg drives wheel + turn rate. `attachToRig(xr)` (renamed from `attachViewmodel`) re-mounts viewmodel, HUD (off-hand grip XR / camera desktop), wheel (scene XR / camera desktop); App calls it on XR start/end and controller connect.
- `App.applySettings()` applies vignette level + knockback scale (no UI calls it yet → M3 menu). Desktop vignette forced off (damage flash only).
- Debug hook adds `give`, `setGod`, `teleport`, `selectWeapon`, `setYaw`, `showWheel`, `spawnFx`. Version `0.2.0-m2`. Smoke asserts pickup/jumpPad/projectileHit ≥ 1, drawCalls/peak ≤ 120, no exhausted particle pool.
- Desktop tuning: `HUD_DESKTOP_SCALE` 1.9 at (−0.51, −0.28, −0.5) bottom-left; viewmodel `DESKTOP_SCALE` 0.45, offset (0.17, −0.16, −0.22).
- Smoke baseline (M2): drawCalls 29 (peak 31), tris 5.3k, programs 23, particle peak 81/512 additive.
- Screenshot script: scratchpad `m2shot.cjs` (stubs rAF; run with `NODE_PATH=/opt/node22/lib/node_modules`).

## M2 review (T2.R)
- Verification: typecheck, 364 tests (33 files), build, smoke green. New `tests/render/effects.test.ts` (billboard world rotation, own-flash follow, particle drop/steal).
- **Firefight soak**: `__game.runFirefight({ seconds?, bots?, viewHz? })` → `FirefightStats` (draw-call peak/avg, triangles, particle peaks / dropped / stolen, beam / flash / projectile peaks, event counts, NaN). Adds up to 7 scripted `bot` actors after `world.start()` (respawnActor + resolveView), god-mode player; views at `viewHz` (default 90) on the sim clock, `gr.render()` every 4 ticks. `npm run smoke -- --firefight` runs it after the normal smoke and asserts drawCallsPeak ≤ 60, 0 dropped particles, beams < 32. M2 numbers: 39 peak / 35 avg calls, additive 385/512, alpha 54/64, beams 16, flashes 6, projectiles 14.
- **Billboards**: `MuzzleFlash.update` and `PickupViews.sync` use `camera.getWorldQuaternion()` (the camera is a child of rig.offset under the yawed rig.root, so `camera.quaternion` is local). Any future camera-facing effect must do the same (or read `camera.matrixWorld`, as Beams does).
- **Own muzzle flash**: `MuzzleFlash.spawn(..., own = false)` and `update(dt, ownMuzzle?)`; FxDirector passes `own = true` for the local player's flashes and `this.playerMuzzle` to update, so they stay on the gun instead of trailing in world space.
- **Particle priority**: `emitAdditive/emitAlpha(..., steal = false)` — when full, `steal` recycles a live slot round-robin (counted in `additiveStolen/alphaStolen`), otherwise the emit is dropped (`additiveDropped/alphaDropped`). Explosion fireball cores and smoke steal; ProjectileViews skips rocket smoke while alpha ≥ 64 − 20 and exhaust / plasma glow while additive ≥ 512 − 128.
- **GameSession**: damage haptic + red vignette intensity now = health + armor lost since the previous damage event / frame (`lastHealth`/`lastArmor` re-synced every frame), still ≥ 10. The `damage` event has no `amount`; adding one is an M3 follow-up.
- **Vignette**: `VIGNETTE_INNER = 0.3` (was 0.45): ramp from ~37° to ~54° off-axis at the 0.2 m quad distance. Strength formula unchanged (§6.8).
- **Viewmodel**: `XR_PITCH = 0` (was 0.1) to keep §6.6 "barrel = aim ray". Tune the grip rake on a headset instead.
- **UI depth**: desktop HUD (`attachToCamera`) sets `material.depthTest = false` (walls are ≥ 0.3 m away, the HUD sits at 0.5 m); `attachToGrip` restores `true`. The weapon wheel always ignores depth (transient modal).
- **Fader**: `toneMapped: false`, no Color allocation in `fadeTo`. **JumpPadViews**: shader time wraps every 50 s (seamless).


## T3.2 Match rules and spawns
- Events: `matchPhase {phase: countdown|playing|overtime|ended}`, `countdown {seconds 3..0}`, `kill`, `firstBlood {actor}`, `multiKill {actor, count≥2}` (within `MULTIKILL_WINDOW`), `spree {actor, count 5|10|15}`, `leadChange {leader, tied}`, `fragsLeft {frags 3|2|1}`, `timeWarning {secondsLeft 300|60|10}`, `matchEnd {winner (−1 draw), draw}` (always preceded by `matchPhase ended`).
- Frag limit ends the match; time limit with tie → overtime (sudden death), `OVERTIME_MAX` → draw. Dummies excluded from leader/limits but count for first blood/multi/spree.
- Spawns: score = distance to nearest living non-dummy enemy + ≤4 m jitter, random among best 3, excludes occupied + previous spawn.
- Rematch = new World (fresh `createMatchState`).
- Coordinator added `amount` (health + armor actually removed) to the `damage` event.

## T3.7 Scoreboard, kill feed, announcements, results
- All Panel subclasses with `.mesh`; call `update(dt)` per frame (redraw only on change).
- `new KillFeed()` 1024×256, 0.9 m: `pushKill(killEvent, world.actors, playerId)` / `push(...)` / `clear()`. Mount at 2.0 m, head −0.15 m + one row (above announcements).
- `new Announcements()`: `show(text, 'big'|'small', seconds)`, `onEvent(gameEvent, nameOf, playerId)` (uses exported `announcementFor`), `clear()`. Mount 2.0 m, head −0.15 m.
- `new Scoreboard()`: `sync(actors, playerId, {title, fragLimit, clock})` (call while visible), `setVisible(bool)` (starts hidden). 1.5 m ahead, world-locked while held.
- `new ResultsScreen()`: `setResults(actors, playerId, winnerId, draw, subtitle?)`, callbacks `onRematch`, `onMenu`; feed `onPointer`/`hitTest` via the T3.6 Pointer like menus.

## T3.8 Bot visuals
- Segmented robot (~1.8 m), vertex-coloured dark base + identity trim from `actor.color` (fallback 8-colour palette by id when 0); emissive visor. 10 draw calls for any bot count (5 parts + 5 weapons); 468 tris/bot + weapon ≤ 600.
- Walk cycle from smoothed horizontal speed; pitch split torso 25 % / head+arms; displayed yaw smoothed at 30/s (snaps on respawn).
- `botViews.onDeath: ((info: {actor, pos, color}) => void) | null` fires once when a drawn-alive bot/dummy dies; `info` reused (copy it). Integration wires it to an FxDirector burst.
- Note: debug `startMatch` with dummies > 2 only spawns `dummySpots.length` dummies (proto has 2).

## T3.4 CRYO REACTOR (`reactor`)
- Octagon ~43 m, roof 16 m, bounds y −3..17, killY −8. Levels: trench −1.5 ring around core, ground 0, continuous balcony ring 4 m, core cap 8 m (Mega). Pinwheel ground→balcony ramps (28°), N/S bridge-ramps balcony→cap (20.9°), trench exit ramps NE/SW.
- 4 pads (two ground→cap, two trench→balcony), 10 spawns, 34 items, 23k tris. Balcony railings = invisible clips with glow bars.
- `tests/maps/reactor.test.ts` has its own grid-walk connectivity check (spawns/pickups reachable both ways).

## T3.5 VOID SPIRE (`spire`)
- 48×48, bounds y −10..14, killY −20, no clip brushes (void edges open). Four 14×14 islands (y 0) at (±16.5, ±16.5), four 7×7 landings, eight 3.2 m bridges, four 26.6° ramps to mid decks (y 3), 10×10 spire (y 6), 5×5 rail perch (y 11).
- 6 pads: 4 mid-deck → spire (apex 2), 2 spire → perch (r 0.7, apex 4). 10 spawns, 40 pickups, 12k tris.
- No `nav.links` hints: spire→mid-deck, perch→spire and mid-deck→landing drops rely on navgraph drop-link generation — verify in the navgraph test.

## T3.3 SLAGWORKS (`foundry`)
- Interior 40×40, roof 12, bounds y −3.5..13, killY −8, 180° symmetric. Levels: slag pit −2.5 (15×12), floor 0, catwalk ring 3.5, bridge 7 (E–W over pit, Mega on it). NW/SE ramps floor→catwalk, stairs pit→floor and catwalk→bridge. Invisible 1.1 m clips with glowing rails on catwalk/bridge edges, deliberate drop gaps.
- 4 pads (pit → bridge ×2 apex 3, floor → catwalk corners ×2 apex 2.5), 10 spawns, 35 pickups, 17 bake lights, `nav.exclude` volumes on crate/canopy/roof tops, `recommendedBots` [3,6], 20k tris.

## T3.6 Menus, pointer, UI manager, lobby
- All menus implement `UiScreen` (per-frame hook `tick`, Panel.update = redraw). `new MainMenu({onStart(cfg), onSettings(), onSettingsChanged(s), onConfigChanged?(cfg)}, config, settings, {debug?, makeSeed?})` (`onStart` gets validated MatchConfig with fresh seed + `playerKnockbackScale` from Settings.knockback; `setConfig`, `setSettings`, `getConfig`). `new SettingsMenu({onSettingsChanged, onClose}, settings)` (`setSettings`, `setHeadHeight(actions.head.position.y|null)` each frame, `setTab`). `new PauseMenu({onResume, onSettings, onRestart, onQuit})`, `setInfo(text)` (Restart/Quit two-click confirm).
- `new UiManager({onHaptic?(hand,'hover'|'click'), onSound?('ui_hover'|'ui_click'|'ui_back'), desktop?})`: `group`, `push/pop/replace/clear/top/active/back()/recenter()/setDesktop()/update(dt, actions, rig)/dispose()`. `scene.add(ui.group, lobby.group)` at scene root (world-space panels; not under rig). `ui.update` reads `actions.pointer`/`actions.head`; PlayerRig satisfies `UiSpace`. `ui.back()` on pausePressed (false on main menu). `ui.setDesktop()` + `ui.recenter()` on XR start/end.
- Panels 1.9 m ahead, 0.1 m below eye (desktop 1.52 m); re-place after >100° away for 3 s. Analytic `rayPanelHit`.
- `new LobbyView(mapId?)`: `group`, `setMap(id)`, `update(dt)`, `setVisible`, `dispose()`; `LOBBY_SPAWN` (0,0,0 yaw 0), ~12 draw calls. Menu state: `rig.setFree(origin, 0)`, `setEnvironment(THEMES.lobby)`.
- `buildMinimap` (pure) / `getMinimapCanvas` (cached); skips ceiling slabs.
- ResultsScreen (T3.7) is not a UiScreen: push as `{ panel: results }` and route callbacks.

## T3.1 Navigation graph and A*
- `generateNavGraph(map, col, {moveSpeed?, spacing?, maxNodes?}) → NavGraph` (default speed `NAV_SAFE_SPEED` = comfort × 0.85; `NODE_SOFT_MAX` 420; spacing auto-grows; warnings in `graph.stats.warnings`). Generate once per match load. Not yet imported by app code.
- `NavGraph`: `nearest(p, maxDist=6, checkLos=true)`, `findPath(start, goal, outNodes, outLinks?)` (zero-alloc, cap 2000 expansions, `lastExpansions`), `searchPath` (cost or −1), `pathCost(a,b)` (cached Dijkstra, Infinity if unreachable), `costsFrom`, `linkBetween`, `sameComponent`, `inMain`; special-node maps `pickupNode`, `spawnNode`, `padNode`, `padTargetNode` (Int32Array); `mainScc`/`mainNodes`.
- `NavNode`: `pos` (feet), `links`, `pickup`, `spawn`, `pad`, `padTarget`, tactical `cover` (8-dir bitmask), `exposure` (0..1), `ledge` (8-dir bitmask); dirs `NAV_DIRS`. `NavLink`: `kind` walk|drop|jump|pad, `cost`, `length`, `action`, `speed`, `hint`.
- Traversal: walk → steer to `to`; drop → speed ≤ `link.speed`, push past `action`, ledge safety off; jump → speed ≤ `link.speed`, press jump within `JUMP_TAKEOFF_RADIUS` 0.25 m of `action` (or once past), steer to `to`; pad → walk onto pad node, zero input until grounded near `to`.
- Per map nodes/gen ms: proto 245/12, foundry 414/54, reactor 387/46, spire 394/23. `navDebugLines`/`navDebugColors` for DebugDraw.

## T3.9 Bot brain
- Wiring (also in `src/ai/BotManager.ts` header): nav generated once per map load (`generateNavGraph(map, col)`); per match: `new World(...)` → add player first (unless spectate) → `new BotManager(world, nav, config.difficulty, config.seed)` → `bots.addBots(config.botCount)` → `world.start()` (order matters). New BotManager for every match incl. rematch.
- Per tick: `builder.writeTo(player.cmd)` → `bots.update()` (no args) → `world.step()` → `world.drainEvents(evts)` → `bus.emit` each → **`bots.onEvents(evts)` every tick** (hearing/damage/deaths).
- Also `addBot(actor, difficulty?)`, `brainOf(id)`, `debug()` (per bot: name, state, target, goal, move mode, path, weapon, health/armor, stuck time, metrics travel/pads/voidDeaths/airSaves).
- `config/difficulty.ts`: §8.6 values + aim/flinch fields (VR accuracy caps: pulse@15 m ~11/25/40/50 %, rail@25 m ~5/9/20/27 % easy→nightmare). `config/botNames.ts`: original names (Kerf, Gloam, Patina, Shim, Ostra-9, Halcyon, Lichen, Scoria), `PLAYER_COLOR`.
- Perf: bots+world ≤ 0.042 ms/tick for 7 nightmare bots (desktop Node). Medium 4 bots 120 s: 18–23 kills/arena, 365–441 m travel/bot, max stuck 1.7 s.
- Known: in 7-bot nightmare bots live ~8 s, pulse gets ~90 % of kills (balance → M5). No rocket jumps.

## T3.10 Full match flow
- App states: boot, menu, loading, match (+paused flag), results. Boot = lobby + main menu behind DOM overlay ("Play on desktop" hides overlay; Enter VR starts XR; on XR end overlay shows "Resume in VR"). Start/Restart/Rematch → loading (fade, drop old session, colliders + nav (cached per map), session build, precompile, start, fade in; each step `await nextFrame()` with 60 ms timeout fallback). Rematch = seed + 1.
- Pause (Esc, Y, pointer-lock loss, tab hidden, XR visibility) → PauseMenu with explicit Resume (XR + desktop). `matchEnd` → results after 2.5 s. Last match config + settings persisted.
- Panels: desktop = camera children; XR = lazily follow head yaw; scoreboard world-locked while held (X / Tab). Announcements/scoreboard hide while a modal (pause/results, renderOrder 100, no depth test) is open. Spectate = chase cam behind first bot, HUD hidden.
- `src/app/ControllerNotice.ts`: "use your controllers" after 3 s of no controller / hand tracking only. `DesktopInput.resetLook()` added. `App.onUiSound` no-op hook (M4 wires audio). `botViews.onDeath` → small feet flash (deathBurst already on `kill`). `GameSession.setPauseDim` unused.
- `?debug=1` / `?nav=1` → nav graph lines.
- Smoke M3 (3 bots, spectate 90 s, each arena loaded twice): frags 8–15, draw calls 28–29 (peak 32), 2.3–3.1 ms/sim-s, no geometry/texture growth. `runSmoke({map:'proto'})` keeps the M2 scripted run.

## M3 review (T3.R)
- **Balance (overrides the ARCHITECTURE §4.8 / §4.9 tables)**: plasma `damage` 14 → 12, rail `damage` 100 → 90 (no one-shot on a fresh 100 hp spawn; 2 rails or rail + chip damage), pulse `haptic.intensity` 0.25 → 0.15, weapon pickups (`weaponShotgun/Plasma/Rocket/Rail`) `respawn` 12 → 5 s. Tests updated (`tests/sim/{weapons,projectiles,pickups}.test.ts`). Reason: in headless matches bots held a power weapon only 2–5 % of their alive time (one spawn per weapon, short lives), pulse took 85–99 % of kills at hard / Nightmare.
- **Foundry spawns**: spawn 2/3 moved from (∓8, 0, ∓18) (under the north catwalk, 1.4 m behind a support column that filled the first view) to (∓9.5, 0, ∓15); the `spawn()` helper takes an optional `yawOffset` (deg, added to face-centre) and this pair uses +23° so the (∓9, ∓9) pillar is off-axis.
- **Damage feedback**: `GameSession` uses `damage.amount` (health + armor removed) for the damage haptic and vignette pulse (min 10); the health / armor delta bookkeeping is gone.
- **Smoke**: `runSmoke({ map, bots, seconds, difficulty?, renderEverySec? })` (arena run; defaults medium / 5 s). `npm run smoke -- --perf` runs 7 Nightmare bots per arena for 60 s with a render every 0.5 s of sim time and applies the arena budgets (≤ 80 calls). Measured: peak 36 / 33 / 32 calls, Node sim 0.035–0.046 ms/tick.
- Review harness (not committed): `runBotMatch` from `tests/ai/bots.sim.test.ts` plus per-weapon kill / fire / hold time, pickups by kind, pad uses, spawn deaths < 2 s; spawn view probe = eye-height ray fan ±45° per spawn (flag < 5 m within ±30°).

## T4.5a Announcer clips
- `src/config/announcer.ts`: 27 `AnnouncerLineId`s (three/two/one/engage, first_blood, double/triple/quad_kill, massacre, streak_5/10/15, lead_taken/tied/lost, frags_3/2/1, time_5min/1min/10s, sudden_death, victory, defeat, draw, prepare, respawn_ready), `ANNOUNCER_LINES` {text, priority 1–10, file `audio/announcer/<id>.ogg`}, MIN_GAP 0.3 s, MAX_AGE 2 s, MAX_QUEUE 4, fallback rate 1.0 / pitch 0.6.
- `npm run gen:announcer` (espeak-ng en-us+m3 -s 145 -p 30 → ffmpeg pitch ×0.9, EQ, compressor, aecho, trim, loudnorm −16 LUFS, Opus 36k). 131 KB total, 0.46–1.65 s.

## T4.6 Comfort and feedback polish
- Vignette ramp start per level (`VIGNETTE_INNER_BY_LEVEL` low 0.40 / med 0.30 / high 0.22), release 0.2 s. `vignette.damageFlash(amount)` (works at level off), `vignette.snapTurnBlink()` (0.1 s).
- `fader.death()` (red 0.5, auto-clears within 1 s) replaces `fadeTo(FADE_RED,0.5,1)`; `fader.respawn(onDark?)` → promise.
- Haptics: `haptics.fire(hand, weaponId)` (pulse 0.15/18, shotgun 1.0/70, plasma 0.3/45, rocket 0.8/110, rail 1.0/22), `railReady(hand)`, `wheelDetent(hand)`, `damage(amount)` scales duration; `pulse(..., weak?)`.
- HitIndicators intensity `hitIntensity(amount)` 0.45→1.0.
- T4.7 TODO: add `Settings.snapBlink` and call `snapTurnBlink()` when on; replace GameSession call sites (death/respawn fades, damagePulse→damageFlash, h.pulse→haptics.fire).

## T4.5b Announcer playback
- `new Announcer(player, {clock?, onSubtitle?, minGap?, maxAge?, maxQueue?, maxPlay?})`: `enqueue(id)`, `onEvent(e, playerId)`, `update()` (per frame), `reset()` (pause/results), `dispose()`, `muted`, `onSubtitle(text, id)`, `currentLine`, `queued`; pure `announcerLineFor(e, playerId)`.
- `new WebAudioAnnouncerPlayer(ctx, destination, {baseUrl?, fetchFn?, speech?})`: `preload()`, `play`, `stop`; base URL = `import.meta.env.BASE_URL`; falls back to speechSynthesis.
- Wiring: after the gesture + AudioContext: player on `engine.announcerBus`, `preload()`, Announcer with `onSubtitle` → Announcements panel only if subtitles are wanted (Announcements already shows big text for the same events). `onEvent` for each drained event, `update()` per frame. `prepare`/`respawn_ready` unmapped (enqueue manually if desired).
- Mapping: countdown 3/2/1/0 → three/two/one/engage; firstBlood/multiKill/spree only for the player; lead_taken / lead_lost / lead_tied relative to the player (silent when bots trade lead); fragsLeft, timeWarning direct; overtime → sudden_death; matchEnd → victory/defeat/draw.

## T4.3 Viewmodel, bot and controller polish
- Chamfered full viewmodels (pulse 632, shotgun 616, plasma ~680, rocket 676, rail 564 tris; LOD ≤ 216). Fixed inside-out cylinder winding in `GeoBuilder.cyl`.
- XR hold: `GRIP_RAKE = -0.52` (~30°), `XR_PITCH = 0`, `XR_OFFSET = [0, 0, 0.07]`, per-weapon y offset `-WEAPON_MUZZLE[id][1]` so the muzzle lies exactly on the aim ray (tested). Headset tuning knobs: `XR_OFFSET[2]`, `GRIP_RAKE`.
- Bots: brighter bases, extra stripes (`ACC` shade), death pose (topple ~0.36 s, darken, sink 0.9 m; `DEATH_TIME = 0.8`, `deathFall`, `deathSink`); `onDeath` fires inside `sync` on the first dead frame. Still 10 draw calls.
- Off-hand "bracer wand" controller with wrist dock under the HUD quad; exports `HUD_TILT = 0.35` — **must match `Hud.attachToGrip` tilt** (T4.7 check). 2 draw calls per visible hand.

## T4.4 Audio engine, SFX, game audio, ambience
- `new AudioEngine(bank?)`: `prepare()` (pure-DSP bank render ~0.8 s in 5 ms slices; run at boot/loading), `init()` (from first gesture; idempotent), `resume()`, `setSuspended(bool)` (XR visibility), `setPaused(p)` (ducks sfx 0.2 / ambience 0.4), `setVolumes(settings)`, `play(id, opts)` (`followPos`, `delay`, `variant`, `ref`, `noJitter` + §4.17), `playBuffer`, `stop`, `stopId`, `isPlaying`, `setVoicePosition`, `ready`, `context`, `now`, `stats`, `busNode(bus)` (announcer bus for the Announcer player), `playAll()` / `cancelPlayAll()` (debug key G), `dispose()`.
- Per frame: `engine.setListenerFromMatrix(camera.matrixWorld)` → `gameAudio.update(dt)` → `engine.update(dt)`; `ambience.update(dt)`.
- `new Ambience(engine)`: `setTheme(themeId|null, fadeSec=2)` ('lobby' in menus, arena theme on load).
- `new GameAudio(engine, bus, world, {getOwnMuzzle: o => viewmodel.getMuzzleWorld(o)})` — **construct BEFORE `world.start()`**; `update(dt)`, `dispose()`.
- `App.onUiSound = id => engine.play(id, {bus: 'ui', noJitter: true})`.
- 47 SFX ids, normalised −1 dBFS with per-recipe gain; 24 spatial voices (10 HRTF) + 6 flat; priority/proximity/age stealing, per-sound caps, impact rate limit. Untuned by ear.

## T4.2 Effects polish (M4)
- Effects add 7 draw calls total (Beams, GlowSprites, 2 particle pools, rocket mesh, pickup BatchedMesh, FloorDiscs). No runtime material creation.
- `FxDirector(scene, camera, bus)` unchanged API: `playerMuzzle`, `sync`, `update`, `clear`, `dispose`, `debugSpawnAll`.
- New: `fx.setQuality('performance'|'balanced'|'quality')` — call at session creation BEFORE precompile (adds/removes pooled `fx.light`; light count change recompiles lit materials; 'performance' = 60% particle density). Also `setLightEnabled`, `getQuality`, public `deathBurst(x,y,z,hex)`, `peaks()`, `fx.particles.atlas/additivePeak/alphaPeak`.
- `MuzzleFlash` is `new MuzzleFlash(camera)`, `update(dt, ownMuzzle, glow)`, owns no mesh. `ProjectileViews.plasma` removed (plasma = sprites). PickupViews/JumpPadViews constructors changed; only FxDirector builds them.
- `window.__fx` debug handle (cleared on dispose).
- Precompile must cover: GlowSprites/FloorDiscs/Particles ShaderMaterials, pickup BatchedMesh, rocket mesh, point light.
- BatchedMesh needs WEBGL_multi_draw (else 1 call per pickup) — verify `renderer.info` on Quest.
- `GameSession.onBotDeath` feet flash now redundant with FxDirector chest death burst → T4.7 may remove it.
- Beams: rail glow beam skipped when >20 live beams (cap 32). Firefight peaks: additive 452/512, alpha 60/64, beams 29.
- Open: explosion billboards can clip floors; light intensities (explosion 110, rocket 16) tuned against pre-art bright arenas — recheck after T4.1.

## T4.1 Arena art & bake (M4)
- 5 themes fully styled (palettes, fog, light, `envIntensity`, `anim`, `sky.dome/glow/planet`). Optional Theme fields added.
- textures.ts: DataTextures (Node-safe); `getNoiseTexture()`, `getGlowTexture()`, `allTextures()`.
- materials.ts: Standard vs Lambert by quality; trim/pad unlit; glow anim via shared `LEVEL_TIME` uniform + per-material style uniform. DO NOT reassign `trim`/`accent` slots per object.
- Sky.ts (new): gradient, hashed stars, nebula, ringed planet (spire); dome hidden for roofed foundry/reactor.
- environment.ts: shared PMREM env map (RoomEnvironment); animation clock advances on render (no per-frame call needed). `Environment.apply()` drives sky dome + environmentIntensity.
- geometry.ts/bake.ts/LevelView: hidden-face culling, vertex compaction, vertex bake (1 m cells; 2 m in performance; bake also runs in performance — deviation from §2.5), lightGain 0.6, distance-weighted AO + 5 m canopy ray. `LevelView(map, quality)` sets env quality (performance: no env map, boosted hemi).
- T4.7 MUST: call `gr.environment.ensureEnvMap(gr.renderer)` right after creating GameRenderer and before `precompile()` (else 2–3 stale programs); after map build call `renderer.initTexture` over `allTextures()`.
- Numbers: tris 42.7k/51.0k/21.6k (foundry/reactor/spire), bake 17–64 ms, level draw calls 7, whole scene 27–30 (peak 32). Programs 29/31/31 (limit 32) → T5.1 prune programs.
- Open: repeating 1 m "locker" panel look on reactor walls / foundry pit walls.

## T4.7 Integration (M4)
- `src/app/AppAudio.ts` owns AudioEngine + Ambience + Announcer for app lifetime: `prepare()` at boot, `unlock()` (idempotent) on first pointerdown/click/keydown, Play-desktop / Enter-VR click, XR start; `setVolumes`, `setPaused`, `setSuspended`, `setTheme`, `onSubtitle`. `?mute=1`/autotest force master 0 but run all audio code (autotest unlocks at boot).
- GameSession builds GameAudio before start (getOwnMuzzle from viewmodel), forwards bus events to `announcer.onEvent`, resets announcer on pause/results/dispose. Subtitles only for lines without on-screen text (sudden_death, prepare, respawn_ready) when `settings.subtitles`.
- T4.6 call sites wired; `Settings.snapBlink` (default true; comfort tab — Knockback row moved to controls tab to keep ≤10 rows). Bot-death feet flash removed. First-spawn respawn blink skipped (App fade covers it). HUD_TILT matches Hud.attachToGrip.
- Renderer: env map ensured at construction; `precompile()` = ensureEnvMap → compileAsync (fallback compile) → initTextures (allTextures + all scene material/uniform textures). Quality changes apply in menu only (`syncMenuQuality`); refresh rate applies live in XR.
- Smoke asserts `programsStart === programs` (29→29 all arenas + firefight). debugHook: `programsStart`, `getState().programs`, `setPitch(rad|null)`, `holdSim(bool)`.
- `npm run screenshots` → test-results/screenshots/ (11 PNGs: 3 per arena, effects, lobby), port 4195.
- Headset-only: foveation/framebuffer/refresh rate, possible first-XR-frame program compile (XR render target colour space), BatchedMesh multi-draw, audio/haptics by ear/hand.

## M4 review (T4.R)
- `App.menuLight`: in the `quality` preset the menu keeps a zero-intensity `PointLight` in the scene (removed in `loadMatch` before the session's `FxDirector` adds its pooled light). Keeps the light count identical in lobby and match, so persistent materials compile one program set (quality preset 40–41 → 28–29 programs). Anything else that adds / removes lights must keep lobby and match counts equal.
- `AudioEngine` per-id caps (`maxVoices`) count both pools, but the replaced voice always comes from the requested pool (spatial vs flat); without a same-id voice there the newcomer allocates normally (cap + 1 at most).
- `Announcer.reset()` (pause / results / dispose) no longer clears the lead tracking; the `matchPhase: countdown` event does.
- Pickup respawn ring radius 0.33 (inside the pedestal's accent rim r 0.41, on the dark inner disc r 0.33).
- Debug hook: `__game.setSettings(partial)` (like a menu change: quality applies to the next match / the lobby; works in autotest), `__game.audioStats()` (copy of `AudioEngine.stats`).
- Review harnesses (scratchpad, not committed): SFX loudness = `renderVariant` per id → peak / RMS / K-weighted 100 ms max × recipe gain; voice load = real `World` + `BotManager` (7 Nightmare) + `GameAudio` + `AudioEngine` on the engine-test fake AudioContext advanced by the sim clock (onended emulated).

## Two pinned bots: retreat shuttle and drop link beside a parapet (soak, 2026-12-22)
- **Case A** (spire soak seed 6, bot 5, t = 865.5 s; the same loop on spire seed 15 and foundry seeds 21, 27): `retreat` needed a *visible* enemy. The way to the health / armor goal broke the line of sight, the state fell back to `seekItem`, whose best item lay on the other side and led back into view: a flip every 0.1-0.5 s, neither item reached, the bot was shot at t = 870.4 s.
- **Fix A** (`BotBrain.think`): `retreat` is kept without line of sight while the enemy is alive and remembered (`memoryTime`), health is below `retreatHealth` and the bot is still under way. The last condition matters: an unchanged goal never repaths while the follower is `active`, even when its path is finished, so holding on to a finished retreat would mean standing still. Tests: `tests/ai/retreat.test.ts`.
- **Case B** (foundry chained soak seed 4, match seed 105, bot 2, t = 176.2 s): carried past the opening of drop link 333 -> 248, the bot pushed against the parapet beside it; hits and stuck jumps moved it > 0.5 m and restarted the stuck clock. It was only ~1.4-1.8 m off the link's line: the 2.5 m limit of walk links would not have caught it, and clean drops stray up to ~2 m, so a distance threshold alone is the wrong test.
- **Fix B** (`steering.ts`, drop recipe): a grounded bot still above the target, more than `ARRIVE_RADIUS` off the link's line **and** with the straight way to it barred (hull trace, `hullPathClear`) is `lost` and repaths. Tests: `tests/ai/steering.test.ts` ("carried past the opening of a drop link").
- **Counterfactual** (original match bit-identical up to T, fix active from T on): A from 6 switch times 0.5-3 s after the start of the hang: no hang, heavy armor reached in 4 of 6 (the other two were shot on the way). B from 5 switch times 0.4-2.8 s after the start: no hang, on the lower floor 1.4-1.7 s later (original: 6.5 s after the start).
- **Soak**, 6 x 1800 s per seed, old (002f913) -> new. Seeds 1-6: 34 / 36 -> 34 / 36 runs clean (only A: 33, only B: 35). Seeds 1-48: 273 / 288 -> 273 / 288. The two bugs are gone (old: A in 4 runs, B in 1; new: none), **the overall rate of hangs is not lower**: other, older mechanisms show up in 3 distinct runs old and 8 new (few cases; chance is possible, a small increase is not ruled out). Chained runs of neighbouring seeds share matches (match seed = seed + 100 + match number), so the reactor chained hang of seeds 30-42 (bot 0, t = 88.95 s, old and new) is one case.
- **Still open**, all of them also hang when the old behaviour is switched on just before the hang, except where noted:
  - *Finished path, same goal*: the path is over (`active`, `done`) but the item was not reached (final approach cut short); the unchanged goal never repaths. Spire seed 2 (bot 1, t = 1703.7 s, ~2 m from a health pickup) and seed 20 (bot 3, t = 1372.1 s), reactor seed 35 (bot 3, t = 1455.0 s).
  - *Walk link with the way barred*: walk links only check the distance (2.5 m) and the level, not whether the way is free; sliding along the wall restarts the stuck clock. Reactor seed 2 (bot 1, t = 1754.7 s) and seed 48 (bot 6, t = 754.7 s), same wall, seed 2 on walk link 638 (64 -> 392); spire seed 8 (bot 6, t = 272.7 s, slid off the side of the ramp of walk link 1094). **Side effect of fix A**: with the old code the seed 8 bot was freed after ~2 s, because the retreat / seekItem flip happened to request a new path.
  - *Not analysed*: spire seed 32 (bot 6, t = 47.7 s, strafing in `hold`), reactor chained seeds 30-42.
- **Found on the way, not fixed** (`sim/damage.ts`): armor takes `ceil(amount * ARMOR_ABSORB)`, which is more than the whole hit when `amount` < 1 (edge of a blast), so the hit *heals* by up to almost 1. The soak reports it as "health 200.66" (old: spire seed 46, new: spire seed 45).
- **Balance sweep** old -> new within noise: nightmare vs hard 62 -> 63 %, hard vs medium 66 -> 65 %, medium vs easy 72 -> 70 % (largest single shift: spire 73 -> 66 %, ~2 sigma), nightmare hit rate 38 -> 38 %, weapon shares within 4 points.

## Bot on the wrong level (reactor soak, 2026-12-22)
- **Case**: reactor soak seed 1, bot 3 fell off the west balcony at t = 743.5 s with walk link 361 -> 340 current. Node 340 (-17.6, 4.0, -9.8) was then 4 m overhead: arrival needs |dy| <= 1.2 m, `lost` only looked at the horizontal distance, and an unchanged goal never repaths while a path is active. The bot turned on the spot below the node (no wall contact, no path request) until it was shot at t = 750.9 s; the escalation did not free it.
- **Why it never recovered**: `StuckDetector` measured 3-D distance, so its own `STUCK_JUMP` (0.8 m) counted as progress and repath / new goal were never reached. The same reset held a foundry bot at a wall for > 10 s (seed 2, t = 130.8 s).
- **Fix** (`steering.ts`): a grounded bot more than `ARRIVE_DY` outside the height range of its walk link is `lost` (jump and drop links already checked height); height counts as stuck progress only while grounded. Walk links stay within 0.4 m of their end heights on every map, so ramps and stairs are unaffected. Tests: `tests/ai/steering.test.ts` ("knocked off an upper level", "its own jumps on the spot are not progress").
- **Soak**, 6 x 1800 s per seed: seed 1 clean. Seeds 2-6: 28 of 30 runs clean (before: 27 of 30). Two different mechanisms remained, both fixed since (see "Two pinned bots" above): (a) spire seed 6, t = 865.5 s: retreat <-> seekItem flips with target visibility and the two items lie in opposite directions (seen before the fix on seed 4); (b) foundry seed 104 (chained), t = 176.2 s: a bot carried past the opening of drop link 333 -> 248 pushes against the wall and slides > 0.5 m under fire, freed after ~4.7 s (drop links have no sideways off-path check).

## T5.4 Bug bash (M5)
- **Audio in VR**: `AudioEngine.setXrActive(active)` (via `AppAudio.setXrActive`, called from `App.onXRStart` / `onXREnd`). While an XR session presents, the engine's `document` `visibilitychange` handler is ignored (the Quest Browser may report `document.hidden` in an immersive session); only the XR session's `visibilityState` (`App.onXRVisibility` -> `setSuspended`) suspends sound. Entering VR resumes a context left suspended by a stale hidden tab; leaving VR re-syncs to `document.hidden`. `App`'s own `visibilitychange` pause already required `!xr.presenting`. Test: `tests/audio/engine.test.ts` ("ignores document.hidden while an XR session is presenting").
- **Explosion comfort** (no new programs / draw calls: smoke 22 programs, 24-25 draw calls, firefight peak 26-28 as before). `Particles.ts` vertex shader: round sprites wider than ~0.6 x view depth dim to `PARTICLE_NEAR_DIM` (0.4) of their opacity (`vFade`, smoothstep 0.6..1.2 of size / depth), and are **lifted toward the eye** by `PARTICLE_LIFT_FRAC` (0.35 x size, at most `PARTICLE_LIFT_MAX` 1.2 m, never past half the depth) with screen position / size unchanged (the quad no longer hard-cuts into the pillar / wall behind the fireball). Streak sparks are untouched. `FxDirector`: camera-facing flash sprites (explosion star) are capped at 0.8 x eye distance and dimmed with `nearFlashFade(size, dist)`; the explosion's surface-bound shock ring and scorch glow are capped at ~2 x blast radius across (ring `radius * 3.2` -> `2.0`, scorch `2.4` -> `1.9`) and fade by view angle with `grazeFade(|n . dirToEye|)` (0 below 0.12, 1 above 0.40), which removes the flat stipple plane at grazing angles. Both helpers are exported and unit-tested (`tests/render/effects.test.ts`). `FxDirector.debugExplosion` + `__game.explodeAt(x, y, z, nx, ny, nz)` spawn one rocket explosion for screenshots; `__game.getState()` now also returns `geometries` and `textures`.
- **Loudness**: `death_bot` 0.7 -> 0.5, `ricochet` 0.4 -> 0.3, `jumppad` 0.7 -> 0.5 (`recipes.ts` gains).
- **Wall panels**: `getWideTexture(pattern)` (`textures.ts`): cached clone of the pattern texture sharing the pixel `Source` with `repeat` 0.5 (4 m per repeat). `materials.ts` uses it for the `wall` and `dark` slots when the theme pattern is `panels` (all three arenas); other slots keep the 2 m tile. Same shader program, one extra texture object (textures 21-22 -> 22-25 in a match, flat across rematches). Cost: half the texel density on those surfaces (256 -> 128 px/m): check bolt / seam sharpness on the Quest.
- **Soak** (`tests/balance/soak.ts`: stuck records carry a 7 s trace of the bot, `onTick` hook; `STUCK_LIMIT` 4.5 s, because the brain's own escalation is jump 1 s / repath 2 s / new goal 4 s). 6 x 1800 s sim (7 Nightmare bots per arena, continuous match + chained frag / time-limit matches): no NaN, no inconsistency, no heap growth (foundry 20.0 -> 20.3, reactor 21.3 -> 21.7, spire 22.5 MB), 14-15 ended matches per chained run, overtime and rules audit clean, kills 1077-1291 per run. Found and fixed: (1) foundry outer-wall ribs at z / x = +-16 (0.4 m deep, collidable) pinned strafing bots against the catwalk outer wall (5 stuck events > 5 s in one 30-min run) -> ribs are now visual only (`collide: false`, `foundry.ts`); (2) `BotBrain` engage <-> chase flicker when the target flickers in and out of view at long range (the bot reversed its path every 0.1-0.3 s and hovered ~6 s at its spawn) -> `ENGAGE_GRACE` 0.9 s keeps the engage state after losing the target. Balance tests unchanged.
- **Open from the soak**: the pinned reactor bot (seed 1, t = 744.6 s) and the `StuckDetector` jump reset are fixed, see "Bot on the wrong level" above.
- **Desktop flow sweep** (headless Chromium, autotest page + `__game`: per quality preset 5 cycles of start match -> sim 8 s -> pause / resume -> play to the frag limit -> results -> rematch -> menu, arenas rotating): 15 cycles, 0 console / page errors, programs 21-22 per match (23 on `quality`) and identical every cycle (the results screen adds 1 program, compiled when it is first shown, not mid-play), geometries 44-47 (per arena) and textures plateau at 25 from the second cycle on, no growth. The menu flow itself (arena / bots / difficulty cards) is not scripted; autotest starts directly in a match.
- Not verified headless: how the explosion reads in VR (the 3 m floor shot and an air burst were compared before / after in screenshots: fireball smaller and softer, ring no longer a stipple plane; thresholds `PARTICLE_NEAR_DIM`, `nearFlashFade` 0.6..1.2, `grazeFade` 0.12..0.40 are guesses for the Quest).

## T5.3 Settings, comfort, accessibility (M5)
- New settings: `botPalette: 'standard'|'colorblind'` (Graphics tab, next match). `defaultSettings()`. Every Settings key round-trip-tested (new key without test value fails suite); older saves load with defaults.
- Settings menu: "RESET DEFAULTS" on every tab (click arms "CONFIRM RESET?" for 3 s). Calibrate = 3 s countdown averaging head height → seated + offset; seated off resets offset.
- Recenter: `XRSessionManager` emits `recenter` from reference-space `reset`; `playerCommand.markRecenter/takeRecenter`; PlayerRig `applyRecenter` absorbs head jump (fixes recenter < 2 m being read as roomscale walking). Menu re-placed in front of head.
- Dominant-hand change while presenting re-attaches viewmodel + wrist HUD (`GameSession.applySettings`).
- Bot colours: arena-aware tables per palette (standard + Okabe-Ito colour-blind), hue ≥ 35° from arena accents, pairwise ΔE ≥ 18 (tested). `BASE_DARKEN` 0.55. Colour-blind adds 8 part-group neutral-tint pattern masks. BotViews still 10 draw calls.
- MainMenu cards: smaller thumbnail, description ≤ 3 lines, shortened at clause boundary (`blurbLines`).
- Subtitle-only lines: sudden_death, prepare, respawn_ready (`subtitleFor`).

## T5.2 Balance and bot tuning (M5)
- **Overrides ARCHITECTURE §4.8 / §4.9 / §8.6 / §9 item sets.** Weapons: pulse damage 8 → 4 (44 DPS sidearm; bot preference 0.45 → 0.25), shotgun damage 6 → 7 (84 per blast; bot ideal / max range 5 / 12 → 6 / 15, preference 0.7 → 0.8), plasma bot preference 0.7 → 0.8, rocket damage 100 → 85 (no one-shot) / splash 85 → 50 (radius 3.2 kept) / cooldown 0.85 → 0.95 / knockback 10 → 16 (rocket-jump impulse kept) / bot preference 0.85 → 0.75, rail bot minRange / idealRange 10 / 30 → 6 / 22. Pickups: mega respawn 60 → 45 s, heavy armor 45 → 35 s.
- **Items**: *spawn-side weapons*. Every arena now has at least 3 of each weapon pickup (foundry 14 weapon spots, reactor 13, spire 12, incl. the central ones), placed 4–8 m from every spawn, so a fresh spawn is armed within ~2.5 s. Reason: bots live 6–15 s and with one pickup per weapon they held a power weapon ~5 % of their life (pulse took 85–96 % of the kills at hard / Nightmare). The original central set (mega, heavy, central rocket / rail / plasma / shotgun) is listed first in every `pickups` array; `tests/maps/{foundry,spire}.test.ts` use the first of each kind for the "power items ≥ 6 m from spawns / rail ≥ 25 m from heavy armor" rules.
- **AI** (`src/ai/BotBrain.ts`): an engaged bot that strafes in place for 2 s without progress relocates (`HOLD_RELOCATE_STUCK`; before, a ledge could flip the strafe for 6 s); an engaged bot stops backing away from a too-close target after 0.6 s without progress (`HOLD_BACKOFF_STUCK`, backing into a wall). Difficulty profiles: medium `aimErrorDeg` 3.5 → 3.9 and `shotJitterDeg` 1.8 → 2.0; nightmare `aimTurnSpeedDeg` 640 → 800, `aimSmoothing` 0.05 → 0.04, `velEstimateTime` 0.12 → 0.1 (hit-rate caps unchanged; `tests/ai/aim.test.ts` bands still hold).
- **Harness** (`tests/balance/harness.ts`): `runTournament(map, difficulties[], seconds, seed, weaponOnly?, trace?)` — one bot per entry (up to 8, spectate), per-bot difficulty via `BotManager.addBots(1, d)`; returns frags by difficulty group, kills by weapon (from `kill.cause`), pickups by kind, shots / hits (all weapons and pulse only), damage, alive seconds, path-following stuck time and the bots' own `stuckWorst`. `weaponOnly` strips every other weapon each tick. `tests/balance/balance.test.ts` (always on, ~12 s) pins ladder / weapon share / item control / stuck / accuracy; `BALANCE_SWEEP=1 npx vitest run tests/balance/sweep.test.ts --disableConsoleIntercept` prints the long tables (`BALANCE_SEEDS`, `BALANCE_SECONDS`, `BALANCE_BOTS`); `BALANCE_VERBOSE=1` logs the short-run numbers.
- Metric notes: "frag share" counts every kill of a group (including kills inside the group); accuracy bands are quoted for the pulse rifle (all-weapon accuracy is higher: shotgun blasts and rail shots hit more often); "mega / heavy per minute" is the sum of both items (a 45 s mega can give at most 1.33 / min).

## T5.1 Performance pass (M5)
- Numbers and method: ARCHITECTURE §2.7 (desktop headless; Quest GPU / nav / bake figures still open). Programs in a match 28-29 -> 21-22 (target 24), allocations in the firefight 1.56 -> ~0.97 MB per sim-second, nav cold 127 / 212 / 148 -> 94 / 95 / 63 ms (Node), 0 particle drops / steals with 7 nightmare bots (alpha pool stays 64: peak 46-57).
- **API / behaviour changes**: `GameRenderer.releasePrograms()` (disposes every scene material plus the persistent ones, call before a recompile when the program keys change; `App.syncMenuQuality` and `App.loadMatch` (direct starts whose quality differs from the menu's) call it). `render/materials.ts`: `registerPersistentMaterial` / `unregisterPersistentMaterial` / `releaseStalePrograms` (the weapon-model singletons register themselves) and `shareGlowProgram(material)` (viewmodel / pickup glow reuses the level trim program). `render/effects/updateRange.ts`: `persistentRange(attr)` returns `upload(count)` (one persistent update range, `clearUpdateRanges` made a no-op): use it only for attributes always uploaded as `[0, count)`. `Particles.PARTICLE_SCREEN_CAP` (0.8) caps round sprites by view distance in the vertex shader. `weaponModels`: bot weapons use a separate `litInstanced()` Lambert material (never share one material between an `InstancedMesh` and a plain `Mesh`: three re-derives its program every draw and keeps both). Transparent `DoubleSide` materials set `forceSinglePass = true` (beams, hit indicators (now `DoubleSide`), lobby sign / holo / frame, ammo display). Normals are deleted from the glow / charge / trim / pad / visor geometries so they share a program with the other vertex-colour Basic materials; the hit-marker geometry gained normals (joins the reticle program); lobby pylons have a 1x1 white map.
- `DebugDraw` builds its line meshes lazily on the first `setVisible(true)` / `setNavVisible(true)` (`setMap` / `setNav` only store the data): no collider mesh and no LineBasic programs per match unless `?debug` / `?nav`.
- **Maps**: `nav.spacing` is now explicit on foundry (2.6503865661474344), reactor (2.8030595529069404) and spire (2.1): the values the auto-spacing loop converged to (same 416 / 394 / 394 nodes and links), so generation does one build instead of 2-3. If a map's geometry changes, delete the override or re-derive it (`generateNavGraph` without `spacing` prints the trail via the node count).
- **Sim loops**: `World.step`, `postStepMatch`, status, `spawnProjectile`, `unstick` and `bestAlternative` use indexed loops instead of `for...of` (identical behaviour; avoids iterator allocation in non-optimised tiers). `GameAudio` reuses one scratch `PlayOptions` object (`o()` / `at3` / `flat` / `playOwn`): the engine reads options synchronously and must never retain them (the test harness in `tests/audio/engine.test.ts` snapshots them).
- **Debug hook / smoke**: `__game.programReport()` (programs with keys, owning materials and materials holding more than one program), `sceneReport()`, `audioReady()`, `window.__perfMark(label)` hook called at `loop-start` / `loop-end` of the timed smoke loops (for profiler harnesses), `SmokeStats.particleDropped / particleStolen` for arenas. `npm run smoke` now asserts programs <= 24 per arena and no particle drops in `--perf`.
- Not done on purpose: nav generation stays one synchronous call behind the fader (warm 22-24 ms desktop, cold 63-95 ms; time-slice `buildLinks` / `addSamples` with a generator if Quest measures > 150 ms); lobby programs (about 5) stay compiled during a match; the remaining ~1 MB / sim-s of allocations is mostly V8 number boxing in not yet optimised code and three.js uniform uploads, not object churn.
- For T5.4: explosion comfort flash is untouched apart from the overdraw cap above (round sprites <= 0.8 x view distance); ring / glow coverage on nearby walls is still uncapped. Quest checks: ARCHITECTURE §2.7 last paragraph.
- `PickupViews` creates the BatchedMesh colour texture in its constructor (probe instance: add, `setColorAt`, delete). three keys the program on `batchingColor`, so the lazy first `rebuild` (after, or racing, the load-time precompile) compiled a second `pickup.batch` program mid-match (spire smoke 22 -> 23, intermittent). Any lazily created instance colour / instance matrix texture has the same effect: create it before the precompile.
