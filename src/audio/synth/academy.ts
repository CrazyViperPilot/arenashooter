// What SPELLWICK HALL sounds like: the bed (night air in a great stone hall, hundreds of small flames, glass that sings now and then), the
// cauldrons and the fireplaces, and between them an owl, a bell across the court and a stray charm. Placement: src/audio/arenaSounds.ts.
// Tones fit whole cycles into the loop. All motifs are single tones or plain fifths, no melody.
import type { Rng } from '../../core/rng';
import { BED_S, MACHINE_S } from './arena';
import { addNoise, biquad, biquadFn, crackle, envAD, lfo, mapCurve, osc, pinkNoise, reverb, smoothRandom } from './dsp';
import { addShaped, bell, finish, jitter, loopOf, modes, noiseBP, noiseLP, renderWith } from './parts';

export function bedAcademy(sr: number, rng: Rng): Float32Array {
  return loopOf(sr, BED_S, 1.4, (o, n) => {
    const slow = smoothRandom(n, sr, 0.22, rng), gust = smoothRandom(n, sr, 0.5, rng), at = (c: Float32Array, t: number): number => c[Math.min(n - 1, Math.round(t * sr))]!;
    // night air over open walls, and the draught that it pulls through the arches
    const low = pinkNoise(n, rng), draught = pinkNoise(n, rng);
    biquadFn(low, 'bandpass', sr, (t) => 190 * Math.pow(2, 0.5 * at(slow, t)), 0.8);
    addShaped(o, low, 2.2, mapCurve(slow, 0.6, 0.3));
    biquadFn(draught, 'bandpass', sr, (t) => 430 * Math.pow(2, 0.6 * at(gust, t)), 3.4);
    addShaped(o, draught, 0.75, mapCurve(gust, 0.32, 0.36));
    // the room itself: a hollow fifth, hardly there
    osc(o, sr, 'sine', 110, lfo(n, sr, 0.125, 0.07, 0.03));
    osc(o, sr, 'sine', 165, lfo(n, sr, 0.25, 0.035, 0.02, 1.3));
    // flames: a soft flutter
    addShaped(o, noiseLP(n, rng, sr, 900), 0.12, mapCurve(smoothRandom(n, sr, 7, rng), 0.5, 0.45));
    // glass on the rim of hearing
    for (const [hz, phase, a] of [[1320, 0.4, 0.016], [1980, 2.6, 0.011], [2640, 4.4, 0.007]] as const) {
      const swell = lfo(n, sr, 0.125, 0.5, 0.5, phase);
      for (let i = 0; i < n; i++) swell[i] = a * swell[i]! ** 4;
      osc(o, sr, 'sine', hz, swell);
    }
    biquad(o, 'lowpass', sr, 5200, 0.7);
  });
}

/** Thick brew on a low fire: slow round bubbles over a rolling simmer. */
export function cauldron(sr: number, rng: Rng): Float32Array {
  return loopOf(sr, MACHINE_S, 0.6, (o, n) => {
    addShaped(o, noiseLP(n, rng, sr, 210), 0.9, mapCurve(smoothRandom(n, sr, 1.8, rng), 0.7, 0.25));
    addShaped(o, noiseBP(n, rng, sr, 760, 0.8), 0.13, mapCurve(smoothRandom(n, sr, 4, rng), 0.55, 0.4));
    for (let i = 0; i < 34; i++) {
      const f = 95 + 230 * rng.float() ** 1.6, start = rng.float() * MACHINE_S, tau = 0.03 + 0.05 * rng.float(), a = 0.16 + 0.3 * rng.float();
      osc(o, sr, 'sine', (t) => f * (1 + 5 * t), (t) => a * envAD(t, 0.012, tau), { start, dur: 0.26 });
    }
  });
}

/** Logs in a great fireplace: draught in the flue, snapping resin. */
export function hearth(sr: number, rng: Rng): Float32Array {
  return loopOf(sr, MACHINE_S, 0.6, (o, n) => {
    addShaped(o, noiseLP(n, rng, sr, 320), 1.0, mapCurve(smoothRandom(n, sr, 3.5, rng), 0.62, 0.3));
    const snap = crackle(sr, n, rng, 26, () => 0.42);
    biquad(snap, 'bandpass', sr, 1900, 0.8);
    for (let i = 0; i < n; i++) o[i]! += snap[i]!;
    for (let i = 0; i < 7; i++) modes(o, sr, [[340 + 500 * rng.float(), 0.012, 1], [1500 + 900 * rng.float(), 0.006, 0.7]], 0.3 + 0.25 * rng.float(), rng.float() * (MACHINE_S - 0.2));
  });
}

/** An owl on the battlements: one long call, two short ones; the court answers softly. */
export const OWL_S = 2.8;
export function owl(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.08);
  return finish(renderWith(OWL_S, sr, (o, n) => {
    const breath = noiseBP(n, rng, sr, 420 * j, 5);
    for (const [at, dur, a] of [[0, 0.62, 1], [0.98, 0.2, 0.7], [1.26, 0.5, 0.9], [1.62, 0.5, 0.2]] as const) {
      const env = (t: number): number => a * Math.min(1, t / 0.07) * Math.max(0, 1 - t / dur) ** 0.6;
      const hz = (t: number): number => 392 * j * (1 + 0.045 * Math.sin(Math.PI * Math.min(1, t / dur)) + 0.006 * Math.sin(t * 38));
      osc(o, sr, 'sine', hz, (t) => 0.7 * env(t), { start: at, dur });
      osc(o, sr, 'sine', (t) => hz(t) * 2, (t) => 0.09 * env(t), { start: at, dur });
      addNoise(o, sr, breath, (t) => 0.3 * env(t), at, dur);
    }
  }), sr);
}

/** The clock tower strikes once: a deep bell, far away. */
export const TOWER_BELL_S = 5;
export function towerBell(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.02), f = 98 * j;
  return finish(renderWith(TOWER_BELL_S, sr, (o) => {
    modes(o, sr, [[f, 1.9, 0.7], [f * 2, 1.5, 1], [f * 2.4, 1.1, 0.55], [f * 3, 0.8, 0.4], [f * 4.02, 0.55, 0.36], [f * 5.4, 0.3, 0.22], [f * 8.1, 0.12, 0.14]], 0.55);
    biquad(o, 'lowpass', sr, 1500, 0.7);
  }), sr, 200);
}

/** A charm gone astray: a handful of glass sparks that climb and scatter. */
export const CHARM_S = 2.2;
export function charm(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.06);
  const dry = renderWith(CHARM_S, sr, (o, n) => {
    let t = 0;
    for (let i = 0; i < 11; i++) {
      bell(o, sr, j * (1100 + 210 * i + 260 * rng.float()), t, 0.16 + 0.1 * rng.float(), 0.3 * Math.pow(0.92, i));
      t += 0.05 + 0.07 * rng.float();
    }
    addNoise(o, sr, noiseBP(n, rng, sr, 3400, 1.2), (q) => 0.14 * envAD(q, 0.5, 0.35));
  });
  return finish(reverb(dry, sr, 0.9, 0.3), sr, 120);
}
