// Damage direction (ARCHITECTURE §6.7): short crescents on a ring around the view centre, one draw call, visible only briefly
// (fade 0.6 s). Each crescent points exactly at the attacker. Light hits are thin slivers, heavy hits thick double blades,
// so weight is a matter of shape, not of colour or brightness. The `damage` event `dir` is the travel direction; we invert it.
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, MeshBasicMaterial, type Object3D } from 'three';
import type { EventBus } from '../core/events';
import { angleDiff, yawOf } from '../core/math';
import type { GameEvent } from '../sim/events';
import { HUD_COLORS } from './hud/tokens';

export const INDICATOR_SEGMENTS = 8;
export const INDICATOR_FADE = 0.6;
/** `hitIntensity` from which a hit is drawn as heavy (about 28 points of damage). */
export const HEAVY_INTENSITY = 0.7;
const SLOTS = 4;
const STEPS = 6; // quads per arc
const ARCS = 3; // dark contour below everything, crescent, outer blade (heavy only)
const VERTS = (STEPS + 1) * 2;
const ARC = (Math.PI * 2) / INDICATOR_SEGMENTS;
// Ring radius as tangent of the viewing angle, half width (rad on the ring) and thickness. Desktop stays below the message
// lines; the headset ring lies at 24 degrees, outside the central field and inside the area both eyes see.
const RADIUS = { desktop: 0.29, xr: 0.44 } as const;
const LIGHT = { half: 0.18, thick: 0.024 } as const;
const HEAVY = { half: 0.34, thick: 0.044 } as const;
/** Lifts the weakest hit (0.45) to full opacity at the start: a light hit is thin, not pale. */
const OPACITY = 2.2;
/** Desktop: unit distance (depth is ignored); XR: two metres, comfortable for both eyes. */
const DISTANCE = { desktop: 1, xr: 2 } as const;

/** Clockwise angle (rad, 0 = straight ahead at the top of the ring) of an attacker along horizontal world direction (x, z). */
export function indicatorAngle(towardAttackerX: number, towardAttackerZ: number, headYaw: number): number {
  return -angleDiff(headYaw, yawOf(towardAttackerX, towardAttackerZ)); // yaw is counter-clockwise
}

/**
 * Segment index 0..7 (0 = straight ahead at the top of the ring, clockwise in steps of 45 deg) for an attacker
 * located along horizontal world direction (dirX, dirZ) from the player, given the head yaw (core/math yaw sense).
 */
export function indicatorSegment(towardAttackerX: number, towardAttackerZ: number, headYaw: number): number {
  const i = Math.round(indicatorAngle(towardAttackerX, towardAttackerZ, headYaw) / ARC);
  return ((i % INDICATOR_SEGMENTS) + INDICATOR_SEGMENTS) % INDICATOR_SEGMENTS;
}

/** Alpha for a hit of `age` seconds with starting `intensity`. */
export function indicatorAlpha(age: number, intensity: number): number {
  return age >= INDICATOR_FADE ? 0 : intensity * (1 - age / INDICATOR_FADE);
}

/** Starting intensity from the damage amount: 0.45 at <=10 up to 1 at 50+. */
export function hitIntensity(amount: number): number {
  return Math.min(1, Math.max(0.45, 0.45 + (0.55 * (amount - 10)) / 40));
}

export class HitIndicators {
  readonly mesh: Mesh;
  private readonly geometry = new BufferGeometry();
  private readonly material: MeshBasicMaterial;
  private readonly positions = new Float32Array(SLOTS * ARCS * VERTS * 3);
  private readonly colors = new Float32Array(SLOTS * ARCS * VERTS * 4);
  private readonly posAttr: BufferAttribute;
  private readonly colorAttr: BufferAttribute;
  // hit slots in world space: horizontal direction toward the attacker, age, intensity
  private readonly hx = new Float32Array(SLOTS);
  private readonly hz = new Float32Array(SLOTS);
  private readonly age = new Float32Array(SLOTS).fill(INDICATOR_FADE);
  private readonly inten = new Float32Array(SLOTS);
  private radius: number = RADIUS.desktop;
  private anyVisible = false;
  private unsub: (() => void) | null = null;
  private readonly camera: Object3D;

  constructor(camera: Object3D, bus: EventBus<GameEvent>, private ownerId = 0) {
    this.camera = camera;
    // The inner rim is nearly white: next to the dark contour it stands out on any ground, orange sand included.
    const idx: number[] = [], c = new Color(HUD_COLORS.danger), rim = c.clone().lerp(new Color(HUD_COLORS.ink), 0.8);
    for (let a = 0; a < SLOTS * ARCS; a++) {
      const o = a * VERTS, part = a % ARCS;
      for (let v = 0; v < VERTS; v++) {
        const at = part === 1 && v % 2 === 0 ? rim : c; // even vertices lie on the inner side (setArc)
        this.colors.set(part === 0 ? [0.002, 0.002, 0.004, 0] : [at.r, at.g, at.b, 0], (o + v) * 4);
      }
      for (let k = 0; k < STEPS; k++) {
        const v = o + k * 2;
        idx.push(v, v + 1, v + 3, v, v + 3, v + 2);
      }
    }
    this.posAttr = new BufferAttribute(this.positions, 3);
    this.colorAttr = new BufferAttribute(this.colors, 4);
    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('color', this.colorAttr);
    this.geometry.setIndex(idx);
    // Same parameters as the reticle (vertex colour + alpha, unlit, no fog): one shared shader program.
    this.material = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false, side: DoubleSide });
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

  /** Ring size and distance for the screen or the headset. */
  setXr(xr: boolean): void {
    this.radius = xr ? RADIUS.xr : RADIUS.desktop;
    this.mesh.scale.setScalar(xr ? DISTANCE.xr : DISTANCE.desktop);
  }

  /** Register a hit from a travel direction (inverted internally). Exposed for tests / debug. */
  addHit(travelDirX: number, travelDirZ: number, intensity = 1): void {
    const len = Math.hypot(travelDirX, travelDirZ);
    if (len < 1e-4) return;
    const x = -travelDirX / len, z = -travelDirZ / len;
    let slot = 0, oldest = -1;
    for (let i = 0; i < SLOTS; i++) {
      // Hits from the same direction (within one 45 degree segment) refresh one crescent instead of piling up.
      if (this.age[i]! < INDICATOR_FADE && indicatorSegment(this.hx[i]!, this.hz[i]!, yawOf(x, z)) === 0) {
        intensity = Math.max(intensity, indicatorAlpha(this.age[i]!, this.inten[i]!));
        slot = i;
        break;
      }
      if (this.age[i]! > oldest) { oldest = this.age[i]!; slot = i; }
    }
    this.hx[slot] = x;
    this.hz[slot] = z;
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
    let any = false;
    for (let i = 0; i < SLOTS; i++) {
      const a = indicatorAlpha(this.age[i]!, this.inten[i]!), o = i * ARCS;
      if (a <= 0) {
        for (let k = 0; k < ARCS; k++) this.setAlpha(o + k, 0);
        continue;
      }
      any = true;
      const heavy = this.inten[i]! >= HEAVY_INTENSITY, s = heavy ? HEAVY : LIGHT, r = this.radius;
      const angle = indicatorAngle(this.hx[i]!, this.hz[i]!, headYaw), alpha = Math.min(1, a * OPACITY);
      const blade = heavy ? 0.026 : 0; // the contour reaches below the outer blade
      this.setArc(o, angle, r + blade / 2, s.half + 0.03, s.thick + 0.014 + blade, 0.012);
      this.setArc(o + 1, angle, r, s.half, s.thick, 0.002);
      this.setAlpha(o, alpha * 0.7);
      this.setAlpha(o + 1, alpha);
      if (heavy) this.setArc(o + 2, angle, r + s.thick * 0.5 + 0.022, s.half * 0.55, 0.012, 0.006);
      this.setAlpha(o + 2, heavy ? alpha : 0);
    }
    this.posAttr.needsUpdate = true;
    this.colorAttr.needsUpdate = true;
    this.anyVisible = any;
    this.mesh.visible = any;
  }

  /** Crescent `arc` around clockwise `angle` on radius `r`: full thickness in the middle, `tip` at the ends. */
  private setArc(arc: number, angle: number, r: number, half: number, thick: number, tip: number): void {
    let o = arc * VERTS * 3;
    for (let k = 0; k <= STEPS; k++) {
      const t = (2 * k) / STEPS - 1, a = angle + t * half, h = (tip + (thick - tip) * (1 - t * t)) / 2;
      const sx = Math.sin(a), sy = Math.cos(a);
      this.positions[o] = sx * (r - h); this.positions[o + 1] = sy * (r - h); this.positions[o + 2] = -1;
      this.positions[o + 3] = sx * (r + h); this.positions[o + 4] = sy * (r + h); this.positions[o + 5] = -1;
      o += 6;
    }
  }

  private setAlpha(arc: number, alpha: number): void {
    const o = arc * VERTS * 4;
    for (let v = 0; v < VERTS; v++) this.colors[o + v * 4 + 3] = alpha;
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
