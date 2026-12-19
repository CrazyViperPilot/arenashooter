// Greybox procedural weapon models (ARCHITECTURE §9.1). Local space: grip at the origin, barrel along -Z.
// T2.5 replaces the part lists with final silhouettes; the three builders keep their signatures.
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
interface Part {
  shape: PartShape;
  /** centre */
  p: readonly [number, number, number];
  /** box: size x,y,z. cyl (axis Z): [radius, length, sides]. */
  s: readonly [number, number, number];
  color: number;
  glow?: boolean;
}

const GUN = 0x2b303a;
const GUN2 = 0x464d5a;

const PARTS: Readonly<Record<WeaponId, readonly Part[]>> = {
  pulse: [
    { shape: 'box', p: [0, 0, -0.1], s: [0.06, 0.09, 0.34], color: GUN },
    { shape: 'cyl', p: [0, 0.015, -0.38], s: [0.018, 0.24, 8], color: GUN2 },
    { shape: 'box', p: [0, 0.058, -0.12], s: [0.02, 0.014, 0.3], color: GUN2 },
    { shape: 'box', p: [0, -0.09, 0.03], s: [0.045, 0.11, 0.05], color: GUN2 },
    { shape: 'box', p: [0, -0.07, -0.1], s: [0.04, 0.09, 0.06], color: GUN2 },
    { shape: 'box', p: [0, 0.015, -0.2], s: [0.07, 0.07, 0.018], color: WEAPONS.pulse.color, glow: true },
    { shape: 'box', p: [0, 0.015, -0.27], s: [0.07, 0.07, 0.018], color: WEAPONS.pulse.color, glow: true },
    { shape: 'box', p: [0, 0.015, -0.34], s: [0.07, 0.07, 0.018], color: WEAPONS.pulse.color, glow: true },
  ],
  shotgun: [
    { shape: 'box', p: [0, 0, -0.08], s: [0.08, 0.1, 0.3], color: GUN },
    { shape: 'cyl', p: [-0.028, 0.02, -0.38], s: [0.025, 0.36, 8], color: GUN2 },
    { shape: 'cyl', p: [0.028, 0.02, -0.38], s: [0.025, 0.36, 8], color: GUN2 },
    { shape: 'box', p: [0, -0.04, -0.3], s: [0.09, 0.05, 0.14], color: GUN2 },
    { shape: 'box', p: [0, -0.09, 0.03], s: [0.05, 0.11, 0.05], color: GUN2 },
    { shape: 'box', p: [0, 0.055, -0.1], s: [0.085, 0.012, 0.2], color: WEAPONS.shotgun.color, glow: true },
  ],
  plasma: [
    { shape: 'cyl', p: [0, 0.01, -0.12], s: [0.06, 0.24, 8], color: GUN },
    { shape: 'box', p: [0, -0.08, 0.02], s: [0.045, 0.1, 0.05], color: GUN2 },
    { shape: 'box', p: [0, 0.01, -0.29], s: [0.03, 0.03, 0.12], color: GUN2 },
    { shape: 'box', p: [-0.05, 0.01, -0.3], s: [0.012, 0.03, 0.14], color: GUN2 },
    { shape: 'box', p: [0.05, 0.01, -0.3], s: [0.012, 0.03, 0.14], color: GUN2 },
    { shape: 'cyl', p: [0, 0.01, -0.12], s: [0.04, 0.26, 8], color: WEAPONS.plasma.color, glow: true },
  ],
  rocket: [
    { shape: 'cyl', p: [0, 0.02, -0.2], s: [0.065, 0.6, 8], color: GUN },
    { shape: 'box', p: [0, -0.05, -0.08], s: [0.07, 0.07, 0.16], color: GUN2 },
    { shape: 'box', p: [0, -0.1, 0.03], s: [0.045, 0.1, 0.05], color: GUN2 },
    { shape: 'cyl', p: [0, 0.02, -0.38], s: [0.068, 0.04, 8], color: WEAPONS.rocket.color, glow: true },
    { shape: 'cyl', p: [0, 0.02, -0.05], s: [0.068, 0.04, 8], color: WEAPONS.rocket.color, glow: true },
  ],
  rail: [
    { shape: 'box', p: [0, 0, -0.1], s: [0.06, 0.08, 0.3], color: GUN },
    { shape: 'box', p: [-0.022, 0.02, -0.42], s: [0.014, 0.022, 0.6], color: GUN2 },
    { shape: 'box', p: [0.022, 0.02, -0.42], s: [0.014, 0.022, 0.6], color: GUN2 },
    { shape: 'box', p: [0, -0.09, 0.03], s: [0.045, 0.11, 0.05], color: GUN2 },
    { shape: 'box', p: [0, 0.02, -0.3], s: [0.03, 0.012, 0.04], color: WEAPONS.rail.color, glow: true },
    { shape: 'box', p: [0, 0.02, -0.42], s: [0.03, 0.012, 0.04], color: WEAPONS.rail.color, glow: true },
    { shape: 'box', p: [0, 0.02, -0.54], s: [0.03, 0.012, 0.04], color: WEAPONS.rail.color, glow: true },
  ],
};

/** Barrel tip in weapon-local space (tracer origin, muzzle flash). Plain tuples: BotViews reads them per frame. */
export const WEAPON_MUZZLE: Readonly<Record<WeaponId, readonly [number, number, number]>> = {
  pulse: [0, 0.015, -0.51],
  shotgun: [0, 0.02, -0.56],
  plasma: [0, 0.01, -0.37],
  rocket: [0, 0.02, -0.5],
  rail: [0, 0.02, -0.72],
};

type Which = 'all' | 'body' | 'glow';

class GeoBuilder {
  private pos: number[] = [];
  private nrm: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  private readonly c = new Color();

  private quad(
    ax: number, ay: number, az: number, bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number, dx: number, dy: number, dz: number,
    nx: number, ny: number, nz: number,
  ): void {
    const base = this.pos.length / 3;
    this.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
    for (let i = 0; i < 4; i++) {
      this.nrm.push(nx, ny, nz);
      this.col.push(this.c.r, this.c.g, this.c.b);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, color: number): void {
    this.c.setHex(color);
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const x0 = x - hx, x1 = x + hx, y0 = y - hy, y1 = y + hy, z0 = z - hz, z1 = z + hz;
    this.quad(x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1, 1, 0, 0); // +x
    this.quad(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, -1, 0, 0); // -x
    this.quad(x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0, 0, 1, 0); // +y
    this.quad(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1, 0, -1, 0); // -y
    this.quad(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, 0, 0, 1); // +z
    this.quad(x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0, 0, 0, -1); // -z
  }

  /** Cylinder along Z (radius, length, sides), closed with end caps. */
  cyl(x: number, y: number, z: number, r: number, len: number, sides: number, color: number): void {
    this.c.setHex(color);
    const z0 = z - len / 2, z1 = z + len / 2;
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2, a1 = ((i + 1) / sides) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const am = (a0 + a1) / 2;
      this.quad(
        x + c0 * r, y + s0 * r, z1, x + c1 * r, y + s1 * r, z1, x + c1 * r, y + s1 * r, z0, x + c0 * r, y + s0 * r, z0,
        Math.cos(am), Math.sin(am), 0,
      );
      // caps (degenerate quad = triangle fan slice)
      this.quad(x, y, z1, x + c0 * r, y + s0 * r, z1, x + c1 * r, y + s1 * r, z1, x, y, z1, 0, 0, 1);
      this.quad(x, y, z0, x + c1 * r, y + s1 * r, z0, x + c0 * r, y + s0 * r, z0, x, y, z0, 0, 0, -1);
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

function buildGeometry(id: WeaponId, which: Which): BufferGeometry {
  const b = new GeoBuilder();
  for (const p of PARTS[id]) {
    if (which === 'body' && p.glow) continue;
    if (which === 'glow' && !p.glow) continue;
    if (p.shape === 'box') b.box(p.p[0], p.p[1], p.p[2], p.s[0], p.s[1], p.s[2], p.color);
    else b.cyl(p.p[0], p.p[1], p.p[2], p.s[0], p.s[1], p.s[2], p.color);
  }
  return b.build();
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
  return (litMat ??= new MeshLambertMaterial({ vertexColors: true }));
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
}

/** First-person model: lit body mesh + unlit glow mesh. Geometry and materials are shared module caches. */
export function buildViewmodel(id: WeaponId): ViewmodelModel {
  const root = new Group();
  root.name = `viewmodel.${id}`;
  const body = new Mesh(geo(id, 'body'), lit());
  const glowMesh = new Mesh(geo(id, 'glow'), glow());
  body.frustumCulled = false;
  glowMesh.frustumCulled = false;
  root.add(body, glowMesh);
  const muzzle = new Object3D();
  muzzle.name = 'muzzle';
  const m = WEAPON_MUZZLE[id];
  muzzle.position.set(m[0], m[1], m[2]);
  root.add(muzzle);
  return { id, root, muzzle };
}

/** Single merged unlit mesh (vertex colours) for pickup views; instance it, do not clone per pickup. */
export function buildPickupModel(id: WeaponId): Mesh {
  const mesh = new Mesh(geo(id, 'all'), unlit());
  mesh.name = `pickup.${id}`;
  return mesh;
}

/** Single merged lit mesh for bots' held weapons (BotViews instances its geometry/material). */
export function buildBotWeapon(id: WeaponId): Mesh {
  const mesh = new Mesh(geo(id, 'all'), lit());
  mesh.name = `botweapon.${id}`;
  return mesh;
}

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
