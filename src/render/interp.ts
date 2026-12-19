// Render-side interpolation helpers (ARCHITECTURE §5): display = lerp(prev, curr, alpha).
import type { Vector3 } from 'three';
import { angleDiff, lerp, wrapAngle } from '../core/math';

/** Beyond this distance between two ticks the actor teleported (respawn, pad): snap instead of lerp. */
export const SNAP_DISTANCE = 4;

/** Shortest-arc angle interpolation, result wrapped to (-π, π]. */
export function lerpAngle(a: number, b: number, t: number): number {
  return wrapAngle(a + angleDiff(a, b) * t);
}

/** out = lerp(prev, cur, t) component-wise; snaps to `cur` when the points are farther apart than `snap`. */
export function interpVec3(out: Vector3, prev: Vector3, cur: Vector3, t: number, snap = SNAP_DISTANCE): Vector3 {
  const dx = cur.x - prev.x, dy = cur.y - prev.y, dz = cur.z - prev.z;
  if (dx * dx + dy * dy + dz * dz > snap * snap) return out.copy(cur);
  return out.set(lerp(prev.x, cur.x, t), lerp(prev.y, cur.y, t), lerp(prev.z, cur.z, t));
}
