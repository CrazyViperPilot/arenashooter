// HIGHLINE (docs/highline): the course of the climb mode. A tower under construction above the city: up on the outside over
// stairs, glass, beams, two neighbouring roofs, a hoist and a crane, and from the tip of its jib back down to the terrace.
// Compass: east = +x, south = +z. The terrace lies south at y 0, the street 62 m below it.
//   0 start, stairs east → 6 m · north face, glass and plank · west: beam or catwalk to roof B (6 m) · hanging slabs → roof C (11 m)
//   pad → deck D north (20 m) · hoist or three flights of stairs → 38 m · loading decks north, beam west · pad → roof E (42 m)
//   beam or catwalk back → 44 m · over the open shaft · pad → crane (51 m) · jib · the leap to the terrace.
// Every fast way has a broad one beside it. Openings are never wider than 1.4 m; a jump carries 3 m, at "Comfort" 2.
import type { Vec3T } from '../core/types';
import { box, platform, stairs } from './helpers';
import { POSTS } from './highlinePosts';
import type { BoxPrim, CheckpointDef, LiftDef, MapDef, Prim } from './MapDef';

export const STREET = -62;
export const CORE = 6; // half width of the tower core
export const SHAFT = 4.8; // half width of the open shaft inside
export const SHAFT_FLOOR = 12;
export const CORE_TOP = 44;
export const JIB_Y = 51;
/** Below a roof the walls belong to the arena down to here, further down to the city (render/SkylineView.ts). */
export const SEAM = 2;

/** Flat piece of the way: x0, x1, z0, z1 of its top at height y. The look (builders/highline*.ts) follows `kind`. */
export type DeckKind = 'slab' | 'mesh' | 'glass' | 'plank' | 'beam' | 'hung';
export interface Deck { kind: DeckKind; x0: number; x1: number; z0: number; z1: number; y: number; t: number; deco?: boolean }
const THICK: Readonly<Record<DeckKind, number>> = { slab: 0.5, mesh: 0.16, glass: 0.12, plank: 0.12, beam: 0.36, hung: 0.42 };
const deck = (kind: DeckKind, x0: number, x1: number, z0: number, z1: number, y: number): Deck => ({ kind, x0, x1, z0, z1, y, t: THICK[kind] });

/** Railing: line on the floor, height of the floor at both ends. */
export interface Rail { x0: number; z0: number; y0: number; x1: number; z1: number; y1: number }
const rail = (x0: number, z0: number, x1: number, z1: number, y0: number, y1 = y0): Rail => ({ x0, z0, y0, x1, z1, y1 });
export const RAIL_HEIGHT = 1.1;

/** Flight of stairs: footprint, foot and head height, direction it climbs. */
export interface Flight { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number; up: '+x' | '-x' | '+z' | '-z' }

const HALL = 8.4; // outer edge of the galleries around the core

export const FLIGHTS: readonly Flight[] = [
  { x0: CORE, x1: HALL, z0: -6, z1: 6, y0: 0, y1: 6, up: '-z' }, // terrace → north-east landing
  { x0: -36, x1: -33, z0: 0, z1: 6, y0: 6, y1: 9, up: '-z' }, // on roof B
  { x0: -HALL, x1: -CORE, z0: -6, z1: 6, y0: 20, y1: 26, up: '+z' }, // the way beside the hoist, three flights
  { x0: -6, x1: 6, z0: CORE, z1: HALL, y0: 26, y1: 32, up: '+x' },
  { x0: CORE, x1: HALL, z0: -6, z1: 6, y0: 32, y1: 38, up: '-z' },
  { x0: -35.5, x1: -32.5, z0: 13, z1: 17, y0: 42, y1: 44, up: '-z' }, // on roof E
];

export const DECKS: readonly Deck[] = [
  // north-east landing and north face, y 6
  deck('slab', 6, 10, -10, -6, 6), deck('mesh', 2, 6, -HALL, -6, 6), deck('glass', -2, 2, -HALL, -6, 6), deck('plank', -6, -2, -7.2, -6, 6),
  // north-west landing, west gallery, the two ways to roof B
  deck('slab', -10, -6, -10, -6, 6), deck('mesh', -HALL, -6, -6, 2, 6), deck('slab', -10, -6, 2, 6, 6),
  deck('beam', -22, -10, -8.25, -7.75, 6), deck('mesh', -22, -10, 3.2, 4.8, 6),
  // slabs on ropes from roof B (9 m) up to roof C (11 m)
  deck('hung', -36.4, -33, -12.7, -9.3, 9.4), deck('hung', -35.6, -32.2, -17.4, -14, 9.8), deck('hung', -34.4, -31, -22.1, -18.7, 10.2), deck('hung', -35, -31.6, -26.8, -23.4, 10.6),
  // deck D, y 20
  deck('slab', -12, 6, -16, -6, 20),
  // landings of the three flights
  deck('slab', -9, -6, 6, 9, 26), deck('slab', 6, 9, 6, 9, 32),
  // y 38: landing, loading decks with openings, planks along the wall
  deck('slab', 6, 10, -12.4, -6, 38), deck('mesh', 2.2, 4.8, -11, -7.2, 38), deck('mesh', -1.7, 0.9, -11, -7.2, 38), deck('mesh', -5.6, -3, -11, -7.2, 38),
  deck('plank', -6, 6, -7.2, -6, 38), deck('slab', -10, -6, -10, -6, 38),
  // west: beam out in the open, plank at the wall; then the ledge with the pad to roof E
  deck('beam', -9.25, -8.75, -6, 6, 38), deck('plank', -7.2, -6, -6, 6, 38), deck('slab', -14.5, -6, 6, 10, 38), deck('slab', -14.5, -10.5, 10, 15, 38),
  // roof E back to the tower, y 44
  deck('beam', -26, -10, 9.25, 9.75, 44), deck('mesh', -26, -16.6, 7, 8.5, 44), deck('mesh', -18.1, -16.6, 3.6, 7, 44), deck('mesh', -16.6, -10, 3.6, 5.1, 44),
  deck('slab', -10, -6, 3.5, 10, 44),
  // over the shaft, then the ledge with the pad to the crane
  deck('beam', -3.25, -2.75, -SHAFT, SHAFT, 44), deck('slab', -2.2, 2.2, -9, -6, 44),
  // crane: platform around the mast, jib, tip
  deck('mesh', -2.2, 2.2, -4.4, 2.5, JIB_Y), deck('mesh', -0.7, 0.7, 2.5, 19, JIB_Y), deck('mesh', -1.6, 1.6, 19, 22, JIB_Y),
];

export const RAILS: readonly Rail[] = [
  // terrace
  rail(-10, 6, -10, 34, 0), rail(-10, 34, 10, 34, 0), rail(10, 34, 10, 6, 0), rail(10, 6, HALL, 6, 0), rail(-10, 6, -6, 6, 0),
  // first stairs, landings, north and west face
  rail(HALL, 6, HALL, -6, 0, 6), rail(HALL, -6, 10, -6, 6), rail(10, -6, 10, -10, 6), rail(10, -10, 6, -10, 6), rail(6, -10, 6, -HALL, 6), rail(6, -HALL, 2, -HALL, 6),
  rail(-6, -10, -10, -10, 6), rail(-10, -7, -10, -6, 6), rail(-10, -6, -HALL, -6, 6), rail(-HALL, -6, -HALL, 2, 6), rail(-HALL, 2, -10, 2, 6), rail(-10, 2, -10, 3.2, 6),
  rail(-10, 4.8, -10, 6, 6), rail(-10, 6, -6, 6, 6), rail(-10, 3.2, -22, 3.2, 6), rail(-10, 4.8, -22, 4.8, 6),
  // three flights beside the hoist
  rail(-HALL, -6, -HALL, 6, 20, 26), rail(-9, 6, -9, 9, 26), rail(-9, 9, -6, 9, 26), rail(-6, 9, -6, HALL, 26), rail(-6, HALL, 6, HALL, 26, 32),
  rail(6, HALL, 6, 9, 32), rail(6, 9, 9, 9, 32), rail(9, 9, 9, 6, 32), rail(9, 6, HALL, 6, 32), rail(HALL, 6, HALL, -6, 32, 38), rail(HALL, -6, 10, -6, 38), rail(10, -6, 10, -12.4, 38),
  // roof E to the tower, the broad way
  rail(-26, 8.5, -16.6, 8.5, 44), rail(-16.6, 8.5, -16.6, 5.1, 44), rail(-16.6, 5.1, -10, 5.1, 44), rail(-26, 7, -18.1, 7, 44), rail(-18.1, 7, -18.1, 3.6, 44), rail(-18.1, 3.6, -10, 3.6, 44),
  rail(-10, 10, -6, 10, 44), rail(-6, 10, -6, 6, 44), rail(-10, 3.5, -6, 3.5, 44),
  // around the shaft: the outer edge of the wall
  rail(-6, 3.5, -6, -6, 44), rail(-6, -6, -2.2, -6, 44), rail(-2.2, -6, -2.2, -9, 44), rail(2.2, -9, 2.2, -6, 44), rail(2.2, -6, 6, -6, 44), rail(6, -6, 6, 6, 44), rail(6, 6, -6, 6, 44),
  // crane platform and the first half of the jib
  rail(-2.2, -3.2, -2.2, 2.5, JIB_Y), rail(2.2, -3.2, 2.2, 2.5, JIB_Y), rail(-2.2, 2.5, -0.7, 2.5, JIB_Y), rail(0.7, 2.5, 2.2, 2.5, JIB_Y), rail(-0.7, 2.5, -0.7, 12.5, JIB_Y), rail(0.7, 2.5, 0.7, 12.5, JIB_Y),
];

/** Roofs of the neighbours: footprint and height. They stand on the street like the tower. */
export const ROOFS = {
  b: { x0: -36, x1: -22, z0: -8, z1: 8, y: 6 },
  c: { x0: -38, x1: -26, z0: -40.2, z1: -28.2, y: 11 },
  e: { x0: -36, x1: -26, z0: 7, z1: 21, y: 42 },
} as const;
export const TERRACE = { x0: -10, x1: 10, z0: 6, z1: 34 } as const;
/** What a building site leaves standing on the terrace, along its edges: office container, planks, a stack of beams. */
export const STORES = {
  office: { x0: -9.7, x1: -7.2, z0: 13, z1: 19, y: 2.6 },
  planks: { x0: 7.7, x1: 9.6, z0: 20, z1: 23.6, y: 0.9 },
  beams: { x0: 7.9, x1: 9.5, z0: 26, z1: 32, y: 0.62 },
} as const;
/** Furniture of the roofs in corners the way never needs; the looks are in builders/highlineDressing.ts. `y`: floor, `h`: height. */
export type PropKind = 'bricks' | 'cabin' | 'generator' | 'skip' | 'drum' | 'mixer' | 'bed' | 'tank' | 'solar' | 'aerial' | 'pool';
export interface Prop { kind: PropKind; x0: number; x1: number; z0: number; z1: number; y: number; h: number }
const prop = (kind: PropKind, x0: number, x1: number, z0: number, z1: number, y: number, h: number): Prop => ({ kind, x0, x1, z0, z1, y, h });
export const PROPS: readonly Prop[] = [
  // terrace
  prop('bricks', -9.6, -8.4, 7, 8.1, 0, 1.1), prop('bricks', -9.6, -8.4, 8.4, 9.5, 0, 0.8), prop('cabin', -9.6, -8.4, 10.6, 11.8, 0, 2.3),
  prop('generator', -9.6, -8.2, 20.2, 22.6, 0, 1.3), prop('skip', -9.6, -7.6, 24, 28, 0, 1.2), prop('drum', -9.5, -8.3, 29.6, 31.2, 0, 1.6),
  prop('mixer', 8, 9.4, 16.4, 17.8, 0, 1.6), prop('bed', -6, -1.2, 32.9, 33.7, 0, 0.5), prop('bed', 1.2, 6, 32.9, 33.7, 0, 0.5),
  // roof B: garden below, tank on the upper deck
  prop('bed', -28.8, -26, -7.8, -6.9, 6, 0.5), prop('bed', -25.8, -23, 6.7, 7.7, 6, 0.5), prop('tank', -32.1, -29.5, -7.7, -5.1, 9, 4.6),
  // roof C
  prop('solar', -37.6, -33.4, -39.8, -35.2, 11, 0.95), prop('aerial', -27.7, -26.5, -39.8, -38.6, 11, 4), prop('bed', -37.6, -36.7, -33.6, -29.4, 11, 0.5),
  // roof E: pool, hedge along the upper deck
  prop('pool', -35.9, -31, 19.1, 20.9, 42, 0.5), prop('bed', -30.4, -26.3, 12.25, 12.9, 44, 0.4),
];
/** Landing cushion on the terrace, right below the tip of the jib. */
export const CUSHION: Vec3T = [0, 0, 25];
export const CUSHION_RADIUS = 3.6;

function railPrims(r: Rail): BoxPrim {
  const t = 0.06;
  return box(
    [Math.min(r.x0, r.x1) - t, Math.min(r.y0, r.y1), Math.min(r.z0, r.z1) - t],
    [Math.max(r.x0, r.x1) + t, Math.max(r.y0, r.y1) + RAIL_HEIGHT, Math.max(r.z0, r.z1) + t], 'metal', { visible: false },
  );
}

function buildPrims(): Prim[] {
  const out: Prim[] = [], { b, c, e } = ROOFS, T = TERRACE;
  // Tower: a closed block down to the street, above it four walls around the shaft.
  out.push(box([-CORE, STREET, -CORE], [CORE, SHAFT_FLOOR, CORE], 'wall', { bare: true }));
  for (const s of [-1, 1]) {
    out.push(box([Math.min(s * CORE, s * SHAFT), SHAFT_FLOOR, -CORE], [Math.max(s * CORE, s * SHAFT), CORE_TOP, CORE], 'wall', { bare: true }));
    out.push(box([-SHAFT, SHAFT_FLOOR, Math.min(s * CORE, s * SHAFT)], [SHAFT, CORE_TOP, Math.max(s * CORE, s * SHAFT)], 'wall', { bare: true }));
  }
  // Terrace on the roof of the lower building.
  out.push(box([T.x0, STREET, T.z0], [T.x1, 0, T.z1], 'wall', { bare: true }));
  for (const s of Object.values(STORES)) out.push(box([s.x0, 0, s.z0], [s.x1, s.y, s.z1], 'metal', { bare: true }));
  for (const p of PROPS) out.push(box([p.x0, p.y, p.z0], [p.x1, p.y + p.h, p.z1], p.kind === 'bed' ? 'dark' : 'metal', { bare: true }));
  // Neighbours, with the upper deck on B and E.
  for (const r of [b, c, e]) out.push(box([r.x0, STREET, r.z0], [r.x1, r.y, r.z1], 'wall', { bare: true }));
  out.push(box([-36, 6, -8], [-29, 9, 0], 'wall', { bare: true }), box([-36, 42, 7], [-26, 44, 13], 'wall', { bare: true }));
  // Machines on the roofs: cover from the wind, something to walk around.
  out.push(box([-29.4, 6, 1.2], [-26.2, 7.9, 6.4], 'metal', { bare: true }), box([-32.6, 11, -36.6], [-29.8, 12.6, -33.4], 'metal', { bare: true }), box([-30.4, 42, 17], [-27.6, 43.7, 19.8], 'metal', { bare: true }));
  // Mast of the crane, from the bottom of the shaft through the platform.
  out.push(box([-0.8, SHAFT_FLOOR, -0.8], [0.8, 58, 0.8], 'metal', { bare: true }));
  for (const d of DECKS) out.push(box([d.x0, d.y - d.t, d.z0], [d.x1, d.y, d.z1], d.kind === 'slab' || d.kind === 'hung' ? 'floor' : d.kind === 'plank' ? 'dark' : d.kind === 'beam' ? 'metal' : 'grate', { bare: true }));
  for (const f of FLIGHTS) out.push(stairs([f.x0, f.y0, f.z0], [f.x1, f.y1, f.z1], f.up, Math.round((f.y1 - f.y0) / 0.2), 'grate', { bare: true }));
  for (const r of RAILS) out.push(railPrims(r));
  return out;
}

/** The hoist beside deck D: floor and two sides, open to the deck and to the landing above. */
const HOIST: LiftDef = {
  prims: [
    platform(7.7, -14, 3, 3, 20, 0.24, 'grate'),
    box([9.08, 20, -15.5], [9.2, 21.15, -12.5], 'hazard'),
    box([6.2, 20, -15.5], [9.08, 21.15, -15.38], 'hazard'),
  ],
  floor: { min: [6.2, 19.76, -15.5], max: [9.2, 20, -12.5] },
  rise: 18,
  seconds: 7,
};

const HEAD = 2.4; // height of a checkpoint above its floor
const point = (x0: number, x1: number, z0: number, z1: number, y: number, x: number, z: number, yawDeg: number): CheckpointDef => ({
  min: [x0, y - 0.3, z0], max: [x1, y + HEAD, z1], spawn: { pos: [x, y, z], yawDeg },
});

/** Yaw: 0 looks north, 90 west, 180 south, -90 east. */
export const CHECKPOINTS: readonly CheckpointDef[] = [
  point(-10, 10, 6, 34, 0, 3, 14, -28),
  point(6, 10, -10, -6, 6, 8, -8, 90),
  point(-10, -6, -10, -6, 6, -8, -8, 90),
  point(-26, -22, -8, 8, 6, -23.2, 0, 90),
  point(-36, -29, -8, 0, 9, -34.6, -5.5, 0),
  point(-38, -26, -40.2, -28.2, 11, -34, -30.4, -90),
  point(-12, 6, -16, -6, 20, -7, -11, -90),
  point(6, 10, -12.4, -6, 38, 8, -8, 90),
  point(-10, -6, -10, -6, 38, -8, -8, 180),
  point(-14.5, -6, 6, 10, 38, -8, 8, 120),
  point(-36, -26, 13, 21, 42, -29, 14.6, 90),
  point(-10, -6, 3.5, 10, 44, -8, 8, -60),
  point(-2.2, 2.2, -9, -6, 44, -1.4, -7.4, 0),
  point(-2.2, 2.2, -4.4, 2.5, JIB_Y, 1.5, -1.6, 180),
  point(-1.6, 1.6, 19, 22, JIB_Y, 0, 19.8, 180),
  point(-10, 10, 14, 34, 0, 0, 25, 0),
];

/** Off the way, but in plain sight from it. */
export const TARGETS: readonly Vec3T[] = [
  [13.5, 7.5, -13], [-3, 9.4, -15], [-16, 9, -2.5], [-24.5, 12, -11], [-39.5, 13, -17], [-22, 14, -33],
  [-15.5, 23, -10], [13.5, 31, -9], [-1, 42, -16], [-14.5, 40.5, -1], [-21, 46.5, 14.5], [0, 47, 3.4], [6.5, 54, 12], [-5.5, 53.5, 17],
];

export const highline: MapDef = {
  id: 'highline',
  name: 'HIGHLINE',
  description: 'A tower under construction, high above the city: over beams, roofs and the crane to the tip of its jib, then the leap back down.',
  theme: 'highline',
  bounds: { min: [-40.5, STREET, -42.5], max: [15, 66, 36] },
  killY: STREET - 20,
  prims: buildPrims(),
  spawns: [{ pos: [3, 0, 14], yawDeg: -28 }],
  pickups: [],
  jumpPads: [
    { pos: [-27.6, 11, -30], radius: 1.1, target: [-8, 20, -11.5], apex: 4.5 },
    { pos: [-12.6, 38, 13.6], radius: 1, target: [-29.5, 42, 15.5], apex: 4 },
    { pos: [0, 44, -7.9], radius: 0.9, target: [0, JIB_Y, -3.3], apex: 1.7 },
  ],
  lights: [],
  recommendedBots: [0, 0],
  course: {
    start: { min: [-10.5, -1, 6], max: [10.5, 4, 35] },
    checkpoints: [...CHECKPOINTS],
    targets: [...TARGETS],
    lifts: [HOIST],
    glides: [{ min: [-7, 0.4, 16], max: [7, JIB_Y - 0.3, 34], sink: 13 }],
    street: STREET,
    posts: POSTS,
  },
};
