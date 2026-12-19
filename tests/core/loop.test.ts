import { describe, expect, it } from 'vitest';
import { FixedStepper } from '../../src/core/loop';
import { MAX_STEPS_PER_FRAME, SIM_DT } from '../../src/config/constants';

function run(hz: number, seconds: number): { ticks: number; minAlpha: number; maxAlpha: number } {
  const s = new FixedStepper(SIM_DT, MAX_STEPS_PER_FRAME);
  let ticks = 0, minA = Infinity, maxA = -Infinity;
  const frames = Math.round(hz * seconds);
  for (let i = 0; i < frames; i++) {
    const n = s.advance(1 / hz);
    expect(n).toBeGreaterThanOrEqual(0);
    expect(n).toBeLessThanOrEqual(MAX_STEPS_PER_FRAME);
    ticks += n;
    minA = Math.min(minA, s.alpha);
    maxA = Math.max(maxA, s.alpha);
  }
  return { ticks, minAlpha: minA, maxAlpha: maxA };
}

describe('FixedStepper', () => {
  it('gives 60 ticks per second at 72 Hz', () => {
    const r = run(72, 10);
    expect(Math.abs(r.ticks - 600)).toBeLessThanOrEqual(1);
    expect(r.minAlpha).toBeGreaterThanOrEqual(0);
    expect(r.maxAlpha).toBeLessThan(1);
  });
  it('gives 60 ticks per second at 90 Hz', () => {
    const r = run(90, 10);
    expect(Math.abs(r.ticks - 600)).toBeLessThanOrEqual(1);
    expect(r.maxAlpha).toBeLessThan(1);
  });
  it('72 Hz frames never produce more than 1 tick, and 6 frames give exactly 5', () => {
    const s = new FixedStepper(SIM_DT, 4);
    let t = 0;
    for (let i = 0; i < 6; i++) {
      const n = s.advance(1 / 72);
      expect(n).toBeLessThanOrEqual(1);
      t += n;
    }
    expect(t).toBe(5);
  });
  it('respects max steps and drops excess time', () => {
    const s = new FixedStepper(SIM_DT, 4);
    expect(s.advance(1.0)).toBe(4); // clamped to 0.25 s = 15 ticks, capped at 4
    expect(s.alpha).toBeGreaterThanOrEqual(0);
    expect(s.alpha).toBeLessThan(1);
    expect(s.advance(0)).toBe(0); // the dropped time is gone
  });
  it('ignores negative and NaN frame times, and reset() clears state', () => {
    const s = new FixedStepper(SIM_DT, 4);
    expect(s.advance(-1)).toBe(0);
    expect(s.advance(NaN)).toBe(0);
    s.advance(SIM_DT * 0.5);
    expect(s.alpha).toBeCloseTo(0.5, 6);
    s.reset();
    expect(s.alpha).toBe(0);
  });
});
