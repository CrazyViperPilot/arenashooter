// What the first three arenas sound like: one quiet bed each (ambience_*), machines that stand somewhere in the hall
// (arena_* loops) and single events between them. Placement and timing: src/audio/arenaSounds.ts. Rendered at 16 kHz, a
// background needs no more, and it leaves the top octave to shots and hits. Tones fit whole cycles into the loop.
import type { Rng } from '../../core/rng';
import { addNoise, adsr, biquad, biquadFn, crackle, drive, echo, envAD, envExp, expSweep, fm, lfo, mapCurve, osc, pinkNoise, reverb, smoothRandom, whiteNoise } from './dsp';
import { addShaped, click, finish, jitter, loopOf, modes, noiseBP, noiseHP, noiseLP, renderWith } from './parts';

export const BED_S = 8;
export const MACHINE_S = 4;
export const ARENA_SR = 16000;
const TAU = 2 * Math.PI;

// ---- beds ---------------------------------------------------------------------------------------------------------------

/** SLAGWORKS: weight of a large hall, conveyor pulse far below, hot air. */
export function bedFoundry(sr: number, rng: Rng): Float32Array {
  return loopOf(sr, BED_S, 1.2, (o, n) => {
    const drift = smoothRandom(n, sr, 0.3, rng);
    const low = biquad(pinkNoise(n, rng), 'lowpass', sr, 190, 0.8);
    addShaped(o, low, 2.6, mapCurve(drift, 0.75, 0.25));
    const hall = biquad(pinkNoise(n, rng), 'bandpass', sr, 480, 0.5);
    addShaped(o, hall, 0.7, mapCurve(drift, 0.6, 0.4, Math.round(n / 2)));
    osc(o, sr, 'triangle', 49, lfo(n, sr, 0.25, 0.34, 0.12));
    osc(o, sr, 'sine', 98.125, lfo(n, sr, 0.375, 0.18, 0.08, 1.2));
    osc(o, sr, 'sine', 146.5, lfo(n, sr, 0.125, 0.07, 0.05, 2));
    // rollers of a conveyor on the other side of the wall
    for (let i = 0; i < 12; i++) modes(o, sr, [[88, 0.09, 1], [213, 0.05, 0.35]], 0.16 + 0.05 * (i % 3), 0.1 + i * 0.75);
    biquad(o, 'lowpass', sr, 2600, 0.7);
  });
}

/** CRYO REACTOR: controlled hum with a slow beat, filtered air, nothing rough. */
export function bedReactor(sr: number, rng: Rng): Float32Array {
  return loopOf(sr, BED_S, 1.2, (o, n) => {
    osc(o, sr, 'sine', 60, 0.42);
    osc(o, sr, 'sine', 120, lfo(n, sr, 0.25, 0.3, 0.1));
    osc(o, sr, 'sine', 120.375, 0.14);
    osc(o, sr, 'sine', 180, lfo(n, sr, 0.125, 0.12, 0.06, 1));
    osc(o, sr, 'sine', 300, lfo(n, sr, 0.375, 0.045, 0.03, 2));
    const air = biquad(pinkNoise(n, rng), 'bandpass', sr, 1500, 0.45);
    addShaped(o, air, 1.1, mapCurve(smoothRandom(n, sr, 0.2, rng), 0.6, 0.35));
    const duct = biquad(pinkNoise(n, rng), 'bandpass', sr, 310, 1.2);
    addShaped(o, duct, 1.0, mapCurve(smoothRandom(n, sr, 0.25, rng), 0.5, 0.4));
  });
}

/** VOID SPIRE: no air outside, only what the structure carries. Two low fifths that drift against each other. */
export function bedSpire(sr: number, rng: Rng): Float32Array {
  return loopOf(sr, BED_S, 1.4, (o, n) => {
    osc(o, sr, 'sine', 55, lfo(n, sr, 0.125, 0.42, 0.12));
    osc(o, sr, 'sine', 55.25, 0.24);
    osc(o, sr, 'sine', 82.5, lfo(n, sr, 0.25, 0.26, 0.12, 1.4));
    osc(o, sr, 'sine', 165, lfo(n, sr, 0.125, 0.09, 0.07, 2.6));
    const shine = lfo(n, sr, 0.125, 0.5, 0.5, 3.4), glint = lfo(n, sr, 0.25, 0.5, 0.5, 0.7);
    for (let i = 0; i < n; i++) { shine[i] = 0.05 * shine[i]! * shine[i]!; glint[i] = 0.028 * glint[i]! ** 3; }
    osc(o, sr, 'sine', (t) => 495 * (1 + 0.0015 * Math.sin(t * TAU * 0.5)), shine);
    osc(o, sr, 'sine', (t) => 742.5 * (1 + 0.0015 * Math.sin(t * TAU * 0.25)), glint);
    const hull = pinkNoise(n, rng), cut = smoothRandom(n, sr, 0.15, rng);
    biquadFn(hull, 'bandpass', sr, (t) => 260 * Math.pow(2, 0.9 * cut[Math.min(n - 1, Math.round(t * sr))]!), 0.9);
    addShaped(o, hull, 1.5, mapCurve(smoothRandom(n, sr, 0.25, rng), 0.5, 0.4));
  });
}

// ---- machines (loops) ---------------------------------------------------------------------------------------------------

/** Smelter: burner roar that breathes, the vessel hums at 73 Hz. */
export function furnace(sr: number, rng: Rng): Float32Array {
  return loopOf(sr, MACHINE_S, 0.8, (o, n) => {
    const roar = biquad(pinkNoise(n, rng), 'bandpass', sr, 240, 0.6);
    addShaped(o, roar, 2.6, mapCurve(smoothRandom(n, sr, 2.4, rng), 0.65, 0.35));
    const flame = noiseBP(n, rng, sr, 900, 0.6);
    addShaped(o, flame, 0.32, mapCurve(smoothRandom(n, sr, 6, rng), 0.55, 0.45));
    osc(o, sr, 'saw', 73, lfo(n, sr, 0.5, 0.16, 0.05));
    biquad(o, 'lowpass', sr, 1900, 0.7);
  });
}

/** Molten metal: slow bubbles and small splashes. */
export function slag(sr: number, rng: Rng): Float32Array {
  return loopOf(sr, MACHINE_S, 0.8, (o, n) => {
    for (let i = 0; i < 26; i++) {
      const at = rng.range(0, 4.5), f = rng.range(95, 260), a = rng.range(0.15, 0.6);
      osc(o, sr, 'sine', (t) => f * (1 + 1.1 * Math.min(1, t / 0.09)), (t) => a * envAD(t, 0.012, 0.035), { start: at, dur: 0.22 });
    }
    addNoise(o, sr, biquad(crackle(sr, n, rng, 26, () => 0.8), 'bandpass', sr, 1500, 0.8), 0.5);
    addShaped(o, noiseBP(n, rng, sr, 1100, 0.5), 0.12, mapCurve(smoothRandom(n, sr, 1.5, rng), 0.5, 0.5));
    addNoise(o, sr, noiseLP(n, rng, sr, 170), 0.6);
  });
}

/** Extractor: blade pass at 34 Hz over a motor hum. */
export function fan(sr: number, rng: Rng): Float32Array {
  return loopOf(sr, MACHINE_S, 0.6, (o, n) => {
    const air = noiseBP(n, rng, sr, 620, 0.5);
    addNoise(o, sr, air, (t) => 0.9 * (0.72 + 0.28 * Math.sin(t * TAU * 34)));
    osc(o, sr, 'triangle', 102, 0.28);
    osc(o, sr, 'sine', 204, 0.13);
    osc(o, sr, 'sine', 409, lfo(n, sr, 0.5, 0.05, 0.02));
    biquad(o, 'lowpass', sr, 2200, 0.7);
  });
}

/** Refrigerant: compressor stroke and liquid in a pipe. */
export function coolant(sr: number, rng: Rng): Float32Array {
  return loopOf(sr, MACHINE_S, 0.8, (o, n) => {
    const flow = noiseBP(n, rng, sr, 1300, 0.7);
    addShaped(o, flow, 0.5, mapCurve(smoothRandom(n, sr, 3, rng), 0.6, 0.4));
    for (let i = 0; i < 40; i++) {
      const at = rng.range(0, 4.6), f = rng.range(420, 1250);
      osc(o, sr, 'sine', (t) => f * (1 + 0.35 * Math.min(1, t / 0.03)), (t) => 0.16 * envAD(t, 0.004, 0.014), { start: at, dur: 0.09 });
    }
    for (let i = 0; i < 10; i++) modes(o, sr, [[92, 0.06, 1], [187, 0.035, 0.4]], 0.34, i * 0.5 + 0.02);
    osc(o, sr, 'sine', 150, 0.16);
  });
}

/** Core: a steady tone stack that pulses once every two seconds, never louder than it has to be. */
export function core(sr: number, rng: Rng): Float32Array {
  return loopOf(sr, MACHINE_S, 0.6, (o, n) => {
    const pulse = (t: number): number => 0.62 + 0.38 * Math.pow(0.5 + 0.5 * Math.sin(t * TAU * 0.5 - 1.2), 2);
    osc(o, sr, 'sine', 60, (t) => 0.6 * pulse(t));
    osc(o, sr, 'triangle', 120, (t) => 0.42 * pulse(t));
    osc(o, sr, 'sine', 240.5, (t) => 0.2 * pulse(t));
    osc(o, sr, 'sine', 361, (t) => 0.1 * pulse(t));
    osc(o, sr, 'sine', 723, (t) => 0.035 * pulse(t - 0.2));
    addNoise(o, sr, noiseBP(n, rng, sr, 420, 1.2), (t) => 0.4 * pulse(t));
  });
}

/** Power sector: mains hum with a hard third harmonic and an uneven sizzle. */
export function transformer(sr: number, rng: Rng): Float32Array {
  return loopOf(sr, MACHINE_S, 0.6, (o, n) => {
    osc(o, sr, 'saw', 100, 0.28);
    osc(o, sr, 'square', 300, lfo(n, sr, 0.75, 0.06, 0.03));
    biquad(o, 'lowpass', sr, 1300, 0.8);
    osc(o, sr, 'sine', 100, 0.3);
    const sizzle = biquad(crackle(sr, n, rng, 210, () => 1), 'bandpass', sr, 3200, 0.9);
    addShaped(o, sizzle, 0.32, mapCurve(smoothRandom(n, sr, 5, rng), 0.35, 0.65));
  });
}

/** Magnet coil: two drives that beat, plus the switching tone of the field. */
export function coil(sr: number, rng: Rng): Float32Array {
  return loopOf(sr, MACHINE_S, 0.6, (o, n) => {
    fm(o, sr, 110, 2, (t) => 0.9 + 0.5 * Math.sin(t * TAU * 0.5), 0.42);
    osc(o, sr, 'sine', 111.25, 0.28);
    osc(o, sr, 'triangle', 220, lfo(n, sr, 1.25, 0.12, 0.1));
    osc(o, sr, 'sine', 880, lfo(n, sr, 1.25, 0.03, 0.028, 1));
    addNoise(o, sr, noiseBP(n, rng, sr, 700, 1.5), (t) => 0.16 * (0.6 + 0.4 * Math.sin(t * TAU * 1.25)));
  });
}

/** Beam through the spire: very low, slowly rotating. */
export function beam(sr: number, rng: Rng): Float32Array {
  return loopOf(sr, MACHINE_S, 0.8, (o, n) => {
    const turn = (t: number, p: number): number => 0.6 + 0.4 * Math.sin(t * TAU * 0.75 + p);
    osc(o, sr, 'saw', 55, (t) => 0.36 * turn(t, 0));
    osc(o, sr, 'saw', 82.75, (t) => 0.22 * turn(t, 2));
    biquadFn(o, 'lowpass', sr, (t) => 420 + 260 * Math.sin(t * TAU * 0.25), 1.4);
    osc(o, sr, 'sine', 55, 0.4);
    addNoise(o, sr, noiseBP(n, rng, sr, 340, 1.8), (t) => 0.4 * turn(t, 1));
  });
}

// ---- single events ------------------------------------------------------------------------------------------------------

/** Forging press behind the wall: the blow, the anvil, the hall. */
export function press(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.12);
  const out = renderWith(2.2, sr, (o) => {
    addNoise(o, sr, noiseLP(Math.ceil(0.5 * sr) + 2, rng, sr, 420), (t) => 1.5 * envAD(t, 0.004, 0.06), 0.02, 0.5);
    osc(o, sr, 'sine', (t) => expSweep(t, 105 * j, 46, 0.1), (t) => 1.1 * envAD(t, 0.004, 0.14), { start: 0.02, dur: 0.9 });
    modes(o, sr, [[233 * j, 0.32, 1], [391 * j, 0.25, 0.6], [702 * j, 0.16, 0.35], [1180 * j, 0.09, 0.2]], 0.34, 0.025);
    echo(o, sr, 0.31, 0.32, 0.35);
    reverb(o, sr, 1.6, 0.45, 1.6);
    biquad(o, 'lowpass', sr, 1700, 0.7);
  });
  return finish(out, sr, 250);
}

/** Large sheet under tension: a bowed, bending tone. */
export function groan(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.18);
  const out = renderWith(2.6, sr, (o, n) => {
    const bend = smoothRandom(n, sr, 1.6, rng), bow = smoothRandom(n, sr, 9, rng);
    const at = (t: number): number => Math.min(n - 1, Math.round(t * sr));
    for (const [f, a] of [[138, 1], [221, 0.7], [367, 0.45], [598, 0.22]] as const) {
      osc(o, sr, 'triangle', (t) => f * j * (1 + 0.05 * bend[at(t)]!), (t) => a * 0.4 * adsr(t, 0.5, 0.4, 0.6, 0.9, 1.2) * (0.7 + 0.3 * bow[at(t)]!));
    }
    drive(o, 1.4);
    reverb(o, sr, 1.5, 0.4, 1.5);
    biquad(o, 'lowpass', sr, 1500, 0.7);
  });
  return finish(out, sr, 300);
}

/** Pressure released through a valve. */
export function steam(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.15);
  const out = renderWith(1.6, sr, (o, n) => {
    click(o, sr, rng, 1800, 0.003, 0.3);
    const s = whiteNoise(n, rng);
    biquadFn(s, 'bandpass', sr, (t) => 1300 * j + 2500 * j * envExp(t, 0.25), 0.8);
    addNoise(o, sr, s, (t) => adsr(t, 0.03, 0.25, 0.45, 0.6, 0.65));
    reverb(o, sr, 0.8, 0.25, 1.2);
  });
  return finish(out, sr, 200);
}

/** Discharge between two insulators. */
export function arc(sr: number, rng: Rng, v: number): Float32Array {
  const out = renderWith(0.7, sr, (o, n) => {
    const hits = v === 0 ? [0, 0.06, 0.19] : [0, 0.11, 0.15, 0.3];
    for (const at of hits) {
      const a = at === 0 ? 1 : rng.range(0.4, 0.8);
      click(o, sr, rng, 2500, 0.002, a, at);
      addNoise(o, sr, noiseBP(Math.ceil(0.08 * sr) + 2, rng, sr, 2600, 1.2), (t) => a * envAD(t, 0.001, 0.014) * (0.6 + 0.4 * Math.sign(Math.sin(t * TAU * 200))), at, 0.08);
    }
    osc(o, sr, 'saw', 100, (t) => 0.12 * envAD(t, 0.01, 0.12));
    addNoise(o, sr, noiseHP(n, rng, sr, 3000), (t) => 0.1 * envExp(t, 0.12));
    reverb(o, sr, 0.7, 0.3, 1.2);
  });
  return finish(out, sr, 120);
}

/** Control sector: contactors switch over, a status tone answers. */
export function relay(sr: number, rng: Rng, v: number): Float32Array {
  const out = renderWith(0.9, sr, (o) => {
    for (const [at, f] of [[0, 880], [0.07, 760], [0.21, 940]] as const) { click(o, sr, rng, 2200, 0.0016, 0.6, at); modes(o, sr, [[f, 0.012, 1], [f * 2.6, 0.007, 0.5]], 0.6, at); }
    for (const [i, f] of (v === 0 ? [1046, 1318] : [1318, 1318, 1046]).entries()) osc(o, sr, 'sine', f, (t) => 0.2 * adsr(t, 0.006, 0.02, 0.7, 0.05, 0.07), { start: 0.4 + i * 0.12, dur: 0.14 });
    reverb(o, sr, 0.5, 0.25, 1);
  });
  return finish(out, sr, 120);
}

/** Energy running down the spindle. */
export function surge(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.12);
  const out = renderWith(2.4, sr, (o, n) => {
    const swell = (t: number): number => adsr(t, 0.55, 0.5, 0.4, 0.9, 1.1);
    fm(o, sr, (t) => expSweep(t, 330 * j, 82 * j, 1.6), 1.5, (t) => 1.6 * swell(t), (t) => 0.5 * swell(t));
    osc(o, sr, 'sine', (t) => expSweep(t, 165 * j, 55, 1.6), (t) => 0.55 * swell(t));
    const w = whiteNoise(n, rng);
    biquadFn(w, 'bandpass', sr, (t) => expSweep(t, 2400 * j, 380, 1.5), 3);
    addNoise(o, sr, w, (t) => 0.5 * swell(t));
    reverb(o, sr, 1.6, 0.4, 1.5);
  });
  return finish(out, sr, 350);
}
