# Enemy redesign · Graphics package 1

The left column shows commit `222d8a1`. The right column uses the new instanced armour. Each pair uses the same camera, weapon, actor placement, palette, lighting and level clock.

![Helmet, shoulder, gauntlet and chest at two metres](helmet.jpg)

![Front, side, rear and three-quarter views](body.jpg)

## Visual review

The original 44 boxes produced a straight stance, a horizontal reach and two disconnected hands. Most of the body inherited the bot colour. The new design repeats a downward wedge across the brow, split chest plates, shoulders and knees. The visor, rear radiator and staggered boots give different cues for facing and direction.

| Pass | Body triangles | Observation and decision |
| --- | ---: | --- |
| 1 | 856 | The angled arms and tapered torso read clearly in profile. The brow occluded the visor and the chest plates crossed the underlying hull. |
| 2 | 910 | Recessing the optical housing, thickening the cheeks and bracing the stance resolved the most visible problems. This version exceeded the body budget and was discarded. |
| 3 | 894 | Moved waist ribbing into a small surface atlas and closed the back of the gauntlet. The side view still showed a sliver of the helmet through the cheek. |
| 4 | 898 | Flattened the outer cheek, corrected the radiator edges and distributed more identity paint around the thighs, shoulders and elbows. Kept the darker glove and single unlit slit. |

The material target was 60% steel, 25% identity and 15% mechanism. A diagnostic depth raster of the standing body at eight horizontal angles in 45° steps gave about 60%, 23% and 16% respectively, rounded independently. This estimate uses surface masks, includes the visor with paint and excludes the weapon. Actual visible areas change with pose. Arena lighting still colours reflections and diffuse light. The identity tint applies only to marked surfaces.

### Five weapons, three elevations

Rows show −32°, level and +32°. Columns within each half show Pulse Rifle, Breacher, Ion, Hammerhead and Lancer. The gloves use one rigid pose per weapon. Unit tests also intersect the weapon mesh with each glove and check the barrel direction at ±0.9 radians and level while turning.

![Both hands follow all five weapons at three elevations](weapons.jpg)

### Lighting and accessibility

Slagworks keeps cool shoulder plates against amber trim. Cryo Reactor has the lowest contrast on shadowed mechanical parts. Its warm and purple identity patches remain visible. In Void Spire the dark back can overlap a pillar, making both radiator rails important.

![Five identities in each arena](arenas.jpg)

![Seven bots in the colour-blind palette with part-specific neutral markings](palette.jpg)

### Distance

The following sheets show matching **crops** of 75° vertical FOV renders. From top to bottom the camera is 2, 5, 10, 15 and 25 metres from the line of bots. Each row has front, profile and rear poses. At 25 m a body spans about 40 pixels of a 900-pixel frame. Shoulders, leg spacing and broad markings survive. Fine vent and visor details are unreliable at that distance. The raw PNGs preserve the full field of view.

[Slagworks](foundry.jpg) · [Cryo Reactor](reactor.jpg) · [Void Spire](spire.jpg)

## Geometry and render cost

| Triangles per actor | Original | New |
| --- | ---: | ---: |
| Torso | 168 | 188 |
| Helmet | 72 | 128 |
| Visor | 24 | 8 |
| Arms, both | 120 | 264 |
| Legs, both | 144 | 310 |
| **Body** | **528** | **898** |
| With Pulse Rifle | 660 | 1,030 |
| With Breacher | 672 | 1,042 |
| With Ion | 768 | 1,138 |
| With Hammerhead | 708 | 1,078 |
| With Lancer | 624 | 994 |

The new mesh adds 370 triangles per bot or 2,590 per eye with seven bots. The seven-bot colour-blind shot measured 4,764 → 7,354 triangles and **10 → 10 draw calls** by subtracting an otherwise identical render without bots. A single Pulse bot costs six calls in both versions. All limits and existing tests are unchanged.

The four lit parts share one patched Lambert material. A single mipmapped R8 texture costs about 171 KiB including mip levels, with one texture lookup per lit armour fragment. Packed normals, colours, UVs and paint masks supplement float positions. The renderer precompiles the new program and uploads the texture at load. The atlas and geometry are session-owned. Pose matrices, response buffers and scratch objects are reused. No new lights, shadows, postprocessing, external models or dependencies.

## Verification

- `npm run typecheck`, `npm test` and `npm run build` passed. 768 tests passed, including seven new checks. Nine gated tests were skipped.
- `npm run smoke` passed in headless Chromium with SwiftShader. With three bots the arena peaks were 25, 24 and 25 calls. Shader programs stayed at 23 and geometry and texture counts were stable on reload.
- `npm run screenshots` completed all 11 game views after a serial rerun. The earlier attempts encountered a Vite preview lock and a Playwright screenshot timeout during concurrent software rendering.
- `npm run screenshots:bots -- final` produced 28 PNGs. The fixtures omit HUD, pickups, player model and combat effects to isolate the bots.
- Additional desktop checks used `__game.setSettings({ quality })` and `__game.runSmoke({ map, bots: 7, seconds: 60, difficulty: 'nightmare', renderEverySec: 5 })` in a 320 × 200 SwiftShader viewport. Quality also used the colour-blind palette. All nine runs had stable program counts (22–23), no NaNs and zero particle drops.

| Scene with seven Nightmare bots | Peak calls sampled | Balanced triangles | Performance triangles | Quality triangles |
| --- | ---: | ---: | ---: | ---: |
| Slagworks | 27 | 54,448 | 29,864 | 54,448 |
| Cryo Reactor | 25 | 62,700 | 31,152 | 62,716 |
| Void Spire | 28 | 32,848 | 22,172 | 32,864 |

Triangles are whole-scene final-frame samples. The desktop runs validate rendering and resource budgets. They cannot establish sustained headset frame rates.

## Reproducing the captures

Use the project's Node version with installed dependencies and the same Playwright setup as `scripts/screenshots.mjs`. Set `NODE_PATH` to the directory containing Playwright if installed globally. Run the following in the repository root. The temporary directory contains the original sources and shares the existing dependencies.

```sh
npm run screenshots:bots -- final
base=$(mktemp -d)
git archive 222d8a1 src package.json | tar -xf - -C "$base"
ln -s "$PWD/node_modules" "$base/node_modules"
mkdir -p "$base/scripts"
cp scripts/bot-screenshots.mjs "$base/scripts/"
(cd "$base" && node scripts/bot-screenshots.mjs baseline)
cp -R "$base/test-results/bots/baseline" test-results/bots/
```

Compare matching filenames under `test-results/bots/{baseline,final}`. An optional second argument filters names, for example `npm run screenshots:bots -- check 'close|weapons|spire-25'`. The JPEG sheets use identical crops and scale for each pair. The distance sheets enlarge the distant figures. The ordinary `npm run screenshots` tour covers the complete game.

## Files and remaining checks

- `src/render/BotViews.ts` owns the instancing, stance, grip transforms, flash and cleanup. `botArmor.ts` builds the indexed parts and patches the lit material. `botSurface.ts` generates the atlas.
- `scripts/bot-screenshots.mjs` and `package.json` add the pose tour. `tests/render/botArmor.test.ts` covers the new geometry and pose behaviour. `ARCHITECTURE.md`, `TASKS.md` and this directory record the results.
- The standing crown is about 1.71 m above ground. The 1.70 m hit capsule with 0.32 m radius stays unchanged. Outer shoulder bevels, hands, weapons and swinging boots can extend outside it. The shot origin remains the eye. Individual pellets retain their existing spread. Gloves have fixed bends, and the lower leg is built separately within one rigid leg batch. Knee articulation, foot placement on stairs and finger animation remain outside this package.
- On a physical Quest 3, profile both eyes during sustained seven-bot firefights in each arena at 72 Hz Balanced and 90 Hz Performance. Check CPU and GPU frame times, dropped frames, thermal throttling, first-frame shader behaviour, foveated edge shimmer, colour-blind recognition at 15–25 m, stereo holds at steep aim angles, flash comfort, collapse and respawn.
