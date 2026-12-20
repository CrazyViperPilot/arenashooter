// Procedural weapon models (ARCHITECTURE §9.1). Local space: hand/grip origin at (0,0,0), barrel along -Z, +Y up.
// Original designs (silhouette per weapon):
//   pulse   long rectangular receiver, top rail + scope block, cyan coil rings, drop-out magazine
//   shotgun chunky twin-barrel block, amber bands, sliding pump forend (animated on cooldown)
//   plasma  bulbous canister with a glowing violet core and three emitter prongs
//   rocket  wide tube with a box magazine underneath and red bands
//   rail    long slim twin rails with a green coil bar that fills with the cooldown (charge)
// Materials: lit parts use bright mid-tone albedo (never near-black) so they read under hemi + directional light
// without an env map; identity colour lives in emissive (unlit) accent parts.
import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  Uint8BufferAttribute,
} from 'three';
import { WEAPONS } from '../../config/weapons';
import type { WeaponId } from '../../core/types';
import { WEAPON_ORDER } from '../../core/types';
import { registerPersistentMaterial, shareGlowProgram, unregisterPersistentMaterial } from '../materials';

type PartShape = 'box' | 'cyl';
/** Animated sub-assembly a part belongs to (undefined = static body / glow). */
type PartGroup = 'pump' | 'mag' | 'charge';
interface Part {
  shape: PartShape;
  /** centre */
  p: readonly [number, number, number];
  /** box: size x,y,z. cyl (axis Z): [radius, length, sides]. */
  s: readonly [number, number, number];
  color: number;
  glow?: boolean;
  /** Rotation about X through the part centre (grip rake). */
  rx?: number;
  /** Detail part: omitted from the simplified pickup / bot LOD. */
  d?: boolean;
  g?: PartGroup;
}

const GUN = 0x7b8596;
const GUN2 = 0xaab4c4;
const DARK = 0x56606e;
/**
 * Grip rake (rotation about X, negative = the handle's lower end leans back toward +Z). The Touch Plus handle runs
 * from the ray origin down and back toward the palm at roughly 30° from vertical, so the gun's pistol grip is raked the
 * same amount: the hand wraps the handle naturally while the barrel stays exactly on the aim ray (XR_PITCH = 0).
 */
export const GRIP_RAKE = -0.52;
const RAKE = GRIP_RAKE;

const C = {
  pulse: WEAPONS.pulse.color,
  shotgun: WEAPONS.shotgun.color,
  plasma: WEAPONS.plasma.color,
  rocket: WEAPONS.rocket.color,
  rail: WEAPONS.rail.color,
} as const;

function dim(hex: number, k: number): number {
  const r = Math.round(((hex >> 16) & 255) * k), g = Math.round(((hex >> 8) & 255) * k), b = Math.round((hex & 255) * k);
  return (r << 16) | (g << 8) | b;
}

const b = (p: Part['p'], s: Part['s'], color: number, o: Partial<Part> = {}): Part => ({ shape: 'box', p, s, color, ...o });
const y = (p: Part['p'], r: number, len: number, sides: number, color: number, o: Partial<Part> = {}): Part => ({
  shape: 'cyl', p, s: [r, len, sides], color, ...o,
});

/** Pistol-grip handle: leans back, top tucked into the receiver. Its angle is the "grip rake" (see GRIP_RAKE). */
const grip = (z: number, w: number, color: number, yc = -0.075, h = 0.12): Part[] => [
  b([0, yc, z], [w, h, w + 0.006], color, { rx: RAKE }),
  // finger ridges (detail) + base cap
  b([0, yc - 0.012, z + 0.0], [w + 0.008, 0.008, w + 0.012], DARK, { rx: RAKE, d: true }),
  b([0, yc + 0.02, z - 0.0], [w + 0.008, 0.008, w + 0.012], DARK, { rx: RAKE, d: true }),
  b([0, yc - h / 2 - 0.004, z + 0.026], [w + 0.01, 0.014, w + 0.016], DARK, { rx: RAKE, d: true }),
];
/** Trigger + trigger guard under the receiver. */
const trigger = (z: number, y: number): Part[] => [
  b([0, y, z], [0.012, 0.03, 0.012], DARK, { rx: -0.2 }),
  b([0, y - 0.016, z - 0.02], [0.012, 0.01, 0.06], DARK, { d: true }),
  b([0, y - 0.004, z - 0.05], [0.012, 0.032, 0.01], DARK, { d: true }),
];

const PARTS: Readonly<Record<WeaponId, readonly Part[]>> = {
  pulse: [
    b([0, 0, -0.12], [0.058, 0.085, 0.36], GUN),
    b([0, 0.0, 0.14], [0.044, 0.07, 0.12], GUN2),
    b([0, -0.01, 0.215], [0.05, 0.095, 0.03], DARK, { d: true }), // butt pad
    b([0, 0.012, -0.33], [0.05, 0.05, 0.16], GUN2),
    y([0, 0.012, -0.44], 0.014, 0.14, 8, DARK),
    y([0, 0.012, -0.505], 0.021, 0.03, 8, DARK, { d: true }), // muzzle brake
    b([0, 0.05, -0.14], [0.026, 0.014, 0.34], GUN2, { d: true }),
    b([0, 0.066, -0.06], [0.03, 0.026, 0.07], DARK, { d: true }),
    b([0, 0.062, -0.27], [0.01, 0.024, 0.012], DARK, { d: true }), // front sight
    b([0, 0.062, 0.02], [0.034, 0.02, 0.012], DARK, { d: true }), // rear sight
    b([0.0305, -0.012, 0.0], [0.004, 0.03, 0.05], DARK, { d: true }), // side vents
    b([-0.0305, -0.012, 0.0], [0.004, 0.03, 0.05], DARK, { d: true }),
    b([0, -0.058, -0.06], [0.03, 0.03, 0.09], DARK, { d: true }),
    b([0, -0.09, -0.13], [0.036, 0.1, 0.05], DARK, { g: 'mag', rx: -0.1 }),
    ...grip(0.01, 0.04, GUN2),
    ...trigger(-0.03, -0.062),
    // cyan coil rings + side strips + ammo window (emissive)
    b([0, 0.012, -0.2], [0.07, 0.07, 0.014], C.pulse, { glow: true }),
    b([0, 0.012, -0.26], [0.07, 0.07, 0.014], C.pulse, { glow: true }),
    b([0, 0.012, -0.32], [0.07, 0.07, 0.014], C.pulse, { glow: true }),
    b([0.031, 0.012, -0.1], [0.004, 0.02, 0.18], C.pulse, { glow: true, d: true }),
    b([-0.031, 0.012, -0.1], [0.004, 0.02, 0.18], C.pulse, { glow: true, d: true }),
    b([0.031, 0.03, 0.12], [0.004, 0.016, 0.07], C.pulse, { glow: true, d: true }),
    b([-0.031, 0.03, 0.12], [0.004, 0.016, 0.07], C.pulse, { glow: true, d: true }),
  ],
  shotgun: [
    b([0, 0, -0.06], [0.075, 0.1, 0.26], GUN),
    b([0, -0.02, 0.15], [0.05, 0.09, 0.2], GUN2, { rx: 0.1 }),
    b([0, -0.03, 0.255], [0.052, 0.11, 0.025], DARK, { d: true, rx: 0.1 }), // butt pad
    y([-0.027, 0.025, -0.37], 0.026, 0.4, 10, GUN2),
    y([0.027, 0.025, -0.37], 0.026, 0.4, 10, GUN2),
    y([-0.027, 0.025, -0.58], 0.03, 0.03, 10, DARK, { d: true }), // muzzle collars
    y([0.027, 0.025, -0.58], 0.03, 0.03, 10, DARK, { d: true }),
    b([0, 0.05, -0.3], [0.03, 0.012, 0.3], DARK, { d: true }), // top rib
    b([0, 0.061, -0.55], [0.008, 0.016, 0.01], DARK, { d: true }), // bead sight
    b([0, -0.045, -0.2], [0.05, 0.03, 0.1], DARK, { d: true }),
    b([0.0385, 0.0, -0.06], [0.004, 0.06, 0.2], DARK, { d: true }), // ejection / heat vents
    b([-0.0385, 0.0, -0.06], [0.004, 0.06, 0.2], DARK, { d: true }),
    ...grip(0.02, 0.05, GUN2, -0.08, 0.125),
    ...trigger(-0.02, -0.062),
    b([0, -0.035, -0.31], [0.092, 0.05, 0.16], DARK, { g: 'pump' }),
    b([0, -0.035, -0.31], [0.096, 0.01, 0.12], GUN2, { g: 'pump', d: true }),
    // amber bands + top strip + shell indicators
    b([0, 0.025, -0.52], [0.125, 0.075, 0.016], C.shotgun, { glow: true }),
    b([0, 0.025, -0.2], [0.125, 0.075, 0.016], C.shotgun, { glow: true }),
    b([0, 0.056, -0.04], [0.07, 0.012, 0.2], C.shotgun, { glow: true }),
    b([0.0385, 0.03, 0.0], [0.004, 0.012, 0.04], C.shotgun, { glow: true, d: true }),
    b([-0.0385, 0.03, 0.0], [0.004, 0.012, 0.04], C.shotgun, { glow: true, d: true }),
  ],
  plasma: [
    // open cage: four struts around the visible plasma core
    b([0.046, 0.056, -0.12], [0.016, 0.016, 0.22], GUN),
    b([-0.046, 0.056, -0.12], [0.016, 0.016, 0.22], GUN),
    b([0.046, -0.036, -0.12], [0.016, 0.016, 0.22], GUN),
    b([-0.046, -0.036, -0.12], [0.016, 0.016, 0.22], GUN),
    y([0, 0.01, 0.0], 0.046, 0.1, 10, GUN2),
    y([0, 0.01, -0.23], 0.074, 0.03, 12, GUN2),
    y([0, 0.01, -0.01], 0.074, 0.03, 12, GUN2),
    y([0, 0.01, 0.07], 0.034, 0.05, 8, DARK, { d: true }), // rear cap
    b([0, 0.07, -0.16], [0.02, 0.025, 0.12], DARK, { d: true }),
    b([0, 0.08, -0.16], [0.07, 0.008, 0.012], GUN2, { d: true }), // fin
    b([0.0, 0.01, -0.12], [0.16, 0.008, 0.07], GUN2, { d: true }), // side fins
    b([0, -0.045, -0.12], [0.04, 0.05, 0.1], DARK, { d: true }),
    ...grip(0.005, 0.045, GUN2, -0.075, 0.12),
    ...trigger(-0.025, -0.065),
    // three emitter prongs
    b([0, 0.062, -0.31], [0.014, 0.014, 0.16], GUN2),
    b([-0.05, -0.022, -0.31], [0.014, 0.014, 0.16], GUN2),
    b([0.05, -0.022, -0.31], [0.014, 0.014, 0.16], GUN2),
    // violet core + prong tips + coolant rings
    y([0, 0.01, -0.12], 0.05, 0.24, 12, C.plasma, { glow: true }),
    b([0, 0.062, -0.395], [0.02, 0.02, 0.02], C.plasma, { glow: true }),
    b([-0.05, -0.022, -0.395], [0.02, 0.02, 0.02], C.plasma, { glow: true }),
    b([0.05, -0.022, -0.395], [0.02, 0.02, 0.02], C.plasma, { glow: true }),
    y([0, 0.01, -0.32], 0.012, 0.1, 6, C.plasma, { glow: true, d: true }),
    y([0, 0.01, -0.09], 0.0555, 0.012, 12, C.plasma, { glow: true, d: true }),
    y([0, 0.01, -0.15], 0.0555, 0.012, 12, C.plasma, { glow: true, d: true }),
  ],
  rocket: [
    y([0, 0.03, -0.2], 0.07, 0.62, 12, GUN),
    y([0, 0.03, -0.52], 0.082, 0.05, 12, GUN2),
    y([0, 0.03, 0.12], 0.086, 0.06, 12, GUN2),
    y([0, 0.03, 0.175], 0.06, 0.05, 10, DARK, { d: true }), // rear exhaust cone
    b([0, -0.07, -0.1], [0.09, 0.08, 0.22], DARK),
    b([0, -0.07, -0.1], [0.094, 0.02, 0.12], GUN2, { d: true }),
    b([0, 0.115, -0.15], [0.016, 0.034, 0.1], DARK, { d: true }),
    b([0, 0.095, 0.0], [0.04, 0.02, 0.04], DARK, { d: true }),
    b([0, 0.108, -0.5], [0.01, 0.025, 0.012], DARK, { d: true }), // front sight
    b([0, -0.01, 0.1], [0.1, 0.012, 0.14], GUN2, { d: true }), // shoulder plate
    ...grip(0.02, 0.05, GUN2, -0.105, 0.13),
    ...trigger(-0.01, -0.09),
    // red bands + hazard ticks on the magazine
    y([0, 0.03, -0.08], 0.0735, 0.03, 12, C.rocket, { glow: true }),
    y([0, 0.03, -0.3], 0.0735, 0.03, 12, C.rocket, { glow: true }),
    y([0, 0.03, -0.44], 0.0735, 0.03, 12, C.rocket, { glow: true }),
    y([0, 0.03, -0.548], 0.05, 0.006, 10, C.rocket, { glow: true, d: true }),
    b([0.0475, -0.07, -0.1], [0.004, 0.03, 0.14], C.rocket, { glow: true, d: true }),
    b([-0.0475, -0.07, -0.1], [0.004, 0.03, 0.14], C.rocket, { glow: true, d: true }),
  ],
  rail: [
    b([0, 0, -0.08], [0.06, 0.08, 0.28], GUN),
    b([0, 0.0, 0.15], [0.04, 0.08, 0.12], GUN2),
    b([0, -0.01, 0.215], [0.044, 0.1, 0.03], DARK, { d: true }), // butt pad
    b([-0.026, 0.026, -0.42], [0.016, 0.026, 0.64], GUN2),
    b([0.026, 0.026, -0.42], [0.016, 0.026, 0.64], GUN2),
    b([0, 0.012, -0.5], [0.05, 0.01, 0.4], DARK, { d: true }),
    y([0, 0.078, -0.1], 0.02, 0.16, 8, DARK, { d: true }),
    y([0, 0.078, -0.185], 0.015, 0.012, 8, C.rail, { glow: true, d: true }),
    y([0, 0.078, -0.015], 0.017, 0.012, 8, DARK, { d: true }), // scope rear ring
    b([0, 0.055, -0.1], [0.012, 0.03, 0.06], DARK, { d: true }), // scope mount
    b([0, 0.01, -0.14], [0.052, 0.07, 0.03], DARK, { d: true }), // magazine well
    ...grip(0.005, 0.04, GUN2, -0.075, 0.12),
    ...trigger(-0.03, -0.06),
    // static dim coil rings (lit, tinted) + front clamp
    b([0, 0.026, -0.25], [0.07, 0.05, 0.014], dim(C.rail, 0.5), { d: true }),
    b([0, 0.026, -0.37], [0.07, 0.05, 0.014], dim(C.rail, 0.5), { d: true }),
    b([0, 0.026, -0.49], [0.07, 0.05, 0.014], dim(C.rail, 0.5), { d: true }),
    b([0, 0.026, -0.61], [0.07, 0.05, 0.014], dim(C.rail, 0.5), { d: true }),
    b([0, 0.026, -0.73], [0.07, 0.05, 0.02], GUN2),
    // glowing cell on the side of the receiver
    b([0.0305, 0.0, -0.1], [0.004, 0.03, 0.12], C.rail, { glow: true, d: true }),
    b([-0.0305, 0.0, -0.1], [0.004, 0.03, 0.12], C.rail, { glow: true, d: true }),
    // charge bar between the rails (pivot at its start; scales along Z with the cooldown)
    b([0, 0.026, -0.4375], [0.02, 0.018, 0.575], C.rail, { glow: true, g: 'charge' }),
  ],
};

/** Barrel tip in weapon-local space (tracer origin, muzzle flash). Plain tuples: BotViews reads them per frame. */
export const WEAPON_MUZZLE: Readonly<Record<WeaponId, readonly [number, number, number]>> = {
  pulse: [0, 0.012, -0.52],
  shotgun: [0, 0.025, -0.58],
  plasma: [0, 0.01, -0.41],
  rocket: [0, 0.03, -0.56],
  rail: [0, 0.026, -0.75],
};

/** Charge bar pivot (the bar scales along -Z from here). Only the rail has one. */
export const CHARGE_PIVOT: readonly [number, number, number] = [0, 0.026, -0.15];

/** On-gun ammo plate: centre + tilt (rotation.x, negative = faces up/back toward the eye). */
export const WEAPON_DISPLAY: Readonly<Record<WeaponId, { readonly p: readonly [number, number, number]; readonly rx: number }>> = {
  pulse: { p: [0, 0.085, 0.01], rx: -0.9 },
  shotgun: { p: [0, 0.09, 0.0], rx: -0.9 },
  plasma: { p: [0, 0.11, 0.0], rx: -0.9 },
  rocket: { p: [0, 0.14, 0.1], rx: -0.9 },
  rail: { p: [0, 0.11, 0.12], rx: -0.9 },
};

type Which = 'all' | 'full' | 'body' | 'glow' | 'pump' | 'mag' | 'charge';

class GeoBuilder {
  private pos: number[] = [];
  get vertexCount(): number { return this.pos.length / 3; }
  private nrm: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  private readonly c = new Color();
  // current part rotation about X through (cx, cy, cz)
  private rs = 0;
  private rc = 1;
  private cy = 0;
  private cz = 0;

  setRot(rx: number, yy: number, z: number): void {
    this.rs = Math.sin(rx);
    this.rc = Math.cos(rx);
    this.cy = yy;
    this.cz = z;
  }

  private vert(x: number, yy: number, z: number, nx: number, ny: number, nz: number): void {
    const dy = yy - this.cy, dz = z - this.cz;
    this.pos.push(x, this.cy + dy * this.rc - dz * this.rs, this.cz + dy * this.rs + dz * this.rc);
    this.nrm.push(nx, ny * this.rc - nz * this.rs, ny * this.rs + nz * this.rc);
    this.col.push(this.c.r, this.c.g, this.c.b);
  }

  private quad(
    ax: number, ay: number, az: number, bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number, dx: number, dy: number, dz: number,
    nx: number, ny: number, nz: number,
  ): void {
    const base = this.pos.length / 3;
    this.vert(ax, ay, az, nx, ny, nz);
    this.vert(bx, by, bz, nx, ny, nz);
    this.vert(cx, cy, cz, nx, ny, nz);
    this.vert(dx, dy, dz, nx, ny, nz);
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  private tri(
    ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number,
    nx: number, ny: number, nz: number,
  ): void {
    const base = this.pos.length / 3;
    this.vert(ax, ay, az, nx, ny, nz);
    this.vert(bx, by, bz, nx, ny, nz);
    this.vert(cx, cy, cz, nx, ny, nz);
    this.idx.push(base, base + 1, base + 2);
  }

  box(x: number, yy: number, z: number, sx: number, sy: number, sz: number, color: number): void {
    this.c.setHex(color);
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const x0 = x - hx, x1 = x + hx, y0 = yy - hy, y1 = yy + hy, z0 = z - hz, z1 = z + hz;
    this.quad(x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1, 1, 0, 0); // +x
    this.quad(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, -1, 0, 0); // -x
    this.quad(x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0, 0, 1, 0); // +y
    this.quad(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1, 0, -1, 0); // -y
    this.quad(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, 0, 0, 1); // +z
    this.quad(x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0, 0, 0, -1); // -z
  }

  /** Oriented polygon (fan) with a flat normal; winding is corrected to match the normal. Build-time only. */
  private poly(pts: number[][], nx: number, ny: number, nz: number): void {
    const a = pts[0]!, b2 = pts[1]!, c2 = pts[2]!;
    const ux = b2[0]! - a[0]!, uy = b2[1]! - a[1]!, uz = b2[2]! - a[2]!;
    const vx = c2[0]! - a[0]!, vy = c2[1]! - a[1]!, vz = c2[2]! - a[2]!;
    const dot = (uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz;
    const p = dot < 0 ? pts.slice().reverse() : pts;
    const base = this.pos.length / 3;
    for (const q of p) this.vert(q[0]!, q[1]!, q[2]!, nx, ny, nz);
    for (let i = 1; i < p.length - 1; i++) this.idx.push(base, base + i, base + i + 1);
  }

  /** Chamfered box: 6 inset faces + 12 edge strips + 8 corner triangles = 44 triangles. */
  bevelBox(x: number, yy: number, z: number, sx: number, sy: number, sz: number, color: number, c: number): void {
    this.c.setHex(color);
    const H = [sx / 2, sy / 2, sz / 2];
    const O = [x, yy, z];
    const S = [-1, 1];
    const pt = (a: number, va: number, b2: number, vb: number, t: number, vt: number): number[] => {
      const r = [0, 0, 0];
      r[a] = O[a]! + va;
      r[b2] = O[b2]! + vb;
      r[t] = O[t]! + vt;
      return r;
    };
    const k = Math.SQRT1_2, k3 = 1 / Math.sqrt(3);
    for (let a = 0; a < 3; a++) {
      const b2 = (a + 1) % 3, t = (a + 2) % 3;
      for (const sa of S) {
        // face
        const f: number[][] = [];
        for (const sb of S) for (const st of [sb, -sb]) f.push(pt(a, sa * H[a]!, b2, sb * (H[b2]! - c), t, st * (H[t]! - c)));
        const n = [0, 0, 0];
        n[a] = sa;
        this.poly(f, n[0]!, n[1]!, n[2]!);
        for (const sb of S) {
          // edge strip between face (a,sa) and face (b2,sb)
          const e: number[][] = [];
          for (const st of S) e.push(pt(a, sa * H[a]!, b2, sb * (H[b2]! - c), t, st * (H[t]! - c)));
          for (const st of [1, -1]) e.push(pt(a, sa * (H[a]! - c), b2, sb * H[b2]!, t, st * (H[t]! - c)));
          const en = [0, 0, 0];
          en[a] = sa * k;
          en[b2] = sb * k;
          this.poly([e[0]!, e[1]!, e[2]!, e[3]!], en[0]!, en[1]!, en[2]!);
          // corner triangles
          for (const st of a === 0 ? S : []) {
            const cn = [0, 0, 0];
            cn[a] = sa * k3;
            cn[b2] = sb * k3;
            cn[t] = st * k3;
            this.poly(
              [
                pt(a, sa * H[a]!, b2, sb * (H[b2]! - c), t, st * (H[t]! - c)),
                pt(a, sa * (H[a]! - c), b2, sb * H[b2]!, t, st * (H[t]! - c)),
                pt(a, sa * (H[a]! - c), b2, sb * (H[b2]! - c), t, st * H[t]!),
              ],
              cn[0]!, cn[1]!, cn[2]!,
            );
          }
        }
      }
    }
  }

  /** Cylinder along Z (radius, length, sides), closed with end caps: 4 triangles per side. */
  cyl(x: number, yy: number, z: number, r: number, len: number, sides: number, color: number): void {
    this.c.setHex(color);
    const z0 = z - len / 2, z1 = z + len / 2;
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2, a1 = ((i + 1) / sides) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const am = (a0 + a1) / 2;
      this.quad(
        x + c0 * r, yy + s0 * r, z1, x + c0 * r, yy + s0 * r, z0, x + c1 * r, yy + s1 * r, z0, x + c1 * r, yy + s1 * r, z1,
        Math.cos(am), Math.sin(am), 0,
      );
      this.tri(x, yy, z1, x + c0 * r, yy + s0 * r, z1, x + c1 * r, yy + s1 * r, z1, 0, 0, 1);
      this.tri(x, yy, z0, x + c1 * r, yy + s1 * r, z0, x + c0 * r, yy + s0 * r, z0, 0, 0, -1);
    }
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

function includes(p: Part, which: Which): boolean {
  switch (which) {
    case 'all':
    case 'full':
      return true;
    case 'body':
      return !p.glow && p.g === undefined;
    case 'glow':
      return p.glow === true && p.g === undefined;
    default:
      return p.g === which;
  }
}

function buildGeometry(id: WeaponId, which: Which): BufferGeometry {
  const lod = which === 'all';
  const gb = new GeoBuilder();
  let pumpStart = 0, pumpEnd = 0;
  for (const p of PARTS[id]) {
    if (!includes(p, which)) continue;
    if (lod && p.d) continue;
    if (lod && p.g === 'pump') pumpStart = gb.vertexCount;
    gb.setRot(p.rx ?? 0, p.p[1], p.p[2]);
    if (p.shape === 'box') {
      const m = Math.min(p.s[0], p.s[1], p.s[2]);
      // full-detail model: chamfer lit boxes thick enough to show it (glow inserts stay crisp and flat)
      if (!lod && !p.glow && m >= 0.02) gb.bevelBox(p.p[0], p.p[1], p.p[2], p.s[0], p.s[1], p.s[2], p.color, Math.min(0.006, m * 0.22));
      else gb.box(p.p[0], p.p[1], p.p[2], p.s[0], p.s[1], p.s[2], p.color);
    }
    else gb.cyl(p.p[0], p.p[1], p.p[2], p.s[0], p.s[1], lod ? Math.min(p.s[2], 6) : p.s[2], p.color);
    if (lod && p.g === 'pump') pumpEnd = gb.vertexCount;
  }
  const g = gb.build();
  // Only BotViews reads this flag. No change to pickup or player transforms.
  if (lod) g.setAttribute('forend', new Uint8BufferAttribute(new Uint8Array(gb.vertexCount).fill(1, pumpStart, pumpEnd), 1));
  // Unlit parts never read normals; dropping them keeps all vertex-coloured Basic materials in one program (T5.1).
  if (which === 'glow' || which === 'charge') g.deleteAttribute('normal');
  if (which === 'charge') g.translate(-CHARGE_PIVOT[0], -CHARGE_PIVOT[1], -CHARGE_PIVOT[2]);
  return g;
}

const geoCache = new Map<string, BufferGeometry>();
function geo(id: WeaponId, which: Which): BufferGeometry {
  const key = `${id}:${which}`;
  let g = geoCache.get(key);
  if (!g) {
    g = buildGeometry(id, which);
    geoCache.set(key, g);
  }
  return g;
}

let litMat: MeshLambertMaterial | null = null;
let litInstMat: MeshLambertMaterial | null = null;
let glowMat: MeshBasicMaterial | null = null;
let pickupMat: MeshBasicMaterial | null = null;
function lit(): MeshLambertMaterial {
  // small emissive lift keeps shadowed sides readable without an env map
  return (litMat ??= registerPersistentMaterial(new MeshLambertMaterial({ vertexColors: true, emissive: 0x2a313c })));
}
/**
 * Bots' held weapons are InstancedMeshes. A material that alternates between instanced and plain meshes switches its program
 * every draw (three re-derives the program parameters + cache key on each switch, per object, per eye): keep a separate one.
 */
function litInstanced(): MeshLambertMaterial {
  return (litInstMat ??= registerPersistentMaterial(new MeshLambertMaterial({ vertexColors: true, emissive: 0x2a313c })));
}
function glow(): MeshBasicMaterial {
  if (glowMat === null) {
    glowMat = registerPersistentMaterial(new MeshBasicMaterial({ vertexColors: true }));
    shareGlowProgram(glowMat);
  }
  return glowMat;
}
function unlit(): MeshBasicMaterial {
  return (pickupMat ??= registerPersistentMaterial(new MeshBasicMaterial({ vertexColors: true })));
}

export interface ViewmodelModel {
  readonly id: WeaponId;
  readonly root: Group;
  /** Barrel tip (child of root). */
  readonly muzzle: Object3D;
  /** Shotgun forend (slides back along +Z on cooldown). */
  readonly pump: Mesh | null;
  /** Pulse magazine (drops out on reload). */
  readonly mag: Mesh | null;
  /** Rail charge bar (scale.z = cooldown fill). */
  readonly charge: Mesh | null;
}

function part(id: WeaponId, which: Which, mat: MeshLambertMaterial | MeshBasicMaterial): Mesh | null {
  const g = geo(id, which);
  if ((g.index?.count ?? 0) === 0) return null;
  const m = new Mesh(g, mat);
  m.frustumCulled = false;
  m.name = `${id}.${which}`;
  return m;
}

/** First-person model: lit body + unlit glow + optional animated parts. Geometry and materials are shared caches. */
export function buildViewmodel(id: WeaponId): ViewmodelModel {
  const root = new Group();
  root.name = `viewmodel.${id}`;
  const body = part(id, 'body', lit());
  const glowMesh = part(id, 'glow', glow());
  const pump = part(id, 'pump', lit());
  const mag = part(id, 'mag', lit());
  const charge = part(id, 'charge', glow());
  if (charge) charge.position.set(CHARGE_PIVOT[0], CHARGE_PIVOT[1], CHARGE_PIVOT[2]);
  for (const m of [body, glowMesh, pump, mag, charge]) if (m) root.add(m);
  const muzzle = new Object3D();
  muzzle.name = 'muzzle';
  const mz = WEAPON_MUZZLE[id];
  muzzle.position.set(mz[0], mz[1], mz[2]);
  root.add(muzzle);
  return { id, root, muzzle, pump, mag, charge };
}

/** Single merged unlit mesh (vertex colours, simplified LOD) for pickup views; instance it, do not clone per pickup. */
export function buildPickupModel(id: WeaponId): Mesh {
  const mesh = new Mesh(geo(id, 'all'), unlit());
  mesh.name = `pickup.${id}`;
  return mesh;
}

/** Single merged lit mesh (simplified LOD) for bots' held weapons (BotViews instances its geometry/material). */
export function buildBotWeapon(id: WeaponId): Mesh {
  const mesh = new Mesh(geo(id, 'all'), litInstanced());
  mesh.name = `botweapon.${id}`;
  return mesh;
}

/** Triangles of a variant: 'all' = simplified pickup/bot LOD (default), 'full' = whole viewmodel. */
export function weaponModelTriangles(id: WeaponId, which: Which = 'all'): number {
  return (geo(id, which).index?.count ?? 0) / 3;
}

/** Free the shared geometry/material caches (end of the page, not per match). */
export function disposeWeaponModels(): void {
  for (const g of geoCache.values()) g.dispose();
  geoCache.clear();
  for (const m of [litMat, litInstMat, glowMat, pickupMat]) {
    m?.dispose();
    unregisterPersistentMaterial(m);
  }
  litMat = litInstMat = glowMat = pickupMat = null;
}

export const ALL_WEAPON_IDS: readonly WeaponId[] = WEAPON_ORDER;
