// Arena 2 - CRYO REACTOR (ARCHITECTURE §9.4). Original layout: an octagonal reactor hall around a central core.
// Levels: coolant trench -1.5, ground ring 0, mid-ring balcony 4, core cap 8. +x east, -z north.
// The balcony ramps, support pillars and railings are authored once for the east side and rotated 90 degrees
// three times (a pinwheel: each quadrant gets exactly one ground-to-balcony ramp).
import type { Vec3T } from '../core/types';
import type { BakeLight, JumpPadDef, MapDef, PickupSpot, Prim, RampDir, SpawnDef } from './MapDef';
import { box, cylinder, obb, ramp, rotate180 } from './helpers';

const ROOF = 16; // underside of the roof slab
const WALL_T = 0.5;
const DECK_Y = 4; // mid-ring top surface
const DECK_IN = 16.5; // |x| or |z| of the deck's inner edge
const CAP_Y = 8; // core cap top surface
const TRENCH_Y = -1.5;
const TRENCH_HALF = 9; // trench is the square |x|,|z| <= 9 (the core stands in it)

// ---- rotation helpers (90 degrees about the vertical axis: (x, z) -> (-z, x); east -> south -> west -> north) -------
const UP90: Record<RampDir, RampDir> = { '+x': '+z', '+z': '-x', '-x': '-z', '-z': '+x' };

function rotPt(p: Vec3T, k: number): Vec3T {
  let x = p[0];
  let z = p[2];
  for (let i = 0; i < k; i++) [x, z] = [-z, x];
  return [x, p[1], z];
}

function rot90(p: Prim): Prim {
  const pt = (v: Vec3T): Vec3T => [-v[2], v[1], v[0]];
  switch (p.kind) {
    case 'box':
    case 'ramp':
    case 'stairs': {
      const a = pt(p.min);
      const b = pt(p.max);
      const min: Vec3T = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])];
      const max: Vec3T = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])];
      return p.kind === 'box' ? { ...p, min, max } : { ...p, min, max, up: UP90[p.up] };
    }
    case 'cylinder':
      return { ...p, base: pt(p.base) };
    case 'obb':
      return { ...p, center: pt(p.center), yawDeg: p.yawDeg - 90 };
  }
}

function rotN(prims: readonly Prim[], k: number): Prim[] {
  let cur: Prim[] = prims.slice();
  for (let i = 0; i < k; i++) cur = cur.map(rot90);
  return cur;
}

/** Four copies of the east-side prims: east, south, west, north. */
const fourSides = (east: readonly Prim[]): Prim[] => [0, 1, 2, 3].flatMap((k) => rotN(east, k));

/** Yaw (degrees) that makes a spawn at (x, z) face the arena centre. Forward = (-sin yaw, -cos yaw). */
const faceCentre = (x: number, z: number): number => Math.round((Math.atan2(x, z) * 180) / Math.PI);

// ---- shell -----------------------------------------------------------------------------------------------------------
const shell: Prim[] = [
  // Trench floor slab (grate) under everything, then the ground bands with a 18 x 18 m hole for the trench.
  box([-22, -3, -22], [22, TRENCH_Y, 22], 'grate'),
  box([-22, TRENCH_Y, -22], [22, 0, -TRENCH_HALF], 'floor'),
  box([-22, TRENCH_Y, TRENCH_HALF], [22, 0, 22], 'floor'),
  box([-22, TRENCH_Y, -TRENCH_HALF], [-TRENCH_HALF, 0, TRENCH_HALF], 'floor'),
  box([TRENCH_HALF, TRENCH_Y, -TRENCH_HALF], [22, 0, TRENCH_HALF], 'floor'),
  // Octagonal outer wall: four straight walls and four 45 degree corner walls (line |x| + |z| = 36.5).
  box([-22, TRENCH_Y, -22], [22, ROOF, -22 + WALL_T], 'wall'),
  box([-22, TRENCH_Y, 22 - WALL_T], [22, ROOF, 22], 'wall'),
  box([-22, TRENCH_Y, -22 + WALL_T], [-22 + WALL_T, ROOF, 22 - WALL_T], 'wall'),
  box([22 - WALL_T, TRENCH_Y, -22 + WALL_T], [22, ROOF, 22 - WALL_T], 'wall'),
  obb([18.25, 7.25, 18.25], [4.75, 8.75, 0.25], 45, 'wall'),
  obb([-18.25, 7.25, -18.25], [4.75, 8.75, 0.25], 45, 'wall'),
  obb([18.25, 7.25, -18.25], [4.75, 8.75, 0.25], -45, 'wall'),
  obb([-18.25, 7.25, 18.25], [4.75, 8.75, 0.25], -45, 'wall'),
  // Roof with two emissive ring lights.
  box([-22, ROOF, -22], [22, ROOF + 0.5, 22], 'dark'),
  box([-14.3, ROOF - 0.12, -14.3], [14.3, ROOF, -13.7], 'trim', { collide: false }),
  box([-14.3, ROOF - 0.12, 13.7], [14.3, ROOF, 14.3], 'trim', { collide: false }),
  box([-14.3, ROOF - 0.12, -13.7], [-13.7, ROOF, 13.7], 'trim', { collide: false }),
  box([13.7, ROOF - 0.12, -13.7], [14.3, ROOF, 13.7], 'trim', { collide: false }),
  box([-7.3, ROOF - 0.12, -7.3], [7.3, ROOF, -6.7], 'trim', { collide: false }),
  box([-7.3, ROOF - 0.12, 6.7], [7.3, ROOF, 7.3], 'trim', { collide: false }),
  box([-7.3, ROOF - 0.12, -6.7], [-6.7, ROOF, 6.7], 'trim', { collide: false }),
  box([6.7, ROOF - 0.12, -6.7], [7.3, ROOF, 6.7], 'trim', { collide: false }),
  // Wall glow bands (straight walls only; the corner walls are plain).
  box([-15, 1.1, -22 + WALL_T], [15, 1.25, -22 + WALL_T + 0.05], 'trim', { glow: 0.42, collide: false }),
  box([-15, 1.1, 22 - WALL_T - 0.05], [15, 1.25, 22 - WALL_T], 'trim', { glow: 0.42, collide: false }),
  box([-22 + WALL_T, 1.1, -15], [-22 + WALL_T + 0.05, 1.25, 15], 'trim', { glow: 0.42, collide: false }),
  box([22 - WALL_T - 0.05, 1.1, -15], [22 - WALL_T, 1.25, 15], 'trim', { glow: 0.42, collide: false }),
  box([-15, 8.1, -22 + WALL_T], [15, 8.25, -22 + WALL_T + 0.05], 'trim', { glow: 0.42, collide: false }),
  box([-15, 8.1, 22 - WALL_T - 0.05], [15, 8.25, 22 - WALL_T], 'trim', { glow: 0.42, collide: false }),
  box([-22 + WALL_T, 8.1, -15], [-22 + WALL_T + 0.05, 8.25, 15], 'trim', { glow: 0.42, collide: false }),
  box([22 - WALL_T - 0.05, 8.1, -15], [22 - WALL_T, 8.25, 15], 'trim', { glow: 0.42, collide: false }),
  // Glowing trench rim (sits on the ground, just outside the drop).
  box([-TRENCH_HALF - 0.25, 0, -TRENCH_HALF - 0.25], [TRENCH_HALF + 0.25, 0.04, -TRENCH_HALF], 'trim', { collide: false }),
  box([-TRENCH_HALF - 0.25, 0, TRENCH_HALF], [TRENCH_HALF + 0.25, 0.04, TRENCH_HALF + 0.25], 'trim', { collide: false }),
  box([-TRENCH_HALF - 0.25, 0, -TRENCH_HALF], [-TRENCH_HALF, 0.04, TRENCH_HALF], 'trim', { collide: false }),
  box([TRENCH_HALF, 0, -TRENCH_HALF], [TRENCH_HALF + 0.25, 0.04, TRENCH_HALF], 'trim', { collide: false }),
];

// ---- reactor core: column, cap, pulsing bands ------------------------------------------------------------------------
const core: Prim[] = [
  cylinder([0, TRENCH_Y, 0], 4.5, CAP_Y - 0.5 - TRENCH_Y, 'metal', { sides: 24, uvScale: 4 }),
  cylinder([0, CAP_Y - 0.5, 0], 6, 0.5, 'floor', { sides: 24 }),
  cylinder([0, CAP_Y - 0.45, 0], 6.06, 0.12, 'trim', { sides: 24, glow: 2.4, collide: false }), // glowing cap rim
  cylinder([0, -0.9, 0], 4.58, 0.16, 'trim', { sides: 24, glow: 2.4, collide: false }),
  cylinder([0, 1.2, 0], 4.58, 0.16, 'trim', { sides: 24, glow: 2.4, collide: false }),
  cylinder([0, 3.3, 0], 4.58, 0.16, 'trim', { sides: 24, glow: 2.4, collide: false }),
  cylinder([0, 5.4, 0], 4.58, 0.16, 'trim', { sides: 24, glow: 2.4, collide: false }),
  cylinder([0, 7.0, 0], 4.58, 0.16, 'trim', { sides: 24, glow: 2.4, collide: false }),
  // Bridge-ramps from the north / south balcony to the cap (about 20 degrees). The north one is rotated for the south.
  ramp([-1.75, DECK_Y, -DECK_IN], [1.75, CAP_Y, -5.5], '+z', 'metal'),
];
const coreAll: Prim[] = [...core, ...rotate180([core[core.length - 1]!])];

// ---- balcony (east side authored, rotated to all four sides) ---------------------------------------------------------
const eastSide: Prim[] = [
  // Deck strip + corner square (the strip sits between the corner squares).
  box([DECK_IN, DECK_Y - 0.5, -DECK_IN], [21.5, DECK_Y, DECK_IN], 'floor'),
  box([DECK_IN, DECK_Y - 0.5, DECK_IN], [21.5, DECK_Y, 21.5], 'floor'),
  // Glowing fascia on the front face of the deck.
  box([DECK_IN - 0.05, DECK_Y - 0.45, -DECK_IN], [DECK_IN, DECK_Y - 0.3, DECK_IN], 'trim', { glow: 0.42, collide: false }),
  box([DECK_IN - 0.05, DECK_Y - 0.28, -DECK_IN], [DECK_IN, DECK_Y - 0.2, DECK_IN], 'trim', { glow: 0.42, collide: false }),
  // Paired amber warning lamps mark the ramp mouth. Cool work bays on the outer wall.
  ...[9.55, 14.2].map(z => box([DECK_IN - 0.11, 3.55, z], [DECK_IN, 4.08, z + 0.25], 'accent', { collide: false })),
  ...[-10, 0, 10].flatMap(z => [
    box([21.22, 5.5, z - 0.35], [21.5, 11.5, z + 0.35], 'dark', { collide: false }),
    box([21.17, 6.1, z - 0.12], [21.22, 10.9, z + 0.12], 'trim', { glow: 1.7, collide: false }),
  ]),
  // Ground-to-deck ramp near this side's south end (4 m wide, 28 degrees).
  ramp([9.5, 0, 10], [DECK_IN, DECK_Y, 14], '+x', 'floor'),
  // Pillars under the front edge.
  ...[-13, -6.5, 0, 6.5].map((z) => cylinder([DECK_IN - 0.4, 0, z], 0.4, DECK_Y - 0.5, 'dark')),
  // Railing: invisible clip brush plus thin glowing bars; open where ramps, pads and the bridge connect.
  box([DECK_IN, DECK_Y, -14], [DECK_IN + 0.3, DECK_Y + 1.1, -2.5], 'metal', { visible: false }),
  box([DECK_IN, DECK_Y + 1.0, -14], [DECK_IN + 0.06, DECK_Y + 1.06, -2.5], 'trim', { collide: false }),
  box([DECK_IN, DECK_Y + 0.5, -14], [DECK_IN + 0.06, DECK_Y + 0.54, -2.5], 'trim', { glow: 0.42, collide: false }),
  // A crate against the outer wall as deck cover.
  box([20, DECK_Y, -11], [21.5, DECK_Y + 1.2, -9.5], 'metal'),
];

// ---- ground ring -----------------------------------------------------------------------------------------------------
const ground: Prim[] = [
  // Coolant tanks framing the E / W jump pads.
  ...[
    [13.5, -5.5],
    [13.5, 5.5],
    [-13.5, -5.5],
    [-13.5, 5.5],
  ].map(([x, z]) => cylinder([x!, 0, z!], 1, 3, 'metal')),
  ...[
    [13.5, -5.5],
    [13.5, 5.5],
    [-13.5, -5.5],
    [-13.5, 5.5],
  ].map(([x, z]) => cylinder([x!, 2.4, z!], 1.04, 0.14, 'trim', { glow: 0.42, collide: false })),
];

// ---- trench ----------------------------------------------------------------------------------------------------------
const trenchNE: Prim = ramp([6.2, TRENCH_Y, -TRENCH_HALF], [TRENCH_HALF, 0, -5.5], '+x', 'floor');
const trench: Prim[] = [trenchNE, ...rotate180([trenchNE])];

const prims: Prim[] = [...shell, ...coreAll, ...fourSides(eastSide), ...ground, ...trench];

// ---- spawns ----------------------------------------------------------------------------------------------------------
const spawnAt = (p: Vec3T): SpawnDef => ({ pos: p, yawDeg: faceCentre(p[0], p[2]) });
const spawns: SpawnDef[] = [
  // Ground ring (pinwheel, one per quadrant), balcony (one per side), two under the balcony.
  ...[0, 1, 2, 3].map((k) => spawnAt(rotPt([15, 0, -8.8], k))),
  ...[0, 1, 2, 3].map((k) => spawnAt(rotPt([19.5, DECK_Y, -15], k))),
  spawnAt([19.5, 0, 3]),
  spawnAt([-19.5, 0, -3]),
];

// ---- pickups ---------------------------------------------------------------------------------------------------------
const bridgeY = (z: number): number => DECK_Y + ((CAP_Y - DECK_Y) * (z + DECK_IN)) / (-5.5 + DECK_IN);
const shardZ = [-14.5, -12.5, -10.5, -8.5];
const pickups: PickupSpot[] = [
  { kind: 'mega', pos: [0, CAP_Y, 0] },
  { kind: 'armorHeavy', pos: [-6.75, TRENCH_Y, 0] },
  { kind: 'weaponShotgun', pos: [6.75, TRENCH_Y, 0] },
  { kind: 'weaponRocket', pos: [-2.5, 0, 14.2] },
  { kind: 'weaponPlasma', pos: [19, DECK_Y, -5] },
  { kind: 'weaponRail', pos: [10, DECK_Y, -19.2] },
  // Spawn-side weapons (T5.2): a power weapon 4-8 m from nearly every spawn (spawn 4 already has plasma and rail ~10 m
  // away), so a fresh spawn is armed within ~2 s.
  { kind: 'weaponShotgun', pos: [9.5, 0, -13] },
  { kind: 'weaponPlasma', pos: [10, 0, 21] },
  { kind: 'weaponShotgun', pos: [-15.5, 0, 15.5] },
  { kind: 'weaponRail', pos: [-12.5, 0, -9.5] },
  { kind: 'weaponRocket', pos: [20.5, DECK_Y, 15] },
  { kind: 'weaponShotgun', pos: [-15, DECK_Y, 20.5] },
  { kind: 'weaponRail', pos: [-20, DECK_Y, -15.5] },
  { kind: 'weaponRocket', pos: [21, 0, -3] },
  { kind: 'weaponPlasma', pos: [-21, 0, 3] },
  { kind: 'armorLight', pos: [17.5, DECK_Y, -17.5] },
  { kind: 'armorLight', pos: [-17.5, DECK_Y, 17.5] },
  // Health, two per level.
  { kind: 'health', pos: [-4, 0, -12] },
  { kind: 'health', pos: [4, 0, 12] },
  { kind: 'health', pos: [19, DECK_Y, 2] },
  { kind: 'health', pos: [-19, DECK_Y, -2] },
  { kind: 'health', pos: [0, TRENCH_Y, -6.75] },
  { kind: 'health', pos: [0, TRENCH_Y, 6.75] },
  // Shard trails up both bridge-ramps.
  ...shardZ.map((z): PickupSpot => ({ kind: 'armorShard', pos: [0, bridgeY(z), z] })),
  ...shardZ.map((z): PickupSpot => ({ kind: 'armorShard', pos: [0, bridgeY(z), -z] })),
  // Ammo next to its weapon, plus one extra elsewhere.
  { kind: 'ammoPulse', pos: [11, 0, -3.5] },
  { kind: 'ammoPulse', pos: [-11, 0, 3.5] },
  { kind: 'ammoPulse', pos: [19, DECK_Y, 11] },
  { kind: 'ammoPulse', pos: [-19, DECK_Y, -11] },
  { kind: 'ammoShells', pos: [6.75, TRENCH_Y, 3.2] },
  { kind: 'ammoShells', pos: [-6, DECK_Y, -19.3] },
  { kind: 'ammoCells', pos: [19, DECK_Y, -8] },
  { kind: 'ammoCells', pos: [-19.5, 0, 8] },
  { kind: 'ammoSlugs', pos: [12.8, DECK_Y, -19.3] },
  { kind: 'ammoSlugs', pos: [0, CAP_Y, -3.2] },
  { kind: 'ammoRockets', pos: [-5.5, 0, 14.2] },
  { kind: 'ammoRockets', pos: [0, CAP_Y, 3.2] },
];

// ---- jump pads -------------------------------------------------------------------------------------------------------
const jumpPads: JumpPadDef[] = [
  { pos: [13, 0, 0], radius: 1.2, target: [3.5, CAP_Y, 0], apex: 1.5 }, // ground east -> core cap
  { pos: [-13, 0, 0], radius: 1.2, target: [-3.5, CAP_Y, 0], apex: 1.5 }, // ground west -> core cap
  { pos: [-6.5, TRENCH_Y, -6.5], radius: 1.2, target: [-18.5, DECK_Y, -6], apex: 1.5 }, // trench NW -> west balcony
  { pos: [6.5, TRENCH_Y, 6.5], radius: 1.2, target: [18.5, DECK_Y, 6], apex: 1.5 }, // trench SE -> east balcony
];

// ---- baked lights (M4) -----------------------------------------------------------------------------------------------
const CYAN = 0x10ceff;
const ICE = 0x9fdcff;
const lights: BakeLight[] = [
  ...[0, 1, 2, 3].flatMap(k => [
    { pos: rotPt([16, 4.35, 12], k), color: 0xff9c35, intensity: 1.9, range: 4 },
    ...[-10, 10].map(z => ({ pos: rotPt([20, 8, z], k), color: ICE, intensity: 2.1, range: 6 })),
  ]),
  // The opaque core blocks a centre light. Sample the luminous rings just outside its shell.
  ...Array.from({ length: 8 }, (_, i) => {
    const angle = i * Math.PI / 4;
    return { pos: [5.15 * Math.cos(angle), 1.3, 5.15 * Math.sin(angle)] as Vec3T, color: 0x00dfff, intensity: 2.5, range: 9 };
  }),
  { pos: [0, 9.5, 0], color: ICE, intensity: 1.0, range: 12 },
  { pos: [0, -0.8, -7], color: CYAN, intensity: 0.8, range: 7 },
  { pos: [0, -0.8, 7], color: CYAN, intensity: 0.8, range: 7 },
  { pos: [-7, -0.8, 0], color: CYAN, intensity: 0.8, range: 7 },
  { pos: [7, -0.8, 0], color: CYAN, intensity: 0.8, range: 7 },
  { pos: [14, 14.5, 0], color: ICE, intensity: 2.1, range: 18 },
  { pos: [-14, 14.5, 0], color: ICE, intensity: 2.1, range: 18 },
  { pos: [0, 14.5, 14], color: ICE, intensity: 2.1, range: 18 },
  { pos: [0, 14.5, -14], color: ICE, intensity: 2.1, range: 18 },
  { pos: [19, 6.5, 0], color: 0xaccbff, intensity: 1.5, range: 8 },
  { pos: [-19, 6.5, 0], color: 0xaccbff, intensity: 1.5, range: 8 },
  { pos: [0, 6.5, 19], color: 0xaccbff, intensity: 1.5, range: 8 },
  { pos: [0, 6.5, -19], color: 0xaccbff, intensity: 1.5, range: 8 },
  { pos: [13, 0.6, 0], color: 0x60ffbf, intensity: 1.1, range: 4 },
  { pos: [-13, 0.6, 0], color: 0x60ffbf, intensity: 1.1, range: 4 },
];

export const reactor: MapDef = {
  id: 'reactor',
  name: 'CRYO REACTOR',
  description: 'Octagonal reactor hall: a coolant trench around a glowing core, a balcony ring and a core cap reached by bridge-ramps or jump pads.',
  theme: 'reactor',
  bounds: { min: [-22, -3, -22], max: [22, 17, 22] },
  killY: -8,
  prims,
  spawns,
  pickups,
  jumpPads,
  lights,
  // T5.1: converged auto-spacing (2.0 gave 759 nodes, 2.80 gives 394): fixing it skips one full nav rebuild at load.
  nav: { spacing: 2.8030595529069404 },
  recommendedBots: [3, 5],
};
