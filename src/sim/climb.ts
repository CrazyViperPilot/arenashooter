// The climb (docs/highline): clock, checkpoints, falls, targets and the glide at the end. `actors[0]` is the climber, everybody else
// an enemy (sim/posts.ts). A fall costs time only: the climber is back at the last checkpoint before the view has cleared. Being
// knocked out costs a moment more and counts as a fall.
import { Vector3 } from 'three';
import { DOWN_TIME, FALL_DEPTH, FALL_TIME, KILL_BONUS, TARGET_BONUS, TARGET_RADIUS } from '../config/climb';
import { GRAVITY, SIM_DT } from '../config/constants';
import type { MatchConfig } from '../config/match';
import type { Vec3T } from '../core/types';
import type { CourseDef, GlideDef, MapDef } from '../maps/MapDef';
import type { Actor } from './Actor';
import type { CollisionWorld } from './collision/CollisionWorld';
import { createLifts, updateLift, type LiftState } from './lifts';
import { endMatch } from './match';
import { createPosts, placePosts, stepPosts, type PostsState } from './posts';
import { respawnActor } from './spawns';
import type { World } from './World';

const PULL = 1.1; // 1/s: how fast the air leads to the middle
const PULL_MAX = 5; // m/s
const GRIP = 0.12; // share of the way to the wanted speed per tick
const TOUCH = 4; // m/s left at the ground
const SOFTEN = 1; // m/s more per metre above it

export interface ClimbState {
  readonly course: CourseDef;
  readonly lifts: readonly LiftState[];
  /** 'ready' until the climber leaves the start; 'done' only against the clock. */
  phase: 'ready' | 'run' | 'done';
  /** Seconds since the start, before the bonus. */
  seconds: number;
  /** Last checkpoint reached. */
  checkpoint: number;
  falls: number;
  hits: number;
  readonly hit: Uint8Array; // per target
  /** Clock at each checkpoint, -1 = not reached (or passed by). */
  readonly splits: Float64Array;
  /** Height a fall is measured from: the last floor, on a jump pad the place it throws to if that is lower. */
  floor: number;
  gliding: boolean;
  /** Time at which a fall ends at the checkpoint; -1 = not falling. */
  backAt: number;
  /** Guards and drones; null on a climb without them. */
  readonly posts: PostsState | null;
}

export function createClimbState(map: MapDef, col: CollisionWorld, c: MatchConfig): ClimbState | null {
  const course = map.course;
  if (c.mode !== 'climb' || course === undefined) return null;
  return {
    course, lifts: createLifts(map, col), phase: 'ready', seconds: 0, checkpoint: 0, falls: 0, hits: 0, hit: new Uint8Array(course.targets.length),
    splits: new Float64Array(course.checkpoints.length).fill(-1), floor: 0, gliding: false, backAt: -1,
    posts: c.enemies ? createPosts(course.posts, c.seed) : null,
  };
}

/** What the clock shows: targets and enemies take seconds off, but never below zero. */
export function climbTime(s: ClimbState): number {
  return Math.max(0, s.seconds - s.hits * TARGET_BONUS - (s.posts?.kills ?? 0) * KILL_BONUS);
}

function toCheckpoint(world: World, s: ClimbState, a: Actor): void {
  const { spawn } = s.course.checkpoints[s.checkpoint]!;
  respawnActor(world, a, spawn);
  s.floor = spawn.pos[1];
  s.gliding = false;
  s.backAt = -1;
}

export function startClimb(world: World, s: ClimbState): void {
  const a = world.actors[0];
  if (a !== undefined) toCheckpoint(world, s, a);
  if (s.posts !== null) placePosts(world, s.posts);
}

function inside(b: { min: Vec3T; max: Vec3T }, p: Vector3): boolean {
  return p.x >= b.min[0] && p.x <= b.max[0] && p.y >= b.min[1] && p.y <= b.max[1] && p.z >= b.min[2] && p.z <= b.max[2];
}

function glide(g: GlideDef, a: Actor): void {
  const v = a.vel, lead = (at: number, lo: number, hi: number): number => Math.min(PULL_MAX, Math.max(-PULL_MAX, ((lo + hi) / 2 - at) * PULL));
  const sink = Math.min(g.sink, TOUCH + (a.pos.y - g.min[1]) * SOFTEN); // slower and slower towards the ground
  if (v.y < -sink) v.y += (-sink - v.y) * GRIP + GRAVITY * SIM_DT;
  v.x += (lead(a.pos.x, g.min[0], g.max[0]) - v.x) * GRIP;
  v.z += (lead(a.pos.z, g.min[2], g.max[2]) - v.z) * GRIP;
}

/** Before the climber moves: lifts and carrying air. */
export function moveClimb(world: World, s: ClimbState): void {
  const a = world.actors[0];
  if (a === undefined) return;
  for (let i = 0; i < s.lifts.length; i++) updateLift(world, s.lifts[i]!, a);
  if (a.grounded || s.backAt >= 0) return;
  for (let i = 0; i < s.course.glides.length; i++) {
    const g = s.course.glides[i]!;
    if (!inside(g, a.pos)) continue;
    s.gliding = true;
    glide(g, a);
  }
}

/** After the climber has moved. */
export function stepClimb(world: World, s: ClimbState): void {
  const a = world.actors[0];
  if (a === undefined || world.match.phase !== 'playing') return;
  if (s.phase === 'ready' && !inside(s.course.start, a.pos)) {
    s.phase = 'run';
    s.splits[0] = 0;
    world.emit({ type: 'courseStart' });
  } else if (s.phase === 'run') s.seconds += SIM_DT;
  if (s.posts !== null) stepPosts(world, s.posts, s.checkpoint);

  if (!a.alive && s.backAt < 0) {
    s.falls++;
    s.backAt = world.time + DOWN_TIME;
    return;
  }
  if (s.backAt >= 0) {
    if (world.time >= s.backAt) toCheckpoint(world, s, a);
    return;
  }
  if (a.grounded) {
    s.floor = a.pos.y;
    s.gliding = false;
  } else {
    if (world.time < a.padLockUntil) s.floor = Math.min(s.floor, padTarget(world, a));
    if (!s.gliding && a.pos.y < s.floor - FALL_DEPTH) {
      s.falls++;
      s.backAt = world.time + FALL_TIME;
      world.emit({ type: 'fall', falls: s.falls });
      return;
    }
  }
  if (s.phase !== 'run' || !a.grounded) return;
  // A shortcut may pass one by; an earlier one never takes back a later one.
  const list = s.course.checkpoints, last = list.length - 1;
  for (let i = last; i > s.checkpoint; i--) {
    if (!inside(list[i]!, a.pos) || (i === last && s.checkpoint < last - 1)) continue; // the finish lies next to the start
    reach(world, s, i, i === last);
    break;
  }
}

function padTarget(world: World, a: Actor): number {
  let best = a.pos.y, near = Infinity;
  for (let i = 0; i < world.pads.length; i++) {
    const p = world.pads[i]!, d = p.pos.distanceToSquared(a.pos);
    if (d < near) { near = d; best = p.target.y; }
  }
  return best;
}

function reach(world: World, s: ClimbState, i: number, finish: boolean): void {
  const time = climbTime(s);
  s.checkpoint = i;
  s.splits[i] = time;
  world.actors[0]!.health = Math.max(world.actors[0]!.health, world.actors[0]!.maxHealth); // every checkpoint heals
  if (!finish) {
    world.emit({ type: 'checkpoint', index: i, time });
    return;
  }
  world.emit({ type: 'courseEnd', time });
  if (world.config.clock) {
    s.phase = 'done';
    endMatch(world, -1, false);
    return;
  }
  // Without a clock the way simply begins again.
  s.phase = 'ready';
  s.checkpoint = s.seconds = s.hits = 0;
  s.hit.fill(0);
  s.splits.fill(-1);
  if (s.posts !== null) placePosts(world, s.posts);
}

/** Distance to the first standing target on a shot, which it takes; -1 = none before `max`. */
export function hitTarget(world: World, from: Vector3, dir: Vector3, max: number): number {
  const s = world.climb;
  if (s === null) return -1;
  let best = -1, dist = max;
  for (let i = 0; i < s.hit.length; i++) {
    if (s.hit[i] === 1) continue;
    const t = s.course.targets[i]!, x = t[0] - from.x, y = t[1] - from.y, z = t[2] - from.z;
    const along = x * dir.x + y * dir.y + z * dir.z, off = x * x + y * y + z * z - along * along, r2 = TARGET_RADIUS * TARGET_RADIUS;
    if (along <= 0 || off > r2) continue;
    const d = along - Math.sqrt(r2 - off);
    if (d < dist) { dist = Math.max(0, d); best = i; }
  }
  if (best < 0) return -1;
  s.hit[best] = 1;
  s.hits++;
  world.emit({ type: 'target', index: best, left: s.hit.length - s.hits, pos: s.course.targets[best]! });
  return dist;
}
