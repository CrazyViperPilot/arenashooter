// Arena 6 - SUNKEN ARCHIVE (ARCHITECTURE §9.9): a round library under a dome in the deep sea. +x east, -z north.
// Levels: flooded reading room -2, main floor 0, tops of some shelves 3, ring gallery 4.5, crossed bridges 9.
//
//            N  balcony 9 / gallery 4.5 / stairs
//        NW /-----------|-----------\ NE        an octagon, 21.2 m from the middle to every wall
//          / \\  |      |      |  // \          radial shelf rows at 22.5, 45 and 67.5 degrees in every quarter
//         /    \\ \   (pool)  / //    \         NE and SW: rows 3 m high with planks, walkable from the gallery
//       W |======== globe, Mega =======| E      SE and NW: rows 3.6 m high, not walkable
//         \    // /     |     \ \\    /         behind each diagonal wall a study with two doors on the gallery
//          \ //  |      |      |  \\ /
//        SW \-----------|-----------/ SE
//                       S
//
// Everything is authored for one half and turned by 180 degrees, so the collision is fair for both sides. Diagonal parts use
// polar coordinates: an angle in degrees (0 east, 90 north), `r` metres outwards and `t` metres sideways, clockwise.
// `builders/archiveDetails.ts` draws the surfaces of all `bare` prims and adds everything that is only seen.
import type { PickupKind, Vec3T } from '../core/types';
import type { BakeLight, JumpPadDef, MapDef, MatSlot, PickupSpot, Prim, SpawnDef } from './MapDef';
import { box, cylinder, obb, rotate180, stairs, type PrimOpts } from './helpers';

// --- dimensions -------------------------------------------------------------------------------------------------------
export const OUT = 22;
export const WALL = 21.2; // inner radius (apothem) of the octagonal hall
export const POOL = 7.5; // apothem of the reading room
export const GALLERY = 17; // inner edge of the gallery
export const POOL_Y = -2;
export const TOP_Y = 3; // walkable shelves
export const TALL_Y = 3.6; // the other shelves
export const GALLERY_Y = 4.5;
export const BRIDGE_Y = 9;
export const SPRING = 12.4; // foot of the dome
const TOP = 18;
const RAIL_H = 1.1; // clip height; jump apex is 0.81 m
export const TAN = Math.tan(Math.PI / 8); // half a side of the octagon per metre of apothem
export const HALF_SHELF = 0.75;
export const DECK = 0.4; // thickness of gallery and bridges
export const GLOBE = { y: 4.9, r: 3 } as const;
export const STUDY = { half: 4, back: 25.7, ceiling: 7.7, door0: 1.3, door1: 3.7, head: 7.2 } as const;
export const BALCONY = { half: 3.9 } as const;
export const DOME = [[WALL, SPRING], [18.6, 13.8], [14.6, 15.2], [9.4, 16.4]] as const; // steps of the dome's clips: apothem, height

const rad = (deg: number): number => (deg * Math.PI) / 180;
const round = (v: number): number => Math.round(v * 1e4) / 1e4 + 0;
/** Point at polar position (angle, r, t) and height y. */
export function polar(angle: number, r: number, t: number, y: number): Vec3T {
  const c = Math.cos(rad(angle)), s = Math.sin(rad(angle));
  return [round(r * c + t * s), y, round(-r * s + t * c)];
}
/** Radial block: r0..r1 outwards, t0..t1 sideways. */
function block(angle: number, r0: number, r1: number, t0: number, t1: number, y0: number, y1: number, mat: MatSlot, opts: PrimOpts = {}): Prim {
  return obb(polar(angle, (r0 + r1) / 2, (t0 + t1) / 2, round((y0 + y1) / 2)), [round((r1 - r0) / 2), round((y1 - y0) / 2), round((t1 - t0) / 2)], angle, mat, opts);
}
const both = (prims: readonly Prim[]): Prim[] => [...prims, ...rotate180(prims)];
const HIDDEN: PrimOpts = { visible: false };
const BARE: PrimOpts = { bare: true };
/** All eight walls of an octagonal ring between two apothems. */
function octagon(r0: number, r1: number, y0: number, y1: number, mat: MatSlot, opts: PrimOpts): Prim[] {
  const h = Math.min(r1, OUT) * TAN - 0.02;
  return both([
    box([-OUT, y0, -Math.min(r1, OUT)], [OUT, y1, -r0], mat, opts),
    box([r0, y0, -r0], [Math.min(r1, OUT), y1, r0], mat, opts),
    block(45, r0, Math.min(r1, OUT), -h, h, y0, y1, mat, opts),
    block(-45, r0, Math.min(r1, OUT), -h, h, y0, y1, mat, opts),
  ]);
}

// --- shelves ------------------------------------------------------------------------------------------------------------
const PLANK_R = 13.4;
/** One shelf block. Its long sides carry the books, `top` says whether somebody can walk on it. */
export interface Shelf { angle: number; r0: number; r1: number; h: number; top: boolean }
/** Half of all shelves: 0-90 degrees is the north-east quarter (walkable), 0 to -90 the south-east one. */
const HALF_SHELVES: readonly Shelf[] = [
  { angle: 22.5, r0: 11, r1: 14.5, h: TOP_Y, top: true },
  { angle: 45, r0: 11.7, r1: 16.4, h: TOP_Y, top: true },
  { angle: 67.5, r0: 11, r1: 14.5, h: TOP_Y, top: true },
  { angle: 22.5, r0: 17.4, r1: 19.2, h: TOP_Y, top: false },
  { angle: 45, r0: 18.9, r1: WALL, h: TOP_Y, top: false },
  { angle: 67.5, r0: 17.4, r1: 19.2, h: TOP_Y, top: false },
  { angle: -22.5, r0: 10.8, r1: 13, h: TALL_Y, top: false },
  { angle: -45, r0: 11.7, r1: 15.8, h: TALL_Y, top: false },
  { angle: -45, r0: 18.6, r1: WALL, h: TALL_Y, top: false },
  { angle: -67.5, r0: 14, r1: 18.6, h: TALL_Y, top: false },
];
export const SHELVES: readonly Shelf[] = [...HALF_SHELVES, ...HALF_SHELVES.map((s) => ({ ...s, angle: s.angle + 180 }))];
// Walkable rows are two blocks: bots need a node on either side of a plank, whatever the grid.
const shelves: Prim[] = SHELVES.flatMap((s) => (s.top ? [[s.r0, PLANK_R], [PLANK_R, s.r1]] : [[s.r0, s.r1]])
  .map(([a, b]) => block(s.angle, a!, b!, -HALF_SHELF, HALF_SHELF, 0, s.h, 'dark', BARE)));

/** Rows below the flights to the balconies: no lamp on their inner end, it would stand in the way. */
export const UNDER_FLIGHT: readonly number[] = [-67.5, 112.5];

/** Planks between the tops: middle of the gap, direction and half length. */
export const PLANKS = [22.5, 45, 202.5, 225].map((a) => ({ angle: a, r: PLANK_R, half: 0.75 }));
const planks: Prim[] = PLANKS.map(({ angle, r, half }) => {
  const mid = angle + 11.25, span = r * Math.sin(rad(11.25));
  return block(mid, r * Math.cos(rad(11.25)) - half, r * Math.cos(rad(11.25)) + half, -span + 0.3, span - 0.3, TOP_Y - 0.2, TOP_Y, 'dark', BARE);
});

// --- floors, walls, dome ------------------------------------------------------------------------------------------------
const floors: Prim[] = [
  box([-POOL, -2.4, -POOL], [POOL, POOL_Y, POOL], 'floor', BARE),
  ...both([
    box([-OUT, -2.4, -OUT], [OUT, 0, -POOL], 'floor', BARE),
    box([POOL, -2.4, -POOL], [OUT, 0, POOL], 'floor', BARE),
    // The corners of the square opening make the reading room an octagon.
    ...[45, -45].map((a) => block(a, POOL, 10.7, -3.2, 3.2, -2.4, 0, 'floor', BARE)),
  ]),
];

const S = STUDY;
/** Outer wall. Windows are clips, so the bake lets the light of the sea through them. */
export const WINDOW = { half: 6.4, y0: 5.5, y1: 11.6 } as const; // in the four straight walls
export const ROSE = { half: 3.4, y0: 8.7, y1: 11.9 } as const; // above the studies
const walls: Prim[] = both([
  // North and east.
  box([-OUT, 0, -OUT], [OUT, WINDOW.y0, -WALL], 'wall', BARE),
  box([-OUT, WINDOW.y1, -OUT], [OUT, SPRING, -WALL], 'wall', BARE),
  box([-WINDOW.half, WINDOW.y0, -OUT], [WINDOW.half, WINDOW.y1, -WALL], 'wall', HIDDEN),
  ...[-1, 1].map((s) => box([Math.min(s * WINDOW.half, s * 10), WINDOW.y0, -OUT], [Math.max(s * WINDOW.half, s * 10), WINDOW.y1, -WALL], 'wall', BARE)),
  box([WALL, 0, -10], [OUT, WINDOW.y0, 10], 'wall', BARE),
  box([WALL, WINDOW.y1, -10], [OUT, SPRING, 10], 'wall', BARE),
  box([WALL, WINDOW.y0, -WINDOW.half], [OUT, WINDOW.y1, WINDOW.half], 'wall', HIDDEN),
  ...[-1, 1].map((s) => box([WALL, WINDOW.y0, Math.min(s * WINDOW.half, s * 10)], [OUT, WINDOW.y1, Math.max(s * WINDOW.half, s * 10)], 'wall', BARE)),
  // Diagonals: closed below, two study doors on the gallery, a rose window above.
  ...[45, -45].flatMap((a) => [
    block(a, WALL, WALL + 0.8, -8.9, 8.9, 0, GALLERY_Y - DECK, 'wall', BARE),
    block(a, WALL, WALL + 0.4, -S.door0, S.door0, GALLERY_Y - DECK, S.head, 'wall', BARE),
    ...[-1, 1].map((s) => block(a, WALL, WALL + 0.4, Math.min(s * S.door1, s * 8.9), Math.max(s * S.door1, s * 8.9), GALLERY_Y - DECK, S.head, 'wall', BARE)),
    block(a, WALL, WALL + 0.4, -8.9, 8.9, S.head, ROSE.y0, 'wall', BARE),
    ...[-1, 1].map((s) => block(a, WALL, WALL + 0.4, Math.min(s * ROSE.half, s * 8.9), Math.max(s * ROSE.half, s * 8.9), ROSE.y0, SPRING, 'wall', BARE)),
    block(a, WALL, WALL + 0.4, -ROSE.half, ROSE.half, ROSE.y0, ROSE.y1, 'wall', HIDDEN),
    block(a, WALL, WALL + 0.4, -ROSE.half, ROSE.half, ROSE.y1, SPRING, 'wall', BARE),
    // Study: floor, back, sides, ceiling.
    block(a, WALL, S.back + 0.3, -S.half - 0.3, S.half + 0.3, GALLERY_Y - DECK, GALLERY_Y, 'floor', BARE),
    block(a, S.back, S.back + 0.3, -S.half - 0.3, S.half + 0.3, GALLERY_Y, S.ceiling, 'wall', BARE),
    ...[-1, 1].map((s) => block(a, WALL + 0.4, S.back, Math.min(s * S.half, s * (S.half + 0.3)), Math.max(s * S.half, s * (S.half + 0.3)), GALLERY_Y, S.ceiling, 'wall', BARE)),
    block(a, WALL + 0.4, S.back + 0.3, -S.half - 0.3, S.half + 0.3, S.ceiling, S.ceiling + 0.3, 'wall', BARE),
  ]),
]);
const dome: Prim[] = [
  ...DOME.flatMap(([r, y], i) => octagon(r, r + 9, y, DOME[i + 1]?.[1] ?? 17.4, 'wall', i === 0 ? BARE : HIDDEN)),
  box([-OUT, 17.4, -OUT], [OUT, TOP, OUT], 'wall', HIDDEN),
];

// --- globe ----------------------------------------------------------------------------------------------------------------
/** The sphere collides as a stack of discs inside its skin; the stand carries it out of the water. */
const globe: Prim[] = [
  cylinder([0, POOL_Y, 0], 1.3, 0.5, 'metal', BARE),
  cylinder([0, POOL_Y + 0.5, 0], 0.6, 3.5, 'metal', BARE),
  ...([[-3, -2, 1.7], [-2, -1, 2.55], [-1, 1, 2.95], [1, 2, 2.55], [2, 3, 1.7]] as const).map(([a, b, r]) => cylinder([0, GLOBE.y + a, 0], r, b - a, 'metal', BARE)),
];

// --- gallery, bridges, stairs -------------------------------------------------------------------------------------------------
/** Flights: 1 main floor -> gallery (N, S), 2 along the E and W gallery, 3 gallery -> bridge, 4 shelf tops -> gallery. */
export const FLIGHT = {
  main: { half: 1.6, z0: -9.7, z1: -GALLERY },
  side: { x0: 14.4, x1: GALLERY, z0: -0.2, z1: 7.1, land: 9.64 },
  upper: { half: 1.3, x0: 9.7, x1: GALLERY },
  short: { a0: 14.5, a1: GALLERY, b0: -6.4, b1: -4.8 },
  pool: { half: 1.6, x0: 4.1, x1: POOL },
} as const;
const F = FLIGHT;
/** The visible triangle of the landing beside the gallery, and the short flights, for the detail builders. */
export const F_LAND = { x0: 14.4, z0: 17 * TAN, z1: 9.64 } as const;
export const F_SHORT = FLIGHT.short;
const L = GALLERY * TAN; // half length of the inner gallery edge on every side
const gallery: Prim[] = both([
  // Three slabs: the middle one gives bots a node right at the head of the stairs.
  ...[[-8.9, -F.main.half], [-F.main.half, F.main.half], [F.main.half, 8.9]].map(([a, b]) => box([a!, GALLERY_Y - DECK, -WALL], [b!, GALLERY_Y, -GALLERY], 'floor', BARE)),
  box([GALLERY, GALLERY_Y - DECK, -8.9], [WALL, GALLERY_Y, 8.9], 'floor', BARE),
  ...[45, -45].map((a) => block(a, GALLERY, WALL, -8.9, 8.9, GALLERY_Y - DECK, GALLERY_Y, 'floor', BARE)),
  box([F.side.x0, GALLERY_Y - DECK, F.side.z1], [GALLERY, GALLERY_Y, F.side.land], 'floor', BARE), // landing of the side flight
  // Columns under the edge.
  cylinder([-4.4, 0, -17.4], 0.35, GALLERY_Y - DECK, 'wall', BARE),
  cylinder([4.4, 0, -17.4], 0.35, GALLERY_Y - DECK, 'wall', BARE),
  cylinder([17.4, 0, -3.3], 0.35, GALLERY_Y - DECK, 'wall', BARE),
  ...[45, -45].flatMap((a) => [-3.4, 3.4].map((t) => cylinder(polar(a, 17.4, t, 0), 0.35, GALLERY_Y - DECK, 'wall', BARE))),
]);
/** One straight flight in `n` parts, each with solid masonry below: bots need nodes near the head and the foot, whatever the grid. */
function flight(up: '+x' | '-x' | '+z' | '-z', from: number, to: number, half: readonly [number, number], y0: number, y1: number, steps: number, n: number, mat: MatSlot, solid: boolean, opts: PrimOpts): Prim[] {
  return Array.from({ length: n }, (_, i): Prim[] => {
    const at = (k: number): number => round(from + ((to - from) * k) / n), y = (k: number): number => round(y0 + ((y1 - y0) * k) / n);
    const a = Math.min(at(i), at(i + 1)), b = Math.max(at(i), at(i + 1)), x = up[1] === 'x';
    const min: Vec3T = x ? [a, y(i), half[0]] : [half[0], y(i), a], max: Vec3T = x ? [b, y(i + 1), half[1]] : [half[1], y(i + 1), b];
    return [stairs(min, max, up, steps / n, mat, opts), ...(solid && i > 0 ? [box([min[0], y0, min[2]], [max[0], y(i), max[2]], opts.skirt ?? mat)] : [])];
  }).flat();
}
const flights: Prim[] = both([
  ...flight('-z', F.main.z0, F.main.z1, [-F.main.half, F.main.half], 0, GALLERY_Y, 18, 3, 'floor', true, { skirt: 'wall', cell: 1.6 }),
  ...flight('+z', F.side.z0, F.side.z1, [F.side.x0, F.side.x1], 0, GALLERY_Y, 18, 3, 'floor', true, { skirt: 'dark', cell: 1.3 }),
  ...flight('-x', F.upper.x1, F.upper.x0, [-F.upper.half, F.upper.half], GALLERY_Y, BRIDGE_Y, 20, 4, 'floor', false, { skirt: 'dark', cell: 1.3 }),
  ...flight('+x', F.pool.x0, F.pool.x1, [-F.pool.half, F.pool.half], POOL_Y, 0, 8, 2, 'floor', true, { skirt: 'wall', cell: 1.6 }),
  // Shelf tops -> gallery, one flight east and one north.
  ...flight('+x', F.short.a0, F.short.a1, [F.short.b0, F.short.b1], TOP_Y, GALLERY_Y, 6, 2, 'dark', false, { cell: 1.6 }),
  ...flight('-z', -F.short.a0, -F.short.a1, [-F.short.b1, -F.short.b0], TOP_Y, GALLERY_Y, 6, 2, 'dark', false, { cell: 1.6 }),
  box([12.8, TOP_Y - 0.2, F.short.b0], [F.short.a0, TOP_Y, F.short.b1], 'dark', BARE),
  box([-F.short.b1, TOP_Y - 0.2, -F.short.a0], [-F.short.b0, TOP_Y, -12.8], 'dark', BARE),
]);
export const HUB = 3; // half extent of the platform over the globe
const bridges: Prim[] = [
  box([-HUB, BRIDGE_Y - DECK, -HUB], [HUB, BRIDGE_Y, HUB], 'floor', BARE),
  ...both([
    box([HUB, BRIDGE_Y - DECK, -F.upper.half], [F.upper.x0, BRIDGE_Y, F.upper.half], 'floor', BARE),
    box([-F.upper.half, BRIDGE_Y - DECK, -GALLERY], [F.upper.half, BRIDGE_Y, -HUB], 'floor', BARE),
    box([-BALCONY.half, BRIDGE_Y - DECK, -WALL], [BALCONY.half, BRIDGE_Y, -GALLERY], 'floor', BARE),
  ]),
];

// --- railings: invisible clips, archiveDetails builds the balustrades from them -------------------------------------------------
function rail(axis: 'x' | 'z', edge: number, side: 1 | -1, y: number, ...spans: ReadonlyArray<readonly [number, number]>): Prim[] {
  const c0 = side === 1 ? edge : edge - 0.2;
  return spans.map(([a, b]) => (axis === 'x'
    ? box([a, y, c0], [b, y + RAIL_H, c0 + 0.2], 'metal', HIDDEN)
    : box([c0, y, a], [c0 + 0.2, y + RAIL_H, b], 'metal', HIDDEN)));
}
const ring = (angle: number, ...spans: ReadonlyArray<readonly [number, number]>): Prim[] =>
  spans.map(([a, b]) => block(angle, GALLERY, GALLERY + 0.2, a, b, GALLERY_Y, GALLERY_Y + RAIL_H, 'metal', HIDDEN));
/** Stepped clips beside the flights from the gallery to the bridges. */
const upperRails: Prim[] = [-1, 1].flatMap((s) => Array.from({ length: 6 }, (_, i) => {
  const at = (k: number): number => F.upper.x1 + ((F.upper.x0 - F.upper.x1) * k) / 6, y = (k: number): number => GALLERY_Y + ((BRIDGE_Y - GALLERY_Y) * k) / 6;
  return box([at(i + 1), y(i), Math.min(s * F.upper.half, s * (F.upper.half - 0.1))], [at(i), y(i + 1) + RAIL_H, Math.max(s * F.upper.half, s * (F.upper.half - 0.1))], 'metal', HIDDEN);
}));
const rails: Prim[] = both([
  // North edge: gap for the main stairs, a marked drop into the north-west aisles, the flight from the shelf tops.
  ...rail('x', -GALLERY, -1, GALLERY_Y, [-L, -5.2], [-3, -F.main.half], [F.main.half, -F.short.b1], [-F.short.b0, L]),
  // East edge: flight from the shelf tops, flight to the bridge, marked drop onto the side flight.
  ...rail('z', GALLERY, 1, GALLERY_Y, [-L, F.short.b0], [F.short.b1, -F.upper.half], [F.upper.half, 3], [5.2, F.side.z1]),
  // North-east: gap onto the middle shelf row. South-east: marked drop, landing of the side flight.
  ...ring(45, [-L, -1.1], [1.1, L]),
  ...ring(-45, [-3.37, 2.8], [5, L]),
  ...rail('z', F.side.x0, 1, GALLERY_Y, [F.side.z1, F.side.land]),
  // Bridges, hub and balcony.
  ...rail('x', -F.upper.half, 1, BRIDGE_Y, [HUB, 5.4], [7.6, F.upper.x0]),
  ...rail('x', F.upper.half, -1, BRIDGE_Y, [HUB, F.upper.x0]), // closed: the pad of the reading room is below
  ...rail('z', -F.upper.half, 1, BRIDGE_Y, [-GALLERY, -14.6], [-12.4, -HUB]),
  ...rail('z', F.upper.half, -1, BRIDGE_Y, [-GALLERY, -14.6], [-12.4, -HUB]),
  ...rail('x', -HUB, 1, BRIDGE_Y, [-HUB, -F.upper.half], [F.upper.half, HUB]),
  ...rail('z', HUB, -1, BRIDGE_Y, [-HUB, -F.upper.half], [F.upper.half, HUB]),
  ...rail('z', -BALCONY.half, 1, BRIDGE_Y, [-WALL, -20.4], [-18.2, -GALLERY]),
  ...rail('z', BALCONY.half, -1, BRIDGE_Y, [-WALL, -20.4], [-18.2, -GALLERY]),
  ...upperRails,
]);

// --- furniture ------------------------------------------------------------------------------------------------------------
export const TABLE = { half: 1.9, z0: 4.6, z1: 5.6, h: 0.9 } as const;
const furniture: Prim[] = both([
  box([-TABLE.half, POOL_Y, -TABLE.z1], [TABLE.half, POOL_Y + TABLE.h, -TABLE.z0], 'dark', BARE), // reading table in the water
  ...[45, -45].map((a) => block(a, 24.8, S.back, -1.2, 1.2, GALLERY_Y, GALLERY_Y + 0.95, 'dark', BARE)), // desk in every study
]);

const prims: Prim[] = [...floors, ...walls, ...dome, ...shelves, ...planks, ...gallery, ...bridges, ...flights, ...globe, ...rails, ...furniture];

// --- spawns ---------------------------------------------------------------------------------------------------------------
const yawToCentre = (x: number, z: number): number => Math.round((Math.atan2(x, z) * 180) / Math.PI);
const spawnAt = (p: Vec3T): SpawnDef => ({ pos: p, yawDeg: yawToCentre(p[0], p[2]) });
const pair = (p: Vec3T): Vec3T[] => [p, [-p[0] + 0, p[1], -p[2] + 0]];
const spawns: SpawnDef[] = [
  ...[45, 225].map((a) => spawnAt(polar(a, 23.6, -2.5, GALLERY_Y))),
  ...[-45, 135].map((a) => spawnAt(polar(a, 23.6, 2.5, GALLERY_Y))),
  ...pair([19.2, 0, 4.4]).map(spawnAt), // outer walk east and west
  ...pair([-0.6, 0, -19.3]).map(spawnAt), // behind the main stairs
  ...pair(polar(33.75, 19.4, 0, 0)).map(spawnAt), // outer walk north-east and south-west
  ...pair(polar(-56.25, 16.6, 0, 0)).map(spawnAt), // between the shelves, south-east and north-west
];

// --- pickups --------------------------------------------------------------------------------------------------------------
const pickups: PickupSpot[] = [];
const add = (kind: PickupKind, ...spots: Vec3T[]): void => {
  for (const pos of spots) pickups.push({ kind, pos });
};
add('mega', [0, BRIDGE_Y, 0]);
add('armorHeavy', [0, POOL_Y, -3]);
add('weaponRail', ...pair([-5.9, GALLERY_Y, -19.4]), [0, BRIDGE_Y, 19.3]);
add('weaponRocket', ...pair(polar(45, 23.6, 2.4, GALLERY_Y)), [0, BRIDGE_Y, -19.3]);
add('weaponPlasma', ...pair(polar(-45, 23.6, -2.4, GALLERY_Y)), ...pair(polar(56.25, 16.4, 0, 0)));
add('weaponShotgun', ...pair(polar(-33.75, 12.4, 0, 0)), ...pair([5.2, POOL_Y, -2.6]));
add('armorLight', ...pair(polar(45, 19.1, 4.6, GALLERY_Y)), ...pair(polar(-45, 19.1, -4.2, GALLERY_Y)), ...pair(polar(33.75, 15.6, 0, 0)), ...pair(polar(-56.25, 14.6, 0, 0)));
add('health', ...pair([19.2, GALLERY_Y, 1.8]), ...pair([10.2, 0, 1.6]), ...pair([3.6, GALLERY_Y, -19.6]), ...pair([19.4, 0, -5.2]));
for (const a of [22.5, 45, 67.5]) add('armorShard', ...pair(polar(a, PLANK_R, 0, TOP_Y)));
for (const x of [4.6, 6.5, 8.4]) add('armorShard', ...pair([x, BRIDGE_Y, 0]));
add('ammoPulse', ...pair(polar(-56.25, 19.6, 0, 0)), ...pair([5.4, 0, -19.6]));
add('ammoShells', ...pair(polar(-33.75, 16.6, 0, 0)), [0, POOL_Y, 3]);
add('ammoCells', ...pair(polar(78, 14.6, 0, 0)));
add('ammoRockets', ...pair(polar(45, 19.2, -2, GALLERY_Y)));
add('ammoSlugs', ...pair([-2.8, GALLERY_Y, -19.4]));

// --- jump pads --------------------------------------------------------------------------------------------------------------
const twice = (d: JumpPadDef): JumpPadDef[] => [d, { ...d, pos: pair(d.pos)[1]!, target: pair(d.target)[1]! }];
const jumpPads: JumpPadDef[] = [
  ...twice({ pos: [-4.4, 0, -10.8], radius: 1, target: [-2.2, BRIDGE_Y, -19.2], apex: 1.6 }), // main floor -> balcony
  ...twice({ pos: [4.5, POOL_Y, 2.95], radius: 0.9, target: polar(-45, 19.6, 0, GALLERY_Y), apex: 3.5 }), // reading room -> gallery
  ...twice({ pos: [12.6, 0, -2.9], radius: 1, target: [19.5, GALLERY_Y, -3], apex: 2.6 }), // aisle -> gallery
];

// --- baked lights -------------------------------------------------------------------------------------------------------------
// Warm light belongs to a visible lamp (builders/archive*.ts), blue light to the sea or the globe.
const LAMP = 0xffb562, SEA = 0x4f7cff;
const lit = (color: number, intensity: number, range: number, ...spots: Vec3T[]): BakeLight[] => spots.map((pos) => ({ pos, color, intensity, range }));
const lights: BakeLight[] = [
  // Ends of the shelf rows, over the medallions.
  ...SHELVES.filter((s) => s.r1 < 17).map((s) => polar(s.angle, s.r0 - 0.45, 0, s.h - 0.7)).flatMap((p) => lit(LAMP, 1.3, 6.5, p)),
  ...SHELVES.filter((s) => s.r1 >= 17 && !UNDER_FLIGHT.includes(s.angle)).map((s) => polar(s.angle, s.r0 - 0.45, 0, s.h - 0.7)).flatMap((p) => lit(LAMP, 1.1, 5.5, p)),
  // Walls under the gallery, gallery, studies.
  ...[0, 45, 90, 135, 180, 225, 270, 315].flatMap((a) => [-1, 1].flatMap((s) => [
    ...lit(LAMP, 1.1, 5.5, polar(a, WALL - 0.5, s * (a % 90 ? 4.3 : 3.05), 2.5)),
    ...lit(LAMP, 1.2, 6.5, polar(a, WALL - 0.6, s * 4.27, a % 90 ? 6.5 : 7.35)),
  ])),
  ...[45, 135, 225, 315].flatMap((a) => lit(LAMP, 1.5, 6, polar(a, 23.2, 0, 6.8))),
  // Reading room: table lamps and the light in the water.
  ...lit(LAMP, 1.2, 5, ...pair([0, POOL_Y + 1.5, -4.6])),
  ...lit(SEA, 1.1, 7, ...pair([4.4, -0.7, -0.4]), ...pair([0, -0.7, 5.8])),
  ...lit(LAMP, 1.0, 7, ...pair([0, 7.5, -8.2])),
  // The sea in the windows and in the crown.
  ...lit(SEA, 1.0, 13, ...[0, 90, 180, 270].map((a) => polar(a, 19.4, 0, 9.4))),
  ...lit(SEA, 0.9, 12, [0, 15.5, 0]),
];

// --- navigation: tops that only a jump reaches -----------------------------------------------------------------------------------
const tops = (p: Vec3T, r: number): Array<{ min: Vec3T; max: Vec3T }> => pair(p).map(([x, y, z]) => ({ min: [x - r, y - 0.3, z - r], max: [x + r, y + 0.3, z + r] }));
export const archive: MapDef = {
  id: 'archive',
  name: 'SUNKEN ARCHIVE',
  description: 'Round library under a dome in the deep sea: canyons of shelves, a flooded reading room and bridges over a brass globe.',
  theme: 'archive',
  bounds: { min: [-OUT, -2.4, -OUT], max: [OUT, TOP, OUT] },
  killY: -8,
  minimapTop: 8.5, // bridges, dome and window heads stay out of the menu thumbnail
  prims,
  spawns,
  pickups,
  jumpPads,
  lights,
  nav: {
    spacing: 3.4,
    exclude: [
      { min: [-OUT, 9.3, -OUT], max: [OUT, TOP + 0.1, OUT] },
      { min: [-3.2, 1, -3.2], max: [3.2, 8, 3.2] },
      ...pair([6.7, POOL_Y, 3.6]).map(([x, y, z]) => ({ min: [x - 0.9, y - 0.2, z - 1.7] as Vec3T, max: [x + 0.9, y + 0.2, z + 1.7] as Vec3T })), // corner behind the pad
      ...[-22.5, -45, -67.5].flatMap((a) => tops(polar(a, 15.5, 0, TALL_Y), 4.6)),
      ...tops([0, POOL_Y + TABLE.h, -5.1], 2.2),
      ...[45, -45].flatMap((a) => tops(polar(a, 25.2, 0, GALLERY_Y + 0.95), 1.4)),
    ],
  },
  recommendedBots: [5, 10],
};
