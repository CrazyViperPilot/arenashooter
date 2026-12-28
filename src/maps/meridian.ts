// Arena 9 - FROST MERIDIAN (ARCHITECTURE §9.13): a polar observatory on the summit of a mountain, under northern lights. +x east, -z north.
//
//        N   terrace 5.4 ____________            Four heights: 1 ice -4.2, 2 courts 0, 3 outcrop 2.7, 4 ramparts 5.4.
//   outcrop  |  arm  |walkway|terrace|           The meridian wall runs north - south through the round observatory; a gate leads
//    2.7     | (gate)|  yard |  hall |stairs     through each of its arms. A crevasse cuts the summit east - west and ends in the
//   ---------+--\ ___|__ /---+  court |          open sky; under the observatory it widens to an ice cave, open to the dome.
//   bridge  crevasse( DRUM )landing   | bridge
//   ---------+-- /‾‾‾‾‾‾\ ---+-trench-+          The west half is the east half turned by 180 degrees: hall and terrace stand in the
//    stairs  | court | (gate)| field  | outcrop  north-east and south-west, the snow field with the outcrop in the south-east and
//    terrace |  yard |  arm  |        |  2.7     north-west.
//
// Only the telescope under the dome is not symmetric; it hangs above everything a body can reach. Surfaces of all `bare` prims and
// all decoration come from `builders/meridianDetails.ts`.
import type { PickupKind, Vec3T } from '../core/types';
import type { BakeLight, JumpPadDef, MapDef, PickupSpot, Prim, PrismPrim, SpawnDef } from './MapDef';
import { box, prism, ramp, rotate180, type PrimOpts } from './helpers';

export type P2 = readonly [number, number];

// --- dimensions -------------------------------------------------------------------------------------------------------
export const OUT = 22;
/** Inner face of the outer walls. */
export const WALL = 21;
export const ICE_Y = -4.2;
export const COURT_Y = 0;
export const CRAG_Y = 2.7;
export const RAMPART_Y = 5.4;
export const HEIGHTS = [ICE_Y, COURT_Y, CRAG_Y, RAMPART_Y] as const;
/** Lower end of the rock; whoever falls beside the crevasse dies below it. */
export const ABYSS_Y = -9;
export const KILL_Y = -9.6;
const TOP = 17;
/** Nobody flies higher than this; the dome closes above it. */
export const LID_Y = 13.2;
/** Handrails as in DEEP CALDERA: only a thin bar collides, shots pass above and below. */
export const RAIL_H = 0.9;
export const RAIL_BAR = 0.1;

const HIDDEN: PrimOpts = { visible: false };
const BARE: PrimOpts = { bare: true };
const both = (prims: readonly Prim[]): Prim[] => [...prims, ...rotate180(prims)];
const pair = (p: Vec3T): Vec3T[] => [p, [-p[0] + 0, p[1], -p[2] + 0]];

// --- observatory ------------------------------------------------------------------------------------------------------
/** Octagon: distances of its flats from the middle, and heights. */
export const DRUM = { out: 8, inner: 7.4, cave: 6.6, eye: 3.2, gallery: 4, top: 9.6, deck: 0.4, door: 1.7, doorH: 3.2 } as const;
const TAN = Math.tan(Math.PI / 8);
/** Point on flat `k` (0 east, 2 south, 4 west, 6 north): `r` outwards, `t` metres along it. */
export const onFlat = (k: number, r: number, t: number): P2 => { const w = (k * Math.PI) / 4, c = Math.cos(w), s = Math.sin(w); return [r * c - t * s, r * s + t * c]; };
/** Ring segment over a flat between two distances, mitred at its ends. */
export const wedge = (k: number, r0: number, r1: number): P2[] => [onFlat(k, r0, -r0 * TAN), onFlat(k, r1, -r1 * TAN), onFlat(k, r1, r1 * TAN), onFlat(k, r0, r0 * TAN)];
/** Doors by flat: at the court and at the gallery. The other diagonals have windows. */
export const DOORS = { court: [0, 3, 4, 7], gallery: [0, 2, 4, 6] } as const;
const isDoor = (list: readonly number[], k: number): boolean => list.includes(k);
function drumWall(k: number): Prim[] {
  const { out, inner, door, doorH, top } = DRUM, prims: Prim[] = [];
  const whole = (y0: number, y1: number): void => { prims.push(prism(wedge(k, inner, out), y0, y1, 'wall', BARE)); };
  const jambs = (y0: number, y1: number): void => {
    for (const s of [-1, 1]) prims.push(prism([onFlat(k, inner, s * inner * TAN), onFlat(k, out, s * out * TAN), onFlat(k, out, s * door), onFlat(k, inner, s * door)], y0, y1, 'wall', BARE));
  };
  if (isDoor(DOORS.court, k)) { jambs(COURT_Y, doorH); whole(doorH, RAMPART_Y); } else whole(COURT_Y, RAMPART_Y);
  if (isDoor(DOORS.gallery, k)) { jambs(RAMPART_Y, RAMPART_Y + doorH); whole(RAMPART_Y + doorH, top); } else whole(RAMPART_Y, top);
  return prims;
}
/** Dome: distance of its flats and height, tier by tier. The slit along the meridian is only seen (`meridianDome.ts`). */
export const DOME: readonly P2[] = [[8.3, DRUM.top], [7.5, 11.7], [5.4, 13.9]];
const domeTier = (k: number, i: number): PrismPrim => {
  const [r0, y0] = DOME[i]!, [r1, y1] = DOME[i + 1]!;
  const end = (r: number, y: number): Vec3T[] => wedge(k, r - 0.3, r).map(([x, z]): Vec3T => [x, y, z]);
  return { kind: 'prism', mat: 'metal', ...BARE, a: end(r0, y0), b: end(r1, y1) };
};
const half = [0, 1, 2, 3] as const; // flats east to south-west; the others follow by the half turn
const drum: Prim[] = both(half.flatMap((k) => [
  prism(wedge(k, DRUM.eye, DRUM.cave), COURT_Y - DRUM.deck, COURT_Y, 'floor', BARE),
  prism(wedge(k, DRUM.gallery, DRUM.inner), RAMPART_Y - DRUM.deck, RAMPART_Y, 'floor', BARE),
  ...drumWall(k),
]));
const dome: Prim[] = both(half.flatMap((k) => [domeTier(k, 0), domeTier(k, 1)]));
/** Balconies over the landings east and west; the pads of the outer bridges throw onto them. */
export const BALCONY = { x: [8, 11.4], z: 2.6 } as const;
/** Pillars of ice in the cave, on the diagonals. */
export const ICE_PILLARS = { r: 4.4, half: 0.45 } as const;

/** Meridian telescope: hangs on an axle across the dome and looks north through the slit. */
export const TELESCOPE = { axle: 10.7, tilt: (52 * Math.PI) / 180, radius: 0.85, down: 2.3, up: 6.4 } as const;
/** Point on its axis, `d` metres towards the sky. */
export const onTube = (d: number): Vec3T => [0, TELESCOPE.axle + d * Math.sin(TELESCOPE.tilt), -d * Math.cos(TELESCOPE.tilt)];
const tubeRing = (d: number, r: number): Vec3T[] => {
  const c = onTube(d), s = Math.sin(TELESCOPE.tilt), k = Math.cos(TELESCOPE.tilt);
  return Array.from({ length: 8 }, (_, i): Vec3T => { const w = ((i + 0.5) * Math.PI) / 4, a = r * Math.cos(w), b = r * Math.sin(w); return [c[0] + a, c[1] + b * k, c[2] + b * s]; });
};
const telescope: Prim[] = [
  { kind: 'prism', mat: 'metal', ...BARE, a: tubeRing(-TELESCOPE.down, TELESCOPE.radius), b: tubeRing(TELESCOPE.up, TELESCOPE.radius) },
  box([-7.45, TELESCOPE.axle - 0.3, -0.3], [7.45, TELESCOPE.axle + 0.3, 0.3], 'metal', BARE),
];

// --- summit: rock, crevasse, cave ---------------------------------------------------------------------------------------
/** Crevasse: width, end of the ice floor, bridges. The trench climbs out of it. */
export const CLEFT = { z: 4, ice: 15, landing: 11.6, bridge: [16.8, 21] } as const;
export const TRENCH = { x: [11.6, 15], z: [4, 14.4] } as const;
const C = DRUM.cave, CT = C * TAN;
const rock = (outline: readonly P2[], y1: number = COURT_Y): Prim => prism(outline, ABYSS_Y, y1, 'floor', BARE);
const block = (x0: number, z0: number, x1: number, z1: number, y1: number = COURT_Y, y0: number = ABYSS_Y): Prim => box([x0, y0, z0], [x1, y1, z1], 'floor', BARE);
const ground: Prim[] = [
  // Two halves north and south of the cave, each symmetric to the other.
  ...both([
    block(-C, -WALL, WALL, -C),
    block(-WALL, -WALL, -TRENCH.x[1], -CLEFT.z), block(-TRENCH.x[1], -WALL, -C, -TRENCH.z[1]), // round the trench of the west half
    block(-TRENCH.x[0], -TRENCH.z[1], -C, -CLEFT.z),
    block(C, -C, WALL, -CLEFT.z),
    rock([[CT, -C], [C, -C], [C, -CT]]), rock([[-CT, -C], [-C, -CT], [-C, -C]]),
    box([C, COURT_Y - DRUM.deck, -CLEFT.z], [CLEFT.landing, COURT_Y, CLEFT.z], 'floor', BARE),
    box([CLEFT.bridge[0], COURT_Y - 0.5, -CLEFT.z], [CLEFT.bridge[1], COURT_Y, CLEFT.z], 'metal', BARE),
  ]),
];
const ice: Prim[] = [
  box([-CLEFT.ice, ABYSS_Y, -C], [CLEFT.ice, ICE_Y, C], 'grate', BARE),
  ...both([
    // Trench: ramp of trodden snow between walls of ice.
    ramp([TRENCH.x[0], ICE_Y, TRENCH.z[0]], [TRENCH.x[1], COURT_Y, TRENCH.z[1]], '+z', 'floor', BARE),
    box([TRENCH.x[0], ABYSS_Y, TRENCH.z[0]], [TRENCH.x[1], ICE_Y, TRENCH.z[1]], 'grate', BARE),
    ...[1, 7].map((k): Prim => {
      const at = (r: number, t: number): P2 => onFlat(k, r, t), { r, half: h } = ICE_PILLARS;
      return prism([at(r - h, -h), at(r + h, -h), at(r + h, h), at(r - h, h)], ICE_Y, COURT_Y - DRUM.deck, 'grate', BARE);
    }),
  ]),
];

// --- meridian wall -------------------------------------------------------------------------------------------------------
export const ARM = { half: 1.8, gate: [12.3, 15.7], house: { half: 2.6, z: [11.7, 16.3] }, gateH: 3.6, parapet: 0.9 } as const;
const arms: Prim[] = both([
  box([-ARM.half, COURT_Y, -WALL], [ARM.half, RAMPART_Y, -ARM.house.z[1]], 'wall', BARE),
  box([-ARM.half, COURT_Y, -ARM.house.z[0]], [ARM.half, RAMPART_Y, -DRUM.out], 'wall', BARE),
  box([-ARM.house.half, COURT_Y, -ARM.house.z[1]], [ARM.house.half, ARM.gateH, -ARM.gate[1]], 'wall', BARE),
  box([-ARM.house.half, COURT_Y, -ARM.gate[0]], [ARM.house.half, ARM.gateH, -ARM.house.z[0]], 'wall', BARE),
  box([-ARM.house.half, ARM.gateH, -ARM.house.z[1]], [ARM.house.half, RAMPART_Y, -ARM.house.z[0]], 'wall', BARE),
  ...[-1, 1].map((s) => box([s > 0 ? ARM.house.half - 0.3 : -ARM.house.half, RAMPART_Y, -ARM.house.z[1]], [s > 0 ? ARM.house.half : -ARM.house.half + 0.3, RAMPART_Y + ARM.parapet, -ARM.house.z[0]], 'wall', BARE)),
]);

// --- hall and terrace (north-east) -----------------------------------------------------------------------------------------
export const TERRACE = { x: [10, 17.6, WALL], z: [-WALL, -16.2, -11], deck: 0.5 } as const;
export const WALKWAY = { x: [ARM.half, 10], z: [-WALL, -17.6] } as const;
export const STAIRS = { x: [17.6, WALL], z: [-16.2, -7.4] } as const;
/** Piers of the hall: middle and half width. */
export const PIERS: readonly (readonly [number, number, number])[] = [[10.45, -11.45, 0.45], [17.15, -11.45, 0.45], [10.45, -17.15, 0.45], [14, -16.4, 0.4]];
const T = TERRACE;
const terrace: Prim[] = both([
  box([T.x[0], RAMPART_Y - T.deck, T.z[0]], [T.x[1], RAMPART_Y, T.z[2]], 'floor', BARE),
  box([T.x[1], RAMPART_Y - T.deck, T.z[0]], [T.x[2], RAMPART_Y, T.z[1]], 'floor', BARE),
  box([WALKWAY.x[0], RAMPART_Y - 0.4, WALKWAY.z[0]], [WALKWAY.x[1], RAMPART_Y, WALKWAY.z[1]], 'floor', BARE),
  ...PIERS.map(([x, z, h]) => box([x - h, COURT_Y, z - h], [x + h, RAMPART_Y - T.deck, z + h], 'wall', BARE)),
  box([BALCONY.x[0], RAMPART_Y - 0.35, -BALCONY.z], [BALCONY.x[1], RAMPART_Y, BALCONY.z], 'metal', BARE),
]);
const stair: Prim[] = both([ramp([STAIRS.x[0], COURT_Y, STAIRS.z[0]], [STAIRS.x[1], RAMPART_Y, STAIRS.z[1]], '-z', 'floor', BARE)]);

// --- outcrop (south-east) --------------------------------------------------------------------------------------------------
export const CRAG = { x: [15, WALL], z: [10.5, WALL], slope: 4.5, ramp: { x: [9.2, 15], z: [17.7, WALL] } } as const;
const crag: Prim[] = both([
  block(CRAG.x[0], CRAG.z[0], CRAG.x[1], CRAG.z[1], CRAG_Y, COURT_Y),
  ramp([CRAG.x[0], COURT_Y, CRAG.slope], [CRAG.x[1], CRAG_Y, CRAG.z[0]], '+z', 'floor', BARE),
  ramp([CRAG.ramp.x[0], COURT_Y, CRAG.ramp.z[0]], [CRAG.ramp.x[1], CRAG_Y, CRAG.ramp.z[1]], '+x', 'floor', BARE),
]);

// --- cover -----------------------------------------------------------------------------------------------------------------
/** Boulders: middle, circumradius, foot, height, turn. */
export const BOULDERS: readonly (readonly [number, number, number, number, number, number])[] = [
  [5.9, 17.6, 1.25, COURT_Y, 1.75, 0.3], [9.3, 7, 1.05, COURT_Y, 1.35, 1.1], [5, 8.6, 0.8, COURT_Y, 1.1, 0.6],
];
const boulders: Prim[] = both(BOULDERS.map(([x, z, r, y, h, turn]) => prism(Array.from({ length: 7 }, (_, i): P2 => {
  const w = turn + (i * Math.PI * 2) / 7, k = r * (0.86 + 0.14 * Math.cos(i * 2.4 + turn * 5));
  return [x + k * Math.cos(w), z + k * Math.sin(w)];
}), y, y + h, 'wall', { ...BARE, taper: 0.72 })));
/** Crates, sledges and huts: min, max. */
export const CRATES: readonly (readonly [Vec3T, Vec3T])[] = [
  [[9.6, COURT_Y, -7.4], [10.9, COURT_Y + 1.2, -6.1]], [[5.2, COURT_Y, -14.9], [6.6, COURT_Y + 1.1, -13.5]],
  [[8.4, ICE_Y, 2.6], [9.7, ICE_Y + 1.2, 3.9]],
];
/** Weather hut on the outcrop. */
export const HUT = { x: [18.9, 20.5], z: [12, 13.6], h: 2.1 } as const;
const crates: Prim[] = both([
  ...CRATES.map(([a, b]) => box(a, b, 'metal', BARE)),
  box([HUT.x[0], CRAG_Y, HUT.z[0]], [HUT.x[1], CRAG_Y + HUT.h, HUT.z[1]], 'metal', BARE),
]);

// --- outer walls ------------------------------------------------------------------------------------------------------------
/** Stretches of the outer wall in the east half: min and max in plan, height. They end low where the view is wide. */
export const RAMPARTS: readonly (readonly [number, number, number, number, number])[] = [
  [WALL, -OUT, OUT, -7.4, 6.6], [WALL, -7.4, OUT, -CLEFT.z, 1.3], [WALL, CLEFT.z, OUT, 10.5, 3.3], [WALL, 10.5, OUT, OUT, 4.1],
  [-ARM.half, -OUT, WALL, -WALL, 6.6], [ARM.half, WALL, 9.2, OUT, 1.9], [9.2, WALL, WALL, OUT, 4.1],
];
const walls: Prim[] = [
  ...both([
    ...RAMPARTS.flatMap(([x0, z0, x1, z1, h]) => [box([x0, ABYSS_Y, z0], [x1, h, z1], 'wall', BARE), box([x0, h, z0], [x1, TOP, z1], 'wall', HIDDEN)]),
    box([WALL, ABYSS_Y, -CLEFT.z], [OUT, TOP, CLEFT.z], 'wall', HIDDEN),
  ]),
  box([-WALL, LID_Y, -WALL], [WALL, LID_Y + 0.4, WALL], 'wall', HIDDEN),
];

// --- handrails ---------------------------------------------------------------------------------------------------------------
const R = 0.06;
export const RAILS: readonly (readonly [Vec3T, Vec3T])[] = [
  // Outer bridge: closed towards the sky, open in the middle of the side towards the crevasse.
  [[WALL - R, COURT_Y, -CLEFT.z], [WALL - R, COURT_Y, CLEFT.z]],
  [[CLEFT.bridge[0] + R, COURT_Y, -CLEFT.z], [CLEFT.bridge[0] + R, COURT_Y, -1.9]], [[CLEFT.bridge[0] + R, COURT_Y, 1.9], [CLEFT.bridge[0] + R, COURT_Y, CLEFT.z]],
  // Edges of the courts above the abyss.
  [[14.8, COURT_Y, -CLEFT.z - R], [CLEFT.bridge[0], COURT_Y, -CLEFT.z - R]], [[CRAG.x[0], COURT_Y, CLEFT.z + R], [CLEFT.bridge[0], COURT_Y, CLEFT.z + R]],
  // Gallery: diagonals of the eye.
  ...[1, 7].map((k): readonly [Vec3T, Vec3T] => { const r = DRUM.gallery + R, t = r * TAN, a = onFlat(k, r, -t), b = onFlat(k, r, t); return [[a[0], RAMPART_Y, a[1]], [b[0], RAMPART_Y, b[1]]]; }),
  // Balcony, walkway, terrace.
  [[BALCONY.x[0], RAMPART_Y, -BALCONY.z + R], [BALCONY.x[1], RAMPART_Y, -BALCONY.z + R]], [[BALCONY.x[0], RAMPART_Y, BALCONY.z - R], [BALCONY.x[1], RAMPART_Y, BALCONY.z - R]],
  [[ARM.half, RAMPART_Y, WALKWAY.z[1] - R], [WALKWAY.x[1], RAMPART_Y, WALKWAY.z[1] - R]],
  [[T.x[0] + R, RAMPART_Y, -17.6], [T.x[0] + R, RAMPART_Y, -14.4]], [[14.2, RAMPART_Y, T.z[2] - R], [T.x[1], RAMPART_Y, T.z[2] - R]],
];
const bar = ([a, b]: readonly [Vec3T, Vec3T]): PrismPrim => {
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]), nx = (-(b[2] - a[2]) / l) * R, nz = ((b[0] - a[0]) / l) * R;
  const end = (p: Vec3T): Vec3T[] => [[p[0] - nx, p[1] + RAIL_H - RAIL_BAR, p[2] - nz], [p[0] + nx, p[1] + RAIL_H - RAIL_BAR, p[2] + nz], [p[0] + nx, p[1] + RAIL_H, p[2] + nz], [p[0] - nx, p[1] + RAIL_H, p[2] - nz]];
  return { kind: 'prism', mat: 'metal', ...HIDDEN, a: end(a), b: end(b) };
};
const rails: Prim[] = both(RAILS.map(bar));

/** The prims by theme, for the builders of the visible surfaces. */
export const PARTS = { ground, ice, drum, dome, telescope, arms, terrace, stair, crag, boulders, crates, walls, rails } as const;
const prims: Prim[] = Object.values(PARTS).flat();

// --- spawns ---------------------------------------------------------------------------------------------------------------
const spawns: SpawnDef[] = ([
  [13.4, COURT_Y, -18.8], [12.4, RAMPART_Y, -12.6], [19.6, RAMPART_Y, -18.8], [4.4, COURT_Y, -10.6], [3.4, COURT_Y, 19.2], [10, COURT_Y, 14], [17.6, CRAG_Y, 11.6],
] as Vec3T[]).flatMap(pair).map((pos): SpawnDef => ({ pos, yawDeg: Math.round((Math.atan2(pos[0], pos[2]) * 180) / Math.PI) }));

// --- pickups --------------------------------------------------------------------------------------------------------------
const pickups: PickupSpot[] = [];
const add = (kind: PickupKind, ...spots: Vec3T[]): void => { for (const pos of spots) pickups.push({ kind, pos }); };
add('mega', [0, ICE_Y, 0]);
add('armorHeavy', [18.2, CRAG_Y, 17.6]);
add('weaponRocket', ...pair([15.2, RAMPART_Y, -18.8]), ...pair([4.1, RAMPART_Y, 4.1]));
add('weaponRail', [-18.2, CRAG_Y, -17.6], ...pair([0, RAMPART_Y, -14.4]));
add('weaponPlasma', ...pair([17.8, COURT_Y, -18.8]), ...pair([10.8, ICE_Y, 0]));
add('weaponShotgun', ...pair([8.8, COURT_Y, -10.6]), ...pair([13.9, COURT_Y, 16]));
add('armorLight', ...pair([19.4, COURT_Y, -5.6]), ...pair([8.5, RAMPART_Y, 0]));
add('health', ...pair([5, COURT_Y, -19.2]), ...pair([5.4, COURT_Y, 0]), ...pair([19.4, CRAG_Y, 19.6]), ...pair([10.4, COURT_Y, 9.6]));
for (const x of [4, 6, 8]) add('armorShard', ...pair([x, RAMPART_Y, -19.3]));
for (const k of [0.3, 0.5, 0.7]) add('armorShard', ...pair([13.3, ICE_Y * (1 - k), TRENCH.z[0] + (TRENCH.z[1] - TRENCH.z[0]) * k]));
add('ammoPulse', ...pair([13.4, COURT_Y, -10]), ...pair([3.6, COURT_Y, 11.6]));
add('ammoShells', ...pair([15.6, COURT_Y, -13.4]));
add('ammoCells', ...pair([13.8, ICE_Y, 2.6]));
add('ammoRockets', ...pair([4.1, RAMPART_Y, -4.1]));
add('ammoSlugs', ...pair([0, RAMPART_Y, -19.2]));

// --- jump pads --------------------------------------------------------------------------------------------------------------
const twice = (d: JumpPadDef): JumpPadDef[] => [d, { ...d, pos: pair(d.pos)[1]!, target: pair(d.target)[1]! }];
const jumpPads: JumpPadDef[] = [
  ...twice({ pos: [2.6, ICE_Y, 0], radius: 0.75, target: [-5.7, RAMPART_Y, 0], apex: 2 }), // cave -> gallery, through the eye
  ...twice({ pos: [19.6, COURT_Y, 0], radius: 0.75, target: [9.7, RAMPART_Y, 0], apex: 2.2 }), // outer bridge -> balcony, over the crevasse
  ...twice({ pos: [7.4, COURT_Y, 10.8], radius: 0.75, target: [0, RAMPART_Y, 10.4], apex: 2.4 }), // snow field -> meridian wall
  ...twice({ pos: [12.8, ICE_Y, -1.2], radius: 0.75, target: [13.6, COURT_Y, -7.2], apex: 2 }), // crevasse -> court
];

// --- light --------------------------------------------------------------------------------------------------------------------
const LAMP = 0xffb066, ICE_LIGHT = 0x4fb4ff, ROSE = 0xffd23a;
const lights: BakeLight[] = [
  // Ice glows from within, brightest under the eye.
  { pos: [0, -2.4, 0], color: ICE_LIGHT, intensity: 1.5, range: 9 },
  ...([[9.6, -3, 0], [13.6, -3, 0.6], [13.3, -1.4, 8]] as Vec3T[]).flatMap(pair).map((pos): BakeLight => ({ pos, color: ICE_LIGHT, intensity: 1.2, range: 8 })),
  // Lamps: hall, gates, doors, gallery, hut.
  ...([[13.8, 3.6, -13.8], [13, 3.6, -19], [19.2, 3.6, -18.8], [5.8, 3.8, -19.4]] as Vec3T[]).flatMap(pair).map((pos): BakeLight => ({ pos, color: LAMP, intensity: 1.5, range: 9 })),
  ...([[0, 2.9, -14], [9.4, 3.6, 0], [6.7, 3.6, -6.7], [5.4, 3.4, 2.4], [3.6, 3.4, -4.6], [0, 8.6, -6.4], [6.4, 8.6, 0], [18.4, 4.6, 14.2], [19.4, 7, -17]] as Vec3T[]).flatMap(pair).map((pos): BakeLight => ({ pos, color: LAMP, intensity: 1.2, range: 7.5 })),
  ...jumpPads.map((d): BakeLight => ({ pos: [d.pos[0], d.pos[1] + 0.5, d.pos[2]], color: ROSE, intensity: 0.8, range: 3 })),
];

/** Way points on the long stairs and the snow slope, which the grid of nodes misses. */
const onStairs = (z: number): Vec3T => [19.3, RAMPART_Y * Math.min(1, Math.max(0, (STAIRS.z[1] - z) / (STAIRS.z[1] - STAIRS.z[0]))), z];
const onSlope = (z: number): Vec3T => [18.6, CRAG_Y * Math.min(1, Math.max(0, (z - CRAG.slope) / (CRAG.z[0] - CRAG.slope))), z];
const chain = (points: readonly Vec3T[]): { from: Vec3T; to: Vec3T; kind: 'walk' }[] => points.slice(1).flatMap((b, i) =>
  pair(points[i]!).flatMap((from, k) => { const to = pair(b)[k]!; return [{ from, to, kind: 'walk' as const }, { from: to, to: from, kind: 'walk' as const }]; }));
/** Through the middle of the gallery doors onto the meridian wall; the grid would lead along the jambs. */
const doorway: readonly Vec3T[] = [[0, RAMPART_Y, 5.7], [0, RAMPART_Y, 8.4], [0, RAMPART_Y, 10.4]];
const climb = [...chain(doorway), ...chain([-7, -9.4, -11.9, -14.4, -17].map(onStairs)), ...chain([2.6, 4.4, 6.8, 9.2, 11.6].map(onSlope))];

export const meridian: MapDef = {
  id: 'meridian',
  name: 'FROST MERIDIAN',
  description: 'Polar observatory on a summit under northern lights: ramparts above, an ice cave below, and a crevasse that ends in the open sky.',
  theme: 'meridian',
  bounds: { min: [-OUT, ABYSS_Y, -OUT], max: [OUT, TOP, OUT] },
  killY: KILL_Y,
  prims,
  spawns,
  pickups,
  jumpPads,
  lights,
  nav: {
    spacing: 2.8,
    links: climb,
    exclude: [
      ...BOULDERS.flatMap(([x, z, , y, h]) => pair([x, y + h, z])),
      ...CRATES.flatMap(([a, b]) => pair([(a[0] + b[0]) / 2, b[1], (a[2] + b[2]) / 2])),
      ...pair([(HUT.x[0] + HUT.x[1]) / 2, CRAG_Y + HUT.h, (HUT.z[0] + HUT.z[1]) / 2]),
    ].map(([x, y, z]) => ({ min: [x - 0.9, y - 0.2, z - 0.9] as Vec3T, max: [x + 0.9, y + 0.4, z + 0.9] as Vec3T })).concat(
      // Nodes the grid sets badly: beside the gallery doors, and where the way to the landing would cut the corner of the crevasse.
      pair([0, RAMPART_Y, 7.3]).map(([x, y, z]) => ({ min: [x - 2, y - 0.2, z - 2] as Vec3T, max: [x + 2, y + 0.4, z + 2] as Vec3T })),
      pair([13.9, COURT_Y, -5.3]).map(([x, y, z]) => ({ min: [x - 1.5, y - 0.2, z - 1.2] as Vec3T, max: [x + 1.5, y + 0.4, z + 1.2] as Vec3T })),
      [
        // Tops of the outer walls, the dome and the drum.
        { min: [-OUT, 0, -OUT], max: [OUT, TOP, -WALL] }, { min: [-OUT, 0, WALL], max: [OUT, TOP, OUT] },
        { min: [-OUT, 0, -OUT], max: [-WALL, TOP, OUT] }, { min: [WALL, 0, -OUT], max: [OUT, TOP, OUT] },
        { min: [-OUT, 6.2, -OUT], max: [OUT, TOP, OUT] },
      ],
    ),
  },
  recommendedBots: [6, 10],
};
