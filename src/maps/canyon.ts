// Arena 10 - CONDOR CANYON (ARCHITECTURE §9.14): a deep gorge in bright daylight, a turquoise river and an arch of rock over it. +x east, -z north.
//
//   beach |river| rim 7.8 ____________ ramp      Four heights: 1 river bank 0, 2 shelf 3.6, 3 rim 7.8, and the flights above it.
//   0  pad|skyw.|   pad       | shelf           The river comes in from the north, turns east under the arch and leaves to the south;
//   ------+-----+--- neck --- | 3.6             whoever falls into it is gone. Two bends of rock face each other: the north one with
//   strip |  river (  ARCH  ) river |           the east strip, the south one with the west strip (its copy, turned by 180 degrees).
//   3.6   |---------- neck ---------| strip     Four crossings: the ford under the arch, the arch itself, a bridge at each strip.
//   shelf |        rim 7.8     |skyw.| pad      The condor line: six pads carry a runner once around the canyon, rim - beach -
//    ramp ‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾|river| beach     strip - rim, with a few steps between two flights.
//
// Everything a body can reach is symmetric. Surfaces of all `bare` prims and all decoration come from `builders/canyonDetails.ts`.
import type { PickupKind, Vec3T } from '../core/types';
import type { BakeLight, JumpPadDef, MapDef, PickupSpot, Prim, PrismPrim, SpawnDef } from './MapDef';
import { box, obb, prism, ramp, rotate180, type PrimOpts } from './helpers';

export type P2 = readonly [number, number];

// --- dimensions -------------------------------------------------------------------------------------------------------
export const OUT = 22;
/** Inner face of the outer walls. */
export const WALL = 21;
export const BANK_Y = 0;
export const SHELF_Y = 3.6;
export const RIM_Y = 7.8;
export const HEIGHTS = [BANK_Y, SHELF_Y, RIM_Y] as const;
/** Surface of the river. Nothing carries a body below it. */
export const RIVER_Y = -0.8;
export const BED_Y = -2.4;
export const KILL_Y = -2.6;
const TOP = 18;
/** Direction of the sunlight, the same as the key of the theme. */
export const SUN: Vec3T = [0.52, -0.7, -0.49];
/** Nobody flies higher than this. */
export const LID_Y = 15.6;
/** Handrails as in DEEP CALDERA: only a thin bar collides, shots pass above and below. */
export const RAIL_H = 0.9;
export const RAIL_BAR = 0.1;

const HIDDEN: PrimOpts = { visible: false };
const BARE: PrimOpts = { bare: true };
const both = (prims: readonly Prim[]): Prim[] => [...prims, ...rotate180(prims)];
const pair = (p: Vec3T): Vec3T[] => [p, [-p[0] + 0, p[1], -p[2] + 0]];

// --- rock ---------------------------------------------------------------------------------------------------------------
/** Convex columns between a straight back (z) and an edge given as [x, z] points from west to east. */
const alongX = (edge: readonly P2[], back: number, y0: number, y1: number): Prim[] => edge.slice(1).map((b, i) => {
  const a = edge[i]!;
  return prism([[a[0], back], [b[0], back], [b[0], b[1]], [a[0], a[1]]], y0, y1, 'floor', BARE);
});
/** The same against the east wall: edge as [z, x] points from north to south. */
const alongZ = (edge: readonly P2[], y0: number, y1: number): Prim[] => edge.slice(1).map((b, i) => {
  const a = edge[i]!;
  return prism([[a[1], a[0]], [WALL, a[0]], [WALL, b[0]], [b[1], b[0]]], y0, y1, 'floor', BARE);
});

/** Edges of the north bend. */
export const RIM_EDGE = {
  west: [[-10, -14.2], [-5, -14.2], [-3, -13.2]] as readonly P2[],
  east: [[3, -13.2], [4.6, -14.6], [7.4, -15], [9.6, -14.2]] as readonly P2[],
} as const;
export const BANK_EDGE: readonly P2[] = [[-6.6, -3.2], [-4, -2.7], [-1.7, -3.1], [1.7, -3], [4.5, -2.6], [7.2, -3.4], [9.4, -5.2]];
/** Half widths of the neck and the arch by distance from the middle, and the soffit of the arch. */
export const SPINE: readonly (readonly [number, number])[] = [[13.2, 3], [12.4, 3.1], [9.6, 3.2], [6.4, 2.8], [5.6, 2.65], [4.2, 2.4], [2.2, 2.1], [0, 2]];
export const SOFFIT: readonly (readonly [number, number])[] = [[6.4, 2.8], [5.6, 4.4], [4.2, 5.6], [2.2, 6.2], [0, 6.35]];
export const CAVE = { z: [9.6, 12.4], h: 3.2 } as const;
const widthAt = (z: number): number => SPINE.find((s) => s[0] === z)![1];
/** Piece of the spine between two distances north of the middle, with its underside at either end. */
const spine = (z0: number, z1: number, y0: number, y1: number): PrismPrim => {
  const end = (z: number, y: number): Vec3T[] => { const w = widthAt(z); return [[-w, y, -z], [w, y, -z], [w, RIM_Y, -z], [-w, RIM_Y, -z]]; };
  return { kind: 'prism', mat: 'floor', ...BARE, a: end(z0, y0), b: end(z1, y1) };
};
const rim: Prim[] = both([
  ...alongX(RIM_EDGE.west, -WALL, BED_Y, RIM_Y),
  prism([[-3, -WALL], [3, -WALL], [3, -13.2], [-3, -13.2]], BED_Y, RIM_Y, 'floor', BARE),
  ...alongX(RIM_EDGE.east, -WALL, BED_Y, RIM_Y),
]);
const neck: Prim[] = both([spine(13.2, 12.4, BED_Y, BED_Y), spine(12.4, 9.6, CAVE.h, CAVE.h), spine(9.6, 6.4, BED_Y, BED_Y)]);
const arch: Prim[] = both(SOFFIT.slice(1).map((b, i) => spine(SOFFIT[i]![0], b[0], SOFFIT[i]![1], b[1])));

/** Ramps: x and z ranges. */
export const RAMP = {
  bastion: { x: [-10, -6.6], z: [-11.8, -5.4] }, // bank -> bastion
  bank: { x: [9.4, 16], z: [-8.4, -5.2] }, // bank -> strip
  beach: { x: [16, WALL], z: [8.4, 14.9] }, // beach -> strip
  rim: { x: [9.6, 17.2], z: [-WALL, -17.5] }, // shelf -> rim
} as const;
export const BASTION: readonly P2[] = [[-10.4, -5.4], [-6.6, -5.4], [-6.6, -3.2], [-7.4, -2.3], [-9.4, -2.1], [-10.4, -2.9]];
export const FORD = 1.7;
const bank: Prim[] = both([
  ...alongX(BANK_EDGE, -15, BED_Y, BANK_Y),
  box([-10, BED_Y, -14.6], [-6.6, BANK_Y, -5.4], 'floor', BARE),
  box([9.4, BED_Y, -10], [16, BANK_Y, -5.2], 'floor', BARE),
  ...alongZ([[8.4, 16], [14.9, 16], [17.5, 15.6], [WALL, 16.2]], BED_Y, BANK_Y),
  prism([[-FORD, -3.1], [FORD, -3], [1.5, 0], [-1.5, 0]], BED_Y, BANK_Y, 'floor', BARE),
]);
export const SHELF_EDGE: readonly P2[] = [[9.6, -9.8], [10.8, -8.4], [16, -8.4]];
export const STRIP_EDGE: readonly P2[] = [[-WALL, 16], [-8.4, 16], [-5.2, 16], [-1.5, 16.4], [2.4, 16], [5.4, 16], [8.4, 16]];
const shelf: Prim[] = both([
  ...alongX(SHELF_EDGE, -WALL, BED_Y, SHELF_Y),
  ...alongZ(STRIP_EDGE, BED_Y, SHELF_Y),
  prism(BASTION, BED_Y, SHELF_Y, 'floor', BARE),
]);
const ramps: Prim[] = both([
  ramp([RAMP.bastion.x[0], BANK_Y, RAMP.bastion.z[0]], [RAMP.bastion.x[1], SHELF_Y, RAMP.bastion.z[1]], '+z', 'floor', BARE),
  ramp([RAMP.bank.x[0], BANK_Y, RAMP.bank.z[0]], [RAMP.bank.x[1], SHELF_Y, RAMP.bank.z[1]], '+x', 'floor', BARE),
  ramp([RAMP.beach.x[0], BANK_Y, RAMP.beach.z[0]], [RAMP.beach.x[1], SHELF_Y, RAMP.beach.z[1]], '-z', 'floor', BARE),
  ramp([RAMP.rim.x[0], SHELF_Y, RAMP.rim.z[0]], [RAMP.rim.x[1], RIM_Y, RAMP.rim.z[1]], '-x', 'floor', BARE),
]);

// --- steel ----------------------------------------------------------------------------------------------------------------
/** Footbridge from the bastion to the strip of the other bend. */
export const BRIDGE = { x: [-16, -10.4], z: [-5.2, -2.6], deck: 0.3 } as const;
/** Horseshoe skywalk: middle of its bend, radii, thickness; the platform joins its south leg to the rim. */
export const SKYWALK = { x: -12.4, z: -15.6, inner: 1.15, outer: 3.6, deck: 0.3, foot: -10, platform: { x: [-10, -5], z: [-14.2, -12] } } as const;
/** Point on the bend: 0 = the end of the north leg, 1 = of the south leg. */
export const onBend = (r: number, t: number): P2 => { const w = Math.PI * (1.5 - t); return [SKYWALK.x + r * Math.cos(w), SKYWALK.z + r * Math.sin(w)]; };
export const BENDS = 6;
const steel: Prim[] = (() => {
  const S = SKYWALK, y0 = RIM_Y - S.deck;
  return both([
    box([BRIDGE.x[0], SHELF_Y - BRIDGE.deck, BRIDGE.z[0]], [BRIDGE.x[1], SHELF_Y, BRIDGE.z[1]], 'grate', BARE),
    box([S.x, y0, S.z - S.outer], [S.foot, RIM_Y, S.z - S.inner], 'grate', BARE),
    box([S.x, y0, S.z + S.inner], [S.foot, RIM_Y, S.z + S.outer], 'grate', BARE),
    box([S.platform.x[0], y0, S.platform.z[0]], [S.platform.x[1], RIM_Y, S.platform.z[1]], 'grate', BARE),
    ...Array.from({ length: BENDS }, (_, i) => prism([onBend(S.outer, i / BENDS), onBend(S.outer, (i + 1) / BENDS), onBend(S.inner, (i + 1) / BENDS), onBend(S.inner, i / BENDS)], y0, RIM_Y, 'grate', BARE)),
  ]);
})();

// --- cover ------------------------------------------------------------------------------------------------------------------
/** Boulders and the balanced rock: middle, circumradius, foot, height, turn, taper. */
export const BOULDERS: readonly (readonly [number, number, number, number, number, number, number])[] = [
  [0, -7.9, 0.8, RIM_Y, 2.3, 0.4, 0.8], [3.4, -18.6, 1.15, RIM_Y, 1.5, 0.3, 0.72], [-3.2, -16, 0.95, RIM_Y, 1.25, 1.2, 0.72],
  [20.1, -1.2, 0.9, SHELF_Y, 1.4, 0.7, 0.75], [16.8, 16.4, 0.85, BANK_Y, 1.25, 0.2, 0.72], [7.9, -12.7, 0.9, BANK_Y, 1.3, 1.7, 0.72],
];
export const boulderOutline = (x: number, z: number, r: number, turn: number): P2[] => Array.from({ length: 7 }, (_, i): P2 => {
  const w = turn + (i * Math.PI * 2) / 7, k = r * (0.86 + 0.14 * Math.cos(i * 2.4 + turn * 5));
  return [x + k * Math.cos(w), z + k * Math.sin(w)];
});
const boulders: Prim[] = both(BOULDERS.map(([x, z, r, y, h, turn, taper]) => prism(boulderOutline(x, z, r, turn), y, y + h, 'wall', { ...BARE, taper })));
/** Walls of the ruin on the shelf: min, max. */
export const RUIN: readonly (readonly [Vec3T, Vec3T])[] = [
  [[12, SHELF_Y, -14.6], [15.4, SHELF_Y + 2.3, -14.1]], [[14.9, SHELF_Y, -14.1], [15.4, SHELF_Y + 1.7, -11.9]], [[12, SHELF_Y, -14.1], [12.5, SHELF_Y + 1.3, -13]],
];
/** Crates: min, max. */
export const CRATES: readonly (readonly [Vec3T, Vec3T])[] = [
  [[16.6, SHELF_Y, -3.9], [17.7, SHELF_Y + 1.1, -2.8]], [[-4.6, BANK_Y, -8.9], [-3.5, BANK_Y + 1.1, -7.8]], [[19.6, SHELF_Y, -16.2], [20.8, SHELF_Y + 1.2, -15]],
];
/** Dory on the north bank: middle, half size, yaw in degrees. */
export const DORY = { at: [7.6, -7], half: [1.7, 0.45, 0.7], yaw: 62 } as const;
const cover: Prim[] = both([
  ...RUIN.map(([a, b]) => box(a, b, 'wall', BARE)),
  ...CRATES.map(([a, b]) => box(a, b, 'metal', BARE)),
  obb([DORY.at[0], BANK_Y + DORY.half[1], DORY.at[1]], [...DORY.half], DORY.yaw, 'metal', BARE),
]);

// --- outer walls --------------------------------------------------------------------------------------------------------------
/** Stretches of the outer wall of the north bend: min and max in plan, height. Low, so that the canyon is seen from every level. */
export const RAMPARTS: readonly (readonly [number, number, number, number, number])[] = [
  [-10, -OUT, 9.6, -WALL, 8.8], [9.6, -OUT, OUT, -WALL, 9], [WALL, -WALL, OUT, -8.4, 6.2], [WALL, -8.4, OUT, 8.4, 4.8], [WALL, 8.4, OUT, OUT, 4.4], [16, WALL, WALL, OUT, 4.4],
];
const walls: Prim[] = [
  ...both([
    ...RAMPARTS.flatMap(([x0, z0, x1, z1, h]) => [box([x0, BED_Y, z0], [x1, h, z1], 'wall', BARE), box([x0, h, z0], [x1, TOP, z1], 'wall', HIDDEN)]),
    box([-16, BED_Y, -OUT], [-10, TOP, -WALL], 'wall', HIDDEN), // the river comes in here
  ]),
  box([-WALL, LID_Y, -WALL], [WALL, LID_Y + 0.4, WALL], 'wall', HIDDEN),
];

// --- handrails ------------------------------------------------------------------------------------------------------------------
const R = 0.06;
export const RAILS: readonly (readonly [Vec3T, Vec3T])[] = (() => {
  const S = SKYWALK, at = (t: number): Vec3T => { const [x, z] = onBend(S.outer - R, t); return [x, RIM_Y, z]; };
  return [
    [[S.foot, RIM_Y, S.z - S.outer + R], [S.x, RIM_Y, S.z - S.outer + R]],
    ...Array.from({ length: BENDS }, (_, i): readonly [Vec3T, Vec3T] => [at(i / BENDS), at((i + 1) / BENDS)]),
    [[S.x, RIM_Y, S.z + S.outer - R], [S.platform.x[1], RIM_Y, S.z + S.outer - R]],
    ...BRIDGE.z.map((z, i): readonly [Vec3T, Vec3T] => { const v = z + (i ? -R : R); return [[BRIDGE.x[0], SHELF_Y, v], [BRIDGE.x[1], SHELF_Y, v]]; }),
  ];
})();
const bar = ([a, b]: readonly [Vec3T, Vec3T]): PrismPrim => {
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]), nx = (-(b[2] - a[2]) / l) * R, nz = ((b[0] - a[0]) / l) * R;
  const end = (p: Vec3T): Vec3T[] => [[p[0] - nx, p[1] + RAIL_H - RAIL_BAR, p[2] - nz], [p[0] + nx, p[1] + RAIL_H - RAIL_BAR, p[2] + nz], [p[0] + nx, p[1] + RAIL_H, p[2] + nz], [p[0] - nx, p[1] + RAIL_H, p[2] - nz]];
  return { kind: 'prism', mat: 'metal', ...HIDDEN, a: end(a), b: end(b) };
};
const rails: Prim[] = both(RAILS.map(bar));

/** The prims by theme, for the builders of the visible surfaces. */
export const PARTS = { rim, neck, arch, bank, shelf, ramps, steel, boulders, cover, walls, rails } as const;
const prims: Prim[] = Object.values(PARTS).flat();

// --- spawns ---------------------------------------------------------------------------------------------------------------------
const spawns: SpawnDef[] = ([
  [19.4, SHELF_Y, -11.4], [11.4, SHELF_Y, -11.2], [-1.4, RIM_Y, -18.8], [8, RIM_Y, -19.4], [4.2, BANK_Y, -13], [-4.8, BANK_Y, -5], [18.8, SHELF_Y, 6.6],
] as Vec3T[]).flatMap(pair).map((pos): SpawnDef => ({ pos, yawDeg: Math.round((Math.atan2(pos[0], pos[2]) * 180) / Math.PI) }));

// --- pickups --------------------------------------------------------------------------------------------------------------------
const pickups: PickupSpot[] = [];
const add = (kind: PickupKind, ...spots: Vec3T[]): void => { for (const pos of spots) pickups.push({ kind, pos }); };
add('mega', [0, BANK_Y, 0]);
add('armorHeavy', [-14.8, RIM_Y, -15.6]);
add('weaponRail', [14.8, RIM_Y, 15.6], ...pair([0, RIM_Y, -4.6]));
add('weaponRocket', ...pair([19.6, BANK_Y, 19.4]), ...pair([-4.8, BANK_Y, -10.8]));
add('weaponPlasma', ...pair([-8, RIM_Y, -17]), ...pair([18.6, SHELF_Y, -1.9]));
add('weaponShotgun', ...pair([8.4, BANK_Y, -10.8]), ...pair([19, SHELF_Y, -18.8]));
add('armorLight', ...pair([0, BANK_Y, -11]), ...pair([13.6, SHELF_Y, -12.6]));
add('health', ...pair([20, SHELF_Y, 7]), ...pair([6.4, BANK_Y, -4.6]), ...pair([11, SHELF_Y, -15.8]), ...pair([5.6, RIM_Y, -19.8]));
for (const k of [0.25, 0.5, 0.75]) add('armorShard', ...pair([RAMP.rim.x[0] + (RAMP.rim.x[1] - RAMP.rim.x[0]) * k, RIM_Y + (SHELF_Y - RIM_Y) * k, -19.2]));
for (const x of [-14.6, -13.2, -11.8]) add('armorShard', ...pair([x, SHELF_Y, -3.9]));
add('ammoPulse', ...pair([5.4, RIM_Y, -16.4]), ...pair([17.2, SHELF_Y, -7.6]));
add('ammoShells', ...pair([-5, BANK_Y, -13.2]));
add('ammoCells', ...pair([20, SHELF_Y, 4]));
add('ammoRockets', ...pair([-7.6, RIM_Y, -13]));
add('ammoSlugs', ...pair([2, RIM_Y, -11.4]));

// --- jump pads ------------------------------------------------------------------------------------------------------------------
const twice = (d: JumpPadDef): JumpPadDef[] => [d, { ...d, pos: pair(d.pos)[1]!, target: pair(d.target)[1]! }];
const jumpPads: JumpPadDef[] = [
  // The condor line, once around against the clock: beach -> strip -> rim -> beach of the other side.
  ...twice({ pos: [18.6, BANK_Y, 17], radius: 0.75, target: [18.6, SHELF_Y, 2], apex: 4 }),
  ...twice({ pos: [18.4, SHELF_Y, -6], radius: 0.75, target: [6.5, RIM_Y, -17], apex: 4.3 }),
  ...twice({ pos: [-7.6, RIM_Y, -19.9], radius: 0.75, target: [-18.4, BANK_Y, -19.6], apex: 3 }),
  ...twice({ pos: [6, BANK_Y, -9.6], radius: 0.75, target: [0.2, RIM_Y, -11.4], apex: 3 }), // bank -> neck
  ...twice({ pos: [-8.2, SHELF_Y, -3.8], radius: 0.75, target: [-0.1, RIM_Y, -2.4], apex: 2.2 }), // bastion -> arch
];

/** Oil lamps in the caves; the sun does the rest. */
export const CAVE_LAMPS: readonly Vec3T[] = pair([0, 2.55, -11]);
const lights: BakeLight[] = [
  ...CAVE_LAMPS.map((pos): BakeLight => ({ pos, color: 0xffb468, intensity: 1.5, range: 6.5 })),
  ...pair([-4.6, -0.5, 1]).map((pos): BakeLight => ({ pos, color: 0x5fe0e0, intensity: 0.75, range: 9 })), // the river throws light under the arch
];

/** Way points on the ramps, which the grid of nodes misses. */
const chain = (points: readonly Vec3T[]): { from: Vec3T; to: Vec3T; kind: 'walk' }[] => points.slice(1).flatMap((b, i) =>
  pair(points[i]!).flatMap((from, k) => { const to = pair(b)[k]!; return [{ from, to, kind: 'walk' as const }, { from: to, to: from, kind: 'walk' as const }]; }));

export const canyon: MapDef = {
  id: 'canyon',
  name: 'CONDOR CANYON',
  description: 'A gorge under a blue sky: a rock arch over a turquoise river, glass skywalks on the rim, and pads that fly you once around it.',
  theme: 'canyon',
  bounds: { min: [-OUT, BED_Y, -OUT], max: [OUT, TOP, OUT] },
  killY: KILL_Y,
  prims,
  spawns,
  pickups,
  jumpPads,
  lights,
  nav: {
    spacing: 2.8,
    holdFlight: true,
    links: [
      ...chain([[0, BANK_Y, -4.6], [0, BANK_Y, -2.2], [0, BANK_Y, 0]]), // ford
      ...[-1, 1].flatMap((s) => chain([[1.4 * s, RIM_Y, -5.2], [2 * s, RIM_Y, -7.9], [1.4 * s, RIM_Y, -10.6]])), // around the balanced rock
      ...chain([[6.4, BANK_Y, -4.6], [3.4, BANK_Y, -3.7], [0, BANK_Y, -4.6]]),
      ...chain([[-9.6, SHELF_Y, -3.9], [-8.6, SHELF_Y, -5.2]]),
    ],
    exclude: [
      ...BOULDERS.flatMap(([x, z, , y, h]) => pair([x, y + h, z])),
      ...[...CRATES, ...RUIN].flatMap(([a, b]) => pair([(a[0] + b[0]) / 2, b[1], (a[2] + b[2]) / 2])),
      ...pair([DORY.at[0], BANK_Y + DORY.half[1] * 2, DORY.at[1]]),
    ].map(([x, y, z]) => ({ min: [x - 1.8, y - 0.2, z - 1.8] as Vec3T, max: [x + 1.8, y + 0.4, z + 1.8] as Vec3T })).concat([
      { min: [-OUT, 0, -OUT], max: [OUT, TOP, -WALL] }, { min: [-OUT, 0, WALL], max: [OUT, TOP, OUT] },
      { min: [-OUT, 0, -OUT], max: [-WALL, TOP, OUT] }, { min: [WALL, 0, -OUT], max: [OUT, TOP, OUT] },
    ]),
  },
  recommendedBots: [6, 10],
};
