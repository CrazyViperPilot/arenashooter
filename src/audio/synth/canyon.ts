// What CONDOR CANYON sounds like: the bed (a wide warm wind that runs along the walls, insects in the heat, water far below), the rapids
// under the arch and the fall in the north, and between them the call of a bird that the walls answer. Placement: src/audio/arenaSounds.ts.
// Tones fit whole cycles into the loop.
import type { Rng } from '../../core/rng';
import { BED_S, MACHINE_S } from './arena';
import { addNoise, biquad, biquadFn, envAD, lfo, mapCurve, osc, pinkNoise, smoothRandom } from './dsp';
import { addShaped, finish, jitter, loopOf, modes, noiseBP, noiseHP, noiseLP, renderWith } from './parts';

export function bedCanyon(sr: number, rng: Rng): Float32Array {
  return loopOf(sr, BED_S, 1.4, (o, n) => {
    const slow = smoothRandom(n, sr, 0.25, rng), gust = smoothRandom(n, sr, 0.6, rng), at = (c: Float32Array, t: number): number => c[Math.min(n - 1, Math.round(t * sr))]!;
    // wind along the walls: a broad low one, and a gust that whistles at the arch
    const low = pinkNoise(n, rng), high = pinkNoise(n, rng);
    biquadFn(low, 'bandpass', sr, (t) => 210 * Math.pow(2, 0.6 * at(slow, t)), 0.8);
    addShaped(o, low, 2.4, mapCurve(slow, 0.6, 0.35));
    biquadFn(high, 'bandpass', sr, (t) => 560 * Math.pow(2, 0.5 * at(gust, t)), 4.2);
    addShaped(o, high, 0.9, mapCurve(gust, 0.3, 0.4));
    // the river, everywhere and far away
    addShaped(o, noiseBP(n, rng, sr, 1300, 0.7), 0.16, mapCurve(slow, 0.7, 0.2, 900));
    // cicadas: two choirs that swell in turn
    for (const [hz, rate, phase, a] of [[4200, 24, 0, 0.034], [4850, 19, 2.4, 0.026]] as const) {
      const choir = noiseBP(n, rng, sr, hz, 9), swell = lfo(n, sr, 0.125, 0.5, 0.45, phase), beat = lfo(n, sr, rate, 0.55, 0.45);
      for (let i = 0; i < n; i++) o[i]! += choir[i]! * swell[i]! * beat[i]! * a * 9;
    }
    biquad(o, 'lowpass', sr, 6400, 0.7);
  });
}

/** Rapids under the arch: a steady rush, gurgling hollows, spray. */
export function rapids(sr: number, rng: Rng): Float32Array {
  return loopOf(sr, MACHINE_S, 0.6, (o, n) => {
    addShaped(o, noiseBP(n, rng, sr, 620, 0.6), 0.8, mapCurve(smoothRandom(n, sr, 1.5, rng), 0.75, 0.2));
    addShaped(o, noiseHP(n, rng, sr, 2600), 0.16, mapCurve(smoothRandom(n, sr, 3, rng), 0.6, 0.35));
    // bubbles: short tones that rise
    for (let i = 0; i < 46; i++) {
      const f = 260 + 620 * rng.float(), start = rng.float() * MACHINE_S, tau = 0.018 + 0.03 * rng.float(), a = 0.1 + 0.16 * rng.float();
      osc(o, sr, 'sine', (t) => f * (1 + 2.2 * t), (t) => a * envAD(t, 0.006, tau), { start, dur: 0.18 });
    }
  });
}

/** The fall: deep thunder of the pool, a bright veil above it. */
export function waterfall(sr: number, rng: Rng): Float32Array {
  return loopOf(sr, MACHINE_S, 0.6, (o, n) => {
    addShaped(o, noiseLP(n, rng, sr, 260), 1.1, mapCurve(smoothRandom(n, sr, 2.2, rng), 0.75, 0.22));
    addShaped(o, noiseBP(n, rng, sr, 900, 0.5), 0.62, mapCurve(smoothRandom(n, sr, 1.1, rng), 0.8, 0.14));
    addShaped(o, noiseHP(n, rng, sr, 3000), 0.22, mapCurve(smoothRandom(n, sr, 2.8, rng), 0.7, 0.22));
  });
}

/** A bird of prey, high up: one hoarse falling cry; the far wall answers twice. */
export const CRY_S = 2.6;
export function cry(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.1);
  return finish(renderWith(CRY_S, sr, (o, n) => {
    const breath = noiseBP(n, rng, sr, 2500 * j, 3);
    for (const [at, a] of [[0, 1], [0.62, 0.26], [1.18, 0.1]] as const) {
      const hz = (t: number): number => j * (1500 + 1050 * Math.min(1, t / 0.07)) * Math.pow(0.62, Math.max(0, t - 0.07) / 0.6);
      const env = (t: number): number => a * Math.min(1, t / 0.04) * Math.max(0, 1 - t / 0.72) ** 0.8;
      osc(o, sr, 'triangle', (t) => hz(t) * (1 + 0.012 * Math.sin(t * 190)), (t) => 0.55 * env(t), { start: at, dur: 0.72 });
      osc(o, sr, 'sine', (t) => hz(t) * 2.01, (t) => 0.16 * env(t), { start: at, dur: 0.72 });
      addNoise(o, sr, breath, (t) => 0.3 * env(t), at, 0.72);
    }
  }), sr);
}

/** A stone that comes loose and skips down the wall into the gorge. */
export const ROCKFALL_S = 2.2;
export function rockfall(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.12);
  return finish(renderWith(ROCKFALL_S, sr, (o, n) => {
    let t = 0;
    for (let i = 0; i < 9; i++) {
      const a = Math.pow(0.8, i) * (0.7 + 0.5 * rng.float()), f = (420 + 520 * rng.float()) * j;
      modes(o, sr, [[f, 0.02, 1], [f * 2.3, 0.011, 0.6], [f * 4.1, 0.006, 0.35]], 0.7 * a, t);
      modes(o, sr, [[118 * j, 0.05, 1]], 0.45 * a, t);
      t += 0.09 + 0.2 * rng.float();
    }
    addNoise(o, sr, noiseBP(n, rng, sr, 1500 * j, 0.8), (q) => 0.16 * envAD(q, 0.25, 0.5));
  }), sr);
}
