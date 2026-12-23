// Developer view for tests on the headset (docs/final-graphics-audit/QUEST-TEST.md): real frame intervals with median and high
// percentiles, CPU and (where the browser measures it) GPU time, draw calls and triangles per eye, load of the match, texture
// estimate. Off by default: `App` creates it only for `?perf=1` or "Show stats", a normal game never runs a line of it.
// Every match is recorded on its own; the records can be saved as JSON or copied from the browser window.
import type { MapId } from '../core/types';
import type { Settings } from '../config/settings';
import type { GameRenderer } from '../render/Renderer';
import { XR_QUALITY, type XRSessionManager } from '../xr/XRSession';
import { Counter, Histogram } from './frameStats';
import { GpuTimer } from './gpuTimer';
import { PerfPanel } from './PerfPanel';
import { sceneTextureBytes } from './textureMemory';

/** What the monitor reads from the app (App itself fits). */
export interface PerfHost {
  readonly gr: GameRenderer;
  readonly xr: XRSessionManager;
  readonly settings: Settings;
  readonly state: string;
  readonly paused: boolean;
  readonly simMs: number;
  readonly session: { readonly world: PerfWorld } | null;
}
export interface PerfWorld {
  readonly map: { readonly id: MapId };
  readonly actors: readonly { readonly kind: string; readonly alive: boolean }[];
  readonly projectiles: readonly { readonly active: boolean }[];
}

interface Spread { median: number; p95: number; p99: number; max: number }
export interface PerfRecord {
  arena: MapId; quality: Settings['quality']; mode: 'headset' | 'window';
  /** Refresh rate the session runs at (window: 60 assumed). */
  targetHz: number;
  seconds: number; frames: number; fps: number;
  frameMs: Spread;
  /** Intervals longer than 1.5 refresh periods: at least one picture was shown twice. */
  lateFrames: number; latePercent: number;
  /** Second of the recording at which the longest interval fell. */
  worstAt: number;
  /** Script time of the frame loop, all of it and the simulation alone. */
  cpuMs: Spread; simMs: Spread;
  /** null: this browser does not offer a GPU timer. */
  gpuMs: Spread | null;
  drawCallsPerEye: { mean: number; max: number }; trianglesPerEye: { mean: number; max: number };
  activeBots: { mean: number; max: number }; projectiles: { mean: number; max: number };
  programs: number; textures: number; geometries: number; textureMB: number;
  framebuffer: { width: number; height: number; scale: number; foveation: number | null };
  heapMB: { start: number; end: number; max: number } | null;
}

/** Longer gaps are a hidden tab or a system dialog, not a frame. */
const GAP_MS = 1000;
const LIVE_WINDOW = 360; // 5 s at 72 Hz
const SHOW_EVERY_MS = 500;
const MAX_RECORDS = 60;

const r1 = (v: number): number => Math.round(v * 10) / 10;
const r2 = (v: number): number => Math.round(v * 100) / 100;
const spread = (h: Histogram): Spread => ({ median: r1(h.percentile(0.5)), p95: r1(h.percentile(0.95)), p99: r1(h.percentile(0.99)), max: r1(h.max) });
const load = (c: Counter): { mean: number; max: number } => ({ mean: r1(c.mean), max: c.max });
const heapMB = (): number => ((performance as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0) / 2 ** 20;

/** Running numbers of one match. */
class Recording {
  readonly frame = new Histogram();
  readonly cpu = new Histogram();
  readonly sim = new Histogram();
  readonly gpu = new Histogram();
  readonly calls = new Counter();
  readonly triangles = new Counter();
  readonly bots = new Counter();
  readonly shots = new Counter();
  late = 0;
  worstAt = 0;
  textureBytes = -1;
  readonly heapStart = heapMB();
  heapMax = 0;
  /** Read while the match runs: the layer is gone when a session ends, the counts change when the match is dropped. */
  framebuffer: PerfRecord['framebuffer'] | null = null;
  programs = 0;
  textures = 0;
  geometries = 0;

  constructor(readonly world: PerfWorld, readonly quality: Settings['quality'], readonly headset: boolean, readonly hz: number) {}
}

export class PerfMonitor {
  private readonly records: PerfRecord[] = [];
  private current: Recording | null = null;
  private readonly live = new Histogram(LIVE_WINDOW);
  private readonly gpu: GpuTimer | null;
  private gpuMs = 0;
  private lastTime = -1;
  private startedAt = 0;
  private shownAt = 0;
  private readonly panel = new PerfPanel();
  private readonly el: HTMLDivElement;
  private readonly text: HTMLPreElement;

  constructor(private readonly host: PerfHost, parent: HTMLElement) {
    this.gpu = GpuTimer.create(host.gr.renderer.getContext() as WebGL2RenderingContext);
    host.gr.camera.add(this.panel.mesh);
    this.panel.mesh.visible = false;
    this.el = document.createElement('div');
    this.el.setAttribute('data-testid', 'perf');
    this.el.style.cssText = 'position:fixed;left:6px;top:60px;padding:4px 8px;background:rgba(0,0,0,0.55);color:#9fffb0;font:11px/1.35 ui-monospace,monospace;z-index:20';
    this.text = document.createElement('pre');
    this.text.style.cssText = 'margin:0 0 4px;font:inherit;pointer-events:none';
    this.el.append(this.text, this.button('Save report', () => this.save()), this.button('Copy report', () => void navigator.clipboard?.writeText(this.json())));
    parent.appendChild(this.el);
    this.show();
  }

  private button(label: string, run: () => void): HTMLButtonElement {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = 'margin-right:6px;font:inherit;color:inherit;background:#0008;border:1px solid currentColor;padding:4px 8px;cursor:pointer';
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      b.blur(); // Space and Enter belong to the game again
      run();
    });
    return b;
  }

  /** First thing in a frame, with the time the browser gave it. */
  begin(time: number): void {
    this.startedAt = performance.now();
    const h = this.host, interval = this.lastTime < 0 ? -1 : time - this.lastTime, world = h.session?.world;
    this.lastTime = time;
    if (h.state !== 'match' || h.paused || world === undefined || h.xr.visibility !== 'visible') {
      this.lastTime = -1; // the next played frame starts a new interval
      if (h.state !== 'match') this.finish();
      return;
    }
    const headset = h.xr.presenting, hz = headset ? h.xr.session?.frameRate ?? h.settings.refreshRate : 60;
    let rec = this.current;
    if (rec === null || rec.world !== world || rec.headset !== headset || rec.hz !== hz) {
      const quality = rec?.world === world ? rec.quality : h.settings.quality;
      this.finish();
      rec = this.current = new Recording(world, quality, headset, hz);
      this.live.reset();
      return;
    }
    if (interval <= 0 || interval > GAP_MS) return;
    if (interval > rec.frame.max) rec.worstAt = rec.frame.sum / 1000;
    rec.frame.add(interval);
    this.live.add(interval);
    if (interval > 1500 / hz) rec.late++;
  }

  beginGpu(): void {
    this.gpu?.begin();
  }

  endGpu(): void {
    this.gpu?.end();
  }

  /** Last thing in a frame, after the render. */
  end(): void {
    const gpu = this.gpu?.poll() ?? -1, rec = this.current, h = this.host;
    if (gpu >= 0) this.gpuMs = gpu;
    if (rec !== null && this.lastTime >= 0 && h.state === 'match') {
      const s = h.gr.stats(), eyes = this.eyes();
      rec.calls.add(s.calls / eyes);
      rec.triangles.add(s.triangles / eyes);
      let bots = 0, shots = 0;
      const { actors, projectiles } = rec.world;
      for (let i = 0; i < actors.length; i++) if (actors[i]!.kind === 'bot' && actors[i]!.alive) bots++;
      for (let i = 0; i < projectiles.length; i++) if (projectiles[i]!.active) shots++;
      rec.bots.add(bots);
      rec.shots.add(shots);
      rec.sim.add(h.simMs);
      if (gpu >= 0) rec.gpu.add(gpu);
      rec.cpu.add(performance.now() - this.startedAt);
    }
    if (this.startedAt - this.shownAt >= SHOW_EVERY_MS) this.show();
    this.panel.update(1 / 60);
  }

  /** Three counts both eyes of a headset frame together. */
  private eyes(): number {
    return this.host.xr.presenting ? Math.max(1, this.host.gr.renderer.xr.getCamera().cameras.length) : 1;
  }

  private show(): void {
    this.shownAt = this.startedAt;
    const h = this.host, rec = this.current, live = this.live, s = h.gr.stats(), eyes = this.eyes();
    if (rec !== null) {
      if (rec.textureBytes < 0) rec.textureBytes = sceneTextureBytes(h.gr.scene);
      rec.heapMax = Math.max(rec.heapMax, heapMB());
      if (rec.headset === h.xr.presenting) rec.framebuffer = this.framebuffer(rec.quality);
      rec.programs = s.programs;
      rec.textures = s.textures;
      rec.geometries = s.geometries;
    }
    const fb = rec?.framebuffer ?? this.framebuffer(h.settings.quality);
    const lines = [
      `FPS ${live.mean > 0 ? (1000 / live.mean).toFixed(0) : '-'}  ${live.percentile(0.5).toFixed(1)} / ${live.percentile(0.95).toFixed(1)} / ${live.percentile(0.99).toFixed(1)} ms`,
      `cpu ${rec?.cpu.percentile(0.5).toFixed(1) ?? '-'}  sim ${h.simMs.toFixed(1)}  gpu ${this.gpu === null ? 'n/a' : this.gpuMs.toFixed(1)}`,
      `calls ${(s.calls / eyes).toFixed(0)}  tris ${(s.triangles / eyes / 1000).toFixed(1)}k  prog ${s.programs}`,
      rec === null ? h.settings.quality : `${rec.quality}  bots ${rec.bots.count === 0 ? 0 : r1(rec.bots.mean)}  shots ${rec.shots.max}`,
      `late ${rec?.late ?? 0}/${rec?.frame.count ?? 0}  tex ${rec === null ? '-' : (rec.textureBytes / 1e6).toFixed(1)} MB`,
      `${fb.width}x${fb.height}  fov ${fb.foveation ?? '-'}  ${rec?.hz ?? '-'} Hz`,
    ];
    this.text.textContent = `median / p95 / p99 of 5 s, per eye\n${lines.join('\n')}\nrecorded: ${this.records.length + (rec === null ? 0 : 1)}`;
    this.panel.mesh.visible = h.xr.presenting;
    if (h.xr.presenting) this.panel.show(lines);
  }

  private framebuffer(quality: Settings['quality']): PerfRecord['framebuffer'] {
    const { renderer } = this.host.gr;
    if (!this.host.xr.presenting) return { width: renderer.domElement.width, height: renderer.domElement.height, scale: renderer.getPixelRatio(), foveation: null };
    const layer = renderer.xr.getBaseLayer() as Partial<XRProjectionLayer & XRWebGLLayer> | null;
    return {
      width: layer?.textureWidth ?? layer?.framebufferWidth ?? 0, height: layer?.textureHeight ?? layer?.framebufferHeight ?? 0,
      scale: XR_QUALITY[quality].framebufferScale, foveation: renderer.xr.getFoveation() ?? null,
    };
  }

  private toRecord(rec: Recording): PerfRecord {
    const n = rec.frame.count, heap = heapMB();
    return {
      arena: rec.world.map.id, quality: rec.quality, mode: rec.headset ? 'headset' : 'window', targetHz: rec.hz,
      seconds: r1(rec.frame.sum / 1000), frames: n, fps: r1(n === 0 ? 0 : 1000 / rec.frame.mean),
      frameMs: spread(rec.frame), lateFrames: rec.late, latePercent: r2(n === 0 ? 0 : (100 * rec.late) / n), worstAt: r1(rec.worstAt),
      cpuMs: spread(rec.cpu), simMs: spread(rec.sim), gpuMs: rec.gpu.count === 0 ? null : spread(rec.gpu),
      drawCallsPerEye: load(rec.calls), trianglesPerEye: { mean: Math.round(rec.triangles.mean), max: rec.triangles.max },
      activeBots: load(rec.bots), projectiles: load(rec.shots),
      programs: rec.programs, textures: rec.textures, geometries: rec.geometries, textureMB: r1(Math.max(0, rec.textureBytes) / 1e6),
      framebuffer: rec.framebuffer ?? this.framebuffer(rec.quality),
      heapMB: heap === 0 ? null : { start: r1(rec.heapStart), end: r1(heap), max: r1(Math.max(heap, rec.heapMax)) },
    };
  }

  private finish(): void {
    const rec = this.current;
    this.current = null;
    if (rec === null || rec.frame.count === 0) return;
    this.records.push(this.toRecord(rec));
    if (this.records.length > MAX_RECORDS) this.records.shift();
  }

  /** All finished matches and the running one. */
  report(): PerfRecord[] {
    return this.current === null || this.current.frame.count === 0 ? [...this.records] : [...this.records, this.toRecord(this.current)];
  }

  private json(): string {
    const gl = this.host.gr.renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    return JSON.stringify({
      savedAt: new Date().toISOString(), browser: navigator.userAgent,
      gpu: info === null ? '' : String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)), gpuTimer: this.gpu !== null,
      records: this.report(),
    }, null, 1);
  }

  private save(): void {
    const url = URL.createObjectURL(new Blob([this.json()], { type: 'application/json' })), a = document.createElement('a');
    a.href = url;
    a.download = `arenashooter-perf-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  dispose(): void {
    this.gpu?.dispose();
    this.panel.dispose();
    this.el.remove();
  }
}
