// Arena 5 - RAIN DISTRICT (ARCHITECTURE §9.8): a city block above the clouds, at night, just after the rain. +x east, -z north.
// Levels: underpass -3.2, streets 0, rooms and bridges 4, roofs and the parked monorail car 7.5.
//
//   +--alley-----N-----alley--+    streets 9 m wide, houses 12 x 12 m, alleys 5 m wide all around
//   | [ARCADE]   |  [NOODLES] |    every house: stairs from the street into the room, fire escape alley -> room -> roof
//   |  roof ===bridge=== roof |    bridges at 4 over all four streets, at 7.5 over the north and the south street
//   W ----underpass-crossing- E    the monorail car hangs along east-west above the crossing and links the NE and SW roofs
//   |  roof ===bridge=== roof |
//   | [WORKSHOP] |  [LAUNDRY] |
//   +--alley-----S-----alley--+
//
// One house with its share of street and alley is authored for the north-east and turned by 90 degrees. What differs between
// the two pairs of houses is authored for the north-east or the south-east and turned by 180 degrees, so the collision is
// fair for both sides. `builders/districtDetails.ts` adds everything that is only seen.
import type { PickupKind, Vec3T } from '../core/types';
import type { BakeLight, JumpPadDef, MapDef, PickupSpot, Prim, SpawnDef } from './MapDef';
import { box, cylinder, quarterTurn, ramp, rotateQuarter, stairs } from './helpers';

// --- dimensions -------------------------------------------------------------------------------------------------------
const IN = 21.5; // inner face of the outer facades
const OUT = 22;
export const STREET = 4.5; // half width of the streets, front of the houses
export const BACK = 16.5; // rear of the houses
export const ROOM_Y = 4;
export const ROOF_Y = 7.5;
export const DEEP_Y = -3.2;
const SKY = 18; // top of the invisible fence around the district
const T = 0.4; // house walls
const RAIL_H = 1.1; // clip height; jump apex is 0.81 m
export const FACADE_TOP = 8.6;
export const CAR = { x: 7.2, z: 1.5, belly: 4.7 } as const; // half extents of the monorail car

const four = (prims: readonly Prim[]): Prim[] => [0, 1, 2, 3].flatMap((k) => rotateQuarter(prims, k));
const pairOf = (k: 0 | 1, prims: readonly Prim[]): Prim[] => [k, k + 2].flatMap((n) => rotateQuarter(prims, n));

/** Invisible clips along a deck edge; districtDetails builds the railing from them. The clip stands on the deck side. */
function rail(axis: 'x' | 'z', edge: number, side: 1 | -1, y: number, ...spans: ReadonlyArray<readonly [number, number]>): Prim[] {
  const c0 = side === 1 ? edge : edge - 0.2;
  return spans.map(([a, b]) => (axis === 'x'
    ? box([a, y, c0], [b, y + RAIL_H, c0 + 0.2], 'metal', { visible: false })
    : box([c0, y, a], [c0 + 0.2, y + RAIL_H, b], 'metal', { visible: false })));
}

/** Stepped clip beside a flight along z that rises from (z0, y0) to (z1, y1). */
function flightRail(x: number, z0: number, y0: number, z1: number, y1: number): Prim[] {
  const n = 6;
  return Array.from({ length: n }, (_, i) => {
    const a = z0 + ((z1 - z0) * i) / n, b = z0 + ((z1 - z0) * (i + 1)) / n;
    return box([x, y0 + ((y1 - y0) * i) / n, Math.min(a, b)], [x + 0.1, y0 + ((y1 - y0) * (i + 1)) / n + RAIL_H, Math.max(a, b)], 'metal', { visible: false });
  });
}

// --- one house, north-east ----------------------------------------------------------------------------------------------
/** Stairwell inside the house: from the east street up into the room. */
export const WELL = { x0: 13.7, x1: 16.1, z0: -11.1, z1: -4.5 } as const;
/** Skylight: a marked drop from the roof into the room. */
export const SKYLIGHT = { x0: 7.2, x1: 10, z0: -14.2, z1: -11.4 } as const;
const SILL = 5; // window sill, 1 m above the room floor
const HEAD = 6.6; // lintels
const CEIL = 7;
const FLIGHT = { z0: -6, z1: -12.6, top: -6.8, land: -15.2 } as const; // fire escape: lower flight z0 -> z1, upper flight z1 -> top

/** Wall piece of the room between `a` and `b` along one side of the house. */
const wallS = (a: number, b: number, y0 = ROOM_Y, y1 = CEIL): Prim => box([a, y0, -STREET - T], [b, y1, -STREET], 'wall');
const wallN = (a: number, b: number, y0 = ROOM_Y, y1 = CEIL): Prim => box([a, y0, -BACK], [b, y1, -BACK + T], 'wall');
const wallW = (a: number, b: number, y0 = ROOM_Y, y1 = CEIL): Prim => box([STREET, y0, a], [STREET + T, y1, b], 'wall');
const wallE = (a: number, b: number, y0 = ROOM_Y, y1 = CEIL): Prim => box([BACK - T, y0, a], [BACK, y1, b], 'wall');

const house: Prim[] = [
  // Ground floor: closed shops around the stairwell. Its top is the floor of the room.
  box([STREET, 0, -BACK], [WELL.x0, ROOM_Y, -STREET], 'dark', { skirt: 'wall', cell: 1.3 }),
  box([WELL.x0, 0, -BACK], [BACK, ROOM_Y, WELL.z0], 'dark', { skirt: 'wall', cell: 1.3 }),
  box([WELL.x1, 0, WELL.z0], [BACK, ROOM_Y, -STREET], 'dark', { skirt: 'wall', cell: 1.3 }),
  stairs([WELL.x0, 0, WELL.z0], [WELL.x1, ROOM_Y, WELL.z1], '-z', 18, 'dark', { skirt: 'metal', cell: 2.6 }),
  ...rail('z', WELL.x0, -1, ROOM_Y, [WELL.z0, -STREET - T]),
  // South front: shooting window, bridge door, wall over the street door.
  wallS(STREET, 5.5), wallS(5.5, 8.2, ROOM_Y, SILL), wallS(5.5, 8.2, HEAD), wallS(8.2, 9), wallS(9, 11.6, HEAD), wallS(11.6, WELL.x0),
  wallS(WELL.x0, WELL.x1, 3), wallS(WELL.x1, BACK),
  // West front: balcony door, bridge door.
  wallW(-5.3, -STREET - T), wallW(-8.3, -5.3, HEAD), wallW(-9, -8.3), wallW(-11.6, -9, HEAD), wallW(-BACK + T, -11.6),
  // North: open window above the alley (marked drop).
  wallN(STREET, 5.6), wallN(5.6, 8.4, HEAD), wallN(8.4, BACK),
  // East: door to the fire escape. It reaches 0.6 m past the foot of the upper flight: whoever comes down cuts that corner.
  wallE(-BACK + T, -15), wallE(-15, -12, HEAD), wallE(-12, -STREET - T),
  // Roof around the skylight.
  box([STREET, CEIL, SKYLIGHT.z1], [BACK, ROOF_Y, -STREET], 'floor', { skirt: 'wall', cell: 1.3 }),
  box([STREET, CEIL, -BACK], [BACK, ROOF_Y, SKYLIGHT.z0], 'floor', { skirt: 'wall', cell: 1.3 }),
  box([STREET, CEIL, SKYLIGHT.z0], [SKYLIGHT.x0, ROOF_Y, SKYLIGHT.z1], 'floor', { skirt: 'wall', cell: 1.3 }),
  box([SKYLIGHT.x1, CEIL, SKYLIGHT.z0], [BACK, ROOF_Y, SKYLIGHT.z1], 'floor', { skirt: 'wall', cell: 1.3 }),

  // Bridge over the north street at room level. The gap in the outer railing is a marked drop.
  box([-STREET, ROOM_Y - 0.3, -11.6], [STREET, ROOM_Y, -9], 'grate', { skirt: 'dark', cell: 1.3 }),
  ...rail('x', -9, -1, ROOM_Y, [-STREET, 2]),
  ...rail('x', -11.6, 1, ROOM_Y, [-STREET, -2.2], [2.2, STREET]), // wide enough for bots that aim at nodes 1.8 m off the middle
  // Balcony along the west front, open towards the crossing.
  box([2, ROOM_Y - 0.3, -9], [STREET, ROOM_Y, -4.7], 'grate', { skirt: 'dark', cell: 1.3 }),
  ...rail('z', 2, 1, ROOM_Y, [-9, -4.7]),

  // Fire escape in the east alley: lower flight along the outer facade, upper flight along the house.
  stairs([19.3, 0, FLIGHT.z1], [IN, ROOM_Y, FLIGHT.z0], '-z', 18, 'grate', { skirt: 'dark', cell: 2.6 }),
  ...flightRail(19.2, FLIGHT.z0, 0, FLIGHT.z1, ROOM_Y),
  box([BACK, ROOM_Y - 0.3, FLIGHT.land], [IN, ROOM_Y, FLIGHT.z1], 'grate', { skirt: 'dark', cell: 1.3 }),
  ...rail('x', FLIGHT.land, 1, ROOM_Y, [19.3, IN]),
  ...rail('x', FLIGHT.z1, -1, ROOM_Y, [18.7, 19.3]),
  ...[0, 1, 2].map((i) => {
    const z = (k: number): number => FLIGHT.z1 + ((FLIGHT.top - FLIGHT.z1) * k) / 3, y = (k: number): number => ROOM_Y + ((ROOF_Y - ROOM_Y) * k) / 3;
    return stairs([BACK, y(i), z(i)], [18.7, y(i + 1), z(i + 1)], '+z', 5, 'grate', { skirt: 'dark', cell: 2.6 });
  }),
  ...flightRail(18.7, FLIGHT.z1, ROOM_Y, FLIGHT.top, ROOF_Y),
  box([BACK, ROOF_Y - 0.3, FLIGHT.top], [18.7, ROOF_Y, -4.2], 'grate', { skirt: 'dark', cell: 1.3 }),
  ...rail('z', 18.7, -1, ROOF_Y, [FLIGHT.top, -4.2]),

  // Outer facades with a fence of invisible clips above them; the street ends stay open to the skyline.
  box([IN, -0.4, -IN], [OUT, FACADE_TOP, -STREET], 'wall', { roomFace: '-x', cell: 1.5 }),
  box([IN, -0.4, STREET], [OUT, FACADE_TOP, OUT], 'wall', { roomFace: '-x', cell: 1.5 }),
  box([IN, FACADE_TOP, -IN], [OUT, SKY, OUT], 'wall', { visible: false }),
  box([IN, 0, -STREET], [OUT, FACADE_TOP, STREET], 'wall', { visible: false }),
];

/** Railings of a roof. `gang`: the monorail gangway docks here; `span`: which front carries the roof bridge. */
function roofRails(gang: boolean): Prim[] {
  return [
    // West front: marked drop onto the balcony (z -8..-5.5), roof bridge of the north street (z -16..-13.4).
    ...rail('z', STREET, 1, ROOF_Y, [-5.5, -STREET], gang ? [-13.4, -8] : [-BACK, -8], ...(gang ? [[-BACK, -16] as const] : [])),
    // South front: gangway or marked drop to the street (x 4.7..7.3), marked drop onto the bridge (x 9..11.6), mouth of the roof bridge.
    ...rail('x', -STREET, -1, ROOF_Y, [7.3, 9], gang ? [11.6, BACK] : [11.6, 13.4], ...(gang ? [] : [[16, BACK] as const])),
    // North: marked drop into the alley (x 5.6..8.4). East: fire escape, marked drop onto its landing.
    ...rail('x', -BACK, 1, ROOF_Y, [STREET, 5.6], [8.4, BACK]),
    ...rail('z', BACK, -1, ROOF_Y, [-BACK, -15.1], [-12.7, FLIGHT.top]),
  ];
}

// --- what differs between the two pairs of houses --------------------------------------------------------------------------
/** Everything with a top that nobody should stand on. */
const propsA: Prim[] = [ // NE noodle bar, SW workshop
  box([7.4, ROOM_Y, -9.4], [11.4, ROOM_Y + 1.1, -8.6], 'metal'), // counter / bench
  box([10.9, ROOM_Y, -16.1], [13.1, CEIL, -15.2], 'metal'), // extractor / tool wall
  cylinder([13.1, ROOF_Y, -9.6], 1.25, 4.2, 'metal', { sides: 12, skinInset: 0.12, cell: 4.5 }), // water tank
];
const propsB: Prim[] = [ // SE laundry, NW arcade (authored in the NE frame)
  box([7, ROOM_Y, -10.4], [7.8, ROOM_Y + 1.9, -6.8], 'metal'), // machines, back to back
  box([10.6, ROOM_Y, -11.8], [11.4, ROOM_Y + 1.9, -7.8], 'metal'),
  box([12, ROOF_Y, -10.8], [14.3, ROOF_Y + 2.7, -8.4], 'wall'), // lift house
];
const propsAll: Prim[] = [
  box([6.4, ROOF_Y, -8.9], [8.4, ROOF_Y + 1.2, -7.7], 'metal'), // ventilation
  box([9.6, 0, -18.9], [11, 2.8, -BACK], 'dark'), // transformer: breaks the long view through the alley
  box([14.2, 0, -IN], [16.2, 1.2, -20.4], 'metal'), // bins
];
/** Van in the north street, market stalls at the corner of the crossing and in the west street (turned by 180 degrees for the others). */
const streetProps: Prim[] = [
  box([2.3, 0, -16.6], [4.4, 2.3, -12], 'metal', { skinXZ: [0.12, 0.12] }), // at the kerb: bots walk past it at x 1.7
  box([3.35, 0, -8.3], [4.4, 1.05, -6.1], 'hazard'), // under the balcony, so that nobody drops through its cloth
  box([-15.2, 0, -4.4], [-12, 1.05, -3.4], 'hazard'),
];

// --- crossing: underpass and monorail ------------------------------------------------------------------------------------------
export const TUNNEL = { half: 1.6, mouth: 5, end: 10.3, hallX: 3, hallZ: 3.5 } as const;
const M = TUNNEL;
const ground: Prim[] = [
  box([-OUT, -0.4, -OUT], [OUT, 0, -M.half], 'floor', { roomFace: '+y', cell: 1.3 }),
  box([-OUT, -0.4, M.half], [OUT, 0, OUT], 'floor', { roomFace: '+y', cell: 1.3 }),
  box([-M.mouth, -0.4, -M.half], [M.mouth, 0, M.half], 'floor', { roomFace: '+y' }),
];
const eastHalf: Prim[] = [
  box([M.end, -0.4, -M.half], [OUT, 0, M.half], 'floor', { roomFace: '+y' }),
  ramp([M.mouth, DEEP_Y, -M.half], [M.end, 0, M.half], '+x', 'floor'),
  ...[-1, 1].flatMap((s) => {
    const z = (a: number, b: number): [number, number] => (s < 0 ? [-b, -a] : [a, b]);
    const [a, b] = z(M.half, M.half + 0.4), [c, d] = z(M.hallZ, M.hallZ + 0.4);
    return [
      box([M.hallX, DEEP_Y - 0.4, a], [M.end, -0.4, b], 'wall'),
      box([0, DEEP_Y - 0.4, c], [M.hallX, -0.4, d], 'wall'),
      box([M.hallX, DEEP_Y - 0.4, z(M.half + 0.4, M.hallZ + 0.4)[0]], [M.hallX + 0.4, -0.4, z(M.half + 0.4, M.hallZ + 0.4)[1]], 'wall'),
      ...rail('x', s * M.half, s as 1 | -1, 0, [M.mouth, M.end]),
    ];
  }),
  box([0, DEEP_Y - 0.4, -M.hallZ], [M.hallX, DEEP_Y, M.hallZ], 'floor'),
  box([M.hallX, DEEP_Y - 0.4, -M.half], [M.mouth, DEEP_Y, M.half], 'floor'),
  ...rail('z', M.mouth, -1, 0, [-M.half - 0.2, M.half + 0.2]),
  // Monorail: side arm (leaves the car roof free), gangway to the north-east roof, railings of the car roof.
  box([3.4, 5.4, -1.9], [3.9, 11.6, -CAR.z], 'metal'),
  box([3.4, 11, -CAR.z], [3.9, 11.6, -0.45], 'metal'),
  box([4.7, ROOF_Y - 0.3, -STREET], [CAR.x, ROOF_Y, -CAR.z], 'grate', { skirt: 'dark', cell: 1.3 }),
  ...rail('z', 4.7, 1, ROOF_Y, [-STREET, -CAR.z]),
  ...rail('z', CAR.x, -1, ROOF_Y, [-STREET, -CAR.z]),
];
const monorail: Prim[] = [
  box([-CAR.x, CAR.belly, -CAR.z], [CAR.x, ROOF_Y, CAR.z], 'metal', { skinXZ: [0, 0.08], cell: 1.5 }),
  box([-OUT, 10.8, -0.45], [OUT, 11.6, 0.45], 'dark', { cell: 2 }),
];
const roofBridge: Prim[] = [
  box([-STREET, ROOF_Y - 0.3, -16], [STREET, ROOF_Y, -13.4], 'grate', { skirt: 'dark', cell: 1.3 }),
  ...rail('x', -16, 1, ROOF_Y, [-STREET, STREET]),
  ...rail('x', -13.4, -1, ROOF_Y, [-STREET, -1.4], [1.4, STREET]),
];

const props: Prim[] = [...pairOf(0, propsA), ...pairOf(1, propsB), ...four(propsAll), ...pairOf(0, streetProps)];
const prims: Prim[] = [
  ...ground,
  ...pairOf(0, eastHalf),
  ...four(house),
  ...pairOf(0, roofRails(true)),
  ...pairOf(1, roofRails(false)),
  ...pairOf(0, roofBridge),
  ...monorail,
  ...props,
];

// --- spawns -----------------------------------------------------------------------------------------------------------
const yawToCentre = (x: number, z: number): number => Math.round((Math.atan2(x, z) * 180) / Math.PI);
const spawnAt = (p: Vec3T, off = 0): SpawnDef => ({ pos: p, yawDeg: yawToCentre(p[0], p[2]) + off });
const spawns: SpawnDef[] = [
  ...[0, 2].map((k) => spawnAt(quarterTurn([19.4, 0, -19.4], k), 30)), // alley corners
  ...[0, 2].map((k) => spawnAt(quarterTurn([19.6, 0, 0], k))), // street ends
  ...[0, 1, 2, 3].map((k) => spawnAt(quarterTurn([12.2, ROOM_Y, -13.6], k))), // rooms
  ...[1, 3].map((k) => spawnAt(quarterTurn([15.2, ROOF_Y, -6.3], k))), // roofs
  ...[0, 2].map((k) => spawnAt(quarterTurn([2, 0, -8.5], k))), // street, beside the pads to the car
];

// --- pickups ----------------------------------------------------------------------------------------------------------
const pickups: PickupSpot[] = [];
const add = (kind: PickupKind, ...spots: Vec3T[]): void => {
  for (const pos of spots) pickups.push({ kind, pos });
};
const at = (k: number, ...p: Vec3T): Vec3T => quarterTurn(p, k);
const pair = (...p: Vec3T): Vec3T[] => [p, quarterTurn(p, 2)];

add('mega', [0, ROOF_Y, 0]);
add('armorHeavy', [0, DEEP_Y, 0]);
add('weaponRail', at(1, 14.6, ROOF_Y, -14.6), at(3, 14.6, ROOF_Y, -14.6), [-14.6, ROOF_Y, 14.6]);
add('weaponRocket', at(1, 9.4, ROOM_Y, -9.6), at(3, 9.4, ROOM_Y, -9.6), [15, ROOF_Y, -11.6]);
add('weaponShotgun', [0, 0, 3.4], [0, 0, -3.4], ...pair(9.4, ROOM_Y, -7.2));
add('weaponPlasma', ...pair(13, 0, -0.6), ...pair(15.4, 0, -18.2));
// Bots wait beside a weapon that was just taken unless another good item is close (ARCHITECTURE §9.7): the first pair serves
// the plasma guns in the alleys, the others the weapons in the rooms and on the roofs.
add('armorLight', ...pair(17.7, 0, -13), ...pair(12.2, ROOM_Y, -9.6), at(1, 13.8, ROOM_Y, -13), at(3, 13.8, ROOM_Y, -13), at(1, 10.4, ROOF_Y, -6.4), at(3, 10.4, ROOF_Y, -6.4));
add('health', ...[0, 1, 2, 3].map((k) => at(k, 5.9, ROOM_Y, -13.4)), ...pair(-1.8, 0, -14.6), ...pair(19, 0, 6.6));
for (const x of [6, 7.6, 9.2]) add('armorShard', ...pair(x, DEEP_Y + ((x - M.mouth) * -DEEP_Y) / (M.end - M.mouth), 0));
for (const z of [-2.4, -3.6]) add('armorShard', ...pair(5.95, ROOF_Y, z));
add('ammoPulse', ...pair(6, 0, -18.8), ...pair(18.6, 0, -3.4));
add('ammoShells', ...pair(6, ROOM_Y, -10.6));
add('ammoCells', ...pair(13, 0, 3.4));
add('ammoRockets', at(1, 6, ROOM_Y, -10.6), [-2.4, DEEP_Y, 2.4]);
add('ammoSlugs', at(1, 12.2, ROOF_Y, -12.6), at(3, 12.2, ROOF_Y, -12.6), [2.4, DEEP_Y, -2.4]);

// --- jump pads ----------------------------------------------------------------------------------------------------------
const spin = (d: JumpPadDef, ks: readonly number[]): JumpPadDef[] => ks.map((k) => ({ ...d, pos: quarterTurn(d.pos, k), target: quarterTurn(d.target, k) }));
const jumpPads: JumpPadDef[] = [
  ...spin({ pos: [-1.3, 0, -6.9], radius: 1.1, target: [-1.75, ROOF_Y, 0], apex: 1.1 }, [0, 2]), // street -> monorail car, low: heads stay below the track
  ...spin({ pos: [12.9, 0, -19.7], radius: 1.1, target: [12, ROOF_Y, -14.2], apex: 3.8 }, [0, 2]), // alley -> roof
];

const WARM = 0xffb066, CYAN = 0x4fc8ff, ACID = 0xdcff3a, CORAL = 0xff6a50, VIOLET = 0xb878ff, COOL = 0xbcd8ff, SODIUM = 0xffc27a;
/** Street by street: 0 north cyan, 1 east coral, 2 south white, 3 west violet; the same order for the rooms. */
const STREET_TONE = [CYAN, CORAL, COOL, VIOLET], ROOM_TONE = [WARM, 0xb8ecff, 0xffe2b0, VIOLET];
const lights: BakeLight[] = [0, 1, 2, 3].flatMap((k): BakeLight[] => [
  { pos: at(k, 3.2, 3.2, -7.1), color: WARM, intensity: 1.5, range: 6.5 }, // shop windows
  { pos: at(k, 6.8, 2.6, -3.2), color: WARM, intensity: 1.3, range: 6 },
  { pos: at(k, 0, 6.2, -12.5), color: k % 2 ? CORAL : WARM, intensity: 1.5, range: 9 }, // lantern string
  { pos: at(k, 0, 6.4, -20.2), color: ACID, intensity: 1.8, range: 9 }, // street sign over the mouth
  { pos: at(k, 3.4, 6, -14.6), color: STREET_TONE[k]!, intensity: 1.3, range: 6 },
  { pos: at(k, 20.4, 2.9, -16.2), color: SODIUM, intensity: 0.85, range: 8.5 }, // alley lamps
  { pos: at(k, 7, 3, -17.6), color: STREET_TONE[(k + 1) % 4]!, intensity: 1.3, range: 7 },
  { pos: at(k, 17.8, 3.2, -8), color: WARM, intensity: 1, range: 6 },
  { pos: at(k, 14.9, 2.8, -5.4), color: ACID, intensity: 1.2, range: 4.4 }, // stairs
  { pos: at(k, 9.2, 6.7, -7), color: ROOM_TONE[k]!, intensity: [1.7, 1.5, 1.8, 1.2][k]!, range: 8 }, // rooms
  { pos: at(k, 13.4, 6.7, -13.4), color: [CORAL, CYAN, WARM, CORAL][k]!, intensity: 1.7, range: 7 },
  { pos: at(k, 6, 6.6, -12), color: ROOM_TONE[k]!, intensity: [1, 0.9, 1.1, 0.7][k]!, range: 6 },
  { pos: at(k, 12.6, 11.6, -12.2), color: k % 2 ? STREET_TONE[k]! : CYAN, intensity: 1.3, range: 9 }, // roofs
  { pos: at(k, 20.6, 10.8, 12.6), color: k % 2 ? ACID : STREET_TONE[(k + 1) % 4]!, intensity: 1.6, range: 10 }, // billboards
]).concat([
  { pos: [1.6, -0.7, 0], color: COOL, intensity: 1, range: 6 },
  { pos: [-1.6, -0.7, 0], color: COOL, intensity: 1, range: 6 },
  { pos: [4.4, -0.8, 0], color: ACID, intensity: 0.7, range: 5.5 },
  { pos: [-4.4, -0.8, 0], color: ACID, intensity: 0.7, range: 5.5 },
  { pos: [2.6, 4.4, 0], color: COOL, intensity: 1.2, range: 7 }, // lights under the car
  { pos: [-2.6, 4.4, 0], color: COOL, intensity: 1.2, range: 7 },
  { pos: [0, 12.8, 2], color: CYAN, intensity: 1.6, range: 9 }, // fish
  { pos: [0, 12.8, -2], color: CYAN, intensity: 1.6, range: 9 },
]);

// --- navigation: tops that nobody can stand on --------------------------------------------------------------------------
const topsOf = (p: Prim): { min: Vec3T; max: Vec3T } => {
  if (p.kind === 'obb' || p.kind === 'prism') throw new Error('unexpected ' + p.kind);
  const [min, max] = p.kind === 'cylinder'
    ? [[p.base[0] - p.radius, 0, p.base[2] - p.radius], [p.base[0] + p.radius, p.base[1] + p.height, p.base[2] + p.radius]] as const : [p.min, p.max];
  return { min: [min[0] - 0.5, max[1] - 0.1, min[2] - 0.5], max: [max[0] + 0.5, max[1] + 0.2, max[2] + 0.5] };
};

/** Both flights of every house as fixed links, so that the way up never depends on where the 3 m grid puts its samples. */
const flights = [0, 1, 2, 3].flatMap((k) => ([
  [[14.9, 0, -4.2], [14.9, ROOM_Y, -11.5]], // street -> room
  [[20.4, 0, -5.7], [20.4, ROOM_Y, -13]], // alley -> landing
  [[17.6, ROOM_Y, -13], [17.6, ROOF_Y, -6.4]], // landing -> roof
] as const).flatMap(([a, b]) => {
  const from = quarterTurn(a, k), to = quarterTurn(b, k);
  return [{ from, to, kind: 'walk' as const }, { from: to, to: from, kind: 'walk' as const }];
}));

/**
 * Marked edges that the grid of nodes misses, as fixed one-way links: roof -> alley, window -> alley, balcony -> crossing in
 * every house, roof -> street where no gangway docks. The other edges find their links by themselves.
 */
const falls = ([
  [[0, 1, 2, 3], [7, ROOF_Y, -15.9], [7, 0, -18.4]],
  [[0, 1, 2, 3], [7, ROOM_Y, -15.7], [7, 0, -18.2]],
  [[0, 1, 2, 3], [3.2, ROOM_Y, -5.3], [3.2, 0, -3.2]],
  [[1, 3], [6, ROOF_Y, -5.1], [6, 0, -3]],
] as const).flatMap(([ks, a, b]) => ks.map((k) => ({ from: quarterTurn(a, k), to: quarterTurn(b, k), kind: 'drop' as const })));

export const district: MapDef = {
  id: 'district',
  name: 'RAIN DISTRICT',
  description: 'Neon block above the clouds: a deep street, four houses to fight through and roofs to drop from.',
  theme: 'district',
  bounds: { min: [-OUT, -4, -OUT], max: [OUT, SKY, OUT] },
  killY: -12,
  minimapTop: 9, // the monorail track stays out of the menu thumbnail
  prims,
  spawns,
  pickups,
  jumpPads,
  lights,
  nav: {
    spacing: 3.3,
    links: [...flights, ...falls],
    exclude: [...props.map(topsOf), { min: [-OUT, FACADE_TOP - 0.2, -OUT], max: [OUT, SKY, OUT] }],
  },
  recommendedBots: [5, 10],
};
