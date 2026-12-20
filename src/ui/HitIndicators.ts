// Damage direction arcs (ARCHITECTURE §6.7): head-locked ring of 8 arc segments at 1.0 m, one draw call, visible
// only briefly (fade 0.6 s). The `damage` event `dir` is the direction the damage travelled; we invert it.
import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, type Object3D } from 'three';
import type { EventBus } from '../core/events';
import { angleDiff, yawOf } from '../core/math';
import type { GameEvent } from '../sim/events';

export const INDICATOR_SEGMENTS = 8;
export const INDICATOR_FADE = 0.6;
const SLOTS = 8;
const STEPS = 4; // quads per arc
const RING_Z = -1.0;
const R_IN = 0.4;
const R_OUT = 0.5;
const ARC = (Math.PI * 2) / INDICATOR_SEGMENTS;
const ARC_HALF = ARC / 2 - 0.05;

/**
 * Segment index 0..7 (0 = straight ahead at the top of the ring, clockwise in steps of 45 deg) for an attacker
 * located along horizontal world direction (dirX, dirZ) from the player, given the head yaw (core/math yaw sense).
 */
export function indicatorSegment(towardAttackerX: number, towardAttackerZ: number, headYaw: number): number {
  const rel = angleDiff(headYaw, yawOf(towardAttackerX, towardAttackerZ)); // + = counter-clockwise (left)
  const cw = -rel;
  const i = Math.round(cw / ARC);
  return ((i % INDICATOR_SEGMENTS) + INDICATOR_SEGMENTS) % INDICATOR_SEGMENTS;
}

/** Alpha for a hit of `age` seconds with starting `intensity`. */
export function indicatorAlpha(age: number, intensity: number): number {
  return age >= INDICATOR_FADE ? 0 : intensity * (1 - age / INDICATOR_FADE);
}

/** Arc starting alpha from damage amount: 0.45 at <=10 up to 1 at 50+. */
export function hitIntensity(amount: number): number {
  return Math.min(1, Math.max(0.45, 0.45 + (0.55 * (amount - 10)) / 40));
}

export class HitIndicators {
  readonly mesh: Mesh;
  private readonly geometry = new BufferGeometry();
  private readonly material: MeshBasicMaterial;
  private readonly colors: Float32Array;
  private readonly colorAttr: BufferAttribute;
  private readonly vertsPerSeg = (STEPS + 1) * 2;
  // hit slots in world space: horizontal direction toward the attacker, age, intensity
  private readonly hx = new Float32Array(SLOTS);
  private readonly hz = new Float32Array(SLOTS);
  private readonly age = new Float32Array(SLOTS).fill(INDICATOR_FADE);
  private readonly inten = new Float32Array(SLOTS);
  private readonly segAlpha = new Float32Array(INDICATOR_SEGMENTS);
  private anyVisible = false;
  private unsub: (() => void) | null = null;
  private readonly camera: Object3D;

  constructor(camera: Object3D, bus: EventBus<GameEvent>, private ownerId = 0) {
    this.camera = camera;
    const vps = this.vertsPerSeg;
    const total = vps * INDICATOR_SEGMENTS;
    const pos = new Float32Array(total * 3);
    const idx: number[] = [];
    for (let s = 0; s < INDICATOR_SEGMENTS; s++) {
      const c = s * ARC;
      for (let k = 0; k <= STEPS; k++) {
        const a = c - ARC_HALF + (2 * ARC_HALF * k) / STEPS; // clockwise from up
        const sx = Math.sin(a);
        const sy = Math.cos(a);
        const v = (s * (STEPS + 1) + k) * 2;
        pos.set([sx * R_IN, sy * R_IN, RING_Z], v * 3);
        pos.set([sx * R_OUT, sy * R_OUT, RING_Z], (v + 1) * 3);
        if (k < STEPS) idx.push(v, v + 1, v + 3, v, v + 3, v + 2);
      }
    }
    this.colors = new Float32Array(total * 4);
    for (let i = 0; i < total; i++) this.colors.set([1, 0.18, 0.12, 0], i * 4);
    this.colorAttr = new BufferAttribute(this.colors, 4);
    this.geometry.setAttribute('position', new BufferAttribute(pos, 3));
    this.geometry.setAttribute('color', this.colorAttr);
    this.geometry.setIndex(idx);
    // DoubleSide + single pass: the same program as the beams (vertex colour + alpha, unlit) -> one program fewer (T5.1)
    this.material = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, side: DoubleSide });
    this.material.forceSinglePass = true;
    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.name = 'hitIndicators';
    this.mesh.renderOrder = 998;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    camera.add(this.mesh);
    this.unsub = bus.on('damage', (e) => this.onDamage(e));
  }

  setOwner(id: number): void {
    this.ownerId = id;
  }

  /** Register a hit from a travel direction (inverted internally). Exposed for tests / debug. */
  addHit(travelDirX: number, travelDirZ: number, intensity = 1): void {
    const len = Math.hypot(travelDirX, travelDirZ);
    if (len < 1e-4) return;
    let slot = 0;
    let oldest = -1;
    for (let i = 0; i < SLOTS; i++) {
      if (this.age[i]! > oldest) { oldest = this.age[i]!; slot = i; }
    }
    this.hx[slot] = -travelDirX / len;
    this.hz[slot] = -travelDirZ / len;
    this.age[slot] = 0;
    this.inten[slot] = intensity;
  }

  private onDamage(e: Extract<GameEvent, { type: 'damage' }>): void {
    if (e.victim !== this.ownerId || e.attacker === e.victim || e.dir === null) return;
    this.addHit(e.dir[0], e.dir[2], hitIntensity(e.amount));
  }

  /** Once per render frame (works in XR and desktop; reads the camera's world matrix for the head yaw). */
  update(dt: number): void {
    let active = false;
    for (let i = 0; i < SLOTS; i++) {
      if (this.age[i]! < INDICATOR_FADE) { active = true; this.age[i] = this.age[i]! + dt; }
    }
    if (!active && !this.anyVisible) return;
    const e = this.camera.matrixWorld.elements;
    const headYaw = yawOf(-e[8]!, -e[10]!); // camera looks along local -Z
    this.segAlpha.fill(0);
    let any = false;
    for (let i = 0; i < SLOTS; i++) {
      const a = indicatorAlpha(this.age[i]!, this.inten[i]!);
      if (a <= 0) continue;
      const seg = indicatorSegment(this.hx[i]!, this.hz[i]!, headYaw);
      if (a > this.segAlpha[seg]!) this.segAlpha[seg] = a;
      any = true;
    }
    const vps = this.vertsPerSeg;
    for (let s = 0; s < INDICATOR_SEGMENTS; s++) {
      const a = this.segAlpha[s]!;
      for (let v = 0; v < vps; v++) this.colors[(s * vps + v) * 4 + 3] = a;
    }
    this.colorAttr.needsUpdate = true;
    this.anyVisible = any;
    this.mesh.visible = any;
  }

  clear(): void {
    this.age.fill(INDICATOR_FADE);
    this.update(0);
  }

  dispose(): void {
    this.unsub?.();
    this.unsub = null;
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
