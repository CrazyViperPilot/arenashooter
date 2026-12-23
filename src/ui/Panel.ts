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
  /** Allow a redraw at once. */
  reset(): void {
    this.since = 1e9;
  }
}

/** Canvas and texture of a panel. Screens of which only one is ever shown (the menus) share one surface. */
export interface PanelSurface { readonly canvas: HTMLCanvasElement; readonly ctx: CanvasRenderingContext2D; readonly texture: CanvasTexture }

export function createPanelSurface(widthPx: number, heightPx: number, mipmaps = false): PanelSurface {
  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('2D canvas context unavailable');
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  texture.generateMipmaps = mipmaps;
  texture.minFilter = mipmaps ? LinearMipmapLinearFilter : LinearFilter;
  texture.magFilter = LinearFilter;
  return { canvas, ctx, texture };
}

export interface PanelOptions {
  widthPx: number; heightPx: number; widthM: number; maxHz?: number; transparent?: boolean; mipmaps?: boolean;
  /** Draw on this shared surface instead of an own one (same size in px; its owner disposes it). */
  surface?: PanelSurface;
}

export abstract class Panel {
  readonly mesh: Mesh;
  protected readonly ctx: CanvasRenderingContext2D;
  protected widgets: Widget[] = [];
  protected hovered: string | null = null;
  protected pressed: string | null = null;
  protected focused: string | null = null;
  readonly widthPx: number;
  readonly heightPx: number;
  protected readonly canvas: HTMLCanvasElement;
  protected readonly texture: CanvasTexture;
  protected readonly material: MeshBasicMaterial;
  private readonly geometry: PlaneGeometry;
  private readonly gate: RedrawGate;
  private readonly ownsSurface: boolean;
  private dirty = true;
  private readonly px = { x: 0, y: 0 };

  constructor(opts: PanelOptions) {
    this.widthPx = opts.widthPx;
    this.heightPx = opts.heightPx;
    const surface = opts.surface ?? createPanelSurface(opts.widthPx, opts.heightPx, opts.mipmaps ?? false);
    this.ownsSurface = opts.surface === undefined;
    this.canvas = surface.canvas;
    this.ctx = surface.ctx;
    this.texture = surface.texture;
    this.gate = new RedrawGate(opts.maxHz ?? 10);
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

  /** Redraw on the next update whatever the rate limit says (the panel was just shown, or its shared surface held another one). */
  refresh(): void {
    this.dirty = true;
    this.gate.reset();
  }

  setOpacity(v: number): void {
    this.material.opacity = v;
  }

  /** False where the canvas is left empty: the pointer then passes through the panel (canvas px). */
  catches(_px: number, _py: number): boolean {
    return true;
  }

  /** Widgets of the current layout (keyboard focus, checks). */
  get widgetList(): readonly Widget[] {
    return this.widgets;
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

  /** Keyboard focus moved to a widget (null = none). */
  setFocus(id: string | null): void {
    if (id === this.focused) return;
    this.focused = id;
    this.markDirty();
  }

  get focus(): string | null {
    return this.focused;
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
    if (this.ownsSurface) this.texture.dispose();
  }
}
