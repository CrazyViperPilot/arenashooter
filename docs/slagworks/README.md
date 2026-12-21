# SLAGWORKS · Industrial redesign

![The casting floor and blast furnace seen from the pit stairs](after-refinery.jpg)

The furnace marks north. Face it from the bridge and the freight gate is on your left, with the blue pressure vessels on your right. The two circular exhaust housings behind you mark the light armor bay. These landmarks work by shape even with colour turned down.

## In-game comparison

Each pair uses the same fixed camera, Balanced, 960 × 540 and the level clock at two seconds. The left column was rendered from `main` at `d9772a1`. The right column uses package 4. The last row stages seven opponents in the game renderer. The stills omit the HUD and rotating pickups. Click through for full size.

| Package 3 | Package 4 |
| --- | --- |
| ![Casting floor before](before-refinery.jpg) | ![Casting floor after](after-refinery.jpg) |
| ![North armor bay before](before-hearth.jpg) | ![Furnace and heavy armor bay](after-hearth.jpg) |
| ![South armor bay before](before-fans.jpg) | ![Twin extractors and crane](after-fans.jpg) |
| ![East wall before](before-pressure.jpg) | ![Pressure accumulators and plasma station](after-pressure.jpg) |
| ![West wall before](before-cargo.jpg) | ![Locked cargo gate and rail station](after-cargo.jpg) |
| ![Bridge stairs before](before-pit.jpg) | ![Bridge stairs and reinforced columns](after-pit.jpg) |
| ![Underside before](before-bridge.jpg) | ![Bridge flanges, cross members and work lights](after-bridge.jpg) |
| ![Pit wall before](before-casting.jpg) | ![Slag outlets, inspection covers and safe central deck](after-casting.jpg) |
| ![Crossfire before](before-fight.jpg) | ![Crossfire after](after-fight.jpg) |

## Design studies

The studies used the original bridge, pit and perimeter views. All production shapes are generated in TypeScript. The game loads no concept art or external assets.

| Study | Visual quality and identity | Three.js and VR cost | Orientation and opponents |
| --- | --- | --- | --- |
| A · The Blast Furnace | Strongest silhouette. The tapered hot jacket gives the hall a purpose. | Half a lathed vessel, layered bands and ports fit the wall. Existing emissive program. | A single north landmark. Keep bright ports above the sightline to heavy armor. |
| B · The Iron Cathedral | Repeating high braces communicate weight. Symmetry alone makes opposite walls look alike. | Repeated diagonal sections merge cheaply. Tall centre arches would intersect pad flights. | Use the four existing columns to frame lanes. Keep clear spans behind actors. |
| C · The Foundry Complex | Linked equipment suggests a continuing plant beyond the hall. | Equipment on every wall would add small triangles and overdraw. Keep the crane parked and fans static. | Distinct sectors, with quiet cladding below elevated machinery. |

The final design combines A's furnace, B's load-bearing frames and C's pressure loop, ducts and gantry. The crane runs on beams over the four main columns. Its hook hangs over the south floor at x = 5, z = 12.85. Both armor canopies retain their solid slabs. The vessel, angled frame and interlocking leaves form a closed assembly, while the gate uses horizontal shutters and a central ram.

## Construction and performance

- `foundry.ts` defines the solids and item layout. The visual pass in `foundryDetails.ts`, `foundryPlant.ts` and `foundryStructure.ts` writes into the same eight material streams as the room. `steelwork.ts` provides local frames, faceted profiles, plates and stencils. The details never enter the collision or navigation builders.
- The room side of the sealed shell keeps the original bake grid. Exterior faces use a single quad each. Grating appears on tread tops only. A continuous opaque steel web backs the bridge truss. Rail endpoints follow the original clips. Tiny lips, clamps and paint are visual relief.
- Existing procedural textures provide welds, fasteners, surface wear and scratches. Vertex tints, heat staining and carbon deposits use the existing bake. Slag moves at 0.24 m/s in opposite directions with darker margins. Both troughs remain cosmetic. No new lights, passes, texture fetches or animated meshes.
- Performance reduces vessel and fan segmentation, truss count, pipe runs, cover fittings and railing detail on the furnace. Both gameplay rail systems retain their full spans.

| Profile | Static triangles before → after | Static calls | Seven-bot triangles before → after | Calls | Programs |
| --- | ---: | ---: | ---: | ---: | ---: |
| Performance | 19,828 → 34,754 | 8 | 30,782 → 45,708 | 30 | 23 |
| Balanced | 44,218 → 55,558 | 8 | 55,176 → 66,516 | 30 | 24 |
| Quality | 44,218 → 55,558 | 8 | 55,176 → 66,516 | 30 | 24 |

The production harness sampled seven Nightmare bots after five simulated seconds at seed 3, at 480 × 270 on Chromium 158 with SwiftShader. Estimated peak live 2D texture payload across the map and preset cycle was 28.71 MB. The extra geometry increases vertex work and CPU bake cost, especially relative to the old Performance profile. The 15-load lighting check passed. The five SLAGWORKS loads took 1.34–5.97 seconds on this software renderer, with substantial CPU timing variation. The remaining device checks are sustained 72 Hz Balanced and 90 Hz Performance on Quest 3, thermal stability, stereo aliasing, first XR load and real GPU memory.

The production build and type check passed. Vitest reported 802 passing tests and nine skipped tests. The desktop smoke check initially timed out during entry. On an isolated retry with the original timeouts the match rendered, and a 90-second SLAGWORKS simulation with three bots recorded 11 frags, eight pad launches and 27 peak draw calls. Reloading held geometry and texture counts steady at 46 and 26.

## Traversal checks

The comparison against the reference checked all 101 generated brushes, 416 navigation nodes, 2,466 directed links, 10 spawns, 45 pickups, 27 bake lights, bounds, pad definitions and navigation settings for equality. The original stair wedges, clip volumes, supports, cover, power spots and intentional gaps remain in place.

The simulation uses gravity 18 m/s², 60 ticks per second and a 0.6 × 1.7 × 0.6 m moving box. Each centre launch starts at rest with no steering. The new test checks a conservative swept box for every tick against the bounds of all new faces in both detail levels. The four apex cameras use a 1.6 m eye height. The results describe nominal flights. Entering a trigger while falling, steering and combat impulses can change a trajectory.

| Launch | Peak foot Y | Peak head Y | Time to peak | Landing time | Landing error |
| --- | ---: | ---: | ---: | ---: | ---: |
| North pit → bridge | 10.0003 m | 11.7003 m | 1.183 s | 1.767 s | 2.5 cm |
| South pit → bridge | 10.0003 m | 11.7003 m | 1.183 s | 1.767 s | 2.5 cm |
| NE floor → deck | 6.0005 m | 7.7005 m | 0.817 s | 1.350 s | 3.7 cm |
| SW floor → deck | 6.0005 m | 7.7005 m | 0.817 s | 1.350 s | 3.7 cm |

## Reproduce

For the layout check use a sibling checkout named `arena-reference` at `d9772a1` with its dependencies installed. Use the repository toolchain and Playwright with Chromium on the module path. Run browser jobs sequentially on a CPU renderer. For identical reference views, copy the new screenshot script into a separate checkout of `d9772a1` and change the label from `final` to `before`.

```sh
npm ci
node scripts/lighting-benchmark.mjs ../arena-reference --check-layout
npm run typecheck
npm test -- --maxWorkers=2
npm run build
npm run test:lighting
npm run smoke
npm run screenshots:lighting -- final balanced '' foundry
```
