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
import type { EventBus } from '../core/events';
import type { WeaponId } from '../core/types';
import { WEAPON_ORDER } from '../core/types';
import type { GameEvent } from '../sim/events';
import { BOSS_COLOR } from '../config/survival';
import type { World } from '../sim/World';
import { ARM_REACH, armorMaterial, buildBotParts } from './botArmor';
import { interpVec3 } from './interp';
import { buildBotWeapon, WEAPON_MUZZLE } from './viewmodels/weaponModels';

import { BotAnimation, DEATH_TIME, HIT_FLASH_TIME, deathFall } from './BotAnimation';
import { BotGround } from './BotGround';
import { BotShadows } from './BotShadows';

export { BASE_DARKEN, botPartTriangles } from './botArmor';
export { DEATH_TIME, HIT_FLASH_TIME, deathFall, deathSink, smoothFactor, advancePhase, STRIDE_LENGTH, YAW_RATE } from './BotAnimation';
/** Per-actor animation state capacity (ids beyond are not drawn). */
const STATE_CAP = 64;
const AXIS_Y = new Vector3(0, 1, 0);
const AXIS_Z = new Vector3(0, 0, 1);
const AXIS_X = new Vector3(1, 0, 0);
const ONE = new Vector3(1, 1, 1);

/** Fallback identity colours when an actor has colour 0. */
const PALETTE = [0xff4d4d, 0x4dd2ff, 0xffc83d, 0x7dff5a, 0xd36bff, 0xff8a3d, 0x3dffd0, 0xff5aa8];

/** Colour-blind stripe patterns (T5.3): which part groups of a bot are drawn in the neutral light tint instead of the identity colour. */
export const PART_TORSO = 1;
export const PART_HEAD = 2;
export const PART_ARMS = 4;
export const PART_LEGS = 8;
export const BOT_PATTERN_NEUTRAL: readonly number[] = [0, PART_LEGS, PART_ARMS, PART_HEAD, PART_ARMS | PART_LEGS, PART_TORSO, PART_HEAD | PART_LEGS, PART_TORSO | PART_ARMS, PART_TORSO | PART_LEGS, PART_HEAD | PART_ARMS];
const NEUTRAL_TINT = 0xdfe6f2;
/** A bot that was just hit lights up in its own colour (gain, plus a little white) instead of turning into a white silhouette. */
const HIT_FLASH_GAIN = 1.4;
const HIT_FLASH_WHITE = 0.1;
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
/** Barrel tip relative to the held weapon's origin. */
const MUZZLE = Object.fromEntries(WEAPON_ORDER.map((id) => [id, new Matrix4().makeTranslation(...WEAPON_MUZZLE[id])])) as Record<WeaponId, Matrix4>;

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
  private readonly knee = new InstancedBufferAttribute(new Float32Array(MAX_ACTORS * 8), 4);
  private readonly ankle = new InstancedBufferAttribute(new Float32Array(MAX_ACTORS * 8), 4);
  private readonly pump = new Float32Array(MAX_ACTORS);
  private readonly motion = Array.from({ length: STATE_CAP }, (_, id) => new BotAnimation(id));
  private readonly ground?: BotGround;
  private readonly shadows?: BotShadows;
  private dt = 0;
  /** Seconds of collapse animation left per actor (0 = none). */
  private readonly dying = new Float32Array(STATE_CAP);
  private readonly unsub: () => void;
  private readonly ownGeometry: BufferGeometry[] = [];
  private readonly ownMaterial: (MeshLambertMaterial | MeshBasicMaterial)[] = [];

  // per-actor animation state (indexed by actor id)
  private readonly seen = new Uint8Array(STATE_CAP); // was drawn alive last sync
  private readonly lastPos = new Float32Array(STATE_CAP * 3);
  /** World matrix of each drawn weapon's muzzle (last sync). */
  private readonly muzzles = Array.from({ length: STATE_CAP }, () => new Matrix4());
  private readonly lastColor = new Uint32Array(STATE_CAP);
  private readonly seenNow = new Uint8Array(STATE_CAP);

  // scratch
  private readonly pos = new Vector3();
  private readonly tmp = new Vector3();
  private readonly qYaw = new Quaternion();
  private readonly qA = new Quaternion();
  private readonly qB = new Quaternion();
  private readonly mTorso = new Matrix4();
  private readonly mFrame = new Matrix4();
  private readonly mLocal = new Matrix4();
  private readonly mOut = new Matrix4();
  private readonly color = new Color();
  private readonly visorColor = new Color();
  private readonly white = new Color(1, 1, 1);
  private readonly neutral = new Color(NEUTRAL_TINT);
  private readonly neutralDark = new Color(NEUTRAL_TINT_DARK);
  private readonly neutralShown = new Color();
  /** Colour-blind mode: per-identity stripe patterns (see BOT_PATTERN_NEUTRAL). */
  private patterns = false;
  private readonly death: BotDeathInfo = { actor: 0, pos: new Vector3(), color: 0 };

  constructor(parent: Object3D, bus: EventBus<GameEvent>, world?: Pick<World, 'map' | 'col'>, santa = false) {
    this.parent = parent;
    const cap = MAX_ACTORS;

    const lit = armorMaterial();
    const glow = new MeshBasicMaterial({ vertexColors: true });
    const geos = buildBotParts(santa);
    // Same Lambert program on every lit batch. Rigid vertices skip both turns.
    const rigid = new InstancedBufferAttribute(new Float32Array(cap * 8), 4);
    for (let i = 0; i < geos.length; i++) {
      if (i === 2) continue;
      geos[i].setAttribute('response', i < 2 ? this.bodyResponse : this.limbResponse);
      geos[i].setAttribute('kneeRotation', i === 4 ? this.knee : rigid);
      geos[i].setAttribute('ankleRotation', i === 4 ? this.ankle : rigid);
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
    const guns = (buildBotWeapon('pulse').material as MeshLambertMaterial).clone();
    guns.customProgramCacheKey = () => 'bot-weapons';
    guns.onBeforeCompile = shader => {
      shader.uniforms.stroke = { value: this.pump };
      shader.vertexShader = `attribute float forend;
        uniform float stroke[${MAX_ACTORS}];
      ` + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        transformed.z += forend * stroke[gl_InstanceID];
      `);
    };
    this.ownMaterial.push(guns);
    for (const id of WEAPON_ORDER) {
      const proto = buildBotWeapon(id);
      const batch = this.makeInstanced(proto.geometry, guns, cap);
      for (let i = 0; i < cap; i++) batch.setColorAt(i, steel);
      this.weaponMeshes[id] = batch;
    }

    if (world) {
      this.ground = new BotGround(world.map, world.col);
      this.shadows = new BotShadows(parent);
    }
    this.unsub = bus.onAny(e => {
      if (e.type === 'damage') this.motion[e.victim]?.event(e);
      else if (e.type === 'spawn' || e.type === 'land' || e.type === 'jumpPad' || e.type === 'fire') {
        this.motion[e.actor]?.event(e);
      }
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

  /** Scales a finished world matrix about the feet: a giant is a grown fighter down to its weapon. */
  private grow(m: Matrix4, scale: number): Matrix4 {
    if (scale === 1) return m;
    const e = m.elements, { x, y, z } = this.pos;
    for (let c = 0; c < 12; c++) e[c]! *= scale;
    e[12] = x + (e[12]! - x) * scale;
    e[13] = y + (e[13]! - y) * scale;
    e[14] = z + (e[14]! - z) * scale;
    return m;
  }

  /** Per render frame: write interpolated transforms/colours for all live non-player actors. */
  sync(world: World, alpha: number, frameDt = this.dt): void {
    let n = 0;
    this.shadows?.begin();
    for (let w = 0; w < WEAPON_ORDER.length; w++) this.weaponCounts[WEAPON_ORDER[w]!] = 0;
    this.seenNow.fill(0);
    const actors = world.actors;
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i]!;
      if (a.kind === 'player' || a.orb > 0 || n >= MAX_ACTORS || a.id < 0 || a.id >= STATE_CAP) continue;
      const id = a.id, scale = a.scale;
      let dyingLeft = 0;
      if (!a.alive) {
        if (this.seen[id] === 1) this.kill(id, a.color); // first frame of death: fire the callback, start the collapse
        dyingLeft = this.dying[id]!;
        if (dyingLeft <= 0) continue;
      } else {
        if (this.dying[id] > 0) this.motion[id].reset();
        this.dying[id] = 0;
        this.seenNow[id] = 1;
      }
      interpVec3(this.pos, a.prevPos, a.pos, alpha);
      if (dyingLeft <= 0) {
        this.lastPos[id * 3] = this.pos.x;
        this.lastPos[id * 3 + 1] = this.pos.y;
        this.lastPos[id * 3 + 2] = this.pos.z;
      }

      const pose = this.motion[id];
      pose.pose(a, this.pos, frameDt, dyingLeft, this.ground);
      const f = pose.flash / HIT_FLASH_TIME;
      for (let j = 0; j < 2; j++) {
        const foot = pose.feet[j], slot = n * 2 + j;
        const { upper, knee, ankle } = foot.ik;
        this.legs.setMatrixAt(slot, this.grow(this.mOut.compose(foot.hip, upper, ONE), scale));
        this.knee.setXYZW(slot, knee.x, knee.y, knee.z, knee.w);
        this.ankle.setXYZW(slot, ankle.x, ankle.y, ankle.z, ankle.w);
        this.shadows?.add(foot.ground, foot.soleY, pose.shadow);
      }

      this.qYaw.setFromAxisAngle(AXIS_Y, a.viewYaw);
      this.qA.copy(this.qYaw).multiply(this.qB.setFromAxisAngle(AXIS_Z, pose.roll))
        .multiply(this.qB.setFromAxisAngle(AXIS_X, pose.pitch));
      this.mTorso.compose(pose.pelvis, this.qA, ONE);
      this.torso.setMatrixAt(n, this.grow(this.mOut.copy(this.mTorso), scale));

      // Compensate for lean at the neck and shoulders. The shared aim frame
      // translates along its bore during recoil without steering the weapon.
      const aim = pose.aim;
      this.qA.invert().multiply(this.qYaw);
      this.qB.setFromAxisAngle(AXIS_X, aim + pose.nod).premultiply(this.qA);
      this.place(this.mFrame, this.mTorso, 0, 0.613, -0.085, this.qB);
      this.grow(this.mFrame, scale);
      this.head.setMatrixAt(n, this.mFrame);
      this.visor.setMatrixAt(n, this.mFrame);

      this.qA.multiply(this.qB.setFromAxisAngle(AXIS_X, aim - pose.drop));
      this.place(this.mFrame, this.mTorso, 0, 0.504 + pose.sway, -0.049, this.qA);
      this.mFrame.multiply(this.mLocal.makeTranslation(0, 0, pose.kick));
      const grips = GRIPS[a.weapon];
      this.arms.setMatrixAt(n * 2, this.grow(this.mOut.multiplyMatrices(this.mFrame, grips[0]), scale));
      // Shorten the support reach along the pump rail while the shoulder stays seated.
      this.mLocal.copy(grips[1]);
      this.mLocal.elements[10] -= pose.pump / ARM_REACH;
      this.arms.setMatrixAt(n * 2 + 1, this.grow(this.mOut.multiplyMatrices(this.mFrame, this.mLocal), scale));
      const wm = this.weaponMeshes[a.weapon];
      const wi = this.weaponCounts[a.weapon]++;
      if (a.weapon === 'shotgun') this.pump[wi] = pose.pump;
      wm.setMatrixAt(wi, this.grow(this.mOut.multiplyMatrices(this.mFrame, WEAPON), scale));
      if (dyingLeft <= 0) this.muzzles[id]!.multiplyMatrices(this.mOut, MUZZLE[a.weapon]);

      const fade = dyingLeft > 0 ? 1 - 0.75 * deathFall(dyingLeft) : 1;
      this.bodyResponse.setXY(n, f, fade);
      this.limbResponse.setXY(n, f, fade);
      // colours: identity (palette fallback), brightened while the hit flash lasts
      this.lastColor[id] = scale > 1 ? BOSS_COLOR : a.color !== 0 ? a.color : PALETTE[id % PALETTE.length]!;
      this.color.setHex(this.lastColor[id]!);
      if (f > 0) this.color.multiplyScalar(1 + f * HIT_FLASH_GAIN).lerp(this.white, f * HIT_FLASH_WHITE);

      let neutralMask = 0;
      if (this.patterns) {
        neutralMask = BOT_PATTERN_NEUTRAL[botPatternOf(this.lastColor[id]!)] ?? 0;
        this.neutralShown.copy(isNearWhite(this.lastColor[id]!) ? this.neutralDark : this.neutral);
        if (f > 0) this.neutralShown.multiplyScalar(1 + f * HIT_FLASH_GAIN).lerp(this.white, f * HIT_FLASH_WHITE);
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

    this.seen.set(this.seenNow);
    this.dt = 0;
    this.shadows?.end();
    this.knee.needsUpdate = this.ankle.needsUpdate = true;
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
    if (!collapse) this.motion[id].reset();
    this.dying[id] = collapse ? DEATH_TIME : 0;
    const cb = this.onDeath;
    if (cb) {
      this.death.actor = id;
      this.death.pos.set(this.lastPos[id * 3]!, this.lastPos[id * 3 + 1]!, this.lastPos[id * 3 + 2]!);
      this.death.color = this.lastColor[id]! !== 0 ? this.lastColor[id]! : color;
      cb(this.death);
    }
  }

  /** Muzzle of the weapon a live, drawn bot holds (as of the last sync), for flashes, tracers and rocket launches. */
  getMuzzleWorld(id: number, out: Vector3, frame?: Matrix4): boolean {
    if (id < 0 || id >= STATE_CAP || this.seen[id] !== 1) return false;
    const m = this.muzzles[id]!;
    out.setFromMatrixPosition(m);
    frame?.copy(m);
    return true;
  }

  update(dt: number): void {
    if (dt <= 0) return;
    this.dt += dt;
    for (let i = 0; i < STATE_CAP; i++) {
      if (!this.seen[i] && !this.dying[i]) continue;
      this.motion[i].update(dt);
      if (this.dying[i] > 0) {
        this.dying[i] = Math.max(0, this.dying[i] - dt);
        if (!this.dying[i]) this.motion[i].reset();
      }
    }
  }

  dispose(): void {
    this.unsub();
    this.shadows?.dispose();
    this.onDeath = null;
    for (const m of this.partMeshes) {
      this.parent.remove(m);
      m.dispose();
    }
    for (const id of WEAPON_ORDER) {
      this.parent.remove(this.weaponMeshes[id]);
      this.weaponMeshes[id].dispose(); // geometries are shared weaponModels caches (disposeWeaponModels())
    }
    for (const g of this.ownGeometry) g.dispose();
    for (const m of this.ownMaterial) {
      m.map?.dispose();
      m.dispose();
    }
  }
}
