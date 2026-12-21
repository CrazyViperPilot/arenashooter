// Procedural weapon models (ARCHITECTURE §9.1). Local space: hand/grip origin at (0,0,0), barrel along -Z, +Y up.
// Original designs (silhouette per weapon):
//   pulse   long rectangular receiver, top rail + scope block, cyan coil rings, drop-out magazine
//   shotgun chunky twin-barrel block, amber bands, sliding pump forend (animated on cooldown)
//   plasma  bulbous canister with a glowing violet core and three emitter prongs
//   rocket  wide tube with a box magazine underneath and red bands
//   rail    long slim twin rails with a green coil bar that fills with the cooldown (charge)
// Baked edge highlights on lit, vertex-coloured alloys. Function colours share the arena trim program.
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
  /** Inside radius at the forward end of a recessed muzzle. */
  bore?: number;
  /** Ring fitted over an existing cylinder. Leave the centre clear. */
  sleeve?: number;
  glow?: boolean;
  /** Rotation about X through the part centre (grip rake). */
  rx?: number;
  /** Detail part: omitted from the simplified pickup / bot LOD. */
  d?: boolean;
  g?: PartGroup;
}

// Graphite insulating layer, blued steel, brushed alloy and machined rims.
// Keep broad faces below mid-grey even in the Spire key light.
const BLACK = 0x141923;
const STEEL = 0x343d49;
const PLATE = 0x535f70;
const EDGE = 0x8594a2;
const edgeTint = new Color(EDGE);
const detail = { d: true };
const litDetail = { glow: true, d: true };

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
  // Ridges and heel follow the handle axis.
  b([0, yc - 0.012, z + 0.007], [w + 0.008, 0.008, w + 0.012], STEEL, { rx: RAKE, d: true }),
  b([0, yc + 0.02, z - 0.011], [w + 0.008, 0.008, w + 0.012], STEEL, { rx: RAKE, d: true }),
  b([0, yc - Math.cos(RAKE) * h / 2, z - Math.sin(RAKE) * h / 2], [w + 0.01, 0.014, w + 0.016], STEEL, { rx: RAKE, d: true }),
];
/** Trigger + trigger guard under the receiver. */
const trigger = (z: number, y: number): Part[] => [
  b([0, y, z], [0.012, 0.03, 0.012], STEEL, { rx: -0.2 }),
  b([0, y - 0.016, z - 0.02], [0.012, 0.01, 0.06], STEEL, { d: true }),
  b([0, y - 0.004, z - 0.05], [0.012, 0.032, 0.01], STEEL, { d: true }),
];

const PARTS: Readonly<Record<WeaponId, readonly Part[]>> = {
  pulse: [
    // Split receiver, recessed bolt and telescoping stock.
    b([0, 0, -0.062], [0.052, 0.077, 0.244], BLACK),
    b([0, -0.021, -0.047], [0.062, 0.042, 0.205], STEEL),
    b([0, 0.027, -0.059], [0.066, 0.035, 0.222], PLATE),
    b([0, 0.004, 0.054], [0.067, 0.082, 0.022], STEEL),
    b([0, 0.002, 0.113], [0.038, 0.05, 0.114], BLACK),
    b([0, 0, 0.156], [0.05, 0.072, 0.11], PLATE),
    b([0, -0.01, 0.215], [0.054, 0.095, 0.03], BLACK),
    b([0, 0.049, -0.061], [0.039, 0.012, 0.204], BLACK, detail),
    b([0, 0.057, -0.083], [0.029, 0.008, 0.135], STEEL, detail),
    ...[-0.13, -0.105, -0.08].map(z => b([0, 0.062, z], [0.033, 0.005, 0.012], PLATE, detail)),
    ...[-1, 1].flatMap(s => [
      b([s * 0.029, 0.005, -0.05], [0.005, 0.009, 0.135], BLACK, detail),
      b([s * 0.032, 0.005, -0.086], [0.003, 0.005, 0.045], C.pulse, litDetail),
      b([s * 0.033, 0.027, -0.07], [0.002, 0.017, 0.132], STEEL, detail),
      ...[-0.106, -0.084, -0.062, -0.04].map(z =>
        b([s * 0.034, 0.027, z], [0.002, 0.013, 0.009], BLACK, { d: true, rx: -0.4 })),
    ]),
    // Compression rings clamp the exposed cell to the barrel jacket.
    b([0, -0.027, -0.242], [0.052, 0.034, 0.184], STEEL),
    y([0, 0.012, -0.25], 0.029, 0.152, 12, C.pulse, { glow: true }),
    ...[-0.315, -0.251, -0.184].flatMap(z => [
      y([0, 0.012, z], 0.039, 0.034, 12, BLACK),
      y([0, 0.012, z], 0.041, 0.019, 12, STEEL, detail),
    ]),
    b([0, 0.047, -0.248], [0.02, 0.013, 0.167], STEEL, detail),
    b([0, 0.059, -0.312], [0.011, 0.02, 0.012], BLACK, detail),
    b([0, 0.067, -0.305], [0.006, 0.006, 0.002], C.pulse, litDetail),
    y([0, 0.012, -0.362], 0.029, 0.068, 12, PLATE),
    y([0, 0.012, -0.446], 0.016, 0.105, 12, BLACK),
    y([0, 0.012, -0.404], 0.021, 0.014, 8, STEEL, detail),
    y([0, 0.012, -0.492], 0.024, 0.056, 12, STEEL, { bore: 0.014 }),
    y([0, 0.012, -0.474], 0.025, 0.006, 12, EDGE, detail),
    b([0, -0.058, -0.065], [0.03, 0.03, 0.087], BLACK, detail),
    b([0, -0.09, -0.13], [0.036, 0.1, 0.05], STEEL, { g: 'mag', rx: -0.1 }),
    b([0, -0.135, -0.125], [0.045, 0.016, 0.058], BLACK, { d: true, g: 'mag', rx: -0.1 }),
    ...grip(0.01, 0.04, BLACK),
    ...trigger(-0.03, -0.062),
  ],
  shotgun: [
    b([0, 0, -0.06], [0.075, 0.1, 0.26], BLACK),
    b([0, -0.02, 0.15], [0.05, 0.09, 0.2], STEEL, { rx: 0.1 }),
    b([0, -0.03, 0.255], [0.052, 0.11, 0.025], BLACK, { d: true, rx: 0.1 }),
    b([0, 0.011, -0.183], [0.105, 0.083, 0.05], STEEL),
    // Twin breech blocks with inset shell indicators and separate chokes.
    ...[-1, 1].flatMap(s => [
      b([s * 0.023, 0.021, -0.052], [0.041, 0.076, 0.202], PLATE),
      b([s * 0.023, 0.058, -0.065], [0.022, 0.007, 0.14], BLACK, detail),
      b([s * 0.023, 0.062, -0.069], [0.011, 0.003, 0.099], C.shotgun, { glow: true }),
      b([s * 0.044, 0.019, -0.065], [0.003, 0.026, 0.12], BLACK, detail),
      b([s * 0.046, 0.019, -0.039], [0.002, 0.014, 0.053], C.shotgun, litDetail),
      y([s * 0.029, 0.025, -0.36], 0.025, 0.334, 12, PLATE),
      y([s * 0.029, 0.025, -0.232], 0.027, 0.032, 12, BLACK, detail),
      y([s * 0.029, 0.025, -0.498], 0.027, 0.018, 12, C.shotgun, { glow: true }),
      y([s * 0.029, 0.025, -0.546], 0.029, 0.068, 12, STEEL, { bore: 0.022 }),
      y([s * 0.029, 0.025, -0.56], 0.03, 0.009, 12, BLACK, detail),
    ]),
    ...[-1, 1].flatMap(s => [
      b([s * 0.037, 0.048, -0.37], [0.008, 0.006, 0.193], STEEL, detail),
      b([s * 0.037, 0.051, -0.37], [0.005, 0.002, 0.137], EDGE, detail),
      ...[-0.117, -0.092].map(z => b([s * 0.046, 0.019, z], [0.003, 0.019, 0.011], PLATE, detail)),
    ]),
    b([0, 0.019, -0.41], [0.012, 0.015, 0.291], BLACK, detail),
    b([0, 0.044, -0.539], [0.014, 0.038, 0.019], STEEL, detail),
    b([0, 0.065, -0.539], [0.007, 0.005, 0.011], C.shotgun, litDetail),
    b([0, -0.022, -0.323], [0.04, 0.043, 0.298], STEEL),
    ...grip(0.02, 0.05, BLACK, -0.08, 0.125),
    ...trigger(-0.02, -0.062),
    b([0, -0.035, -0.31], [0.102, 0.05, 0.16], BLACK, { g: 'pump' }),
    ...[-2, -1, 0, 1, 2].map(i =>
      b([0, -0.034, -0.31 + 0.028 * i], [0.111, 0.058, 0.017], STEEL, { g: 'pump', d: true })),
    b([0, -0.033, -0.381], [0.114, 0.062, 0.012], C.shotgun, { g: 'pump' }),
  ],
  plasma: [
    // Pressure vessel with three luminous chambers and dark isolation gaskets.
    y([0, 0.01, -0.12], 0.048, 0.21, 12, BLACK, detail),
    ...[-0.184, -0.12, -0.056].map(z => y([0, 0.01, z], 0.052, 0.052, 12, C.plasma, { glow: true })),
    ...[-0.152, -0.088].flatMap(z => [
      y([0, 0.01, z], 0.058, 0.013, 12, STEEL),
      y([0, 0.01, z], 0.059, 0.005, 12, EDGE, detail),
    ]),
    ...[-0.23, -0.01].flatMap(z => [
      y([0, 0.01, z], 0.072, 0.042, 16, BLACK),
      y([0, 0.01, z], 0.075, 0.024, 16, PLATE, detail),
    ]),
    ...[-1, 1].flatMap(s => [
      b([s * 0.046, 0.056, -0.12], [0.016, 0.016, 0.22], PLATE),
      b([s * 0.046, -0.036, -0.12], [0.016, 0.016, 0.22], STEEL),
      b([s * 0.046, 0.065, -0.12], [0.006, 0.003, 0.156], BLACK, detail),
    ]),
    y([0, 0.01, 0.04], 0.052, 0.06, 16, STEEL),
    y([0, 0.01, 0.072], 0.044, 0.016, 16, BLACK, detail),
    y([0, 0.01, 0.086], 0.033, 0.016, 12, PLATE, detail),
    y([0, 0.01, 0.095], 0.022, 0.006, 12, BLACK, detail),
    y([0, 0.01, 0.099], 0.011, 0.003, 12, C.plasma, litDetail),
    b([0, -0.047, -0.117], [0.039, 0.037, 0.17], STEEL),
    ...grip(0.005, 0.045, BLACK),
    ...trigger(-0.025, -0.065),
    ...[[0, 0.062], [-0.05, -0.022], [0.05, -0.022]].flatMap(([x, h]) => [
      b([x, h, -0.31], [0.018, 0.018, 0.16], PLATE),
      b([x, h, -0.28], [0.026, 0.026, 0.065], STEEL, detail),
      b([x, h, -0.396], [0.022, 0.022, 0.025], C.plasma, { glow: true }),
    ]),
    y([0, 0.01, -0.27], 0.032, 0.042, 12, STEEL, detail),
    y([0, 0.01, -0.325], 0.014, 0.083, 8, C.plasma, litDetail),
  ],
  rocket: [
    // The barrel stops behind the recessed bore. No emissive disc across the opening.
    y([0, 0.03, -0.139], 0.068, 0.49, 20, STEEL),
    y([0, 0.03, -0.47], 0.078, 0.18, 20, PLATE, { bore: 0.061 }),
    y([0, 0.03, -0.527], 0.083, 0.043, 20, BLACK, { sleeve: 0.078 }),
    y([0, 0.03, -0.539], 0.084, 0.008, 20, EDGE, { sleeve: 0.083, d: true }),
    y([0, 0.03, -0.42], 0.081, 0.028, 20, C.rocket, { glow: true, sleeve: 0.078 }),
    y([0, 0.03, -0.326], 0.071, 0.099, 20, BLACK, detail),
    y([0, 0.03, -0.283], 0.074, 0.016, 20, C.rocket, { glow: true }),
    y([0, 0.03, -0.18], 0.072, 0.166, 20, PLATE),
    y([0, 0.03, -0.08], 0.0735, 0.018, 20, C.rocket, { glow: true }),
    y([0, 0.03, -0.055], 0.076, 0.022, 20, BLACK, detail),
    y([0, 0.03, 0.12], 0.086, 0.06, 20, PLATE),
    y([0, 0.03, 0.162], 0.068, 0.038, 12, BLACK, detail),
    y([0, 0.03, 0.188], 0.06, 0.022, 14, STEEL, detail),
    b([0, -0.07, -0.1], [0.09, 0.08, 0.22], BLACK),
    b([0, -0.07, -0.1], [0.094, 0.041, 0.172], STEEL, detail),
    b([0, 0.1, -0.17], [0.024, 0.022, 0.211], BLACK, detail),
    b([0, 0.113, -0.17], [0.012, 0.006, 0.17], EDGE, detail),
    b([0, 0.117, -0.52], [0.013, 0.026, 0.023], BLACK, detail),
    ...[-1, 1].flatMap(s => [
      b([s * 0.06, 0.068, -0.172], [0.013, 0.017, 0.145], STEEL, detail),
      b([s * 0.066, 0.068, -0.19], [0.004, 0.01, 0.076], C.rocket, litDetail),
    ]),
    ...grip(0.02, 0.05, BLACK, -0.105, 0.13),
    ...trigger(-0.01, -0.09),
  ],
  rail: [
    b([0, 0, -0.08], [0.06, 0.08, 0.28], BLACK),
    b([0, 0, 0.09], [0.037, 0.044, 0.097], STEEL),
    b([0, 0, 0.15], [0.045, 0.08, 0.12], PLATE),
    b([0, -0.01, 0.215], [0.049, 0.1, 0.03], BLACK, detail),
    // Split guides. Leave a continuous channel for the existing charge animation.
    ...[-1, 1].flatMap(s => [
      b([s * 0.026, 0.026, -0.42], [0.016, 0.028, 0.64], PLATE),
      b([s * 0.026, 0.041, -0.45], [0.009, 0.004, 0.55], STEEL, detail),
      ...[-0.25, -0.37, -0.49, -0.61, -0.728].flatMap(z => [
        b([s * 0.027, 0.026, z], [0.028, 0.048, 0.038], STEEL),
        b([s * 0.027, 0.026, z], [0.029, 0.05, 0.009], dim(C.rail, 0.43), detail),
      ]),
      b([s * 0.03, -0.004, -0.086], [0.015, 0.053, 0.197], PLATE),
      b([s * 0.038, 0, -0.09], [0.005, 0.03, 0.142], BLACK, detail),
      b([s * 0.041, 0, -0.09], [0.003, 0.014, 0.122], C.rail, { glow: true }),
    ]),
    b([0, 0.009, -0.47], [0.055, 0.009, 0.52], BLACK, detail),
    y([0, 0.078, -0.1], 0.02, 0.16, 10, STEEL),
    ...[-0.139, -0.058].map(z => y([0, 0.078, z], 0.0215, 0.012, 10, PLATE, detail)),
    y([0, 0.078, -0.171], 0.024, 0.04, 10, BLACK, detail),
    y([0, 0.078, -0.193], 0.017, 0.006, 10, C.rail, litDetail),
    y([0, 0.078, -0.026], 0.024, 0.032, 10, BLACK, detail),
    y([0, 0.078, -0.009], 0.015, 0.005, 10, dim(C.rail, 0.46), litDetail),
    y([0, 0.078, -0.006], 0.012, 0.003, 10, BLACK, detail),
    b([0, 0.078, -0.004], [0.005, 0.005, 0.002], C.rail, litDetail),
    b([0, 0.055, -0.1], [0.017, 0.034, 0.077], PLATE),
    ...grip(0.005, 0.04, BLACK),
    ...trigger(-0.03, -0.06),
    b([0, 0.032, -0.4375], [0.014, 0.018, 0.575], C.rail, { glow: true, g: 'charge' }),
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

  private vert(x: number, yy: number, z: number, nx: number, ny: number, nz: number, gain = 1): void {
    const dy = yy - this.cy, dz = z - this.cz;
    this.pos.push(x, this.cy + dy * this.rc - dz * this.rs, this.cz + dy * this.rs + dz * this.rc);
    this.nrm.push(nx, ny * this.rc - nz * this.rs, ny * this.rs + nz * this.rc);
    this.col.push(this.c.r * gain, this.c.g * gain, this.c.b * gain);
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
          // Exposed, machined facets catch a narrow cool highlight.
          this.c.setHex(color).lerp(edgeTint, 0.32);
          this.poly([e[0]!, e[1]!, e[2]!, e[3]!], en[0]!, en[1]!, en[2]!);
          this.c.setHex(color);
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

  /** Recess the front cap inside an opaque sleeve. The inner wall faces the axis. */
  cyl(x: number, yy: number, z: number, r: number, len: number, sides: number, color: number, bore = 0, sleeve = 0): void {
    this.c.setHex(color);
    const z0 = z - len / 2, z1 = z + len / 2;
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2, a1 = ((i + 1) / sides) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      // Radial normals on the rolled surface, sharp splits at machined lips.
      // Bake the narrow longitudinal highlights and contact darkening here,
      // including on unlit pickup copies. No extra texture or shader variant.
      const strip = (radius: number, near: number, far: number, inner: boolean) => {
        const base = this.vertexCount;
        const sign = inner ? -1 : 1;
        const side = (c: number, s: number, forward: boolean) => {
          const ridge = Math.max(0, 1 - Math.abs(s - 0.58) * 4);
          const gain = inner ? (forward ? 0.035 : 1)
            : 0.54 + 0.26 * s + 0.98 * ridge + (forward ? 0.14 : 0);
          this.vert(x + radius * c, yy + radius * s, forward ? far : near, sign * c, sign * s, 0, gain);
        };
        side(c0, s0, !inner);
        side(c0, s0, inner);
        side(c1, s1, inner);
        side(c1, s1, !inner);
        this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      };
      strip(r, z0, z1, false);
      const hole = bore || sleeve;
      if (hole) {
        const u = x + c0 * hole, v = yy + s0 * hole, w = x + c1 * hole, t = yy + s1 * hole;
        if (bore) this.c.setHex(EDGE);
        this.quad(u, v, z0, w, t, z0, x + c1 * r, yy + s1 * r, z0, x + c0 * r, yy + s0 * r, z0, 0, 0, -1);
        if (sleeve) {
          this.quad(u, v, z1, x + c0 * r, yy + s0 * r, z1, x + c1 * r, yy + s1 * r, z1, w, t, z1, 0, 0, 1);
          continue;
        }
        const back = z0 + len * 0.88;
        this.c.setHex(STEEL);
        strip(bore, z0, back, true);
        this.c.setHex(0x040608);
        this.tri(x, yy, back, w, t, back, u, v, back, 0, 0, -1);
        this.c.setHex(color);
      } else {
        this.tri(x, yy, z0, x + c1 * r, yy + s1 * r, z0, x + c0 * r, yy + s0 * r, z0, 0, 0, -1);
      }
      this.tri(x, yy, z1, x + c0 * r, yy + s0 * r, z1, x + c1 * r, yy + s1 * r, z1, 0, 0, 1);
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
    if (lod && p.g === 'pump' && pumpEnd === 0) pumpStart = gb.vertexCount;
    // Compensate for the instance tint on bot guns and the small screen
    // footprint of pickups. Preserve deep joints and all identity colours.
    const color = lod && p.color === PLATE ? EDGE : lod && p.color === STEEL ? PLATE : p.color;
    gb.setRot(p.rx ?? 0, p.p[1], p.p[2]);
    if (p.shape === 'box') {
      const m = Math.min(p.s[0], p.s[1], p.s[2]);
      // full-detail model: chamfer lit boxes thick enough to show it (glow inserts stay crisp and flat)
      if (!lod && !p.glow && m >= 0.02 && p.color !== BLACK) gb.bevelBox(p.p[0], p.p[1], p.p[2], p.s[0], p.s[1], p.s[2], color, Math.min(0.006, m * 0.22));
      else gb.box(p.p[0], p.p[1], p.p[2], p.s[0], p.s[1], p.s[2], color);
    }
    else gb.cyl(p.p[0], p.p[1], p.p[2], p.s[0], p.s[1], lod ? Math.min(p.s[2], 6) : p.s[2], color, p.bore, p.sleeve);
    if (lod && p.g === 'pump') pumpEnd = gb.vertexCount;
  }
  // The display plane stays in its existing pose. Seat it in a solid,
  // chamfered bezel with a support that meets the receiver.
  if (which === 'body' || which === 'full') {
    const { p: [x, y, z], rx } = WEAPON_DISPLAY[id];
    gb.setRot(0, y, z);
    const base = { pulse: 0.044, shotgun: 0.042, plasma: 0.066, rocket: 0.108, rail: 0.032 }[id];
    gb.bevelBox(x, (base + y - 0.009) / 2, z - 0.009, 0.039, y - base - 0.009, 0.038, STEEL, 0.005);
    gb.setRot(rx, y, z);
    gb.bevelBox(x, y, z - 0.008, 0.082, 0.047, 0.014, BLACK, 0.003);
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
  return (litMat ??= registerPersistentMaterial(new MeshLambertMaterial({ vertexColors: true, emissive: 0x080b10 })));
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
