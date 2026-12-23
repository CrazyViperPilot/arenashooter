// Frame time statistics for the developer view (docs/final-graphics-audit): a histogram in 0.1 ms steps, so the median and the
// high percentiles of a recording of any length need fixed memory and no sorting. Pure; nothing here allocates after construction.

const STEP = 0.1;
/** Up to 200 ms; longer frames count in the last bin, `max` still holds their real value. */
const BINS = 2000;

export class Histogram {
  count = 0;
  sum = 0;
  max = 0;
  private readonly bins = new Uint32Array(BINS);
  private readonly ring: Float32Array | null;
  private head = 0;

  /** `window` = only the last n values count (live view); 0 = all of them (recording). */
  constructor(window = 0) {
    this.ring = window > 0 ? new Float32Array(window) : null;
  }

  private static bin(v: number): number {
    return Math.min(BINS - 1, Math.max(0, Math.round(v / STEP)));
  }

  add(v: number): void {
    if (!Number.isFinite(v)) return;
    const ring = this.ring;
    if (ring !== null) {
      if (this.count === ring.length) {
        const old = ring[this.head]!;
        this.bins[Histogram.bin(old)]!--;
        this.sum -= old;
        this.count--;
      }
      ring[this.head] = v;
      this.head = (this.head + 1) % ring.length;
    }
    this.bins[Histogram.bin(v)]!++;
    this.count++;
    this.sum += v;
    if (v > this.max) this.max = v;
  }

  /** Smallest value that at least the share `p` (0..1) of all values does not exceed, to 0.1 ms. 0 without values. */
  percentile(p: number): number {
    if (this.count === 0) return 0;
    const want = Math.max(1, Math.ceil(p * this.count - 1e-9));
    let seen = 0;
    for (let i = 0; i < BINS; i++) {
      seen += this.bins[i]!;
      if (seen >= want) return i === BINS - 1 ? this.max : i * STEP;
    }
    return this.max;
  }

  get mean(): number {
    return this.count === 0 ? 0 : this.sum / this.count;
  }

  reset(): void {
    this.bins.fill(0);
    this.count = this.sum = this.max = this.head = 0;
  }
}

/** Average and peak of a counter (draw calls, bots, ...). */
export class Counter {
  count = 0;
  sum = 0;
  max = 0;

  add(v: number): void {
    this.count++;
    this.sum += v;
    if (v > this.max) this.max = v;
  }

  get mean(): number {
    return this.count === 0 ? 0 : this.sum / this.count;
  }
}
