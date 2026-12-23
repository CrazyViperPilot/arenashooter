// Canvas-texture panel base class (ARCHITECTURE §4.18). Redraws only when dirty and not faster than maxHz.
// Constructing a Panel needs `document` (browser only); the redraw gate and hit test are pure.
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, type Vector2 } from 'three';
import type { Hand } from '../core/types';
import { hitWidget, uvToPx, type Widget } from './widgets';

export type { Widget } from './widgets';
export interface PointerEvent3D { type: 'hover' | 'press' | 'release' | 'leave'; widget: string | null; hand: Hand | 'mouse' }

/** Pure redraw limiter: redraw when dirty and at least 1/maxHz seconds passed since the last redraw. */
export class RedrawGate {
  private since = 1e9;
  constructor(public maxHz: number) {}
  /** Advance by dt; returns true (and resets the timer) when a redraw is allowed now. */
  tick(dt: number, dirty: boolean): boolean {
    this.since += dt;
    if (!dirty) return false;
    if (this.maxHz > 0 && this.since < 1 / this.maxHz - 1e-9) return false;
    this.since = 0;
    return true;
  }
}

export interface PanelOptions { widthPx: number; heightPx: number; widthM: number; maxHz?: number; transparent?: boolean; mipmaps?: boolean }

export abstract class Panel {
  readonly mesh: Mesh;
  protected readonly ctx: CanvasRenderingContext2D;
  protected widgets: Widget[] = [];
  protected hovered: string | null = null;
  protected pressed: string | null = null;
  readonly widthPx: number;
  readonly heightPx: number;
  protected readonly canvas: HTMLCanvasElement;
  protected readonly texture: CanvasTexture;
  protected readonly material: MeshBasicMaterial;
  private readonly geometry: PlaneGeometry;
  private readonly gate: RedrawGate;
  private dirty = true;
  private readonly px = { x: 0, y: 0 };

  constructor(opts: PanelOptions) {
    this.widthPx = opts.widthPx;
    this.heightPx = opts.heightPx;
    const canvas = document.createElement('canvas');
    canvas.width = opts.widthPx;
    canvas.height = opts.heightPx;
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (ctx === null) throw new Error('2D canvas context unavailable');
    this.ctx = ctx;
    this.gate = new RedrawGate(opts.maxHz ?? 10);
    this.texture = new CanvasTexture(canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = 4;
    const mips = opts.mipmaps ?? false;
    this.texture.generateMipmaps = mips;
    this.texture.minFilter = mips ? LinearMipmapLinearFilter : LinearFilter;
    this.texture.magFilter = LinearFilter;
    this.material = new MeshBasicMaterial({
      map: this.texture, toneMapped: false, transparent: opts.transparent ?? true, depthWrite: false,
    });
    this.geometry = new PlaneGeometry(opts.widthM, (opts.widthM * opts.heightPx) / opts.widthPx);
    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
  }

  markDirty(): void {
    this.dirty = true;
  }

  /** Head-locked desktop panels ignore the scene depth; world-space panels keep it. */
  setDepthTest(on: boolean): void {
    this.material.depthTest = on;
  }

  /** Redraw via draw() if dirty and allowed by maxHz. Returns true when it redrew. */
  update(dt: number): boolean {
    if (!this.gate.tick(dt, this.dirty)) return false;
    this.dirty = false;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.widthPx, this.heightPx);
    this.draw(this.ctx);
    this.texture.needsUpdate = true;
    return true;
  }

  protected abstract draw(ctx: CanvasRenderingContext2D): void;

  /** Widget id under uv (uv from raycast, origin bottom-left). */
  hitTest(uv: Vector2): string | null {
    uvToPx(uv.x, uv.y, this.widthPx, this.heightPx, this.px);
    return hitWidget(this.widgets, this.px.x, this.px.y);
  }

  /** Default: hover/press highlight bookkeeping + markDirty. */
  onPointer(e: PointerEvent3D): void {
    if (e.type === 'leave') {
      this.hovered = null;
      this.pressed = null;
    } else if (e.type === 'hover') {
      this.hovered = e.widget;
    } else if (e.type === 'press') {
      this.pressed = e.widget;
    } else {
      this.pressed = null;
    }
    this.markDirty();
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
  }
}
