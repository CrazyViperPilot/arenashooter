// Renders every recipe once into Float32Arrays (pure DSP, no AudioContext needed, so it can run behind the boot
// screen before the first user gesture) and converts them into AudioBuffers when a context exists. Time-sliced:
// `renderAll` yields to the event loop after each slice so frames keep flowing (ARCHITECTURE §10.2).
import { Rng } from '../../core/rng';
import { RECIPES, SFX_IDS, recipeSampleRate, recipeSeed } from './recipes';
import type { SfxId } from './recipes';

export const BANK_SAMPLE_RATE = 44100;

export interface BankEntry {
  readonly id: SfxId;
  readonly sampleRate: number;
  /** One Float32Array per variant. */
  readonly variants: Float32Array[];
}

export function renderVariant(id: SfxId, variant: number, baseSr = BANK_SAMPLE_RATE): Float32Array {
  const r = RECIPES[id];
  const sr = recipeSampleRate(id, baseSr);
  return r.render(sr, new Rng(recipeSeed(id, variant)), variant);
}

type Waiter = (ms: number) => Promise<void>;

/** Yields to the event loop. MessageChannel avoids the 4 ms nested-setTimeout clamp; falls back to setTimeout. */
const yieldToLoop: Waiter = (() => {
  if (typeof MessageChannel === 'undefined') return () => new Promise<void>((res) => setTimeout(res, 0));
  const ch = new MessageChannel();
  const waiting: (() => void)[] = [];
  ch.port1.onmessage = (): void => { waiting.shift()?.(); };
  return () => new Promise<void>((res) => { waiting.push(res); ch.port2.postMessage(0); });
})();

export interface RenderOptions {
  /** Max milliseconds of DSP per slice before yielding (default 5). */
  budgetMs?: number;
  /** Which ids to render (default all). */
  ids?: readonly SfxId[];
  /** Render the long ambience loops too (default true; each one is a single 60-110 ms task, so do it behind a boot screen). */
  ambience?: boolean;
  onProgress?: (done: number, total: number) => void;
  /** Clock override (tests). */
  now?: () => number;
  /** Yield override (tests). */
  yielder?: Waiter;
}

export class SfxBank {
  private readonly entries = new Map<SfxId, BankEntry>();
  private readonly buffers = new Map<SfxId, AudioBuffer[]>();
  private inflight: Promise<void> | null = null;

  constructor(readonly baseSampleRate = BANK_SAMPLE_RATE) {}

  has(id: SfxId): boolean {
    return this.entries.has(id);
  }

  get renderedCount(): number {
    return this.entries.size;
  }

  entry(id: SfxId): BankEntry | undefined {
    return this.entries.get(id);
  }

  /** Renders one id synchronously if it is missing (used for lazily rendered ambience). */
  renderNow(id: SfxId): BankEntry {
    let e = this.entries.get(id);
    if (e !== undefined) return e;
    const r = RECIPES[id];
    const variants: Float32Array[] = [];
    for (let v = 0; v < r.variants; v++) variants.push(renderVariant(id, v, this.baseSampleRate));
    e = { id, sampleRate: recipeSampleRate(id, this.baseSampleRate), variants };
    this.entries.set(id, e);
    return e;
  }

  /** Time-sliced render of many ids. Concurrent calls share the work. */
  renderAll(opts: RenderOptions = {}): Promise<void> {
    if (this.inflight !== null && opts.ids === undefined) return this.inflight;
    const p = this.runSlices(opts);
    if (opts.ids === undefined) {
      this.inflight = p;
      void p.finally(() => { this.inflight = null; });
    }
    return p;
  }

  private async runSlices(opts: RenderOptions): Promise<void> {
    const budget = opts.budgetMs ?? 5;
    const now = opts.now ?? ((): number => (typeof performance !== 'undefined' ? performance.now() : 0));
    const wait = opts.yielder ?? yieldToLoop;
    const ids = (opts.ids ?? SFX_IDS).filter((id) => (opts.ambience !== false || !id.startsWith('ambience_')) && !this.entries.has(id));
    let sliceStart = now();
    for (let i = 0; i < ids.length; i++) {
      this.renderNow(ids[i]!);
      opts.onProgress?.(i + 1, ids.length);
      if (now() - sliceStart >= budget && i + 1 < ids.length) {
        await wait(0);
        sliceStart = now();
      }
    }
  }

  /** Creates (or returns cached) AudioBuffers for an id. */
  buffersFor(ctx: BaseAudioContext, id: SfxId): AudioBuffer[] {
    const cached = this.buffers.get(id);
    if (cached !== undefined) return cached;
    const e = this.entries.get(id);
    if (e === undefined) return [];
    const out: AudioBuffer[] = [];
    for (const data of e.variants) {
      const b = ctx.createBuffer(1, data.length, e.sampleRate);
      b.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
      out.push(b);
    }
    this.buffers.set(id, out);
    return out;
  }

  /** Drops cached AudioBuffers (when a new context replaces the old). */
  resetBuffers(): void {
    this.buffers.clear();
  }
}
