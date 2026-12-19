// Trace result type (ARCHITECTURE §4.7). The algorithm lives in CollisionWorld.
import { Vector3 } from 'three';
import type { SurfaceKind } from '../../core/types';

export interface TraceResult {
  /** 0..1 of the move completed. */
  fraction: number;
  /** start + (end - start) * fraction (exactly `end` when fraction is 1). */
  readonly endPos: Vector3;
  /** Hit plane normal (valid when fraction < 1 and not startSolid; zero when startSolid). */
  readonly normal: Vector3;
  /** The start position is inside a brush (fraction 0). */
  startSolid: boolean;
  /** Start and end are both inside the same brush. */
  allSolid: boolean;
  /** Index into `CollisionWorld.brushes`, -1 if no hit. */
  brush: number;
  surface: SurfaceKind;
}

/** Hits stop this far (metres) in front of a plane. */
export const TRACE_EPSILON = 0.001;

export function createTrace(): TraceResult {
  return {
    fraction: 1,
    endPos: new Vector3(),
    normal: new Vector3(),
    startSolid: false,
    allSolid: false,
    brush: -1,
    surface: 'metal',
  };
}
