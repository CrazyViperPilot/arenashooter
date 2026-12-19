// Ray vs capsule and segment helpers for hitscan against actor hit capsules (ARCHITECTURE §4.7). Allocation-free.
import type { Vector3 } from 'three';

/**
 * Distance along `dir` (unit) to the first intersection with the capsule (segment a→b, `radius`), or -1 when the
 * ray misses or the hit is farther than `maxDist`. An origin already inside the capsule returns 0.
 */
export function rayCapsule(origin: Vector3, dir: Vector3, maxDist: number, a: Vector3, b: Vector3, radius: number): number {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const mx = origin.x - a.x, my = origin.y - a.y, mz = origin.z - a.z;
  const dd = dx * dx + dy * dy + dz * dz;
  const md = mx * dx + my * dy + mz * dz;
  const r2 = radius * radius;

  // Inside test: distance from origin to the segment.
  let s = dd > 1e-12 ? md / dd : 0;
  s = s < 0 ? 0 : s > 1 ? 1 : s;
  const cx = mx - dx * s, cy = my - dy * s, cz = mz - dz * s;
  if (cx * cx + cy * cy + cz * cz <= r2) return 0;

  const nn = dir.x * dir.x + dir.y * dir.y + dir.z * dir.z;
  let best = Infinity;

  // Side surface of the infinite cylinder, valid where the hit projects onto the segment.
  if (dd > 1e-12) {
    const nd = dir.x * dx + dir.y * dy + dir.z * dz;
    const mn = mx * dir.x + my * dir.y + mz * dir.z;
    const A = dd * nn - nd * nd;
    if (A > 1e-12) {
      const B = dd * mn - md * nd;
      const C = dd * (mx * mx + my * my + mz * mz - r2) - md * md;
      const disc = B * B - A * C;
      if (disc >= 0) {
        const t = (-B - Math.sqrt(disc)) / A;
        if (t >= 0) {
          const along = md + t * nd;
          if (along >= 0 && along <= dd && t < best) best = t;
        }
      }
    }
  }

  // End spheres.
  best = raySphere(mx, my, mz, dir, nn, r2, best);
  best = raySphere(origin.x - b.x, origin.y - b.y, origin.z - b.z, dir, nn, r2, best);

  const dist = best * Math.sqrt(nn);
  return best !== Infinity && dist <= maxDist ? dist : -1;
}

/** Entry parameter of the ray against a sphere at relative offset (mx,my,mz) from the origin; returns min(best, t). */
function raySphere(mx: number, my: number, mz: number, dir: Vector3, nn: number, r2: number, best: number): number {
  const b = mx * dir.x + my * dir.y + mz * dir.z;
  const c = mx * mx + my * my + mz * mz - r2;
  if (c > 0 && b > 0) return best;
  const disc = b * b - nn * c;
  if (disc < 0) return best;
  const t = (-b - Math.sqrt(disc)) / nn;
  return t >= 0 && t < best ? t : best;
}

/** Closest point to `p` on the segment a→b, written to `out`. */
export function closestPointOnSegment(a: Vector3, b: Vector3, p: Vector3, out: Vector3): Vector3 {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const dd = dx * dx + dy * dy + dz * dz;
  let t = dd > 1e-12 ? ((p.x - a.x) * dx + (p.y - a.y) * dy + (p.z - a.z) * dz) / dd : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return out.set(a.x + dx * t, a.y + dy * t, a.z + dz * t);
}
