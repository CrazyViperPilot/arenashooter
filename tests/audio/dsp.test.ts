import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import {
  adsr, alloc, bitCrush, biquad, biquadSweep, dbToLin, drive, echo, envAD, envExp, expSweep, fadeOut, fm, isFiniteBuffer,
  lowpass1, highpass1, makeLoop, mixInto, normalize, osc, peak, pinkNoise, reverb, rms, samples, whiteNoise, crackle,
} from '../../src/audio/synth/dsp';

const SR = 44100;

describe('dsp: basics', () => {
  it('samples/alloc lengths', () => {
    expect(samples(SR, 1)).toBe(44100);
    expect(alloc(SR, 0.5).length).toBe(22050);
    expect(samples(SR, 0)).toBe(1);
  });

  it('peak / rms / normalize', () => {
    const b = new Float32Array([0, 0.5, -0.25, 0.1]);
    expect(peak(b)).toBeCloseTo(0.5);
    normalize(b, -6);
    expect(peak(b)).toBeCloseTo(dbToLin(-6), 5);
    const silent = new Float32Array(10);
    normalize(silent);
    expect(peak(silent)).toBe(0);
    expect(rms(new Float32Array([1, -1, 1, -1]))).toBeCloseTo(1);
  });

  it('envelopes behave', () => {
    expect(envExp(0, 0.1)).toBe(1);
    expect(envExp(0.1, 0.1)).toBeCloseTo(Math.exp(-1));
    expect(envExp(-1, 0.1)).toBe(0);
    expect(envAD(0.005, 0.01, 0.1)).toBeCloseTo(0.5);
    expect(envAD(0.01, 0.01, 0.1)).toBeCloseTo(1);
    expect(adsr(0, 0.1, 0.1, 0.5, 0.2, 1)).toBe(0);
    expect(adsr(0.5, 0.1, 0.1, 0.5, 0.2, 1)).toBe(0.5);
    expect(adsr(1.2, 0.1, 0.1, 0.5, 0.2, 1)).toBeCloseTo(0);
    expect(adsr(2, 0.1, 0.1, 0.5, 0.2, 1)).toBe(0);
    expect(expSweep(0, 1000, 100, 1)).toBeCloseTo(1000);
    expect(expSweep(1, 1000, 100, 1)).toBeCloseTo(100);
    expect(expSweep(5, 1000, 100, 1)).toBeCloseTo(100);
  });
});

describe('dsp: oscillators and noise', () => {
  it('sine has the right frequency (zero crossings) and amplitude', () => {
    const b = alloc(SR, 1);
    osc(b, SR, 'sine', 441, 0.5);
    expect(peak(b)).toBeGreaterThan(0.49);
    expect(peak(b)).toBeLessThanOrEqual(0.5001);
    let crossings = 0;
    for (let i = 1; i < b.length; i++) if (b[i - 1]! < 0 && b[i]! >= 0) crossings++;
    expect(Math.abs(crossings - 441)).toBeLessThanOrEqual(1);
  });

  it('saw / square / triangle stay finite and bounded', () => {
    for (const shape of ['saw', 'square', 'triangle'] as const) {
      const b = alloc(SR, 0.2);
      osc(b, SR, shape, (t) => 100 + 4000 * t, 1);
      expect(isFiniteBuffer(b)).toBe(true);
      expect(peak(b)).toBeLessThan(1.3);
      expect(peak(b)).toBeGreaterThan(0.5);
    }
  });

  it('osc respects start/dur and adds', () => {
    const b = alloc(SR, 0.1);
    osc(b, SR, 'sine', 1000, 1, { start: 0.05, dur: 0.02 });
    expect(b[100]).toBe(0);
    expect(peak(b.subarray(Math.round(0.05 * SR), Math.round(0.07 * SR)))).toBeGreaterThan(0.5);
    expect(b[Math.round(0.08 * SR)]).toBe(0);
  });

  it('fm is finite', () => {
    const b = alloc(SR, 0.1);
    fm(b, SR, 300, 1.5, (t) => 5 * envExp(t, 0.05), 1);
    expect(isFiniteBuffer(b)).toBe(true);
    expect(peak(b)).toBeLessThanOrEqual(1.0001);
  });

  it('noise is deterministic per seed, bounded and roughly zero mean', () => {
    const a = whiteNoise(10000, new Rng(5));
    const b = whiteNoise(10000, new Rng(5));
    const c = whiteNoise(10000, new Rng(6));
    expect(Array.from(a)).toEqual(Array.from(b));
    expect(Array.from(a)).not.toEqual(Array.from(c));
    expect(peak(a)).toBeLessThanOrEqual(1);
    let mean = 0;
    for (const x of a) mean += x;
    expect(Math.abs(mean / a.length)).toBeLessThan(0.03);
    const p = pinkNoise(20000, new Rng(1));
    expect(isFiniteBuffer(p)).toBe(true);
    expect(peak(p)).toBeLessThan(2);
    expect(isFiniteBuffer(crackle(SR, 5000, new Rng(1), 500, () => 1))).toBe(true);
  });
});

describe('dsp: filters and effects', () => {
  const noise = (): Float32Array => whiteNoise(20000, new Rng(11));

  it('lowpass attenuates highs, highpass attenuates lows', () => {
    const lp = biquad(noise(), 'lowpass', SR, 500, 0.707);
    const low = alloc(SR, 0.2);
    osc(low, SR, 'sine', 100, 1);
    const hp = biquad(low, 'highpass', SR, 5000, 0.707);
    expect(rms(lp)).toBeLessThan(rms(noise()) * 0.5);
    expect(rms(hp)).toBeLessThan(0.02);
    expect(isFiniteBuffer(lp) && isFiniteBuffer(hp)).toBe(true);
  });

  it('every biquad kind is stable (finite, bounded) at extreme settings', () => {
    for (const kind of ['lowpass', 'highpass', 'bandpass', 'notch', 'peaking', 'lowshelf', 'highshelf'] as const) {
      for (const f of [5, 80, 1000, 15000, 40000]) {
        for (const q of [0.1, 0.707, 8, 40]) {
          const b = biquad(noise(), kind, SR, f, q, 6);
          expect(isFiniteBuffer(b)).toBe(true);
          expect(peak(b)).toBeLessThan(500);
        }
      }
    }
  });

  it('sweeping bandpass is finite and moves energy', () => {
    const b = biquadSweep(noise(), 'bandpass', SR, 200, 8000, 0.4, 2);
    expect(isFiniteBuffer(b)).toBe(true);
    expect(rms(b)).toBeGreaterThan(0.001);
  });

  it('one-pole filters', () => {
    const dc = new Float32Array(2000).fill(1);
    highpass1(dc, SR, 100);
    expect(Math.abs(dc[1999]!)).toBeLessThan(0.01);
    const lp = lowpass1(noise(), SR, 200);
    expect(rms(lp)).toBeLessThan(0.2);
  });

  it('drive / bitCrush / echo / reverb are finite; reverb adds a tail', () => {
    const imp = new Float32Array(SR);
    imp[0] = 1;
    expect(peak(drive(noise(), 3))).toBeLessThanOrEqual(1.0001);
    expect(isFiniteBuffer(bitCrush(noise(), 4, 3))).toBe(true);
    expect(isFiniteBuffer(echo(noise(), SR, 0.1, 0.5, 0.4))).toBe(true);
    reverb(imp, SR, 0.8, 1, 1);
    expect(isFiniteBuffer(imp)).toBe(true);
    expect(peak(imp.subarray(5000, 20000))).toBeGreaterThan(0.001);
    expect(peak(imp.subarray(40000))).toBeLessThan(peak(imp.subarray(5000, 20000)));
  });

  it('mixInto / fadeOut / makeLoop', () => {
    const d = new Float32Array(10);
    mixInto(d, new Float32Array([1, 1, 1]), 0.5, 8);
    expect(Array.from(d.subarray(8))).toEqual([0.5, 0.5]);
    const b = new Float32Array(100).fill(1);
    fadeOut(b, 20);
    expect(b[99]).toBeCloseTo(0, 1);
    expect(b[0]).toBe(1);
    // loop: continuity at the seam
    const t = alloc(1000, 1.2);
    osc(t, 1000, 'sine', 5, 1); // 5 Hz → 5 cycles per second
    const loop = makeLoop(t, 200);
    expect(loop.length).toBe(1000);
    expect(Math.abs(loop[999]! - loop[0]!)).toBeLessThan(0.1);
  });
});
