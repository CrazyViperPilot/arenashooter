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
