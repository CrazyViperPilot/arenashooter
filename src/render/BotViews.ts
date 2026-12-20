// Five shared body meshes and one batch per held weapon. Pose matrices are
// precomputed in the aim frame. All scratch storage is reused in sync/update.
import {
  BufferGeometry,
  Color,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
  type Object3D,
} from 'three';
import { botPatternOf } from '../config/botNames';
import { MAX_ACTORS } from '../config/constants';
import { angleDiff } from '../core/math';
import type { EventBus } from '../core/events';
import type { WeaponId } from '../core/types';
import { WEAPON_ORDER } from '../core/types';
import type { GameEvent } from '../sim/events';
import type { World } from '../sim/World';
import { ARM_REACH, armorMaterial, buildBotParts } from './botArmor';
import { interpVec3, lerpAngle } from './interp';
import { buildBotWeapon } from './viewmodels/weaponModels';

export { BASE_DARKEN, botPartTriangles } from './botArmor';
export const HIT_FLASH_TIME = 0.08;
/** Per-actor animation state capacity (ids beyond are not drawn). */
const STATE_CAP = 64;
/** Yaw smoothing rate (1/s): ~95 % converged after 0.1 s. */
export const YAW_RATE = 30;
const SPEED_RATE = 12;
const LEG_TURN_RATE = 14;
/** Metres travelled per full stride cycle (both legs). */
export const STRIDE_LENGTH = 1.6;
const MAX_SWING = 0.8;
const HIP_Y = 0.87;
const TORSO_PITCH = 0.25;
/** Collapse animation length (s): the body falls backwards, darkens, then sinks through the floor and is hidden. */
export const DEATH_TIME = 0.8;
const DEATH_FALL = 0.45; // fraction of DEATH_TIME spent falling (ease-out), then a short lie, then the sink

const AXIS_Y = new Vector3(0, 1, 0);
const AXIS_Z = new Vector3(0, 0, 1);
const AXIS_X = new Vector3(1, 0, 0);
const ONE = new Vector3(1, 1, 1);
const TWO_PI = Math.PI * 2;
/** Fallback identity colours when an actor has colour 0. */
const PALETTE = [0xff4d4d, 0x4dd2ff, 0xffc83d, 0x7dff5a, 0xd36bff, 0xff8a3d, 0x3dffd0, 0xff5aa8];

// ---- pure animation math (unit-tested) ----

/** Exponential smoothing factor for a rate (1/s) and dt. */
export function smoothFactor(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

/** Advance the stride phase (radians) by horizontal speed over dt; wrapped to [0, 2π). */
export function advancePhase(phase: number, speed: number, dt: number): number {
  const p = phase + (speed / STRIDE_LENGTH) * TWO_PI * dt;
  return p - Math.floor(p / TWO_PI) * TWO_PI;
}

/** Leg swing amplitude (rad) for a horizontal speed: 0 when standing, saturates at ~4 m/s. */
export function swingAmplitude(speed: number): number {
  const k = speed / 4;
  return MAX_SWING * (k > 1 ? 1 : k < 0 ? 0 : k);
}

/** Result holder for `legDirection` (no allocation). */
export interface LegDir {
  /** Leg yaw relative to the body yaw (|rel| <= π/2). */
  rel: number;
  /** +1 moving forward, -1 moving backward (walk cycle plays reversed). */
  dir: number;
}

/** Leg orientation for a velocity (vx, vz) and body yaw (forward = -Z rotated by yaw). Idle -> rel 0. */
export function legDirection(yaw: number, vx: number, vz: number, out: LegDir): LegDir {
  if (vx * vx + vz * vz < 0.04) { out.rel = 0; out.dir = 1; return out; }
  let rel = angleDiff(yaw, Math.atan2(-vx, -vz));
  let dir = 1;
  if (rel > Math.PI / 2) { rel -= Math.PI; dir = -1; }
  else if (rel < -Math.PI / 2) { rel += Math.PI; dir = -1; }
  out.rel = rel;
  out.dir = dir;
  return out;
}

/** Death collapse progress 0..1 (eased fall) for time left in the collapse. */
export function deathFall(left: number): number {
  const t = 1 - left / DEATH_TIME; // 0 at death .. 1 at the end
  const k = t / DEATH_FALL;
  const f = k >= 1 ? 1 : k <= 0 ? 0 : 1 - (1 - k) * (1 - k);
  return f;
}

/** Sink depth (m) of a collapsing body: 0 while falling/lying, grows over the last 30 %, 0.9 m deep. */
export function deathSink(left: number): number {
  const t = 1 - left / DEATH_TIME;
  const k = t < 0.7 ? 0 : (t - 0.7) / 0.3;
  return 0.9 * (k > 1 ? 1 : k < 0 ? 0 : k) * k;
}

/** Vertical torso bob (m) for a stride phase and swing amplitude. */
export function bobHeight(phase: number, amp: number): number {
  return Math.abs(Math.sin(phase)) * 0.045 * (amp / MAX_SWING);
}

/** Colour-blind stripe patterns (T5.3): which part groups of a bot are drawn in the neutral light tint instead of the identity colour. */
export const PART_TORSO = 1;
export const PART_HEAD = 2;
export const PART_ARMS = 4;
export const PART_LEGS = 8;
export const BOT_PATTERN_NEUTRAL: readonly number[] = [0, PART_LEGS, PART_ARMS, PART_HEAD, PART_ARMS | PART_LEGS, PART_TORSO, PART_HEAD | PART_LEGS, PART_TORSO | PART_ARMS];
const NEUTRAL_TINT = 0xdfe6f2;
/** Neutral tint for identities that are themselves near-white (a light neutral would make their pattern invisible). */
const NEUTRAL_TINT_DARK = 0x3c4252;
/** True for pale, desaturated identity colours (white-ish). */
export function isNearWhite(hex: number): boolean {
  const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  return mx >= 204 && (mx - mn) / mx < 0.25;
}

// Grip origin and barrel axis are defined by weaponModels.ts. Off hand rests
// against the magazine, pump, emitter collar, tube or twin-rail receiver.
const SUPPORT: Record<WeaponId, [number, number]> = {
  pulse: [-0.24, -0.062], shotgun: [-0.276, -0.083], plasma: [-0.207, -0.07],
  rocket: [-0.247, -0.068], rail: [-0.202, -0.054],
};
const GRIP_X = 0.134, GRIP_Y = -0.081, GRIP_Z = -0.369;
const WEAPON = new Matrix4().makeTranslation(GRIP_X, GRIP_Y, GRIP_Z);

function armPose(x: number, y: number, z: number, side: number): Matrix4 {
  const shoulder = side * 0.251;
  const dx = x - shoulder;
  const pose = new Matrix4().makeRotationY(Math.atan2(-dx, -z));
  pose.multiply(new Matrix4().makeRotationX(Math.atan2(y, Math.hypot(dx, z))));
  pose.scale(new Vector3(1, 1, Math.hypot(dx, y, z) / ARM_REACH));
  return pose.setPosition(shoulder, 0, 0);
}

const GRIPS = {} as Record<WeaponId, [Matrix4, Matrix4]>;
for (const id of WEAPON_ORDER) {
  const [z, y] = SUPPORT[id];
  GRIPS[id] = [
    armPose(GRIP_X, GRIP_Y - (id === 'rocket' ? 0.105 : 0.077), GRIP_Z + 0.013, 1),
    armPose(GRIP_X - 0.025, GRIP_Y + y, GRIP_Z + z, -1),
  ];
}

export interface BotDeathInfo {
  actor: number;
  /** World position of the feet at the moment of death (scratch object: copy before keeping). */
  pos: Vector3;
  color: number;
}

export class BotViews {
  /** Called once when a drawn bot/dummy dies (for FxDirector bursts). `info` is reused between calls. */
  onDeath: ((info: BotDeathInfo) => void) | null = null;

  private readonly parent: Object3D;
  private readonly torso: InstancedMesh;
  private readonly head: InstancedMesh;
  private readonly visor: InstancedMesh;
  private readonly arms: InstancedMesh;
  private readonly legs: InstancedMesh;
  private readonly partMeshes: InstancedMesh[];
  private readonly weaponMeshes: Record<WeaponId, InstancedMesh>;
  private readonly weaponCounts: Record<WeaponId, number> = { pulse: 0, shotgun: 0, plasma: 0, rocket: 0, rail: 0 };
  // [flash, brightness] per actor. A divisor of two repeats the pair for both limbs.
  private readonly bodyResponse = new InstancedBufferAttribute(new Float32Array(MAX_ACTORS * 2), 2);
  private readonly limbResponse = new InstancedBufferAttribute(new Float32Array(MAX_ACTORS * 2), 2, false, 2);
  private readonly flash = new Float32Array(STATE_CAP);
  /** Seconds of collapse animation left per actor (0 = none). */
  private readonly dying = new Float32Array(STATE_CAP);
  private readonly unsub: () => void;
  private readonly ownGeometry: BufferGeometry[] = [];
  private readonly ownMaterial: (MeshLambertMaterial | MeshBasicMaterial)[] = [];

  // per-actor animation state (indexed by actor id)
  private readonly seen = new Uint8Array(STATE_CAP); // was drawn alive last sync
  private readonly yawTarget = new Float32Array(STATE_CAP);
  private readonly yawShown = new Float32Array(STATE_CAP);
  private readonly speedTarget = new Float32Array(STATE_CAP);
  private readonly speedShown = new Float32Array(STATE_CAP);
  private readonly phase = new Float32Array(STATE_CAP);
  private readonly legRelTarget = new Float32Array(STATE_CAP);
  private readonly legRelShown = new Float32Array(STATE_CAP);
  private readonly legDirTarget = new Float32Array(STATE_CAP);
  private readonly lastPos = new Float32Array(STATE_CAP * 3);
  private readonly lastColor = new Uint32Array(STATE_CAP);
  private readonly seenNow = new Uint8Array(STATE_CAP);

  // scratch
  private readonly pos = new Vector3();
  private readonly tmp = new Vector3();
  private readonly qYaw = new Quaternion();
  private readonly qA = new Quaternion();
  private readonly qB = new Quaternion();
  private readonly mBase = new Matrix4();
  private readonly mLegBase = new Matrix4();
  private readonly mTorso = new Matrix4();
  private readonly mFrame = new Matrix4();
  private readonly mLocal = new Matrix4();
  private readonly mOut = new Matrix4();
  private readonly color = new Color();
  private readonly visorColor = new Color();
  private readonly qFall = new Quaternion();
  private readonly mFall = new Matrix4();
  private readonly white = new Color(1, 1, 1);
  private readonly neutral = new Color(NEUTRAL_TINT);
  private readonly neutralDark = new Color(NEUTRAL_TINT_DARK);
  private readonly neutralShown = new Color();
  /** Colour-blind mode: per-identity stripe patterns (see BOT_PATTERN_NEUTRAL). */
  private patterns = false;
  private readonly legDir: LegDir = { rel: 0, dir: 1 };
  private readonly death: BotDeathInfo = { actor: 0, pos: new Vector3(), color: 0 };

  constructor(parent: Object3D, bus: EventBus<GameEvent>) {
    this.parent = parent;
    const cap = MAX_ACTORS;

    const lit = armorMaterial();
    const glow = new MeshBasicMaterial({ vertexColors: true });
    const geos = buildBotParts();
    for (let i = 0; i < geos.length; i++) {
      if (i !== 2) geos[i].setAttribute('response', i < 2 ? this.bodyResponse : this.limbResponse);
    }
    this.ownGeometry.push(...geos);
    this.ownMaterial.push(lit, glow);

    this.torso = this.makeInstanced(geos[0]!, lit, cap);
    this.head = this.makeInstanced(geos[1]!, lit, cap);
    this.visor = this.makeInstanced(geos[2]!, glow, cap);
    this.arms = this.makeInstanced(geos[3]!, lit, cap * 2);
    this.legs = this.makeInstanced(geos[4]!, lit, cap * 2);
    this.partMeshes = [this.torso, this.head, this.visor, this.arms, this.legs];
    this.weaponMeshes = {} as Record<WeaponId, InstancedMesh>;
    // Reduce glare from the shared weapon LOD under the arena sun. The
    // tint lives on bot instances, leaving pickups and viewmodels untouched.
    const steel = new Color(0.39, 0.41, 0.45);
    for (const id of WEAPON_ORDER) {
      const proto = buildBotWeapon(id);
      const batch = this.makeInstanced(proto.geometry, proto.material as MeshLambertMaterial, cap);
      for (let i = 0; i < cap; i++) batch.setColorAt(i, steel);
      this.weaponMeshes[id] = batch;
    }

    this.unsub = bus.on('damage', (e) => {
      if (e.victim >= 0 && e.victim < STATE_CAP) this.flash[e.victim] = HIT_FLASH_TIME;
    });
  }

  /** Colour-blind palette: give every identity a stripe pattern (part groups in a neutral tint) besides its colour. No extra draw calls. */
  setPatterns(on: boolean): void {
    this.patterns = on;
  }

  private makeInstanced(geometry: InstancedMesh['geometry'], material: InstancedMesh['material'], cap: number): InstancedMesh {
    const m = new InstancedMesh(geometry, material, cap);
    m.count = 0;
    m.frustumCulled = false;
    m.setColorAt(0, this.white); // allocates instanceColor once
    this.parent.add(m);
    return m;
  }

  /** out = parent * T(x, y, z) * R(q) */
  private place(out: Matrix4, parent: Matrix4, x: number, y: number, z: number, q: Quaternion): Matrix4 {
    this.tmp.set(x, y, z);
    this.mLocal.compose(this.tmp, q, ONE);
    return out.multiplyMatrices(parent, this.mLocal);
  }

  /** Per render frame: write interpolated transforms/colours for all live non-player actors. */
  sync(world: World, alpha: number): void {
    let n = 0;
    for (let w = 0; w < WEAPON_ORDER.length; w++) this.weaponCounts[WEAPON_ORDER[w]!] = 0;
    this.seenNow.fill(0);
    const actors = world.actors;
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i]!;
      if (a.kind === 'player' || n >= MAX_ACTORS || a.id < 0 || a.id >= STATE_CAP) continue;
      const id = a.id;
      let dyingLeft = 0;
      if (!a.alive) {
        if (this.seen[id] === 1) this.kill(id, a.color); // first frame of death: fire the callback, start the collapse
        dyingLeft = this.dying[id]!;
        if (dyingLeft <= 0) continue;
      } else {
        this.dying[id] = 0;
        this.seenNow[id] = 1;
      }
      interpVec3(this.pos, a.prevPos, a.pos, alpha);
      if (dyingLeft <= 0) {
        this.lastPos[id * 3] = this.pos.x;
        this.lastPos[id * 3 + 1] = this.pos.y;
        this.lastPos[id * 3 + 2] = this.pos.z;
      }

      // animation targets (smoothed in update())
      const fresh = this.seen[id] === 0 && dyingLeft <= 0;
      this.yawTarget[id] = a.viewYaw;
      if (fresh) { // spawn / respawn: snap, restart the walk cycle
        this.yawShown[id] = a.viewYaw;
        this.speedShown[id] = 0;
        this.legRelShown[id] = 0;
        this.phase[id] = 0;
        this.seen[id] = 1;
      }
      const vx = dyingLeft > 0 ? 0 : a.vel.x, vz = dyingLeft > 0 ? 0 : a.vel.z;
      this.speedTarget[id] = Math.sqrt(vx * vx + vz * vz);
      legDirection(this.yawShown[id]!, vx, vz, this.legDir);
      this.legRelTarget[id] = this.legDir.rel;
      this.legDirTarget[id] = this.legDir.dir;

      const yaw = this.yawShown[id]!;
      const speed = this.speedShown[id]!;
      const amp = swingAmplitude(speed);
      const ph = this.phase[id]!;
      const bob = bobHeight(ph, amp);
      const swing = Math.sin(ph) * amp * this.legDirTarget[id]!;
      const f = this.flash[id]! / HIT_FLASH_TIME;
      const pitch = dyingLeft > 0 ? 0 : a.viewPitch;

      this.qYaw.setFromAxisAngle(AXIS_Y, yaw);
      if (dyingLeft > 0) {
        // collapse: topple backwards about the feet (+X rotation tips +Y toward +Z = behind the bot), lie, sink
        const fall = deathFall(dyingLeft);
        this.qFall.setFromAxisAngle(AXIS_X, fall * 1.5);
        this.tmp.set(this.pos.x, this.pos.y - deathSink(dyingLeft), this.pos.z);
        this.mFall.compose(this.tmp, this.qYaw, ONE);
        this.place(this.mBase, this.mFall, 0, 0.2 * fall, 0, this.qFall);
      } else {
        this.mBase.compose(this.pos, this.qYaw, ONE);
      }

      // legs (face the movement direction, swing in anti-phase)
      this.qA.setFromAxisAngle(AXIS_Y, this.legRelShown[id]!);
      this.place(this.mLegBase, this.mBase, 0, 0, 0, this.qA);
      this.qB.setFromAxisAngle(AXIS_X, swing + 0.063);
      this.qB.premultiply(this.qA.setFromAxisAngle(AXIS_Z, 0.096));
      this.place(this.mOut, this.mLegBase, 0.118, HIP_Y, -0.044, this.qB);
      this.legs.setMatrixAt(n * 2, this.mOut);
      this.qB.setFromAxisAngle(AXIS_X, -swing - 0.063);
      this.qB.premultiply(this.qA.setFromAxisAngle(AXIS_Z, -0.096));
      this.place(this.mOut, this.mLegBase, -0.118, HIP_Y, 0.044, this.qB);
      this.legs.setMatrixAt(n * 2 + 1, this.mOut);

      // Keep yaw smoothing for the stride only. Cancel its lag above the
      // hips so the muzzle stays parallel to aimDir even during a snap turn.
      this.qA.setFromAxisAngle(AXIS_Y, a.viewYaw - yaw);
      this.qA.multiply(this.qB.setFromAxisAngle(AXIS_X, pitch * TORSO_PITCH));
      this.place(this.mTorso, this.mBase, 0, HIP_Y + bob, 0, this.qA);
      this.torso.setMatrixAt(n, this.mTorso);

      // head + visor: the rest of the pitch
      this.qA.setFromAxisAngle(AXIS_X, pitch * (1 - TORSO_PITCH));
      this.place(this.mFrame, this.mTorso, 0, 0.613, -0.085, this.qA);
      this.head.setMatrixAt(n, this.mFrame);
      this.visor.setMatrixAt(n, this.mFrame);

      // Aim is shared with the head, independently of leg yaw smoothing.
      this.place(this.mFrame, this.mTorso, 0, 0.504, -0.049, this.qA);
      const grips = GRIPS[a.weapon];
      this.arms.setMatrixAt(n * 2, this.mOut.multiplyMatrices(this.mFrame, grips[0]));
      this.arms.setMatrixAt(n * 2 + 1, this.mOut.multiplyMatrices(this.mFrame, grips[1]));
      const wm = this.weaponMeshes[a.weapon];
      const wi = this.weaponCounts[a.weapon]++;
      wm.setMatrixAt(wi, this.mOut.multiplyMatrices(this.mFrame, WEAPON));

      const fade = dyingLeft > 0 ? 1 - 0.75 * deathFall(dyingLeft) : 1;
      this.bodyResponse.setXY(n, f, fade);
      this.limbResponse.setXY(n, f, fade);
      // colours: identity (palette fallback), white hit flash
      this.lastColor[id] = a.color !== 0 ? a.color : PALETTE[id % PALETTE.length]!;
      this.color.setHex(this.lastColor[id]!);
      if (f > 0) this.color.lerp(this.white, f);

      let neutralMask = 0;
      if (this.patterns) {
        neutralMask = BOT_PATTERN_NEUTRAL[botPatternOf(this.lastColor[id]!)] ?? 0;
        this.neutralShown.copy(isNearWhite(this.lastColor[id]!) ? this.neutralDark : this.neutral);
        if (f > 0) this.neutralShown.lerp(this.white, f);
      }
      const cT = (neutralMask & PART_TORSO) !== 0 ? this.neutralShown : this.color;
      const cH = (neutralMask & PART_HEAD) !== 0 ? this.neutralShown : this.color;
      const cA = (neutralMask & PART_ARMS) !== 0 ? this.neutralShown : this.color;
      const cL = (neutralMask & PART_LEGS) !== 0 ? this.neutralShown : this.color;
      this.torso.setColorAt(n, cT);
      this.head.setColorAt(n, cH);
      // visor: hot, slightly whitened identity colour, cuts out when the bot dies
      this.visorColor.copy(this.color).lerp(this.white, dyingLeft > 0 ? 0 : 0.1);
      if (dyingLeft > 0) this.visorColor.multiplyScalar(0.025);
      else this.visorColor.multiplyScalar(1.6);
      this.visor.setColorAt(n, this.visorColor);
      this.arms.setColorAt(n * 2, cA);
      this.arms.setColorAt(n * 2 + 1, cA);
      this.legs.setColorAt(n * 2, cL);
      this.legs.setColorAt(n * 2 + 1, cL);
      n++;
    }

    // actors that vanished from the world while drawn (match reset): burst without a collapse
    for (let id = 0; id < STATE_CAP; id++) {
      if (this.seen[id] === 1 && this.seenNow[id] === 0) this.kill(id, this.lastColor[id]!, false);
    }

    this.bodyResponse.needsUpdate = true;
    this.limbResponse.needsUpdate = true;
    for (let k = 0; k < this.partMeshes.length; k++) {
      const m = this.partMeshes[k]!;
      const mult = m === this.arms || m === this.legs ? 2 : 1;
      m.count = n * mult;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    for (let w = 0; w < WEAPON_ORDER.length; w++) {
      const id = WEAPON_ORDER[w]!;
      const wm = this.weaponMeshes[id];
      wm.count = this.weaponCounts[id];
      wm.instanceMatrix.needsUpdate = true;
    }
  }

  /** Drawn bot died: stop tracking it as alive, start the collapse, fire `onDeath` once. */
  private kill(id: number, color: number, collapse = true): void {
    this.seen[id] = 0;
    this.dying[id] = collapse ? DEATH_TIME : 0;
    const cb = this.onDeath;
    if (cb) {
      this.death.actor = id;
      this.death.pos.set(this.lastPos[id * 3]!, this.lastPos[id * 3 + 1]!, this.lastPos[id * 3 + 2]!);
      this.death.color = this.lastColor[id]! !== 0 ? this.lastColor[id]! : color;
      cb(this.death);
    }
  }

  update(dt: number): void {
    const fl = this.flash;
    const dy = this.dying;
    for (let i = 0; i < dy.length; i++) if (dy[i]! > 0) dy[i] = Math.max(0, dy[i]! - dt);
    for (let i = 0; i < fl.length; i++) if (fl[i]! > 0) fl[i] = Math.max(0, fl[i]! - dt);
    if (dt <= 0) return;
    const ky = smoothFactor(YAW_RATE, dt);
    const ks = smoothFactor(SPEED_RATE, dt);
    const kl = smoothFactor(LEG_TURN_RATE, dt);
    for (let id = 0; id < STATE_CAP; id++) {
      if (this.seen[id] === 0) continue;
      this.yawShown[id] = lerpAngle(this.yawShown[id]!, this.yawTarget[id]!, ky);
      this.speedShown[id] = this.speedShown[id]! + (this.speedTarget[id]! - this.speedShown[id]!) * ks;
      this.legRelShown[id] = this.legRelShown[id]! + (this.legRelTarget[id]! - this.legRelShown[id]!) * kl;
      this.phase[id] = advancePhase(this.phase[id]!, this.speedShown[id]!, dt);
    }
  }

  dispose(): void {
    this.unsub();
    this.onDeath = null;
    for (const m of this.partMeshes) {
      this.parent.remove(m);
      m.dispose();
    }
    for (const id of WEAPON_ORDER) {
      this.parent.remove(this.weaponMeshes[id]);
      this.weaponMeshes[id].dispose(); // geometry/material are shared weaponModels caches (disposeWeaponModels())
    }
    for (const g of this.ownGeometry) g.dispose();
    for (const m of this.ownMaterial) {
      m.map?.dispose();
      m.dispose();
    }
  }
}
