// Arena 7 - LAST CARAVAN (ARCHITECTURE §9.10): a freighter broken in two in a desert canyon, a trading post in its wreck, low sun in
// the west-south-west. +x east, -z north. Levels: canyon floor 0, upper decks in the wreck 4, rock ledges 4.5, backs of the hull 8.
//
//   NW platform == rope bridge ===== N ledge ===== NE platform      ledges 3 m wide all around, cut by four clefts with rope bridges
//    |  NW strip     cleft        MARKET    ramp       |            four rock ramps lead up to them, one per side
//    | ramp   rope bridge              open sand       =  cleft
//    W ====[ BOW hull ]---.                            |            each half: hold, ramp, upper deck, back; its nose (the engine in
//    |                  [Mega]                         |            the east) slopes down to the ledge as the way onto the back
//    |                    '---[ STERN hull ]========== E            the bent spine joins both backs over the break
//  cleft =   open sand           rope bridge   ramp    |
//    |       ramp   WATER TOWER    cleft     SE strip  |
//   SW platform ===== S ledge ===== rope bridge == SE platform
//
// Everything is authored for one half and turned by 180 degrees. Rock and hull are convex prisms, so what is seen lies on what stops
// a body: `builders/caravanDetails.ts` draws the surfaces of all `bare` prims and adds everything that is only seen. The canyon is
// lower in the west than in the east; there the same prisms go on as invisible clips, behind a parapet nobody can jump.
import type { PickupKind, Vec3T } from '../core/types';
import type { BakeLight, JumpPadDef, MapDef, PickupSpot, Prim, PrismPrim, SpawnDef } from './MapDef';
import { box, cylinder, extrude, obb, prism, ramp, rotate180, type PrimOpts } from './helpers';

type P2 = readonly [number, number];

// --- dimensions -------------------------------------------------------------------------------------------------------
export const OUT = 22;
export const LEDGE_Y = 4.5;
export const DECK_Y = 4;
export const BACK_Y = 8;
const TOP = 19;
const RAIL_H = 1.1; // clip height; jump apex is 0.81 m
/** Bow half of the hull; the stern is the same turned by 180 degrees. `z0`..`z1` outer sides, `r0`..`r1` flat back. */
export const HULL = {
  x0: -14.6, x1: -3.2, z0: -7.1, z1: 0.7, wall: 0.35, r0: -5.5, r1: -0.9, shoulder: 5.2, flat: -11.9, nose: -17.9,
  bay: -11.6, foot: -5, well: -2.1,
} as const;
export const HUB = 2.3;
/** Direction of the sunlight, the same as in the theme (checked by a test): the visible surfaces are cut along its shadows. */
export const SUN = [0.8646, -0.454, -0.2155] as const;

const both = (prims: readonly Prim[]): Prim[] => [...prims, ...rotate180(prims)];
const HIDDEN: PrimOpts = { visible: false };
const BARE: PrimOpts = { bare: true };

// --- rock ---------------------------------------------------------------------------------------------------------------
/** Ledges: outline at the top, the foot stands `FOOT` further out, exactly on the floor (a seam below it would catch a hull). Only the free edge slopes, the rest is buried or at the border. */
const FOOT = 0.35;
/** Rock between the border and an edge that runs along x (north side), from `y0` to `y1`. `d` are distances from the axis. */
function cliffN(x0: number, d0: number, x1: number, d1: number, y0: number, y1: number, slope: number, opts: PrimOpts = BARE): PrismPrim {
  const at = (y: number, s: number): Vec3T[] => [[x0, y, -OUT], [x1, y, -OUT], [x1, y, -d1 + s], [x0, y, -d0 + s]];
  return { kind: 'prism', mat: 'wall', ...opts, a: at(y0, slope), b: at(y1, 0) };
}
/** The same along z, on the east side. */
function cliffE(z0: number, d0: number, z1: number, d1: number, y0: number, y1: number, slope: number, opts: PrimOpts = BARE): PrismPrim {
  const at = (y: number, s: number): Vec3T[] => [[OUT, y, z0], [OUT, y, z1], [d1 - s, y, z1], [d0 - s, y, z0]];
  return { kind: 'prism', mat: 'wall', ...opts, a: at(y0, slope), b: at(y1, 0) };
}
/** Knots along an edge: position, distance of the edge from the axis. */
type Knots = readonly P2[];
const spans = <T>(k: Knots, make: (a: P2, b: P2, i: number) => T): T[] => k.slice(1).map((b, i) => make(k[i]!, b, i));

const corner = (...at: P2[]): PrismPrim => prism(at, 0, LEDGE_Y, 'wall', BARE);
export const CLEFT_N = [-7, -1] as const; // the south cleft is the same turned
export const CLEFT_E = [-13, -7] as const;
const ledges: Prim[] = both([
  ...spans([[-15.1, 17.6], [-11.9, 17.9], [-9.1, 17.9], [-7, 17.5]], (a, b) => cliffN(a[0], a[1], b[0], b[1], 0, LEDGE_Y, FOOT)),
  ...spans([[-1, 17.4], [1.7, 18], [4.4, 17.75], [8.4, 17.75], [12.3, 17.75]], (a, b) => cliffN(a[0], a[1], b[0], b[1], 0, LEDGE_Y, FOOT)),
  // Platforms in the corners: north-east over the market, south-east over the strip.
  cliffN(12.3, 15.1, 17.7, 14.9, 0, LEDGE_Y, 0.3),
  cliffE(-22, 17.7, -13, 17.5, 0, LEDGE_Y, 0.3),
  ...spans([[-7, 17.4], [-4, 17.9], [-1.4, 17.6], [0.4, 16.8], [5.9, 16.8], [7.8, 17.8], [15.5, 17.8]], (a, b) => cliffE(a[0], a[1], b[0], b[1], 0, LEDGE_Y, FOOT)),
  cliffE(15.5, 15.05, 22, 15, 0, LEDGE_Y, 0),
  // Filled corners: bots cut them, and a body should not fall for it.
  corner([17.7, -13.2], [17.7, -14.9], [15.2, -14.9]),
  corner([12.6, 17.7], [15.1, 17.7], [15.1, 15.3]),
]);
/** Ramps from the canyon floor to the ledges, one per side. */
export const RAMP = { n: { x0: 4.5, x1: 12.3, z0: -18.3, z1: -15.1 }, e: { z0: 7.8, z1: 15.5, x0: 15.1, x1: 18.3 } } as const;
/** One slope in `n` parts with solid ground below: bots need nodes near the head and the foot, whatever the grid. */
function slope(up: '+x' | '-x' | '+z' | '-z', from: number, to: number, side: P2, y1: number, n: number, mat: 'wall' | 'dark'): Prim[] {
  return Array.from({ length: n }, (_, i): Prim[] => {
    const at = (k: number): number => from + ((to - from) * k) / n, y = (k: number): number => (y1 * k) / n;
    const a = Math.min(at(i), at(i + 1)), b = Math.max(at(i), at(i + 1)), x = up[1] === 'x';
    const min: Vec3T = x ? [a, y(i), side[0]] : [side[0], y(i), a], max: Vec3T = x ? [b, y(i + 1), side[1]] : [side[1], y(i + 1), b];
    return [ramp(min, max, up, mat, BARE), ...(i > 0 ? [box([min[0], 0, min[2]], [max[0], y(i), max[2]], mat, BARE)] : [])];
  }).flat();
}
const ramps: Prim[] = both([
  ...slope('+x', RAMP.n.x0, RAMP.n.x1, [RAMP.n.z0, RAMP.n.z1], LEDGE_Y, 3, 'wall'),
  ...slope('+z', RAMP.e.z0, RAMP.e.z1, [RAMP.e.x0, RAMP.e.x1], LEDGE_Y, 3, 'wall'),
]);

/** Canyon wall behind the ledges: strata of prisms, leaning back. The knots are the edge at the foot of the wall. */
export const WALL_N: Knots = [[-22, 20.6], [-18.4, 20.9], [-14.2, 20.6], [-10, 21.1], [-6.6, 20.8], [-3.6, 21.2], [-0.8, 20.7], [3.4, 21.1], [7.6, 20.7], [11.4, 21], [15.6, 20.6], [19, 21], [22, 20.6]];
export const WALL_E: Knots = [[-22, 20.7], [-18, 20.9], [-13.4, 20.7], [-10, 21.2], [-6.4, 20.8], [-2.2, 21.1], [1.8, 20.7], [5.6, 21], [9.4, 20.7], [13.6, 21.1], [18, 20.7], [22, 20.9]];
export const RIM_LOW = 7.6; // height of the canyon in the west and south-west
export const PARAPET = 5.9;
/** Mouth of the canyon, west: only a parapet, the valley and the sun behind it. */
export const MOUTH = [0.4, 18] as const;
const wallBits = (side: 'n' | 'e' | 's' | 'w'): Prim[] => {
  const cliff = side === 'n' || side === 's' ? cliffN : cliffE;
  const half = side === 's' || side === 'w';
  const out = spans(side === 'n' || side === 's' ? WALL_N : WALL_E, (a, b): Prim[] => {
    const at = (a[0] + b[0]) / 2 * (half ? -1 : 1); // where it lies in the end
    const cleft = side === 'n' || side === 's' ? CLEFT_N : CLEFT_E;
    const mid = (a[0] + b[0]) / 2;
    const low = side === 'w' || (side === 's' && at < 3), mouth = side === 'w' && at > MOUTH[0] && at < MOUTH[1];
    const lean = (d: number): number => d + 0.25;
    return [
      cliff(a[0], lean(a[1]), b[0], lean(b[1]), mid > cleft[0] && mid < cleft[1] || b[0] > cleft[0] && a[0] < cleft[1] ? 0 : LEDGE_Y - 0.3, RIM_LOW, 0.25, mouth ? HIDDEN : BARE),
      ...(mouth ? [cliff(a[0], a[1] + 0.05, b[0], b[1] + 0.05, b[0] > cleft[0] && a[0] < cleft[1] ? 0 : LEDGE_Y - 0.3, PARAPET, 0.02)] : []),
      cliff(a[0], a[1] + 0.55, b[0], b[1] + 0.55, RIM_LOW, 11.4, 0.2, low ? HIDDEN : BARE),
    ];
  }).flat();
  return half ? rotate180(out) : out;
};
const walls: Prim[] = [
  ...(['n', 'e', 's', 'w'] as const).flatMap(wallBits),
  // Out of reach: clips close the sky, so that no blast throws a body over the edge.
  ...both([
    box([-OUT, 11.4, -OUT], [OUT, TOP, -20.8], 'wall', HIDDEN),
    box([20.8, 11.4, -20.8], [OUT, TOP, 20.8], 'wall', HIDDEN),
  ]),
  box([-OUT, TOP - 0.4, -OUT], [OUT, TOP, OUT], 'wall', HIDDEN),
];

/** A free-standing rock: convex outline on a turned ellipse, layers that lean back. Six to eight sides. */
export interface Rock { x: number; z: number; rx: number; rz: number; turn: number; h: readonly number[]; n: number; taper?: number }
function rock(r: Rock): Prim[] {
  const c = Math.cos((r.turn * Math.PI) / 180), s = Math.sin((r.turn * Math.PI) / 180);
  let k = 1, y = -0.4;
  return r.h.map((h, layer) => {
    const outline = Array.from({ length: r.n }, (_, i): P2 => {
      const a = ((i + 0.32 * Math.sin(i * 2.4 + r.x + layer * 1.7)) / r.n) * Math.PI * 2 + layer * 0.35;
      const u = Math.cos(a) * r.rx * k, v = Math.sin(a) * r.rz * k;
      return [r.x + u * c + v * s, r.z - u * s + v * c];
    });
    const taper = r.taper ?? 0.8;
    const p = prism(outline, y, h, 'wall', { bare: true, taper, centre: [r.x, r.z] });
    y = h;
    k *= taper * 0.93;
    return p;
  });
}
const HALF_ROCKS: readonly Rock[] = [
  { x: 2.9, z: -11.4, rx: 1.75, rz: 1.35, turn: 25, h: [2.9, 5.4], n: 7 }, // tall needle between market and cleft
  { x: 14.3, z: -11, rx: 1.3, rz: 1, turn: -20, h: [2.2], n: 6, taper: 0.72 },
  { x: 14.3, z: -4.4, rx: 1.15, rz: 0.95, turn: 40, h: [1.9], n: 6, taper: 0.7 },
  { x: -13, z: -11.6, rx: 1.15, rz: 1.6, turn: 10, h: [2.6], n: 7, taper: 0.72 },
  { x: -2, z: -11.4, rx: 1.35, rz: 1, turn: -35, h: [2.1], n: 6, taper: 0.7 },
];
const rocks: Prim[] = both(HALF_ROCKS.flatMap(rock));

// --- wreck ----------------------------------------------------------------------------------------------------------------
const H = HULL;
/** Part of a side wall (z) between two outlines in x / y, so that rips can run at an angle. */
const plateZ = (z: number, ...xy: P2[]): Prim => extrude('z', xy, z, z + H.wall, 'metal', BARE);
/** Rips in the hull: ground floor north (into the strip), ground and deck south (into the open sand), hatch north (rope bridge). */
export const RIP = { n: { x0: -8.9, x1: -6.3, h: 2.9 }, s: { x0: -14, x1: -11.7, h: 3.1 }, hatch: { x0: -11.9, x1: -9.1 }, breach: { x0: -13.9, x1: -11.8 }, door: { z0: -4.5, z1: -1.9, h: 2.9 } } as const;
const SOUTH = H.z1 - H.wall;
const hull: Prim[] = both([
  // North side: the rip leans, the hatch is cut through the shoulder.
  plateZ(H.z0, [H.x0, -0.4], [RIP.n.x0, -0.4], [RIP.n.x0 + 0.5, RIP.n.h], [H.x0, RIP.n.h]),
  plateZ(H.z0, [RIP.n.x1, -0.4], [H.x1, -0.4], [H.x1, RIP.n.h], [RIP.n.x1 - 0.3, RIP.n.h]),
  plateZ(H.z0, [H.x0, RIP.n.h], [H.x1, RIP.n.h], [H.x1, DECK_Y], [H.x0, DECK_Y]),
  plateZ(H.z0, [H.x0, DECK_Y], [RIP.hatch.x0, DECK_Y], [RIP.hatch.x0, H.shoulder], [H.x0, H.shoulder]),
  plateZ(H.z0, [RIP.hatch.x1, DECK_Y], [H.x1, DECK_Y], [H.x1 - 0.3, H.shoulder], [RIP.hatch.x1, H.shoulder]),
  // South side.
  plateZ(SOUTH, [H.x0, -0.4], [RIP.s.x0, -0.4], [RIP.s.x0, H.shoulder], [H.x0, H.shoulder]),
  plateZ(SOUTH, [RIP.s.x1, -0.4], [H.x1, -0.4], [H.x1 + 0.2, H.shoulder], [RIP.s.x1, H.shoulder]),
  plateZ(SOUTH, [RIP.s.x0, RIP.s.h], [RIP.s.x1, RIP.s.h], [RIP.s.x1, DECK_Y], [RIP.s.x0, DECK_Y]),
  // Torn ends of the side walls: tapered, so that nobody runs head-on into a plate.
  prism([[H.x1 - 0.6, H.z0], [H.x1 + 0.6, H.z0], [H.x1 - 0.1, H.z0 + H.wall + 0.06], [H.x1 - 0.6, H.z0 + H.wall]], -0.4, DECK_Y, 'metal', BARE),
  prism([[H.x1 - 0.6, SOUTH], [H.x1 - 0.1, SOUTH - 0.06], [H.x1 + 0.6, H.z1], [H.x1 - 0.6, H.z1]], -0.4, H.shoulder, 'metal', BARE),
  // Shoulders.
  extrude('x', [[H.z0, H.shoulder], [H.z0 + H.wall, H.shoulder], [H.r0, BACK_Y - 0.4], [H.r0, BACK_Y]], RIP.hatch.x1, H.x1 - 0.4, 'metal', BARE),
  extrude('x', [[H.z1, H.shoulder], [H.z1 - H.wall, H.shoulder], [H.r1, BACK_Y - 0.4], [H.r1, BACK_Y]], RIP.s.x1, H.x1 - 0.2, 'metal', BARE),
  // Bulkhead towards the nose, with a door.
  box([H.x0, 0, H.z0 + H.wall], [H.x0 + H.wall, DECK_Y, RIP.door.z0], 'metal', BARE),
  box([H.x0, 0, RIP.door.z1], [H.x0 + H.wall, DECK_Y, SOUTH], 'metal', BARE),
  box([H.x0, RIP.door.h, RIP.door.z0], [H.x0 + H.wall, DECK_Y, RIP.door.z1], 'metal', BARE),
  extrude('x', [[H.z0 + H.wall, DECK_Y], [H.z0 + H.wall, 4.5], [H.r0, 5.9], [H.r1, 5.9], [SOUTH, 4.5], [SOUTH, DECK_Y]], H.x0, H.x0 + H.wall, 'metal', BARE),
  // Back and nose: walkable from the ledge.
  prism([[H.flat, H.r0], [H.x1 - 0.2, H.r0], [H.x1 + 0.4, -3.4], [H.x1 - 0.1, H.r1], [H.flat, H.r1]], BACK_Y - 0.35, BACK_Y, 'metal', BARE),
  ...[0, 1].map((i) => {
    const x = (k: number): number => H.nose + ((H.flat - H.nose) * k) / 2, y = (k: number): number => LEDGE_Y + ((BACK_Y - LEDGE_Y) * k) / 2;
    return extrude('z', [[x(i), y(i)], [x(i), y(i) - 0.4], [x(i + 1), y(i + 1) - 0.4], [x(i + 1), y(i + 1)]], H.r0, H.r1, 'metal', BARE);
  }),
  // Upper deck around the ramp well, the ramp and its landing.
  box([H.x0 + H.wall, DECK_Y - 0.3, H.z0 + H.wall], [H.bay, DECK_Y, SOUTH], 'dark', BARE),
  prism([[H.bay, H.z0 + H.wall], [H.x1 - 0.3, H.z0 + H.wall], [H.x1 - 0.7, -4.4], [H.bay, -4.4]], DECK_Y - 0.3, DECK_Y, 'dark', BARE),
  prism([[H.bay, -4.4], [H.x1 - 0.7, -4.4], [H.x1 - 0.1, H.well], [H.bay, H.well]], DECK_Y - 0.3, DECK_Y, 'dark', BARE),
  ...slope('-x', H.foot, H.bay, [H.well, SOUTH], DECK_Y, 3, 'dark'),
]);
/** The bent spine between the two backs, and what it dropped into the break. */
export const SPINE = { yaw: -40.5, half: [4.9, 1.4] } as const;
const spine: Prim[] = [
  obb([0, BACK_Y - 0.2, 0], [SPINE.half[0], 0.2, SPINE.half[1]], SPINE.yaw, 'dark', BARE),
  prism(Array.from({ length: 8 }, (_, i): P2 => [HUB * Math.cos((i + 0.5) * Math.PI / 4), HUB * Math.sin((i + 0.5) * Math.PI / 4)]), BACK_Y - 0.36, BACK_Y, 'dark', BARE),
  ...both([obb([1.1, 1.15, -4.7], [1.25, 1.2, 0.2], 24, 'metal', BARE)]), // torn hull plates in the break
];

// --- rope bridges -----------------------------------------------------------------------------------------------------------
/** Sagging decks as chains of sloping slabs: `at` = [run, height]. */
export const BRIDGES = {
  ringN: { axis: 'x', c: -19.1, half: 1.3, at: [[-7.3, LEDGE_Y], [-5.3, 4.22], [-2.7, 4.22], [-0.7, LEDGE_Y]] },
  ringE: { axis: 'z', c: 19.3, half: 1.3, at: [[-13.3, LEDGE_Y], [-11.3, 4.22], [-8.7, 4.22], [-6.7, LEDGE_Y]] },
  wreck: { axis: 'z', c: -10.5, half: 1.3, at: [[-18.2, LEDGE_Y], [-15.4, 4.12], [-12.4, 3.86], [-9.4, 3.86], [-6.7, DECK_Y]] },
} as const;
const bridges: Prim[] = both(Object.values(BRIDGES).flatMap((b) => {
  const lo = b.c - b.half, hi = b.c + b.half, across = b.axis === 'x' ? 'z' : 'x';
  return b.at.slice(1).flatMap((q, i): Prim[] => {
    const p = b.at[i]!;
    const deck = extrude(across, [[p[0], p[1]], [q[0], q[1]], [q[0], q[1] - 0.16], [p[0], p[1] - 0.16]], lo, hi, 'grate', BARE);
    // The ropes stop a body, on the free span only.
    const a = Math.max(p[0], b === BRIDGES.wreck ? -17.5 : b.at[0]![0] + 0.9), e = Math.min(q[0], b === BRIDGES.wreck ? H.z0 : b.at.at(-1)![0] - 0.9), y = Math.min(p[1], q[1]);
    const rope = (s: number): Prim => (b.axis === 'x'
      ? box([a, y, Math.min(s, s * 1)], [e, y + RAIL_H + 0.15, s + 0.1], 'metal', HIDDEN)
      : box([s, y, a], [s + 0.1, y + RAIL_H + 0.15, e], 'metal', HIDDEN));
    return [deck, rope(lo), rope(hi - 0.1)];
  });
}));

// --- trading post -------------------------------------------------------------------------------------------------------------
/** Freight containers: middle, yaw. 3.1 x 1.5 m, 2.2 m high. */
export const CONTAINERS = [[6.2, -8, 62], [-6.9, -16, -8], [7, -12.9, 12]] as const;
/** Tents: middle, yaw of the ridge. */
export const TENTS = [[3.9, -4.2, 32]] as const;
/** Market tower in the north-east, water tower in the south-west: four legs, a drum high above. */
export const TOWER = { x: 10.8, z: -9.7, leg: 1.55, r: 0.17, y0: 4.1, y1: 5.9, y2: 6.8, drum: 2.1 } as const;
export const STALLS = [[14.2, -7.7, 80], [-4.4, -8.9, 8]] as const;
const T = TOWER;
const octagon = (x: number, z: number, r: number): P2[] => Array.from({ length: 8 }, (_, i): P2 => [x + r * Math.cos((i + 0.5) * Math.PI / 4), z + r * Math.sin((i + 0.5) * Math.PI / 4)]);
const post: Prim[] = both([
  ...CONTAINERS.map(([x, z, yaw]) => obb([x, 1.1, z], [1.55, 1.1, 0.75], yaw, 'metal', BARE)),
  ...TENTS.map(([x, z, yaw]): Prim => {
    const c = Math.cos((yaw * Math.PI) / 180), s = Math.sin((yaw * Math.PI) / 180);
    const at = (u: number, y: number, v: number): Vec3T => [x + u * c + v * s, y, z - u * s + v * c];
    const end = (u: number): Vec3T[] => [at(u, 0, -1.25), at(u, 0, 1.25), at(u, 2.15, 0.22), at(u, 2.15, -0.22)];
    return { kind: 'prism', mat: 'hazard', bare: true, a: end(-1.4), b: end(1.4) };
  }),
  ...[-1, 1].flatMap((i) => [-1, 1].map((k) => cylinder([T.x + i * T.leg, 0, T.z + k * T.leg], T.r, T.y0, 'dark', BARE))),
  prism(octagon(T.x, T.z, T.drum), T.y0, T.y1, 'dark', BARE),
  prism(octagon(T.x, T.z, T.drum), T.y1, T.y2, 'dark', { bare: true, taper: 0.2, centre: [T.x, T.z] }),
  ...STALLS.flatMap(([x, z, yaw]) => [
    obb([x, 0.48, z], [1.1, 0.48, 0.4], yaw, 'hazard', BARE),
    obb([x, 2.72, z], [1.35, 0.06, 1], yaw, 'hazard', BARE),
  ]),
  // Freight in the holds: a stack against the wall, a crate beside the foot of the ramp that keeps bodies off its side.
  box([-13.4, 0, -6.75], [-11.2, 1.5, -5.6], 'dark', BARE),
  box([-7.4, 0, H.well - 0.95], [-5.25, 1.1, H.well], 'dark', BARE),
]);

const floors: Prim[] = [box([-OUT, -1, -OUT], [OUT, 0, OUT], 'floor', BARE)];
/** Torn main engine in the eastern wall, over the nose of the stern; the bow has its broken prow there. Only a blast gets that far. */
export const ENGINE = { x: 19.5, y: 12.3, z: 3.2, r: 3.7 } as const;
const engine: Prim[] = both([box([ENGINE.x, 8.6, ENGINE.z - ENGINE.r], [OUT, 16, ENGINE.z + ENGINE.r], 'metal', HIDDEN)]);
/** The prims by theme, for the builders of the visible surfaces. */
export const PARTS = { floors, ledges, ramps, walls, rocks, hull, spine, bridges, post } as const;
const prims: Prim[] = [...Object.values(PARTS).flat(), ...engine];

// --- spawns ---------------------------------------------------------------------------------------------------------------
const yawToCentre = (x: number, z: number): number => Math.round((Math.atan2(x, z) * 180) / Math.PI);
const spawnAt = (p: Vec3T): SpawnDef => ({ pos: p, yawDeg: yawToCentre(p[0], p[2]) });
const pair = (p: Vec3T): Vec3T[] => [p, [-p[0] + 0, p[1], -p[2] + 0]];
const spawns: SpawnDef[] = [
  [18.6, LEDGE_Y, -17.6], [-19, LEDGE_Y, -18.6], [13.4, 0, -13.5], [-13.6, 0, -8.6], [-19.6, LEDGE_Y, 0.4], [0.6, 0, -15.4],
].flatMap((p) => pair(p as unknown as Vec3T)).map(spawnAt);

// --- pickups --------------------------------------------------------------------------------------------------------------
const pickups: PickupSpot[] = [];
const add = (kind: PickupKind, ...spots: Vec3T[]): void => {
  for (const pos of spots) pickups.push({ kind, pos });
};
add('mega', [0, BACK_Y, 0]);
add('armorHeavy', [0, 0, 0]);
add('weaponRail', ...pair([-10.4, 0, -13.4]), [-6.2, DECK_Y, -4.6]);
add('weaponRocket', ...pair([14.4, LEDGE_Y, -17.4]), [6.2, DECK_Y, 4.6]);
add('weaponPlasma', ...pair([-9.6, 0, -4.4]), ...pair([6.8, LEDGE_Y, -19.4]));
add('weaponShotgun', ...pair([T.x, 0, T.z]), ...pair([-7, BACK_Y, -3.2])); // on the backs only a weapon for close range
add('armorLight', ...pair([16.6, 0, -10.8]), ...pair([-12.8, DECK_Y, -1]), ...pair([-3.4, 0, -13.6]), ...pair([20, LEDGE_Y, -15.2]));
add('health', ...pair([7.6, 0, -5]), ...pair([-14.2, 0, -14.6]), ...pair([19.8, LEDGE_Y, 6.6]), ...pair([-3.9, 0, -19.6]));
for (const t of [2.4, 3.6, 4.8]) add('armorShard', ...pair([t * 0.76, BACK_Y, t * 0.65]));
for (const t of [16.4, 14.8, 13.2]) add('armorShard', ...pair([t, LEDGE_Y + (17.9 - t) * 0.5833 + 0.02, 3.2]));
add('ammoPulse', ...pair([-16.2, 0, -5.4]), ...pair([12, 0, -3.4]));
add('ammoShells', ...pair([10, 0, -13.4]));
add('ammoCells', ...pair([-10.6, LEDGE_Y, -19.4]));
add('ammoRockets', ...pair([19.4, LEDGE_Y, 11.4]));
add('ammoSlugs', ...pair([19.8, 0, -10]));

// --- jump pads: wrecked hover engines -----------------------------------------------------------------------------------------
const twice = (d: JumpPadDef): JumpPadDef[] => [d, { ...d, pos: pair(d.pos)[1]!, target: pair(d.target)[1]! }];
const jumpPads: JumpPadDef[] = [
  ...twice({ pos: [10.6, 0, -4.9], radius: 1, target: [9.6, BACK_Y, 2.6], apex: 1.6 }), // open sand -> back
  ...twice({ pos: [-6.6, 0, -12.6], radius: 1, target: [2.2, LEDGE_Y, -19.2], apex: 2 }), // strip -> ledge
  ...twice({ pos: [-16.4, LEDGE_Y, -16.4], radius: 1, target: [-10.2, BACK_Y, -3.8], apex: 3.6 }), // corner platform -> back
];

/** Violet for engines and nothing else, amber for everything the traders lit. */
const ION = 0xa65cff, AMBER = 0xffa552;
const lights: BakeLight[] = [
  ...jumpPads.map(({ pos: [x, y, z] }): BakeLight => ({ pos: [x, y + 0.7, z], color: ION, intensity: 1.5, range: 4.2 })),
  { pos: [ENGINE.x - 2.4, ENGINE.y, ENGINE.z], color: ION, intensity: 3, range: 11 }, // the core on the rock around it
  ...[0.1, 1.3, 2.5, 3.6, 4.7, 5.7].map((a): BakeLight => ({ pos: [ENGINE.x + 0.2, ENGINE.y + Math.sin(a) * (ENGINE.r + 1.6), ENGINE.z + Math.cos(a) * (ENGINE.r + 1.6)], color: ION, intensity: 3.4, range: 5.5 })),
  { pos: [17, 7.6, 3.2], color: ION, intensity: 1.1, range: 6 },
  // Bow: amber lamps in the hold and on the deck. Stern: violet coils below, amber above.
  ...[-12.6, -10, -5.25].map((x): BakeLight => ({ pos: [x, 3.2, -4.5], color: AMBER, intensity: 2.2, range: 6.5 })),
  ...[10, 5.25].map((x): BakeLight => ({ pos: [x, 2, 5.6], color: ION, intensity: 1.5, range: 4.6 })),
  { pos: [12.3, 1.2, 4.9], color: ION, intensity: 1.4, range: 4.2 },
  { pos: [7.6, 3.2, 4.4], color: AMBER, intensity: 2, range: 6.5 },
  ...[-10.9, -5.5, 10.9, 5.5].map((x): BakeLight => ({ pos: [x, 7, x < 0 ? -3.2 : 3.2], color: AMBER, intensity: 2.6, range: 7 })),
  // Market, water tower, stalls, lamp posts.
  ...pair([T.x, 3.3, T.z]).map((pos): BakeLight => ({ pos, color: AMBER, intensity: 1.7, range: 6 })),
  ...STALLS.flatMap(([x, z]) => pair([x, 2.2, z])).map((pos): BakeLight => ({ pos, color: AMBER, intensity: 1.2, range: 3.8 })),
  ...([[11.6, 6.8, -20], [19.8, 6.8, 7.3], [17.4, 6.8, -13.5]] as Vec3T[]).flatMap(pair).map((pos): BakeLight => ({ pos, color: AMBER, intensity: 1.5, range: 5 })),
  { pos: [0, 6.6, 0], color: ION, intensity: 0.9, range: 5 }, // the broken collar under the hub
];

export const caravan: MapDef = {
  id: 'caravan',
  name: 'LAST CARAVAN',
  description: 'Desert canyon at sunset: a freighter broken in two, a trading post in its wreck, rope bridges and a torn, pulsing engine.',
  theme: 'caravan',
  bounds: { min: [-OUT, -1, -OUT], max: [OUT, TOP, OUT] },
  killY: -8,
  prims,
  spawns,
  pickups,
  jumpPads,
  lights,
  nav: {
    spacing: 2.6,
    // Tops that only a blast reaches: one rock of each half.
    exclude: pair([-13, 0, -11.6]).map(([x, , z]) => ({ min: [x - 0.9, 0.8, z - 0.9], max: [x + 0.9, 2.9, z + 0.9] })),
  },
  recommendedBots: [5, 10],
};
