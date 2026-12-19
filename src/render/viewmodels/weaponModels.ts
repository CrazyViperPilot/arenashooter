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
} from 'three';
import { WEAPONS } from '../../config/weapons';
import type { WeaponId } from '../../core/types';
import { WEAPON_ORDER } from '../../core/types';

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
const RAKE = -0.35; // grip handle leans back (+Z at its lower end) ~20°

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

const PARTS: Readonly<Record<WeaponId, readonly Part[]>> = {
  pulse: [
    b([0, 0, -0.12], [0.058, 0.085, 0.36], GUN),
    b([0, 0.0, 0.14], [0.044, 0.07, 0.12], GUN2),
    b([0, 0.012, -0.33], [0.05, 0.05, 0.16], GUN2),
    y([0, 0.012, -0.44], 0.014, 0.14, 8, DARK),
    b([0, 0.05, -0.14], [0.026, 0.014, 0.34], GUN2, { d: true }),
    b([0, 0.066, -0.06], [0.03, 0.026, 0.07], DARK, { d: true }),
    b([0, -0.1, 0.035], [0.04, 0.1, 0.045], GUN2, { rx: RAKE }),
    b([0, -0.058, -0.06], [0.03, 0.03, 0.09], DARK, { d: true }),
    b([0, -0.09, -0.13], [0.036, 0.1, 0.05], DARK, { g: 'mag', rx: -0.1 }),
    // cyan coil rings + side strips (emissive)
    b([0, 0.012, -0.2], [0.07, 0.07, 0.014], C.pulse, { glow: true }),
    b([0, 0.012, -0.26], [0.07, 0.07, 0.014], C.pulse, { glow: true }),
    b([0, 0.012, -0.32], [0.07, 0.07, 0.014], C.pulse, { glow: true }),
    b([0.031, 0, -0.1], [0.004, 0.02, 0.18], C.pulse, { glow: true, d: true }),
    b([-0.031, 0, -0.1], [0.004, 0.02, 0.18], C.pulse, { glow: true, d: true }),
  ],
  shotgun: [
    b([0, 0, -0.06], [0.075, 0.1, 0.26], GUN),
    b([0, -0.02, 0.15], [0.05, 0.09, 0.2], GUN2, { rx: 0.1 }),
    y([-0.027, 0.025, -0.37], 0.026, 0.4, 10, GUN2),
    y([0.027, 0.025, -0.37], 0.026, 0.4, 10, GUN2),
    b([0, 0.05, -0.3], [0.03, 0.012, 0.3], DARK, { d: true }),
    b([0, -0.045, -0.2], [0.05, 0.03, 0.1], DARK, { d: true }),
    b([0, -0.105, 0.035], [0.05, 0.11, 0.05], GUN2, { rx: RAKE }),
    b([0, -0.035, -0.31], [0.092, 0.05, 0.16], DARK, { g: 'pump' }),
    b([0, -0.035, -0.31], [0.096, 0.01, 0.12], GUN2, { g: 'pump', d: true }),
    // amber bands + top strip
    b([0, 0.025, -0.52], [0.125, 0.075, 0.016], C.shotgun, { glow: true }),
    b([0, 0.025, -0.2], [0.125, 0.075, 0.016], C.shotgun, { glow: true }),
    b([0, 0.056, -0.04], [0.07, 0.012, 0.2], C.shotgun, { glow: true }),
  ],
  plasma: [
    y([0, 0.01, -0.12], 0.062, 0.22, 12, GUN),
    y([0, 0.01, 0.0], 0.046, 0.1, 10, GUN2),
    y([0, 0.01, -0.23], 0.074, 0.03, 12, GUN2),
    y([0, 0.01, -0.01], 0.074, 0.03, 12, GUN2),
    b([0, 0.07, -0.16], [0.02, 0.025, 0.12], DARK, { d: true }),
    b([0, -0.09, 0.03], [0.045, 0.1, 0.05], GUN2, { rx: RAKE }),
    b([0, -0.045, -0.12], [0.04, 0.05, 0.1], DARK, { d: true }),
    // three emitter prongs
    b([0, 0.062, -0.31], [0.014, 0.014, 0.16], GUN2),
    b([-0.05, -0.022, -0.31], [0.014, 0.014, 0.16], GUN2),
    b([0.05, -0.022, -0.31], [0.014, 0.014, 0.16], GUN2),
    // violet core + prong tips
    y([0, 0.01, -0.12], 0.044, 0.28, 10, C.plasma, { glow: true }),
    b([0, 0.062, -0.395], [0.02, 0.02, 0.02], C.plasma, { glow: true }),
    b([-0.05, -0.022, -0.395], [0.02, 0.02, 0.02], C.plasma, { glow: true }),
    b([0.05, -0.022, -0.395], [0.02, 0.02, 0.02], C.plasma, { glow: true }),
    y([0, 0.01, -0.32], 0.012, 0.1, 6, C.plasma, { glow: true, d: true }),
  ],
  rocket: [
    y([0, 0.03, -0.2], 0.07, 0.62, 12, GUN),
    y([0, 0.03, -0.52], 0.082, 0.05, 12, GUN2),
    y([0, 0.03, 0.12], 0.086, 0.06, 12, GUN2),
    b([0, -0.07, -0.1], [0.09, 0.08, 0.22], DARK),
    b([0, -0.07, -0.1], [0.094, 0.02, 0.12], GUN2, { d: true }),
    b([0, 0.115, -0.15], [0.016, 0.034, 0.1], DARK, { d: true }),
    b([0, 0.095, 0.0], [0.04, 0.02, 0.04], DARK, { d: true }),
    b([0, -0.115, 0.04], [0.045, 0.11, 0.05], GUN2, { rx: RAKE }),
    // red bands
    y([0, 0.03, -0.08], 0.0735, 0.03, 12, C.rocket, { glow: true }),
    y([0, 0.03, -0.3], 0.0735, 0.03, 12, C.rocket, { glow: true }),
    y([0, 0.03, -0.44], 0.0735, 0.03, 12, C.rocket, { glow: true }),
    y([0, 0.03, -0.548], 0.05, 0.006, 10, C.rocket, { glow: true, d: true }),
  ],
  rail: [
    b([0, 0, -0.08], [0.06, 0.08, 0.28], GUN),
    b([0, 0.0, 0.15], [0.04, 0.08, 0.12], GUN2),
    b([-0.026, 0.026, -0.42], [0.016, 0.026, 0.64], GUN2),
    b([0.026, 0.026, -0.42], [0.016, 0.026, 0.64], GUN2),
    b([0, 0.012, -0.5], [0.05, 0.01, 0.4], DARK, { d: true }),
    y([0, 0.078, -0.1], 0.02, 0.16, 8, DARK, { d: true }),
    y([0, 0.078, -0.185], 0.015, 0.012, 8, C.rail, { glow: true, d: true }),
    b([0, -0.1, 0.03], [0.042, 0.11, 0.045], GUN2, { rx: RAKE }),
    // static dim coil rings (lit, tinted) + front clamp
    b([0, 0.026, -0.25], [0.07, 0.05, 0.014], dim(C.rail, 0.5), { d: true }),
    b([0, 0.026, -0.37], [0.07, 0.05, 0.014], dim(C.rail, 0.5), { d: true }),
    b([0, 0.026, -0.49], [0.07, 0.05, 0.014], dim(C.rail, 0.5), { d: true }),
    b([0, 0.026, -0.61], [0.07, 0.05, 0.014], dim(C.rail, 0.5), { d: true }),
    b([0, 0.026, -0.73], [0.07, 0.05, 0.02], GUN2),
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

  /** Cylinder along Z (radius, length, sides), closed with end caps: 4 triangles per side. */
  cyl(x: number, yy: number, z: number, r: number, len: number, sides: number, color: number): void {
    this.c.setHex(color);
    const z0 = z - len / 2, z1 = z + len / 2;
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2, a1 = ((i + 1) / sides) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const am = (a0 + a1) / 2;
      this.quad(
        x + c0 * r, yy + s0 * r, z1, x + c1 * r, yy + s1 * r, z1, x + c1 * r, yy + s1 * r, z0, x + c0 * r, yy + s0 * r, z0,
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
  for (const p of PARTS[id]) {
    if (!includes(p, which)) continue;
    if (lod && p.d) continue;
    gb.setRot(p.rx ?? 0, p.p[1], p.p[2]);
    if (p.shape === 'box') gb.box(p.p[0], p.p[1], p.p[2], p.s[0], p.s[1], p.s[2], p.color);
    else gb.cyl(p.p[0], p.p[1], p.p[2], p.s[0], p.s[1], lod ? Math.min(p.s[2], 6) : p.s[2], p.color);
  }
  const g = gb.build();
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
let glowMat: MeshBasicMaterial | null = null;
let pickupMat: MeshBasicMaterial | null = null;
function lit(): MeshLambertMaterial {
  // small emissive lift keeps shadowed sides readable without an env map
  return (litMat ??= new MeshLambertMaterial({ vertexColors: true, emissive: 0x2a313c }));
}
function glow(): MeshBasicMaterial {
  return (glowMat ??= new MeshBasicMaterial({ vertexColors: true }));
}
function unlit(): MeshBasicMaterial {
  return (pickupMat ??= new MeshBasicMaterial({ vertexColors: true }));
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
  const mesh = new Mesh(geo(id, 'all'), lit());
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
  litMat?.dispose();
  glowMat?.dispose();
  pickupMat?.dispose();
  litMat = glowMat = pickupMat = null;
}

export const ALL_WEAPON_IDS: readonly WeaponId[] = WEAPON_ORDER;
