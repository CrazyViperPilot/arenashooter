// Greybox test map (ARCHITECTURE §9.6, M1 part: no pads / pickups yet).
import type { MapDef } from './MapDef';
import { box, cylinder, platform, ramp, stairs } from './helpers';

export const proto: MapDef = {
  id: 'proto',
  name: 'PROTO',
  description: 'Greybox test arena: ramp, stairs, steps and a pillar.',
  theme: 'grey',
  bounds: { min: [-15, -1, -15], max: [15, 8, 15] },
  killY: -6,
  prims: [
    // Floor (top at y = 0) and four 4 m walls inside the 30 x 30 footprint.
    box([-15, -1, -15], [15, 0, 15], 'floor'),
    box([-15, 0, -15], [15, 4, -14.5], 'wall'),
    box([-15, 0, 14.5], [15, 4, 15], 'wall'),
    box([-15, 0, -14.5], [-14.5, 4, 14.5], 'wall'),
    box([14.5, 0, -14.5], [15, 4, 14.5], 'wall'),
    // 2 x 1.5 x 2 m crate.
    box([-9, 0, 7], [-7, 1.5, 9], 'metal'),
    // 6 m ramp (26.6 deg) up to a 6 x 6 m platform at 3 m.
    ramp([0, 0, -10.5], [6, 3, -7.5], '+x', 'floor'),
    platform(9, -9, 6, 6, 3, 3, 'floor', { edgeGlow: true }),
    // 8 steps up to a 2 m ledge.
    stairs([-8.5, 0, -1.5], [-4.5, 2, 1.5], '-x', 8, 'metal'),
    platform(-11.5, 0, 6, 6, 2, 2, 'floor', { edgeGlow: true }),
    // Pillar.
    cylinder([0, 0, 0], 0.75, 4, 'dark'),
    // Step-up test blocks (0.4 m walkable, 0.6 m not).
    box([2, 0, 10], [4, 0.4, 13], 'trim'),
    box([5, 0, 10], [7, 0.6, 13], 'accent'),
  ],
  spawns: [
    { pos: [-13, 0, 13], yawDeg: -45 },
    { pos: [13, 0, 13], yawDeg: 45 },
    { pos: [-13, 0, -13], yawDeg: -135 },
    { pos: [13, 0, -13], yawDeg: 135 },
  ],
  dummySpots: [
    { pos: [-3, 0, -5], yawDeg: 0 },
    { pos: [4, 0, 5], yawDeg: 180 },
  ],
  pickups: [],
  jumpPads: [],
  lights: [],
  recommendedBots: [1, 3],
};
