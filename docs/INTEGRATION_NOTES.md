# Integration notes (coordinator-maintained)

Running log of deviations from ARCHITECTURE.md and cross-task notes reported by implementation tasks. Read this after ARCHITECTURE.md; where it conflicts, this file wins.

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
