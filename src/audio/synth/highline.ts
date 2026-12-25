// What HIGHLINE sounds like: the bed (wind through bare steel, the city far below), the hoist, a balloon that bursts and the chime
// of a checkpoint. How loud the wind is depends on the height (Ambience.setLevel). Tones fit whole cycles into the loop.
import type { Rng } from '../../core/rng';
import { BED_S } from './arena';
import { addNoise, biquad, biquadFn, echo, envAD, envExp, lfo, mapCurve, osc, pinkNoise, smoothRandom } from './dsp';
import { addShaped, bell, click, finish, loopOf, modes, noiseBP, noiseLP, renderWith } from './parts';

/** As long as the ride up (maps/highline.ts). */
export const HOIST_S = 7.3;

export function bedHighline(sr: number, rng: Rng): Float32Array {
  return loopOf(sr, BED_S, 1.4, (o, n) => {
    // the city: one soft roar without any single car in it
    addShaped(o, biquad(pinkNoise(n, rng), 'lowpass', sr, 210, 0.7), 1.25, lfo(n, sr, 0.125, 0.6, 0.15));
    // wind: a broad gust and a narrow whistle at the edges of the beams, which move together
    const gust = smoothRandom(n, sr, 0.3, rng), at = (t: number): number => gust[Math.min(n - 1, Math.round(t * sr))]!;
    addShaped(o, biquadFn(pinkNoise(n, rng), 'bandpass', sr, (t) => 430 * Math.pow(2, 1.0 * at(t)), 0.9), 2.3, mapCurve(gust, 0.5, 0.45));
    addShaped(o, biquadFn(pinkNoise(n, rng), 'bandpass', sr, (t) => 1500 * Math.pow(2, 0.7 * at(t)), 9), 1.5, mapCurve(gust, 0.22, 0.38));
    // a loose rope against a pole, and steel that works in the sun
    for (const [t, f] of [[1.3, 1480], [1.72, 1510], [2.3, 1475], [5.9, 1490], [6.5, 1505], [8.6, 1480]] as const) modes(o, sr, [[f, 0.07, 1], [f * 2.76, 0.03, 0.5]], 0.09, t);
    osc(o, sr, 'sine', 82.5, lfo(n, sr, 0.125, 0.07, 0.06, 2));
    biquad(o, 'lowpass', sr, 5200, 0.7);
  });
}

/** One ride of the hoist: brake off, rack and pinion, brake on. */
export function hoistRun(sr: number, rng: Rng): Float32Array {
  return finish(renderWith(HOIST_S, sr, (o, n) => {
    const run = (t: number): number => Math.min(1, Math.max(0, t - 0.15) / 0.7) * Math.min(1, Math.max(0, HOIST_S - 0.45 - t) / 0.5), rise = (t: number): number => 0.6 + 0.4 * run(t);
    osc(o, sr, 'saw', (t) => 74 * rise(t), (t) => 0.2 * run(t));
    osc(o, sr, 'square', (t) => 148.5 * rise(t), (t) => 0.09 * run(t));
    osc(o, sr, 'sine', (t) => 37 * rise(t), (t) => 0.35 * run(t));
    const teeth = noiseBP(n, rng, sr, 1900, 1.4);
    addNoise(o, sr, teeth, (t) => 0.32 * run(t) * (0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(2 * Math.PI * 17 * t), 3)));
    biquad(o, 'lowpass', sr, 2600, 0.8);
    for (const t of [0.04, HOIST_S - 0.4]) {
      modes(o, sr, [[122, 0.12, 1], [317, 0.07, 0.6], [905, 0.03, 0.35]], 0.75, t);
      click(o, sr, rng, 2400, 0.012, 0.4, t);
    }
  }), sr, 30);
}

export function balloonPop(sr: number, rng: Rng, v: number): Float32Array {
  return finish(renderWith(0.34, sr, (o, n) => {
    addNoise(o, sr, noiseBP(n, rng, sr, 1500 + 260 * v, 0.6), (t) => 1.6 * envAD(t, 0.0006, 0.016));
    addNoise(o, sr, noiseLP(n, rng, sr, 520), (t) => 0.9 * envAD(t, 0.001, 0.04));
    osc(o, sr, 'sine', (t) => 260 * envExp(t, 0.05) + 90, (t) => 0.7 * envAD(t, 0.001, 0.045));
    echo(o, sr, 0.11, 0.25, 0.22); // the tower gives it back
  }), sr, 12);
}

/** Two rising bells: short enough to stay out of the way of the next jump. */
export function checkpointChime(sr: number): Float32Array {
  return finish(renderWith(0.75, sr, (o) => {
    bell(o, sr, 784, 0, 0.16, 0.7);
    bell(o, sr, 1174.7, 0.09, 0.24, 0.85);
    echo(o, sr, 0.13, 0.3, 0.25);
  }), sr, 30);
}
