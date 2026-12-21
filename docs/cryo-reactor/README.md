# CRYO REACTOR · Advanced Fusion Research Facility

![Fusion core and opposing access bridges from the trench lip](after-fusion.jpg)

The two ramps lead to the control room in the north and the sealed octagonal airlock in the south. The three pale cryostats mark the east plasma gallery. Five violet insulator stacks identify the west. The floor conduits lead back to the reactor base. [Service shafts 11–14](after-diagonal.jpg) occupy the corners.

## In-game comparison

These paired views use the same 960 × 540 cameras, Balanced lighting and a level clock of two seconds. The left column was rendered from `main` at `d48e3a2`. The last pair stages seven opponents and two beams. Open an image to inspect the full frame.

| Package 4 | Package 5 |
| --- | --- |
| ![Tank and bridge wedges](before-fusion.jpg) | ![Eight-pole fusion cage](after-fusion.jpg) |
| ![Gallery and rectangular lighting](before-gallery.jpg) | ![Gallery, hub and accelerator](after-gallery.jpg) |
| ![North wall](before-control.jpg) | ![Control room and instrument panels](after-control.jpg) |
| ![South wall](before-lock.jpg) | ![Containment lock and pressure dials](after-lock.jpg) |
| ![East wall](before-cryo.jpg) | ![Cryogenic plant and manifold](after-cryo.jpg) |
| ![West wall](before-power.jpg) | ![Power conversion array](after-power.jpg) |
| ![Flat cap](before-deck.jpg) | ![Radial lock plates around Mega Health](after-deck.jpg) |
| ![Trench and heavy armor socket](before-trench.jpg) | ![Coolant channels and drains](after-trench.jpg) |
| ![Access wedge](before-span.jpg) | ![Bridge cladding, side feeds and underside](after-span.jpg) |
| ![Ascent from the south](before-approach.jpg) | ![Ascent under the accelerator](after-approach.jpg) |
| ![Crossfire before](before-fight.jpg) | ![Crossfire after](after-fight.jpg) |

## Item and overhead views

| Mega Health and ammunition | Heavy armor |
| --- | --- |
| ![Mega Health](after-mega.jpg) | ![West trench](after-armor.jpg) |
| **Accelerator underside** | **Plasma gallery** |
| ![Accelerator](after-crown.jpg) | ![East station](after-station.jpg) |

The item, station and jump apex views use the actual pickup models, glows and floor effects with every pickup marked available for the shot. The paired comparisons show sockets only. The game retains its normal spawn and respawn rules.

## Design choices

The three concept studies used the original core and gallery images as proportion references. All production work is procedural. The game loads no concept art, additional textures or external models.

| Study | Identity and engineering | Three.js and VR | Combat and orientation |
| --- | --- | --- | --- |
| A · The Singularity | Alternating titanium shutters and white magnetic shoes give the central column a readable rhythm. The shoulders terminate at opposed collars. | A continuous dark liner allows opaque energy channels, with a rising pulse in the existing glow shader. | Narrow bright slits leave quiet intervals behind players. The circular machine identifies the centre from every approach. |
| B · Absolute Zero | Porcelain shells, frosted joints and return pipes suggest insulated pressure vessels. Broad white walls would weaken the silhouette. | Half profiles against the wall, faceted elbows and shared materials keep the cooling loop inexpensive. | Concentrating the bright vessels in the east distinguishes the plasma side. Darker service panels frame the fighting lanes. |
| C · The Accelerator | Radial beams join an annular magnet and return yoke to the walls and shafts. | The 24-segment ring is static. A low-amplitude travelling wave runs around the winding. No moving parts or transparent energy column. | The ring locates the deck overhead. The central aperture keeps the approach to Mega Health open. |

## Construction and traversal

- The core retains a solid 4.5 m collision radius. A 4.24 m opaque liner sits behind the eight field windows. Mechanical sockets and armoured panels fill the recess. The 6 m cap stays at 8 m. The floor inlays are at most 22 mm proud of the deck. Both ramps retain a continuous opaque web.
- The ceiling ring has a 23.64 m outside diameter and a 10.7 m opening. Its lowest crosspiece sits at 13.525 m. The eight radial feeds lead to the four main bays and the four diagonal shafts. The existing clock animates the trim. All changing light is confined to opaque materials.
- The room-facing bake grid stays at 1 m in Balanced and Quality and 2 m in Performance. Exterior shell faces use coarse quads. Performance reduces winding strips, vessel facets, pipe runs, louvres and surface fittings. Labels use strokes baked into the lamp geometry.
- The layout comparison checks actual brushes, light definitions, nodes, links and gameplay data across independent checkouts. All 60 brushes, 394 nodes, 2,399 directed links, 10 spawns, 43 pickups, four jump pads and 35 bake lights match the reference.
- Each launch starts at rest at the centre of its trigger. The test sweeps a 0.6 × 0.6 m footprint each simulation tick, extending past the 1.7 m physical body to a 2.0 m tracked eye plus 12 cm. It checks both detail levels and allows 25 mm for surface paint at the feet. The highest envelope clears the lowest overhead beam by 1.90 m. The linked apex views use a standard 1.6 m eye height. Steering, explosion impulses and off-centre launches can change the flight.

| Launch and apex view | Peak foot Y | Peak tracked eye Y | First grounded tick at 60 Hz | Horizontal target error |
| --- | ---: | ---: | ---: | ---: |
| [East → cap](after-apexEast.jpg) | 9.5002 m | 11.5002 m | 87 | 1.53 cm |
| [West → cap](after-apexWest.jpg) | 9.5002 m | 11.5002 m | 87 | 1.53 cm |
| [NW trench → west gallery](after-apexNW.jpg) | 5.5005 m | 7.5005 m | 78 | 6.36 cm |
| [SE trench → east gallery](after-apexSE.jpg) | 5.5005 m | 7.5005 m | 78 | 6.36 cm |

## Measurements

| Preset | Static triangles before → after | Static calls | Seven-bot triangles before → after | Calls | Programs |
| --- | ---: | ---: | ---: | ---: | ---: |
| Performance | 21,390 → 35,940 | 7 | 32,946 → 47,496 | 34 | 23 |
| Balanced | 53,242 → 59,298 | 7 | 64,814 → 70,870 | 34 | 24 |
| Quality | 53,242 → 59,298 | 7 | 64,814 → 70,870 | 34 | 24 |

The production harness samples the real match after five seconds with seven Nightmare bots, seed 3, at 480 × 270. Performance pays the largest increase in geometry (+14,550 triangles). It keeps the sector silhouettes, lettering and all eight magnetic modules. Balanced has 702 static triangles left under the 60,000 target. Add detail by replacing or simplifying parts.

The lighting budget passed all 15 map loads in Chromium with SwiftShader. The estimated live texture payload peaked at 28,711,163 bytes, unchanged from the reference. Repeating the Balanced cycle produced no growth in texture count, geometry count, texture payload or shader count. The five reactor loads took 1.67–7.41 seconds on the shared runner. The reference run on another host took 0.56–1.03 seconds. Host load and software rasterisation prevent a like-for-like timing comparison.

The production build and type check passed. The isolated test run passed 804 tests and skipped nine opt-in tests. During the 90-second three-bot smoke simulation the reactor recorded nine frags, 52 pickups and 15 jump pad events. Draw calls peaked at 25 in that scenario. Shader programs held at 24, with zero dropped particles and no non-finite state. The two load samples reported 45 geometries and 28 textures each.

The desktop smoke run passed on all arenas with no console or page errors. A first run timed out during desktop startup. The repeat used four CPU cores for SwiftShader with the original test limits.

### CPU cost on map load

The benchmark alternates the two checkouts in one Node process. Each number is the median of seven warm samples after one warm-up. Level construction includes the light bake. These times exclude shader compilation, bot navigation and GPU rendering.

| Preset | Light bake before → after | Level construction before → after |
| --- | ---: | ---: |
| Performance | 48 → 166 ms | 65 → 222 ms |
| Balanced | 93 → 236 ms | 122 → 305 ms |
| Quality | 100 → 234 ms | 132 → 303 ms |

The new parts add vertices with distinct face normals that need individual lighting samples. The extra CPU work happens when loading the map. All three medians remain below the project's 800 ms bake budget on this host.

## Reproduction

Use Node with the project dependencies and a Playwright installation with Chromium available. Run timing-sensitive tests separately from software rendering. For the layout comparison, install dependencies in the reference worktree too.

```sh
npm ci
git worktree add --detach ../arena-reference d48e3a2
(cd ../arena-reference && npm ci)
node scripts/lighting-benchmark.mjs ../arena-reference --check-layout
node scripts/lighting-benchmark.mjs ../arena-reference
npm run build
npm test -- --maxWorkers=1
npm run test:lighting
npm run smoke
npm run screenshots:lighting -- release balanced '' reactor
npm run screenshots:lighting -- profiles 'performance|quality' 'mega|fight|fusion|gallery' reactor
```

For the original views, copy the new lighting screenshot script into the disposable reference worktree and run the Balanced capture there. JPEGs go to `test-results/lighting/<label>/`.

## Quest 3 follow-up

The tests use desktop WebGL and simulated tracking. On a headset, check stereo depth at the inlays and signs, weapon and opponent contrast, head clearance during steered jumps, cold start, and sustained frame times with seven bots after thermal warm-up. The targets are 72 Hz Balanced and 90 Hz Performance.
