// Full-view colour fader (ARCHITECTURE §6.9). Head-locked quad; hidden at opacity ~0.
import { Mesh, MeshBasicMaterial, PlaneGeometry, type Object3D } from 'three';

export const FADE_BLACK = 0x000000;
export const FADE_RED = 0x300404;

export class Fader {
  readonly mesh: Mesh;
  private readonly material: MeshBasicMaterial;
  private opacity = 0;
  private from = 0;
  private to = 0;
  private dur = 0;
  private t = 0;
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

  /** Per frame. */
  update(dt: number): void {
    if (!this.resolve) return;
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
