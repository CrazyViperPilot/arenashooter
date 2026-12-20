import { Quaternion, Vector3 } from 'three';
import { GRAVITY } from '../config/constants';
import { clamp, damp, lerp, smoothstep } from '../core/math';
import type { WeaponId } from '../core/types';
import type { Actor } from '../sim/Actor';
import type { GameEvent } from '../sim/events';
import { Contact, type BotGround } from './BotGround';
import { BotLegIK, REACH, SOLE } from './BotLegIK';
import { lerpAngle, SNAP_DISTANCE } from './interp';

const UP = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0);
const TAU = Math.PI * 2;
export const YAW_RATE = 30;
export const STRIDE_LENGTH = 1.6;
export const HIT_FLASH_TIME = 0.08;
export const DEATH_TIME = 0.8;

export function smoothFactor(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

function stride(speed: number): number {
  return clamp(STRIDE_LENGTH + (speed - 1.6) * 0.21, 1.1, 2.64);
}

export function advancePhase(phase: number, speed: number, dt: number): number {
  const p = phase + speed * dt / stride(speed) * TAU;
  return p - Math.floor(p / TAU) * TAU;
}

export function deathFall(left: number): number {
  const k = clamp((1 - left / DEATH_TIME) / 0.45, 0, 1);
  return k * (2 - k);
}

export function deathSink(left: number): number {
  const k = clamp(1 - left / (DEATH_TIME * 0.3), 0, 1);
  return 0.9 * k * k;
}

// Axial travel in metres, torso pitch in radians, recovery in seconds.
const KICK: Record<WeaponId, [number, number, number]> = {
  pulse: [0.026, 0.019, 0.085], shotgun: [0.072, 0.095, 0.24],
  plasma: [0.034, 0.026, 0.098], rocket: [0.082, 0.128, 0.32], rail: [0.045, 0.032, 0.105],
};

function impulse(t: number, peak: number, end: number): number {
  return smoothstep(0, peak, t) * (1 - smoothstep(peak, end, t));
}

class Foot {
  readonly ik = new BotLegIK();
  readonly hip = new Vector3();
  readonly target = new Vector3();
  readonly boot = new Quaternion();
  readonly ground = new Contact();
  readonly anchor = new Vector3();
  locked = false;
  soleY = 0;
  lift = 0;
  constructor(readonly side: number) {}
}

/** Per actor. Positions and locks use interpolated world metres, never velocity
 * extrapolation. Presentation time controls only filters and impulse envelopes. */
export class BotAnimation {
  readonly feet = [new Foot(1), new Foot(-1)];
  readonly pelvis = new Vector3();
  private readonly prev = new Vector3();
  private readonly collapse = new Vector3();
  private readonly q = new Quaternion();
  private readonly hitDir = new Vector3();
  private readonly seed: number;
  private clock = 0;
  private vy = 0;
  private dx = 0;
  private dz = 0;
  private flight = 0;
  private tuck = 0;
  private pelvisY = 0;
  private impact = 0;
  private landingAge = 1;
  private shotAge = 2;
  private shot: WeaponId = 'pulse';
  private hitAge = 1;
  private damage = 0;
  private combat = 0;
  private tilt = 0;
  private pad = false;
  private initialized = false;
  phase = 0;
  speed = 0;
  yaw = 0;
  air = 0;
  compression = 0;
  aim = 0;
  shadow = 1;
  pitch = 0;
  roll = 0;
  nod = 0;
  kick = 0;
  pump = 0;
  flash = 0;
  drop = 0;
  sway = 0;

  constructor(id: number) { this.seed = ((id + 1) * 0.61803398875) % 1; }

  reset(): void {
    this.initialized = this.pad = false;
    this.clock = this.speed = this.dx = this.dz = this.vy = this.air = this.flight = this.tuck = 0;
    this.combat = this.impact = this.flash = this.damage = this.tilt = 0;
    this.landingAge = this.shotAge = this.hitAge = 2;
    this.kick = this.pump = this.compression = 0;
    this.phase = this.seed * TAU;
    this.feet[0].locked = this.feet[1].locked = false;
  }

  event(e: GameEvent): void {
    switch (e.type) {
      case 'spawn': this.reset(); break;
      case 'jumpPad': this.pad = true; break;
      case 'land': this.land(e.speed); break;
      case 'fire':
        this.shot = e.weapon;
        this.shotAge = 0;
        break;
      case 'damage':
        this.flash = HIT_FLASH_TIME;
        this.damage = Math.min(1, this.damage * Math.max(0, 1 - this.hitAge * 12) + 0.16 + e.amount / 72);
        this.hitAge = 0;
        if (e.dir) this.hitDir.fromArray(e.dir);
        else this.hitDir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
        break;
    }
  }

  private land(speed: number): void {
    this.impact = clamp((speed - 1) / 11, 0, 1);
    this.landingAge = 0;
  }

  update(dt: number): void {
    this.clock += dt;
    this.shotAge += dt;
    this.hitAge += dt;
    this.landingAge += dt;
    this.flash = Math.max(0, this.flash - dt);
  }

  pose(a: Actor, pos: Vector3, dt: number, dying: number, ground?: BotGround): void {
    // Dead actors stop moving in World. Let an airborne wreck fall visually
    // to the nearest deck while retaining the sim position for the burst.
    let settled = false;
    if (dying > 0 && !a.grounded && ground) {
      const t = DEATH_TIME - dying;
      const floor = this.feet[0].ground;
      ground.sample(pos.x, pos.y, pos.z, floor, 16);
      this.collapse.copy(pos);
      this.collapse.y += Math.min(0, a.vel.y) * t - 0.5 * GRAVITY * t * t;
      if (floor.brush && this.collapse.y <= floor.point.y) {
        this.collapse.y = floor.point.y;
        settled = true;
      }
      pos = this.collapse;
    }
    if (!dying && this.initialized && this.prev.distanceToSquared(pos) > SNAP_DISTANCE ** 2) this.reset();
    const fresh = !this.initialized;
    if (fresh) {
      this.initialized = true;
      this.prev.copy(pos);
      this.yaw = a.viewYaw;
      this.phase = this.seed * TAU;
      this.feet[0].locked = this.feet[1].locked = false;
    }
    // During the frozen countdown the spawn has no ground probe yet.
    const grounded = settled || a.grounded !== false || (a.lastGroundedTime < 0 && !this.flight && !a.vel.y);
    const dx = pos.x - this.prev.x, dz = pos.z - this.prev.z;
    const distance = Math.sqrt(dx * dx + dz * dz);
    this.prev.copy(pos);
    const speed = dt > 0 ? distance / dt : this.speed;
    const fall = dying > 0 ? smoothstep(0.052, 0.43, DEATH_TIME - dying) : 0;
    this.shadow = dying > 0 ? smoothstep(0.17, 0.72, dying) : 1;
    const buckle = dying > 0 ? smoothstep(0, 0.24, DEATH_TIME - dying) : 0;
    if (grounded) {
      if (!dying && this.flight > 0 && this.landingAge > dt && this.vy < -1) this.land(-this.vy);
      this.flight = 0;
      this.pad = false;
      if (!dying && dt > 0) this.phase = advancePhase(this.phase, speed, dt);
    } else this.flight += dt;
    this.air = damp(this.air, grounded ? 0 : 1, grounded ? 35 : 17, dt);
    this.compression = this.impact * impulse(this.landingAge, 0.069, 0.31);
    this.vy = a.vel.y;
    const push = this.vy > 0 ? impulse(this.flight, 0.035, 0.14) : 0;
    this.tuck = grounded ? damp(this.tuck, 0, 38, dt)
      : this.air * smoothstep(0.035, 0.18, this.flight);
    const tuck = this.tuck;
    const moving = distance > 0.00001;
    const k = smoothFactor(22, dt);
    this.speed = lerp(this.speed, speed, k);
    this.dx = lerp(this.dx, moving ? dx / distance : 0, k);
    this.dz = lerp(this.dz, moving ? dz / distance : 0, k);
    this.yaw = lerpAngle(this.yaw, a.viewYaw, smoothFactor(YAW_RATE, dt));
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const side = c * this.dx - s * this.dz, forward = -s * this.dx - c * this.dz;
    const run = smoothstep(0, 1.8, this.speed) * (1 - this.air) * (1 - buckle);
    // Continuous signed components avoid the +/-90 degree backwards-walk flip.
    this.tilt = damp(this.tilt, -side * (0.28 + 0.44 * forward) * run, 16, dt);
    const legYaw = this.yaw + this.tilt;
    const combat = this.shotAge < 1.5 || this.hitAge < 1 || a.cmd?.fireHeld;
    this.combat = damp(this.combat, combat ? 1 : 0, 9, dt);
    const idle = Math.sin(this.clock * 2.35 + this.seed * TAU) * (1 - run);
    const weight = Math.cos(this.phase - 0.95) * run;
    const shift = 0.031 * weight + 0.012 * idle + (this.seed - 0.5) * 0.27 * fall;
    const back = 0.46 * fall;
    const bob = 0.018 * Math.cos(2 * this.phase + 1.1) * run;
    const height = 0.842 + 0.003 * idle - 0.026 * this.combat - 0.048 * run + bob
      + 0.039 * push - 0.065 * tuck - 0.195 * this.compression;
    this.pelvis.set(pos.x + c * shift + s * back, pos.y + height, pos.z - s * shift + c * back);

    this.placeFeet(a, pos, ground, grounded, run, legYaw, side, forward);
    this.solveLegs(pos, legYaw, grounded && !fresh, dt, dying, buckle, fall);
    this.upperBody(a, idle, weight, side * run, forward * run, fall, buckle);
  }

  private placeFeet(a: Actor, pos: Vector3, ground: BotGround | undefined, grounded: boolean,
    run: number, legYaw: number, side: number, forward: number): void {
    const ls = Math.sin(legYaw), lc = Math.cos(legYaw);
    const rising = smoothstep(-4, 4, this.vy), tuck = this.tuck;
    const length = stride(this.speed);
    // Shorter contact interval on lateral bounds keeps the outside leg
    // under the centre of mass while the inside foot clears its partner.
    const lateral = Math.abs(side);
    const grade = grounded ? clamp((1 - (a.groundNormal?.y ?? 1)) * 8, 0, 1) : 0;
    const duty = Math.min(0.46, (0.61 - 0.19 * lateral - 0.11 * grade) / length);
    for (let i = 0; i < 2; i++) {
      const foot = this.feet[i], sign = foot.side;
      const p = (this.phase / TAU + i * 0.5) % 1;
      const swing = clamp((p - duty) / (1 - duty), 0, 1);
      const arc = Math.sin(Math.PI * swing);
      const reach = (duty * 0.5 - p + smoothstep(0, 1, swing)) * length * run;
      const spread = 0.199 + 0.022 * this.combat + 0.025 * lateral * run;
      const stagger = -sign * (0.093 - 0.056 * run + tuck * 0.09);
      let x = pos.x + lc * sign * spread + ls * stagger + this.dx * reach;
      let z = pos.z - ls * sign * spread + lc * stagger + this.dz * reach;
      if (p <= duty && run > 0.8 && grounded) {
        if (!foot.locked) foot.anchor.set(x, 0, z);
        foot.locked = true;
        const ax = foot.anchor.x - x, az = foot.anchor.z - z;
        const lock = (1 - smoothstep(0.73, 1, p / duty)) * (1 - smoothstep(0.025, 0.15, ax * ax + az * az));
        x += ax * lock;
        z += az * lock;
      } else foot.locked = false;
      // Keep boots on their own side even when braking or crossing the aim axis.
      const width = sign * ((x - pos.x) * lc - (z - pos.z) * ls);
      const inward = clamp(width, 0.113, 0.502) - width;
      x += lc * sign * inward;
      z -= ls * sign * inward;
      const floor = foot.ground;
      if (ground) {
        ground.place(x, z, pos, grounded, arc * run, legYaw - sign * 0.09, floor);
        x = floor.point.x;
        z = floor.point.z;
      } else floor.point.set(x, pos.y, z);
      const support = floor.brush && pos.y - floor.point.y < 0.54 && grounded;
      const lift = arc * arc * run * (0.12 + 0.024 * Math.min(this.speed, 5));
      foot.lift = lift + tuck * (0.058 + (0.08 + sign * 0.045) * rising + (this.pad ? 0.043 : 0));
      // Follow a smooth incline while clearing risers in swing. Settle
      // back on the actual tread before the world lock engages.
      let base = support ? floor.point.y : pos.y;
      if (support && floor.stair && grade > 0) {
        const n = a.groundNormal;
        const incline = pos.y - ((x - pos.x) * n.x + (z - pos.z) * n.z) / n.y;
        base = lerp(base, incline, smoothstep(0, 0.12, lift));
      }
      foot.soleY = base + foot.lift;
      // Break at the toe as the heel leaves the floor, then dorsiflex
      // before touchdown. Scale by clearance to keep the tread off the floor.
      const toe = lift * (-1.38 - 1.12 * Math.cos(Math.PI * swing) * forward) - 0.21 * tuck;
      foot.boot.setFromAxisAngle(UP, legYaw - sign * 0.09)
        .multiply(this.q.setFromAxisAngle(X, toe));
      if (support) foot.boot.premultiply(this.q.setFromUnitVectors(UP, floor.normal));
      foot.target.set(0, SOLE, 0).applyQuaternion(foot.boot);
      foot.target.x += x;
      foot.target.y += foot.soleY;
      foot.target.z += z;
      foot.hip.set(this.pelvis.x + lc * sign * 0.118, 0, this.pelvis.z - ls * sign * 0.118);
      const hx = foot.hip.x - foot.target.x, hz = foot.hip.z - foot.target.z;
      const limit = foot.target.y + Math.sqrt(Math.max(0.16, REACH * REACH - hx * hx - hz * hz));
      this.pelvis.y = Math.min(this.pelvis.y, limit);
    }
  }

  private solveLegs(pos: Vector3, legYaw: number, recover: boolean, dt: number,
    dying: number, buckle: number, fall: number): void {
    // A lower reach ceiling is hard. Recover from it progressively when
    // the trailing boot clears a stair, avoiding a sudden upward pop.
    if (recover && !dying) {
      this.pelvis.y = Math.min(this.pelvis.y, damp(this.pelvisY + pos.y, this.pelvis.y, 26, dt));
    }
    this.pelvisY = this.pelvis.y - pos.y;
    this.pelvis.y = lerp(this.pelvis.y, pos.y + 0.49 - 0.27 * fall, buckle);
    const sink = dying ? deathSink(dying) : 0;
    this.pelvis.y -= sink;
    for (let i = 0; i < 2; i++) {
      const foot = this.feet[i];
      foot.hip.y = this.pelvis.y;
      foot.target.y -= sink;
      foot.ik.solve(foot.hip, foot.target, legYaw, foot.boot);
    }
  }

  private upperBody(a: Actor, idle: number, weight: number, lateral: number, forward: number,
    fall: number, buckle: number): void {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const profile = KICK[this.shot];
    const recoil = this.shot === a.weapon ? impulse(this.shotAge, Math.min(0.032, profile[2] * 0.18), profile[2]) : 0;
    this.kick = profile[0] * recoil;
    this.pump = this.shot === 'shotgun' && a.weapon === 'shotgun' ? 0.064 * impulse(this.shotAge - 0.11, 0.13, 0.34) : 0;
    const hit = this.damage * impulse(this.hitAge, 0.028, 0.165);
    const hitSide = c * this.hitDir.x - s * this.hitDir.z;
    const hitBack = s * this.hitDir.x + c * this.hitDir.z;
    this.aim = lerp(a.viewPitch, 1.46, fall);
    const lean = a.viewPitch * 0.25 - 0.044 - 0.032 * this.combat - forward * 0.13
      - 0.14 * this.compression + profile[1] * recoil + 0.105 * hitBack * hit;
    this.pitch = lerp(lean, 1.57, fall);
    this.roll = -0.126 * lateral - 0.024 * weight - 0.01 * idle - 0.105 * hitSide * hit + (this.seed - 0.5) * 0.86 * fall;
    this.nod = 0.008 * idle - 0.09 * this.compression - 0.22 * buckle;
    this.drop = 0.48 * buckle + 0.61 * fall;
    this.sway = 0.004 * idle + 0.007 * weight;
  }
}
