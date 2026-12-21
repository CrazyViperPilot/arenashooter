// SLAGWORKS (ARCHITECTURE §9.3): enclosed smelting hall, 40 x 40 m interior (x, z in [-20, 20]), roof at 12 m.
// Levels: pit -2.5, floor 0, catwalk ring 3.5, bridge 7. Layout is 180° rotationally symmetric (rotate180) except for
// the item set (mega on the bridge, rocket in the pit, rail west vs plasma east, shotgun west).
//
//   N (-z)                                            legend
//   ┌──────────────────────────────────────┐          = catwalk ring (y 3.5, 4 m deep)   # outer wall
//   │ ===================HA================ │          ~ pit (y -2.5, 15 x 12 m)           P pillar (floor to roof)
//   │ =/  P            ::         JP→   /= │          B bridge (y 7, E-W, 3 m wide)       c crates / cover
//   │ =/    c c                          == │          / ramp NW + SE (floor → catwalk)    JP jump pad
//   │ RG       ~~~~~~~~~~~~~~~~~            │          S stairs catwalk → bridge
//   │ =SSSSS B B B B  MEGA  B B B B SSSSS = │
//   │ =        ~~~~~~~RL~~~~~~~~~           │
//   │ =                                  PG │
//   │ =JP→     c c                   P  /== │
//   │ ===================LA================ │
//   └──────────────────────────────────────┘
import type { Vec3T } from '../core/types';
import type { MapDef, Prim } from './MapDef';
import { box, cylinder, ramp, rotate180, stairs } from './helpers';

// ---------------------------------------------------------------------------------------------------------------------
// Dimensions
const H = 20; // hall half extent (interior)
const WALL_T = 1; // outer wall thickness
const WALL_TOP = 12; // roof underside
const DECK_Y = 3.5; // catwalk walking height
const DECK_T = 0.4;
const DECK_IN = 16; // inner edge of the catwalk ring
const PIT_X = 7; // pit half extent x (inner face of the pit wall)
const PIT_Z = 6;
const PIT_Y = -2.5;
const PIT_WALL_T = 0.5;
const BRIDGE_Y = 7;
const BRIDGE_HALF_W = 1.5;
const BRIDGE_X = 10;
const RAIL_H = 1.1; // invisible clip height (jump apex is 0.81 m)

/** Invisible clip brush + visible rail along an edge, with gaps left open on purpose. */
function edge(axis: 'x' | 'z', fixed: number, from: number, to: number, baseY: number, inward: 1 | -1, gaps: ReadonlyArray<readonly [number, number]> = []): Prim[] {
  const out: Prim[] = [];
  const spans: Array<[number, number]> = [];
  let cur = from;
  for (const [g0, g1] of [...gaps].sort((a, b) => a[0] - b[0])) {
    if (g0 > cur) spans.push([cur, g0]);
    cur = Math.max(cur, g1);
  }
  if (cur < to) spans.push([cur, to]);
  const c0 = fixed + (inward === 1 ? 0 : -0.2);
  const c1 = fixed + (inward === 1 ? 0.2 : 0);
  const r0 = fixed + inward * 0.05 - 0.03;
  const r1 = fixed + inward * 0.05 + 0.03;
  for (const [a, b] of spans) {
    if (axis === 'x') {
      out.push(box([a, baseY, c0], [b, baseY + RAIL_H, c1], 'metal', { visible: false }));
      out.push(box([a, baseY + 1.0, r0], [b, baseY + 1.06, r1], 'trim', { collide: false }));
    } else {
      out.push(box([c0, baseY, a], [c1, baseY + RAIL_H, b], 'metal', { visible: false }));
      out.push(box([r0, baseY + 1.0, a], [r1, baseY + 1.06, b], 'trim', { collide: false }));
    }
    const n = Math.max(1, Math.round((b - a) / 4));
    for (let i = 0; i <= n; i++) {
      const t = a + ((b - a) * i) / n;
      const p0 = fixed + inward * 0.05 - 0.04;
      const p1 = fixed + inward * 0.05 + 0.04;
      if (axis === 'x') out.push(box([t - 0.04, baseY, p0], [t + 0.04, baseY + 1.0, p1], 'dark', { collide: false }));
      else out.push(box([p0, baseY, t - 0.04], [p1, baseY + 1.0, t + 0.04], 'dark', { collide: false }));
    }
  }
  return out;
}

/** Stepped clip + glowing rail along both sides of a straight stair flight (x direction), z in [-1.5, 1.5]. */
function stairSides(x0: number, x1: number, y0: number, y1: number): Prim[] {
  const out: Prim[] = [];
  const n = 6;
  const slope = (y1 - y0) / (x1 - x0);
  for (let i = 0; i < n; i++) {
    const a = x0 + ((x1 - x0) * i) / n;
    const b = x0 + ((x1 - x0) * (i + 1)) / n;
    const lo = Math.min(y0 + (a - x0) * slope, y0 + (b - x0) * slope);
    const hi = Math.max(y0 + (a - x0) * slope, y0 + (b - x0) * slope);
    for (const s of [-1, 1] as const) {
      const z0 = s === 1 ? BRIDGE_HALF_W : -BRIDGE_HALF_W - 0.1;
      const z1 = s === 1 ? BRIDGE_HALF_W + 0.1 : -BRIDGE_HALF_W;
      out.push(box([Math.min(a, b), lo, z0], [Math.max(a, b), hi + RAIL_H, z1], 'metal', { visible: false }));
      out.push(box([Math.min(a, b), hi + 1.0, z0], [Math.max(a, b), hi + 1.06, z1], 'trim', { collide: false }));
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Half of the hall (west + north features); the other half is its 180° rotation.
const half: Prim[] = [
  // Floor slabs around the pit (top at y = 0).
  box([-H, -0.5, -H], [-PIT_X - PIT_WALL_T, 0, H], 'floor'),
  box([-PIT_X - PIT_WALL_T, -0.5, -H], [PIT_X + PIT_WALL_T, 0, -PIT_Z - PIT_WALL_T], 'floor'),

  // Pit rim walls (hazard-striped, glowing top edge). The west/east walls leave the stair exits open.
  box([-PIT_X - PIT_WALL_T, -3, -PIT_Z - PIT_WALL_T], [PIT_X + PIT_WALL_T, 0, -PIT_Z], 'wall', { edgeGlow: true }),
  box([-PIT_X - PIT_WALL_T, -3, -PIT_Z], [-PIT_X, 0, -2], 'wall', { edgeGlow: true }),
  box([-PIT_X - PIT_WALL_T, -3, 2], [-PIT_X, 0, PIT_Z], 'wall', { edgeGlow: true }),
  // Hazard markings on the floor along the rim (visual only).
  box([-PIT_X - 1.4, 0, -PIT_Z - 1.4], [PIT_X + 1.4, 0.03, -PIT_Z - PIT_WALL_T], 'hazard', { collide: false }),
  box([-PIT_X - 1.4, 0, -PIT_Z - PIT_WALL_T], [-PIT_X - PIT_WALL_T, 0.03, -2], 'hazard', { collide: false }),
  box([-PIT_X - 1.4, 0, 2], [-PIT_X - PIT_WALL_T, 0.03, PIT_Z + PIT_WALL_T], 'hazard', { collide: false }),
  // Pit stairs: west flight, rising outward to the floor (rise 2.5 over 5 m = 26.6°).
  stairs([-PIT_X - PIT_WALL_T, PIT_Y, -2], [-2.5, 0, 2], '-x', 10, 'metal'),
  // Slag channel along the pit's north wall (emissive, visual only).
  box([-PIT_X + 0.3, PIT_Y, -PIT_Z + 0.2], [PIT_X - 0.3, PIT_Y + 0.04, -PIT_Z + 0.8], 'trim', { glow: 2.5, collide: false }),
  // Pit cover block (west-south of the rocket).
  box([-6, PIT_Y, 2.8], [-4.4, PIT_Y + 1.4, 4.2], 'metal', { edgeGlow: true }),

  // Catwalk decks (west column full length, north row between the columns).
  box([-H, DECK_Y - DECK_T, -H], [-DECK_IN, DECK_Y, H], 'grate'),
  box([-DECK_IN, DECK_Y - DECK_T, -H], [DECK_IN, DECK_Y, -DECK_IN], 'grate'),
  // Deck supports (under the inner edge).
  cylinder([-16.6, 0, -12], 0.35, DECK_Y - DECK_T, 'dark', { sides: 8 }),
  cylinder([-16.6, 0, 12], 0.35, DECK_Y - DECK_T, 'dark', { sides: 8 }),
  cylinder([-8, 0, -16.6], 0.35, DECK_Y - DECK_T, 'dark', { sides: 8 }),
  cylinder([8, 0, -16.6], 0.35, DECK_Y - DECK_T, 'dark', { sides: 8 }),
  // Catwalk rails + clips; gaps: bridge stairs, SW pad corner, drop gap (west); NW ramp, NE pad corner, drop gap (north).
  ...edge('z', -DECK_IN, -DECK_IN, DECK_IN, DECK_Y, -1, [[-1.6, 1.6], [13, 16], [6, 9]]),
  ...edge('x', -DECK_IN, -DECK_IN, DECK_IN, DECK_Y, -1, [[-16, -12], [13, 16], [5.5, 8.5]]),
  // Deck cover blocks (waist-high crates with glowing edge): west (±6) and north (±5.5).
  box([-18.6, DECK_Y, -6.6], [-17.4, DECK_Y + 1.4, -5.4], 'metal', { edgeGlow: true }),
  box([-18.6, DECK_Y, 5.4], [-17.4, DECK_Y + 1.4, 6.6], 'metal', { edgeGlow: true }),
  box([-6.2, DECK_Y, -18.6], [-4.8, DECK_Y + 1.4, -17.4], 'metal', { edgeGlow: true }),
  box([4.8, DECK_Y, -18.6], [6.2, DECK_Y + 1.4, -17.4], 'metal', { edgeGlow: true }),
  // Heavy-armor bay (north): hazard dais + canopy; the south bay (light armor) is the rotated copy.
  box([-3, DECK_Y, -19.5], [3, DECK_Y + 0.04, -16.8], 'hazard', { collide: false }),
  box([-4, DECK_Y + 3.2, -H], [4, DECK_Y + 3.6, -17.2], 'dark'),
  box([-3.8, DECK_Y + 3.15, -19.8], [3.8, DECK_Y + 3.2, -17.4], 'trim', { glow: 1.65, collide: false }),

  // NW ramp: floor (z = -9) up to the north catwalk (z = -16); 7 m run for 3.5 m rise (26.6°).
  ramp([-16, 0, -16], [-12, DECK_Y, -9], '-z', 'floor', { edgeGlow: true }),

  // Bridge stairs (west flight): catwalk (x = -16) up to the bridge (x = -10); rise 3.5 over 6 m (30.3°).
  stairs([-16, DECK_Y, -BRIDGE_HALF_W], [-BRIDGE_X, BRIDGE_Y, BRIDGE_HALF_W], '+x', 14, 'grate'),
  box([-11, 0, -BRIDGE_HALF_W], [-BRIDGE_X, DECK_Y, BRIDGE_HALF_W], 'dark'), // support under the high end
  ...stairSides(-16, -BRIDGE_X, DECK_Y, BRIDGE_Y),

  // Floor cover: pillars (r 0.8) at (-9, -9) and (9, -9); shield wall north of the pit; crate cluster in the west.
  cylinder([-9, 0, -9], 0.8, WALL_TOP, 'dark', { sides: 10 }),
  cylinder([9, 0, -9], 0.8, WALL_TOP, 'dark', { sides: 10 }),
  cylinder([-9, 1.2, -9], 0.9, 0.15, 'trim', { sides: 10, glow: 0.34, collide: false }),
  cylinder([9, 1.2, -9], 0.9, 0.15, 'trim', { sides: 10, glow: 0.34, collide: false }),
  cylinder([-9, 9, -9], 0.9, 0.15, 'trim', { sides: 10, glow: 0.34, collide: false }),
  cylinder([9, 9, -9], 0.9, 0.15, 'trim', { sides: 10, glow: 0.34, collide: false }),
  box([-5, 0, -9.3], [-2, 1.4, -8.7], 'metal', { edgeGlow: true }),
  box([-15.5, 0, 3], [-13.5, 1.4, 5], 'metal', { edgeGlow: true }),
  box([-12, 0, 6.2], [-10, 1.4, 8.2], 'dark', { edgeGlow: true }),
  box([-10.7, 0, 2.6], [-9.3, 1.4, 3.9], 'metal', { edgeGlow: true }),

  // Outer wall ribs along the north and west walls (every 8 m). Visual only (T5.4 soak: the rib at 16 m pinned strafing bots against
  // the outer wall of the catwalk, 5 stuck events in 30 min; 0.4 m of rib is not worth a collider).
  ...[-16, -8, 0, 8, 16].flatMap((t) => [
    box([t - 0.3, 0, -H], [t + 0.3, WALL_TOP, -H + 0.4], 'dark', { collide: false }),
    box([-H, 0, t - 0.3], [-H + 0.4, WALL_TOP, t + 0.3], 'dark', { collide: false }),
  ]),
  // Emissive wall bands.
  box([-H, 9, -H + 0.4], [H, 9.3, -H + 0.45], 'trim', { glow: 0.34, collide: false }),
  box([-H + 0.4, 9, -H], [-H + 0.45, 9.3, H], 'trim', { glow: 0.34, collide: false }),
  // Recessed banks with dark housings and a break between each pair.
  ...[-15, -6, 0, 6, 15].flatMap(t => [
    box([t - 2.05, 11.82, -12.56], [t + 2.05, 12, -11.44], 'dark', { collide: false }),
    ...[-12.26, -11.74].map(z => box([t - 1.8, 11.78, z - 0.12], [t + 1.8, 11.82, z + 0.12], 'accent', { glow: 1.5, collide: false })),
  ]),
  ...[-6, 0, 6].map(z => box([-12.2, 11.82, z - 1.9], [-11.8, 11.91, z + 1.9], 'accent', { collide: false })),
  box([-18, 2.96, -0.2], [-16.4, 3.1, 0.2], 'trim', { glow: 2, collide: false }),
  box([-0.2, 2.96, -19], [0.2, 3.1, -17], 'trim', { glow: 2, collide: false }),
  box([-7.8, 11.85, -0.3], [-6.2, 12, 0.3], 'accent', { glow: 2, collide: false }),
];

const bridgeAndShell: Prim[] = [
  // Pit floor (stairs rest on it) and the bridge slab over it.
  box([-PIT_X - PIT_WALL_T, PIT_Y - 0.5, -PIT_Z], [PIT_X + PIT_WALL_T, PIT_Y, PIT_Z], 'floor'),
  box([-BRIDGE_X, BRIDGE_Y - 1, -BRIDGE_HALF_W], [BRIDGE_X, BRIDGE_Y, BRIDGE_HALF_W], 'grate'),
  box([-BRIDGE_X, BRIDGE_Y - 1.02, -0.2], [BRIDGE_X, BRIDGE_Y - 1, 0.2], 'accent', { glow: 0.65, collide: false }),
  // Bridge side clips + rails with two drop gaps per side (over the pit, away from the mega).
  ...edge('x', -BRIDGE_HALF_W - 0.0, -BRIDGE_X, BRIDGE_X, BRIDGE_Y, 1, [[-6.5, -4], [4, 6.5]]),
  ...edge('x', BRIDGE_HALF_W, -BRIDGE_X, BRIDGE_X, BRIDGE_Y, -1, [[-6.5, -4], [4, 6.5]]),
  // Outer walls (inner face at ±20) and roof.
  box([-H - WALL_T, -0.5, -H - WALL_T], [H + WALL_T, WALL_TOP, -H], 'wall'),
  box([-H - WALL_T, -0.5, H], [H + WALL_T, WALL_TOP, H + WALL_T], 'wall'),
  box([-H - WALL_T, -0.5, -H], [-H, WALL_TOP, H], 'wall'),
  box([H, -0.5, -H], [H + WALL_T, WALL_TOP, H], 'wall'),
  box([-H - WALL_T, WALL_TOP, -H - WALL_T], [H + WALL_T, WALL_TOP + 0.5, H + WALL_T], 'dark'),
];

// Rotated halves: south + east features, ribs, rails, pit east stairs, SE ramp, east bridge stairs...
const rotated = rotate180(half);

const prims: Prim[] = [...half, ...rotated, ...bridgeAndShell];

/** Yaw (degrees) that faces the arena centre from (x, z). forward(θ) = (−sin θ, −cos θ). */
const faceCentre = (x: number, z: number): number => Math.round((Math.atan2(x, z) * 180) / Math.PI);
/** Spawn facing the arena centre, or `yawOffset` degrees further (to keep a pillar out of the first view). */
const spawn = (x: number, y: number, z: number, yawOffset = 0): { pos: Vec3T; yawDeg: number } => ({
  pos: [x, y, z],
  yawDeg: faceCentre(x, z) + yawOffset,
});
const rot = (v: Vec3T): Vec3T => [-v[0], v[1], -v[2]];
const withRot = <T extends { pos: Vec3T }>(items: T[]): T[] => [...items, ...items.map((i) => ({ ...i, pos: rot(i.pos) }))];

const stairY = (x: number): number => DECK_Y + ((x + 16) * (BRIDGE_Y - DECK_Y)) / 6; // west bridge flight surface

export const foundry: MapDef = {
  id: 'foundry',
  name: 'SLAGWORKS',
  description: 'Smelting hall: a slag pit under a high bridge, a catwalk ring, ramps and jump pads.',
  theme: 'foundry',
  bounds: { min: [-21, -3.5, -21], max: [21, 13, 21] },
  killY: -8,
  prims,
  spawns: [
    [-18, 0, -10], // floor, under the west catwalk
    [-9.5, 0, -15, 23], // floor, in front of the north catwalk support (M3 review: at -8/-18 under the deck the support
    //                     column filled the first view); turned 23° east so the (-9, -9) pillar is not dead ahead
    [-2, 0, -11.5], // floor, north of the pit
    [-18, DECK_Y, -13], // west catwalk, beside the NW ramp
    [8, DECK_Y, -18], // north catwalk
  ].flatMap(([x, y, z, off]) => [spawn(x!, y!, z!, off), spawn(-x!, y!, -z!, off)]),
  pickups: [
    // Power items
    { kind: 'mega', pos: [0, BRIDGE_Y, 0] },
    { kind: 'weaponRocket', pos: [0, PIT_Y, 0] },
    { kind: 'armorHeavy', pos: [0, DECK_Y, -18] },
    { kind: 'armorLight', pos: [0, DECK_Y, 18] },
    // Weapons
    { kind: 'weaponRail', pos: [-18, DECK_Y, 10] },
    { kind: 'weaponPlasma', pos: [18, DECK_Y, -10] },
    { kind: 'weaponShotgun', pos: [-12.5, 0, 5] },
    // Spawn-side weapons (T5.2, rotated pairs): a power weapon 4-8 m from every spawn, so a fresh spawn is armed within
    // ~2 s (bots live 6-15 s; with only the four central weapons they held a power weapon ~5 % of their life).
    ...withRot([
      { kind: 'weaponShotgun' as const, pos: [-16.5, 0, -16] as Vec3T }, // floor corner
      { kind: 'weaponRocket' as const, pos: [-4, 0, -18.5] as Vec3T }, // under the north catwalk
      { kind: 'weaponPlasma' as const, pos: [4, 0, -13.5] as Vec3T }, // floor, north of the pit
      { kind: 'weaponShotgun' as const, pos: [-19.5, DECK_Y, -18.5] as Vec3T }, // catwalk corner
      { kind: 'weaponRail' as const, pos: [14.5, DECK_Y, -19.5] as Vec3T }, // north catwalk
    ]),
    // Health (pairs): floor junctions, catwalk ramp tops, pit
    ...withRot([
      { kind: 'health' as const, pos: [-12, 0, -4] as Vec3T },
      { kind: 'health' as const, pos: [-14, DECK_Y, -18.5] as Vec3T },
      { kind: 'health' as const, pos: [-5.5, PIT_Y, -4.5] as Vec3T },
    ]),
    // Armor shard trails: both bridge stairs, catwalks toward the armor bays
    ...withRot([
      { kind: 'armorShard' as const, pos: [-14.5, stairY(-14.5), 0] as Vec3T },
      { kind: 'armorShard' as const, pos: [-13, stairY(-13), 0] as Vec3T },
      { kind: 'armorShard' as const, pos: [-11.5, stairY(-11.5), 0] as Vec3T },
      { kind: 'armorShard' as const, pos: [-11.5, DECK_Y, -18.5] as Vec3T },
      { kind: 'armorShard' as const, pos: [-9.5, DECK_Y, -18.5] as Vec3T },
      { kind: 'armorShard' as const, pos: [-7.5, DECK_Y, -18.5] as Vec3T },
    ]),
    // Ammo: next to its weapon plus one extra elsewhere
    ...withRot([
      { kind: 'ammoPulse' as const, pos: [-5.5, 0, -14.5] as Vec3T },
      { kind: 'ammoShells' as const, pos: [-14.5, 0, 6.5] as Vec3T },
    ]),
    { kind: 'ammoRockets', pos: [1.8, PIT_Y, -1.8] },
    { kind: 'ammoRockets', pos: [10, 0, -14.5] },
    { kind: 'ammoCells', pos: [18, DECK_Y, -12.8] },
    { kind: 'ammoCells', pos: [1.8, PIT_Y, -4.5] },
    { kind: 'ammoSlugs', pos: [-18, DECK_Y, 12.8] },
    { kind: 'ammoSlugs', pos: [7, BRIDGE_Y, 0] },
  ],
  jumpPads: [
    { pos: [-3, PIT_Y, -4], radius: 1.2, target: [-3, BRIDGE_Y, 0], apex: 3 }, // pit → bridge
    { pos: [3, PIT_Y, 4], radius: 1.2, target: [3, BRIDGE_Y, 0], apex: 3 }, // pit → bridge
    { pos: [12, 0, -12], radius: 1.2, target: [17.5, DECK_Y, -17.5], apex: 2.5 }, // floor → NE catwalk corner
    { pos: [-12, 0, 12], radius: 1.2, target: [-17.5, DECK_Y, 17.5], apex: 2.5 }, // floor → SW catwalk corner
  ],
  lights: [
    // Skylight bands
    { pos: [-12, 11.5, -6], color: 0xb1d6ff, intensity: 2.6, range: 17 },
    { pos: [12, 11.5, 6], color: 0xb1d6ff, intensity: 2.6, range: 17 },
    { pos: [0, 11.5, -12], color: 0xc8deff, intensity: 1.8, range: 17 },
    { pos: [0, 11.5, 12], color: 0xc8deff, intensity: 1.8, range: 17 },
    { pos: [-7, 11.4, 0], color: 0x9bcfff, intensity: 1.8, range: 9 },
    { pos: [7, 11.4, 0], color: 0x9bcfff, intensity: 1.8, range: 9 },
    // Continuous hot channels: overlapping pools along the rim.
    ...[-5.45, 5.45].flatMap(z => [-5, -2.5, 0, 2.5, 5].map(x => ({
      pos: [x, -1.84, z] as Vec3T, color: 0xff580e, intensity: 3, range: 5.8,
    }))),
    // Armor bays and power spots
    { pos: [0, 6.2, -18], color: 0xff8a1f, intensity: 1.0, range: 9 },
    { pos: [0, 6.2, 18], color: 0xff8a1f, intensity: 1.0, range: 9 },
    { pos: [0, 5.5, 0], color: 0xb7d4e8, intensity: 1.0, range: 10 },
    { pos: [-18, 5, 10], color: 0xffd27a, intensity: 0.8, range: 8 },
    { pos: [18, 5, -10], color: 0xffd27a, intensity: 0.8, range: 8 },
    // Floor corners and under-catwalk corridors
    { pos: [-17, 2.6, 0], color: 0xff8a1f, intensity: 1.6, range: 6 },
    { pos: [17, 2.6, 0], color: 0xff8a1f, intensity: 1.6, range: 6 },
    { pos: [0, 2.6, -18], color: 0xff8a1f, intensity: 1.6, range: 6 },
    { pos: [0, 2.6, 18], color: 0xff8a1f, intensity: 1.6, range: 6 },
    { pos: [-12, 1.8, 6], color: 0xffb060, intensity: 0.6, range: 6 },
    { pos: [12, 1.8, -6], color: 0xffb060, intensity: 0.6, range: 6 },
  ],
  nav: {
    // T5.1: the converged auto-spacing (2.0 -> 2.49 -> 2.65 gave 600 / 437 / 416 nodes); fixing it skips two full rebuilds at load.
    spacing: 2.6503865661474344,
    exclude: [
      // Crate, cover-block and canopy tops (and the roof top) are not reachable; boxes are padded by 0.5 m in x/z.
      ...(
        [
          [-15.5, 1.4, 3, -13.5, 5], [-12, 1.4, 6.2, -10, 8.2], [-10.7, 1.4, 2.6, -9.3, 3.9], [-5, 1.4, -9.3, -2, -8.7],
          [-6, PIT_Y + 1.4, 2.8, -4.4, 4.2], [-4, DECK_Y + 3.6, -20, 4, -17.2],
          [-18.6, DECK_Y + 1.4, -6.6, -17.4, -5.4], [-18.6, DECK_Y + 1.4, 5.4, -17.4, 6.6],
          [-6.2, DECK_Y + 1.4, -18.6, -4.8, -17.4], [4.8, DECK_Y + 1.4, -18.6, 6.2, -17.4],
        ] as const
      ).flatMap(([x0, y, z0, x1, z1]) =>
        [
          { min: [x0, y - 0.1, z0] as Vec3T, max: [x1, y + 0.2, z1] as Vec3T },
          { min: [-x1, y - 0.1, -z1] as Vec3T, max: [-x0, y + 0.2, -z0] as Vec3T },
        ].map((b) => ({ min: [b.min[0] - 0.5, b.min[1], b.min[2] - 0.5] as Vec3T, max: [b.max[0] + 0.5, b.max[1], b.max[2] + 0.5] as Vec3T })),
      ),
      { min: [-21, 12.4, -21], max: [21, 12.6, 21] },
    ],
  },
  recommendedBots: [3, 6],
};
