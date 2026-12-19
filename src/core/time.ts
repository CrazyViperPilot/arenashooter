// Client-only timing helpers (uses performance.now; excluded from the sim-purity scan, never imported by sim/ai).

export class FrameClock {
  private last = -1;
  /** Seconds since the previous call (0 on the first call). */
  tick(nowMs: number = performance.now()): number {
    const dt = this.last < 0 ? 0 : (nowMs - this.last) / 1000;
    this.last = nowMs;
    return dt;
  }
  reset(): void {
    this.last = -1;
  }
}

export class FpsMeter {
  fps = 0;
  frameMs = 0;
  private acc = 0;
  private frames = 0;

  constructor(private readonly windowSec = 0.5) {}

  /** Feed one frame duration (s). Updates fps / frameMs (windowed average) when the window completes. */
  push(dt: number): void {
    this.acc += dt;
    this.frames++;
    if (this.acc >= this.windowSec) {
      this.fps = this.frames / this.acc;
      this.frameMs = (this.acc / this.frames) * 1000;
      this.acc = 0;
      this.frames = 0;
    }
  }
}
