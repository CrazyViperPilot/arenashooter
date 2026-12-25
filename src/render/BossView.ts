// The Core of DEEP CALDERA as one sees it (docs/campaign): a ball of armour around a burning middle. Closed, a net of energy surrounds it
// and beams run to it from its anchors; open, both halves of the shell fold back. Its eye tells every attack before it comes.
// Reads the sim state only. Five draw calls, all materials are twins of ones the arena uses anyway (robot armour, visor, tracers), so no
// shader program comes on top. Nothing is allocated after the constructor.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh,
  MeshBasicMaterial, Quaternion, Vector3, type Material, type Object3D,
} from 'three';
import { ANCHOR_RADIUS, ANCHORS, CORE_COLOR, CORE_RADIUS } from '../config/campaign';
import type { EventBus } from '../core/events';
import { clamp, wrapAngle } from '../core/math';
import { createTrace } from '../sim/collision/trace';
import { windup, type CoreState } from '../sim/core';
import type { GameEvent } from '../sim/events';
import type { World } from '../sim/World';
import { armorMaterial } from './botArmor';
import { anchorGeometry, lightGeometry, petalGeometry, PETALS, ringGeometry, shieldGeometry } from './coreArmor';
import type { FxDirector } from './effects/FxDirector';
import { T_GLOW, T_RING, T_STAR } from './effects/FxAtlas';
import type { GlowSprites } from './effects/GlowSprites';
import { interpVec3 } from './interp';

const FLASH = 0.14;
/** Petals fold back this far (rad) when the Core lies open, and a little while an attack builds up. */
const OPEN_ANGLE = 1.02, BREATHE = 0.2;
const HINGE = new Vector3(0, CORE_RADIUS * 0.96, 0); // on the equator, in the frame of an upright petal
const SHIELD_R = 1.85;
/** s after the last hit until nothing is left of it, and the blasts before. */
const DEATH = 1.7;
const BLASTS: readonly (readonly [number, number, number, number, number])[] = [
  [0, 0.6, 0.7, -0.5, 2.2], [0.28, -0.9, -0.2, 0.6, 2], [0.55, 0.3, -0.9, 0.7, 2.4], [0.85, 0.8, 0.5, 0.8, 2.2], [1.1, -0.7, 0.9, -0.6, 2.6], [1.35, 0.2, 0.1, -1, 3],
  [DEATH, 0, 0, 0, 6], [DEATH + 0.08, 1.6, -0.8, 0.6, 4], [DEATH + 0.16, -1.4, 0.9, -1, 4],
];
/** Ribbons: one per anchor and the aim of the beam, each of `SEG` pieces so that light can run along it. */
const RIBBONS = ANCHORS + 1, SEG = 14, RAY = ANCHORS;
const RAY_RANGE = 80;
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const HALF_TURN = new Quaternion().setFromAxisAngle(Y, Math.PI);
const ONE = new Vector3(1, 1, 1);

export class BossView {
  private readonly petals: InstancedMesh;
  private readonly rings: InstancedMesh;
  private readonly cages: InstancedMesh;
  private readonly lights: InstancedMesh;
  private readonly shield: Mesh;
  private readonly ribbons: Mesh;
  private readonly shieldMaterial: MeshBasicMaterial;
  private readonly responses: InstancedBufferAttribute[] = [];
  private readonly rays = new Float32Array(RIBBONS * (SEG + 1) * 3 * 3);
  private readonly rayColors = new Float32Array(RIBBONS * (SEG + 1) * 3 * 4);
  private readonly owned: { dispose(): void }[] = [];
  private readonly unsubs: (() => void)[];

  /** 0 closed .. 1 open, follows the sim. */
  private opened = 0;
  private spin = 0;
  private time = 0;
  private flash = 0;
  /** The shield was hit: it lights up. */
  private ripple = 0;
  private readonly anchorFlash = new Float32Array(ANCHORS);
  /** 0..1 how far an anchor has come up. */
  private readonly risen = new Float32Array(ANCHORS);
  /** s since the end, -1 before. */
  private dead = -1;
  private blast = 0;

  private readonly mid = new Vector3();
  private readonly eye = new Vector3();
  private readonly hit = new Vector3();
  private readonly turn = new Quaternion();
  private readonly frame = new Matrix4();
  private readonly m = new Matrix4();
  private readonly m2 = new Matrix4();
  private readonly q = new Quaternion();
  private readonly q2 = new Quaternion();
  private readonly v = new Vector3();
  private readonly w = new Vector3();
  private readonly side = new Vector3();
  private readonly cam = new Vector3();
  private readonly camQ = new Quaternion();
  private readonly color = new Color();
  private readonly trace = createTrace();

  constructor(
    private readonly parent: Object3D, private readonly camera: Object3D, private readonly world: World, private readonly core: CoreState,
    bus: EventBus<GameEvent>, private readonly fx: FxDirector,
  ) {
    const armor = armorMaterial(), light = new MeshBasicMaterial({ vertexColors: true });
    this.petals = this.instanced('core.shell', petalGeometry(), armor, PETALS * 2, true);
    this.rings = this.instanced('core.rings', ringGeometry(), armor, 2, true);
    this.cages = this.instanced('core.anchors', anchorGeometry(), armor, ANCHORS, true);
    this.lights = this.instanced('core.light', lightGeometry(), light, 2 + ANCHORS, false);
    this.shieldMaterial = glowMaterial();
    this.shieldMaterial.color.setRGB(1, 0.2, 0.1);
    this.shield = this.mesh('core.shield', shieldGeometry(), this.shieldMaterial, 5);
    const geometry = new BufferGeometry(), index: number[] = [];
    for (let r = 0; r < RIBBONS; r++) for (let i = 0; i < SEG; i++) {
      const a = (r * (SEG + 1) + i) * 3, b = a + 3;
      index.push(a, a + 1, b, b, a + 1, b + 1, a + 1, a + 2, b + 1, b + 1, a + 2, b + 2);
    }
    geometry.setAttribute('position', new BufferAttribute(this.rays, 3).setUsage(DynamicDrawUsage));
    geometry.setAttribute('color', new BufferAttribute(this.rayColors, 4).setUsage(DynamicDrawUsage));
    geometry.setIndex(index);
    this.ribbons = this.mesh('core.beams', geometry, glowMaterial(), 5);
    this.owned.push(armor, light);
    if (armor.map !== null) this.owned.push(armor.map);
    fx.moreGlow = (glow): void => this.writeGlow(glow);
    this.unsubs = [
      bus.on('damage', (e) => {
        if (e.victim === core.actor.id) this.flash = FLASH;
        for (let i = 0; i < ANCHORS; i++) if (e.victim === core.anchors[i]!.id) this.anchorFlash[i] = FLASH;
      }),
      bus.on('hitscan', (e) => { if (e.hitActor === core.actor.id) this.bounced(); }),
      bus.on('projectileHit', (e) => { if (e.hitActor === core.actor.id) this.bounced(); }),
      bus.on('anchor', (e) => fx.blast(e.pos[0], e.pos[1], e.pos[2], 2)),
      bus.on('core', (e) => {
        if (e.part === 'dead') this.dead = 0;
        else if (e.stage > 0 || e.part === 'open') fx.blast(e.pos[0], e.pos[1], e.pos[2], e.part === 'open' ? 2.8 : 2);
        if (e.part === 'closed') this.risen.fill(0);
      }),
    ];
  }

  private bounced(): void {
    if (!this.core.open) this.ripple = 1;
  }

  private instanced(name: string, geometry: BufferGeometry, material: Material, n: number, armor: boolean): InstancedMesh {
    if (armor) {
      const still = new InstancedBufferAttribute(new Float32Array(n * 4), 4), response = new InstancedBufferAttribute(new Float32Array(n * 2), 2);
      for (let i = 0; i < n; i++) { still.setXYZW(i, 0, 0, 0, 1); response.setXY(i, 0, 1); }
      geometry.setAttribute('kneeRotation', still);
      geometry.setAttribute('ankleRotation', still);
      geometry.setAttribute('response', response.setUsage(DynamicDrawUsage));
      this.responses.push(response);
    }
    const m = new InstancedMesh(geometry, material, n);
    m.name = name;
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(DynamicDrawUsage);
    this.color.setHex(CORE_COLOR);
    for (let i = 0; i < n; i++) { m.setColorAt(i, this.color); m.setMatrixAt(i, this.m); }
    this.parent.add(m);
    this.owned.push(geometry);
    return m;
  }

  private mesh(name: string, geometry: BufferGeometry, material: MeshBasicMaterial, order: number): Mesh {
    const m = new Mesh(geometry, material);
    m.name = name;
    m.renderOrder = order;
    m.frustumCulled = false;
    this.parent.add(m);
    this.owned.push(geometry, material);
    return m;
  }

  /** Per rendered frame. `dt` real seconds, `now` sim time. */
  sync(alpha: number, dt: number, now: number): void {
    const c = this.core;
    this.time += dt;
    if (this.dead >= 0) this.dying(dt);
    const gone = this.dead > DEATH, build = this.dead >= 0 ? 0 : windup(c, now), burst = Math.max(0, this.dead);
    this.opened += (((c.open || this.dead >= 0) ? 1 : 0) - this.opened) * (1 - Math.exp(-dt * 6));
    this.flash = Math.max(0, this.flash - dt);
    this.ripple = Math.max(0, this.ripple - dt * 2.5);
    this.spin = wrapAngle(this.spin + dt * (0.35 + 2.6 * build + burst * 5));
    this.petals.visible = this.rings.visible = !gone;
    interpVec3(this.mid, c.actor.prevPos, c.actor.pos, alpha);
    this.mid.y += CORE_RADIUS;
    this.camera.getWorldPosition(this.cam);
    this.camera.getWorldQuaternion(this.camQ);
    this.aim(c.eye);
    this.shell(build, burst);
    this.anchors(dt);
    this.burning(build, gone);
    const strength = (1 - this.opened) * (this.dead >= 0 ? 0 : 1);
    this.shield.visible = strength > 0.02;
    this.shield.position.copy(this.mid);
    this.shield.quaternion.setFromAxisAngle(Y, this.time * 0.25).multiply(this.q.setFromAxisAngle(X, this.time * 0.17));
    this.shield.scale.setScalar(SHIELD_R * (1 + 0.05 * this.ripple) * (0.75 + 0.25 * strength));
    this.shieldMaterial.opacity = strength * (0.6 + 0.4 * this.ripple + 0.05 * Math.sin(this.time * 3));
    this.beams(build);
  }

  /** Frame of the ball: -Z along the eye, upright as far as that goes. */
  private aim(eye: Vector3): void {
    this.eye.copy(eye);
    this.v.copy(eye).negate();
    this.side.crossVectors(Y, this.v);
    if (this.side.lengthSq() < 1e-6) this.side.copy(X);
    this.side.normalize();
    this.frame.makeBasis(this.side, this.w.crossVectors(this.v, this.side), this.v);
    this.turn.setFromRotationMatrix(this.frame);
    this.frame.setPosition(this.mid);
  }

  private shell(build: number, burst: number): void {
    const f = this.flash / FLASH, fly = burst * burst * 0.5;
    for (let half = 0; half < 2; half++) for (let i = 0; i < PETALS; i++) {
      // Rear half: the same petals turned round, a half step further, and they keep out of the way of an attack.
      const k = half * PETALS + i, a = ((i + half * 0.5) / PETALS) * Math.PI * 2;
      const fold = OPEN_ANGLE * this.opened * (half === 0 ? 1 : 0.8) + (half === 0 ? BREATHE * build * (1 - this.opened) : 0) + fly * (1 + (k % 3) * 0.4);
      this.m.compose(this.v.set(0, 0, 0), half === 0 ? this.q2.identity() : HALF_TURN, ONE).multiply(this.m2.makeRotationFromQuaternion(this.q.setFromAxisAngle(Z, a)));
      // Turn about the hinge at the equator, and out of the ball a little.
      this.q.setFromAxisAngle(X, fold);
      this.v.copy(HINGE).negate().applyQuaternion(this.q).add(HINGE);
      this.v.y += 0.1 * this.opened + fly * 1.6;
      this.m.multiply(this.m2.compose(this.v, this.q, ONE));
      this.petals.setMatrixAt(k, this.m2.multiplyMatrices(this.frame, this.m));
      this.responses[0]!.setXY(k, f, 1);
    }
    for (let i = 0; i < 2; i++) {
      this.q.setFromAxisAngle(Z, i === 0 ? this.spin : -this.spin);
      if (i === 1) this.q.premultiply(this.q2.setFromAxisAngle(X, 1.15 + 0.12 * Math.sin(this.time * 0.6)));
      this.v.setScalar((i === 0 ? 1 : 1.5) * (1 + fly));
      this.m.compose(this.w.set(0, 0, 0), this.q, this.v);
      this.rings.setMatrixAt(i, this.m2.multiplyMatrices(this.frame, this.m));
      this.responses[1]!.setXY(i, f, 1);
    }
    this.petals.instanceMatrix.needsUpdate = this.rings.instanceMatrix.needsUpdate = true;
    this.responses[0]!.needsUpdate = this.responses[1]!.needsUpdate = true;
  }

  private anchors(dt: number): void {
    for (let i = 0; i < ANCHORS; i++) {
      const a = this.core.anchors[i]!, on = a.alive && this.dead < 0;
      this.risen[i] = on ? Math.min(1, this.risen[i]! + dt * 1.6) : 0;
      this.anchorFlash[i] = Math.max(0, this.anchorFlash[i]! - dt);
      const s = this.risen[i]!, grow = s * s * (3 - 2 * s);
      this.v.set(a.pos.x, a.pos.y + ANCHOR_RADIUS, a.pos.z);
      this.cages.setMatrixAt(i, this.m.compose(this.v, this.q.setFromAxisAngle(Y, this.time * 0.7 + i), this.w.setScalar(Math.max(1e-4, grow))));
      this.responses[2]!.setXY(i, this.anchorFlash[i]! / FLASH, 1);
      const beat = 0.85 + 0.15 * Math.sin(this.time * 6 + i * 2);
      this.lights.setMatrixAt(2 + i, this.m.compose(this.v, this.q2.setFromAxisAngle(X, this.time + i), this.w.setScalar(Math.max(1e-4, grow * 0.3 * beat))));
      this.lights.setColorAt(2 + i, this.color.setRGB(2.4, 0.5, 0.25).lerp(WHITE, this.anchorFlash[i]! / FLASH));
    }
    this.cages.instanceMatrix.needsUpdate = this.responses[2]!.needsUpdate = true;
  }

  /** The burning middle and the eye in front of it. */
  private burning(build: number, gone: boolean): void {
    const f = this.flash / FLASH, hot = this.dead >= 0 ? Math.min(1, this.dead / DEATH) : 0, pulse = 0.9 + 0.1 * Math.sin(this.time * 4);
    this.q.setFromAxisAngle(Y, this.time * 0.8).multiply(this.q2.setFromAxisAngle(X, this.time * 0.5));
    this.lights.setMatrixAt(0, this.m.compose(this.mid, this.q, this.v.setScalar(gone ? 1e-4 : 0.98 + 0.05 * this.opened + 0.25 * hot)));
    this.color.setRGB(0.5 + 1.1 * this.opened, 0.07 + 0.2 * this.opened, 0.04 + 0.06 * this.opened).multiplyScalar(pulse).lerp(WHITE, Math.max(f * 0.7, hot));
    this.lights.setColorAt(0, this.color);
    this.v.copy(this.mid).addScaledVector(this.eye, 0.8);
    this.lights.setMatrixAt(1, this.m.compose(this.v, this.turn, this.w.setScalar(gone ? 1e-4 : 0.36 + 0.06 * build)));
    this.lights.setColorAt(1, this.color.setRGB(1.7, 0.42, 0.2).lerp(WHITE, build * 0.85));
    this.lights.instanceMatrix.needsUpdate = true;
    if (this.lights.instanceColor !== null) this.lights.instanceColor.needsUpdate = true;
  }

  private beams(build: number): void {
    const c = this.core;
    let any = false;
    for (let i = 0; i < ANCHORS; i++) {
      const a = c.anchors[i]!, on = a.alive && !c.open && this.dead < 0;
      if (!on) { this.blank(i); continue; }
      any = true;
      this.v.set(a.pos.x, a.pos.y + ANCHOR_RADIUS, a.pos.z);
      this.w.copy(this.mid).addScaledVector(this.side.copy(this.v).sub(this.mid).normalize(), SHIELD_R);
      this.ribbon(i, this.v, this.w, 0.16, 0.95 * this.risen[i]!, 1, 0.12, 0.05, 1);
    }
    const aiming = this.dead < 0 && c.attack === 'beam' && (c.phase === 'windup' || c.phase === 'lock');
    if (aiming) {
      any = true;
      const from = this.v.copy(this.mid).addScaledVector(this.eye, 1.15), to = this.w.copy(from).addScaledVector(this.eye, RAY_RANGE);
      this.world.col.traceRay(from, to, this.trace);
      this.hit.copy(from).addScaledVector(this.eye, RAY_RANGE * this.trace.fraction);
      // It gets brighter while it follows, and stands still, thick and pale, before it burns.
      const lock = c.phase === 'lock';
      this.ribbon(RAY, from, this.hit, lock ? 0.13 : 0.035, lock ? 0.95 : 0.25 + 0.35 * build, 1, lock ? 0.35 : 0.08, lock ? 0.2 : 0.04, 0);
    } else this.blank(RAY);
    this.ribbons.visible = any;
    if (!any) return;
    this.ribbons.geometry.getAttribute('position').needsUpdate = true;
    this.ribbons.geometry.getAttribute('color').needsUpdate = true;
  }

  private blank(r: number): void {
    const o = r * (SEG + 1) * 9;
    this.rays.fill(0, o, o + (SEG + 1) * 9);
  }

  /** Ribbon that faces the camera, bright in its middle; `run` lets pulses run from `a` to `b`. It fades close to the eye. */
  private ribbon(r: number, a: Vector3, b: Vector3, half: number, strength: number, red: number, green: number, blue: number, run: number): void {
    const { rays, rayColors, cam } = this, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG, x = a.x + dx * t, y = a.y + dy * t, z = a.z + dz * t, ex = cam.x - x, ey = cam.y - y, ez = cam.z - z, dist = Math.hypot(ex, ey, ez);
      let sx = dy * ez - dz * ey, sy = dz * ex - dx * ez, sz = dx * ey - dy * ex;
      const l = Math.hypot(sx, sy, sz), w = Math.max(half * Math.min(1, dist / 3), dist * 0.0021) / Math.max(l, 1e-6);
      sx *= w; sy *= w; sz *= w;
      const v = (r * (SEG + 1) + i) * 9, k = (r * (SEG + 1) + i) * 12;
      rays[v] = x - sx; rays[v + 1] = y - sy; rays[v + 2] = z - sz;
      rays[v + 3] = x; rays[v + 4] = y; rays[v + 5] = z;
      rays[v + 6] = x + sx; rays[v + 7] = y + sy; rays[v + 8] = z + sz;
      const pulse = run > 0 ? 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin((t * 3 - this.time * 1.4) * Math.PI * 2), 3) : 1, alpha = strength * pulse * clamp((dist - 0.4) / 2.5, 0, 1);
      for (let e = 0; e < 3; e++) {
        const mid = e === 1, o = k + e * 4;
        rayColors[o] = red; rayColors[o + 1] = mid ? Math.min(1, green + 0.22) : green; rayColors[o + 2] = mid ? Math.min(1, blue + 0.12) : blue; rayColors[o + 3] = mid ? alpha : 0;
      }
    }
  }

  private writeGlow(glow: GlowSprites): void {
    const c = this.core;
    if (this.dead > DEATH) return;
    const build = this.dead >= 0 ? 0 : windup(c, this.world.time), hot = Math.max(0, this.dead) / DEATH;
    this.sprite(glow, this.mid, 0.6, 4.2 + 1.5 * hot, 0.1 + 0.2 * this.opened + 0.5 * hot, 0.03 + 0.05 * this.opened + 0.4 * hot, 0.02 + 0.3 * hot, T_GLOW, 0);
    this.v.copy(this.mid).addScaledVector(this.eye, 1.3);
    if (build > 0) {
      this.sprite(glow, this.v, 0.1, 1.2 + 1.8 * build, 0.9 * build, 0.35 * build, 0.2 * build, T_GLOW, 0);
      this.sprite(glow, this.v, 0.12, 2.6 - 1.7 * build, 0.6 * build, 0.2 * build, 0.1 * build, T_RING, 0); // draws together
      if (c.phase !== 'windup') this.sprite(glow, this.v, 0.14, 2.4, 0.9, 0.55, 0.4, T_STAR, this.time);
    } else this.sprite(glow, this.v, 0.1, 1.1, 0.35, 0.1, 0.05, T_GLOW, 0);
    for (let i = 0; i < ANCHORS; i++) {
      const a = c.anchors[i]!;
      if (!a.alive || this.dead >= 0) continue;
      this.v.set(a.pos.x, a.pos.y + ANCHOR_RADIUS, a.pos.z);
      this.sprite(glow, this.v, 0.2, 2.2 * this.risen[i]!, 0.42, 0.12, 0.06, T_GLOW, 0);
    }
  }

  /** Camera-facing quad of `size` m, pulled `near` m towards the eye. */
  private sprite(glow: GlowSprites, at: Vector3, near: number, size: number, r: number, g: number, b: number, tile: number, roll: number): void {
    const d = this.side.copy(this.cam).sub(at), l = d.length(), fade = clamp(l / Math.max(size, 0.01), 0.3, 1);
    this.w.copy(at).addScaledVector(d, Math.min(near, l * 0.5) / Math.max(l, 1e-6));
    this.q.copy(this.camQ);
    if (roll !== 0) this.q.multiply(this.q2.setFromAxisAngle(Z, roll));
    glow.add(this.m.compose(this.w, this.q, this.side.setScalar(Math.max(size, 1e-4))), r * fade, g * fade, b * fade, tile);
  }

  private dying(dt: number): void {
    this.dead += dt;
    while (this.blast < BLASTS.length && this.dead >= BLASTS[this.blast]![0]) {
      const [, x, y, z, r] = BLASTS[this.blast++]!;
      this.fx.blast(this.mid.x + x, this.mid.y + y, this.mid.z + z, r);
    }
  }

  dispose(): void {
    for (const off of this.unsubs) off();
    this.fx.moreGlow = null;
    for (const m of [this.petals, this.rings, this.cages, this.lights]) { m.removeFromParent(); m.dispose(); }
    this.shield.removeFromParent();
    this.ribbons.removeFromParent();
    for (const o of this.owned) o.dispose();
  }
}

const WHITE = new Color(2.2, 1.9, 1.7);

/** Same parameters as the tracers: one shared program. */
function glowMaterial(): MeshBasicMaterial {
  const m = new MeshBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false, fog: false });
  m.forceSinglePass = true;
  return m;
}
