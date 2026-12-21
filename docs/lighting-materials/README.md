# Graphics package 3 · Light, materials and atmosphere

[Open the comparison viewer](index.html) from a local checkout. GitHub shows the HTML source. Choose a map, camera and profile and drag the divider. The 60 pairs use 20 views across three profiles. These JPEGs live outside the game bundle.

The reference is `3a0a7d5` on `feature/enemy-animation-grounding`, which includes the enemy redesign from `735323e`. At capture time `main` was `c41a3eb` and lacked package 2. All comparisons below read **before → after**.

| Balanced · before | Balanced · after |
| --- | --- |
| ![Slagworks, original pit](before/balanced-foundry-pit.jpg) | ![Slagworks, warm pit and cool bridge](after/balanced-foundry-pit.jpg) |
| ![Cryo Reactor, original gallery](before/balanced-reactor-gallery.jpg) | ![Cryo Reactor, new gallery lighting](after/balanced-reactor-gallery.jpg) |
| ![Void Spire, original tower](before/balanced-spire-tower.jpg) | ![Void Spire, illuminated tower](after/balanced-spire-tower.jpg) |

### Seven-bot match frames

The animation harness follows a fighter in a running Nightmare match at seed 173. Each pair uses the same simulation tick and camera. These captures complement the fixed crossfire cameras in the viewer.

| Match · before | Match · after |
| --- | --- |
| ![Slagworks corridor, original](matches/before-foundry.jpg) | ![Slagworks corridor under cover](matches/after-foundry.jpg) |
| ![Reactor firefight, original](matches/before-reactor.jpg) | ![Reactor firefight against ceramic panels](matches/after-reactor.jpg) |
| ![Spire pickup, original](matches/before-spire.jpg) | ![Spire pickup against the night sky](matches/after-spire.jpg) |

## What changed in the three reviews

1. **Light and depth.** Uniform orange skylights competed with the pit in Slagworks. Cold work lights now lead across the bridge, with warm pools along both slag channels. The centre stays brown and walkable. In Cryo Reactor, light sources inside the opaque column could not reach the trench. Eight samples outside the shell now wash it in cyan. Void Spire uses an oblique key for the upper decks and longer shadow rays. Its ringed planet and horizon stay fixed.
2. **Materials.** The first pass still showed repeating locker doors, high-contrast grating and strong specular reflections on the landings. Rolled alloy, clipped painted panels, non-slip deck and ceramic use different joint spacing and finish. Rivets, service hatches, welding, scratches, lip wear and stains are deterministic. The wall and floor repeat is 4 m. Grate gaps retain colour at grazing angles. Cylinder sides close on integer texture repeats. A world-space multiplier breaks up the tiled albedo, with more soot low in the foundry.
3. **Readability and budget.** Recessed lamp banks replace long luminous ceiling strips. Small amber lamps mark reactor ramps. Gold columns and power strips identify the spire while open edges remain magenta. Pedestals receive a stronger linear multiplier than rail ornament. The first-person tour, five range cameras (2, 5, 10, 15 and 25 m), colour-blind patterns, weapon poses and moving match views were inspected. Visors, contact shadows, muzzle effects and hit flashes remain distinct. Fine distant grating still warrants stereo inspection.

The map comparison checks all non-visual map fields and the generated collision brushes. The 101, 60 and 43 brushes match the reference exactly. Layout, navigation, gameplay, UI, enemy geometry and animation code are unchanged.

## Rendering decisions

- The bake transforms hex light colours using Three's linear working space. One normal ray and eight fixed oblique rays measure near occlusion out to 2.1 m. Three directional samples attenuate the base fill independently of the local fixtures. Shadow rays run from the offset surface to the actual light. A smooth shoulder compresses energy above 1.45 by default. Lit multipliers stay in [0.30, 2.50].
- Local energy still modulates the lit albedo. The reduced global fill and more neutral key keep the local tints visible. The shared RoomEnvironment PMREM provides a broad reflection on all three maps. Its lower weight on Void Spire limits indoor reflections in space. Packed surfaces attenuate specular terms under cover. There are no extra real-time light sources, screen effects or render passes.
- Performance keeps Lambert, a single albedo fetch and 2 m bake cells. Balanced and Quality retain 1 m cells and Standard shading. Floor and wall materials sample a linear normal XYZ + roughness A texture once. Central differences wrap at both tile boundaries. Clipping the height signal suppresses grain on flat plates. Quality increases the normal scale from 0.68 to 0.90 and adds the same path on metal. The existing UV derivative frame handles opposite faces and slopes. Colour textures use sRGB and mipmaps.
- The unlit accent, trim and pad share a program with weapon glow. Only trim and accent use the arena animation clock. The old lit accent variant made room for the new packed shader. A second issue surfaced during direct Quality loads. The sky and fader compiled once with zero point lights and again with one. The existing zero-intensity stand-in now covers loading frames until the pooled effect light takes over synchronously.

| Arena | Fixed exposure | PMREM weight | Fog, metres | Baked lights | Static calls | Static triangles, Performance | Static triangles, Balanced / Quality |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Slagworks | 1.08 | 0.29 | 9–64 | 17 → 27 | 7 → 8 | 19,508 → 19,828 | 43,986 → 44,218 |
| Cryo Reactor | 1.00 | 0.22 | 10–62 | 17 → 35 | 7 → 7 | 20,710 → 21,390 | 52,154 → 53,242 |
| Void Spire | 1.04 | 0.26 | 12–79 | 14 → 17 | 7 → 7 | 12,002 → 12,770 | 22,670 → 23,790 |

## Desktop measurements

Chromium 152 headless with SwiftShader on the cloud CPU. The production build ran seven Nightmare bots at seed 3. Each row samples the first visit after five simulated seconds at 480 × 270. Calls and triangles refer to one desktop view. Map loads include frame waits, session construction, navigation, resource upload and compilation. The two builds ran sequentially. SwiftShader timings vary with CPU load. These single samples indicate cost but cannot isolate a change in headset load time.

| Profile | Arena | Calls | Triangles | Programs | Load ms | Estimated live 2D texture MB |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Balanced | Slagworks | 29 → 30 | 54,944 → 55,176 | 23 → 24 | 556 → 660 | 17.53 → 23.12 |
| Balanced | Cryo Reactor | 34 → 34 | 63,726 → 64,814 | 24 → 24 | 500 → 514 | 18.92 → 25.91 |
| Balanced | Void Spire | 30 → 30 | 34,700 → 35,820 | 24 → 24 | 382 → 376 | 18.92 → 25.91 |
| Performance | Slagworks | 29 → 30 | 30,462 → 30,782 | 23 → 23 | 962 → 1,416 | 18.92 → 25.91 |
| Performance | Cryo Reactor | 34 → 34 | 32,266 → 32,946 | 24 → 23 | 232 → 481 | 18.92 → 25.91 |
| Performance | Void Spire | 30 → 30 | 24,032 → 24,800 | 24 → 23 | 378 → 293 | 18.92 → 25.91 |
| Quality | Slagworks | 29 → 30 | 54,944 → 55,176 | 25 → 24 | 837 → 607 | 18.92 → 27.31 |
| Quality | Cryo Reactor | 34 → 34 | 63,726 → 64,814 | 26 → 24 | 427 → 471 | 18.92 → 28.71 |
| Quality | Void Spire | 30 → 30 | 34,700 → 35,820 | 26 → 24 | 301 → 273 | 18.92 → 28.71 |

The test starts in Balanced and retains textures across preset changes. The Performance rows include already cached textures. The last two Balanced cycles showed stable counts on each map, with 29 textures, 24 programs and 48 / 46 / 45 geometries. The estimate tracks live WebGL 2D allocations including mip levels, with 1 byte for R8, 8 for RGBA16F, 16 for RGBA32F and 4 otherwise. It excludes cube targets, transient renderbuffers, padding, multisampling and driver overhead. Actual GPU residency requires device tooling.

### Warm CPU cost in milliseconds

Median of seven alternating comparisons after a warm-up, on Node 24.22.3 without another render job. Each cell reports **bake time · total LevelView construction time**. Construction includes the bake, mesh building and culling, with material caches warm. It excludes navigation, shader compilation and GPU upload. The harness also compares the actual game and collision data.

| Profile | Slagworks | Cryo Reactor | Void Spire |
| --- | --- | --- | --- |
| Performance | 22 → 27 · 29 → 34 | 18 → 26 · 23 → 32 | 10 → 15 · 13 → 19 |
| Balanced | 39 → 48 · 48 → 58 | 37 → 52 · 49 → 65 | 15 → 23 · 22 → 29 |
| Quality | 39 → 47 · 50 → 57 | 37 → 51 · 48 → 64 | 15 → 23 · 21 → 30 |

## Verification

- Typecheck and production build passed. Vitest reported 794 passed and 9 skipped. Unit and integration tests cover deterministic colour and relief, tile boundaries, wrap orientation, numeric limits, occlusion, overlapping lights, clear fixture positions, UV closure, quality switching, shared texture sources and disposal.
- The existing smoke test passed without console or page errors on a separate run. A concurrent run timed out in the desktop check. The timeout and budgets were left unchanged. In 90 simulated seconds with three bots, Slagworks / Cryo Reactor / Void Spire recorded 27 / 25 / 26 peak calls and 50,684 / 59,660 / 30,956 triangles at the sampled frame. Each stayed at 24 programs before and after play. No map showed growth in geometry or texture counts on reload.
- The regular tour produced 11 views, the enemy tour 28, and the animation suite exercised 22 sequences including seven-bot matches. The lighting tour uses the actual renderer with fixed 960 × 540 cameras and the level clock at 2 s. Its staged crossfire uses seven fixed bots and two beam ribbons. The full simulation is covered separately by the match sequences. Five-frame lateral sequences advance 6.5 cm and 1/30 s per sample on both bridges, the foundry grate and the reactor tiles. No large brightness jumps were visible in these short samples.
- The HTML gallery was checked at 1,200 and 375 CSS pixels wide. All 120 stills decoded at the expected dimensions. The reference was captured with the same script against unmodified package 2 game code.

### Reproduce

Use the repository's Node toolchain and Playwright with Chromium on the module path. Run browser jobs sequentially on software rendering hosts. The production profile test uses the latest build. The two screenshot directories under this document contain only the labelled stills. The incremental motion samples and JSON metrics are regenerated under `test-results/`.

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run test:lighting
npm run smoke
npm run screenshots
npm run screenshots:bots
npm run screenshots:animations
npm run screenshots:lighting -- current
```

For the reference, use a separate checkout. The source module tour needs only the screenshot script from this branch. The profile harness against the old build reports the earlier Quality overrun.

```sh
git worktree add --detach ../arena-reference 3a0a7d5
cp scripts/lighting-{screenshots,budget}.mjs ../arena-reference/scripts/
(cd ../arena-reference && npm ci && node scripts/lighting-screenshots.mjs baseline)
node scripts/lighting-benchmark.mjs ../arena-reference
(cd ../arena-reference && npm run build && node scripts/lighting-budget.mjs)
```

## Quest 3 checks still open

No physical headset was available. Measure sustained frame times at 72 Hz Balanced and 90 Hz Performance in seven-bot matches, including heated-device runs. Check real texture residency, startup and map loads, first XR shader compilation, multi-draw support, foveation, specular shimmer, distant target visibility, contact shadows and the comfort of energy animation in stereo. The desktop results cannot establish those rates.
