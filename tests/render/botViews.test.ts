import { describe, expect, it } from 'vitest';
import {
  STRIDE_LENGTH, advancePhase, bobHeight, botPartTriangles, legDirection, smoothFactor, swingAmplitude, type LegDir,
} from '../../src/render/BotViews';

describe('bot animation math', () => {
  it('phase advances one cycle per stride length and wraps', () => {
    const p = advancePhase(0, STRIDE_LENGTH, 0.5);
    expect(p).toBeCloseTo(Math.PI, 5);
    const w = advancePhase(6, 4, 1);
    expect(w).toBeGreaterThanOrEqual(0);
    expect(w).toBeLessThan(Math.PI * 2);
    expect(advancePhase(1, 0, 1)).toBe(1);
  });
  it('swing amplitude is 0 when idle and saturates', () => {
    expect(swingAmplitude(0)).toBe(0);
    expect(swingAmplitude(100)).toBeCloseTo(swingAmplitude(4));
    expect(swingAmplitude(2)).toBeGreaterThan(0);
    expect(bobHeight(1, 0)).toBe(0);
  });
  it('leg direction: forward, backward, strafe, idle', () => {
    const o: LegDir = { rel: 0, dir: 1 };
    legDirection(0, 0, -5, o); // yaw 0 faces -Z, moving -Z = forward
    expect(o.rel).toBeCloseTo(0); expect(o.dir).toBe(1);
    legDirection(0, 0, 5, o); // backward
    expect(Math.abs(o.rel)).toBeLessThan(1e-6); expect(o.dir).toBe(-1);
    legDirection(0, 5, 0, o); // strafe: 90 deg
    expect(Math.abs(o.rel)).toBeCloseTo(Math.PI / 2, 5);
    legDirection(0, 0.01, 0.01, o);
    expect(o.rel).toBe(0); expect(o.dir).toBe(1);
  });
  it('smooth factor in [0,1) and budget holds', () => {
    expect(smoothFactor(30, 0)).toBe(0);
    expect(smoothFactor(30, 1)).toBeLessThan(1);
    expect(botPartTriangles()).toBeLessThanOrEqual(1500 - 600);
  });
});
