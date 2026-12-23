// Contacts: shots on materials, hits on fighters, steps, landings, pads and items (docs/audio-gamefeel/README.md §4).
// What tells materials apart is where the modes sit and how long they last: metal rings, ceramic ticks, stone only thuds.
import type { Rng } from '../../core/rng';
import { addNoise, adsr, alloc, applyEnv, biquad, biquadSweep, bitCrush, crackle, drive, envAD, envExp, expSweep, mixInto, osc, reverb, whiteNoise } from './dsp';
import { bell, click, finish, jitter, modes, noiseBP, noiseHP, noiseLP, reflections, renderWith, thump } from './parts';

type Mode = readonly [number, number, number];
const scaled = (list: readonly Mode[], j: number): Mode[] => list.map(([f, t, a]) => [f * j, t, a]);

// ---- shots on walls -----------------------------------------------------------------------------------------------------

const PLATES: readonly (readonly Mode[])[] = [
  [[870, 0.05, 1], [2310, 0.035, 0.7], [4150, 0.02, 0.45], [6400, 0.012, 0.25]],
  [[1020, 0.042, 1], [2890, 0.03, 0.7], [5070, 0.018, 0.4], [7300, 0.01, 0.2]],
  [[740, 0.06, 1], [1980, 0.04, 0.75], [3560, 0.024, 0.45], [5900, 0.014, 0.25]],
];
export function impactMetal(sr: number, rng: Rng, v: number): Float32Array {
  const j = rng.range(0.96, 1.04);
  const out = renderWith(0.24, sr, (o) => {
    click(o, sr, rng, 3000, 0.0014, 0.8);
    addNoise(o, sr, noiseBP(Math.ceil(0.05 * sr) + 2, rng, sr, 1900 * j, 1.4), (t) => 0.55 * envExp(t, 0.007), 0, 0.05);
    modes(o, sr, scaled(PLATES[v % PLATES.length]!, j), 0.42);
    thump(o, sr, 280, 130, 0.025, 0.014, 0.4);
  });
  return finish(out, sr, 20);
}

export function impactCeramic(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.09);
  const out = renderWith(0.17, sr, (o, n) => {
    click(o, sr, rng, 4500, 0.0009, 0.9);
    modes(o, sr, scaled([[2950, 0.011, 1], [4720, 0.008, 0.8], [7450, 0.005, 0.6]], j), 0.5);
    // glaze: a few fine splinters after the tick
    const chips = crackle(sr, n, rng, 260, (t) => (t < 0.012 ? 0 : envExp(t - 0.012, 0.035)));
    biquad(chips, 'highpass', sr, 4000, 0.8);
    addNoise(o, sr, chips, 0.9);
    addNoise(o, sr, noiseBP(Math.ceil(0.03 * sr) + 2, rng, sr, 1500 * j, 1.2), (t) => 0.4 * envExp(t, 0.004), 0, 0.03);
  });
  return finish(out, sr, 15);
}

export function impactStone(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.1);
  const out = renderWith(0.2, sr, (o, n) => {
    click(o, sr, rng, 1800, 0.0016, 0.4);
    addNoise(o, sr, noiseLP(Math.ceil(0.09 * sr) + 2, rng, sr, 900 * j), (t) => 1.9 * envExp(t, 0.012), 0, 0.09);
    thump(o, sr, 190 * j, 95, 0.03, 0.016, 0.7);
    const grit = crackle(sr, n, rng, 380, (t) => (t < 0.015 ? 0 : envExp(t - 0.015, 0.045)));
    biquad(grit, 'bandpass', sr, 2100, 0.8);
    addNoise(o, sr, grit, 0.8);
  });
  return finish(out, sr, 20);
}

export function impactWood(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.1);
  const out = renderWith(0.18, sr, (o) => {
    click(o, sr, rng, 1500, 0.0012, 0.45);
    modes(o, sr, scaled([[395, 0.017, 1], [710, 0.012, 0.8], [1240, 0.008, 0.5]], j), 0.75);
    addNoise(o, sr, noiseBP(Math.ceil(0.04 * sr) + 2, rng, sr, 1100 * j, 1), (t) => 0.7 * envExp(t, 0.006), 0, 0.04);
  });
  return finish(out, sr, 20);
}

export function impactEnergy(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.28, sr, (o, n) => {
    click(o, sr, rng, 3600, 0.002, 0.7);
    osc(o, sr, 'sine', (t) => expSweep(t, 2100, 460, 0.08), (t) => 0.7 * envExp(t, 0.03), { dur: 0.2 });
    osc(o, sr, 'square', (t) => expSweep(t, 1500, 700, 0.06), (t) => 0.16 * envExp(t, 0.02), { dur: 0.1 });
    addNoise(o, sr, crackle(sr, n, rng, 700, (t) => 0.7 * envExp(t, 0.05)), 0.9, 0, 0.2);
    reverb(o, sr, 0.18, 0.1, 0.5);
  });
  return finish(out, sr, 25);
}

/** A shot on a fighter that still wears armour, heard from outside: dull plate, no ring. */
export function impactArmor(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.08);
  const out = renderWith(0.2, sr, (o) => {
    click(o, sr, rng, 2400, 0.0013, 0.6);
    modes(o, sr, scaled([[520, 0.028, 1], [1370, 0.02, 0.7], [2050, 0.014, 0.4]], j), 0.55);
    addNoise(o, sr, noiseBP(Math.ceil(0.05 * sr) + 2, rng, sr, 800 * j, 1.2), (t) => 0.9 * envExp(t, 0.01), 0, 0.05);
    drive(o, 1.4);
  });
  return finish(out, sr, 20);
}

// ---- own hits -----------------------------------------------------------------------------------------------------------

/** Hit on health: a dry, high double tick above everything the weapons do between 200 Hz and 2 kHz. */
export function hitMarker(sr: number, rng: Rng, v: number): Float32Array {
  void v;
  const out = renderWith(0.085, sr, (o) => {
    click(o, sr, rng, 5000, 0.0007, 0.35);
    osc(o, sr, 'sine', 2600, (t) => 0.9 * envAD(t, 0.0006, 0.012), { dur: 0.075 });
    osc(o, sr, 'triangle', 3900, (t) => 0.4 * envAD(t, 0.0006, 0.008), { start: 0.014, dur: 0.06 });
  });
  return finish(out, sr, 8);
}

/** Hit that armour takes the edge off: a lower, metallic and slightly sour pair of partials. */
export function hitArmor(sr: number, rng: Rng, v: number): Float32Array {
  void v;
  const out = renderWith(0.11, sr, (o) => {
    click(o, sr, rng, 3500, 0.0008, 0.45);
    modes(o, sr, [[1480, 0.017, 1], [1610, 0.015, 0.7], [3290, 0.009, 0.5]], 0.7);
  });
  return finish(out, sr, 10);
}

/** Elimination: falling plate, rising fifth. Longer and deeper than any hit, so it is never taken for one. */
export function killConfirm(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.46, sr, (o) => {
    click(o, sr, rng, 2500, 0.002, 0.5);
    thump(o, sr, 210, 74, 0.07, 0.05, 0.9);
    bell(o, sr, 1174.7, 0.012, 0.055, 0.7);
    bell(o, sr, 1760, 0.085, 0.085, 0.95);
    modes(o, sr, [[587.3, 0.06, 0.5]], 0.5, 0.012);
    reflections(o, sr, [[0.07, 0.14], [0.12, 0.08]], 4000);
  });
  return finish(out, sr, 40);
}

// ---- own damage and deaths ----------------------------------------------------------------------------------------------

export function hurt(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.08);
  const out = renderWith(0.32, sr, (o, n) => {
    thump(o, sr, 215 * j, 72, 0.06, 0.055, 1);
    addNoise(o, sr, noiseBP(Math.ceil(0.15 * sr) + 2, rng, sr, 620 * j, 0.9), (t) => 1.5 * envAD(t, 0.0015, 0.03), 0, 0.15);
    // suit alarm, broken up
    osc(o, sr, 'square', (t) => (t < 0.05 ? 430 : 340) * j, (t) => 0.2 * envAD(t, 0.004, 0.06), { dur: 0.25 });
    addNoise(o, sr, crackle(sr, n, rng, 420, (t) => 0.5 * envExp(t, 0.07)), 0.7);
    drive(o, 1.7);
    biquad(o, 'lowpass', sr, 4800, 0.7);
  });
  return finish(out, sr, 40);
}

export function hurtArmor(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.08);
  const out = renderWith(0.32, sr, (o) => {
    click(o, sr, rng, 2200, 0.0018, 0.7);
    thump(o, sr, 200 * j, 85, 0.05, 0.04, 0.85);
    modes(o, sr, scaled([[455, 0.055, 1], [1190, 0.04, 0.75], [2120, 0.026, 0.45], [3310, 0.016, 0.3]], j), 0.55);
    addNoise(o, sr, noiseBP(Math.ceil(0.08 * sr) + 2, rng, sr, 950 * j, 1.1), (t) => 1.1 * envExp(t, 0.014), 0, 0.08);
    drive(o, 1.5);
  });
  return finish(out, sr, 40);
}

/** A combat frame fails: short circuit, drive running down, parts hitting the floor. */
export function deathBot(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.08);
  const out = renderWith(0.78, sr, (o, n) => {
    click(o, sr, rng, 1800, 0.004, 0.7);
    const servo = alloc(sr, 0.78);
    osc(servo, sr, 'saw', (t) => expSweep(t, 610 * j, 62, 0.42) * (1 + 0.05 * Math.sin(t * 160)), (t) => 0.6 * envAD(t, 0.004, 0.13));
    osc(servo, sr, 'square', (t) => expSweep(t, 405 * j, 41, 0.42), (t) => 0.25 * envAD(t, 0.004, 0.11));
    biquad(servo, 'lowpass', sr, 2600, 0.8);
    bitCrush(servo, 7, 2);
    mixInto(o, servo, 0.9);
    const s = whiteNoise(n, rng);
    biquadSweep(s, 'bandpass', sr, 3200, 480, 0.4, 1.3);
    addNoise(o, sr, s, (t) => 0.9 * envAD(t, 0.003, 0.1));
    addNoise(o, sr, crackle(sr, n, rng, 480, (t) => envExp(t, 0.16)), 0.8);
    thump(o, sr, 165 * j, 48, 0.14, 0.1, 1.05);
    for (const [at, f, a] of [[0.27, 520, 0.35], [0.36, 740, 0.22], [0.42, 610, 0.14]] as const) {
      modes(o, sr, scaled([[f, 0.03, 1], [f * 2.7, 0.02, 0.6]], j), a, at);
      click(o, sr, rng, 2000, 0.002, a * 0.7, at);
    }
    drive(o, 1.4);
    reverb(o, sr, 0.35, 0.16, 0.9);
  });
  return finish(out, sr, 60);
}

// ---- steps and landings -------------------------------------------------------------------------------------------------

interface Ground { readonly low: number; readonly lowAmp: number; readonly band: number; readonly q: number; readonly bandAmp: number; readonly bandTau: number; readonly edge: number; readonly modes: readonly Mode[]; readonly ring: number; readonly scuff: number }
const GROUND: Record<'metal' | 'grate' | 'stone' | 'ceramic' | 'wood', Ground> = {
  metal: { low: 175, lowAmp: 0.9, band: 720, q: 1.6, bandAmp: 0.9, bandTau: 0.014, edge: 0.45, modes: [[610, 0.04, 1], [1490, 0.028, 0.6], [2790, 0.016, 0.35]], ring: 0.3, scuff: 0.16 },
  grate: { low: 150, lowAmp: 0.6, band: 2900, q: 2.2, bandAmp: 0.5, bandTau: 0.016, edge: 0.6, modes: [[1720, 0.055, 1], [2790, 0.045, 0.8], [4310, 0.03, 0.5], [2130, 0.05, 0.6]], ring: 0.32, scuff: 0.1 },
  stone: { low: 145, lowAmp: 0.95, band: 900, q: 0.8, bandAmp: 1.2, bandTau: 0.013, edge: 0.18, modes: [], ring: 0, scuff: 0.4 },
  ceramic: { low: 190, lowAmp: 0.65, band: 1700, q: 1.3, bandAmp: 0.8, bandTau: 0.007, edge: 0.7, modes: [[2380, 0.012, 1], [3920, 0.008, 0.6]], ring: 0.4, scuff: 0.12 },
  wood: { low: 135, lowAmp: 0.9, band: 480, q: 1.4, bandAmp: 1, bandTau: 0.014, edge: 0.2, modes: [[290, 0.026, 1], [545, 0.018, 0.7], [980, 0.01, 0.35]], ring: 0.6, scuff: 0.14 },
};

/** Heel, then ball of the foot 45 ms later: a run instead of a row of single knocks. */
function step(sr: number, rng: Rng, v: number, g: Ground, seconds: number): Float32Array {
  const j = 1 + (v - 1.5) * 0.05 + rng.range(-0.03, 0.03);
  const out = renderWith(seconds, sr, (o) => {
    const down = (at: number, a: number, k: number): void => {
      thump(o, sr, g.low * j * k, g.low * 0.5, 0.03, 0.022, g.lowAmp * a, at);
      addNoise(o, sr, noiseBP(Math.ceil(0.1 * sr) + 2, rng, sr, g.band * j * k, g.q), (t) => g.bandAmp * a * envExp(t, g.bandTau), at, 0.1);
      click(o, sr, rng, 2600, 0.0016, g.edge * a, at);
      if (g.ring > 0) modes(o, sr, scaled(g.modes, j * k), g.ring * a, at);
    };
    down(0, 1, 1);
    down(0.042 + rng.range(-0.006, 0.006), 0.42, 1.18);
    addNoise(o, sr, noiseHP(Math.ceil(0.07 * sr) + 2, rng, sr, 2200), (t) => g.scuff * Math.sin(Math.PI * Math.min(1, t / 0.06)), 0.008, 0.06);
  });
  return finish(out, sr, 25);
}
export const footstepMetal = (sr: number, rng: Rng, v: number): Float32Array => step(sr, rng, v, GROUND.metal, 0.24);
export const footstepGrate = (sr: number, rng: Rng, v: number): Float32Array => step(sr, rng, v, GROUND.grate, 0.28);
export const footstepConcrete = (sr: number, rng: Rng, v: number): Float32Array => step(sr, rng, v, GROUND.stone, 0.2);
export const footstepCeramic = (sr: number, rng: Rng, v: number): Float32Array => step(sr, rng, v, GROUND.ceramic, 0.18);
export const footstepWood = (sr: number, rng: Rng, v: number): Float32Array => step(sr, rng, v, GROUND.wood, 0.22);

function landing(sr: number, rng: Rng, g: Ground): Float32Array {
  const out = renderWith(0.34, sr, (o) => {
    thump(o, sr, g.low * 0.95, 48, 0.07, 0.055, 1.1);
    addNoise(o, sr, noiseLP(Math.ceil(0.18 * sr) + 2, rng, sr, 1100), (t) => 1.1 * envExp(t, 0.028), 0, 0.18);
    addNoise(o, sr, noiseBP(Math.ceil(0.12 * sr) + 2, rng, sr, g.band, g.q), (t) => g.bandAmp * envExp(t, g.bandTau * 1.7), 0, 0.12);
    click(o, sr, rng, 2400, 0.002, g.edge);
    if (g.ring > 0) { modes(o, sr, scaled(g.modes, 0.86), g.ring * 1.2); modes(o, sr, scaled(g.modes, 1.07), g.ring * 0.6, 0.026); }
    // knees and gear settle
    addNoise(o, sr, noiseBP(Math.ceil(0.06 * sr) + 2, rng, sr, 1500, 1.5), (t) => 0.3 * envExp(t, 0.012), 0.075, 0.06);
  });
  return finish(out, sr, 40);
}
export const landMetal = (sr: number, rng: Rng): Float32Array => landing(sr, rng, GROUND.metal);
export const landGrate = (sr: number, rng: Rng): Float32Array => landing(sr, rng, GROUND.grate);
export const landStone = (sr: number, rng: Rng): Float32Array => landing(sr, rng, GROUND.stone);

/** Pad: the plate fires (impulse), the field throws you up (rising band), and the pitch says how it goes on. */
export function jumppad(sr: number, rng: Rng): Float32Array {
  const dur = 0.8;
  const out = renderWith(dur, sr, (o, n) => {
    click(o, sr, rng, 2000, 0.003, 0.5);
    thump(o, sr, 180, 58, 0.09, 0.09, 1.2);
    modes(o, sr, [[196, 0.08, 0.8], [294, 0.06, 0.5]], 0.6);
    const w = whiteNoise(n, rng);
    biquadSweep(w, 'bandpass', sr, 320, 2900, 0.32, 1.3);
    addNoise(o, sr, w, (t) => 1.25 * envAD(t, 0.03, 0.14), 0.01);
    osc(o, sr, 'triangle', (t) => expSweep(t, 196, 784, 0.26), (t) => 0.42 * adsr(t, 0.012, 0.1, 0.5, 0.18, 0.2), { start: 0.015, dur: 0.5 });
    osc(o, sr, 'sine', (t) => expSweep(t, 392, 1568, 0.26), (t) => 0.22 * adsr(t, 0.02, 0.1, 0.5, 0.2, 0.2), { start: 0.03, dur: 0.5 });
    reverb(o, sr, 0.4, 0.16, 0.9);
  });
  return finish(out, sr, 60);
}

// ---- items --------------------------------------------------------------------------------------------------------------
// One family per meaning: health rises softly (major), armour is struck plate, ammunition clicks in, weapons lock and power up.

export function pickupHealth(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.46, sr, (o) => {
    addNoise(o, sr, noiseBP(Math.ceil(0.09 * sr) + 2, rng, sr, 3200, 1.2), (t) => 0.22 * envAD(t, 0.02, 0.025), 0, 0.09);
    for (const [i, f] of [587.3, 740, 1174.7].entries()) bell(o, sr, f, i * 0.05, 0.075, 0.75 + i * 0.08);
    reverb(o, sr, 0.3, 0.14, 0.7);
  });
  return finish(out, sr, 40);
}

/** Variant 0 light, 1 heavy: more and larger plates. */
export function pickupArmor(sr: number, rng: Rng, v: number): Float32Array {
  const k = v === 1 ? 0.68 : 1;
  const out = renderWith(0.52, sr, (o) => {
    const plate = (at: number, a: number, m: number): void => {
      click(o, sr, rng, 2800, 0.0014, 0.45 * a, at);
      modes(o, sr, [[640 * k * m, 0.07, 1], [1690 * k * m, 0.05, 0.7], [3050 * k * m, 0.03, 0.4]], 0.6 * a, at);
      thump(o, sr, 210 * k, 100 * k, 0.04, 0.026, 0.8 * a, at);
    };
    plate(0, 0.8, 1);
    plate(0.075, 1, 1.26);
    if (v === 1) { plate(0.155, 1.1, 0.84); osc(o, sr, 'triangle', (t) => expSweep(t, 220, 440, 0.2), (t) => 0.22 * envAD(t, 0.03, 0.09), { start: 0.17, dur: 0.33 }); }
    reverb(o, sr, 0.3, 0.12, 0.7);
  });
  return finish(out, sr, 50);
}

export function pickupShard(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.2, sr, (o) => {
    click(o, sr, rng, 4000, 0.0009, 0.4);
    modes(o, sr, [[1720, 0.034, 1], [2840, 0.024, 0.7], [4640, 0.014, 0.4]], 0.7);
    modes(o, sr, [[2290, 0.026, 0.6]], 0.6, 0.036);
  });
  return finish(out, sr, 20);
}

/** Variants: shotgun, plasma, rocket, rail. The same lock, then the voice of the weapon you now carry. */
export function pickupWeapon(sr: number, rng: Rng, v: number): Float32Array {
  const low = [0.92, 1.1, 0.74, 1][v]!;
  const out = renderWith(0.6, sr, (o, n) => {
    thump(o, sr, 215 * low, 80 * low, 0.045, 0.04, 1.1);
    addNoise(o, sr, noiseBP(Math.ceil(0.06 * sr) + 2, rng, sr, 1250 * low, 1.8), (t) => 0.9 * envExp(t, 0.01), 0, 0.06);
    click(o, sr, rng, 3000, 0.0015, 0.6, 0.085);
    modes(o, sr, [[830 * low, 0.03, 1], [2210 * low, 0.02, 0.6]], 0.45, 0.085);
    const t0 = 0.13;
    if (v === 0) { // pump
      addNoise(o, sr, noiseBP(Math.ceil(0.07 * sr) + 2, rng, sr, 1500, 2), (t) => 0.9 * envExp(t, 0.01), t0 + 0.03, 0.07);
      addNoise(o, sr, noiseBP(Math.ceil(0.07 * sr) + 2, rng, sr, 900, 2), (t) => 1.2 * envExp(t, 0.012), t0 + 0.15, 0.07);
      thump(o, sr, 180, 90, 0.03, 0.02, 0.8, t0 + 0.15);
    } else if (v === 1) { // arc through the resonator
      const a = alloc(sr, 0.4);
      osc(a, sr, 'saw', 148, (t) => envAD(t, 0.03, 0.1));
      addNoise(a, sr, noiseLP(n, rng, sr, 6000), (t) => 0.5 * envAD(t, 0.03, 0.08));
      biquadSweep(a, 'bandpass', sr, 600, 2700, 0.2, 5);
      mixInto(o, a, 2.4, Math.round(t0 * sr));
    } else if (v === 2) { // tube and gas
      modes(o, sr, [[128, 0.1, 1], [257, 0.07, 0.7], [391, 0.04, 0.4]], 0.7, t0 + 0.02);
      addNoise(o, sr, noiseBP(Math.ceil(0.3 * sr) + 2, rng, sr, 900, 0.8), (t) => 0.8 * envAD(t, 0.05, 0.07), t0 + 0.02, 0.3);
    } else { // coils, stepping up
      for (let i = 0; i < 4; i++) modes(o, sr, [[660 * Math.pow(2, i / 4), 0.04, 1], [1660 * Math.pow(2, i / 4), 0.02, 0.4]], 0.45 + i * 0.09, t0 + i * 0.06);
    }
    bell(o, sr, 880, 0.3, 0.075, 0.35);
    reverb(o, sr, 0.3, 0.12, 0.8);
  });
  return finish(out, sr, 60);
}

/** Variants: pulse, shells, cells, rockets, slugs. */
export function pickupAmmo(sr: number, rng: Rng, v: number): Float32Array {
  const out = renderWith(0.28, sr, (o) => {
    const clack = (at: number, f: number, a: number, tau = 0.012): void => {
      click(o, sr, rng, 2800, 0.0012, 0.5 * a, at);
      modes(o, sr, [[f, tau * 1.8, 1], [f * 2.4, tau, 0.55]], 0.6 * a, at);
      thump(o, sr, 240, 130, 0.02, 0.014, 0.55 * a, at);
    };
    if (v === 1) { clack(0, 1500, 0.6); clack(0.05, 1750, 0.7); clack(0.1, 1380, 1); }
    else if (v === 2) { clack(0, 1150, 0.8); osc(o, sr, 'sine', (t) => expSweep(t, 720, 1850, 0.12), (t) => 0.5 * envAD(t, 0.015, 0.04), { start: 0.05, dur: 0.22 }); }
    else if (v === 3) { clack(0, 520, 1, 0.02); clack(0.11, 640, 0.8, 0.018); }
    else if (v === 4) { clack(0, 1980, 0.7, 0.03); clack(0.085, 2640, 1, 0.03); }
    else { clack(0, 1240, 0.8); clack(0.07, 1650, 1); }
  });
  return finish(out, sr, 25);
}

/** Mega item: the only item sound with a chord and real weight. */
export function pickupMega(sr: number, rng: Rng): Float32Array {
  const out = renderWith(1.15, sr, (o) => {
    thump(o, sr, 160, 52, 0.14, 0.12, 1.1);
    const chord = alloc(sr, 1.15);
    for (const f of [146.8, 220, 293.7, 440]) { osc(chord, sr, 'saw', f * 0.997, 0.22); osc(chord, sr, 'saw', f * 1.003, 0.22); }
    biquadSweep(chord, 'lowpass', sr, 350, 4600, 0.45, 0.9);
    applyEnv(chord, sr, (t) => adsr(t, 0.02, 0.2, 0.55, 0.45, 0.6));
    mixInto(o, chord, 0.6);
    for (const [i, f] of [587.3, 880, 1174.7, 1760].entries()) bell(o, sr, f, 0.05 + i * 0.075, 0.16, 0.55);
    addNoise(o, sr, noiseHP(Math.ceil(0.5 * sr) + 2, rng, sr, 5000), (t) => 0.16 * envExp(t, 0.14), 0.3, 0.5);
    reverb(o, sr, 0.7, 0.24, 1);
  });
  return finish(out, sr, 90);
}
