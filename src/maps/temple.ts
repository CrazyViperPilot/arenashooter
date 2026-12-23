// Arena 4 - GALE TEMPLE (ARCHITECTURE §9.7): an old wind temple rebuilt as a turbine station.
// Four corner rooms, four ring corridors, four short halls ("stubs") and a central hall. +x east, -z north.
// Levels: ground 0, galleries and catwalks 4.5, high platform and its bridges 9.
//
//     [NW]====N====[NE]     rooms 12 x 12 m, 12 m high       NE / SW: tall machine; every room has stairs to its gallery
//      ||     |     ||      ring corridors 5 m, 10.5 m high  NW / SE: round plinth under a hanging body
//      W --[HALL]-- E       stubs 6 m wide                   E / W stub: stairs 4.5 -> 9 above the long sight line
//      ||     |     ||      hall 15 x 15 m, 16 m high        N / S stub: catwalk beside the flight lane
//     [SW]====S====[SE]
//
// Shells, galleries, catwalks and the ring pads are authored once (NE room + E corridor) and rotated by 90 degrees;
// everything else is authored for one side and rotated by 180 degrees. `builders/templeDetails.ts` adds the decoration.
import type { PickupKind, Vec3T } from '../core/types';
import type { BakeLight, JumpPadDef, MapDef, PickupSpot, Prim, RampDir, SpawnDef } from './MapDef';
import { box, cylinder, rotate180, stairs } from './helpers';

// --- dimensions -------------------------------------------------------------------------------------------------------
const IN = 21.5; // inner face of the outer walls
const OUT = 22;
const ROOM = 9.5; // rooms span 9.5..21.5 on both axes
const RING = 16.5; // inner face of the ring corridors
const HALL = 7.5; // half extent of the central hall
const STUB = 3; // half width of the stubs
const DECK_Y = 4.5;
const DECK = 18.9; // void-side edge of the corridor catwalks
const GALLERY = 18.4; // void-side edge of the room galleries
const TOP_Y = 9;
const PLATFORM = 2.85;
const SLAB = 0.4;
const PASSAGE_H = 3.4; // clear height of the angled passages between hall and rooms
const RAIL_H = 1.1; // invisible clip height (jump apex is 0.81 m)
const ROOF_RING = 10.5;
const ROOF_ROOM = 12;
const ROOF_HALL = 16;

// --- rotation: (x, z) -> (-z, x), north -> east -> south -> west ------------------------------------------------------
const UP90: Record<RampDir, RampDir> = { '+x': '+z', '+z': '-x', '-x': '-z', '-z': '+x' };
const turn = (d: Prim['roomFace']): Prim['roomFace'] => (d === undefined || d === '-y' || d === '+y' ? d : UP90[d]);

export function rotPt(p: Vec3T, k: number): Vec3T {
  let [x, , z] = p;
  for (let i = 0; i < k; i++) [x, z] = [-z + 0, x];
  return [x, p[1], z];
}

function rot90(p: Prim): Prim {
  if (p.kind === 'cylinder') return { ...p, base: rotPt(p.base, 1) };
  if (p.kind === 'obb') return { ...p, center: rotPt(p.center, 1), yawDeg: p.yawDeg - 90 };
  if (p.kind === 'prism') throw new Error('unexpected prism');
  const a = rotPt(p.min, 1);
  const b = rotPt(p.max, 1);
  const min: Vec3T = [Math.min(a[0], b[0]), a[1], Math.min(a[2], b[2])];
  const max: Vec3T = [Math.max(a[0], b[0]), b[1], Math.max(a[2], b[2])];
  if (p.kind !== 'box') return { ...p, min, max, up: UP90[p.up] };
  return { ...p, min, max, ...(p.roomFace ? { roomFace: turn(p.roomFace) } : {}), ...(p.skinXZ ? { skinXZ: [p.skinXZ[1], p.skinXZ[0]] as const } : {}) };
}

function fourSides(prims: readonly Prim[]): Prim[] {
  const out: Prim[] = [];
  let cur = prims.slice();
  for (let k = 0; k < 4; k++) {
    out.push(...cur);
    cur = cur.map(rot90);
  }
  return out;
}

const both = (prims: readonly Prim[]): Prim[] => [...prims, ...rotate180(prims)];

// --- small builders ---------------------------------------------------------------------------------------------------
/** Invisible clip along a deck edge; templeDetails builds the balustrade from it. The clip stands on the deck side. */
function rail(axis: 'x' | 'z', edge: number, side: 1 | -1, y: number, ...spans: ReadonlyArray<readonly [number, number]>): Prim[] {
  const c0 = side === 1 ? edge : edge - 0.2;
  return spans.map(([a, b]) => (axis === 'x'
    ? box([a, y, c0], [b, y + RAIL_H, c0 + 0.2], 'metal', { visible: false })
    : box([c0, y, a], [c0 + 0.2, y + RAIL_H, b], 'metal', { visible: false })));
}

/** Slab with a flat top at `y`. */
const deck = (x0: number, z0: number, x1: number, z1: number, mat: 'floor' | 'grate', y = DECK_Y): Prim =>
  box([x0, y - SLAB, z0], [x1, y, z1], mat, mat === 'floor' ? { skirt: 'wall' } : { skirt: 'dark', cell: 1.4 });

/**
 * Roof over [x0,x1] x [z0,z1] at `y`, cut by rectangular openings along x or z. The openings are closed by invisible clips:
 * blasts can throw a player that high, and nobody gets down from the roof again. The light bake ignores clips.
 */
function roof(x0: number, z0: number, x1: number, z1: number, y: number, axis: 'x' | 'z', margin: number, slots: ReadonlyArray<readonly [number, number]>): Prim[] {
  const out: Prim[] = [];
  const slab = (a0: number, a1: number, b0: number, b1: number): void => {
    out.push(axis === 'x'
      ? box([a0, y, b0], [a1, y + 0.5, b1], 'wall', { roomFace: '-y', cell: 2 })
      : box([b0, y, a0], [b1, y + 0.5, a1], 'wall', { roomFace: '-y', cell: 2 }));
  };
  const [a0, a1, b0, b1] = axis === 'x' ? [x0, x1, z0, z1] : [z0, z1, x0, x1];
  slab(a0, a1, b0, b0 + margin);
  slab(a0, a1, b1 - margin, b1);
  let cur = a0;
  for (const [s0, s1] of slots) {
    slab(cur, s0, b0 + margin, b1 - margin);
    out.push(axis === 'x'
      ? box([s0, y + 0.2, b0 + margin], [s1, y + 0.5, b1 - margin], 'metal', { visible: false })
      : box([b0 + margin, y + 0.2, s0], [b1 - margin, y + 0.5, s1], 'metal', { visible: false }));
    cur = s1;
  }
  slab(cur, a1, b0 + margin, b1 - margin);
  return out;
}

// --- quarter: north-east room, east corridor, outer wall ---------------------------------------------------------------
/** Slits in the outer corridor wall. Narrower than a player (0.6 m), so nobody leaves through them. */
export const SLITS = [-6.6, -2.2, 2.2, 6.6] as const;
const SLIT_HALF = 0.25;
const SLIT_Y = [6.7, 9.5] as const;

const outerWall: Prim[] = [
  box([IN, -0.5, -IN], [OUT, SLIT_Y[0], OUT], 'wall', { roomFace: '-x', cell: 1.5 }),
  box([IN, SLIT_Y[1], -IN], [OUT, ROOF_ROOM + 0.5, OUT], 'wall', { roomFace: '-x', cell: 1.5 }),
  ...[-IN - SLIT_HALF, ...SLITS].map((z, i) =>
    box([IN, SLIT_Y[0], z + SLIT_HALF], [OUT, SLIT_Y[1], i < SLITS.length ? SLITS[i]! - SLIT_HALF : OUT], 'wall', { roomFace: '-x', cell: 1.5 })),
];

const quarter: Prim[] = [
  ...outerWall,
  // Solid masses between hall, stubs, corridors and the room.
  // The first one carries a low angled passage from the hall to the foot of the room stairs.
  box([STUB, PASSAGE_H, -RING], [ROOM, ROOF_ROOM + 0.5, -HALL], 'wall', { cell: 1.5 }),
  box([STUB, 0, -RING], [4.9, PASSAGE_H, -HALL], 'wall', { cell: 1.5 }),
  box([4.9, 0, -RING], [ROOM, PASSAGE_H, -12.1], 'wall', { cell: 1.5 }),
  box([HALL, 0, -ROOM], [ROOM, PASSAGE_H, -HALL], 'wall', { cell: 1.5 }),
  box([ROOM, 0, -ROOM], [RING, ROOF_ROOM + 0.5, -STUB], 'wall', { cell: 1.5 }),
  box([HALL, 0, -HALL], [ROOM, ROOF_ROOM + 0.5, -STUB], 'wall', { cell: 1.5 }),
  // Caps over the masses: hidden from below, they spare the light grid on tops nobody sees.
  box([STUB, ROOF_ROOM + 0.5, -RING], [ROOM, ROOF_ROOM + 0.6, -HALL], 'wall', { roomFace: '-y', cell: 2 }),
  box([ROOM, ROOF_ROOM + 0.5, -ROOM], [RING, ROOF_ROOM + 0.6, -STUB], 'wall', { roomFace: '-y', cell: 2 }),
  box([HALL, ROOF_ROOM + 0.5, -HALL], [ROOM, ROOF_ROOM + 0.6, -STUB], 'wall', { roomFace: '-y', cell: 2 }),
  // Lintel between the room and the lower corridor roof, one over each end of the east corridor.
  box([RING, ROOF_RING, -ROOM], [IN, ROOF_ROOM + 0.5, -ROOM + 1], 'wall', { cell: 2 }),
  box([RING, ROOF_RING, ROOM - 1], [IN, ROOF_ROOM + 0.5, ROOM], 'wall', { cell: 2 }),
  // Room roof with a 5 x 5 m opening, corridor roof with three cross slots.
  ...roof(ROOM, -OUT, OUT, -ROOM, ROOF_ROOM, 'x', 3.75, [[13.3, 18.3]]),
  ...roof(RING, -ROOM + 1, OUT, ROOM - 1, ROOF_RING, 'z', 0.7, [[-6.7, -4.5], [-1.1, 1.1], [4.5, 6.7]]),

  // Room gallery: north strip, east strip, passage to the corridor, balcony that carries the ring pad.
  deck(ROOM, -IN, IN, -GALLERY, 'floor'),
  deck(GALLERY, -GALLERY, IN, -12, 'floor'),
  deck(DECK, -12, IN, -ROOM, 'floor'),
  deck(16.3, -14.8, GALLERY, -12.6, 'floor'),
  ...rail('x', -GALLERY, -1, DECK_Y, [ROOM, 10.4], [14.4, GALLERY]),
  ...rail('z', GALLERY, 1, DECK_Y, [-GALLERY, -14.8]),
  ...rail('x', -14.8, 1, DECK_Y, [16.3, GALLERY]),
  ...rail('z', 16.3, 1, DECK_Y, [-14.6, -12.6]),
  ...rail('x', -ROOM, -1, DECK_Y, [DECK, 20.1]),
  // Corridor catwalk: landing bay, cross bridge to the stub, full-width bay with a stele, on to the next room. The 5.5 m
  // between the room and the landing bay stay open: the ring pad is the upper route, walkers take the next room's stairs.
  deck(DECK, -4.2, IN, ROOM, 'grate'),
  deck(17.9, -4.2, DECK, -0.4, 'grate'),
  deck(RING, -STUB, 17.9, -0.4, 'grate'),
  deck(RING, 2.8, DECK, ROOM - 1, 'grate'),
  box([19, DECK_Y, 5.5], [IN, DECK_Y + 2.4, 6.2], 'wall'),
  // Over the ground door: ends the bay and breaks the diagonal from room to room above the void.
  box([RING, DECK_Y - SLAB, ROOM - 1], [DECK, DECK_Y + 2.6, ROOM], 'wall'),
  ...rail('z', DECK, 1, DECK_Y, [-0.4, 0.8]),
  ...rail('z', 17.9, 1, DECK_Y, [-4.2, -STUB]),
  ...rail('x', -STUB, 1, DECK_Y, [RING, 17.9]),
  ...rail('x', -0.4, -1, DECK_Y, [RING, DECK]),
  ...rail('x', 2.8, 1, DECK_Y, [RING, DECK]),
  // Ground: offset door cheeks at both ends (the tall one also closes the edge beside the stairs), a pier under the stele bay, columns under the catwalk edge.
  box([RING, 0, -ROOM], [19, 6, -ROOM + 1], 'wall'),
  box([19, 0, ROOM - 1], [IN, DECK_Y - SLAB, ROOM], 'wall'),
  box([RING, 0, 5.2], [18.7, DECK_Y - SLAB, 6.2], 'wall'),
  ...[-3.5, 7.7].map((z) => cylinder([19.35, 0, z], 0.4, DECK_Y - SLAB, 'wall', { sides: 8, cell: 2.1 })),
  // Room: chest-high block under the gallery, columns under its edge.
  box([16.2, 0, -IN], [17.8, 1.5, -20.2], 'wall'),
  // Stairs to the gallery along the inner wall. The open side gets a stepped clip up to the balcony.
  stairs([11.6, 0, -12], [DECK, DECK_Y, -ROOM], '+x', 18, 'floor', { skirt: 'wall', cell: 2.6 }),
  ...stairRail('x', 11.6, DECK, 0, DECK_Y, -12.1).slice(0, 4),
  cylinder([18.8, 0, -18.8], 0.4, DECK_Y - SLAB, 'wall', { sides: 7, cell: 2.1 }),
  cylinder([18.8, 0, -14.6], 0.4, DECK_Y - SLAB, 'wall', { sides: 8, cell: 2.1 }),
];

// --- rooms in pairs ---------------------------------------------------------------------------------------------------
const CORE = [15.7, 15.9] as const; // room centrepiece
/** NE and SW: tall machine. */
const machineRoom: Prim[] = [
  cylinder([CORE[0], 0, -CORE[1]], 1.35, 9, 'dark', { sides: 12, skinInset: 0.12, cell: 9 }),
];
/** SE and NW (authored for SE): plinth under a hanging body. */
const bellRoom: Prim[] = [
  cylinder([CORE[1], 0, CORE[0]], 1.35, 1, 'metal', { sides: 12, skinInset: 0.1, cell: 9 }),
  cylinder([CORE[1], 5.3, CORE[0]], 1.2, 3.4, 'metal', { sides: 12, skinInset: 0.5, cell: 9 }),
];

/** Stepped clip beside a stair flight that rises with the coordinate (or falls when y0 > y1). */
function stairRail(axis: 'x' | 'z', a0: number, a1: number, y0: number, y1: number, c: number): Prim[] {
  const n = 6;
  return Array.from({ length: n }, (_, i) => {
    const p = a0 + ((a1 - a0) * i) / n;
    const q = a0 + ((a1 - a0) * (i + 1)) / n;
    const lo = y0 + ((y1 - y0) * i) / n;
    const hi = y0 + ((y1 - y0) * (i + 1)) / n;
    const min = Math.min(lo, hi), max = Math.max(lo, hi) + RAIL_H;
    return axis === 'x' ? box([p, min, c], [q, max, c + 0.1], 'metal', { visible: false }) : box([c, min, p], [c + 0.1, max, q], 'metal', { visible: false });
  });
}

// --- stubs ------------------------------------------------------------------------------------------------------------
const STAIR_X = [16.5, 14.07, 11.63, 9.2] as const;
const STAIR_Y = [4.5, 6, 7.5, 9] as const;
/** East: stairs from the corridor bridge to the high platform, 4.5 m above the open ground lane. */
const eastStub: Prim[] = [
  ...[0, 1, 2].map((i) => stairs([STAIR_X[i + 1]!, STAIR_Y[i]!, -STUB], [STAIR_X[i]!, STAIR_Y[i + 1]!, -0.4], '-x', 6, 'floor', { skirt: 'dark', cell: 2.6 })),
  ...stairRail('x', 9.2, RING, 9, 4.5, -0.4),
  box([PLATFORM, TOP_Y - 0.5, -STUB], [9.2, TOP_Y, -0.4], 'grate', { skirt: 'dark' }),
  ...rail('x', -0.4, -1, TOP_Y, [4.2, 9.2]),
  ...rail('x', -STUB, 1, TOP_Y, [4.2, HALL]),
  ...roof(HALL + 1, -STUB, RING, STUB, ROOF_ROOM, 'x', 0.5, [[9.8, 11.6], [13.4, 15.2]]),
  // Close the step between the corridor roof (10.5) and the higher stub roof.
  box([RING, ROOF_RING + 0.5, -STUB], [RING + 0.5, ROOF_ROOM + 0.5, STUB], 'wall'),
];
/** North: catwalk on the west side, flight lane of the corridor pad on the east side, two offset screens below. */
const northStub: Prim[] = [
  deck(-STUB, -RING, -0.4, -HALL, 'grate'),
  deck(-0.4, -10, STUB, -HALL, 'floor'),
  ...rail('z', -0.4, -1, DECK_Y, [-RING, -14.4], [-12.2, -10]),
  ...rail('x', -10, 1, DECK_Y, [-0.4, STUB]),
  box([-STUB, 0, -13.3], [-0.2, DECK_Y - SLAB, -12.7], 'wall'),
  box([0.2, 0, -10], [STUB, DECK_Y - SLAB, -9.4], 'wall'),
  ...roof(-STUB, -RING, STUB, -HALL - 1, ROOF_RING, 'z', 0.5, [[-15.2, -13.4], [-11.6, -9.8]]),
  // Hall gallery with a wind screen that closes the long view along the catwalk.
  deck(-HALL, -HALL, HALL, -4.7, 'floor'),
  box([-STUB, DECK_Y, -5], [-0.4, DECK_Y + 2.6, -4.7], 'metal'),
  ...rail('x', -4.7, -1, DECK_Y, [-HALL, -7.2], [-5.2, -STUB], [-0.4, 4], [6, HALL]),
];

// --- central hall -----------------------------------------------------------------------------------------------------
const hallHalf: Prim[] = [
  // Upper walls above the stub mouths.
  box([-HALL - 1, ROOF_RING, -HALL - 1], [HALL + 1, ROOF_HALL + 0.5, -HALL], 'wall', { roomFace: '+z', cell: 1.5 }),
  box([HALL, ROOF_ROOM, -HALL], [HALL + 1, ROOF_HALL + 0.5, HALL], 'wall', { roomFace: '-x', cell: 1.5 }),
  // Roof frame around the 10 x 10 m eye.
  box([-HALL - 1, ROOF_HALL, -HALL], [HALL + 1, ROOF_HALL + 0.5, -5], 'wall', { roomFace: '-y', cell: 2 }),
  box([5, ROOF_HALL, -5], [HALL + 1, ROOF_HALL + 0.5, 5], 'wall', { roomFace: '-y', cell: 2 }),
];
const hallCentre: Prim[] = [
  cylinder([0, 0, 0], 1.1, TOP_Y - 0.5, 'dark', { sides: 12, skinInset: 0.1, cell: 9 }),
  box([-PLATFORM, TOP_Y - 0.5, -PLATFORM], [PLATFORM, TOP_Y, PLATFORM], 'floor', { skirt: 'dark' }),
  box([-5, ROOF_HALL + 0.2, -5], [5, ROOF_HALL + 0.5, 5], 'metal', { visible: false }), // roof eye, see `roof`
  // Rotor hub under the eye (the blades are decoration above every flight).
  cylinder([0, 13.6, 0], 0.8, 2.4, 'dark', { sides: 12, skinInset: 0.08, cell: 9 }),
];

const prims: Prim[] = [
  box([-OUT, -0.5, -OUT], [OUT, 0, OUT], 'floor', { roomFace: '+y' }),
  ...fourSides(quarter),
  ...both(machineRoom),
  ...both(bellRoom),
  ...both(eastStub),
  ...both(northStub),
  ...both(hallHalf),
  ...hallCentre,
];

// --- spawns -----------------------------------------------------------------------------------------------------------
const yawToCentre = (x: number, z: number): number => Math.round((Math.atan2(x, z) * 180) / Math.PI);
const spawnAt = (p: Vec3T, off = 0): SpawnDef => ({ pos: p, yawDeg: yawToCentre(p[0], p[2]) + off });
const spawns: SpawnDef[] = [
  // Rooms, under the gallery corner; turned so the centrepiece does not fill the first view.
  ...[1, 3].map((k) => spawnAt(rotPt([19.6, 0, -20.2], k), 22)),
  ...[0, 2].map((k) => spawnAt(rotPt([13, 0, -20.2], k), -14)),
  // Catwalks, looking through the stub into the hall.
  ...[0, 1, 2, 3].map((k) => spawnAt(rotPt([20.2, DECK_Y, 2.3], k))),
  spawnAt([6.4, DECK_Y, -6.2]),
  spawnAt([-6.4, DECK_Y, 6.2]),
  // Gallery north-east and south-west, close to the updrafts that bots took least; the yaw leads the eye (and the bots) through the arch to them.
  ...[0, 2].map((k) => spawnAt(rotPt([20, DECK_Y, -12], k), 35)),
];

// --- pickups ----------------------------------------------------------------------------------------------------------
const pickups: PickupSpot[] = [];
const add = (kind: PickupKind, ...spots: Vec3T[]): void => {
  for (const pos of spots) pickups.push({ kind, pos });
};
const pair = (p: Vec3T): Vec3T[] => [p, rotPt(p, 2)];
const stairY = (x: number): number => TOP_Y - ((x - 9.2) * (TOP_Y - DECK_Y)) / (RING - 9.2);

add('mega', [0, TOP_Y, 0]);
add('armorHeavy', [17.4, DECK_Y, -20.4]); // north-east gallery corner
add('weaponRocket', [0, 0, 3.8]); // hall floor
add('weaponRail', [-19.4, 0, 2]); // west end of the long line
add('armorLight', ...[1, 2, 3].map((k) => rotPt([16.2, DECK_Y, -20.4], k)), ...pair([6.3, 0, -8.8])); // beside the weapons: bots leave a taken weapon for them
add('weaponPlasma', [19.4, 0, -1.6]); // east end of the long line
add('weaponShotgun', [0, 0, -3.8]);
// Spawn-side weapons, 4 to 12 m from every spawn.
add('weaponShotgun', ...pair([9, 0, -10.8]));
add('weaponRocket', ...pair([20.4, DECK_Y, 13]));
add('weaponPlasma', ...pair([19, DECK_Y, -1.55]));
add('weaponRail', [-1.7, DECK_Y, -15.6], [-4.4, DECK_Y, -6.2]);
add('weaponPlasma', [-3.6, DECK_Y, -20.2], [-12.6, DECK_Y, 20.4]);
add('weaponShotgun', [4.4, DECK_Y, 6.2]);
add('health', ...pair([-6, 0, -20.2]), [12.6, DECK_Y, -20.4], ...[1, 2, 3].map((k) => rotPt([20, DECK_Y, -16.6], k)), ...pair([12.5, 0, 2.2]), ...pair([20.2, 0, 6.8]));
for (const x of [15.2, 12.8, 10.4]) add('armorShard', ...pair([x, stairY(x), -1.7]));
for (const z of [-13.4, -11.8, -10.2]) add('armorShard', ...pair([-1.7, DECK_Y, z]));
add('ammoPulse', ...pair([20.2, 0, -12]), ...pair([14, DECK_Y, -20.4]));
add('ammoRockets', [1.8, 0, 5.2], ...pair([18, 0, 10.6]));
add('ammoSlugs', [-17.6, 0, 3.8], [5.7, DECK_Y, -17.9]);
add('ammoCells', [17.6, 0, -3.8], [-17.7, DECK_Y, -5.7]);
add('ammoShells', [-1.8, 0, -5.2], [-13.8, 0, 20]);

// --- jump pads (12, see docs/work: the owner asked for more than the 2 to 4 of §9.2) -----------------------------------
const spin = (d: JumpPadDef, ks: readonly number[]): JumpPadDef[] => ks.map((k) => ({ ...d, pos: rotPt(d.pos, k), target: rotPt(d.target, k) }));
const jumpPads: JumpPadDef[] = [
  ...spin({ pos: [13, 0, -13.4], radius: 1, target: [12.4, DECK_Y, -19.95], apex: 2.2 }, [0, 1, 2, 3]), // room -> gallery
  ...spin({ pos: [17.4, DECK_Y, -13.7], radius: 0.95, target: [19.7, DECK_Y, -2.45], apex: 3.05 }, [0, 1, 2, 3]), // gallery -> next corridor
  ...spin({ pos: [6.2, 0, 3.25], radius: 1.1, target: [1.35, TOP_Y, 1.2], apex: 1.8 }, [0, 2]), // hall -> platform
  ...spin({ pos: [1.25, 0, -17.1], radius: 1.1, target: [1.25, DECK_Y, -6.6], apex: 2 }, [0, 2]), // corridor -> hall gallery
];

// --- light: the sun comes through the roof openings in the bake; these are its bounce and the fixtures -----------------------
const LANTERN = 0xffc27a, BOUNCE = 0xffe2b4, SKY = 0xdbe9ff, JADE = 0x2fd694;
const lamp = (pos: Vec3T, color: number, intensity: number, range: number): BakeLight => ({ pos, color, intensity, range });
const ROOM_GLOW = [[0xffb060, 0.9], [0x58a8ff, 1.3], [0xff8a4a, 1.1], [0xffd28a, 1.0]] as const; // turbine, cistern, archive, bells
const lights: BakeLight[] = [
  ...[0, 1, 2, 3].flatMap((k) => [
    lamp([12.8, 3.5, -19.9], LANTERN, 1.15, 5.5),
    lamp([20.1, 3.5, -14.8], LANTERN, 1.15, 5.5),
    lamp([20.3, 3.5, -2.2], LANTERN, 0.95, 5),
    lamp([20.3, 3.5, 6.6], LANTERN, 0.95, 5),
    lamp([17.6, 3.5, 3.6], LANTERN, 0.6, 5),
    lamp([15.8, 11, -13.6], SKY, 0.5, 9),
    lamp([19, 9, -5.6], BOUNCE, 0.4, 6.5),
    lamp([19, 9, 5.6], BOUNCE, 0.4, 6.5),
    lamp([13.4, 2, -13.6], ROOM_GLOW[k]![0], ROOM_GLOW[k]![1], 6),
    lamp([6.6, 2.7, -10.6], LANTERN, 0.8, 4.5),
  ].map((l) => ({ ...l, pos: rotPt(l.pos, k) }))),
  lamp([4.6, 12.6, 4.6], BOUNCE, 0.6, 11),
  lamp([-4.6, 12.6, -4.6], BOUNCE, 0.6, 11),
  ...[0, 2].flatMap((k) => [
    lamp([4.5, 3.4, -6.1], LANTERN, 0.8, 5.5),
    lamp([-4.5, 3.4, -6.1], LANTERN, 0.8, 5.5),
    lamp([12.4, 10.2, 1.4], BOUNCE, 0.45, 7),
    lamp([13.6, 3.4, 0.6], LANTERN, 0.6, 5),
    lamp([0.9, 9.2, -13.9], BOUNCE, 0.4, 6),
    lamp([-1.7, 3.5, -11.4], LANTERN, 0.8, 5),
  ].map((l) => ({ ...l, pos: rotPt(l.pos, k) }))),
  ...jumpPads.map((p) => lamp([p.pos[0], p.pos[1] + 0.7, p.pos[2]], JADE, 0.75, 3.2)),
];

// --- navigation: tops that nobody can stand on --------------------------------------------------------------------------
const topsBelow = (min: Vec3T, max: Vec3T): { min: Vec3T; max: Vec3T } => ({
  min: [min[0] - 0.5, max[1] - 0.1, min[2] - 0.5], max: [max[0] + 0.5, max[1] + 0.2, max[2] + 0.5],
});
const obstacles: Prim[] = [
  ...fourSides(quarter).filter((p) => p.kind === 'box' && p.mat === 'wall' && p.min[1] < 5),
  ...both([...machineRoom, ...bellRoom, ...northStub]).filter((p) => p.visible !== false && p.kind !== 'stairs' && (p.mat === 'wall' || p.mat === 'metal' || p.mat === 'dark')),
];

export const temple: MapDef = {
  id: 'temple',
  name: 'GALE TEMPLE',
  description: 'Wind temple turned power station: four rooms, tall corridors and twelve updrafts.',
  theme: 'temple',
  bounds: { min: [-OUT, -1, -OUT], max: [OUT, 17, OUT] },
  killY: -8,
  minimapTop: 9.5, // roofs, lintels and the rotor stay out of the menu thumbnail
  prims,
  spawns,
  pickups,
  jumpPads,
  lights,
  nav: {
    spacing: 2.5,
    exclude: [
      ...obstacles.map((p) => {
        if (p.kind === 'cylinder') return topsBelow([p.base[0] - p.radius, 0, p.base[2] - p.radius], [p.base[0] + p.radius, p.base[1] + p.height, p.base[2] + p.radius]);
        if (p.kind === 'obb' || p.kind === 'prism') throw new Error('unexpected ' + p.kind);
        return topsBelow(p.min, p.max);
      }),
      { min: [-OUT, 9.4, -OUT], max: [OUT, 17, OUT] },
    ],
  },
  recommendedBots: [5, 10],
};
