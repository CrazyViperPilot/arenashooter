// VOID SPIRE (ARCHITECTURE §9.5): floating platforms in open space, no outer walls, falling is the main hazard.
// Compass: east = +x, south = +z (north = -z). Layout (top view, y = height of the walkable top):
//   4 corner islands 14 x 14 (y 0), 4 landings 7 x 7 (y 0, mega S / heavy N / plasma E / shotgun W),
//   8 bridges 3.2 m wide, 4 mid decks (y 3, ramp up from each island, jump pad to the spire),
//   central spire 10 x 10 (y 6, rocket launcher), rail perch 5 x 5 (y 11, two pads from the spire).
// No clip brushes anywhere: every walkable edge that faces the void is open on purpose.
import type { PickupKind, Vec3T } from '../core/types';
import type { BakeLight, JumpPadDef, MapDef, PickupSpot, Prim, SpawnDef } from './MapDef';
import { box, cylinder, mirrorX, platform, ramp, rotate180 } from './helpers';

// --- dimensions -----------------------------------------------------------------------------------------------------
const ISL_C = 16.5; // island centre offset (x and z)
const ISL_HALF = 7; // islands 14 x 14 -> edges at 9.5 and 23.5
const LAND_C = 16.5; // landing centre offset along its axis
const LAND_HALF = 3.5; // landings 7 x 7
const BRIDGE_HALF = 1.6; // bridges 3.2 m wide
const MID_Y = 3;
const SPIRE_Y = 6;
const PERCH_Y = 11;

// Quadrant helpers: build everything for the (+x, +z) quadrant, then place copies with sign flips.
type Pt = readonly [number, number];
const SIGNS: readonly Pt[] = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
const at = (s: Pt, p: Pt): Pt => [s[0] * p[0], s[1] * p[1]];
const yawToCentre = (x: number, z: number): number => Math.round((Math.atan2(x, z) * 180) / Math.PI);

/** Prims of the (+x, +z) quadrant: island, its two bridges, ramp up to the mid deck, mid deck and cover. */
function quadrantPrims(): Prim[] {
  const lo = ISL_C - ISL_HALF; // 9.5
  const out: Prim[] = [
    // Island slab with stepped, dark underside so the silhouette reads against the void.
    platform(ISL_C, ISL_C, 2 * ISL_HALF, 2 * ISL_HALF, 0, 2, 'floor', { edgeGlow: true }),
    box([12, -5, 12], [21, -2, 21], 'dark', { collide: false }),
    box([14.5, -9, 14.5], [18.5, -5, 18.5], 'dark', { collide: false }),
    // Bridge west (to the south landing) and north (to the east landing).
    box([LAND_HALF, -0.8, LAND_C - BRIDGE_HALF], [lo, 0, LAND_C + BRIDGE_HALF], 'grate', { edgeGlow: true }),
    box([LAND_C - BRIDGE_HALF, -0.8, LAND_HALF], [LAND_C + BRIDGE_HALF, 0, lo], 'grate', { edgeGlow: true }),
    // Ramp (26.6 deg) rising toward the spire onto the mid deck, mid deck with a tapered underside.
    ramp([lo, 0, 11], [lo + 6, MID_Y, 14], '-x', 'metal'),
    box([3.5, MID_Y - 1, 5.5], [lo, MID_Y, 14], 'metal', { edgeGlow: true }),
    box([5, -0.5, 7], [8.5, MID_Y - 1, 12.5], 'dark', { collide: false }),
    box([6, -3, 8.5], [7.5, -0.5, 11], 'dark', { collide: false }),
    // Station status lights are recessed below the playable edge.
    ...[0, 0.24, 0.48].map(offset =>
      box([5.15, -0.2 + offset, 6.94], [8.35, -0.12 + offset, 7], 'accent', { glow: 0.62, collide: false })),
    cylinder([ISL_C, 3.2, ISL_C], 0.92, 0.1, 'trim', { sides: 12, glow: 0.6, collide: false }),
    // Island cover: a central pillar and two 2.2 m walls that break the line between the two spawns.
    cylinder([ISL_C, 0, ISL_C], 1.0, 3.2, 'dark', { sides: 12 }),
    box([19.5, 0, 17.5], [20.1, 2.2, 21], 'wall'),
    box([13, 0, 19.7], [16.5, 2.2, 20.3], 'wall'),
  ];
  return out;
}

function buildPrims(): Prim[] {
  const q = quadrantPrims();
  const rot = rotate180(q);
  const prims: Prim[] = [...q, ...mirrorX(q), ...rot, ...mirrorX(rot)];

  // Landings (shared by two quadrants, so built once).
  const landing = (cx: number, cz: number): Prim =>
    platform(cx, cz, 2 * LAND_HALF, 2 * LAND_HALF, 0, 1.5, 'metal', { edgeGlow: true });
  prims.push(landing(0, LAND_C), landing(0, -LAND_C), landing(LAND_C, 0), landing(-LAND_C, 0));
  prims.push(box([-2, -4, LAND_C - 2], [2, -1.5, LAND_C + 2], 'dark', { collide: false }));
  prims.push(box([-2, -4, -LAND_C - 2], [2, -1.5, -LAND_C + 2], 'dark', { collide: false }));
  prims.push(box([LAND_C - 2, -4, -2], [LAND_C + 2, -1.5, 2], 'dark', { collide: false }));
  prims.push(box([-LAND_C - 2, -4, -2], [-LAND_C + 2, -1.5, 2], 'dark', { collide: false }));

  // Central spire: slab, tapering tower beneath, short pylons, column carrying the rail perch.
  prims.push(
    platform(0, 0, 10, 10, SPIRE_Y, 1, 'metal', { edgeGlow: true }),
    box([-3, 2, -3], [3, SPIRE_Y - 1, 3], 'dark', { collide: false }),
    box([-1.5, -4, -1.5], [1.5, 2, 1.5], 'dark', { collide: false }),
    box([-0.6, -9, -0.6], [0.6, -4, 0.6], 'dark', { collide: false }),
    box([-1, SPIRE_Y, -1], [1, PERCH_Y - 1, 1], 'dark'),
    platform(0, 0, 5, 5, PERCH_Y, 1, 'metal', { edgeGlow: true }),
  );
  for (const [sx, sz] of SIGNS) prims.push(cylinder([sx * 4.3, SPIRE_Y, sz * 2.3], 0.5, 2.4, 'accent', { sides: 8 }));
  for (const [sx, sz] of SIGNS) {
    for (const y of [6.12, 7.87, 8.22]) {
      prims.push(cylinder([sx * 4.3, y, sz * 2.3], 0.53, 0.15, 'dark', { sides: 8, collide: false }));
    }
    prims.push(box([1.5 * sx - 0.06, -3.6, 1.5 * sz - 0.06], [1.5 * sx + 0.06, 1.85, 1.5 * sz + 0.06], 'accent', { collide: false }));
    prims.push(box([sx - 0.04, 6.2, sz - 0.04], [sx + 0.04, 9.8, sz + 0.04], 'trim', { collide: false }));
  }
  return prims;
}

// --- spawns ----------------------------------------------------------------------------------------------------------
function buildSpawns(): SpawnDef[] {
  const out: SpawnDef[] = [];
  // Two per island, on opposite sides of the central pillar, 3 m in from every void edge.
  for (const s of SIGNS) {
    for (const p of [[12.5, 20.5], [20.5, 12.5]] as Pt[]) {
      const [x, z] = at(s, p);
      out.push({ pos: [x, 0, z], yawDeg: yawToCentre(x, z) });
    }
  }
  // Two on mid decks (diagonal pair that has no light armor).
  for (const s of [[-1, 1], [1, -1]] as Pt[]) {
    const [x, z] = at(s, [6.2, 11.4]);
    out.push({ pos: [x, MID_Y, z], yawDeg: yawToCentre(x, z) });
  }
  return out;
}

// --- pickups ---------------------------------------------------------------------------------------------------------
function buildPickups(): PickupSpot[] {
  const out: PickupSpot[] = [];
  const add = (kind: PickupKind, x: number, y: number, z: number): void => {
    out.push({ kind, pos: [x, y, z] });
  };
  const addQ = (kind: PickupKind, s: Pt, p: Pt, y = 0): void => {
    const [x, z] = at(s, p);
    add(kind, x, y, z);
  };
  // Power items on exposed spots: mega south, heavy armor north (pulling players across the void), rocket on the spire, rail on the perch.
  add('mega', 0, 0, LAND_C);
  add('armorHeavy', 0, 0, -LAND_C);
  add('weaponPlasma', LAND_C, 0, 0);
  add('ammoCells', LAND_C + 2.3, 0, 0);
  add('weaponShotgun', -LAND_C, 0, 0);
  add('ammoShells', -LAND_C - 2.3, 0, 0);
  add('weaponRocket', 0, SPIRE_Y, 3.6);
  add('ammoRockets', 1.6, SPIRE_Y, 3.6);
  add('weaponRail', 0, PERCH_Y, -1.7);
  add('ammoSlugs', 0, PERCH_Y, 1.7);
  // Spawn-side weapons (T5.2): two per island, 5-8 m from its spawns, so a fresh spawn is armed within ~2 s.
  addQ('weaponRocket', [1, 1], [14.5, 14.5]);
  addQ('weaponShotgun', [1, 1], [16.5, 10]);
  addQ('weaponRail', [-1, 1], [14.5, 14.5]);
  addQ('weaponPlasma', [-1, 1], [16.5, 10]);
  addQ('weaponRocket', [-1, -1], [14.5, 14.5]);
  addQ('weaponShotgun', [-1, -1], [16.5, 10]);
  addQ('weaponRail', [1, -1], [14.5, 14.5]);
  addQ('weaponPlasma', [1, -1], [16.5, 10]);
  for (const s of SIGNS) {
    // Islands: health pair next to the spawns, pulse ammo in the corner.
    addQ('health', s, [15, 19.3]);
    addQ('health', s, [19.3, 15]);
    addQ('ammoPulse', s, [19.5, 19.5]);
    // Armor shard trail across the bridge towards the mega / heavy armor landing.
    for (const x of [5, 6.5, 8]) addQ('armorShard', s, [x, LAND_C]);
  }
  // Mid decks: light armor + ammo on one diagonal, spawns + ammo on the other.
  for (const s of [[1, 1], [-1, -1]] as Pt[]) addQ('armorLight', s, [6.5, 11.5], MID_Y);
  addQ('ammoCells', [1, 1], [8.3, 7.3], MID_Y);
  addQ('ammoShells', [-1, -1], [8.3, 7.3], MID_Y);
  addQ('ammoRockets', [-1, 1], [8.3, 7.3], MID_Y);
  addQ('ammoSlugs', [1, -1], [8.3, 7.3], MID_Y);
  return out;
}

// --- jump pads ---------------------------------------------------------------------------------------------------------
function buildPads(): JumpPadDef[] {
  const out: JumpPadDef[] = [];
  // Mid deck -> spire, one per quadrant.
  for (const s of SIGNS) {
    const [px, pz] = at(s, [6, 8.5]);
    const [tx, tz] = at(s, [2.5, 2.5]);
    out.push({ pos: [px, MID_Y, pz], radius: 1.2, target: [tx, SPIRE_Y, tz], apex: 2 });
  }
  // Spire -> rail perch, from the east and west side.
  for (const sx of [1, -1]) {
    out.push({ pos: [sx * 4.3, SPIRE_Y, 0], radius: 0.7, target: [sx * 1.3, PERCH_Y, 0], apex: 4 });
  }
  return out;
}

function buildLights(): BakeLight[] {
  const out: BakeLight[] = [
    ...SIGNS.map(([sx, sz]) => ({
      pos: [sx * 3.6, SPIRE_Y + 1.5, sz * 2.3] as Vec3T, color: 0xffad39, intensity: 2, range: 5,
    })),
    { pos: [0, PERCH_Y + 2, 0], color: 0xff3ec8, intensity: 1, range: 8 },
    { pos: [0, 2, LAND_C], color: 0xffc857, intensity: 1, range: 8 }, // mega
    { pos: [0, 2, -LAND_C], color: 0xffc857, intensity: 1, range: 8 }, // heavy armor
    { pos: [LAND_C, 2, 0], color: 0xc8a8ff, intensity: 0.8, range: 7 },
    { pos: [-LAND_C, 2, 0], color: 0xc8a8ff, intensity: 0.8, range: 7 },
  ];
  for (const s of SIGNS) {
    const [ix, iz] = at(s, [ISL_C, ISL_C]);
    const [mx, mz] = at(s, [6.5, 10]);
    out.push({ pos: [ix, 3.65, iz], color: 0xff3ec8, intensity: 0.9, range: 11 });
    out.push({ pos: [mx, MID_Y + 2, mz], color: 0xc8a8ff, intensity: 0.8, range: 8 });
  }
  return out;
}

export const spire: MapDef = {
  id: 'spire',
  name: 'VOID SPIRE',
  description: 'Floating platforms over the void: four islands, a central spire with the rocket launcher and a rail perch above it. Mind the edge.',
  theme: 'spire',
  bounds: { min: [-24, -10, -24], max: [24, 14, 24] },
  killY: -20,
  prims: buildPrims(),
  spawns: buildSpawns(),
  pickups: buildPickups(),
  jumpPads: buildPads(),
  lights: buildLights(),
  // T5.1: converged auto-spacing (2.0 gave 424 nodes, 2.1 gives 394): fixing it skips one full nav rebuild at load.
  nav: { spacing: 2.1 },
  recommendedBots: [3, 6],
};
