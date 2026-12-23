// Ground under an item spot that lies on a ramp or a flight of stairs. Level markers (pedestal, respawn ring) would sink into it.
import type { Vec3T } from '../core/types';
import type { MapDef } from './MapDef';

export interface Slope {
  /** Rise per metre along world x and z. */
  dx: number;
  dz: number;
  /** How far step edges stand above the walking plane (0 on a smooth ramp). */
  edge: number;
}

/** Slope of the ramp or stairs a floor point lies on, null on level ground. */
export function slopeAt(map: Pick<MapDef, 'prims'>, [x, y, z]: Vec3T): Slope | null {
  for (const p of map.prims) {
    if ((p.kind !== 'ramp' && p.kind !== 'stairs') || p.collide === false) continue;
    const { min, max } = p;
    if (x <= min[0] || x >= max[0] || z <= min[2] || z >= max[2]) continue;
    const alongX = p.up === '+x' || p.up === '-x', k = alongX ? 0 : 2, sign = p.up[0] === '+' ? 1 : -1;
    const grade = (max[1] - min[1]) / (max[k] - min[k]), from = sign > 0 ? min[k] : max[k];
    if (Math.abs(min[1] + ((alongX ? x : z) - from) * sign * grade - y) > 0.1) continue;
    const edge = p.kind === 'stairs' ? (max[1] - min[1]) / Math.max(1, p.steps) : 0;
    return { dx: alongX ? sign * grade : 0, dz: alongX ? 0 : sign * grade, edge };
  }
  return null;
}
