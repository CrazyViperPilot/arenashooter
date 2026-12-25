// MapDef primitives → collision brushes (ARCHITECTURE §4.7). Pure data transform, runs once per map load.
import type { SurfaceKind } from '../../core/types';
import {
  brushFromBox, brushFromCylinder, brushFromObb, brushFromPrism, brushFromRamp,
  type Brush,
} from '../../sim/collision/Brush';
import type { MapDef, MatSlot } from '../MapDef';

export const COLLIDER_CYLINDER_SIDES = 12;

export function surfaceForMat(mat: MatSlot): SurfaceKind {
  if (mat === 'grate') return 'grate';
  if (mat === 'pad') return 'energy';
  return 'metal';
}

/**
 * One brush per prim with `collide !== false` (invisible clip brushes included). Stairs collide as a plain ramp,
 * cylinders as a 12-sided prism regardless of their render side count.
 */
export function buildColliders(map: MapDef): Brush[] {
  const out: Brush[] = [];
  // Lifts come last: `sim/lifts.ts` finds their brushes at the end of the list.
  for (const prim of [...map.prims, ...(map.course?.lifts.flatMap((l) => l.prims) ?? [])]) {
    if (prim.collide === false) continue;
    const surface = surfaceForMat(prim.mat);
    switch (prim.kind) {
      case 'box':
        out.push(brushFromBox(prim.min, prim.max, surface));
        break;
      case 'ramp':
      case 'stairs':
        out.push(brushFromRamp(prim.min, prim.max, prim.up, surface));
        break;
      case 'cylinder':
        out.push(brushFromCylinder(prim.base, prim.radius, prim.height, COLLIDER_CYLINDER_SIDES, surface));
        break;
      case 'obb':
        out.push(brushFromObb(prim.center, prim.half, prim.yawDeg, surface));
        break;
      case 'prism':
        out.push(brushFromPrism(prim.a, prim.b, surface));
        break;
    }
  }
  return out;
}
