// Player rig resolution and view (eye / aim) for all actors (ARCHITECTURE §6.3).
// Tracked actors (kind 'player') own a rig: rigOrigin / rigYaw place the tracking space in the world and the
// invariant rigOrigin.y === pos.y holds (the rig floor is the body's feet); roomscale only changes x/z (and the
// y that a blocked slide along a slope produces, which moves the body and rig together).
import { Vector3 } from 'three';
import {
  BOT_EYE_HEIGHT, HULL_HALF_WIDTH, HULL_HEIGHT, PLAYER_EYE_MAX, PLAYER_EYE_MIN, ROOMSCALE_MAX_STEP,
} from '../config/constants';
import { clamp, wrapAngle, yawOf } from '../core/math';
import type { Actor } from './Actor';
import { TRACE_EPSILON, createTrace } from './collision/trace';
import type { CollisionWorld } from './collision/CollisionWorld';
import type { World } from './World';

const HALF_Y = HULL_HEIGHT / 2;
const _half = new Vector3(HULL_HALF_WIDTH, HALF_Y, HULL_HALF_WIDTH);
const _tr = createTrace();
const _s = new Vector3();
const _e = new Vector3();
const _rem = new Vector3();
const _moved = new Vector3();

/**
 * Slides the body hull horizontally by (dx, dz) (no step-up). Result in `out` (displacement actually achieved).
 * Up to 3 bumps; remaining motion is clipped against each hit plane. A start-solid hull does not move.
 */
function slideHorizontal(col: CollisionWorld, pos: Vector3, dx: number, dz: number, out: Vector3): Vector3 {
  out.set(0, 0, 0);
  _rem.set(dx, 0, dz);
  let cx = pos.x, cy = pos.y + HALF_Y, cz = pos.z;
  for (let bump = 0; bump < 3; bump++) {
    _s.set(cx, cy, cz);
    _e.set(cx + _rem.x, cy + _rem.y, cz + _rem.z);
    col.traceBox(_s, _e, _half, _tr);
    if (_tr.startSolid) break;
    cx = _tr.endPos.x;
    cy = _tr.endPos.y;
    cz = _tr.endPos.z;
    if (_tr.fraction >= 1) break;
    const rest = 1 - _tr.fraction;
    _rem.multiplyScalar(rest);
    const back = _rem.dot(_tr.normal) * (1 + TRACE_EPSILON);
    _rem.addScaledVector(_tr.normal, -back);
    if (_rem.lengthSq() < 1e-10) break;
  }
  return out.set(cx - pos.x, cy - HALF_Y - pos.y, cz - pos.z);
}

/** Tracked actor: the rig follows the body by `delta` (called by movement after a move). */
export function followRig(actor: Actor, delta: Vector3): void {
  actor.rigOrigin.add(delta);
}

/**
 * Spawn: `rigYaw = yawRad - cmd.headYaw`; `rigOrigin` is chosen so the current head is above `pos`, `rigOrigin.y = pos.y`;
 * `prev*` = current (no interpolation across the teleport). Does not move the actor.
 */
export function placeRigAtSpawn(actor: Actor, pos: Vector3, yawRad: number): void {
  const h = actor.cmd.head;
  actor.rigYaw = wrapAngle(yawRad - actor.cmd.headYaw);
  const c = Math.cos(actor.rigYaw), s = Math.sin(actor.rigYaw);
  actor.rigOrigin.set(pos.x - (c * h.x + s * h.z), pos.y, pos.z - (-s * h.x + c * h.z));
  actor.prevRigOrigin.copy(actor.rigOrigin);
  actor.prevRigYaw = actor.rigYaw;
  actor.heightOffset = actor.cmd.heightOffset;
}

function writeAim(actor: Actor): void {
  const d = actor.aimDir;
  const len = d.length();
  if (len > 1e-9) d.multiplyScalar(1 / len);
  else d.set(0, 0, -1);
  if (d.x * d.x + d.z * d.z > 1e-12) actor.viewYaw = yawOf(d.x, d.z);
  actor.viewPitch = Math.asin(clamp(d.y, -1, 1));
}

function resolveTracked(world: World, a: Actor): void {
  const cmd = a.cmd;
  const h = cmd.head;
  a.heightOffset = cmd.heightOffset;
  const o = a.rigOrigin;

  // 1. Turn: pivot around the head.
  let c = Math.cos(a.rigYaw), s = Math.sin(a.rigYaw);
  let hx = o.x + c * h.x + s * h.z;
  let hz = o.z - s * h.x + c * h.z;
  if (cmd.turnDelta !== 0) {
    a.rigYaw = wrapAngle(a.rigYaw + cmd.turnDelta);
    c = Math.cos(a.rigYaw);
    s = Math.sin(a.rigYaw);
    o.x = hx - (c * h.x + s * h.z);
    o.z = hz - (-s * h.x + c * h.z);
    if (cmd.snapTurn) {
      a.prevRigYaw = a.rigYaw;
      a.prevRigOrigin.copy(o);
    }
  }

  // 2. Roomscale follow (alive only). Physical walking is not locomotion, so it also applies while frozen.
  if (a.alive) {
    const dx = hx - a.pos.x;
    const dz = hz - a.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > ROOMSCALE_MAX_STEP) {
      // Recenter / tracking jump: move the rig, not the body.
      o.x -= dx;
      o.z -= dz;
      a.prevRigOrigin.x = o.x;
      a.prevRigOrigin.z = o.z;
    } else if (dist > 1e-6) {
      slideHorizontal(world.col, a.pos, dx, dz, _moved);
      a.pos.add(_moved);
      // Whatever the body could not follow is taken back from the rig, so the head is pushed out of walls.
      o.x -= dx - _moved.x;
      o.z -= dz - _moved.z;
      o.y += _moved.y;
    }
    hx = o.x + c * h.x + s * h.z;
    hz = o.z - s * h.x + c * h.z;
  }

  // 4. View.
  a.eyeHeight = clamp(h.y + cmd.heightOffset, PLAYER_EYE_MIN, PLAYER_EYE_MAX);
  a.eyePos.set(hx, a.pos.y + a.eyeHeight, hz);
  const ao = cmd.aimOrigin;
  const ay = ao.y + cmd.heightOffset;
  a.aimOrigin.set(o.x + c * ao.x + s * ao.z, o.y + ay, o.z - s * ao.x + c * ao.z);
  const ad = cmd.aimDir;
  a.aimDir.set(c * ad.x + s * ad.z, ad.y, -s * ad.x + c * ad.z);
  writeAim(a);
}

function resolveUntracked(a: Actor): void {
  a.eyeHeight = a.orb > 0 ? 2 * a.orb - 0.1 : BOT_EYE_HEIGHT * a.scale; // a ball: both ends of the hit capsule in its middle
  a.eyePos.set(a.pos.x, a.pos.y + a.eyeHeight, a.pos.z);
  a.aimOrigin.copy(a.eyePos);
  a.aimDir.copy(a.cmd.aimDir);
  writeAim(a);
}

/**
 * Per tick, every actor. Player: turn, roomscale follow, eye/aim from the tracked head and aim ray (§6.3).
 * Bots / dummies: eye = pos + (0, 1.6, 0), aim from `cmd.aimDir` (world space).
 * `frozen` (countdown / ended) does not stop turning or roomscale follow; only locomotion and firing are frozen.
 */
export function resolveView(world: World, actor: Actor, frozen: boolean): void {
  void frozen;
  if (actor.kind === 'player') resolveTracked(world, actor);
  else resolveUntracked(actor);
}
