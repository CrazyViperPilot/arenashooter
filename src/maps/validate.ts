// Structural map checks (ARCHITECTURE §9.2), used by tests and ?debug. Returns human-readable problems; empty = valid.
// Includes the simulated jump-pad landing check (a real World + moveActor + updateJumpPads).
import { Vector3 } from 'three';
import { HULL_HALF_WIDTH, HULL_HEIGHT, MAX_ACTORS, SIM_DT } from '../config/constants';
import { DEFAULT_MATCH, validateMatchConfig } from '../config/match';
import type { Vec3T } from '../core/types';
import { CollisionWorld } from '../sim/collision/CollisionWorld';
import { createTrace } from '../sim/collision/trace';
import { placeRigAtSpawn } from '../sim/tracking';
import { World } from '../sim/World';
import { buildColliders } from './builders/colliders';
import type { MapDef, Prim } from './MapDef';

export const SPAWN_GROUND_TOLERANCE = 0.2; // spawns / dummy spots must be within this height of the floor
export const PICKUP_GROUND_TOLERANCE = 1.0;
export const PAD_LANDING_TOLERANCE = 1.0; // horizontal distance between simulated landing and the pad target
/** One spawn per actor and one to spare, so nobody shares a spawn when a full match starts. */
const MIN_SPAWNS = MAX_ACTORS + 1;
const PAD_SIM_MAX_SECONDS = 4;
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
    case 'prism': {
      const all = [...p.a, ...p.b], on = (k: 0 | 1 | 2): number[] => all.map((v) => v[k]);
      return { min: [Math.min(...on(0)), Math.min(...on(1)), Math.min(...on(2))], max: [Math.max(...on(0)), Math.max(...on(1)), Math.max(...on(2))] };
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

/** The collider is the convex body between the planes of the sides: a notch in an outline would be seen, but not stood on. */
function convex(outline: readonly Vec3T[]): boolean {
  const n = outline.length, sum = [0, 0, 0], turns: number[][] = [];
  for (let i = 0; i < n; i++) {
    const a = outline[i]!, b = outline[(i + 1) % n]!, c = outline[(i + 2) % n]!;
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, v = [c[0] - b[0], c[1] - b[1], c[2] - b[2]] as const;
    const t = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    turns.push(t);
    for (let k = 0; k < 3; k++) sum[k]! += t[k]!;
  }
  const l = Math.hypot(sum[0]!, sum[1]!, sum[2]!) || 1;
  return turns.every((t) => (t[0]! * sum[0]! + t[1]! * sum[1]! + t[2]! * sum[2]!) / l > -1e-3);
}

/** `col` defaults to a fresh world built from `map`. */
export function validateMap(map: MapDef, col: CollisionWorld = new CollisionWorld(buildColliders(map))): string[] {
  const out: string[] = [];
  const b = map.bounds;

  if (!(map.killY < b.min[1])) out.push(`killY ${map.killY} must be below bounds.min.y ${b.min[1]}`);

  map.prims.forEach((p, i) => {
    const e = primExtent(p);
    if (p.kind === 'prism' && !(convex(p.a) && convex(p.b))) out.push(`prim ${i} (prism) has an outline that is not convex`);
    for (let k = 0; k < 3; k++) {
      if (!(e.min[k]! < e.max[k]!)) out.push(`prim ${i} (${p.kind}) has empty extent on axis ${'xyz'[k]}`);
      if (e.min[k]! < b.min[k]! - BOUNDS_EPS || e.max[k]! > b.max[k]! + BOUNDS_EPS) {
        out.push(`prim ${i} (${p.kind}) leaves the bounds on axis ${'xyz'[k]}`);
      }
    }
  });

  const minSpawns = map.id === 'proto' ? 4 : MIN_SPAWNS;
  if (map.course === undefined && map.spawns.length < minSpawns) out.push(`map has ${map.spawns.length} spawns, needs at least ${minSpawns}`);
  map.spawns.forEach((s, i) => checkSpot(col, s.pos, `spawn ${i}`, SPAWN_GROUND_TOLERANCE, out));
  (map.dummySpots ?? []).forEach((s, i) => checkSpot(col, s.pos, `dummy spot ${i}`, SPAWN_GROUND_TOLERANCE, out));

  // Pickups sit on a floor point; the floating item is rendered above it.
  map.pickups.forEach((s, i) => {
    _a.set(s.pos[0], s.pos[1] + 0.1, s.pos[2]);
    _b.set(s.pos[0], s.pos[1] + 0.1 - PICKUP_GROUND_TOLERANCE - 0.1, s.pos[2]);
    col.traceRay(_a, _b, _tr);
    if (_tr.fraction >= 1) out.push(`pickup ${i} (${s.kind}) has no floor within ${PICKUP_GROUND_TOLERANCE} m`);
  });

  checkJumpPads(map, col, out);

  return out;
}

/** Launches a simulated player from every pad centre and checks where it comes down. */
function checkJumpPads(map: MapDef, col: CollisionWorld, out: string[]): void {
  if (map.jumpPads.length === 0) return;
  const before = out.length;
  map.jumpPads.forEach((d, i) => {
    checkSpot(col, d.pos, `jump pad ${i}`, SPAWN_GROUND_TOLERANCE, out);
    checkSpot(col, d.target, `jump pad ${i} target`, SPAWN_GROUND_TOLERANCE, out);
  });
  if (out.length > before) return; // do not simulate from broken spots
  const config = validateMatchConfig({ ...DEFAULT_MATCH, botCount: 0, dummies: 0 });
  const world = new World(map, col, config);
  world.start();
  world.match.phase = 'playing';
  const a = world.actors[0]!;
  const maxTicks = Math.ceil(PAD_SIM_MAX_SECONDS / SIM_DT);
  map.jumpPads.forEach((d, i) => {
    a.pos.set(d.pos[0], d.pos[1], d.pos[2]);
    placeRigAtSpawn(a, a.pos, 0);
    a.prevPos.copy(a.pos);
    a.lastFreePos.copy(a.pos);
    a.vel.set(0, 0, 0);
    a.grounded = false;
    a.padLockUntil = -1;
    a.padCooldownUntil = -1;
    a.takeoffSpeed = 0;
    let launched = false;
    let landed = false;
    for (let t = 0; t < maxTicks && a.alive; t++) {
      world.step();
      if (a.padCooldownUntil >= 0) launched = true;
      if (launched && a.grounded && world.time >= a.padLockUntil) {
        landed = true;
        break;
      }
    }
    if (!launched) out.push(`jump pad ${i} did not launch a simulated actor`);
    else if (!landed) out.push(`jump pad ${i}: simulated actor did not land within ${PAD_SIM_MAX_SECONDS} s`);
    else {
      const dist = Math.hypot(a.pos.x - d.target[0], a.pos.z - d.target[2]);
      if (dist > PAD_LANDING_TOLERANCE || Math.abs(a.pos.y - d.target[1]) > 0.5) {
        out.push(`jump pad ${i} lands ${dist.toFixed(2)} m from its target at (${a.pos.x.toFixed(2)}, ${a.pos.y.toFixed(2)}, ${a.pos.z.toFixed(2)})`);
      }
    }
  });
}
