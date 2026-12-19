// Fixed-step accumulator (ARCHITECTURE §5).

const EPS = 1e-9;
export const MAX_FRAME_DT = 0.25;

export class FixedStepper {
  private acc = 0;
  private _alpha = 0;

  constructor(
    readonly dt: number,
    readonly maxSteps: number,
  ) {}

  /** Interpolation factor in [0, 1) after the last advance(). */
  get alpha(): number {
    return this._alpha;
  }

  /** frameDt is clamped to [0, 0.25]; returns the number of ticks to run (0..maxSteps); excess time is dropped. */
  advance(frameDt: number): number {
    let f = frameDt;
    if (!(f > 0)) f = 0; // also handles NaN
    if (f > MAX_FRAME_DT) f = MAX_FRAME_DT;
    this.acc += f;
    let n = Math.floor(this.acc / this.dt + EPS);
    this.acc -= n * this.dt;
    if (this.acc < 0) this.acc = 0;
    if (n > this.maxSteps) {
      n = this.maxSteps;
      this.acc = 0; // hitch protection: drop the rest
    }
    const a = this.acc / this.dt;
    this._alpha = a < 0 ? 0 : a >= 1 ? 1 - EPS : a;
    return n;
  }

  reset(): void {
    this.acc = 0;
    this._alpha = 0;
  }
}
