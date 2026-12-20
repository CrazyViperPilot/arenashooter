// Quake-style movement (ARCHITECTURE §7.2): ground check, friction, accelerate, jump (buffer + coyote), air clamp,
// slide move with step-up, ground snap, stuck recovery, footsteps, land / jump events, followRig for the tracked player.
// All state lives in module-level scratch objects: no allocations per call.
import { Vector3 } from 'three';
import {
  AIR_ACCEL, COYOTE_TIME, FRICTION, GRAVITY, GROUND_ACCEL, GROUND_PROBE, GROUND_SNAP, HULL_HALF_WIDTH, HULL_HEIGHT,
  JUMP_BUFFER, JUMP_VELOCITY, MAX_FALL_SPEED, MIN_WALK_NORMAL_Y, SIM_DT, STEP_HEIGHT, STOP_SPEED,
} from '../config/constants';
import type { Actor } from './Actor';
import { createTrace } from './collision/trace';
import { followRig } from './tracking';
import type { World } from './World';

const HALF_Y = HULL_HEIGHT / 2;
const HALF = new Vector3(HULL_HALF_WIDTH, HALF_Y, HULL_HALF_WIDTH);
const OVERCLIP = 1.001;
const MAX_CLIP_PLANES = 5;
const MAX_BUMPS = 4;
const LAND_MIN_SPEED = 3;
const FOOTSTEP_DISTANCE = 2.2;
const FOOTSTEP_DISTANCE_COMFORT = 1.8;
const STEP_PROGRESS_EPS = 1e-6;

const _tr = createTrace();
const _s = new Vector3();
const _e = new Vector3();
const _startPos = new Vector3();
const _wishDir = new Vector3();
const _wishG = new Vector3();
const _endVel = new Vector3();
const _clip = new Vector3();
const _endClip = new Vector3();
const _dir = new Vector3();
const _slidePos = new Vector3(); // step test: start state
const _slideVel = new Vector3();
const _aPos = new Vector3(); // step test: plain slide result
const _aVel = new Vector3();
const _planes: Vector3[] = [];
for (let i = 0; i < MAX_CLIP_PLANES; i++) _planes.push(new Vector3());

/** Offsets for stuck recovery: +y first, then horizontal, then diagonals, then -y. Unit length. */
const UNSTICK_DIRS: Vector3[] = (() => {
  const list: { v: Vector3; key: number }[] = [];
  for (let x = -1; x <= 1; x++) {
    for (let y = -1; y <= 1; y++) {
      for (let z = -1; z <= 1; z++) {
        if (x === 0 && y === 0 && z === 0) continue;
        const group = y > 0 ? 0 : y === 0 ? 1 : 2;
        list.push({ v: new Vector3(x, y, z).normalize(), key: group * 10 + Math.abs(x) + Math.abs(y) + Math.abs(z) });
      }
    }
  }
  list.sort((a, b) => a.key - b.key);
  return list.map((l) => l.v);
})();
const UNSTICK_DISTANCES = [0.003, 0.01, 0.05, 0.1, 0.15, 0.2, 0.3];

/** Hull trace from feet position (px, py, pz) to feet position (qx, qy, qz); result centre in `_tr.endPos`. */
function traceHull(world: World, px: number, py: number, pz: number, qx: number, qy: number, qz: number): void {
  _s.set(px, py + HALF_Y, pz);
  _e.set(qx, qy + HALF_Y, qz);
  world.col.traceBox(_s, _e, HALF, _tr);
}

/** True if the hull at feet position `p` overlaps solid (touching counts). */
function hullBlocked(world: World, x: number, y: number, z: number): boolean {
  _s.set(x, y + HALF_Y, z);
  return world.col.testBox(_s, HALF);
}

/** Stuck recovery (§7.2 step 8). Returns true if the actor had to be moved. */
function unstick(world: World, a: Actor): boolean {
  const p = a.pos;
  if (!hullBlocked(world, p.x, p.y, p.z)) return false;
  for (let i = 0; i < UNSTICK_DISTANCES.length; i++) {
    const dist = UNSTICK_DISTANCES[i]!;
    for (let j = 0; j < UNSTICK_DIRS.length; j++) {
      const d = UNSTICK_DIRS[j]!;
      const x = p.x + d.x * dist, y = p.y + d.y * dist, z = p.z + d.z * dist;
      if (!hullBlocked(world, x, y, z)) {
        p.set(x, y, z);
        return true;
      }
    }
  }
  p.copy(a.lastFreePos);
  a.vel.set(0, 0, 0);
  return true;
}

/** Ground probe: walkable surface within GROUND_PROBE below, not moving away from it, not in pad air lock. */
function probeGround(world: World, a: Actor): boolean {
  if (world.time < a.padLockUntil) return false;
  const p = a.pos;
  traceHull(world, p.x, p.y, p.z, p.x, p.y - GROUND_PROBE, p.z);
  if (_tr.startSolid || _tr.fraction >= 1) return false;
  if (_tr.normal.y < MIN_WALK_NORMAL_Y) return false;
  // Rising and moving away from the surface = launched (jump, pad, knockback). Walking along or down a slope is fine.
  if (a.vel.y > 1 && a.vel.dot(_tr.normal) > 1) return false;
  a.groundNormal.copy(_tr.normal);
  a.groundSurface = _tr.surface;
  return true;
}

function clipVelocity(inV: Vector3, normal: Vector3, out: Vector3, overbounce: number): Vector3 {
  let backoff = inV.dot(normal);
  backoff = backoff < 0 ? backoff * overbounce : backoff / overbounce;
  return out.copy(inV).addScaledVector(normal, -backoff);
}

/** Quake accelerate: add speed along wishDir up to wishSpeed. */
function accelerate(vel: Vector3, wishDir: Vector3, wishSpeed: number, accel: number): void {
  const current = vel.dot(wishDir);
  const add = wishSpeed - current;
  if (add <= 0) return;
  let acc = accel * SIM_DT * wishSpeed;
  if (acc > add) acc = add;
  vel.addScaledVector(wishDir, acc);
}

/**
 * Multi-plane slide move (Quake 3 PM_SlideMove). With `gravity` the vertical velocity is integrated with the average of
 * start and end velocity (exact parabola, apex = v^2 / 2g). Returns true if anything was hit.
 */
function slideMove(world: World, a: Actor, gravity: boolean): boolean {
  const vel = a.vel;
  const pos = a.pos;
  _endVel.copy(vel);
  if (gravity) {
    _endVel.y = Math.max(vel.y - GRAVITY * SIM_DT, -MAX_FALL_SPEED);
    vel.y = (vel.y + _endVel.y) * 0.5;
  }
  let numPlanes = 0;
  if (a.grounded) _planes[numPlanes++]!.copy(a.groundNormal);
  const speedSq = vel.lengthSq();
  if (speedSq < 1e-12) {
    if (gravity) vel.copy(_endVel);
    return false;
  }
  _planes[numPlanes++]!.copy(vel).multiplyScalar(1 / Math.sqrt(speedSq)); // never turn against the original velocity

  let timeLeft = SIM_DT;
  let bumped = false;
  for (let bump = 0; bump < MAX_BUMPS; bump++) {
    traceHull(world, pos.x, pos.y, pos.z, pos.x + vel.x * timeLeft, pos.y + vel.y * timeLeft, pos.z + vel.z * timeLeft);
    if (_tr.allSolid || _tr.startSolid) {
      vel.y = 0; // stuck: recovery handles it next tick
      return true;
    }
    if (_tr.fraction > 0) pos.set(_tr.endPos.x, _tr.endPos.y - HALF_Y, _tr.endPos.z);
    if (_tr.fraction >= 1) break;
    bumped = true;
    timeLeft -= timeLeft * _tr.fraction;
    if (numPlanes >= MAX_CLIP_PLANES) {
      vel.set(0, 0, 0);
      return true;
    }
    const n = _tr.normal;
    let same = false;
    for (let i = 0; i < numPlanes; i++) {
      if (n.dot(_planes[i]!) > 0.99) {
        vel.addScaledVector(n, 0.01); // nudge off nearly identical planes
        same = true;
        break;
      }
    }
    if (same) continue;
    _planes[numPlanes++]!.copy(n);

    // Make the velocity parallel to all clip planes.
    for (let i = 0; i < numPlanes; i++) {
      const pi = _planes[i]!;
      if (vel.dot(pi) >= 0.1) continue;
      clipVelocity(vel, pi, _clip, OVERCLIP);
      clipVelocity(_endVel, pi, _endClip, OVERCLIP);
      for (let j = 0; j < numPlanes; j++) {
        if (j === i) continue;
        const pj = _planes[j]!;
        if (_clip.dot(pj) >= 0.1) continue;
        clipVelocity(_clip, pj, _clip, OVERCLIP);
        clipVelocity(_endClip, pj, _endClip, OVERCLIP);
        if (_clip.dot(pi) >= 0) continue;
        // Slide along the crease.
        _dir.crossVectors(pi, pj).normalize();
        _clip.copy(_dir).multiplyScalar(_dir.dot(vel));
        _endClip.copy(_dir).multiplyScalar(_dir.dot(_endVel));
        for (let k = 0; k < numPlanes; k++) {
          if (k === i || k === j) continue;
          if (_clip.dot(_planes[k]!) >= 0.1) continue;
          vel.set(0, 0, 0); // three planes: stop dead
          return true;
        }
      }
      vel.copy(_clip);
      _endVel.copy(_endClip);
      break;
    }
  }
  if (gravity) vel.copy(_endVel);
  return bumped;
}

/** Slide move plus step-up (§7.2 step 6). Keeps whichever of "plain slide" and "stepped slide" made more horizontal progress. */
function stepSlideMove(world: World, a: Actor): void {
  const grounded = a.grounded;
  const pos = a.pos;
  const vel = a.vel;
  _slidePos.copy(pos);
  _slideVel.copy(vel);
  const bumped = slideMove(world, a, !grounded);
  if (!bumped || !grounded) return;

  _aPos.copy(pos);
  _aVel.copy(vel);
  const progA = (_aPos.x - _slidePos.x) ** 2 + (_aPos.z - _slidePos.z) ** 2;

  // Try again from STEP_HEIGHT higher.
  pos.copy(_slidePos);
  vel.copy(_slideVel);
  traceHull(world, pos.x, pos.y, pos.z, pos.x, pos.y + STEP_HEIGHT, pos.z);
  const raised = _tr.endPos.y - HALF_Y - pos.y;
  if (_tr.startSolid || raised < 0.01) {
    pos.copy(_aPos);
    vel.copy(_aVel);
    return;
  }
  pos.y += raised;
  slideMove(world, a, false);
  // Push down the amount we went up; the landing must be walkable ground.
  traceHull(world, pos.x, pos.y, pos.z, pos.x, pos.y - raised - GROUND_PROBE, pos.z);
  const ok = !_tr.startSolid && _tr.fraction < 1 && _tr.normal.y >= MIN_WALK_NORMAL_Y;
  if (ok) {
    pos.set(_tr.endPos.x, _tr.endPos.y - HALF_Y, _tr.endPos.z);
    const progB = (pos.x - _slidePos.x) ** 2 + (pos.z - _slidePos.z) ** 2;
    if (progB > progA + STEP_PROGRESS_EPS) {
      clipVelocity(vel, _tr.normal, vel, OVERCLIP);
      return;
    }
  }
  pos.copy(_aPos);
  vel.copy(_aVel);
}

export function moveActor(world: World, a: Actor): void {
  const time = world.time;
  const cmd = a.cmd;
  const pos = a.pos;
  const vel = a.vel;
  _startPos.copy(pos);

  // 8. Stuck recovery first, so every trace below starts free.
  unstick(world, a);

  // 1. Ground check.
  const prevGrounded = a.grounded;
  const preVy = vel.y;
  let grounded = probeGround(world, a);
  if (grounded) {
    a.lastGroundedTime = time;
    a.takeoffSpeed = 0;
  }

  // 2. Wish.
  const mag = Math.min(1, Math.hypot(cmd.moveRight, cmd.moveForward));
  let wishSpeed = 0;
  _wishDir.set(0, 0, 0);
  if (mag > 1e-4) {
    const yaw = (a.kind === 'player' ? a.rigYaw : 0) + cmd.moveYaw;
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    // forward = (-sin, 0, -cos), right = (cos, 0, -sin)
    _wishDir.set(-sin * cmd.moveForward + cos * cmd.moveRight, 0, -cos * cmd.moveForward - sin * cmd.moveRight).normalize();
    wishSpeed = mag * world.moveSpeed * a.moveSpeedScale;
  }

  // 3. Jump (buffered press, coyote time). Holding does not auto-repeat.
  if (cmd.jumpPressed) a.jumpBufferUntil = time + JUMP_BUFFER;
  let jumped = false;
  if (time <= a.jumpBufferUntil && (grounded || time - a.lastGroundedTime <= COYOTE_TIME)) {
    vel.y = JUMP_VELOCITY;
    grounded = false;
    jumped = true;
    a.grounded = false;
    a.takeoffSpeed = Math.hypot(vel.x, vel.z);
    a.jumpBufferUntil = -1;
    a.lastGroundedTime = -1;
    world.emit({ type: 'jump', actor: a.id });
  }

  // 4. / 5. Velocity.
  if (grounded) {
    const n = a.groundNormal;
    // Velocity is projected onto the ground plane (speed kept, so slopes do not slow the walker or launch it).
    const before = vel.length();
    vel.addScaledVector(n, -vel.dot(n));
    const after = vel.length();
    if (after > 1e-6) vel.multiplyScalar(before / after);
    const speed = before;
    if (speed > 1e-6) {
      const drop = Math.max(speed, STOP_SPEED) * FRICTION * SIM_DT;
      const newSpeed = Math.max(speed - drop, 0);
      vel.multiplyScalar(newSpeed / speed);
    }
    if (wishSpeed > 0) {
      _wishG.copy(_wishDir).addScaledVector(n, -_wishDir.dot(n));
      if (_wishG.lengthSq() > 1e-12) _wishG.normalize();
      accelerate(vel, _wishG, wishSpeed, GROUND_ACCEL);
    }
  } else {
    if (wishSpeed > 0) accelerate(vel, _wishDir, wishSpeed, AIR_ACCEL);
    // No strafe-jump gain: horizontal speed is capped at max(move speed, takeoff speed).
    const limit = Math.max(world.moveSpeed * a.moveSpeedScale, a.takeoffSpeed);
    const hs = Math.hypot(vel.x, vel.z);
    if (hs > limit) {
      const k = limit / hs;
      vel.x *= k;
      vel.z *= k;
    }
  }

  // 6. Slide move with step-up (gravity applied inside while airborne).
  stepSlideMove(world, a);

  // 7. Ground snap (walking down slopes / steps), not after a jump or pad launch.
  let snapped = false;
  if (grounded && !jumped && time >= a.padLockUntil) {
    traceHull(world, pos.x, pos.y, pos.z, pos.x, pos.y - GROUND_SNAP, pos.z);
    if (!_tr.startSolid && _tr.fraction < 1 && _tr.normal.y >= MIN_WALK_NORMAL_Y) {
      pos.set(_tr.endPos.x, _tr.endPos.y - HALF_Y, _tr.endPos.z);
      // Walking over a crest or down a step: follow the surface instead of going ballistic.
      vel.addScaledVector(_tr.normal, -vel.dot(_tr.normal));
      a.groundNormal.copy(_tr.normal);
      a.groundSurface = _tr.surface;
      snapped = true;
    }
  }
  const endGrounded = snapped || probeGround(world, a);
  a.grounded = endGrounded;
  if (endGrounded) a.lastGroundedTime = time;

  // Events: landing (|vertical speed| > 3 when becoming grounded).
  if (!prevGrounded && endGrounded && -preVy > LAND_MIN_SPEED) {
    world.emit({ type: 'land', actor: a.id, speed: -preVy });
  }

  // Last known free position for stuck recovery.
  if (!hullBlocked(world, pos.x, pos.y, pos.z)) a.lastFreePos.copy(pos);

  // 9. Footsteps.
  if (endGrounded) {
    a.stepAccum += Math.hypot(pos.x - _startPos.x, pos.z - _startPos.z);
    const interval = world.config.moveSpeed === 'comfort' ? FOOTSTEP_DISTANCE_COMFORT : FOOTSTEP_DISTANCE;
    if (a.stepAccum >= interval) {
      a.stepAccum -= interval;
      world.emit({ type: 'footstep', actor: a.id, surface: a.groundSurface });
    }
  }

  // 10. The tracked rig follows the body.
  if (a.kind === 'player') followRig(a, _e.subVectors(pos, _startPos));
}
