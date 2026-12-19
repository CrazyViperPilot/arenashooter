// DOM stats overlay (ARCHITECTURE §2.6): fps, frame ms, draw calls, triangles (+ programs/geometries/textures).
import { FpsMeter } from '../core/time';
import type { RenderStats } from '../render/Renderer';

export class StatsPanel {
  readonly el: HTMLDivElement;
  private readonly meter = new FpsMeter(0.5);
  private lastShownFps = -1;
  private simMs = 0;

  constructor(parent: HTMLElement) {
    const el = document.createElement('div');
    el.setAttribute('data-testid', 'stats');
    el.style.cssText =
      'position:fixed;left:6px;top:6px;padding:4px 8px;background:rgba(0,0,0,0.55);color:#9fffb0;' +
      'font:11px/1.35 ui-monospace,monospace;white-space:pre;pointer-events:none;z-index:20;display:none';
    parent.appendChild(el);
    this.el = el;
  }

  setVisible(v: boolean): void {
    this.el.style.display = v ? 'block' : 'none';
  }

  setSimMs(ms: number): void {
    this.simMs = ms;
  }

  /** Call once per frame with the frame delta (s). Text is rebuilt only when the FPS window completes. */
  update(dt: number, stats: Readonly<RenderStats>): void {
    this.meter.push(dt);
    if (this.meter.fps === this.lastShownFps || this.el.style.display === 'none') return;
    this.lastShownFps = this.meter.fps;
    this.el.textContent =
      `fps ${this.meter.fps.toFixed(0)}  frame ${this.meter.frameMs.toFixed(1)} ms  sim ${this.simMs.toFixed(2)} ms\n` +
      `calls ${stats.calls}  tris ${stats.triangles}\n` +
      `prog ${stats.programs}  geo ${stats.geometries}  tex ${stats.textures}`;
  }

  dispose(): void {
    this.el.remove();
  }
}
