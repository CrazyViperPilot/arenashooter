// Structural map checks (ARCHITECTURE §9.2), used by tests and ?debug. Returns human-readable problems; empty = valid.
// Simulated pad-landing and pickup checks arrive with T2.3.
import { Vector3 } from 'three';
import { HULL_HALF_WIDTH, HULL_HEIGHT } from '../config/constants';
import type { Vec3T } from '../core/types';
import { CollisionWorld } from '../sim/collision/CollisionWorld';
import { createTrace } from '../sim/collision/trace';
import { buildColliders } from './builders/colliders';
import type { MapDef, Prim } from './MapDef';

export const SPAWN_GROUND_TOLERANCE = 0.2; // spawns / dummy spots must be within this height of the floor
export const PICKUP_GROUND_TOLERANCE = 1.0;
const BOUNDS_EPS = 1e-6;
const HALF = new Vector3(HULL_HALF_WIDTH, HULL_HEIGHT / 2, HULL_HALF_WIDTH);
const _tr = createTrace();
const _a = new Vector3();
const _b = new Vector3();

function primExtent(p: Prim): { min: [number, number, number]; max: [number, number, number] } {
  switch (p.kind) {
    case 'box':
    case 'ramp':
    case 'stairs':
      return { min: [p.min[0], p.min[1], p.min[2]], max: [p.max[0], p.max[1], p.max[2]] };
    case 'cylinder':
      return {
        min: [p.base[0] - p.radius, p.base[1], p.base[2] - p.radius],
        max: [p.base[0] + p.radius, p.base[1] + p.height, p.base[2] + p.radius],
      };
    case 'obb': {
      const yaw = (p.yawDeg * Math.PI) / 180;
      const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
      const ex = c * p.half[0] + s * p.half[2];
      const ez = s * p.half[0] + c * p.half[2];
      return {
        min: [p.center[0] - ex, p.center[1] - p.half[1], p.center[2] - ez],
        max: [p.center[0] + ex, p.center[1] + p.half[1], p.center[2] + ez],
      };
    }
  }
}

/** Distance from feet position `p` down to the first floor the body hull would land on, or Infinity. Negative = embedded. */
function floorDistance(col: CollisionWorld, p: Vec3T, maxDown: number): number {
  _a.set(p[0], p[1] + HULL_HEIGHT / 2, p[2]);
  if (col.testBox(_a, HALF)) {
    // Touching a surface counts as overlap; allow a hair of lift before calling it embedded.
    _a.y += 0.01;
    if (col.testBox(_a, HALF)) return -1;
  }
  _b.set(p[0], p[1] + HULL_HEIGHT / 2 - maxDown, p[2]);
  _a.set(p[0], p[1] + HULL_HEIGHT / 2, p[2]);
  col.traceBox(_a, _b, HALF, _tr);
  if (_tr.startSolid) return 0;
  return _tr.fraction >= 1 ? Infinity : _tr.fraction * maxDown;
}

function checkSpot(col: CollisionWorld, p: Vec3T, label: string, maxDown: number, out: string[]): void {
  const d = floorDistance(col, p, maxDown);
  if (d < 0) out.push(`${label} at (${p.join(', ')}) is inside solid`);
  else if (d === Infinity) out.push(`${label} at (${p.join(', ')}) has no floor within ${maxDown} m`);
}

/** `col` defaults to a fresh world built from `map`. */
export function validateMap(map: MapDef, col: CollisionWorld = new CollisionWorld(buildColliders(map))): string[] {
  const out: string[] = [];
  const b = map.bounds;

  if (!(map.killY < b.min[1])) out.push(`killY ${map.killY} must be below bounds.min.y ${b.min[1]}`);

  map.prims.forEach((p, i) => {
    const e = primExtent(p);
    for (let k = 0; k < 3; k++) {
      if (!(e.min[k]! < e.max[k]!)) out.push(`prim ${i} (${p.kind}) has empty extent on axis ${'xyz'[k]}`);
      if (e.min[k]! < b.min[k]! - BOUNDS_EPS || e.max[k]! > b.max[k]! + BOUNDS_EPS) {
        out.push(`prim ${i} (${p.kind}) leaves the bounds on axis ${'xyz'[k]}`);
      }
    }
  });

  const minSpawns = map.id === 'proto' ? 4 : 8;
  if (map.spawns.length < minSpawns) out.push(`map has ${map.spawns.length} spawns, needs at least ${minSpawns}`);
  map.spawns.forEach((s, i) => checkSpot(col, s.pos, `spawn ${i}`, SPAWN_GROUND_TOLERANCE, out));
  (map.dummySpots ?? []).forEach((s, i) => checkSpot(col, s.pos, `dummy spot ${i}`, SPAWN_GROUND_TOLERANCE, out));

  // Pickups sit on a floor point; the floating item is rendered above it.
  map.pickups.forEach((s, i) => {
    _a.set(s.pos[0], s.pos[1] + 0.1, s.pos[2]);
    _b.set(s.pos[0], s.pos[1] + 0.1 - PICKUP_GROUND_TOLERANCE - 0.1, s.pos[2]);
    col.traceRay(_a, _b, _tr);
    if (_tr.fraction >= 1) out.push(`pickup ${i} (${s.kind}) has no floor within ${PICKUP_GROUND_TOLERANCE} m`);
  });

  return out;
}
