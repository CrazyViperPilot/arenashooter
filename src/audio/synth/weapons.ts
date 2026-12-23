// The five weapons (docs/audio-gamefeel/README.md §3). Each is built from the same four layers, edge, voice, mechanism and
// weight, but only one of them leads per weapon, so they stay apart even when they overlap: Pulse = short falling tone with a
// solenoid behind it, Breacher = two blasts and a pump, Ion = arc noise through a moving resonance, Hammerhead = tube and motor,
// Lancer = crack and ringing rails. Weight sits at 90..300 Hz because headset speakers have little below that.
import type { Rng } from '../../core/rng';
import { addNoise, alloc, biquad, biquadFn, biquadSweep, crackle, dcBlock, drive, envAD, envExp, expSweep, fm, makeLoop, mixInto, normalize, osc, reverb, whiteNoise } from './dsp';
import { LEVEL_DB, addShaped, click, finish, jitter, modes, noiseBP, noiseLP, reflections, renderWith, thump } from './parts';

// ---- Pulse --------------------------------------------------------------------------------------------------------------

export function pulseFire(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.035);
  const out = renderWith(0.2, sr, (o) => {
    click(o, sr, rng, 3200, 0.0011, 0.7);
    // voice: a coil discharging. The fall is over after 40 ms, so eleven shots a second stay separate.
    const coil = alloc(sr, 0.2);
    fm(coil, sr, (t) => 310 * j + 2900 * envExp(t, 0.0085), 2, (t) => 2.1 * envExp(t, 0.012), (t) => 0.95 * envAD(t, 0.0006, 0.026));
    osc(coil, sr, 'triangle', (t) => 620 * j + 1500 * envExp(t, 0.006), (t) => 0.35 * envExp(t, 0.014));
    drive(coil, 1.7);
    mixInto(o, coil, 0.8);
    // mechanism: the bolt lands 14 ms after the discharge
    const m = 0.014;
    modes(o, sr, [[1240 * j, 0.011, 1], [2130 * j, 0.008, 0.6], [3480 * j, 0.005, 0.4]], 0.3, m);
    addNoise(o, sr, noiseBP(Math.ceil(0.03 * sr) + 2, rng, sr, 1900, 1.6), (t) => 0.55 * envExp(t, 0.005), m, 0.03);
    thump(o, sr, 235 * j, 88, 0.035, 0.026, 0.95);
    reflections(o, sr, [[0.029, 0.1], [0.047, 0.06]], 2200);
  });
  return finish(out, sr, 25);
}

// ---- Breacher -----------------------------------------------------------------------------------------------------------

/** Two barrels 68 ms apart: close enough to be one shot, far enough to be counted. The second one is lower and longer. */
export function shotgunFire(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.05);
  const barrel = (o: Float32Array, at: number, amp: number, low: number, tail: number): void => {
    click(o, sr, rng, 1700, 0.0035, 0.8 * amp, at);
    const len = o.length - Math.round(at * sr);
    const blast = whiteNoise(len, rng);
    biquadSweep(blast, 'lowpass', sr, 5200 * j, 420, 0.16, 0.8);
    addNoise(o, sr, blast, (t) => 1.7 * amp * envAD(t, 0.0008, tail), at);
    addNoise(o, sr, noiseBP(Math.ceil(0.2 * sr) + 2, rng, sr, 430 * j, 0.8), (t) => 1.7 * amp * envAD(t, 0.0015, tail * 0.9), at, 0.2);
    const body = alloc(sr, 0.5);
    thump(body, sr, 185 * j * low, 46, 0.09, 0.085, 1);
    osc(body, sr, 'triangle', (t) => expSweep(t, 330 * low, 95, 0.06), (t) => 0.5 * envExp(t, 0.04), { dur: 0.3 });
    drive(body, 2.2);
    mixInto(o, body, 1.05 * amp, Math.round(at * sr));
  };
  const out = renderWith(0.82, sr, (o) => {
    barrel(o, 0, 0.82, 1.12, 0.034);
    barrel(o, 0.068, 1, 0.86, 0.075);
    reflections(o, sr, [[0.041, 0.16], [0.073, 0.12], [0.118, 0.08]], 1500);
    reverb(o, sr, 0.55, 0.28, 1.2);
    drive(o, 1.15);
  });
  return finish(out, sr, 40);
}

/** Pump: unlock and pull back, shell out, push forward, lock. Four different contacts, the last one the heaviest. */
export function shotgunPump(sr: number, rng: Rng): Float32Array {
  const contact = (o: Float32Array, at: number, amp: number, f: number, low: number): void => {
    click(o, sr, rng, 2600, 0.0014, 0.55 * amp, at);
    addNoise(o, sr, noiseBP(Math.ceil(0.07 * sr) + 2, rng, sr, f, 2.2), (t) => 0.95 * amp * envExp(t, 0.009), at, 0.07);
    modes(o, sr, [[f * 0.62, 0.02, 1], [f * 1.45, 0.012, 0.6], [f * 2.3, 0.008, 0.35]], 0.32 * amp, at);
    thump(o, sr, low, low * 0.5, 0.03, 0.02, 0.8 * amp, at);
  };
  const slide = (o: Float32Array, at: number, dur: number, f0: number, f1: number, amp: number): void => {
    const s = whiteNoise(Math.ceil(dur * sr) + 2, rng);
    biquadSweep(s, 'bandpass', sr, f0, f1, dur, 1.4);
    addNoise(o, sr, s, (t) => amp * Math.sin(Math.PI * Math.min(1, t / dur)), at, dur);
  };
  const out = renderWith(0.42, sr, (o) => {
    contact(o, 0, 0.55, 1750, 230);
    slide(o, 0.012, 0.085, 900, 1700, 0.4);
    contact(o, 0.1, 0.85, 1250, 210);
    modes(o, sr, [[3900, 0.02, 0.6], [5350, 0.014, 0.4]], 0.16, 0.135); // the empty shell, small and bright
    slide(o, 0.16, 0.075, 1700, 800, 0.4);
    contact(o, 0.238, 1, 920, 175);
    click(o, sr, rng, 3000, 0.0012, 0.4, 0.262);
    reflections(o, sr, [[0.037, 0.1]], 2500);
  });
  return finish(out, sr, 20);
}

// ---- Ion ----------------------------------------------------------------------------------------------------------------

/** An arc through a resonator: the peak runs up to 2.9 kHz and settles at 900 Hz, the buzz below keeps the pitch steady. */
export function plasmaFire(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.05);
  const out = renderWith(0.3, sr, (o, n) => {
    const arc = alloc(sr, 0.3);
    osc(arc, sr, 'saw', 148 * j, (t) => 0.8 * envAD(t, 0.002, 0.075));
    osc(arc, sr, 'square', 222.7 * j, (t) => 0.35 * envAD(t, 0.002, 0.05));
    addNoise(arc, sr, whiteNoise(n, rng), (t) => 0.55 * envAD(t, 0.001, 0.045) * (0.55 + 0.45 * Math.sign(Math.sin(t * 2 * Math.PI * 118))));
    const peak = (t: number): number => (t < 0.045 ? expSweep(t, 620 * j, 2900 * j, 0.045) : expSweep(t - 0.045, 2900 * j, 900 * j, 0.13));
    const res = biquadFn(arc.slice(), 'bandpass', sr, peak, 5.5);
    mixInto(o, res, 2.4);
    const second = biquadFn(arc, 'bandpass', sr, (t) => peak(t) * 1.72, 7);
    mixInto(o, second, 1.1);
    drive(o, 1.5);
    addNoise(o, sr, crackle(sr, n, rng, 420, (t) => 0.8 * envExp(t, 0.06)), 0.55);
    click(o, sr, rng, 3800, 0.0012, 0.45);
    thump(o, sr, 165 * j, 82, 0.05, 0.034, 0.62);
    reverb(o, sr, 0.22, 0.14, 0.6);
  });
  return finish(out, sr, 40);
}

export function plasmaImpact(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.32, sr, (o, n) => {
    const s = whiteNoise(n, rng);
    biquadSweep(s, 'bandpass', sr, 3400, 620, 0.12, 2.2);
    addNoise(o, sr, s, (t) => 1.2 * envAD(t, 0.001, 0.045));
    osc(o, sr, 'sine', (t) => expSweep(t, 1250, 210, 0.08), (t) => 0.7 * envExp(t, 0.04), { dur: 0.25 });
    addNoise(o, sr, crackle(sr, n, rng, 620, (t) => 0.8 * envExp(t, 0.07)), 0.9);
    thump(o, sr, 190, 85, 0.05, 0.035, 0.5);
    reverb(o, sr, 0.2, 0.12, 0.6);
  });
  return finish(out, sr, 40);
}

// ---- Hammerhead ---------------------------------------------------------------------------------------------------------

/** Tube resonance first, then the motor lights 70 ms later and moves away. */
export function rocketFire(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.04);
  const out = renderWith(0.95, sr, (o, n) => {
    click(o, sr, rng, 1500, 0.003, 0.5);
    const tube = alloc(sr, 0.95);
    thump(tube, sr, 150 * j, 44, 0.11, 0.12, 1.25);
    modes(tube, sr, [[128 * j, 0.11, 0.7], [257 * j, 0.07, 0.6], [391 * j, 0.045, 0.45], [640 * j, 0.025, 0.25]], 0.9);
    addNoise(tube, sr, noiseBP(Math.ceil(0.3 * sr) + 2, rng, sr, 300 * j, 1.1), (t) => 1.5 * envAD(t, 0.002, 0.05), 0, 0.3);
    drive(tube, 2);
    mixInto(o, tube, 0.95);
    // motor: rough roar whose top end falls as it flies off
    const motor = whiteNoise(n, rng);
    biquadFn(motor, 'bandpass', sr, (t) => expSweep(t, 1500 * j, 420, 0.7), 0.7);
    addNoise(o, sr, motor, (t) => (t < 0.05 ? 0 : 1.5 * envAD(t - 0.05, 0.045, 0.2) * (0.72 + 0.28 * Math.sin(t * 2 * Math.PI * 62))));
    addNoise(o, sr, noiseLP(n, rng, sr, 360), (t) => (t < 0.05 ? 0 : 1.5 * envAD(t - 0.05, 0.05, 0.19)));
    osc(o, sr, 'saw', (t) => 640 * j - 170 * Math.min(1, t / 0.6), (t) => (t < 0.05 ? 0 : 0.09 * envAD(t - 0.05, 0.05, 0.16)));
    reverb(o, sr, 0.5, 0.2, 1.1);
  });
  return finish(out, sr, 60);
}

/** Seamless flight loop: a 60 Hz roar, a sputter 15 times a loop and a thin whistle, the part that can be located. */
export function rocketFlight(sr: number, rng: Rng): Float32Array {
  const loop = 0.6, xf = 0.12;
  const total = alloc(sr, loop + xf);
  const n = total.length;
  osc(total, sr, 'saw', 60, 0.55);
  osc(total, sr, 'saw', 90, 0.3);
  biquad(total, 'lowpass', sr, 620, 0.9);
  const sputter = (t: number): number => 0.62 + 0.38 * Math.pow(0.5 + 0.5 * Math.sin(t * 2 * Math.PI * 25), 2);
  addNoise(total, sr, noiseBP(n, rng, sr, 1500, 0.7), (t) => 1.05 * sputter(t));
  addNoise(total, sr, noiseBP(n, rng, sr, 3600, 1.4), 0.32);
  addNoise(total, sr, noiseLP(n, rng, sr, 280), 0.7);
  osc(total, sr, 'sine', (t) => 940 * (1 + 0.012 * Math.sin(t * 2 * Math.PI * 10)), 0.13);
  dcBlock(total, sr);
  return normalize(makeLoop(total, Math.round(xf * sr)), LEVEL_DB);
}

// ---- Explosions ---------------------------------------------------------------------------------------------------------

interface Blast { readonly seconds: number; readonly crack: number; readonly open: number; readonly close: number; readonly fire: number; readonly sub: number; readonly rise: number; readonly debris: number; readonly room: number }

function blast(sr: number, rng: Rng, j: number, b: Blast): Float32Array {
  const out = renderWith(b.seconds, sr, (o, n) => {
    if (b.crack > 0) click(o, sr, rng, 1500, 0.006, b.crack);
    const fire = whiteNoise(n, rng);
    biquadSweep(fire, 'lowpass', sr, b.open * j, b.close, b.fire * 2.4, 0.8);
    addNoise(o, sr, fire, (t) => 2.1 * envAD(t, b.rise, b.fire));
    // the pressure wave breaks up into a second push: this is what separates a blast from a loud shot
    addNoise(o, sr, noiseBP(n, rng, sr, 270 * j, 0.7), (t) => 2.6 * envAD(t, b.rise * 2, b.fire * 0.8) + (t > 0.09 ? 1.6 * envAD(t - 0.09, 0.03, b.fire) : 0));
    const sub = alloc(sr, b.seconds);
    osc(sub, sr, 'sine', (t) => expSweep(t, 128 * j, 34, 0.4), (t) => b.sub * envAD(t, b.rise, b.fire * 1.05));
    osc(sub, sr, 'triangle', (t) => expSweep(t, 230 * j, 62, 0.25), (t) => 0.9 * b.sub * envAD(t, b.rise, 0.12));
    drive(sub, 1.9);
    mixInto(o, sub, 1);
    if (b.debris > 0) {
      const d = crackle(sr, n, rng, 240, (t) => (t < 0.1 ? 0 : envExp(t - 0.1, 0.35)));
      biquad(d, 'bandpass', sr, 2400, 0.7);
      addNoise(o, sr, d, b.debris);
    }
    reverb(o, sr, b.room, 0.35, 1.4);
    drive(o, 1.3);
  });
  return finish(out, sr, 120);
}

/** Middle distance: full spectrum, clear onset. */
export function explosion(sr: number, rng: Rng, v: number): Float32Array {
  return blast(sr, rng, jitter(rng, v, 0.1), { seconds: 1.5, crack: 0.85, open: 6200, close: 210, fire: 0.24, sub: 0.6, rise: 0.0015, debris: 0.7, room: 0.9 });
}
/** Close by: harder edge, more weight, fragments around you. */
export function explosionNear(sr: number, rng: Rng, v: number): Float32Array {
  return blast(sr, rng, jitter(rng, v, 0.08), { seconds: 1.6, crack: 1.25, open: 8800, close: 190, fire: 0.27, sub: 0.85, rise: 0.0008, debris: 1.25, room: 0.6 });
}
/** Across the hall: no edge left, a soft push and a long roll. */
export function explosionFar(sr: number, rng: Rng, v: number): Float32Array {
  return blast(sr, rng, jitter(rng, v, 0.1), { seconds: 1.7, crack: 0, open: 1300, close: 150, fire: 0.34, sub: 0.5, rise: 0.012, debris: 0, room: 1.5 });
}

// ---- Lancer -------------------------------------------------------------------------------------------------------------

export function railFire(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.03);
  const out = renderWith(0.8, sr, (o) => {
    click(o, sr, rng, 2800, 0.0022, 1.2);
    const beam = alloc(sr, 0.8);
    osc(beam, sr, 'saw', (t) => 760 * j + 7400 * envExp(t, 0.007), (t) => 0.85 * envExp(t, 0.03), { dur: 0.25 });
    osc(beam, sr, 'square', (t) => 380 * j + 3300 * envExp(t, 0.011), (t) => 0.45 * envExp(t, 0.042), { dur: 0.3 });
    drive(beam, 2.4);
    biquad(beam, 'lowpass', sr, 9500, 0.7);
    mixInto(o, beam, 0.85);
    const body = alloc(sr, 0.5);
    thump(body, sr, 210 * j, 62, 0.05, 0.075, 1.2);
    drive(body, 1.8);
    mixInto(o, body, 0.95);
    // the two rails ring on: inharmonic and slightly detuned against each other, gone within half a second
    modes(o, sr, [[1130, 0.13, 1], [1147, 0.12, 0.8], [2415, 0.09, 0.7], [2447, 0.085, 0.5], [3990, 0.06, 0.45], [5870, 0.035, 0.3]].map(([f, t, a]) => [f! * j, t!, a!] as const), 0.3, 0.004);
    reflections(o, sr, [[0.038, 0.2], [0.061, 0.17], [0.097, 0.13], [0.142, 0.09]], 5200);
    reverb(o, sr, 0.35, 0.16, 0.8);
  });
  return finish(out, sr, 60);
}

/** Seconds from the end of the shot's crack to the charged state: 1.5 s cooldown less the 0.18 s the shot needs. */
export const RAIL_CHARGE_S = 1.32;

/** Five coils close one after another, each a step higher; the tone behind them arrives exactly when the weapon is ready. */
export function railCharge(sr: number, rng: Rng): Float32Array {
  const dur = RAIL_CHARGE_S, coils = 5, step = dur / coils;
  const out = renderWith(dur, sr, (o, n) => {
    const f = (t: number): number => expSweep(t, 210, 1320, dur);
    const swell = (t: number): number => 0.12 + 0.88 * Math.pow(t / dur, 1.6);
    osc(o, sr, 'sine', f, (t) => 0.5 * swell(t));
    osc(o, sr, 'triangle', (t) => f(t) * 1.503, (t) => 0.22 * swell(t));
    const air = noiseBP(n, rng, sr, 4200, 2.5);
    const env = new Float32Array(n);
    for (let i = 0; i < n; i++) env[i] = swell(i / sr);
    addShaped(o, air, 0.1, env);
    for (let k = 0; k < coils; k++) {
      const at = k * step + 0.02, up = Math.pow(2, k / 4), amp = 0.5 + 0.12 * k;
      click(o, sr, rng, 3200, 0.001, 0.3 * amp, at);
      modes(o, sr, [[660 * up, 0.035, 1], [1660 * up, 0.018, 0.5]], 0.5 * amp, at);
    }
  });
  return finish(out, sr, 12);
}

/** The lock: two short contacts and one clear tone, the target pitch of the charge. */
export function railReady(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.24, sr, (o) => {
    click(o, sr, rng, 2600, 0.0012, 0.6);
    click(o, sr, rng, 2600, 0.0012, 0.4, 0.028);
    thump(o, sr, 260, 140, 0.02, 0.018, 0.5);
    modes(o, sr, [[1320, 0.05, 1], [2640, 0.03, 0.4], [3976, 0.02, 0.25]], 0.85, 0.028);
  });
  return finish(out, sr, 15);
}
