// Bot aim (ARCHITECTURE §8.5): aim point (chest / feet + projectile lead), a wandering Ornstein-Uhlenbeck aim error
// that converges while tracking the same target, and a damped, turn-rate-limited aim spring that overshoots on flicks.
// Nothing here reads the world: the brain passes in what the bot perceives (tests drive it with synthetic targets).
//
// Error model: two normalised OU processes z (unit stationary variance, θ = AIM_OU_THETA) scaled every tick by
//   σ = aimErrorDeg · (1 + aimMovingPenalty · lateralSpeed) · settle
// (pitch error × AIM_PITCH_ERROR_SCALE). Because σ multiplies a unit process, the error shrinks immediately as
// `settle` decays from 1 to AIM_SETTLE_MIN over aimSettleTime; a target switch resets settle to 1, damage adds +0.5.
// Spring: yawAcc = ω²·(goal − yaw) + 2ζω·(ff·losRate − yawVel), ω = 1/aimSmoothing, ζ = aimDamping, ff = aimFeedForward;
// |angular velocity| ≤ aimTurnSpeedDeg. The aim is never perfect: the error never settles below 0.35 σ and every
// hitscan shot adds an independent flinch (shotJitterDeg / railJitterDeg).
import { Vector3 } from 'three';
import { GRAVITY } from '../config/constants';
import type { DifficultyProfile } from '../config/difficulty';
import type { WeaponDef } from '../config/weapons';
import { angleDiff, clamp, wrapAngle } from '../core/math';
import type { Rng } from '../core/rng';

const DEG = Math.PI / 180;
export const AIM_OU_THETA = 2; // 1/s
export const AIM_SETTLE_MIN = 0.35;
export const AIM_SETTLE_DAMAGE = 0.5; // added to settle when the bot takes damage
export const AIM_SETTLE_MAX = 1.5;
export const AIM_PITCH_ERROR_SCALE = 0.75; // vertical error is smaller than horizontal (targets move sideways)
/** Chest aim point = feet + (eyeHeight + 0.1) · this (≈ 1.05 m for a standing 1.6 m eye height, mid hit capsule). */
export const AIM_CHEST_FRACTION = 0.62;
export const AIM_HIP_HEIGHT = 0.45; // plasma at the hips of grounded targets (splashAimAtFeet profiles)
export const AIM_FEET_HEIGHT = 0.08; // rockets at the feet
export const AIM_MAX_PITCH = 1.45;
const LOOK_OMEGA_SCALE = 0.55; // idle look-around is calmer than combat tracking
const LOOK_TURN_SCALE = 0.5;
const LOOK_DAMPING = 0.95;
const MAX_GRAVITY_DROP = 3; // m, cap on the predicted fall of an airborne target

/** Unit direction from yaw (§ header convention, forward = (-sin, 0, -cos)) and pitch (+ up). */
export function dirFromAngles(yaw: number, pitch: number, out: Vector3): Vector3 {
  const cp = Math.cos(pitch);
  return out.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
}

/** Great-circle angle (rad) between two yaw/pitch directions. */
export function angleBetween(yawA: number, pitchA: number, yawB: number, pitchB: number): number {
  const ca = Math.cos(pitchA), cb = Math.cos(pitchB);
  const dot = ca * cb * Math.cos(angleDiff(yawA, yawB)) + Math.sin(pitchA) * Math.sin(pitchB);
  return Math.acos(clamp(dot, -1, 1));
}

/**
 * Projectile intercept: point to aim at so a projectile of `speed` from `origin` meets a target at `target` moving
 * with `vel` (constant velocity; with `gravity` the target's fall is added, capped at MAX_GRAVITY_DROP). Only
 * `accuracy` (0..1) of the lead is applied. Writes the aim point into `out`; returns the intercept time (s).
 */
export function leadPoint(
  origin: Vector3, target: Vector3, vel: Vector3, speed: number, accuracy: number, gravity: boolean, out: Vector3, g = GRAVITY,
): number {
  const dx = target.x - origin.x, dy = target.y - origin.y, dz = target.z - origin.z;
  const c = dx * dx + dy * dy + dz * dz;
  const b = 2 * (dx * vel.x + dy * vel.y + dz * vel.z);
  const a = vel.x * vel.x + vel.y * vel.y + vel.z * vel.z - speed * speed;
  let t: number;
  if (a < -1e-9) {
    const disc = b * b - 4 * a * c;
    t = (b + Math.sqrt(Math.max(0, disc))) / (-2 * a);
  } else {
    t = Math.sqrt(c) / Math.max(speed, 1e-6); // target as fast as the projectile: no exact intercept
  }
  if (!(t >= 0) || !Number.isFinite(t)) t = 0;
  let fall = 0;
  if (gravity) fall = Math.min(MAX_GRAVITY_DROP, 0.5 * g * t * t);
  out.set(
    target.x + vel.x * t * accuracy,
    target.y + (vel.y * t - fall) * accuracy,
    target.z + vel.z * t * accuracy,
  );
  return t;
}

/** Yaw / pitch rates (rad/s) of the line of sight to a point at relative offset d moving with relative velocity v. */
export function losRates(dx: number, dy: number, dz: number, vx: number, vy: number, vz: number, out: { yaw: number; pitch: number }): void {
  const h2 = dx * dx + dz * dz;
  const h = Math.sqrt(h2);
  if (h2 < 1e-6) {
    out.yaw = 0;
    out.pitch = 0;
    return;
  }
  // yaw = atan2(-x, -z) → d/dt = (z·vx − x·vz) / h²; pitch = atan2(y, h) → (h·vy − y·dh) / (h² + y²)
  out.yaw = (dz * vx - dx * vz) / h2;
  const dh = (dx * vx + dz * vz) / h;
  out.pitch = (h * vy - dy * dh) / (h2 + dy * dy);
}

export type AimMode = 'track' | 'look';

/** The aim spring + OU error of one bot. Pure state machine (rng passed in), allocation-free. */
export class AimController {
  yaw = 0;
  pitch = 0;
  yawVel = 0;
  pitchVel = 0;
  /** Current error offsets (rad) added to the desired angles. */
  errYaw = 0;
  errPitch = 0;
  /** Current error σ (rad), 0 while looking around. */
  sigma = 0;
  settle = 1;
  target = -1;
  private zYaw = 0;
  private zPitch = 0;

  reset(yaw: number, pitch: number, rng?: Rng): void {
    this.yaw = wrapAngle(yaw);
    this.pitch = clamp(pitch, -AIM_MAX_PITCH, AIM_MAX_PITCH);
    this.yawVel = 0;
    this.pitchVel = 0;
    this.errYaw = 0;
    this.errPitch = 0;
    this.sigma = 0;
    this.settle = 1;
    this.target = -1;
    this.zYaw = rng !== undefined ? rng.gaussian() : 0;
    this.zPitch = rng !== undefined ? rng.gaussian() : 0;
  }

  /** Target switch → settle back to 1 (also when re-acquiring after losing sight). -1 = no target. */
  setTarget(id: number): void {
    if (id === this.target) return;
    this.target = id;
    if (id >= 0) this.settle = Math.max(this.settle, 1);
  }

  /** Taking damage shakes the aim (+50 %). */
  onDamaged(): void {
    this.settle = Math.min(AIM_SETTLE_MAX, Math.max(this.settle, AIM_SETTLE_MIN) + AIM_SETTLE_DAMAGE);
  }

  /**
   * One tick toward (desiredYaw, desiredPitch). `track` = aiming at the current target (error, settle, feed-forward
   * of the line-of-sight rates `ffYaw` / `ffPitch`, rad/s); `look` = calm look-around (no error, softer spring).
   * `lateralSpeed` (m/s): target speed across the line of sight relative to the bot.
   */
  update(
    dt: number, rng: Rng, p: DifficultyProfile, desiredYaw: number, desiredPitch: number,
    ffYaw: number, ffPitch: number, lateralSpeed: number, mode: AimMode,
  ): void {
    const decay = Math.exp(-AIM_OU_THETA * dt);
    const kick = Math.sqrt(1 - decay * decay);
    this.zYaw = this.zYaw * decay + kick * rng.gaussian();
    this.zPitch = this.zPitch * decay + kick * rng.gaussian();
    const track = mode === 'track';
    if (track) {
      const rate = (1 - AIM_SETTLE_MIN) / Math.max(p.aimSettleTime, 1e-3);
      this.settle = Math.max(AIM_SETTLE_MIN, this.settle - rate * dt);
      this.sigma = p.aimErrorDeg * DEG * (1 + p.aimMovingPenalty * lateralSpeed) * this.settle;
    } else {
      this.sigma = 0;
    }
    this.errYaw = this.sigma * this.zYaw;
    this.errPitch = this.sigma * this.zPitch * AIM_PITCH_ERROR_SCALE;
    const goalYaw = desiredYaw + this.errYaw;
    const goalPitch = clamp(desiredPitch + this.errPitch, -AIM_MAX_PITCH, AIM_MAX_PITCH);

    const omega = (track ? 1 : LOOK_OMEGA_SCALE) / Math.max(p.aimSmoothing, 1e-3);
    const zeta = track ? p.aimDamping : LOOK_DAMPING;
    const ff = track ? p.aimFeedForward : 0;
    const w2 = omega * omega, damp = 2 * zeta * omega;
    this.yawVel += (w2 * angleDiff(this.yaw, goalYaw) + damp * (ff * ffYaw - this.yawVel)) * dt;
    this.pitchVel += (w2 * (goalPitch - this.pitch) + damp * (ff * ffPitch - this.pitchVel)) * dt;
    const maxRate = p.aimTurnSpeedDeg * DEG * (track ? 1 : LOOK_TURN_SCALE);
    const cy = this.yawVel * Math.cos(this.pitch);
    const rate = Math.sqrt(cy * cy + this.pitchVel * this.pitchVel);
    if (rate > maxRate) {
      const k = maxRate / rate;
      this.yawVel *= k;
      this.pitchVel *= k;
    }
    this.yaw = wrapAngle(this.yaw + this.yawVel * dt);
    this.pitch = clamp(this.pitch + this.pitchVel * dt, -AIM_MAX_PITCH, AIM_MAX_PITCH);
  }
}

/** What a bot perceives of its target (structural subset of Actor). */
export interface AimSubject {
  readonly pos: Vector3;
  readonly vel: Vector3;
  readonly grounded: boolean;
  readonly eyeHeight: number;
}

const _rates = { yaw: 0, pitch: 0 };
const _base = new Vector3();
const _rel = new Vector3();

/**
 * Full aim of one bot: perceived target velocity (smoothed), aim point per weapon (chest; plasma hips / rocket feet
 * for splashAimAtFeet profiles; projectile lead), the controller, the fire-cone angle and per-shot flinch.
 */
export class BotAim {
  readonly ctl = new AimController();
  /** Perceived (smoothed) target velocity. */
  readonly estVel = new Vector3();
  /** Desired aim point (no error) of the last `track` call. */
  readonly point = new Vector3();
  desiredYaw = 0;
  desiredPitch = 0;
  /** Target speed across the line of sight (m/s) of the last `track` call. */
  lateralSpeed = 0;
  /** What pulls an airborne target down (m/s²): the world's. */
  gravity = GRAVITY;
  private estTarget = -1;

  reset(yaw: number, pitch: number, rng?: Rng): void {
    this.ctl.reset(yaw, pitch, rng);
    this.estVel.set(0, 0, 0);
    this.estTarget = -1;
    this.desiredYaw = this.ctl.yaw;
    this.desiredPitch = this.ctl.pitch;
    this.lateralSpeed = 0;
  }

  /** Aim point for `def` at a target with perceived velocity `vel` from `eye`. */
  aimPoint(eye: Vector3, target: AimSubject, vel: Vector3, def: WeaponDef, p: DifficultyProfile, out: Vector3): Vector3 {
    const feet = target.pos;
    let h = (target.eyeHeight + 0.1) * AIM_CHEST_FRACTION;
    if (p.splashAimAtFeet && target.grounded && def.splashRadius > 0 && eye.y > feet.y + 0.3) {
      h = def.splashRadius >= 2 ? AIM_FEET_HEIGHT : AIM_HIP_HEIGHT;
    }
    _base.set(feet.x, feet.y + h, feet.z);
    if (def.kind === 'projectile' && def.projectileSpeed > 0) {
      leadPoint(eye, _base, vel, def.projectileSpeed, p.leadAccuracy, !target.grounded, out, this.gravity);
    } else {
      out.copy(_base);
    }
    return out;
  }

  /**
   * Track `target` (id `targetId`) with weapon `def`. `selfVel` = the bot's own velocity (known exactly). Call once per
   * tick while the bot aims at a target.
   */
  track(
    dt: number, rng: Rng, p: DifficultyProfile, eye: Vector3, selfVel: Vector3, targetId: number,
    target: AimSubject, def: WeaponDef,
  ): void {
    if (targetId !== this.estTarget) {
      this.estTarget = targetId;
      this.estVel.set(0, 0, 0); // a fresh target's motion is not known yet
    }
    const k = 1 - Math.exp(-dt / Math.max(p.velEstimateTime, 1e-3));
    this.estVel.x += (target.vel.x - this.estVel.x) * k;
    this.estVel.y += ((target.grounded ? 0 : target.vel.y) - this.estVel.y) * k;
    this.estVel.z += (target.vel.z - this.estVel.z) * k;
    this.ctl.setTarget(targetId);
    this.aimPoint(eye, target, this.estVel, def, p, this.point);
    const dx = this.point.x - eye.x, dy = this.point.y - eye.y, dz = this.point.z - eye.z;
    this.setDesired(dx, dy, dz);
    _rel.subVectors(this.estVel, selfVel);
    losRates(dx, dy, dz, _rel.x, _rel.y, _rel.z, _rates);
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    // Speed across the line of sight.
    const along = dist > 1e-6 ? (_rel.x * dx + _rel.y * dy + _rel.z * dz) / dist : 0;
    this.lateralSpeed = Math.sqrt(Math.max(0, _rel.lengthSq() - along * along));
    this.ctl.update(dt, rng, p, this.desiredYaw, this.desiredPitch, _rates.yaw, _rates.pitch, this.lateralSpeed, 'track');
  }

  /** Calm look toward a world point (no target). */
  lookAt(dt: number, rng: Rng, p: DifficultyProfile, eye: Vector3, point: Vector3): void {
    this.point.copy(point);
    this.setDesired(point.x - eye.x, point.y - eye.y, point.z - eye.z);
    this.ctl.setTarget(-1);
    this.lateralSpeed = 0;
    this.ctl.update(dt, rng, p, this.desiredYaw, this.desiredPitch, 0, 0, 0, 'look');
  }

  /** Calm look along a yaw / pitch. */
  lookAngles(dt: number, rng: Rng, p: DifficultyProfile, yaw: number, pitch: number): void {
    this.desiredYaw = wrapAngle(yaw);
    this.desiredPitch = clamp(pitch, -AIM_MAX_PITCH, AIM_MAX_PITCH);
    this.ctl.setTarget(-1);
    this.lateralSpeed = 0;
    this.ctl.update(dt, rng, p, this.desiredYaw, this.desiredPitch, 0, 0, 0, 'look');
  }

  /** Angle (rad) between the current aim and the desired (error-free) aim. */
  offAngle(): number {
    return angleBetween(this.ctl.yaw, this.ctl.pitch, this.desiredYaw, this.desiredPitch);
  }

  /** Current aim direction with an optional per-shot flinch of σ `jitterRad`. */
  writeDir(out: Vector3, jitterRad: number, rng: Rng | null): Vector3 {
    let yaw = this.ctl.yaw, pitch = this.ctl.pitch;
    if (jitterRad > 0 && rng !== null) {
      yaw += rng.gaussian() * jitterRad;
      pitch += rng.gaussian() * jitterRad * AIM_PITCH_ERROR_SCALE;
    }
    return dirFromAngles(yaw, clamp(pitch, -AIM_MAX_PITCH, AIM_MAX_PITCH), out);
  }

  private setDesired(dx: number, dy: number, dz: number): void {
    const h = Math.hypot(dx, dz);
    if (h > 1e-6) this.desiredYaw = Math.atan2(-dx, -dz);
    this.desiredPitch = clamp(Math.atan2(dy, Math.max(h, 1e-6)), -AIM_MAX_PITCH, AIM_MAX_PITCH);
  }
}

/** Per-shot flinch σ (rad) for weapon `def` (projectiles: none; their misses come from lead and aim error). */
export function shotJitter(def: WeaponDef, p: DifficultyProfile): number {
  if (def.kind !== 'hitscan') return 0;
  return (def.id === 'rail' ? p.railJitterDeg : p.shotJitterDeg) * DEG;
}
