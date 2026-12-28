// What FROST MERIDIAN sounds like: the bed (storm around the summit, air in the open dome, a far bell of ice), its machine (the
// clockwork that turns the telescope) and the ice that works in the crevasse. Placement: src/audio/arenaSounds.ts. Tones fit whole
// cycles into the loop.
import type { Rng } from '../../core/rng';
import { BED_S, MACHINE_S } from './arena';
import { addNoise, biquad, biquadFn, envAD, envExp, expSweep, lfo, mapCurve, osc, pinkNoise, smoothRandom } from './dsp';
import { addShaped, finish, jitter, loopOf, modes, noiseBP, noiseHP, renderWith } from './parts';

export function bedMeridian(sr: number, rng: Rng): Float32Array {
  return loopOf(sr, BED_S, 1.4, (o, n) => {
    // storm: two winds of different height that take turns
    const slow = smoothRandom(n, sr, 0.3, rng), fast = smoothRandom(n, sr, 0.7, rng), at = (c: Float32Array, t: number): number => c[Math.min(n - 1, Math.round(t * sr))]!;
    const low = pinkNoise(n, rng), high = pinkNoise(n, rng);
    biquadFn(low, 'bandpass', sr, (t) => 260 * Math.pow(2, 0.8 * at(slow, t)), 1.1);
    addShaped(o, low, 2.5, mapCurve(slow, 0.6, 0.4));
    biquadFn(high, 'bandpass', sr, (t) => 920 * Math.pow(2, 0.7 * at(fast, t)), 3.2);
    addShaped(o, high, 1.5, mapCurve(fast, 0.4, 0.45));
    // the open dome hums like a bottle
    osc(o, sr, 'sine', 73.5, lfo(n, sr, 0.125, 0.2, 0.12));
    osc(o, sr, 'sine', 110.25, lfo(n, sr, 0.25, 0.09, 0.06, 1.1));
    // dry snow that drifts over stone
    addShaped(o, noiseHP(n, rng, sr, 3200), 0.1, mapCurve(fast, 0.35, 0.6));
    // frozen wire: thin high tones, far away
    for (const [t, f] of [[1.1, 1318], [3.9, 1760], [6.3, 1175]] as const) modes(o, sr, [[f, 0.5, 1], [f * 2.01, 0.22, 0.3]], 0.045, t);
    biquad(o, 'lowpass', sr, 5200, 0.7);
  });
}

/** Clockwork of the telescope: two ticks a second, a wheel that runs, the governor's soft whirr. */
export function clockwork(sr: number, rng: Rng): Float32Array {
  return loopOf(sr, MACHINE_S, 0.6, (o, n) => {
    osc(o, sr, 'triangle', 98, lfo(n, sr, 0.5, 0.16, 0.05));
    osc(o, sr, 'sine', 196, 0.08);
    const whirr = noiseBP(n, rng, sr, 1150, 2.2);
    addShaped(o, whirr, 0.4, mapCurve(smoothRandom(n, sr, 2, rng), 0.6, 0.35));
    for (let i = 0; i < 10; i++) {
      const tock = i % 2 === 1;
      modes(o, sr, [[tock ? 640 : 820, 0.035, 1], [tock ? 1510 : 1930, 0.018, 0.6], [3400, 0.006, 0.4]], 0.5, i * 0.5 + 0.03);
      modes(o, sr, [[142, 0.06, 1]], 0.35, i * 0.5 + 0.04);
    }
    biquad(o, 'lowpass', sr, 4200, 0.7);
  });
}

/** Ice under load: a dull crack that runs away as a falling chirp, then an echo in the crevasse. */
export const ICE_CRACK_S = 2.2;
export function iceCrack(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.12);
  return finish(renderWith(ICE_CRACK_S, sr, (o, n) => {
    for (const [at, a] of [[0, 1], [0.21, 0.4], [0.47, 0.2]] as const) {
      osc(o, sr, 'sine', (t) => expSweep(t, 2300 * j, 170 * j, 0.09), (t) => a * envAD(t, 0.002, 0.075), { start: at, dur: 0.5 });
      osc(o, sr, 'sine', (t) => expSweep(t, 210 * j, 64, 0.1), (t) => 1.1 * a * envAD(t, 0.004, 0.16), { start: at, dur: 0.9 });
    }
    addNoise(o, sr, noiseBP(n, rng, sr, 1900 * j, 0.9), (t) => 0.7 * envExp(t, 0.035));
    addNoise(o, sr, noiseBP(n, rng, sr, 420, 0.8), (t) => 0.4 * envAD(t, 0.12, 0.5));
  }), sr);
}
