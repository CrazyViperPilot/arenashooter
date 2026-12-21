# Enemy animation and grounding · Graphics package 2

[Watch the paired sequences](comparison.mp4) · [Package 1 armour](../enemy-redesign/README.md)

The left half shows `5961eae`. The right half shows the new pose at the same tick. The clearest change is the side run at 00:04. The planted sole holds its position while the other heel lifts, the knee passes underneath the hip and the upper body leans into the run.

![Run in profile at matching simulation times, original above and articulated below](stride.jpg)

## What to watch

| Video time | Sequences | Motion cues |
| --- | --- | --- |
| 00:00 | Combat stance, approach, profile, backpedal | Offset feet, quiet weight shift, forward knee bend, alternating support |
| 00:08 | Strafe with live fire, reversal | Lateral push-off and braking under a stable sight line |
| 00:12 | Jump, pad, six-metre fall | Extension, suspended gait, staggered tuck, impact compression |
| 00:17 | Slagworks incline in both directions, bridge stairs, Void Spire ledge | Sole angle, tread height, contact fade and edge clipping |
| 00:25 | Pulse Rifle, Breacher, Ion, Hammerhead, Lancer | Short and heavy impulses, shoulder travel and the moving Breacher forend |
| 00:34 | Damage and death, seven-bot exchange | Flash, directional response, knee buckle, delayed torso fall and weapon drop |
| 00:39 | Slagworks, Cryo Reactor and Void Spire | Seven Nightmare bots per match, with normal AI, movement, weapon events and combat effects |

The reel is a sequence review. Playback speed varies between chapters so a short recoil and a longer traversal can both be inspected. Δt in the header is the simulation interval between distinct frames. The single-bot views omit combat effects to expose the grip and footwork. The seven-bot exchange stages a crossfire with all five weapon types. The last three views follow individual bots during seeded matches. The follow camera belongs only to the capture tool.

## Presentation pipeline

1. **Time and locomotion.** `GameSession` passes the interpolant and frame duration to `BotViews`. `BotAnimation` advances the cycle from measured horizontal travel and a speed-dependent stride length. A deterministic phase offset per actor keeps opponents out of step. Filtered forward and lateral components drive weight transfer and lower-body orientation continuously across sideways and reverse travel. The stance part of each cycle holds a world anchor within reach. The swing returns with a smooth trajectory, heel lift and independent boot pitch.
2. **Armour and joints.** `BotLegIK` uses the authored hip, knee and ankle offsets. A lateral tilt of the hinge plane and the forward solution of the cosine rule give a bounded knee angle. Both feet constrain pelvis height. The thigh uses the existing leg matrix. Two per-instance quaternions rotate lower-leg and boot vertices and their normals about the same pivots used by the CPU. The third byte of `finish` identifies the rigid segment. Paint masks, atlas, faceted normals, visor and accessibility colours remain in place.
3. **Support and shadows.** `BotGround` reuses visible collision brushes in a session-local spatial grid. It omits invisible clips, uses conservative cylinder footprints and replaces the stair movement wedges with visible treads. A downward trace per foot feeds placement and shading. A missing support near an edge allows one retry below the hull. `BotShadows` projects two soft quads per bot, clips to the receiving footprint and fades the contact with lift and death. The shared material uses normal alpha blending, depth testing, polygon offset and no depth writes. No screen-space pass, shadow map or scene raycast is needed.
4. **Flight and impact.** The grounded flag pauses the step cycle during flight. Vertical velocity, the pad event and flight time control extension and tuck. The simulation's land speed controls compression, with the previous vertical velocity as a fallback for small drops. Recovery damps the upward motion of the pelvis.
5. **Combat.** Fire events select five recoil envelopes. The shoulder frame cancels torso rotation before applying aim. Both hands follow the same axial recoil as the weapon. A vertex flag in the merged LOD lets the bot shader move the Breacher forend. The support arm shortens by the same stroke. Player models and pickup transforms are unchanged. Damage direction and amount drive a capped response alongside the original 80 ms flash.
6. **Death and reset.** Knees give way before the torso falls. The fall varies by actor. An airborne wreck descends visually toward the nearest deck. The existing burst callback, darkening, sink and 0.8 s lifetime remain in place. Spawn clears impulses and foot locks. The renderer never writes actor motion, damage, aim or collision state.

## Visual review

| Pass | Observation | Change |
| --- | --- | --- |
| 1 · Locomotion | The first articulated run held the trailing boot too flat and the lateral bound spread the legs too far. | Added heel rotation during swing, shortened lateral contact time and limited lateral reach. |
| 2 · Ground | The outside boot extended over the Spire ledge. Direct tread changes could lift the pelvis abruptly. | Inset stance contacts, retry under the hull, blend the swing toward the incline and damp upward recovery. |
| 3 · Combat | The first collapse stopped in a reclined pose. A missing alive-state update also left the damage flash stuck and suppressed the collapse in an intermediate build. | Restored alive tracking, delayed the torso fall, lowered the final angle of the gun and settled the back onto the deck. Rechecked the five grips during recoil and recovery. |

## Cost

| Submitted geometry | Package 1 | Package 2 |
| --- | ---: | ---: |
| Body, including both legs | 898 | 898 |
| Largest equipped model, Ion | 1,138 | 1,138 |
| Two visible contact quads per actor | 0 | 4 |
| Seven actors in the mixed-weapon fixture, triangles | 7,354 | 7,382 |
| Seven actors in the same fixture, calls per view | 10 | 11 |

The body count comes from the actual indexed buffers. The seven-bot figures are desktop WebGL measurements, subtracting a second render with only the bot batches hidden. Five armour groups, up to five weapon groups and a single shadow group fit the 12-call limit. The upper bound including contacts is 1,142 triangles per bot. Stereo cost still needs measurement.

### CPU time for seven actors

| Desktop replay | Median per step | p95 per step |
| --- | ---: | ---: |
| Package 1 · `5961eae` | 0.0074 ms | 0.0216 ms |
| Package 2 | 0.0252 ms | 0.0438 ms |

The difference between the two medians is **0.0178 ms for all seven actors together**. With an unrelated capture running concurrently, the new median rose to 0.0774 ms. Use the isolated runs for comparison.

The isolated replay uses headless Chromium on a Linux cloud host with a two-core CPU quota. The `seven` benchmark records 25 batches of 500 steps using `performance.now()`. Each step moves all seven actors by 4.5 cm, reversing every 60 frames. All five weapons are represented. The reported percentiles are over batch averages in milliseconds per step. The 1/90 s presentation interval is an input to the animation. The measurement includes fixture movement, `BotViews.sync` and `BotViews.update`, including ground queries, IK and CPU-side instance writes. It excludes AI, WebGL drawing and GPU time. Host scheduling can affect these results. Run the same command with the filter `'^seven$'` on each revision to repeat this measurement.

## Verification

- `npm run typecheck` and `npm run build` passed. `npm test` reported 789 passed, nine skipped by the existing sweep and soak gates, zero failures.
- `npm run screenshots` passed with 11 images at 1280 × 720, `npm run screenshots:bots` with 28 at 1440 × 900. `npm run screenshots:animations` passed on all three maps. One Playwright screenshot timed out during concurrent rendering. The isolated tour passed with the original timeout. The smoke run used Chromium 152 headless after a run with system Chromium reported an HTTP 404 in the console.

- The animation tour produced **333 paired samples across 22 sequences**. For every pair of sequences the first tick, tick interval, frame count, event counts and tracked actor's final position agreed. Camera placement uses the same deterministic rule on each side.
- The seven-bot exchange registered 44 fire events, 40 damage events and one kill. The three AI matches registered 158, 164 and 180 fire events respectively. These are counts from the simulated scenarios.
- Tests exercise the pose at 60, 72, 90 and 120 Hz, joint limits, foot locks, slope contact, flight, impacts, bounded recoil and damage, grip alignment, respawn, finite transforms, batch budgets and disposal on map changes.
- The smoke test passed with no console or page errors and no non-finite simulation state. The table shows whole-scene calls and resource counts from the three arena runs. The geometry and texture pairs compare repeated loads of the same arena.

| 90 s smoke scene with three bots | Peak calls | Programs | Geometries across loads | Textures across loads |
| --- | ---: | --- | --- | --- |
| Slagworks | 26 | 24 → 24 | 45 → 45 | 22 → 22 |
| Cryo Reactor | 25 | 24 → 24 | 45 → 45 | 23 → 23 |
| Void Spire | 26 | 24 → 24 | 45 → 45 | 23 → 23 |

## Reproduce

Use the project's installed dependencies and the Playwright setup used by `scripts/screenshots.mjs`. Set `NODE_PATH` and `PLAYWRIGHT_BROWSERS_PATH` when they live outside the project. Run the two captures serially. The baseline uses the same capture tool and its own copy of the original source.

```sh
base=$(mktemp -d)
git archive 5961eae src package.json | tar -xf - -C "$base"
ln -s "$PWD/node_modules" "$base/node_modules"
mkdir -p "$base/scripts"
cp scripts/animation-screenshots.mjs "$base/scripts/"
(cd "$base" && node scripts/animation-screenshots.mjs baseline)
npm run screenshots:animations -- final
cp -R "$base/test-results/animations/baseline" test-results/animations/
```

Compare matching numbered JPEGs and JSON metadata under `test-results/animations/{baseline,final}`. An optional regex selects scenes, for example `npm run screenshots:animations -- review 'side|jump|shotgun'`. Use the full tour for identical FX random-stream history. Each run uses seed 173, 60 Hz simulation, two 120 Hz presentation samples per tick and rasterization only at fixed intervals. The first saved sample is taken after the tick at zero-based index `begin` with interpolation factor 0.5. `step` gives the interval in simulation ticks. The arena trim clock stays fixed. Browser rendering time does not advance the world.

## Remaining checks

- A foot lock can release under a sharp turn, a hard stop or a reach limit. Tread placement approximates the sole with a footprint. Check very oblique approaches and seam crossings. Non-colliding decorative trim and pickup pedestals can obscure a contact. The two contact patches approximate short-range occlusion.
- The death pose has no full-body collision solver. Limbs may intersect nearby cover or steps. Hands retain the existing rigid grips. The simulated hit capsule, eye-based shot origin and pellet spread are unchanged.
- No physical headset was available. On Quest 3, profile both eyes with seven active bots in every arena at 72 Hz Balanced and 90 Hz Performance. Record CPU and GPU frame times, dropped frames, allocations and thermal behaviour over sustained matches. Inspect contact depth at grazing angles, foveated edges, flash comfort, rapid yaw changes, steep aim, pad landings, death and respawn.
