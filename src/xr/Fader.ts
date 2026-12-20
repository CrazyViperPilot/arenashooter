// Full-view colour fader (ARCHITECTURE §6.9). Head-locked quad; hidden at opacity ~0.
import { Mesh, MeshBasicMaterial, PlaneGeometry, type Object3D } from 'three';

export const FADE_BLACK = 0x000000;
export const FADE_RED = 0x300404;
export const DEATH_FADE_IN = 0.6;
export const DEATH_HOLD = 0.2;
export const DEATH_FADE_OUT = 0.2;

export class Fader {
  readonly mesh: Mesh;
  private readonly material: MeshBasicMaterial;
  private opacity = 0;
  private from = 0;
  private to = 0;
  private dur = 0;
  private t = 0;
  private hold = -1; // seconds left of a timed hold before auto fade-out; <0 = none
  private resolve: (() => void) | null = null;

  constructor() {
    this.material = new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false });
    this.mesh = new Mesh(new PlaneGeometry(2, 2), this.material);
    this.mesh.name = 'comfort.fader';
    this.mesh.position.set(0, 0, -0.15);
    this.mesh.renderOrder = 1000;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** Parent to the camera. */
  attachTo(camera: Object3D): void {
    camera.add(this.mesh);
  }

  get current(): number {
    return this.opacity;
  }

  /**
   * Fade to `opacity` (0..1) in `color` over `seconds`. A newer call supersedes (and resolves) the previous one.
   * Colour applies immediately; fade-ins (opacity 0) keep the existing colour while fading out.
   */
  fadeTo(color: number, opacity: number, seconds: number): Promise<void> {
    this.hold = -1;
    this.finish();
    if (opacity > 0) this.material.color.setHex(color);
    this.to = Math.min(1, Math.max(0, opacity));
    this.from = this.opacity;
    this.t = 0;
    this.dur = seconds;
    if (seconds <= 0) {
      this.apply(this.to);
      return Promise.resolve();
    }
    return new Promise<void>((res) => {
      this.resolve = res;
    });
  }

  /** Death: fade to red 0.5 over 0.6 s, hold 0.2 s, auto fade out over 0.2 s (head-locked for <= 1 s total). */
  death(): Promise<void> {
    const p = this.fadeTo(FADE_RED, 0.5, DEATH_FADE_IN);
    this.hold = DEATH_HOLD;
    return p;
  }

  /** Respawn blink: black in 0.1 s, out 0.25 s. Resolves when fully clear (call teleport after the first stage via onDark). */
  respawn(onDark?: () => void): Promise<void> {
    return this.fadeTo(FADE_BLACK, 1, 0.1).then(() => {
      onDark?.();
      return this.fadeTo(FADE_BLACK, 0, 0.25);
    });
  }

  /** Per frame. */
  update(dt: number): void {
    if (!this.resolve) {
      if (this.hold >= 0 && this.opacity > 0) {
        this.hold -= dt;
        if (this.hold < 0) {
          this.hold = -1;
          void this.fadeTo(FADE_BLACK, 0, DEATH_FADE_OUT);
        }
      }
      return;
    }
    this.t += dt;
    const k = Math.min(1, this.t / this.dur);
    this.apply(this.from + (this.to - this.from) * k);
    if (k >= 1) this.finish();
  }

  private finish(): void {
    const r = this.resolve;
    this.resolve = null;
    if (r) r();
  }

  private apply(o: number): void {
    this.opacity = o;
    this.material.opacity = o;
    this.mesh.visible = o > 0.003;
  }

  dispose(): void {
    this.finish();
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.mesh.removeFromParent();
  }
}
