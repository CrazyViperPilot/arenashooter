// Axial billboards for jets, plumes and streaks: one quad whose long axis is fixed in the world and which turns about that
// axis to face the eye. Replaces the crossed quad pairs (package 8): no edge-on cross, half the overdraw, and the returned
// factor lets the owner fade the quad out when it is seen end-on (a rocket flying straight away), where it would degenerate.
import type { Matrix4, Vector3 } from 'three';

/** End-on fade: 0 when looking along the axis, 1 from ~20 degrees on. `sin` = sine of the angle between axis and view ray. */
export function axialFade(sin: number): number {
  const t = Math.min(1, Math.max(0, (sin - 0.04) / 0.3));
  return t * t * (3 - 2 * t);
}

/**
 * Writes the transform of a unit quad (XY plane, long axis = local X) that starts at (x, y, z) and extends `len` metres along
 * the unit vector (dx, dy, dz) with `width` metres across, facing `eye`. Returns the sine of the angle between axis and view
 * ray at the quad centre (feed it to `axialFade`). Allocation-free.
 */
export function composeAxial(
  m: Matrix4, x: number, y: number, z: number, dx: number, dy: number, dz: number, len: number, width: number, eye: Vector3,
): number {
  const cx = x + dx * len * 0.5, cy = y + dy * len * 0.5, cz = z + dz * len * 0.5;
  let ex = eye.x - cx, ey = eye.y - cy, ez = eye.z - cz;
  const el = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1;
  ex /= el; ey /= el; ez /= el;
  // side = eye x axis
  let sx = ey * dz - ez * dy, sy = ez * dx - ex * dz, sz = ex * dy - ey * dx;
  const sin = Math.sqrt(sx * sx + sy * sy + sz * sz);
  if (sin > 1e-5) { sx /= sin; sy /= sin; sz /= sin; }
  else if (Math.abs(dy) < 0.9) { const h = Math.sqrt(dx * dx + dz * dz); sx = -dz / h; sy = 0; sz = dx / h; }
  else { const h = Math.sqrt(dy * dy + dz * dz); sx = 0; sy = dz / h; sz = -dy / h; }
  // normal = axis x side (towards the eye)
  const nx = dy * sz - dz * sy, ny = dz * sx - dx * sz, nz = dx * sy - dy * sx;
  const e = m.elements;
  e[0] = dx * len; e[1] = dy * len; e[2] = dz * len; e[3] = 0;
  e[4] = sx * width; e[5] = sy * width; e[6] = sz * width; e[7] = 0;
  e[8] = nx; e[9] = ny; e[10] = nz; e[11] = 0;
  e[12] = cx; e[13] = cy; e[14] = cz; e[15] = 1;
  return sin;
}
