// Arena 8 - DEEP CALDERA (ARCHITECTURE §9.11): an abandoned research station in the vent of a volcano. +x east, -z north.
// Six levels, 3.6 m apart: 1 lava shore 0, 2 pump works 3.6, 3 needle 7.2, 4 laboratory 10.8, 5 crater ring 14.4, 6 crown 18.
//
//   NW [L2]===== L2 north =====/R2/==[L3] NE      Helix A runs clockwise along the wall: island west - R1 - pump works north - R2 -
//    |                                |  \        corner north-east - R3 - laboratory east - R4 - corner south-east - ring south -
//   R1       dam north     .--bridge--'   R3      R5 - crown. Helix B is the same turned by 180 degrees.
//    |     /          \  /                |
//  [island W]  lava  (NEEDLE)  lava  [island E]   The middle is an open shaft. Around the rock needle stands the platform of level 3,
//    R3 B    \         /                 [L4 E]   on top of it lies the crown.
//    |        dam south                   R4
//  SW [L3]==/R2 B/===== L2 south ======[L2] SE
//
// Everything is authored for one half and turned by 180 degrees. The lava is only seen (`builders/calderaLava.ts`): nothing stops a
// body there, it sinks below `killY` and dies. Surfaces and decoration of all `bare` prims come from `builders/calderaDetails.ts`.
import type { PickupKind, Vec3T } from '../core/types';
import type { BakeLight, JumpPadDef, MapDef, PickupSpot, Prim, PrismPrim, SpawnDef } from './MapDef';
import { box, cylinder, prism, ramp, rotate180, type PrimOpts } from './helpers';

export type P2 = readonly [number, number];

// --- dimensions -------------------------------------------------------------------------------------------------------
export const OUT = 22;
/** Inner face of the vent. */
export const WALL = 21;
export const STOREY = 3.6;
/** Floor of level 1 to 6. */
export const LEVEL_Y = [0, 3.6, 7.2, 10.8, 14.4, 18] as const;
const [Y1, Y2, Y3, Y4, Y5, Y6] = LEVEL_Y;
/** Mirror of the lava. A body dies as soon as its feet are 20 cm under it. */
export const LAVA_Y = -1.2;
export const KILL_Y = -1.4;
/** Top of the rock that a body can touch: the parapet of the crater ring. Invisible clips go on above. */
export const RIM_Y = 15.9;
const TOP = 27;
/**
 * Railings: only the handrail collides, a bar from RAIL_H - RAIL_BAR to RAIL_H. It stops every body (jump apex 0.81 m, a hull does not
 * fit under it), while shots pass above and below. A closed clip cost a fifth of all frags: nobody could shoot down over an edge.
 */
export const RAIL_H = 0.9;
export const RAIL_BAR = 0.1;
/** Along ramps the ground falls away under a jump. */
export const RAMP_RAIL_H = 1.3;
const DECK = 0.3; // thickness of the station decks

const HIDDEN: PrimOpts = { visible: false };
const BARE: PrimOpts = { bare: true };
const both = (prims: readonly Prim[]): Prim[] => [...prims, ...rotate180(prims)];
const pair = (p: Vec3T): Vec3T[] => [p, [-p[0] + 0, p[1], -p[2] + 0]];

/** Straight slab with vertical sides between two points of its top edge line. */
function slab(a: Vec3T, b: Vec3T, half: number, thick: number, mat: 'metal' | 'dark' | 'grate', opts: PrimOpts = BARE): PrismPrim {
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]), nx = (-(b[2] - a[2]) / l) * half, nz = ((b[0] - a[0]) / l) * half;
  const end = (p: Vec3T): Vec3T[] => [[p[0] - nx, p[1] - thick, p[2] - nz], [p[0] + nx, p[1] - thick, p[2] + nz], [p[0] + nx, p[1], p[2] + nz], [p[0] - nx, p[1], p[2] - nz]];
  return { kind: 'prism', mat, ...opts, a: end(a), b: end(b) };
}
/** Heat shield: leans over a way against the wall at `z`, too steep to stand on, so nobody camps up there. */
export const SHIELD_SLOPE = 1.05;
function shield(a: Vec3T, b: Vec3T, z: number): PrismPrim {
  const end = (p: Vec3T): Vec3T[] => [[p[0], p[1], p[2]], [p[0], p[1], z], [p[0], p[1] + 0.2 + Math.abs(z - p[2]) * SHIELD_SLOPE, z], [p[0], p[1] + 0.2, p[2]]];
  return { kind: 'prism', mat: 'metal', ...BARE, a: end(a), b: end(b) };
}
/** A quarter turn: what stands at the north wall then stands at the east wall. */
const turned = (p: PrismPrim): PrismPrim => ({ ...p, a: p.a.map(([x, y, z]): Vec3T => [-z, y, x]), b: p.b.map(([x, y, z]): Vec3T => [-z, y, x]) });
/** One slope in `n` parts along a decking: bots need nodes near the head and the foot, whatever the grid. */
function decking(a: Vec3T, b: Vec3T, half: number, n: number, mat: 'metal' | 'dark' | 'grate' = 'grate'): Prim[] {
  const at = (k: number): Vec3T => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, a[2] + ((b[2] - a[2]) * k) / n];
  return Array.from({ length: n }, (_, i) => slab(at(i), at(i + 1), half, DECK, mat));
}

// --- level 1: islands and dams of basalt --------------------------------------------------------------------------------
/** Outlines at 0 m of the western half; they share their edges. */
export const SHORE = {
  island: [[-18.6, -3.4], [-16.4, -4.8], [-12, -4.8], [-9.8, -2.4], [-9.8, 2.6], [-12, 4.8], [-16.5, 4.8], [-18.6, 3.6]],
  foot: [[-21, -2.5], [-18.6, -2.5], [-18.6, 3], [-21, 3]],
  arm: [[-5.5, -12.6], [-5.5, -9.3], [-9.8, -2.4], [-12, -4.8], [-8.8, -12.6]],
  dam: [[-5.5, -12.6], [4.5, -12.6], [4.5, -9.3], [-5.5, -9.3]],
  armEast: [[4.5, -9.3], [4.5, -12.6], [8.2, -12.6], [12, -4.8], [9.8, -2.6]],
  lobe: [[-1.5, -9.3], [4.5, -9.3], [7.4, -5.63], [6.2, -4.9], [0, -4.9], [-1.5, -6.6]],
  /** Under the flight from the island to the needle: who turns round in the air lands here. No thin wedge of lava to the arms: bots stop there. */
  tongue: [[-9.8, -2.4], [-8.8, -4], [-6.9, -3.4], [-5.7, -1.7], [-5.7, 1.7], [-6.9, 3.1], [-8.53, 4.2], [-9.8, 2.6]],
  /** The same under the horn, where the flight to the crater ring begins. */
  lobeWest: [[-5.5, -9.3], [-1.5, -9.3], [-1.5, -6.6], [-3.3, -6.3], [-7.3, -6.41]],
  /** Between tongue and lobe: a gap of 2 m beside the flight to the needle caught whoever dodged in the air. */
  neck: [[5.7, -1.7], [3.6, -4.9], [6.2, -4.9], [6.9, -3.1]],
  neckArm: [[6.2, -4.9], [7.4, -5.63], [8.53, -4.2], [6.9, -3.1]],
} as const satisfies Record<string, readonly P2[]>;
const shore: Prim[] = both(Object.values(SHORE).map((o) => prism(o, LAVA_Y, Y1, 'floor', BARE)));

/** Groups of hexagonal columns: middle, circumradius, top. Cover on the islands and dams. */
export const COLUMNS: readonly (readonly [number, number, number, number])[] = [
  [-15.2, 2.7, 0.62, 2.3], [-14.15, 3.3, 0.62, 1.5], [-15.2, 3.9, 0.62, 1.1],
  [-13.3, -3.4, 0.6, 1.9], [-14.35, -3.98, 0.6, 1.2],
  [-7.9, -10.6, 0.62, 1.8], [-8.5, -11.65, 0.62, 2.6],
];
export const hexagon = (x: number, z: number, r: number, turn = 0): P2[] => Array.from({ length: 6 }, (_, i): P2 => [x + r * Math.cos((i * Math.PI) / 3 + turn), z + r * Math.sin((i * Math.PI) / 3 + turn)]);
const columns: Prim[] = both(COLUMNS.map(([x, z, r, h]) => prism(hexagon(x, z, r), Y1, h, 'wall', BARE)));

// --- level 2: pump works on solid basalt ----------------------------------------------------------------------------------
/** Helix A: ramps with their two ends (top edge line), half width. R1 is rock, the others are decks. */
export const RAMPS = {
  r1: { x: [-21, -17.5], z: [-14.5, -2.5] },
  r2: { a: [1.5, Y2, -19.25], b: [13.5, Y3, -19.25], half: 1.75 },
  r3: { a: [19.25, Y3, -15], b: [19.25, Y4, -4], half: 1.75 },
  r4: { a: [19.25, Y4, 5], b: [19.25, Y5, 15], half: 1.75 },
  r5: { a: [0, Y5, 17.9], b: [0, Y6, 3.7], half: 1.66 },
} as const;
const r1: Prim[] = Array.from({ length: 3 }, (_, i): Prim[] => {
  const { x, z } = RAMPS.r1, z1 = z[1] - 4 * i, z0 = z1 - 4, y = (STOREY / 3) * i;
  return [ramp([x[0], y, z0], [x[1], y + STOREY / 3, z1], '-z', 'floor', BARE), box([x[0], LAVA_Y, z0], [x[1], y, z1], 'floor', BARE)];
}).flat();
export const WORKS = {
  corner: [[-21, -21], [-14.6, -21], [-14.6, -14.5], [-21, -14.5]],
  lane: { x: [-14.6, 1.5], z: [-21, -17.5] },
  /** Reaches under the whole flight to the crater ring: who falls short lands here and not in the lava. */
  bulge: { x: [-9.6, 4.5], z: [-17.5, -12.6] },
  /** Roofed pump house on the lane: the way leads through it. */
  house: { x: [-12.6, -6.6], roof: 6.5 },
} as const;
const W = WORKS;
const solid = (x0: number, z0: number, x1: number, z1: number, y1: number): Prim => box([x0, LAVA_Y, z0], [x1, y1, z1], 'floor', BARE);
const works: Prim[] = both([
  solid(-21, -21, -14.6, -14.5, Y2),
  solid(W.lane.x[0], W.lane.z[0], W.lane.x[1], W.lane.z[1], Y2),
  solid(W.bulge.x[0], W.bulge.z[0], W.bulge.x[1], W.bulge.z[1], Y2),
  // Pump house: roof on two short walls towards the lava, open at both ends and in the middle.
  shield([W.house.x[0], W.house.roof, -17.5], [W.house.x[1], W.house.roof, -17.5], -21),
  box([W.house.x[0], Y2, -17.8], [W.house.x[0] + 1.1, W.house.roof, -17.5], 'metal', BARE),
  box([W.house.x[1] - 1.1, Y2, -17.8], [W.house.x[1], W.house.roof, -17.5], 'metal', BARE),
]);
/** Pumps and tanks: middle, radius, height above level 2. They touch the handrail: in a gap of 0.6 m a falling body stuck fast. */
export const PUMPS = [[3.5, -14.3, 0.85, 2.1], [-8.75, -13.7, 0.7, 1.3]] as const;
const pumps: Prim[] = both(PUMPS.map(([x, z, r, h]) => cylinder([x, Y2, z], r, h, 'metal', BARE)));

// --- level 3: platform around the needle, bridges, corners ------------------------------------------------------------------
/** Half planes `a x + b z <= c` cut a convex outline. */
function clip(poly: readonly P2[], a: number, b: number, c: number): P2[] {
  const out: P2[] = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length]!, dp = a * p[0] + b * p[1] - c, dq = a * q[0] + b * q[1] - c;
    if (dp <= 1e-9) out.push(p);
    if ((dp < -1e-9 && dq > 1e-9) || (dp > 1e-9 && dq < -1e-9)) { const t = dp / (dp - dq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  });
  return out;
}
const S = Math.SQRT1_2;
/** Octagon with flats at `r`; the lava falls through a notch in the south-east, the one in the north-west is dry. */
export const PLATFORM = { r: 6, notch: 1.4, inner: 4.4 } as const;
const octagon = (r: number): P2[] => Array.from({ length: 8 }, (_, i): P2 => { const w = ((i + 0.5) * Math.PI) / 4, k = r / Math.cos(Math.PI / 8); return [k * Math.cos(w), k * Math.sin(w)]; });
const P = PLATFORM, ring = octagon(P.r);
const middle = clip(clip(ring, S, S, P.inner), -S, -S, P.inner); // along the diagonal south-west to north-east
const lips = clip(ring, -S, -S, -P.inner); // beyond the inner edge, south-east
export const HORN = { x: [-4.7, -0.9], z: [-8.4, -5.2] } as const;
/** A point at a level from distances along the diagonals: `p` towards the south-east, `q` towards the north-east. */
export const diagonal = (p: number, q: number, y: number): Vec3T => [(p + q) * S, y, (p - q) * S];
/** Where the bridge meets the north-east flat of the platform: distance from its middle. */
const BRIDGE_AT = -0.75;
/** Bridge from the corner to the platform, end points on its middle line, a little inside both. Bots turn 1 m before an edge: on a narrower one they fight on the spot. */
export const BRIDGE = { a: diagonal(BRIDGE_AT, P.r - 0.15, Y3), b: diagonal(-1.06, 22, Y3), half: 1.7 } as const;
export const cornerNE: readonly P2[] = [[13.5, -21], [21, -21], [21, -15], [15.9, -15], [13.5, -17.4]];
const deck = (outline: readonly P2[], y: number, mat: 'metal' | 'dark' | 'grate' = 'metal'): Prim => prism(outline, y - DECK, y, mat, BARE);
const rect = (x0: number, z0: number, x1: number, z1: number): P2[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const needleDeck: Prim[] = [
  // Halves, so that everything on this level is symmetric to the bit.
  ...both([
    deck(clip(middle, 0, 1, 0), Y3), deck(clip(lips, S, -S, -P.notch), Y3), deck(clip(lips, -S, S, -P.notch), Y3),
    deck(rect(HORN.x[0], HORN.z[0], HORN.x[1], HORN.z[1]), Y3),
    deck(cornerNE, Y3), slab(BRIDGE.a, BRIDGE.b, BRIDGE.half, DECK, 'grate'),
  ]),
];

// --- level 4 and 5 -------------------------------------------------------------------------------------------------------------
export const LAB = { x: [14.2, 21], z: [-4, 5], shelf: { x: [13.1, 17.5], z: [5, 14.9] }, wall: { x: 17.35, z: [-1.2, 1.2] }, roof: 13.5 } as const;
export const RING5 = { corner: [[15.8, 21], [15.8, 13.7], [17.5, 13.7], [17.5, 15], [21, 15], [21, 21]], lane: { x: [-1.66, 15.8], z: [17.9, 21] } } as const;
const upper: Prim[] = both([
  deck(rect(LAB.x[0], LAB.z[0], LAB.x[1], LAB.z[1]), Y4),
  deck(rect(LAB.shelf.x[0], LAB.shelf.z[0], LAB.shelf.x[1], LAB.shelf.z[1]), Y4),
  // Laboratory: a glazed wall between way and terrace, a roof over the way.
  box([LAB.wall.x, Y4, LAB.wall.z[0]], [LAB.wall.x + 0.3, LAB.roof, LAB.wall.z[1]], 'metal', BARE),
  turned(shield([-LAB.wall.z[1] - 0.3, LAB.roof, -LAB.wall.x], [-LAB.wall.z[0] + 0.3, LAB.roof, -LAB.wall.x], -21)),
  deck(rect(15.8, 15, 21, 21), Y5), deck(rect(15.8, 13.7, 17.5, 15), Y5),
  deck(rect(RING5.lane.x[0], RING5.lane.z[0], RING5.lane.x[1], RING5.lane.z[1]), Y5),
]);
const ways: Prim[] = both([
  ...r1,
  ...decking(RAMPS.r2.a, RAMPS.r2.b, RAMPS.r2.half, 3),
  ...decking(RAMPS.r3.a, RAMPS.r3.b, RAMPS.r3.half, 3),
  ...decking(RAMPS.r4.a, RAMPS.r4.b, RAMPS.r4.half, 3),
  ...decking(RAMPS.r5.a, RAMPS.r5.b, RAMPS.r5.half, 4),
]);

// --- needle and crown ----------------------------------------------------------------------------------------------------------
export const CROWN = { x: 4.7, z: 3.7, cut: 2.1 } as const;
export const crownOutline: P2[] = [
  [CROWN.x, -CROWN.z + CROWN.cut], [CROWN.x, CROWN.z - CROWN.cut], [CROWN.x - CROWN.cut, CROWN.z], [-CROWN.x + CROWN.cut, CROWN.z],
  [-CROWN.x, CROWN.z - CROWN.cut], [-CROWN.x, -CROWN.z + CROWN.cut], [-CROWN.x + CROWN.cut, -CROWN.z], [CROWN.x - CROWN.cut, -CROWN.z],
];
/** Rock needle: height and circumradius of its octagon, foot to crown. */
export const NEEDLE: readonly P2[] = [[LAVA_Y, 3.4], [2.4, 2.75], [Y3, 2.25], [11.5, 2], [15, 2.3], [17.4, 3.5]];
const around = (r: number): P2[] => Array.from({ length: 8 }, (_, i): P2 => [r * Math.cos(((i + 0.5) * Math.PI) / 4), r * Math.sin(((i + 0.5) * Math.PI) / 4)]);
/** Channel in the shoulder of the needle: the lava leaves the rock here (south-east); the one opposite is dry. It ends under the cut
 * corner of the crown, where no body has head room: on a longer one a fallen body stood fast. */
export const SPOUT = { y: [15.1, 15.9], r: [1.8, 4.3], half: 0.85 } as const;
/** Middle line of the lava fall. */
export const FALL = { at: 5.75 * S, r: 0.62, top: 15.55 } as const;
const needle: Prim[] = [
  ...NEEDLE.slice(1).map(([y, r], i): Prim => {
    const [y0, r0] = NEEDLE[i]!;
    return { kind: 'prism', mat: 'wall', ...BARE, a: around(r0).map(([x, z]): Vec3T => [x, y0, z]), b: around(r).map(([x, z]): Vec3T => [x, y, z]) };
  }),
  prism(crownOutline, 17.4, Y6, 'metal', BARE),
  ...both([prism([[SPOUT.r[0], -SPOUT.half], [SPOUT.r[1], -SPOUT.half * 0.8], [SPOUT.r[1], SPOUT.half * 0.8], [SPOUT.r[0], SPOUT.half]].map(([p, q]): P2 => [(p! - q!) * S, (p! + q!) * S]), SPOUT.y[0], SPOUT.y[1], 'wall', BARE)]),
];

// --- wall of the vent ------------------------------------------------------------------------------------------------------------
export const CHAMFER = 1.9;
/** Free-standing columns before the wall where nobody walks: middle, circumradius, top. They only break the flat wall. Nobody
 * could leave their tops again, so each ends in a steep break that leans on the wall: a body slides on into
 * the lava. */
export const PIPES: readonly (readonly [number, number, number, number])[] = [
  [-20.4, 5.6, 0.85, 4.6], [-20.2, 7.1, 0.85, 3.3], [-20.5, 8.6, 0.85, 5.4], [-20.3, 11.6, 0.85, 3], [-20.5, 13.1, 0.85, 4.4],
  [-20.3, 19.6, 0.9, 4.2], [-18.9, 20.4, 0.9, 5], [-17.4, 20.3, 0.85, 3.4], [-20.4, 17.9, 0.85, 3.2], [-13.6, 20.4, 0.85, 3.1], [-12.2, 20.5, 0.85, 4.1], [-6.2, 20.4, 0.85, 2.9],
];
/** Height of such a break at a point: it rises towards the wall behind the column. */
export const breakAt = ([x, z, , h]: readonly [number, number, number, number], a: number, b: number): number => h + 1.2 * (Math.abs(x) > Math.abs(z) ? Math.sign(x) * (a - x) : Math.sign(z) * (b - z));
const walls: Prim[] = [
  ...both([
    box([-OUT, LAVA_Y, -OUT], [OUT, RIM_Y, -WALL], 'wall', BARE),
    box([WALL, LAVA_Y, -WALL], [OUT, RIM_Y, WALL], 'wall', BARE),
    prism([[WALL, -WALL], [WALL - CHAMFER, -WALL], [WALL, -WALL + CHAMFER]], LAVA_Y, RIM_Y, 'wall', BARE),
    prism([[-WALL, -WALL], [-WALL, -WALL + CHAMFER], [-WALL + CHAMFER, -WALL]], LAVA_Y, RIM_Y, 'wall', BARE),
    box([-OUT, RIM_Y, -OUT], [OUT, TOP, -WALL], 'wall', HIDDEN),
    box([WALL, RIM_Y, -WALL], [OUT, TOP, WALL], 'wall', HIDDEN),
  ]),
  box([-OUT, TOP - 0.4, -OUT], [OUT, TOP, OUT], 'wall', HIDDEN),
];
const pipes: Prim[] = both(PIPES.map((p): Prim => {
  const o = hexagon(p[0], p[1], p[2]);
  return { kind: 'prism', mat: 'wall', ...BARE, a: o.map(([a, b]): Vec3T => [a, LAVA_Y, b]), b: o.map(([a, b]): Vec3T => [a, breakAt(p, a, b), b]) };
}));

// --- railings ----------------------------------------------------------------------------------------------------------------------
/** Edges where no jump is meant: a handrail. Points on the floor, in the middle of the rail. */
const T = 0.06;
/** Gap in the rail of the ring, x on the south side: wider than the landing field, or who dodges in the air hits the rail from outside. */
export const GATE = [2.15, 9.6] as const;
export const RAILS: readonly (readonly [Vec3T, Vec3T])[] = [
  // Ramps. The wall closes the other side of R1 to R4. The pocket beside the foot of R1 ends at the lava.
  [[RAMPS.r1.x[1] - T, Y1, -3.95], [-16.3, Y1, -4.72]],
  [[RAMPS.r1.x[1] - T, Y1 + 0.3, -3.5], [RAMPS.r1.x[1] - T, Y2, -14.5]],
  [[3.3, Y2 + 0.54, -17.5 - T], [13.5, Y3, -17.5 - T]], // starts before the ramp is as high as the handrail of the bulge
  [[17.5 + T, Y3, -15], [17.5 + T, Y4, -4]],
  [[17.5 + T, Y4 + 0.432, 6.2], [17.5 + T, Y5, 15]], // before that the shelf beside it is within a step
  [[1.66 - T, Y5, 17.9], [1.66 - T, Y6, 3.7]], [[-1.66 + T, Y5, 17.9], [-1.66 + T, Y6, 3.7]],
  // Level 2. The front of the bulge is open: dam below.
  [[-14.6 - T, Y2, -14.5], [-14.6 - T, Y2, -17.5 + T]], [[-14.6, Y2, -17.5 - T], [-12.6, Y2, -17.5 - T]],
  [[-11.5, Y2, -17.5 - T], [-9.6, Y2, -17.5 - T]],
  [[-9.6 + T, Y2, -17.5], [-9.6 + T, Y2, -12.6]], [[4.5 - T, Y2, -17.5], [4.5 - T, Y2, -12.6]],
  [[-17.5, Y2, -14.5 - T], [-14.6, Y2, -14.5 - T]],
  // Level 3. Open: the front of the horns.
  [[HORN.x[0] + T, Y3, -8.4], [HORN.x[0] + T, Y3, -5.2]], [[HORN.x[0], Y3, -5.2 - T], [-3.25, Y3, -5.2 - T]], [[HORN.x[1] - T, Y3, -8.4], [HORN.x[1] - T, Y3, -6.6]],
  ...[-1, 1].map((k) => { const { a, b, half } = BRIDGE, l = Math.hypot(b[0] - a[0], b[2] - a[2]), n = (k * (half - T)) / l, nx = -(b[2] - a[2]) * n, nz = (b[0] - a[0]) * n; const at = (t: number): Vec3T => [a[0] + (b[0] - a[0]) * t + nx, Y3, a[2] + (b[2] - a[2]) * t + nz]; return [at(0.35 / l), at(1 - 0.3 / l)]; }),
  [[15.9, Y3, -15 - T], [17.5, Y3, -15 - T]],
  // Level 4. Open: the end of the shelf, above the south-east corner of level 2, and the terrace above the island.
  [[13.1 + T, Y4, 5], [13.1 + T, Y4, 14.9]], [[13.1, Y4, 5 + T], [14.2, Y4, 5 + T]], [[14.2, Y4, -4 + T], [17.5, Y4, -4 + T]],
  // Level 5. Open: the lip above the shelf of level 4 and the gate where the pad from level 3 lands.
  [[1.66, Y5, 17.9 + T], [GATE[0], Y5, 17.9 + T]], [[GATE[1], Y5, 17.9 + T], [15.8, Y5, 17.9 + T]], [[15.8 + T, Y5, 13.7], [15.8 + T, Y5, 17.9]], [[-1.66 + T, Y5, 17.9], [-1.66 + T, Y5, 21]],
  // Crown: only the cut corners towards the lava fall.
  [[CROWN.x - T, Y6, CROWN.z - CROWN.cut], [CROWN.x - CROWN.cut, Y6, CROWN.z - T]],
].map((r) => r as unknown as readonly [Vec3T, Vec3T]).concat(platformRails());
function platformRails(): (readonly [Vec3T, Vec3T])[] {
  const at = (p: number, q: number): Vec3T => diagonal(p, q, Y3);
  const n = P.notch + T, e = P.inner - T, w = P.r - T, t = P.r * Math.tan(Math.PI / 8) - 0.02;
  const flat = (k: number, from = -1, to = 1): readonly [Vec3T, Vec3T] => {
    const a = (k * Math.PI) / 4, c = Math.cos(a), s = Math.sin(a);
    return [[w * c - from * t * s, Y3, w * s + from * t * c], [w * c - to * t * s, Y3, w * s + to * t * c]];
  };
  return [
    [at(e, -n), at(e, n)], [at(e, n), at(w, n)], [at(e, -n), at(w, -n)], // around the notch
    [at(w, n), at(w, t)], // the other side opens to the southern horn
    flat(0, -0.4), // east flat, open like the corner beside the bridge: there the pad to the laboratory throws over the edge, neck of the shore below
    // North flat beside the horn: open above the lobe of the shore, two levels down.
    flat(-2, 1.9 / t, 1),
  ];
}

export const railHeight = (a: Vec3T, b: Vec3T): number => (a[1] === b[1] ? RAIL_H : RAMP_RAIL_H);
/** Clips of the handrails. */
const rails: Prim[] = both(RAILS.map(([a, b]): Prim => slab([a[0], a[1] + railHeight(a, b), a[2]], [b[0], b[1] + railHeight(a, b), b[2]], T, RAIL_BAR, 'metal', HIDDEN)));

/** The prims by theme, for the builders of the visible surfaces. */
export const PARTS = { shore, columns, works, pumps, needleDeck, upper, ways, needle, walls, pipes, rails } as const;
const prims: Prim[] = Object.values(PARTS).flat();

// --- spawns ---------------------------------------------------------------------------------------------------------------
const yawToCentre = (x: number, z: number): number => Math.round((Math.atan2(x, z) * 180) / Math.PI);
const spawns: SpawnDef[] = ([
  [-15.6, Y1, 0.9], [-16.2, Y2, -15.4], [-1, Y2, -19.6], [19.4, Y3, -19.2], [19.6, Y4, 0.2], [19.6, Y5, 16.3], [9.7, Y5, 19.6],
] as Vec3T[]).flatMap(pair).map((pos): SpawnDef => ({ pos, yawDeg: yawToCentre(pos[0], pos[2]) }));

// --- pickups --------------------------------------------------------------------------------------------------------------
const pickups: PickupSpot[] = [];
const add = (kind: PickupKind, ...spots: Vec3T[]): void => {
  for (const pos of spots) pickups.push({ kind, pos });
};
/** Height on the last ramp to the crown, `z` metres from the middle. */
const onR5 = (z: number): number => Y5 + ((RAMPS.r5.a[2] - z) / (RAMPS.r5.a[2] - RAMPS.r5.b[2])) * STOREY;
add('mega', [0, Y6, 0]);
add('armorHeavy', [15.6, Y4, 11.6]);
add('weaponRail', ...pair([0.2, Y5, 19.9]), [-15.6, Y4, -11.6]); // the other laboratory
add('weaponRocket', ...pair([0.9, Y3, -4.5]), ...pair([14.9, Y3, -19.6]));
add('weaponPlasma', ...pair([-9.6, Y2, -19.5]), ...pair([16.4, Y4, 5.8]));
add('weaponShotgun', ...pair([-17, Y1, -3]), ...pair([-1.4, Y1, -10.9]));
add('armorLight', ...pair([-19.8, Y1, 1.8]), ...pair([(BRIDGE.a[0] + BRIDGE.b[0]) / 2, Y3, (BRIDGE.a[2] + BRIDGE.b[2]) / 2]));
add('health', ...pair([8.6, Y1, -9]), ...pair([1.4, Y2, -15.6]), ...pair([19.8, Y4, 3.8]), ...pair([13.2, Y5, 19.6]));
for (const z of [13.6, 10.8, 8]) add('armorShard', ...pair([0, onR5(z), z]));
for (const t of [0.25, 0.75]) add('armorShard', ...pair([BRIDGE.a[0] + (BRIDGE.b[0] - BRIDGE.a[0]) * t, Y3, BRIDGE.a[2] + (BRIDGE.b[2] - BRIDGE.a[2]) * t]));
add('ammoPulse', ...pair([-11.2, Y1, 3.4]), ...pair([20, Y4, -3]));
add('ammoShells', ...pair([-10.4, Y1, -7]));
add('ammoCells', ...pair([-13.4, Y2, -19.6]), ...pair([16.6, Y5, 14.4]));
add('ammoRockets', ...pair([-2.4, Y3, -3.4]));
add('ammoSlugs', [18.4, Y3, -15.8]);
add('ammoRockets', [-18.4, Y3, 15.8]);

// --- jump pads --------------------------------------------------------------------------------------------------------------
const twice = (d: JumpPadDef): JumpPadDef[] => [d, { ...d, pos: pair(d.pos)[1]!, target: pair(d.target)[1]! }];
const jumpPads: JumpPadDef[] = [
  ...twice({ pos: [3.4, Y1, -7.8], radius: 0.75, target: [-2, Y2, -15], apex: 2 }), // dam -> pump works
  ...twice({ pos: [11.2, Y1, 0], radius: 0.75, target: [4.1, Y3, 0.5], apex: 2.1 }), // island -> needle
  ...twice({ pos: [-3.05, Y3, -7], radius: 0.75, target: [-3.9, Y5, -19.45], apex: 2.6 }), // horn -> crater ring
  ...twice({ pos: [15.6, Y4, -2.4], radius: 0.75, target: [3, Y6, -0.2], apex: 1.6 }), // laboratory -> crown
  ...twice({ pos: [9, Y1, -4.9], radius: 0.75, target: [18, Y3, -17.4], apex: 4 }), // dam -> corner of level 3
  ...twice({ pos: [-8, Y1, 0.2], radius: 0.75, target: [-15.8, Y4, -6.2], apex: 2.4 }), // island -> laboratory
  ...twice({ pos: [-6, Y1, -7.7], radius: 0.75, target: [-6.8, Y5, -19.45], apex: 3 }), // shore -> crater ring
  ...twice({ pos: [-7.2, Y2, -15.4], radius: 0.75, target: [-15.3, Y4, -13.3], apex: 2.4 }), // pump works -> shelf of level 4
  ...twice({ pos: [-4.8, Y3, 1.95], radius: 0.75, target: [-15.7, Y4, -0.9], apex: 4 }), // needle -> laboratory
  ...twice({ pos: [14.4, Y4, 9], radius: 0.75, target: [17.45, Y5, 16.85], apex: 2.4 }), // shelf of level 4 -> corner of the crater ring
];

/** Way points where the grid of nodes misses a diagonal: arms of the shore and the bridges. Both directions. */
const bridgesAndArms: { from: Vec3T; to: Vec3T; kind: 'walk' }[] = [
  [[-10.6, Y1, -4.4], [-9.4, Y1, -7.8]], [[-9.4, Y1, -7.8], [-6.8, Y1, -9.2]], [[8.6, Y1, -9], [10.6, Y1, -4.6]],
  [diagonal(BRIDGE_AT, 4.9, Y3), diagonal(-0.8, 8, Y3)], [diagonal(-0.8, 8, Y3), diagonal(-0.88, 11, Y3)], [diagonal(-0.88, 11, Y3), diagonal(-0.96, 14.2, Y3)], [diagonal(-0.96, 14.2, Y3), diagonal(-1, 17.6, Y3)], [diagonal(-1, 17.6, Y3), diagonal(-1.04, 20.6, Y3)],
].flatMap(([a, b]) => { const p = pair(a as unknown as Vec3T), q = pair(b as unknown as Vec3T); return [0, 1].flatMap((i) => [{ from: p[i]!, to: q[i]!, kind: 'walk' as const }, { from: q[i]!, to: p[i]!, kind: 'walk' as const }]); });

/** Marked edges for bots: from the edge to the landing. Level 3 -> 1 beside the horn, level 4 -> 2 at the end of the shelf. */
const falls: { from: Vec3T; to: Vec3T; kind: 'drop' }[] = ([
  [[0.8, Y3, -5.4], [0.6, Y1, -7.6]], [[15.4, Y4, 14.3], [15.6, Y2, 16.7]],
] as [Vec3T, Vec3T][]).flatMap(([a, b]) => pair(a).map((from, i) => ({ from, to: pair(b)[i]!, kind: 'drop' as const })));

/**
 * Baked light. The lava shines from below over all open parts of the lake, strongest at the foot of the fall; the station has a few cool
 * lamps, and every pad throws a little olive light on its deck.
 */
const LAVA_LIGHT = 0xff5218, LAMP = 0xb8d2ff, OLIVINE = 0x6cff3a;
const lights: BakeLight[] = [
  ...([[-16.8, 9.4], [-10.2, 8.8], [-16.4, 16.2], [-9.6, 16], [-12.8, -9.6], [6.4, 5.2], [-3.6, 3.4]] as P2[]).flatMap(([x, z]) => pair([x, -0.7, z])).map((pos): BakeLight => ({ pos, color: LAVA_LIGHT, intensity: 1.7, range: 13 })),
  { pos: [4.9, -0.5, 4.9], color: LAVA_LIGHT, intensity: 2.2, range: 17 }, { pos: [-4.9, -0.5, -4.9], color: LAVA_LIGHT, intensity: 0.8, range: 14 },
  { pos: [4.9, 5, 4.9], color: LAVA_LIGHT, intensity: 0.9, range: 8 }, { pos: [4.9, 12, 4.9], color: LAVA_LIGHT, intensity: 0.8, range: 8 },
  ...([[-9.6, 6.2, -19.2], [-2.6, 6.6, -19.6], [17.6, 9.8, -17.6], [19.2, 13.3, 0.2], [17.6, 13.6, 10.2], [16.8, 16.6, 18.6], [6, 16.4, 20]] as Vec3T[]).flatMap(pair).map((pos): BakeLight => ({ pos, color: LAMP, intensity: 0.75, range: 7.5 })),
  { pos: [0, 21, 0], color: LAMP, intensity: 0.8, range: 9 },
  ...(jumpPads.map((d): Vec3T => [d.pos[0], d.pos[1] + 0.5, d.pos[2]])).map((pos): BakeLight => ({ pos, color: OLIVINE, intensity: 0.8, range: 3 })),
];

export const caldera: MapDef = {
  id: 'caldera',
  name: 'DEEP CALDERA',
  description: 'Research station in the vent of a volcano: six levels on a double helix around a rock needle, and lava that nobody survives.',
  theme: 'caldera',
  bounds: { min: [-OUT, LAVA_Y, -OUT], max: [OUT, TOP, OUT] },
  killY: KILL_Y,
  lava: LAVA_Y,
  prims,
  spawns,
  pickups,
  jumpPads,
  lights,
  nav: {
    spacing: 2.6,
    holdFlight: true,
    links: [...bridgesAndArms, ...falls, ...pair([0, Y3, -5.4]).map((from, i) => ({ from, to: pair([-3.05, Y3, -7])[i]!, kind: 'walk' as const }))],
    // Tops of rock, pumps and roofs that only a blast reaches.
    exclude: [
      ...COLUMNS.flatMap(([x, z, , h]) => pair([x, h, z])), ...PUMPS.flatMap(([x, z, , h]) => pair([x, Y2 + h, z])),
      // Corners at the wall behind other nodes: two in the pump house, one each on level 3 and 5. Then what stands close to pads and their landings.
      ...([[-10.4, Y2, -20.6], [-7.8, Y2, -20.6], [14.7, Y3, -20.6], [-17.1, Y5, -20.6],
        [17.4, Y3, -15.6], [-15.6, Y2, -16.7], [19.85, Y3, -15.4], [0.6, Y1, -7.6], [20.2, Y4, -0.8], [-6.45, Y2, -16.35], [10.3, Y1, -1.3], [-15.2, Y2, -15.15]] as Vec3T[]).flatMap(pair),
    ].map(([x, y, z]) => ({ min: [x - 0.9, y - 0.2, z - 0.9] as Vec3T, max: [x + 0.9, y + 0.4, z + 0.9] as Vec3T })).concat(
      [{ min: [-22, RIM_Y - 0.1, -22], max: [22, RIM_Y + 0.2, 22] }],
    ),
  },
  recommendedBots: [6, 10],
};
