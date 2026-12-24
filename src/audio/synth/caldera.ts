// What DEEP CALDERA sounds like: the bed (rumble far below, bubbling lava, wind at the rim), its two machines (the lava fall and the
// pumps of level 2) and the hiss of a body that ends in the lava. Placement: src/audio/arenaSounds.ts. Tones fit whole cycles
// into the loop.
import type { Rng } from '../../core/rng';
import { BED_S, MACHINE_S } from './arena';
import { addNoise, biquad, biquadFn, crackle, envAD, envExp, expSweep, lfo, mapCurve, osc, pinkNoise, smoothRandom, whiteNoise } from './dsp';
import { addShaped, finish, jitter, loopOf, modes, noiseBP, noiseHP, noiseLP, renderWith } from './parts';

const TAU = 2 * Math.PI;

export function bedCaldera(sr: number, rng: Rng): Float32Array {
  return loopOf(sr, BED_S, 1.4, (o, n) => {
    // the mountain: a weight that never rests, two lows that beat once in four seconds
    const drift = smoothRandom(n, sr, 0.35, rng);
    addShaped(o, biquad(pinkNoise(n, rng), 'lowpass', sr, 130, 0.8), 3.0, mapCurve(drift, 0.7, 0.3));
    osc(o, sr, 'sine', 41, lfo(n, sr, 0.125, 0.4, 0.14));
    osc(o, sr, 'sine', 41.25, 0.2);
    osc(o, sr, 'sine', 61.5, lfo(n, sr, 0.25, 0.14, 0.08, 1.7));
    // lava: slow heavy bubbles, each one a rising tone that bursts
    for (let i = 0; i < 30; i++) {
      const at = rng.range(0.05, BED_S + 0.8), f = rng.range(58, 150), a = rng.range(0.1, 0.42);
      osc(o, sr, 'sine', (t) => f * (1 + 1.3 * Math.min(1, t / 0.14)), (t) => a * envAD(t, 0.03, 0.055), { start: at, dur: 0.34 });
    }
    // wind over the rim, high above and narrow
    const gust = smoothRandom(n, sr, 0.22, rng), wind = pinkNoise(n, rng);
    biquadFn(wind, 'bandpass', sr, (t) => 640 * Math.pow(2, 0.9 * gust[Math.min(n - 1, Math.round(t * sr))]!), 1.8);
    addShaped(o, wind, 1.25, mapCurve(gust, 0.42, 0.42));
    // cooling crust: single dry cracks
    for (const at of [0.9, 2.7, 3.1, 5.4, 6.8]) modes(o, sr, [[rng.range(700, 1300), 0.012, 1], [rng.range(1700, 2600), 0.007, 0.5]], rng.range(0.1, 0.2), at);
    biquad(o, 'lowpass', sr, 4200, 0.7);
  });
}

/** Lava fall: a thick stream (no hiss of water), slaps where it meets the lake. */
export function lavaFall(sr: number, rng: Rng): Float32Array {
  return loopOf(sr, MACHINE_S, 0.8, (o, n) => {
    addShaped(o, noiseBP(n, rng, sr, 210, 0.6), 2.0, mapCurve(smoothRandom(n, sr, 2.2, rng), 0.7, 0.3));
    addShaped(o, noiseBP(n, rng, sr, 720, 0.7), 0.42, mapCurve(smoothRandom(n, sr, 5, rng), 0.5, 0.5));
    for (let i = 0; i < 34; i++) {
      const at = rng.range(0, 4.6), f = rng.range(75, 190), a = rng.range(0.2, 0.6);
      osc(o, sr, 'sine', (t) => f * (1 + 0.8 * Math.min(1, t / 0.07)), (t) => a * envAD(t, 0.008, 0.04), { start: at, dur: 0.22 });
    }
    addNoise(o, sr, biquad(crackle(sr, n, rng, 14, () => 0.7), 'bandpass', sr, 1200, 0.9), 0.4);
    biquad(o, 'lowpass', sr, 1700, 0.7);
  });
}

/** Pump: two strokes a second, a valve behind each, the motor at 75 Hz. */
export function pump(sr: number, rng: Rng): Float32Array {
  return loopOf(sr, MACHINE_S, 0.6, (o, n) => {
    osc(o, sr, 'triangle', 75, 0.26);
    osc(o, sr, 'sine', 150, 0.14);
    osc(o, sr, 'sine', 300.5, lfo(n, sr, 0.5, 0.05, 0.02));
    const flow = noiseBP(n, rng, sr, 520, 0.8);
    addNoise(o, sr, flow, (t) => 0.55 * (0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(t * TAU * 2 - 0.9), 2)));
    for (let i = 0; i < 10; i++) {
      modes(o, sr, [[86, 0.07, 1], [172, 0.045, 0.5], [391, 0.02, 0.2]], 0.62, i * 0.5 + 0.02);
      modes(o, sr, [[940, 0.014, 0.6], [2130, 0.009, 0.35]], 0.22, i * 0.5 + 0.27);
    }
    biquad(o, 'lowpass', sr, 3000, 0.7);
  });
}

/** A body in the lava: a heavy gulp, then steam that dies away. */
export const LAVA_DEATH_S = 1.25;
export function lavaDeath(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.08);
  return finish(renderWith(LAVA_DEATH_S, sr, (o, n) => {
    osc(o, sr, 'sine', (t) => expSweep(t, 170 * j, 52, 0.12), (t) => 1.1 * envAD(t, 0.006, 0.11), { dur: 0.6 });
    osc(o, sr, 'sine', (t) => 88 * j * (1 + 1.2 * Math.min(1, t / 0.12)), (t) => 0.6 * envAD(t, 0.02, 0.06), { start: 0.16, dur: 0.4 });
    addNoise(o, sr, noiseLP(n, rng, sr, 420), (t) => 1.2 * envExp(t, 0.09));
    const steam = whiteNoise(n, rng);
    biquadFn(steam, 'bandpass', sr, (t) => (3600 - 1700 * Math.min(1, t / 0.9)) * j, 0.7);
    addNoise(o, sr, steam, (t) => 0.95 * envAD(t, 0.035, 0.27));
    addNoise(o, sr, noiseHP(n, rng, sr, 3400), (t) => 0.22 * envAD(t, 0.02, 0.16));
    addNoise(o, sr, biquad(crackle(sr, n, rng, 55, (t) => envExp(t, 0.4)), 'bandpass', sr, 1500, 0.8), 0.55);
  }), sr);
}
