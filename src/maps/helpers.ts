// Map authoring helpers (ARCHITECTURE §3 maps/helpers.ts). Pure data builders, no three.js.
import type { Vec3T } from '../core/types';
import type { BoxPrim, CylinderPrim, MatSlot, ObbPrim, PrimBase, Prim, PrismPrim, RampDir, RampPrim, StairsPrim } from './MapDef';

/** Optional prim flags (everything in PrimBase except `mat`). */
export type PrimOpts = Partial<Omit<PrimBase, 'mat'>>;

export function box(min: Vec3T, max: Vec3T, mat: MatSlot, opts: PrimOpts & Pick<BoxPrim, 'skinXZ'> = {}): BoxPrim {
  return { kind: 'box', min, max, mat, ...opts };
}

export function ramp(min: Vec3T, max: Vec3T, up: RampDir, mat: MatSlot, opts: PrimOpts = {}): RampPrim {
  return { kind: 'ramp', min, max, up, mat, ...opts };
}

export function stairs(min: Vec3T, max: Vec3T, up: RampDir, steps: number, mat: MatSlot, opts: PrimOpts = {}): StairsPrim {
  return { kind: 'stairs', min, max, up, steps, mat, ...opts };
}

export function cylinder(base: Vec3T, radius: number, height: number, mat: MatSlot, opts: PrimOpts & Pick<CylinderPrim, 'sides' | 'skinInset'> = {}): CylinderPrim {
  return { kind: 'cylinder', base, radius, height, mat, ...opts };
}

export function obb(center: Vec3T, half: Vec3T, yawDeg: number, mat: MatSlot, opts: PrimOpts = {}): ObbPrim {
  return { kind: 'obb', center, half, yawDeg, mat, ...opts };
}

/** Upright convex solid: outline in x / z at `y0`, scaled by `taper` about `centre` and shifted by `lean` at `y1`. */
export function prism(outline: readonly (readonly [number, number])[], y0: number, y1: number, mat: MatSlot, opts: PrimOpts & { taper?: number; lean?: readonly [number, number]; centre?: readonly [number, number] } = {}): PrismPrim {
  const { taper = 1, lean = [0, 0], centre, ...rest } = opts;
  const [cx, cz] = centre ?? [0, 1].map((k) => outline.reduce((s, p) => s + p[k]!, 0) / outline.length) as [number, number];
  return {
    kind: 'prism', mat, ...rest,
    a: outline.map(([x, z]): Vec3T => [x, y0, z]),
    b: outline.map(([x, z]): Vec3T => [cx + (x - cx) * taper + lean[0], y1, cz + (z - cz) * taper + lean[1]]),
  };
}

/** Convex section in the plane across `axis` (z / y for x, x / y for z), drawn out from `from` to `to`. */
export function extrude(axis: 'x' | 'z', section: readonly (readonly [number, number])[], from: number, to: number, mat: MatSlot, opts: PrimOpts = {}): PrismPrim {
  const at = (h: number): Vec3T[] => section.map(([u, y]) => (axis === 'x' ? [h, y, u] : [u, y, h]));
  return { kind: 'prism', mat, ...opts, a: at(from), b: at(to) };
}

/** Solid slab: footprint centred on (cx, cz), top surface at `topY`, extending `thickness` downwards. */
export function platform(cx: number, cz: number, w: number, d: number, topY: number, thickness: number, mat: MatSlot, opts: PrimOpts = {}): BoxPrim {
  return box([cx - w / 2, topY - thickness, cz - d / 2], [cx + w / 2, topY, cz + d / 2], mat, opts);
}

const FLIP: Record<RampDir, RampDir> = { '+x': '-x', '-x': '+x', '+z': '-z', '-z': '+z' };

function mapPrim(p: Prim, pt: (v: Vec3T) => Vec3T, dir: (d: RampDir) => RampDir, yaw: (deg: number) => number): Prim {
  switch (p.kind) {
    case 'box': {
      const a = pt(p.min);
      const b = pt(p.max);
      return { ...p, min: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])], max: [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])] };
    }
    case 'ramp':
    case 'stairs': {
      const a = pt(p.min);
      const b = pt(p.max);
      return { ...p, up: dir(p.up), min: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])], max: [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])] };
    }
    case 'cylinder':
      return { ...p, base: pt(p.base) };
    case 'obb':
      return { ...p, center: pt(p.center), yawDeg: yaw(p.yawDeg) };
    case 'prism':
      return { ...p, a: p.a.map(pt), b: p.b.map(pt) };
  }
}

/** Copies of `prims` rotated 180° about the vertical axis through (cx, cz). Originals are not included. */
export function rotate180(prims: readonly Prim[], cx = 0, cz = 0): Prim[] {
  return prims.map((p) =>
    mapPrim(p, (v) => [2 * cx - v[0], v[1], 2 * cz - v[2]], (d) => FLIP[d], (y) => y + 180),
  );
}

/** Copies of `prims` mirrored across the plane x = cx. Originals are not included. */
export function mirrorX(prims: readonly Prim[], cx = 0): Prim[] {
  return prims.map((p) =>
    mapPrim(p, (v) => [2 * cx - v[0], v[1], v[2]], (d) => (d === '+x' || d === '-x' ? FLIP[d] : d), (y) => -y),
  );
}

/** Eight copies of whatever `make` returns, placed on a circle (angle 0 = +x, counter-clockwise seen from above). */
export function ring8(cx: number, cz: number, radius: number, make: (x: number, z: number, angleDeg: number, index: number) => Prim | Prim[]): Prim[] {
  const out: Prim[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i * 45 * Math.PI) / 180;
    const r = make(cx + Math.cos(a) * radius, cz - Math.sin(a) * radius, i * 45, i);
    if (Array.isArray(r)) out.push(...r);
    else out.push(r);
  }
  return out;
}

const TURN: Record<RampDir, RampDir> = { '+x': '+z', '+z': '-x', '-x': '-z', '-z': '+x' };

/** A point after `k` quarter turns (x, z) -> (-z, x): north -> east -> south -> west. */
export function quarterTurn(p: Vec3T, k: number): Vec3T {
  let [x, , z] = p;
  for (let i = 0; i < k; i++) [x, z] = [-z + 0, x];
  return [x, p[1], z];
}

/** Copies of `prims` after `k` quarter turns about the vertical axis through the origin. Room faces and skins turn along. */
export function rotateQuarter(prims: readonly Prim[], k: number): Prim[] {
  let out = prims.slice();
  for (let i = 0; i < k; i++) {
    out = out.map((p) => {
      const q = mapPrim(p, (v) => quarterTurn(v, 1), (d) => TURN[d], (y) => y - 90);
      if (q.kind === 'box' && q.skinXZ) q.skinXZ = [q.skinXZ[1], q.skinXZ[0]];
      if (q.roomFace !== undefined && q.roomFace !== '-y' && q.roomFace !== '+y') q.roomFace = TURN[q.roomFace];
      return q;
    });
  }
  return out;
}
