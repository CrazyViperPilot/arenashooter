// Convex brushes for Quake-style collision (ARCHITECTURE §4.7, §7.1).
// Plane i: (planes[4i], planes[4i+1], planes[4i+2]) · p = planes[4i+3]; a point is inside when n·p < d for all planes.
// Normals are unit length and point outward. Every builder appends the six axial planes of the brush AABB as
// bevels (skipped when an equal plane already exists) so box traces behave correctly at edges and corners.
import { Vector3 } from 'three';
import type { SurfaceKind, Vec3T } from '../../core/types';
import type { RampDir } from '../../maps/MapDef';

export type { RampDir };

export interface Brush {
  readonly planes: Float64Array;
  readonly planeCount: number;
  readonly min: Vector3;
  readonly max: Vector3;
  readonly surface: SurfaceKind;
}

const DUP_EPS = 1e-6;

function addPlane(list: number[], nx: number, ny: number, nz: number, d: number): void {
  const len = Math.hypot(nx, ny, nz);
  nx /= len; ny /= len; nz /= len; d /= len;
  for (let i = 0; i < list.length; i += 4) {
    if (
      Math.abs(list[i]! - nx) < DUP_EPS && Math.abs(list[i + 1]! - ny) < DUP_EPS &&
      Math.abs(list[i + 2]! - nz) < DUP_EPS && Math.abs(list[i + 3]! - d) < DUP_EPS
    ) return;
  }
  list.push(nx, ny, nz, d);
}

function finish(list: number[], min: Vector3, max: Vector3, surface: SurfaceKind): Brush {
  addPlane(list, 1, 0, 0, max.x);
  addPlane(list, -1, 0, 0, -min.x);
  addPlane(list, 0, 1, 0, max.y);
  addPlane(list, 0, -1, 0, -min.y);
  addPlane(list, 0, 0, 1, max.z);
  addPlane(list, 0, 0, -1, -min.z);
  const planes = Float64Array.from(list);
  return { planes, planeCount: planes.length / 4, min, max, surface };
}

export function brushFromBox(min: Vec3T, max: Vec3T, surface: SurfaceKind): Brush {
  return finish([], new Vector3(min[0], min[1], min[2]), new Vector3(max[0], max[1], max[2]), surface);
}

/** Solid wedge. The top surface rises in direction `up`; the low edge is at `min.y`, the high edge at `max.y`. */
export function brushFromRamp(min: Vec3T, max: Vec3T, up: RampDir, surface: SurfaceKind): Brush {
  const [x0, y0, z0] = min;
  const [x1, y1, z1] = max;
  const h = y1 - y0;
  const list: number[] = [];
  addPlane(list, 0, -1, 0, -y0); // bottom
  if (up === '+x' || up === '-x') {
    const run = x1 - x0;
    addPlane(list, 0, 0, 1, z1);
    addPlane(list, 0, 0, -1, -z0);
    if (up === '+x') {
      addPlane(list, 1, 0, 0, x1); // back (high end)
      addPlane(list, -h, run, 0, run * y0 - h * x0); // slope
    } else {
      addPlane(list, -1, 0, 0, -x0);
      addPlane(list, h, run, 0, run * y0 + h * x1);
    }
  } else {
    const run = z1 - z0;
    addPlane(list, 1, 0, 0, x1);
    addPlane(list, -1, 0, 0, -x0);
    if (up === '+z') {
      addPlane(list, 0, 0, 1, z1);
      addPlane(list, 0, run, -h, run * y0 - h * z0);
    } else {
      addPlane(list, 0, 0, -1, -z0);
      addPlane(list, 0, run, h, run * y0 + h * z1);
    }
  }
  return finish(list, new Vector3(x0, y0, z0), new Vector3(x1, y1, z1), surface);
}

/**
 * Prism with `sides` vertical planes tangent to the circle of `radius` (the collider is never smaller than the
 * visual cylinder), the first plane facing +x, plus top and bottom.
 */
export function brushFromCylinder(base: Vec3T, radius: number, height: number, sides: number, surface: SurfaceKind): Brush {
  const list: number[] = [];
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const vertexR = radius / Math.cos(Math.PI / sides);
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const nx = Math.cos(a), nz = Math.sin(a);
    addPlane(list, nx, 0, nz, nx * base[0] + nz * base[2] + radius);
    const va = a + Math.PI / sides;
    const vx = base[0] + Math.cos(va) * vertexR, vz = base[2] + Math.sin(va) * vertexR;
    if (vx < minX) minX = vx;
    if (vx > maxX) maxX = vx;
    if (vz < minZ) minZ = vz;
    if (vz > maxZ) maxZ = vz;
  }
  addPlane(list, 0, 1, 0, base[1] + height);
  addPlane(list, 0, -1, 0, -base[1]);
  return finish(list, new Vector3(minX, base[1], minZ), new Vector3(maxX, base[1] + height, maxZ), surface);
}

/**
 * Box rotated about +Y by `yawDeg` (same sense as `Object3D.rotation.y`: local +x → (cos, 0, -sin),
 * local +z → (sin, 0, cos)).
 */
export function brushFromObb(center: Vec3T, half: Vec3T, yawDeg: number, surface: SurfaceKind): Brush {
  const t = (yawDeg * Math.PI) / 180;
  const c = Math.cos(t), s = Math.sin(t);
  const ax = c, az = -s; // local x axis (x, z components)
  const bx = s, bz = c; // local z axis
  const [cx, cy, cz] = center;
  const [hx, hy, hz] = half;
  const list: number[] = [];
  const dx = ax * cx + az * cz, dz = bx * cx + bz * cz;
  addPlane(list, ax, 0, az, dx + hx);
  addPlane(list, -ax, 0, -az, -dx + hx);
  addPlane(list, bx, 0, bz, dz + hz);
  addPlane(list, -bx, 0, -bz, -dz + hz);
  addPlane(list, 0, 1, 0, cy + hy);
  addPlane(list, 0, -1, 0, -(cy - hy));
  const ex = Math.abs(c) * hx + Math.abs(s) * hz;
  const ez = Math.abs(s) * hx + Math.abs(c) * hz;
  return finish(list, new Vector3(cx - ex, cy - hy, cz - ez), new Vector3(cx + ex, cy + hy, cz + ez), surface);
}

/** Convex solid between two flat outlines with matching corners (`PrismPrim`), in any orientation. */
export function brushFromPrism(a: readonly Vec3T[], b: readonly Vec3T[], surface: SurfaceKind): Brush {
  const list: number[] = [];
  const all = [...a, ...b];
  const min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity), mid = new Vector3();
  for (const [x, y, z] of all) {
    const p = new Vector3(x, y, z);
    min.min(p); max.max(p); mid.addScaledVector(p, 1 / all.length);
  }
  const u = new Vector3(), v = new Vector3(), n = new Vector3();
  const through = (o: Vec3T, p: Vec3T, q: Vec3T): void => {
    u.set(p[0] - o[0], p[1] - o[1], p[2] - o[2]);
    v.set(q[0] - o[0], q[1] - o[1], q[2] - o[2]);
    n.crossVectors(u, v);
    if (n.lengthSq() < 1e-12) return; // an edge that has shrunk to a point
    n.normalize();
    let d = n.x * o[0] + n.y * o[1] + n.z * o[2];
    if (n.dot(mid) > d) { n.negate(); d = -d; }
    addPlane(list, n.x, n.y, n.z, d);
  };
  through(a[0]!, a[1]!, a[2]!);
  through(b[0]!, b[1]!, b[2]!);
  a.forEach((p, i) => {
    const j = (i + 1) % a.length;
    if (Math.hypot(a[j]![0] - p[0], a[j]![1] - p[1], a[j]![2] - p[2]) > 1e-6) through(p, a[j]!, b[i]!);
    else through(p, b[i]!, b[j]!);
  });
  return finish(list, min, max, surface);
}

/** True when `p` is strictly inside every plane of the brush. */
export function pointInBrush(b: Brush, p: Vector3): boolean {
  const pl = b.planes;
  for (let i = 0, n = b.planeCount * 4; i < n; i += 4) {
    if (pl[i]! * p.x + pl[i + 1]! * p.y + pl[i + 2]! * p.z >= pl[i + 3]!) return false;
  }
  return true;
}
