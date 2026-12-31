// Arena 11 - SPELLWICK HALL (ARCHITECTURE §9.15): a school of magic in an old castle at night. +x east, -z north.
//
//   court |aisle|   DAIS / loft  |aisle| court     Four heights: cellar -4, hall 0, gallery 4.2, towers and high bridge 8.4.
//    pad  |     | tables  pad    |     | pad       The great hall runs from north to south, open to the stars. Galleries surround it,
//   stair |gall.|~~~~ bridge ~~~~|gall.| stair     a lofty bridge bends through it like an S. A stair tower stands on either side:
//   ======|     |     \ (O) \    |     |======     its flights climb over a shaft from the cellar to the terrace.
//   tower |gall.|~~~~ bridge ~~~~|gall.| tower     (O) is the well of the cauldron: from the cellar two pads throw through it, past the
//   stair |     | tables  pad    |     | stair     bridge, onto the galleries.
//   rooms |aisle|   DAIS / loft  |aisle| rooms
//
// Everything a body can reach is symmetric about 180 degrees. Decoration and the surfaces of all `bare` prims come from
// `builders/academyDetails.ts`.
import type { PickupKind, Vec3T } from '../core/types';
import type { BakeLight, JumpPadDef, MapDef, PickupSpot, Prim, PrismPrim, SpawnDef } from './MapDef';
import { box, cylinder, extrude, rotate180, stairs, type PrimOpts } from './helpers';

// --- dimensions -------------------------------------------------------------------------------------------------------
export const OUT = 22;
/** Inner face of the outer walls. */
export const WALL = 21;
export const CELLAR_Y = -4;
export const HALL_Y = 0;
export const GALLERY_Y = 4.2;
export const TOWER_Y = 8.4;
export const HEIGHTS = [CELLAR_Y, HALL_Y, GALLERY_Y, TOWER_Y] as const;
/** Underside of everything: half a cell of the light grid below the cellar, so that no strip of wall is culled above its floor. */
export const BED_Y = -4.5;
export const KILL_Y = -6;
/** Tops of the walls: the outer ones and those between the hall and the towers. */
export const CROWN_Y = 11.4;
const TOP = 18;
/** Nobody flies higher than this. */
export const LID_Y = 15.6;
/** Edge of the galleries, and the wall between the hall and the towers. */
export const NAVE = 8;
export const SIDE = [13, 13.6] as const;
/** Thickness of galleries, bridge and landings. */
export const DECK = 0.4;
/** Handrails as in DEEP CALDERA: only a thin bar collides, shots pass above and below. */
export const RAIL_H = 0.9;
export const RAIL_BAR = 0.1;

const HIDDEN: PrimOpts = { visible: false };
const BARE: PrimOpts = { bare: true };
/** Light grid of the walls, coarser than that of the floors: lamps are far apart, and arches, pictures and books break the faces up. */
const COARSE: PrimOpts = { cell: 2 };
const FLAGS = 1.5; // the same for floors
const both = (prims: readonly Prim[]): Prim[] => [...prims, ...rotate180(prims)];
const pair = (p: Vec3T): Vec3T[] => [p, [-p[0] + 0, p[1], -p[2] + 0]];

// --- ground -------------------------------------------------------------------------------------------------------------
/** Cellar: half its width, and the well above the cauldron. */
export const CELLAR_Z = 5;
export const WELL = { x: 3, z: 2.5 } as const;
const FLOOR_SLAB = 0.5;
/** Flights of the east tower: x range, z range. A cellar to hall, B hall to gallery, C gallery to terrace. */
export const FLIGHT = {
  a: { x: [17.5, WALL], z: [5, 12.5], y: [CELLAR_Y, HALL_Y] },
  b: { x: [17.5, WALL], z: [-12.5, -5], y: [HALL_Y, GALLERY_Y] },
  c: { x: [18, WALL], z: [-2, 5.5], y: [GALLERY_Y, TOWER_Y] },
} as const;
const ground: Prim[] = both([
  box([-WALL, BED_Y, -WALL], [WALL, HALL_Y, -12.5], 'floor', { skirt: 'wall', cell: FLAGS }),
  box([-FLIGHT.a.x[0], BED_Y, -12.5], [WALL, HALL_Y, -CELLAR_Z], 'floor', { skirt: 'wall', cell: FLAGS }),
  box([0, BED_Y, -CELLAR_Z], [WALL, CELLAR_Y, CELLAR_Z], 'floor', { skirt: 'wall', cell: FLAGS }),
  box([FLIGHT.a.x[0], BED_Y, CELLAR_Z], [WALL, CELLAR_Y, FLIGHT.a.z[1]], 'floor', { skirt: 'wall', cell: FLAGS }),
  box([WELL.x, -FLOOR_SLAB, -CELLAR_Z], [SIDE[1], HALL_Y, CELLAR_Z], 'floor', { skirt: 'wall', cell: FLAGS }),
  box([-WELL.x, -FLOOR_SLAB, -CELLAR_Z], [WELL.x, HALL_Y, -WELL.z], 'floor', { skirt: 'wall', cell: FLAGS }),
]);

// --- storeys --------------------------------------------------------------------------------------------------------------
export const DAIS = { x: 6.5, z: [-16.2, -14.6], y: 0.8 } as const;
export const LOFT_Z = -16;
/** Crossing over the shaft, terrace on top of the tower, upper room in the corner: x from SIDE[1] to WALL. */
export const CROSSING = [-5, -2] as const;
export const TERRACE = [5.5, 9.5] as const;
export const ROOM_Z = 12.5;
/** The high bridge: half width of its middle part, z range of the arm that leads east. */
export const BRIDGE = { half: 1.6, arm: [5.5, 8.5] } as const;
const deck = (x0: number, z0: number, x1: number, z1: number, y: number): Prim => box([x0, y - DECK, z0], [x1, y, z1], 'floor', { skirt: 'wall', cell: FLAGS });
const storeys: Prim[] = both([
  box([-DAIS.x, HALL_Y, -WALL], [DAIS.x, DAIS.y, DAIS.z[0]], 'floor', { skirt: 'wall', cell: FLAGS }),
  stairs([-DAIS.x, HALL_Y, DAIS.z[0]], [DAIS.x, DAIS.y, DAIS.z[1]], '-z', 4, 'floor', { skirt: 'wall', cell: FLAGS }),
  deck(NAVE, -WALL, SIDE[0], WALL, GALLERY_Y),
  deck(-NAVE, -WALL, NAVE, LOFT_Z, GALLERY_Y),
  deck(SIDE[1], CROSSING[0], WALL, CROSSING[1], GALLERY_Y),
  deck(SIDE[1], ROOM_Z, WALL, WALL, GALLERY_Y),
  deck(SIDE[1], TERRACE[0], WALL, TERRACE[1], TOWER_Y),
]);
const bridge: Prim[] = [
  ...both([deck(-BRIDGE.half, BRIDGE.arm[0], SIDE[1], BRIDGE.arm[1], TOWER_Y)]),
  deck(-BRIDGE.half, -BRIDGE.arm[0], BRIDGE.half, BRIDGE.arm[0], TOWER_Y),
];
const flights: Prim[] = (() => {
  const { a, b, c } = FLIGHT;
  return both([
    stairs([a.x[0], a.y[0], a.z[0]], [a.x[1], a.y[1], a.z[1]], '+z', 20, 'floor', { skirt: 'wall', cell: FLAGS }),
    stairs([b.x[0], b.y[0], b.z[0]], [b.x[1], b.y[1], b.z[1]], '+z', 21, 'floor', { skirt: 'wall', cell: FLAGS }),
    // The flight that hangs free over the shaft: a sloping plate.
    extrude('x', [[c.z[0], c.y[0] - DECK], [c.z[1], c.y[1] - DECK], [c.z[1], c.y[1]], [c.z[0], c.y[0]]], c.x[0], c.x[1], 'floor', BARE),
  ]);
})();

// --- walls -----------------------------------------------------------------------------------------------------------------
/** Opening in a wall along z: z range, foot and head. */
export type Opening = readonly [number, number, number, number];
/** East wall of the hall. The west wall is its copy, turned by 180 degrees. */
export const OPENINGS: readonly Opening[] = [
  [-18.5, -14.5, HALL_Y, 3.3], [-11, -7, HALL_Y, 3.3], [-4.4, -0.5, HALL_Y, 3.3], [0.5, 4.4, HALL_Y, 3.3], [7, 11, HALL_Y, 3.3], [14.5, 18.5, HALL_Y, 3.3],
  [-18.5, -14.5, GALLERY_Y, 8.25], [CROSSING[0], CROSSING[1], GALLERY_Y, 7.4], [0.5, 4.4, GALLERY_Y, 7.4], [14.5, 18.5, GALLERY_Y, 7.4],
  [BRIDGE.arm[0], BRIDGE.arm[1], TOWER_Y, CROWN_Y],
];
/** What is left of a wall between its openings: z range and height of every piece. */
export const PIECES: readonly Opening[] = (() => {
  const cuts = [...new Set([-WALL, WALL, ...OPENINGS.flatMap((o) => [o[0], o[1]])])].sort((a, b) => a - b), out: [number, number, number, number][] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i]!, b = cuts[i + 1]!, holes = OPENINGS.filter((o) => o[0] <= a && o[1] >= b).sort((p, q) => p[2] - q[2]);
    let y = HALL_Y;
    for (const o of [...holes, [a, b, CROWN_Y, CROWN_Y] as const]) {
      if (o[2] > y) {
        const twin = out.find((p) => p[1] === a && p[2] === y && p[3] === o[2]);
        if (twin) twin[1] = b;
        else out.push([a, b, y, o[2]]);
      }
      y = o[3];
    }
  }
  return out;
})();
const walls: Prim[] = [
  ...both([
    ...PIECES.map(([z0, z1, y0, y1]) => box([SIDE[0], y0, z0], [SIDE[1], y1, z1], 'wall', COARSE)),
    // In two storeys, so that a row of the light grid starts on the floor of the hall.
    ...[[BED_Y, HALL_Y], [HALL_Y, CROWN_Y]].flatMap(([y0, y1]) => [
      box([-OUT, y0!, -OUT], [OUT, y1!, -WALL], 'wall', { ...COARSE, roomFace: '+z' }),
      box([WALL, y0!, -WALL], [OUT, y1!, WALL], 'wall', { ...COARSE, roomFace: '-x' }),
    ]),
    box([-OUT, CROWN_Y, -OUT], [OUT, TOP, -WALL], 'wall', HIDDEN),
    box([WALL, CROWN_Y, -WALL], [OUT, TOP, WALL], 'wall', HIDDEN),
    box([SIDE[0], CROWN_Y, -WALL], [SIDE[1], TOP, WALL], 'wall', HIDDEN),
  ]),
  box([-WALL, LID_Y, -WALL], [WALL, LID_Y + 0.4, WALL], 'wall', HIDDEN),
];

// --- pillars and furniture ----------------------------------------------------------------------------------------------------
/** Pillars of the hall: x, z, foot, head. The one at the arm of the bridge carries it. */
export const PILLAR_R = 0.5;
export const PILLARS: readonly (readonly [number, number, number, number])[] = [
  ...[-15.4, -11.2, -7, -2.9, 2.9, 11.2, 15.4].map((z) => [NAVE + 0.5, z, HALL_Y, GALLERY_Y - DECK] as const),
  [NAVE + 0.5, 7, HALL_Y, GALLERY_Y - DECK], [NAVE + 0.5, 7, GALLERY_Y, TOWER_Y - DECK], [0, 7, HALL_Y, TOWER_Y - DECK],
  [7.4, -2.9, CELLAR_Y, -FLOOR_SLAB], [7.4, 2.9, CELLAR_Y, -FLOOR_SLAB],
];
const pillars: Prim[] = both(PILLARS.map(([x, z, y0, y1]) => cylinder([x, y0, z], PILLAR_R, y1 - y0, 'wall', { sides: 8 })));
/** Long tables: min, max. Benches stand below the top. */
export const TABLES: readonly (readonly [Vec3T, Vec3T])[] = [[[3.9, HALL_Y, -12.6], [5.4, HALL_Y + 0.8, -6.4]], [[-5.4, HALL_Y, -12.6], [-3.9, HALL_Y + 0.8, -6.4]]];
export const HIGH_TABLE: readonly [Vec3T, Vec3T] = [[-3, DAIS.y, -18.9], [3, DAIS.y + 0.85, -17.9]];
/** Height of the benches; shots pass below them. */
export const BENCH_Y = 0.46;
/** Barrels in the cellar: x, z. */
export const BARREL = { r: 0.45, h: 1.1, at: [[11.5, -4.3], [12.6, -4.45]] } as const;
/** Trunks: min, max. */
export const CHESTS: readonly (readonly [Vec3T, Vec3T])[] = [
  [[19.6, HALL_Y, -15.4], [20.9, HALL_Y + 1, -14.4]], [[17.2, GALLERY_Y, 17.6], [18.5, GALLERY_Y + 1, 18.6]],
];
const furniture: Prim[] = both([
  ...TABLES.map(([a, b]) => box([a[0], BENCH_Y - 0.06, a[2]], b, 'dark', BARE)),
  ...[HIGH_TABLE, ...CHESTS].map(([a, b]) => box([a[0], a[1] + 0.02, a[2]], b, 'dark', BARE)), // lifted, so that the floor around their feet is drawn
  ...BARREL.at.map(([x, z]) => cylinder([x, CELLAR_Y + 0.02, z], BARREL.r, BARREL.h - 0.02, 'dark', { ...BARE, sides: 8 })),
]);

// --- handrails ------------------------------------------------------------------------------------------------------------------
const R = 0.07;
export const RAILS: readonly (readonly [Vec3T, Vec3T])[] = (() => {
  const { half, arm } = BRIDGE, g = NAVE + R, s = SIDE[1];
  return [
    // gallery along the hall, with gaps to drop through
    [[g, GALLERY_Y, -16], [g, GALLERY_Y, -10]], [[g, GALLERY_Y, -8], [g, GALLERY_Y, -1.2]], [[g, GALLERY_Y, 1.2], [g, GALLERY_Y, 6.5]], [[g, GALLERY_Y, 7.5], [g, GALLERY_Y, 12]], [[g, GALLERY_Y, 14], [g, GALLERY_Y, 16]],
    [[-8, GALLERY_Y, LOFT_Z - R], [-1.5, GALLERY_Y, LOFT_Z - R]], [[1.5, GALLERY_Y, LOFT_Z - R], [8, GALLERY_Y, LOFT_Z - R]],
    // tower
    [[s, GALLERY_Y, CROSSING[0] + R], [FLIGHT.b.x[0], GALLERY_Y, CROSSING[0] + R]], [[s, GALLERY_Y, CROSSING[1] - R], [FLIGHT.c.x[0], GALLERY_Y, CROSSING[1] - R]],
    [[s, TOWER_Y, TERRACE[1] - R], [WALL, TOWER_Y, TERRACE[1] - R]], [[s, TOWER_Y, TERRACE[0] + R], [FLIGHT.c.x[0], TOWER_Y, TERRACE[0] + R]],
    [[s, GALLERY_Y, ROOM_Z + R], [16, GALLERY_Y, ROOM_Z + R]], [[18, GALLERY_Y, ROOM_Z + R], [WALL, GALLERY_Y, ROOM_Z + R]],
    // high bridge
    [[half, TOWER_Y, arm[0] + R], [SIDE[0], TOWER_Y, arm[0] + R]], [[-half, TOWER_Y, arm[1] - R], [SIDE[0], TOWER_Y, arm[1] - R]],
    [[-half + R, TOWER_Y, 1.4], [-half + R, TOWER_Y, arm[1]]], [[half - R, TOWER_Y, 1.4], [half - R, TOWER_Y, arm[0]]],
    // well
    [[-WELL.x, HALL_Y, -WELL.z - R], [WELL.x, HALL_Y, -WELL.z - R]],
  ];
})();
const bar = ([a, b]: readonly [Vec3T, Vec3T]): PrismPrim => {
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]), nx = (-(b[2] - a[2]) / l) * R, nz = ((b[0] - a[0]) / l) * R;
  const end = (p: Vec3T): Vec3T[] => [[p[0] - nx, p[1] + RAIL_H - RAIL_BAR, p[2] - nz], [p[0] + nx, p[1] + RAIL_H - RAIL_BAR, p[2] + nz], [p[0] + nx, p[1] + RAIL_H, p[2] + nz], [p[0] - nx, p[1] + RAIL_H, p[2] - nz]];
  return { kind: 'prism', mat: 'metal', ...HIDDEN, a: end(a), b: end(b) };
};
const rails: Prim[] = both(RAILS.map(bar));

/** The prims by theme, for the builders of the visible surfaces. */
export const PARTS = { ground, storeys, bridge, flights, walls, pillars, furniture, rails } as const;
const prims: Prim[] = Object.values(PARTS).flat();

// --- spawns ---------------------------------------------------------------------------------------------------------------------
const spawns: SpawnDef[] = ([
  [16, HALL_Y, -19.6], [-4, GALLERY_Y, -19.4], [14.6, HALL_Y, 19.5], [19.8, GALLERY_Y, 14.7], [18.6, CELLAR_Y, -3.6], [10.8, HALL_Y, -5.4], [19.6, TOWER_Y, 7.8],
] as Vec3T[]).flatMap(pair).map((pos): SpawnDef => ({ pos, yawDeg: Math.round((Math.atan2(pos[0], pos[2]) * 180) / Math.PI) }));

// --- pickups --------------------------------------------------------------------------------------------------------------------
const pickups: PickupSpot[] = [];
const add = (kind: PickupKind, ...spots: Vec3T[]): void => { for (const pos of spots) pickups.push({ kind, pos }); };
add('mega', [0, TOWER_Y, 0]);
add('armorHeavy', [0, CELLAR_Y, 0]);
add('weaponRail', ...pair([15.2, TOWER_Y, 7.4]), ...pair([19.6, CELLAR_Y, 1.4]));
add('weaponRocket', ...pair([0, DAIS.y, -20]), ...pair([15.4, GALLERY_Y, 19.4]));
add('weaponPlasma', ...pair([15.4, HALL_Y, -14]), ...pair([4, GALLERY_Y, -18.6]));
add('weaponShotgun', ...pair([19.2, HALL_Y, 14.8]), ...pair([13, CELLAR_Y, 2]), ...pair([10.8, HALL_Y, 1]));
add('armorLight', ...pair([10.8, GALLERY_Y, -12]));
add('health', ...pair([19.6, GALLERY_Y, -3.5]), ...pair([15.6, HALL_Y, 8]), ...pair([10.6, CELLAR_Y, 4]), ...pair([10.6, HALL_Y, -18.4]));
for (const k of [0.25, 0.5, 0.75]) add('armorShard', ...pair([19.2, CELLAR_Y + (HALL_Y - CELLAR_Y) * k, FLIGHT.a.z[0] + 7.5 * k]));
for (const x of [10.6, 7.8, 5]) add('armorShard', ...pair([x, TOWER_Y, 7]));
add('ammoPulse', ...pair([10.8, GALLERY_Y, 15]));
add('ammoShells', ...pair([9.8, CELLAR_Y, -1.6]));
add('ammoCells', ...pair([15.4, HALL_Y, -8.4]));
add('ammoRockets', ...pair([5, DAIS.y, -19.6]));
add('ammoSlugs', ...pair([10.8, GALLERY_Y, 4.4]));

// --- jump pads ------------------------------------------------------------------------------------------------------------------
const twice = (d: JumpPadDef): JumpPadDef[] => [d, { ...d, pos: pair(d.pos)[1]!, target: pair(d.target)[1]! }];
const jumpPads: JumpPadDef[] = [
  ...twice({ pos: [2.2, CELLAR_Y, 0], radius: 0.75, target: [-10.6, GALLERY_Y, 0], apex: 2.2 }), // cauldron -> through the well -> gallery
  ...twice({ pos: [0, HALL_Y, -12], radius: 0.75, target: [-4.6, TOWER_Y, -6.75], apex: 2 }), // hall -> over the handrail onto the high bridge
  ...twice({ pos: [17.4, HALL_Y, -17], radius: 0.75, target: [10.4, GALLERY_Y, -16.6], apex: 1.4 }), // court -> through the window -> gallery
];

// --- light ----------------------------------------------------------------------------------------------------------------------
const CANDLE = 0xffb964, BREW = 0x58ff9a, FIRE = 0xff8a3c, MOON = 0xb8c0ff;
/** Candle brackets on walls: middle of the flames, wall they hang on (`turn` as in `Frame`: 0 faces +z, 1 +x, 2 -z, 3 -x). The other half is turned by 180 degrees. */
export interface Sconce { readonly at: Vec3T; readonly turn: 0 | 1 | 2 | 3 }
export const SCONCES: readonly Sconce[] = [
  ...[-12.75, -5.7, 5.7, 12.75].map((z): Sconce => ({ at: [SIDE[0], 2.5, z], turn: 3 })), // aisle
  ...[-12.4, 12.4].map((z): Sconce => ({ at: [SIDE[0], 6.7, z], turn: 3 })), // gallery
  ...[-12.75, 12.75].map((z): Sconce => ({ at: [SIDE[1], 2.6, z], turn: 1 })), // court, lower room
  { at: [WALL, 3.4, -18.4], turn: 3 }, { at: [WALL, 4.6, -9.4], turn: 3 }, { at: [WALL, 6.9, -3.4], turn: 3 }, { at: [WALL, 9.6, 3.2], turn: 3 },
  { at: [WALL, 0.4, 9.4], turn: 3 }, { at: [WALL, 10.6, 8.8], turn: 3 }, { at: [WALL, 2.5, 18.9], turn: 3 }, { at: [WALL, 6.9, 16.6], turn: 3 },
  { at: [-5.6, 6.9, -WALL], turn: 0 }, { at: [5.6, 6.9, -WALL], turn: 0 },
  { at: [9.6, CELLAR_Y + 2.3, -CELLAR_Z], turn: 0 }, { at: [16.2, CELLAR_Y + 2.3, -CELLAR_Z], turn: 0 }, { at: [3.4, CELLAR_Y + 2.3, -CELLAR_Z], turn: 0 },
];
/** Reach of a bracket: its light stands this far from the wall. */
export const SCONCE_OUT = 0.24;
const OFF = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;
/** Fireplaces behind the high tables. */
export const HEARTH_Y = 1.5;
const lights: BakeLight[] = [
  ...SCONCES.flatMap(({ at, turn }) => pair([at[0] + OFF[turn][0] * (SCONCE_OUT + 0.1), at[1] + 0.1, at[2] + OFF[turn][1] * (SCONCE_OUT + 0.1)])).map((pos): BakeLight => ({ pos, color: CANDLE, intensity: 1.15, range: 8 })),
  // Clouds of floating candles: under the stars and over the tables.
  ...([[0, 11.8, -12.4], [4, 11.6, -5], [-4, 11.6, -5]] as Vec3T[]).flatMap(pair).map((pos): BakeLight => ({ pos, color: CANDLE, intensity: 1.0, range: 13 })),
  ...([[4.6, 5.8, -9.6], [-5.8, 5.8, -12.6], [0, 6.2, -14.6]] as Vec3T[]).flatMap(pair).map((pos): BakeLight => ({ pos, color: CANDLE, intensity: 0.8, range: 9 })),
  ...pair([0, HEARTH_Y, -WALL + 0.6]).map((pos): BakeLight => ({ pos, color: FIRE, intensity: 1.3, range: 8 })),
  ...pair([2.2, CELLAR_Y + 0.7, 0]).map((pos): BakeLight => ({ pos, color: BREW, intensity: 1.1, range: 7 })),
  ...pair([17.3, 9, -16.8]).map((pos): BakeLight => ({ pos, color: MOON, intensity: 0.6, range: 12 })), // moonlight falls into the courts
];

export const academy: MapDef = {
  id: 'academy',
  name: 'SPELLWICK HALL',
  description: 'A school of magic at night: candles float under the stars, stairs hang over a shaft, and a cauldron throws you through the floor.',
  theme: 'academy',
  bounds: { min: [-OUT, BED_Y, -OUT], max: [OUT, TOP, OUT] },
  killY: KILL_Y,
  prims,
  spawns,
  pickups,
  jumpPads,
  lights,
  nav: {
    spacing: 3.3,
    exclude: [
      ...[...TABLES, HIGH_TABLE, ...CHESTS].flatMap(([a, b]) => pair([(a[0] + b[0]) / 2, b[1], (a[2] + b[2]) / 2]).map((c) => {
        const w = (b[0] - a[0]) / 2 + 0.1, d = (b[2] - a[2]) / 2 + 0.1;
        return { min: [c[0] - w, c[1] - 0.2, c[2] - d] as Vec3T, max: [c[0] + w, c[1] + 0.4, c[2] + d] as Vec3T };
      })),
      ...BARREL.at.flatMap(([x, z]) => pair([x, CELLAR_Y + BARREL.h, z])).map((c) => ({ min: [c[0] - 0.6, c[1] - 0.2, c[2] - 0.6] as Vec3T, max: [c[0] + 0.6, c[1] + 0.4, c[2] + 0.6] as Vec3T })),
      { min: [-OUT, CROWN_Y - 0.2, -OUT], max: [OUT, TOP, OUT] },
    ],
  },
  recommendedBots: [6, 10],
};
