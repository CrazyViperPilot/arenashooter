// Comfort vignette (ARCHITECTURE §6.8): head-locked quad with radial alpha. Hidden when inactive.
import { Color, Mesh, PlaneGeometry, ShaderMaterial, type Object3D } from 'three';
import type { Settings } from '../config/settings';

export type VignetteLevel = Settings['vignette'];

export const VIGNETTE_LEVEL_MAX: Readonly<Record<VignetteLevel, number>> = { off: 0, low: 0.35, medium: 0.55, high: 0.75 };
export const VIGNETTE_ATTACK = 0.08;
export const VIGNETTE_RELEASE = 0.2; // 0.75 -> hidden (<0.01) in ~0.86 s: no head-locked element stays > 1 s after input stops
export const SNAP_PULSE_SECONDS = 0.12;
export const DAMAGE_PULSE_SECONDS = 0.35;
const HIDE_BELOW = 0.01;
/**
 * Inner edge of the radial ramp in quad units (r = 1 at the quad edge, 0.5 m from centre at 0.2 m distance, so
 * off-axis angle = atan(r · 2.5)). 0.3 starts the darkening at ~37° and is fully dark from r 0.55 ≈ 54°: inside the
 * Quest 3 per-eye field (~±50°). The M2 value 0.45 (48°..60°) sat almost entirely outside the visible field.
 */
export const VIGNETTE_INNER = 0.3;
/** Per-level inner ramp edge: low starts late (narrow, subtle), high starts early (wide tunnel). */
export const VIGNETTE_INNER_BY_LEVEL: Readonly<Record<VignetteLevel, number>> = { off: 0.3, low: 0.4, medium: VIGNETTE_INNER, high: 0.22 };
export const SNAP_BLINK_SECONDS = 0.1;
export const SNAP_BLINK_STRENGTH = 0.9;
// Damage tints the edge only slightly: direction and weight are shown by the crescents (ui/HitIndicators.ts), and strong red
// areas are unpleasant in the headset (docs/hud-redesign; before: 0.15 + 0.35).
const DAMAGE_FLASH_BASE = 0.03;
const DAMAGE_FLASH_RANGE = 0.05;
/** Damage flash intensity 0..1 from the damage amount (10 -> 0, 60+ -> 1). */
export function damageFlashIntensity(amount: number): number {
  return Math.min(1, Math.max(0, (amount - 10) / 50));
}

/** Target comfort strength 0..levelMax from locomotion state. Monotonic in speed/turnRate, capped by level. */
export function vignetteTarget(speed: number, moveSpeed: number, turnRate: number, airborne: boolean, level: VignetteLevel): number {
  const max = VIGNETTE_LEVEL_MAX[level] ?? 0;
  if (max <= 0) return 0;
  const sp = moveSpeed > 0 ? Math.max(0, speed) / moveSpeed : 0;
  const raw = sp * 0.6 + (Math.abs(turnRate) / 3) * 0.6 + (airborne ? 0.3 : 0);
  return Math.min(1, Math.max(0, raw)) * max;
}

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FRAG = /* glsl */ `
precision mediump float;
varying vec2 vUv;
uniform vec3 uColor;
uniform float uStrength;
uniform float uInner;
void main() {
  float r = length(vUv - 0.5) * 2.0;
  float a = smoothstep(uInner, uInner + 0.25, r) * uStrength;
  gl_FragColor = vec4(uColor, a);
}`;

export interface VignetteState {
  speed: number;
  moveSpeed: number;
  turnRate: number;
  airborne: boolean;
}

export class Vignette {
  readonly mesh: Mesh;
  private readonly material: ShaderMaterial;
  private strength = 0;
  private snapT = 0;
  private blinkT = 0;
  private damageT = 0;
  private damageStrength = 0;
  private level: VignetteLevel;
  private readonly comfortColor = new Color(0x000000);
  private readonly damageColor = new Color(0.8, 0.02, 0.02);

  constructor(level: VignetteLevel = 'medium') {
    this.level = level;
    this.material = new ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: { uColor: { value: new Color(0x000000) }, uStrength: { value: 0 }, uInner: { value: VIGNETTE_INNER_BY_LEVEL[level] ?? VIGNETTE_INNER } },
    });
    this.mesh = new Mesh(new PlaneGeometry(1, 1), this.material);
    this.mesh.name = 'comfort.vignette';
    this.mesh.position.set(0, 0, -0.2);
    this.mesh.renderOrder = 999;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** Parent to the camera. */
  attachTo(camera: Object3D): void {
    camera.add(this.mesh);
  }

  setLevel(level: VignetteLevel): void {
    this.level = level;
    (this.material.uniforms.uInner as { value: number }).value = VIGNETTE_INNER_BY_LEVEL[level] ?? VIGNETTE_INNER;
  }

  /** Optional snap-turn blink: brief near-full edge darkening (0.1 s), independent of level. Call instead of / with snapTurnPulse. */
  snapTurnBlink(): void {
    this.blinkT = SNAP_BLINK_SECONDS;
  }

  /** Damage flash from the damage amount (health + armor lost). */
  damageFlash(amount: number): void {
    this.damagePulse(damageFlashIntensity(amount));
  }

  /** Short pulse on snap turns (no-op when level is 'off'). */
  snapTurnPulse(): void {
    if (this.level !== 'off') this.snapT = SNAP_PULSE_SECONDS;
  }

  /** Red damage flash; `intensity` 0..1 (e.g. damageHapticIntensity). Works at level 'off' too. */
  damagePulse(intensity: number): void {
    this.damageStrength = Math.max(this.damageT > 0 ? this.damageStrength * (this.damageT / DAMAGE_PULSE_SECONDS) : 0, DAMAGE_FLASH_BASE + DAMAGE_FLASH_RANGE * Math.min(1, Math.max(0, intensity)));
    this.damageT = DAMAGE_PULSE_SECONDS;
  }

  /** Per frame. */
  update(dt: number, s: VignetteState): void {
    let target = vignetteTarget(s.speed, s.moveSpeed, s.turnRate, s.airborne, this.level);
    if (this.snapT > 0) {
      this.snapT = Math.max(0, this.snapT - dt);
      target = Math.max(target, VIGNETTE_LEVEL_MAX[this.level] * 0.8);
    }
    if (this.blinkT > 0) {
      this.blinkT = Math.max(0, this.blinkT - dt);
      target = Math.max(target, SNAP_BLINK_STRENGTH);
    }
    const tc = target > this.strength ? VIGNETTE_ATTACK : VIGNETTE_RELEASE;
    this.strength += (target - this.strength) * Math.min(1, dt / tc);
    if (Math.abs(target - this.strength) < 0.002) this.strength = target;

    let dmg = 0;
    if (this.damageT > 0) {
      this.damageT = Math.max(0, this.damageT - dt);
      dmg = this.damageStrength * (this.damageT / DAMAGE_PULSE_SECONDS);
    }
    const total = Math.max(this.strength, dmg);
    const visible = total >= HIDE_BELOW;
    this.mesh.visible = visible;
    if (!visible) return;
    const u = this.material.uniforms;
    (u.uStrength as { value: number }).value = total;
    (u.uColor as { value: Color }).value.copy(dmg > this.strength ? this.damageColor : this.comfortColor);
  }

  get currentStrength(): number {
    return this.strength;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.mesh.removeFromParent();
  }
}
