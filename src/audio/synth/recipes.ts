// SFX recipes (ARCHITECTURE §10.2 / §10.3): every sound is synthesised from scratch with `dsp.ts`, deterministic for a
// given (id, variant) seed. Rendered once at boot by `sfxBank.ts`; peak-normalised to −1 dBFS, level balance lives in
// the per-recipe `gain` (applied at play time).
import type { Rng } from '../../core/rng';
import {
  addNoise, alloc, applyEnv, adsr, biquad, biquadFn, biquadSweep, bitCrush, crackle, dcBlock, drive,
  echo, envAD, envExp, expSweep, fadeIn, fadeOut, fm, lowpass1, makeLoop, mixInto, normalize, osc,
  lfo, mapCurve, pinkNoise, reverb, samples, smoothRandom, whiteNoise,
} from './dsp';

export type SfxId =
  // weapons
  | 'pulse_fire' | 'shotgun_fire' | 'shotgun_pump' | 'plasma_fire' | 'plasma_impact'
  | 'rocket_fire' | 'rocket_flight' | 'explosion' | 'rail_fire' | 'rail_charge' | 'rail_ready'
  // impacts and weapon handling
  | 'impact_metal' | 'impact_energy' | 'ricochet' | 'weapon_switch' | 'weapon_raise' | 'dry_fire' | 'reload_start' | 'reload_end'
  // movement
  | 'footstep_metal' | 'footstep_grate' | 'footstep_concrete' | 'jump' | 'land' | 'jumppad'
  // pickups
  | 'pickup_health' | 'pickup_mega' | 'pickup_armor' | 'pickup_shard' | 'pickup_weapon' | 'pickup_ammo' | 'item_respawn'
  // player feedback
  | 'hit_marker' | 'kill_confirm' | 'hurt' | 'death_bot' | 'respawn'
  // ui and match
  | 'ui_hover' | 'ui_click' | 'ui_back' | 'countdown_beep' | 'match_start' | 'match_end'
  // ambience loops
  | 'ambience_foundry' | 'ambience_reactor' | 'ambience_spire' | 'ambience_temple' | 'ambience_district' | 'ambience_archive' | 'ambience_caravan' | 'ambience_lobby';

export interface Recipe {
  /** Rendered length in seconds (exact: `samples(sampleRate, duration)` samples). */
  readonly duration: number;
  /** Number of rendered variants (`render(sr, rng, 0..variants-1)`). */
  readonly variants: number;
  render(sr: number, rng: Rng, variant: number): Float32Array;
  /** Seamless loop (render already crossfaded). */
  readonly loop?: boolean;
  /** Render at this rate instead of the bank's (low-frequency ambience); WebAudio resamples on playback. */
  readonly sampleRate?: number;
  /** Linear level trim applied at play time (default 1). Loudness balance between sounds. */
  readonly gain?: number;
  /** Default voice priority (ARCHITECTURE §10.1). */
  readonly priority?: number;
  /** Panner refDistance in metres (default 2): larger = carries further. */
  readonly ref?: number;
  /** Max simultaneously playing voices of this id (default: no extra limit). */
  readonly maxVoices?: number;
}

// ---------------------------------------------------------------------------------------------------------------
// Helpers

const LEVEL_DB = -1;

/** Fade the end (no click), normalise to −1 dBFS. */
function finish(buf: Float32Array, sr: number, tailMs = 6): Float32Array {
  fadeIn(buf, Math.max(1, Math.round(sr * 0.0003)));
  fadeOut(buf, Math.round(sr * tailMs * 0.001));
  return normalize(buf, LEVEL_DB);
}

/** Shaped noise layers. */
function noiseBP(len: number, rng: Rng, sr: number, f: number, q: number): Float32Array {
  return biquad(whiteNoise(len, rng), 'bandpass', sr, f, q);
}
function noiseHP(len: number, rng: Rng, sr: number, f: number): Float32Array {
  return biquad(whiteNoise(len, rng), 'highpass', sr, f, 0.707);
}
function noiseLP(len: number, rng: Rng, sr: number, f: number): Float32Array {
  return biquad(whiteNoise(len, rng), 'lowpass', sr, f, 0.707);
}

const METAL_PARTIALS = [1, 2.76, 5.4, 8.93];

/** Inharmonic metallic ping (bell-like) added at `start`. */
function ping(out: Float32Array, sr: number, f: number, tau: number, amp: number, start = 0, partials: readonly number[] = METAL_PARTIALS): void {
  for (let p = 0; p < partials.length; p++) {
    const fr = f * partials[p]!;
    if (fr > sr * 0.45) break;
    osc(out, sr, 'sine', fr, (t) => amp * envExp(t, tau / (1 + p * 0.7)) / (1 + p * 0.6), { start, dur: Math.min(tau * 7, out.length / sr - start) });
  }
}

/** Soft bell / pluck note (sine + triangle octave). */
function bell(out: Float32Array, sr: number, f: number, start: number, tau: number, amp: number): void {
  osc(out, sr, 'sine', f, (t) => amp * envAD(t, 0.003, tau), { start, dur: tau * 6 });
  osc(out, sr, 'triangle', f * 2, (t) => amp * 0.3 * envAD(t, 0.002, tau * 0.5), { start, dur: tau * 4 });
}

function jitter(rng: Rng, v: number, spread: number): number {
  return 1 + (v - 1) * spread + rng.range(-spread * 0.4, spread * 0.4);
}

function renderWith(seconds: number, sr: number, fn: (out: Float32Array, n: number) => void): Float32Array {
  const out = alloc(sr, seconds);
  fn(out, out.length);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Weapons

function pulseFire(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.06);
  const out = renderWith(0.24, sr, (o, n) => {
    addNoise(o, sr, noiseHP(Math.ceil(0.012 * sr) + 2, rng, sr, 2500), (t) => 0.9 * envExp(t, 0.0013), 0, 0.012);
    const zap = alloc(sr, 0.24);
    osc(zap, sr, 'saw', (t) => expSweep(t, 3400 * j, 240 * j, 0.075), (t) => 0.85 * envExp(t, 0.032));
    osc(zap, sr, 'square', (t) => expSweep(t, 1700 * j, 120 * j, 0.06), (t) => 0.35 * envExp(t, 0.02));
    drive(zap, 2.2);
    biquad(zap, 'lowpass', sr, 7000, 0.7);
    mixInto(o, zap, 0.9);
    osc(o, sr, 'sine', (t) => expSweep(t, 230 * j, 62, 0.06), (t) => 1.15 * envExp(t, 0.04), { dur: 0.2 });
    addNoise(o, sr, noiseBP(n, rng, sr, 1700 * j, 1.2), (t) => 0.3 * envAD(t, 0.002, 0.07), 0.004);
    reverb(o, sr, 0.22, 0.12, 0.6);
  });
  return finish(out, sr);
}

function shotgunFire(sr: number, rng: Rng, v: number): Float32Array {
  void v;
  const out = renderWith(1.0, sr, (o, n) => {
    // crack
    addNoise(o, sr, noiseHP(Math.ceil(0.06 * sr) + 2, rng, sr, 1800), (t) => 1.0 * envExp(t, 0.006), 0, 0.06);
    // blast: lowpass-swept noise
    const blast = whiteNoise(n, rng);
    biquadSweep(blast, 'lowpass', sr, 6500, 650, 0.22, 0.9);
    addNoise(o, sr, blast, (t) => 2.1 * envAD(t, 0.001, 0.08));
    addNoise(o, sr, noiseBP(Math.ceil(0.35 * sr) + 2, rng, sr, 900, 0.7), (t) => 1.4 * envAD(t, 0.002, 0.1), 0, 0.35);
    // body boom
    const boom = alloc(sr, 1.0);
    osc(boom, sr, 'sine', (t) => expSweep(t, 150, 38, 0.22), (t) => 0.8 * envAD(t, 0.002, 0.16));
    osc(boom, sr, 'triangle', (t) => expSweep(t, 300, 70, 0.1), (t) => 0.4 * envExp(t, 0.05));
    drive(boom, 1.8);
    mixInto(o, boom, 0.9);
    reverb(o, sr, 0.8, 0.5, 1.2);
  });
  return finish(out, sr, 12);
}

function shotgunPump(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.42, sr, (o, n) => {
    const clack = (start: number, f: number, amp: number): void => {
      addNoise(o, sr, noiseBP(Math.ceil(0.08 * sr) + 2, rng, sr, f, 2.5), (t) => amp * envExp(t, 0.012), start, 0.08);
      addNoise(o, sr, noiseHP(Math.ceil(0.01 * sr) + 2, rng, sr, 3000), (t) => amp * 0.5 * envExp(t, 0.002), start, 0.01);
      osc(o, sr, 'sine', (t) => expSweep(t, 220, 110, 0.04), (t) => amp * 0.9 * envExp(t, 0.025), { start, dur: 0.1 });
      ping(o, sr, f * 0.7, 0.03, amp * 0.18, start, [1, 2.76, 5.4]);
    };
    clack(0.0, 1500, 0.8); // pump back
    addNoise(o, sr, noiseBP(Math.ceil(0.2 * sr) + 2, rng, sr, 700, 1.0), (t) => 0.18 * adsr(t, 0.02, 0.04, 0.5, 0.06, 0.1), 0.06, 0.2); // slide scrape
    clack(0.19, 1050, 1.0); // pump forward (heavier)
  });
  return finish(out, sr);
}

function plasmaFire(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.08);
  const out = renderWith(0.34, sr, (o, n) => {
    // hum-burst: FM wobble sweeping down
    fm(o, sr, (t) => expSweep(t, 780 * j, 240 * j, 0.16) * (1 + 0.02 * Math.sin(t * 90)), 1.5, (t) => 3.2 * envExp(t, 0.09), (t) => 0.9 * envAD(t, 0.003, 0.09));
    osc(o, sr, 'triangle', (t) => expSweep(t, 420 * j, 110 * j, 0.14), (t) => 0.7 * envAD(t, 0.002, 0.07));
    // fizz
    const fizz = whiteNoise(n, rng);
    biquadSweep(fizz, 'bandpass', sr, 1600, 5200, 0.16, 2.2);
    addNoise(o, sr, fizz, (t) => 0.35 * envAD(t, 0.004, 0.05));
    addNoise(o, sr, noiseHP(Math.ceil(0.01 * sr) + 2, rng, sr, 4000), (t) => 0.5 * envExp(t, 0.002), 0, 0.01);
    // low pop
    osc(o, sr, 'sine', (t) => expSweep(t, 130, 55, 0.05), (t) => 0.8 * envExp(t, 0.04), { dur: 0.15 });
    reverb(o, sr, 0.3, 0.2, 0.7);
  });
  return finish(out, sr);
}

function plasmaImpact(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.34, sr, (o, n) => {
    const s = whiteNoise(n, rng);
    biquadSweep(s, 'bandpass', sr, 4200, 700, 0.2, 1.6);
    addNoise(o, sr, s, (t) => 1.1 * envAD(t, 0.002, 0.06));
    osc(o, sr, 'sine', (t) => expSweep(t, 900, 180, 0.12), (t) => 0.8 * envExp(t, 0.05), { dur: 0.25 });
    addNoise(o, sr, crackle(sr, n, rng, 500, (t) => 0.6 * envExp(t, 0.08)), 1);
    addNoise(o, sr, noiseHP(Math.ceil(0.015 * sr) + 2, rng, sr, 3500), (t) => 0.4 * envExp(t, 0.003), 0, 0.015);
    reverb(o, sr, 0.25, 0.15, 0.6);
  });
  return finish(out, sr);
}

function rocketFire(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.95, sr, (o, n) => {
    // ignition click + launch thump
    addNoise(o, sr, noiseHP(Math.ceil(0.03 * sr) + 2, rng, sr, 2000), (t) => 0.8 * envExp(t, 0.004), 0, 0.03);
    osc(o, sr, 'sine', (t) => expSweep(t, 130, 38, 0.18), (t) => 1.5 * envAD(t, 0.002, 0.13), { dur: 0.5 });
    osc(o, sr, 'triangle', (t) => expSweep(t, 260, 80, 0.1), (t) => 0.5 * envExp(t, 0.05), { dur: 0.3 });
    // whoosh: rising bandpassed noise
    const w = whiteNoise(n, rng);
    biquadSweep(w, 'bandpass', sr, 260, 2200, 0.55, 0.9);
    addNoise(o, sr, w, (t) => 1.0 * envAD(t, 0.05, 0.28));
    // rumble
    const r = noiseLP(n, rng, sr, 420);
    addNoise(o, sr, r, (t) => 1.1 * envAD(t, 0.01, 0.2));
    drive(o, 1.3);
    reverb(o, sr, 0.6, 0.25, 1.0);
  });
  return finish(out, sr, 14);
}

/** Seamless flight loop (0.6 s). Harmonics sit on integer cycle counts; noise is crossfaded. */
function rocketFlight(sr: number, rng: Rng): Float32Array {
  const loopLen = 0.6, xf = 0.12;
  const total = alloc(sr, loopLen + xf);
  osc(total, sr, 'saw', 60, 0.7); // 36 cycles per loop
  osc(total, sr, 'saw', 90, 0.35); // 54 cycles
  biquad(total, 'lowpass', sr, 520, 0.9);
  const n = total.length;
  const noise = noiseBP(n, rng, sr, 1100, 0.6);
  const flutter = (t: number): number => 0.7 + 0.3 * Math.sin(t * 2 * Math.PI * 25); // 15 cycles per loop
  addNoise(total, sr, noise, (t) => 0.9 * flutter(t));
  addNoise(total, sr, noiseLP(n, rng, sr, 300), 0.8);
  dcBlock(total, sr);
  return normalize(makeLoop(total, Math.round(xf * sr)), LEVEL_DB);
}

function explosion(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.12);
  const out = renderWith(1.8, sr, (o, n) => {
    // crack
    addNoise(o, sr, noiseHP(Math.ceil(0.12 * sr) + 2, rng, sr, 1400), (t) => 0.9 * envExp(t, 0.012), 0, 0.12);
    // fireball: noise through a falling lowpass
    const b = whiteNoise(n, rng);
    biquadSweep(b, 'lowpass', sr, 7500 * j, 170, 1.1, 0.9);
    addNoise(o, sr, b, (t) => 2.6 * envAD(t, 0.002, 0.32));
    addNoise(o, sr, noiseBP(Math.ceil(0.8 * sr) + 2, rng, sr, 700, 0.6), (t) => 1.2 * envAD(t, 0.003, 0.25), 0, 0.8);
    // sub thump
    const sub = alloc(sr, 1.8);
    osc(sub, sr, 'sine', (t) => expSweep(t, 105 * j, 24, 1.0), (t) => 1.1 * envAD(t, 0.004, 0.42));
    osc(sub, sr, 'triangle', (t) => expSweep(t, 210 * j, 48, 0.4), (t) => 0.5 * envAD(t, 0.002, 0.14));
    drive(sub, 1.6);
    mixInto(o, sub, 1.0);
    // debris crackle
    const d = crackle(sr, n, rng, 420, (t) => 1.0 * envExp(t, 0.5));
    biquad(d, 'highpass', sr, 900, 0.7);
    addNoise(o, sr, d, 0.55, 0.12);
    reverb(o, sr, 1.3, 0.5, 1.4);
    drive(o, 1.25);
  });
  return finish(out, sr, 40);
}

function railFire(sr: number, rng: Rng): Float32Array {
  const out = renderWith(1.0, sr, (o, n) => {
    // crack
    addNoise(o, sr, noiseHP(Math.ceil(0.04 * sr) + 2, rng, sr, 2600), (t) => 1.0 * envExp(t, 0.004), 0, 0.04);
    // zap: fast falling saw
    const zap = alloc(sr, 1.0);
    osc(zap, sr, 'saw', (t) => expSweep(t, 7200, 650, 0.05), (t) => 0.9 * envExp(t, 0.03));
    osc(zap, sr, 'square', (t) => expSweep(t, 3600, 330, 0.07), (t) => 0.4 * envExp(t, 0.035));
    drive(zap, 2.0);
    biquad(zap, 'lowpass', sr, 9000, 0.7);
    mixInto(o, zap, 0.9);
    // sub thump
    osc(o, sr, 'sine', (t) => expSweep(t, 120, 42, 0.12), (t) => 1.3 * envAD(t, 0.002, 0.09), { dur: 0.4 });
    // ring: inharmonic partials with long decay + shimmer
    ping(o, sr, 1180, 0.32, 0.38, 0.01, [1, 1.51, 2.76, 4.2, 6.1]);
    echo(o, sr, 0.11, 0.35, 0.3);
    reverb(o, sr, 0.9, 0.3, 1.1);
  });
  return finish(out, sr, 25);
}

function railCharge(sr: number, rng: Rng): Float32Array {
  const dur = 1.4;
  const out = renderWith(dur, sr, (o, n) => {
    const f = (t: number): number => expSweep(t, 180, 2600, dur);
    const env = (t: number): number => 0.15 + 0.85 * Math.pow(t / dur, 1.8);
    osc(o, sr, 'sine', f, (t) => 0.9 * env(t) * (0.85 + 0.15 * Math.sin(t * 46)));
    osc(o, sr, 'triangle', (t) => f(t) * 2.005, (t) => 0.3 * env(t));
    const s = noiseBP(n, rng, sr, 5000, 3);
    addNoise(o, sr, s, (t) => 0.12 * env(t));
  });
  return finish(out, sr, 14);
}

function railReady(sr: number): Float32Array {
  const out = alloc(sr, 0.26);
  osc(out, sr, 'sine', 1320, (t) => 0.8 * envAD(t, 0.002, 0.05), { dur: 0.15 });
  osc(out, sr, 'sine', 1980, (t) => 0.8 * envAD(t, 0.002, 0.08), { start: 0.07, dur: 0.19 });
  osc(out, sr, 'triangle', 3960, (t) => 0.2 * envExp(t, 0.03), { start: 0.07, dur: 0.12 });
  return finish(out, sr);
}

// ---------------------------------------------------------------------------------------------------------------
// Impacts and weapon handling

function impactMetal(sr: number, rng: Rng, v: number): Float32Array {
  const f = (1900 + v * 520) * rng.range(0.94, 1.06);
  const out = renderWith(0.28, sr, (o, n) => {
    addNoise(o, sr, noiseHP(Math.ceil(0.015 * sr) + 2, rng, sr, 3000), (t) => 1.0 * envExp(t, 0.0018), 0, 0.015);
    addNoise(o, sr, noiseBP(Math.ceil(0.08 * sr) + 2, rng, sr, f, 1.5), (t) => 0.6 * envExp(t, 0.012), 0, 0.08);
    ping(o, sr, f * 0.55, 0.045, 0.35, 0, [1, 2.76, 5.4]);
    osc(o, sr, 'sine', (t) => expSweep(t, 260, 120, 0.03), (t) => 0.5 * envExp(t, 0.02), { dur: 0.08 });
  });
  return finish(out, sr);
}

function impactEnergy(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.3, sr, (o, n) => {
    addNoise(o, sr, noiseHP(Math.ceil(0.02 * sr) + 2, rng, sr, 3500), (t) => 0.9 * envExp(t, 0.003), 0, 0.02);
    osc(o, sr, 'sine', (t) => expSweep(t, 1900, 420, 0.1), (t) => 0.8 * envExp(t, 0.035), { dur: 0.2 });
    addNoise(o, sr, crackle(sr, n, rng, 900, (t) => 0.7 * envExp(t, 0.06)), 1, 0, 0.2);
    osc(o, sr, 'square', (t) => expSweep(t, 2600, 900, 0.07), (t) => 0.2 * envExp(t, 0.02), { dur: 0.1 });
    reverb(o, sr, 0.2, 0.1, 0.5);
  });
  return finish(out, sr);
}

function ricochet(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.15);
  const dur = 0.45;
  const out = renderWith(dur, sr, (o, n) => {
    const s = whiteNoise(n, rng);
    biquadSweep(s, 'bandpass', sr, 4200 * j, 900 * j, 0.35, 7);
    addNoise(o, sr, s, (t) => 1.0 * envAD(t, 0.002, 0.11));
    osc(o, sr, 'sine', (t) => expSweep(t, 3600 * j, 780 * j, 0.32) * (1 + 0.012 * Math.sin(t * 70)), (t) => 0.5 * envAD(t, 0.003, 0.1));
    addNoise(o, sr, noiseHP(Math.ceil(0.01 * sr) + 2, rng, sr, 3500), (t) => 0.6 * envExp(t, 0.002), 0, 0.01);
  });
  return finish(out, sr, 12);
}

function weaponSwitch(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.17, sr, (o, n) => {
    const s = whiteNoise(n, rng);
    biquadSweep(s, 'bandpass', sr, 1200, 3200, 0.12, 2.0);
    addNoise(o, sr, s, (t) => 0.8 * adsr(t, 0.01, 0.05, 0.4, 0.06, 0.1));
    addNoise(o, sr, noiseHP(Math.ceil(0.012 * sr) + 2, rng, sr, 2500), (t) => 0.7 * envExp(t, 0.003), 0, 0.012);
    osc(o, sr, 'sine', (t) => expSweep(t, 400, 200, 0.05), (t) => 0.4 * envExp(t, 0.03), { dur: 0.1 });
  });
  return finish(out, sr);
}

function weaponRaise(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.22, sr, (o, n) => {
    osc(o, sr, 'sine', (t) => expSweep(t, 210, 85, 0.06), (t) => 0.7 * envAD(t, 0.001, 0.05), { dur: 0.2 });
    addNoise(o, sr, noiseBP(Math.ceil(0.06 * sr) + 2, rng, sr, 1300, 2.0), (t) => 1.1 * envExp(t, 0.01), 0, 0.06);
    addNoise(o, sr, noiseHP(Math.ceil(0.01 * sr) + 2, rng, sr, 3000), (t) => 0.5 * envExp(t, 0.002), 0.012, 0.01);
    ping(o, sr, 900, 0.03, 0.2, 0.01, [1, 2.76]);
  });
  return finish(out, sr);
}

function dryFire(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.13, sr, (o, n) => {
    addNoise(o, sr, noiseHP(Math.ceil(0.012 * sr) + 2, rng, sr, 2000), (t) => 0.9 * envExp(t, 0.002), 0, 0.012);
    osc(o, sr, 'sine', 640, (t) => 0.6 * envExp(t, 0.012), { dur: 0.06 });
    addNoise(o, sr, noiseBP(Math.ceil(0.04 * sr) + 2, rng, sr, 1600, 3.0), (t) => 0.5 * envExp(t, 0.006), 0.045, 0.04);
  });
  return finish(out, sr);
}

function reloadStart(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.32, sr, (o, n) => {
    addNoise(o, sr, noiseHP(Math.ceil(0.015 * sr) + 2, rng, sr, 2500), (t) => 0.8 * envExp(t, 0.003), 0, 0.015);
    osc(o, sr, 'sine', (t) => expSweep(t, 300, 150, 0.04), (t) => 0.7 * envExp(t, 0.025), { dur: 0.1 });
    const s = whiteNoise(n, rng);
    biquadSweep(s, 'bandpass', sr, 1800, 700, 0.15, 3.0);
    addNoise(o, sr, s, (t) => 0.55 * envAD(t, 0.01, 0.05), 0.1, 0.18);
    ping(o, sr, 1300, 0.03, 0.25, 0.1, [1, 2.76]);
  });
  return finish(out, sr);
}

function reloadEnd(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.34, sr, (o, n) => {
    const s = whiteNoise(n, rng);
    biquadSweep(s, 'bandpass', sr, 700, 1900, 0.12, 3.0);
    addNoise(o, sr, s, (t) => 0.5 * envAD(t, 0.01, 0.04), 0, 0.14);
    osc(o, sr, 'sine', (t) => expSweep(t, 240, 90, 0.05), (t) => 1.2 * envExp(t, 0.04), { start: 0.12, dur: 0.2 }); // mag seat clunk
    addNoise(o, sr, noiseBP(Math.ceil(0.06 * sr) + 2, rng, sr, 1200, 2.0), (t) => 0.9 * envExp(t, 0.01), 0.12, 0.06);
    addNoise(o, sr, noiseHP(Math.ceil(0.01 * sr) + 2, rng, sr, 3000), (t) => 0.8 * envExp(t, 0.002), 0.2, 0.01); // bolt click
    ping(o, sr, 1500, 0.035, 0.3, 0.2, [1, 2.76]);
  });
  return finish(out, sr);
}

// ---------------------------------------------------------------------------------------------------------------
// Movement

function footstepMetal(sr: number, rng: Rng, v: number): Float32Array {
  const j = 1 + (v - 1.5) * 0.06 + rng.range(-0.03, 0.03);
  const out = renderWith(0.26, sr, (o, n) => {
    osc(o, sr, 'sine', (t) => expSweep(t, 150 * j, 70, 0.04), (t) => 1.1 * envAD(t, 0.001, 0.035), { dur: 0.15 });
    addNoise(o, sr, noiseBP(Math.ceil(0.12 * sr) + 2, rng, sr, 650 * j, 1.8), (t) => 0.8 * envExp(t, 0.02), 0, 0.12);
    addNoise(o, sr, noiseHP(Math.ceil(0.012 * sr) + 2, rng, sr, 2500), (t) => 0.5 * envExp(t, 0.0025), 0, 0.012);
    ping(o, sr, 1050 * j, 0.05, 0.28, 0, [1, 2.76, 5.4]);
  });
  return finish(out, sr);
}

function footstepGrate(sr: number, rng: Rng, v: number): Float32Array {
  const j = 1 + (v - 1.5) * 0.08 + rng.range(-0.04, 0.04);
  const out = renderWith(0.3, sr, (o, n) => {
    osc(o, sr, 'sine', (t) => expSweep(t, 130 * j, 65, 0.04), (t) => 0.9 * envAD(t, 0.001, 0.03), { dur: 0.12 });
    addNoise(o, sr, noiseHP(Math.ceil(0.02 * sr) + 2, rng, sr, 2800), (t) => 0.7 * envExp(t, 0.003), 0, 0.02);
    // rattle: grate bars ringing
    ping(o, sr, 1850 * j, 0.06, 0.32, 0, [1, 1.62, 2.76, 3.9]);
    ping(o, sr, 2650 * j, 0.045, 0.22, 0.012, [1, 2.2]);
    addNoise(o, sr, noiseBP(Math.ceil(0.12 * sr) + 2, rng, sr, 4200, 2.5), (t) => 0.3 * envExp(t, 0.03), 0.01, 0.12);
  });
  return finish(out, sr);
}

function footstepConcrete(sr: number, rng: Rng, v: number): Float32Array {
  const j = 1 + (v - 1.5) * 0.06 + rng.range(-0.03, 0.03);
  const out = renderWith(0.22, sr, (o, n) => {
    osc(o, sr, 'sine', (t) => expSweep(t, 110 * j, 55, 0.04), (t) => 0.8 * envAD(t, 0.001, 0.03), { dur: 0.12 });
    addNoise(o, sr, noiseLP(Math.ceil(0.1 * sr) + 2, rng, sr, 1400 * j), (t) => 1.5 * envExp(t, 0.02), 0, 0.1);
    addNoise(o, sr, noiseBP(Math.ceil(0.03 * sr) + 2, rng, sr, 2600, 1.0), (t) => 0.6 * envExp(t, 0.006), 0, 0.03); // grit
  });
  return finish(out, sr);
}

function jump(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.28, sr, (o, n) => {
    const s = whiteNoise(n, rng);
    biquadSweep(s, 'bandpass', sr, 380, 1100, 0.2, 1.1);
    addNoise(o, sr, s, (t) => 0.9 * adsr(t, 0.02, 0.06, 0.5, 0.12, 0.12));
    osc(o, sr, 'sine', (t) => expSweep(t, 150, 300, 0.12), (t) => 0.7 * envAD(t, 0.005, 0.07), { dur: 0.25 });
    osc(o, sr, 'sine', (t) => expSweep(t, 90, 60, 0.04), (t) => 0.6 * envExp(t, 0.03), { dur: 0.08 });
  });
  return finish(out, sr);
}

function land(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.34, sr, (o, n) => {
    osc(o, sr, 'sine', (t) => expSweep(t, 120, 42, 0.12), (t) => 0.9 * envAD(t, 0.002, 0.08), { dur: 0.3 });
    addNoise(o, sr, noiseLP(Math.ceil(0.2 * sr) + 2, rng, sr, 1500), (t) => 1.4 * envExp(t, 0.04), 0, 0.2);
    addNoise(o, sr, noiseBP(Math.ceil(0.08 * sr) + 2, rng, sr, 800, 1.5), (t) => 0.9 * envExp(t, 0.015), 0, 0.08);
    ping(o, sr, 520, 0.04, 0.2, 0, [1, 2.76]);
  });
  return finish(out, sr);
}

function jumppad(sr: number, rng: Rng): Float32Array {
  const dur = 0.85;
  const out = renderWith(dur, sr, (o, n) => {
    // spring boing
    osc(o, sr, 'sine', (t) => 85 + 20 * Math.sin(t * 38), (t) => 1.1 * envAD(t, 0.002, 0.12), { dur: 0.45 });
    // upward whoosh
    const w = whiteNoise(n, rng);
    biquadSweep(w, 'bandpass', sr, 250, 3600, 0.5, 1.2);
    addNoise(o, sr, w, (t) => 1.0 * adsr(t, 0.04, 0.2, 0.55, 0.25, 0.45), 0.02);
    // rising synth sweep + shimmer
    osc(o, sr, 'saw', (t) => expSweep(t, 180, 1500, 0.5), (t) => 0.3 * adsr(t, 0.03, 0.2, 0.5, 0.2, 0.4), { start: 0.03, dur: 0.7 });
    osc(o, sr, 'sine', (t) => expSweep(t, 540, 4500, 0.5), (t) => 0.25 * adsr(t, 0.03, 0.15, 0.5, 0.25, 0.4), { start: 0.05, dur: 0.75 });
    biquad(o, 'lowpass', sr, 9000, 0.7);
    reverb(o, sr, 0.5, 0.2, 0.9);
  });
  return finish(out, sr, 20);
}

// ---------------------------------------------------------------------------------------------------------------
// Pickups

function pickupHealth(sr: number): Float32Array {
  const out = alloc(sr, 0.55);
  const notes = [523.25, 659.25, 783.99, 1046.5];
  for (let i = 0; i < notes.length; i++) bell(out, sr, notes[i]!, i * 0.055, 0.11, 0.8);
  reverb(out, sr, 0.35, 0.15, 0.7);
  return finish(out, sr, 14);
}

function pickupMega(sr: number, rng: Rng): Float32Array {
  const out = renderWith(1.2, sr, (o, n) => {
    // power chord pad: detuned saws on A major-ish stack, filtered opening
    const chord = alloc(sr, 1.2);
    for (const f of [110, 164.8, 220, 277.2, 329.6]) {
      osc(chord, sr, 'saw', f * 0.997, 0.25, {});
      osc(chord, sr, 'saw', f * 1.003, 0.25, {});
    }
    biquadSweep(chord, 'lowpass', sr, 400, 5200, 0.55, 0.9);
    applyEnv(chord, sr, (t) => adsr(t, 0.02, 0.15, 0.6, 0.5, 0.65));
    mixInto(o, chord, 0.5);
    // rising arpeggio
    const notes = [440, 554.4, 659.25, 880, 1108.7];
    for (let i = 0; i < notes.length; i++) bell(o, sr, notes[i]!, 0.04 + i * 0.07, 0.2, 0.7);
    addNoise(o, sr, noiseHP(Math.ceil(0.5 * sr) + 2, rng, sr, 5000), (t) => 0.2 * envExp(t, 0.15), 0.3, 0.5);
    osc(o, sr, 'sine', (t) => expSweep(t, 90, 55, 0.2), (t) => 0.8 * envExp(t, 0.15), { dur: 0.5 });
    reverb(o, sr, 0.8, 0.3, 1.0);
  });
  return finish(out, sr, 40);
}

function pickupArmor(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.6, sr, (o, n) => {
    ping(o, sr, 880, 0.2, 0.7, 0, [1, 2.76, 5.4, 8.9]);
    ping(o, sr, 1320, 0.14, 0.45, 0.075, [1, 2.76, 5.4]);
    osc(o, sr, 'sine', (t) => expSweep(t, 180, 90, 0.08), (t) => 0.9 * envExp(t, 0.06), { dur: 0.2 });
    addNoise(o, sr, noiseHP(Math.ceil(0.02 * sr) + 2, rng, sr, 3500), (t) => 0.4 * envExp(t, 0.004), 0, 0.02);
    reverb(o, sr, 0.4, 0.15, 0.7);
  });
  return finish(out, sr, 20);
}

function pickupShard(sr: number): Float32Array {
  const out = alloc(sr, 0.22);
  ping(out, sr, 2100, 0.06, 0.8, 0, [1, 2.76, 5.4]);
  osc(out, sr, 'sine', 3150, (t) => 0.3 * envExp(t, 0.03), { start: 0.04, dur: 0.15 });
  return finish(out, sr, 10);
}

function pickupWeapon(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.7, sr, (o, n) => {
    // heavy mechanical clack
    osc(o, sr, 'sine', (t) => expSweep(t, 200, 70, 0.06), (t) => 1.3 * envAD(t, 0.001, 0.06), { dur: 0.25 });
    addNoise(o, sr, noiseBP(Math.ceil(0.07 * sr) + 2, rng, sr, 1400, 2.0), (t) => 0.9 * envExp(t, 0.012), 0, 0.07);
    addNoise(o, sr, noiseHP(Math.ceil(0.012 * sr) + 2, rng, sr, 3000), (t) => 0.7 * envExp(t, 0.003), 0.07, 0.012); // lock click
    ping(o, sr, 760, 0.05, 0.3, 0.07, [1, 2.76, 5.4]);
    // power-up rise
    osc(o, sr, 'saw', (t) => expSweep(t, 220, 880, 0.3), (t) => 0.25 * adsr(t, 0.02, 0.1, 0.5, 0.18, 0.28), { start: 0.12, dur: 0.55 });
    bell(o, sr, 1174.7, 0.3, 0.15, 0.6);
    biquad(o, 'lowpass', sr, 8000, 0.7);
    reverb(o, sr, 0.4, 0.15, 0.8);
  });
  return finish(out, sr, 18);
}

function pickupAmmo(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.36, sr, (o, n) => {
    for (let i = 0; i < 2; i++) {
      const s = i * 0.085;
      addNoise(o, sr, noiseHP(Math.ceil(0.01 * sr) + 2, rng, sr, 2500), (t) => 0.8 * envExp(t, 0.002), s, 0.01);
      addNoise(o, sr, noiseBP(Math.ceil(0.06 * sr) + 2, rng, sr, 1800 + i * 500, 2), (t) => 0.5 * envExp(t, 0.012), s, 0.06);
      ping(o, sr, 1300 + i * 380, 0.035, 0.5, s, [1, 2.76, 5.4]);
      osc(o, sr, 'sine', (t) => expSweep(t, 260, 130, 0.03), (t) => 0.6 * envExp(t, 0.02), { start: s, dur: 0.08 });
    }
  });
  return finish(out, sr);
}

function itemRespawn(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.6, sr, (o, n) => {
    const fs = [1318.5, 1568, 1975.5, 2637, 3136];
    for (let i = 0; i < fs.length; i++) {
      osc(o, sr, 'sine', (t) => fs[i]! * (1 + 0.5 * envExp(t, 0.02)), (t) => 0.6 * envAD(t, 0.002, 0.07), { start: i * 0.045, dur: 0.35 });
    }
    addNoise(o, sr, noiseHP(Math.ceil(0.5 * sr) + 2, rng, sr, 6000), (t) => 0.18 * adsr(t, 0.05, 0.1, 0.4, 0.2, 0.25), 0, 0.5);
    echo(o, sr, 0.09, 0.4, 0.4);
    reverb(o, sr, 0.5, 0.25, 0.9);
  });
  return finish(out, sr, 20);
}

// ---------------------------------------------------------------------------------------------------------------
// Player feedback

function hitMarker(sr: number): Float32Array {
  const out = alloc(sr, 0.09);
  osc(out, sr, 'sine', 2350, (t) => 0.9 * envAD(t, 0.0008, 0.016), { dur: 0.08 });
  osc(out, sr, 'square', 3500, (t) => 0.25 * envExp(t, 0.008), { dur: 0.05 });
  osc(out, sr, 'sine', 1175, (t) => 0.4 * envExp(t, 0.02), { dur: 0.06 });
  return finish(out, sr, 8);
}

function killConfirm(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.45, sr, (o, n) => {
    bell(o, sr, 1568, 0, 0.07, 0.9);
    bell(o, sr, 2349.3, 0.075, 0.13, 0.95);
    osc(o, sr, 'square', 784, (t) => 0.22 * envExp(t, 0.05), { dur: 0.18 });
    osc(o, sr, 'sine', (t) => expSweep(t, 140, 60, 0.1), (t) => 0.9 * envExp(t, 0.07), { dur: 0.25 });
    addNoise(o, sr, noiseHP(Math.ceil(0.02 * sr) + 2, rng, sr, 3500), (t) => 0.4 * envExp(t, 0.004), 0, 0.02);
    echo(o, sr, 0.06, 0.3, 0.3);
  });
  return finish(out, sr, 20);
}

function hurt(sr: number, rng: Rng, v: number): Float32Array {
  const j = jitter(rng, v, 0.1);
  const out = renderWith(0.4, sr, (o, n) => {
    osc(o, sr, 'sine', (t) => expSweep(t, 190 * j, 60, 0.12), (t) => 0.7 * envAD(t, 0.002, 0.1), { dur: 0.3 });
    const s = whiteNoise(n, rng);
    biquadSweep(s, 'bandpass', sr, 2600, 600, 0.25, 1.3);
    addNoise(o, sr, s, (t) => 1.3 * envAD(t, 0.002, 0.09));
    addNoise(o, sr, crackle(sr, n, rng, 700, (t) => 0.5 * envExp(t, 0.1)), 1, 0, 0.3);
    osc(o, sr, 'saw', (t) => 330 * j * (1 - 0.4 * Math.min(1, t * 5)), (t) => 0.25 * envExp(t, 0.06), { dur: 0.3 });
    drive(o, 1.6);
    biquad(o, 'lowpass', sr, 5000, 0.7);
  });
  return finish(out, sr, 25);
}

function deathBot(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.9, sr, (o, n) => {
    // electric fizzle + falling servo + pop
    const s = whiteNoise(n, rng);
    biquadSweep(s, 'bandpass', sr, 3800, 500, 0.7, 1.4);
    addNoise(o, sr, s, (t) => 0.9 * envAD(t, 0.005, 0.22));
    osc(o, sr, 'saw', (t) => expSweep(t, 520, 45, 0.7), (t) => 0.5 * envAD(t, 0.005, 0.25), { dur: 0.8 });
    osc(o, sr, 'sine', (t) => expSweep(t, 140, 35, 0.3), (t) => 1.3 * envAD(t, 0.002, 0.15), { start: 0.02, dur: 0.5 });
    addNoise(o, sr, crackle(sr, n, rng, 600, (t) => 0.8 * envExp(t, 0.25)), 1, 0, 0.7);
    addNoise(o, sr, noiseHP(Math.ceil(0.06 * sr) + 2, rng, sr, 1800), (t) => 0.8 * envExp(t, 0.01), 0, 0.06);
    drive(o, 1.5);
    bitCrush(o, 7, 2);
    reverb(o, sr, 0.5, 0.25, 0.9);
  });
  return finish(out, sr, 30);
}

function respawn(sr: number, rng: Rng): Float32Array {
  const dur = 0.7;
  const out = renderWith(dur, sr, (o, n) => {
    osc(o, sr, 'sine', (t) => expSweep(t, 220, 1760, 0.35), (t) => 0.9 * adsr(t, 0.03, 0.1, 0.6, 0.2, 0.3), { dur: 0.6 });
    osc(o, sr, 'triangle', (t) => expSweep(t, 440, 3520, 0.35), (t) => 0.35 * adsr(t, 0.03, 0.1, 0.5, 0.2, 0.3), { dur: 0.6 });
    bell(o, sr, 1760, 0.32, 0.15, 0.6);
    bell(o, sr, 2637, 0.4, 0.2, 0.45);
    const s = noiseBP(n, rng, sr, 5200, 1.5);
    addNoise(o, sr, s, (t) => 0.2 * adsr(t, 0.05, 0.1, 0.4, 0.2, 0.25));
    reverb(o, sr, 0.5, 0.25, 0.9);
  });
  return finish(out, sr, 25);
}

// ---------------------------------------------------------------------------------------------------------------
// UI and match

function uiHover(sr: number): Float32Array {
  const out = alloc(sr, 0.07);
  osc(out, sr, 'sine', 1760, (t) => 0.8 * envAD(t, 0.002, 0.014), { dur: 0.06 });
  osc(out, sr, 'triangle', 3520, (t) => 0.15 * envExp(t, 0.008), { dur: 0.04 });
  return finish(out, sr, 8);
}

function uiClick(sr: number, rng: Rng): Float32Array {
  const out = renderWith(0.12, sr, (o, n) => {
    osc(o, sr, 'sine', 1046.5, (t) => 0.8 * envAD(t, 0.001, 0.02), { dur: 0.08 });
    osc(o, sr, 'sine', 1568, (t) => 0.8 * envAD(t, 0.001, 0.03), { start: 0.03, dur: 0.09 });
    addNoise(o, sr, noiseHP(Math.ceil(0.008 * sr) + 2, rng, sr, 4000), (t) => 0.3 * envExp(t, 0.0015), 0, 0.008);
  });
  return finish(out, sr, 10);
}

function uiBack(sr: number): Float32Array {
  const out = alloc(sr, 0.14);
  osc(out, sr, 'sine', 1174.7, (t) => 0.8 * envAD(t, 0.001, 0.022), { dur: 0.08 });
  osc(out, sr, 'sine', 784, (t) => 0.8 * envAD(t, 0.001, 0.035), { start: 0.04, dur: 0.1 });
  return finish(out, sr, 10);
}

function countdownBeep(sr: number): Float32Array {
  const out = alloc(sr, 0.26);
  osc(out, sr, 'sine', 880, (t) => 0.9 * adsr(t, 0.004, 0.03, 0.7, 0.08, 0.14), { dur: 0.25 });
  osc(out, sr, 'square', 880, (t) => 0.18 * adsr(t, 0.004, 0.03, 0.6, 0.08, 0.14), { dur: 0.25 });
  osc(out, sr, 'sine', 1760, (t) => 0.3 * envExp(t, 0.06), { dur: 0.2 });
  biquad(out, 'lowpass', sr, 7000, 0.7);
  return finish(out, sr, 12);
}

function matchStart(sr: number, rng: Rng): Float32Array {
  const out = renderWith(1.0, sr, (o, n) => {
    osc(o, sr, 'saw', (t) => expSweep(t, 110, 880, 0.35), (t) => 0.45 * adsr(t, 0.02, 0.1, 0.8, 0.1, 0.3), { dur: 0.5 });
    osc(o, sr, 'square', (t) => expSweep(t, 111, 887, 0.35), (t) => 0.2 * adsr(t, 0.02, 0.1, 0.8, 0.1, 0.3), { dur: 0.5 });
    const chord = [880, 1108.7, 1318.5, 1760];
    for (let i = 0; i < chord.length; i++) {
      osc(o, sr, 'sine', chord[i]!, (t) => 0.6 * envAD(t, 0.003, 0.28), { start: 0.33, dur: 0.65 });
    }
    osc(o, sr, 'sine', (t) => expSweep(t, 120, 45, 0.3), (t) => 1.2 * envAD(t, 0.002, 0.14), { start: 0.33, dur: 0.5 });
    addNoise(o, sr, noiseHP(Math.ceil(0.3 * sr) + 2, rng, sr, 3500), (t) => 0.45 * envExp(t, 0.05), 0.33, 0.3);
    reverb(o, sr, 0.7, 0.25, 1.0);
  });
  return finish(out, sr, 35);
}

function matchEnd(sr: number, rng: Rng): Float32Array {
  const out = renderWith(1.6, sr, (o, n) => {
    // descending minor stack + low sweep + whoosh
    const notes = [880, 659.25, 523.25, 440];
    for (let i = 0; i < notes.length; i++) bell(o, sr, notes[i]!, i * 0.16, 0.3, 0.7);
    const pad = alloc(sr, 1.6);
    for (const f of [110, 130.8, 164.8]) osc(pad, sr, 'saw', f, 0.3);
    biquadSweep(pad, 'lowpass', sr, 1800, 200, 1.5, 0.8);
    applyEnv(pad, sr, (t) => adsr(t, 0.03, 0.2, 0.6, 0.7, 0.8), 0.1);
    mixInto(o, pad, 0.55);
    osc(o, sr, 'sine', (t) => expSweep(t, 90, 36, 1.0), (t) => 1.0 * envAD(t, 0.01, 0.4), { start: 0.1, dur: 1.2 });
    const w = whiteNoise(n, rng);
    biquadSweep(w, 'bandpass', sr, 4000, 300, 1.2, 0.8);
    addNoise(o, sr, w, (t) => 0.25 * adsr(t, 0.05, 0.3, 0.3, 0.5, 0.6));
    reverb(o, sr, 1.2, 0.35, 1.3);
  });
  return finish(out, sr, 60);
}

// ---------------------------------------------------------------------------------------------------------------
// Ambience loops. Rendered at 22.05 kHz, 10 s + crossfade tail. Periodic tonal components sit on integer cycle counts
// per loop; noise and events are blended by makeLoop.

const AMB_SR = 16000;
const AMB_LOOP = 8;
const AMB_XF = 1.2;

function ambienceFrame(sr: number, build: (buf: Float32Array, n: number) => void): Float32Array {
  const total = alloc(sr, AMB_LOOP + AMB_XF);
  build(total, total.length);
  dcBlock(total, sr); // before the crossfade: the filter's start-up transient lands in the faded-out head
  return normalize(makeLoop(total, Math.round(AMB_XF * sr)), LEVEL_DB);
}

/** out += noise * gain * curve (curve per sample). */
function addShaped(out: Float32Array, noise: Float32Array, gain: number, curve: Float32Array): void {
  const n = Math.min(out.length, noise.length, curve.length);
  for (let i = 0; i < n; i++) out[i] = out[i]! + noise[i]! * gain * curve[i]!;
}

function ambienceFoundry(sr: number, rng: Rng): Float32Array {
  return ambienceFrame(sr, (o, n) => {
    const drift = smoothRandom(n, sr, 0.35, rng);
    // deep furnace rumble + body
    const rumble = pinkNoise(n, rng);
    biquad(rumble, 'lowpass', sr, 320, 0.8);
    addShaped(o, rumble, 2.0, mapCurve(drift, 0.8, 0.2));
    const mids = pinkNoise(n, rng);
    biquad(mids, 'bandpass', sr, 750, 0.6);
    addShaped(o, mids, 0.55, mapCurve(drift, 0.6, 0.4, Math.round(n / 2)));
    // machinery drone (integer cycles per loop) with slow tremolo
    osc(o, sr, 'saw', 55, lfo(n, sr, 0.5, 0.8, 0.2, 0)); // 440 cycles; tremolo 4 cycles
    osc(o, sr, 'saw', 82.5, lfo(n, sr, 0.5, 0.45, 0.1, 1.3)); // 660 cycles
    // piston thumps every 2 s
    for (let i = 0; i < 5; i++) {
      const st = i * 2 + 0.3;
      osc(o, sr, 'sine', (t) => expSweep(t, 70, 32, 0.15), (t) => 0.9 * envAD(t, 0.004, 0.12), { start: st, dur: 0.6 });
      osc(o, sr, 'sine', (t) => expSweep(t, 120, 55, 0.1), (t) => 0.2 * envExp(t, 0.05), { start: st + 1, dur: 0.3 });
    }
    // steam hisses and distant clanks
    for (const st of [1.2, 3.9, 6.1]) {
      const hiss = noiseBP(Math.ceil(2.2 * sr) + 2, rng, sr, 2600 + rng.range(-400, 400), 0.6);
      addNoise(o, sr, hiss, (t) => 0.22 * adsr(t, 0.3, 0.4, 0.5, 0.7, 0.9), st, 2.2);
    }
    for (const st of [2.6, 7.0]) ping(o, sr, 520 + rng.range(-40, 40), 0.25, 0.09, st, [1, 2.76, 5.4]);
    // faint crackle of the slag
    addNoise(o, sr, crackle(sr, n, rng, 18, () => 0.5), 0.5);
    biquad(o, 'lowpass', sr, 3500, 0.7);
  });
}

function ambienceReactor(sr: number, rng: Rng): Float32Array {
  return ambienceFrame(sr, (o, n) => {
    // cold electrical hum: 50 Hz multiples with a slow beat
    osc(o, sr, 'sine', 100, 0.55);
    osc(o, sr, 'sine', 100.5, 0.25);
    osc(o, sr, 'sine', 150, 0.28);
    osc(o, sr, 'sine', 250, 0.1);
    osc(o, sr, 'triangle', 50, 0.35);
    // reactor heartbeat pulse every 2 s
    for (let i = 0; i < 5; i++) {
      osc(o, sr, 'sine', (t) => expSweep(t, 62, 40, 0.5), (t) => 0.9 * adsr(t, 0.12, 0.25, 0.3, 0.4, 0.5), { start: i * 2, dur: 1.0 });
    }
    // cold air through vents
    const air = pinkNoise(n, rng);
    biquad(air, 'bandpass', sr, 2200, 0.5);
    addShaped(o, air, 1.2, mapCurve(smoothRandom(n, sr, 0.25, rng), 0.5, 0.5));
    // crystalline sparkles
    for (const [st, f] of [[1.9, 2637], [4.6, 3136], [6.9, 2093]] as const) {
      const sp = alloc(sr, 1.6);
      osc(sp, sr, 'sine', f, (t) => 0.5 * envAD(t, 0.002, 0.18));
      osc(sp, sr, 'sine', f * 1.5, (t) => 0.2 * envAD(t, 0.002, 0.12));
      echo(sp, sr, 0.23, 0.45, 0.5);
      mixInto(o, sp, 0.35, Math.round(st * sr));
    }
    biquad(o, 'lowpass', sr, 6500, 0.7);
  });
}

function ambienceSpire(sr: number, rng: Rng): Float32Array {
  return ambienceFrame(sr, (o, n) => {
    // void wind: pink noise through a slowly wandering band
    const wind = pinkNoise(n, rng);
    const cut = smoothRandom(n, sr, 0.18, rng);
    biquadFn(wind, 'bandpass', sr, (t) => 520 * Math.pow(2, 1.3 * cut[Math.min(n - 1, Math.round(t * sr))]!), 0.8);
    const gust = smoothRandom(n, sr, 0.3, rng);
    addShaped(o, wind, 2.4, mapCurve(gust, 0.55, 0.45));
    // thin high air
    const hi = noiseHP(n, rng, sr, 3000);
    lowpass1(hi, sr, 6500);
    addShaped(o, hi, 0.1, mapCurve(gust, 0.5, 0.5, Math.round(n * 0.3)));
    // deep void drone: integer cycles per loop
    osc(o, sr, 'sine', 40, 0.4);
    osc(o, sr, 'sine', 60, 0.2);
    osc(o, sr, 'sine', 40.25, 0.15);
    // ghostly whistle with vibrato (slow amplitude swell)
    const sw1 = lfo(n, sr, 0.25, 0.5, 0.5);
    const sw2 = lfo(n, sr, 0.375, 0.5, 0.5, 1);
    for (let i = 0; i < n; i++) { sw1[i] = 0.035 * sw1[i]! * sw1[i]!; sw2[i] = 0.02 * sw2[i]! * sw2[i]!; }
    osc(o, sr, 'sine', (t) => 880 * (1 + 0.004 * Math.sin(t * 2 * Math.PI * 5)), sw1);
    osc(o, sr, 'sine', (t) => 1320 * (1 + 0.004 * Math.sin(t * 2 * Math.PI * 4.5)), sw2);
  });
}

function ambienceTemple(sr: number, rng: Rng): Float32Array {
  return ambienceFrame(sr, (o, n) => {
    // low turbines: blade passing on integer cycles per loop, two machines beating slowly against each other
    osc(o, sr, 'sine', 45, lfo(n, sr, 0.25, 0.42, 0.12));
    osc(o, sr, 'triangle', 67.5, lfo(n, sr, 0.375, 0.2, 0.08, 1.1));
    osc(o, sr, 'sine', 67.75, 0.13);
    osc(o, sr, 'sine', 135, 0.07);
    const body = pinkNoise(n, rng);
    biquad(body, 'lowpass', sr, 210, 0.9);
    addShaped(o, body, 1.5, lfo(n, sr, 1.5, 0.65, 0.35)); // the big rotor passes 12 times per loop
    // wind drawn through the tall corridors: two bands that answer each other
    const gust = smoothRandom(n, sr, 0.28, rng);
    const pull = smoothRandom(n, sr, 0.2, rng);
    const low = pinkNoise(n, rng);
    biquadFn(low, 'bandpass', sr, (t) => 380 * Math.pow(2, 0.9 * pull[Math.min(n - 1, Math.round(t * sr))]!), 0.9);
    addShaped(o, low, 1.9, mapCurve(gust, 0.5, 0.45));
    const high = pinkNoise(n, rng);
    biquadFn(high, 'bandpass', sr, (t) => 1500 * Math.pow(2, 0.7 * pull[(Math.round(t * sr) + (n >> 1)) % n]!), 1.4);
    addShaped(o, high, 0.55, mapCurve(gust, 0.4, 0.4, Math.round(n / 2)));
    // stone slits sounding like stopped pipes, only on the swell
    for (const [hz, rate, gain, phase] of [[196, 0.25, 0.06, 0.4], [294, 0.375, 0.035, 2.1], [440, 0.125, 0.02, 4]] as const) {
      const swell = lfo(n, sr, rate, 0.5, 0.5, phase);
      for (let i = 0; i < n; i++) swell[i] = gain * swell[i]! * swell[i]!;
      osc(o, sr, 'sine', hz, swell);
    }
    // a far bronze bell, stirred twice per loop
    for (const [st, k] of [[2.1, 0.05], [5.9, 0.035]] as const) ping(o, sr, 233, 1.1, k, st, [1, 2.4, 3.9]);
    biquad(o, 'lowpass', sr, 4800, 0.7);
  });
}

function ambienceDistrict(sr: number, rng: Rng): Float32Array {
  return ambienceFrame(sr, (o, n) => {
    // far traffic: a low bed with three slow passes, each louder and brighter in its middle
    const bed = pinkNoise(n, rng);
    biquad(bed, 'lowpass', sr, 260, 0.7);
    addShaped(o, bed, 1.5, lfo(n, sr, 0.25, 0.7, 0.2));
    for (const [rate, phase, hz] of [[0.125, 0.6, 420], [0.125, 3.4, 620], [0.25, 5.1, 330]] as const) {
      const pass = pinkNoise(n, rng);
      biquad(pass, 'bandpass', sr, hz, 0.8);
      const swell = lfo(n, sr, rate, 0.5, 0.5, phase);
      for (let i = 0; i < n; i++) swell[i] = swell[i]! ** 4;
      addShaped(o, pass, 1.5, swell);
    }
    // wet air between the houses
    const air = noiseHP(n, rng, sr, 2600);
    lowpass1(air, sr, 5200);
    addShaped(o, air, 0.07, mapCurve(smoothRandom(n, sr, 0.25, rng), 0.7, 0.3));
    // neon transformers: mains hum with its harmonics, one tube flutters softly
    osc(o, sr, 'sine', 100, 0.1);
    osc(o, sr, 'sine', 200, 0.075);
    osc(o, sr, 'triangle', 400, lfo(n, sr, 0.5, 0.022, 0.012));
    osc(o, sr, 'sine', 700, lfo(n, sr, 6.25, 0.008, 0.006, 1));
    // drops from gutters and fire escapes onto sheet metal and puddles, kept clear of the loop seam
    for (let i = 0; i < 26; i++) {
      const at = 0.15 + rng.float() * (AMB_LOOP - 0.6), hz = 900 + rng.float() * 2100;
      ping(o, sr, hz, 0.05 + rng.float() * 0.09, 0.03 + rng.float() * 0.06, at, [1, 1.52]);
    }
    biquad(o, 'lowpass', sr, 5600, 0.7);
  });
}

function ambienceArchive(sr: number, rng: Rng): Float32Array {
  return ambienceFrame(sr, (o, n) => {
    // the weight of the water: a muffled bed that swells like a slow breath, two beating lows underneath
    const deep = pinkNoise(n, rng);
    biquad(deep, 'lowpass', sr, 150, 0.8);
    addShaped(o, deep, 2.3, lfo(n, sr, 0.125, 0.7, 0.3));
    osc(o, sr, 'sine', 48, lfo(n, sr, 0.25, 0.3, 0.1));
    osc(o, sr, 'sine', 48.25, 0.12);
    osc(o, sr, 'sine', 72, lfo(n, sr, 0.125, 0.1, 0.05, 2));
    // current along the dome
    const drift = smoothRandom(n, sr, 0.2, rng);
    const flow = pinkNoise(n, rng);
    biquadFn(flow, 'bandpass', sr, (t) => 300 * Math.pow(2, 0.8 * drift[Math.min(n - 1, Math.round(t * sr))]!), 1);
    addShaped(o, flow, 1.0, mapCurve(drift, 0.45, 0.35));
    // ribs that creak: a rough, slowly bending tone with loose partials, twice per loop
    for (const [st, hz, len, k] of [[1.3, 92, 1.5, 0.3], [5.1, 71, 1.9, 0.26]] as const) {
      const creak = alloc(sr, len);
      const shape = (t: number): number => Math.sin((Math.PI * t) / len) ** 2;
      const bend = (t: number): number => hz * (1 + 0.18 * Math.sin(t * 2.3) + 0.05 * Math.sin(t * 17));
      osc(creak, sr, 'saw', bend, (t) => 0.32 * shape(t) * (0.55 + 0.45 * Math.sin(t * 2 * Math.PI * 23)));
      osc(creak, sr, 'sine', (t) => bend(t) * 3.7, (t) => 0.14 * shape(t));
      biquad(creak, 'bandpass', sr, 420, 1.1);
      echo(creak, sr, 0.27, 0.4, 0.4);
      mixInto(o, creak, k * 2.2, Math.round(st * sr));
    }
    // a call far outside, more felt than heard
    const call = alloc(sr, 2.2);
    osc(call, sr, 'sine', (t) => 155 + 60 * Math.sin((Math.PI * t) / 2.2), (t) => 0.35 * Math.sin((Math.PI * t) / 2.2) ** 2);
    echo(call, sr, 0.35, 0.45, 0.5);
    mixInto(o, call, 0.17, Math.round(3.1 * sr));
    // single drops into the reading room, each with the hall behind it
    for (const [st, hz] of [[0.6, 1150], [2.5, 1480], [4.4, 980], [6.7, 1310], [7.05, 1720]] as const) {
      const drop = alloc(sr, 0.7);
      osc(drop, sr, 'sine', (t) => hz * (1 + 0.5 * Math.min(1, t / 0.05)), (t) => 0.5 * envAD(t, 0.002, 0.05));
      echo(drop, sr, 0.16, 0.42, 0.55);
      mixInto(o, drop, 0.2, Math.round(st * sr));
    }
    biquad(o, 'lowpass', sr, 3600, 0.7);
  });
}

function ambienceCaravan(sr: number, rng: Rng): Float32Array {
  return ambienceFrame(sr, (o, n) => {
    // dry evening wind in the canyon: a broad bed, and gusts that sweep up and down over the rock
    const bed = pinkNoise(n, rng);
    biquad(bed, 'lowpass', sr, 320, 0.7);
    addShaped(o, bed, 1.3, lfo(n, sr, 0.25, 0.6, 0.25, 0.7));
    const gust = smoothRandom(n, sr, 0.24, rng);
    const wind = pinkNoise(n, rng);
    biquadFn(wind, 'bandpass', sr, (t) => 520 * Math.pow(2, 1.1 * gust[Math.min(n - 1, Math.round(t * sr))]!), 1.5);
    addShaped(o, wind, 2.1, mapCurve(gust, 0.45, 0.45));
    // sand hissing along the hull, only on the gusts
    const sand = noiseHP(n, rng, sr, 3000);
    const hiss = mapCurve(gust, 0.35, 0.45);
    for (let i = 0; i < n; i++) hiss[i] = hiss[i]! * hiss[i]!;
    addShaped(o, sand, 0.09, hiss);
    // the main engine still idles far below: two lows that beat with its light
    osc(o, sr, 'sine', 55, lfo(n, sr, 0.5, 0.16, 0.1));
    osc(o, sr, 'sine', 55.5, 0.09);
    // hot metal that cools: short dry ticks in small groups, some of them ring through the hull
    for (const at of [0.7, 1.9, 3.6, 4.5, 6.2, 7.1]) {
      const knocks = 2 + rng.int(4);
      for (let k = 0; k < knocks; k++) {
        const hz = 1300 + rng.float() * 1900;
        ping(o, sr, hz, 0.02 + rng.float() * 0.03, 0.08 + rng.float() * 0.09, at + k * (0.05 + rng.float() * 0.09), [1, 2.76]);
      }
    }
    // one long groan of the broken spine
    const groan = alloc(sr, 1.6);
    const swell = (t: number): number => Math.sin((Math.PI * t) / 1.6) ** 2;
    osc(groan, sr, 'saw', (t) => 118 * (1 - 0.16 * t + 0.03 * Math.sin(t * 21)), (t) => 0.4 * swell(t) * (0.6 + 0.4 * Math.sin(t * 2 * Math.PI * 17)));
    biquad(groan, 'bandpass', sr, 620, 1.6);
    echo(groan, sr, 0.23, 0.4, 0.45);
    mixInto(o, groan, 0.5, Math.round(5 * sr));
    // bells of a caravan far away, uneven like the step of animals
    for (const [at, hz, k] of [[0.9, 784, 0.05], [1.32, 659, 0.035], [2.1, 784, 0.04], [2.47, 988, 0.025], [3.95, 659, 0.045], [4.3, 784, 0.03], [6.55, 988, 0.03], [6.9, 659, 0.028]] as const) {
      ping(o, sr, hz, 0.55, k, at, [1, 2.74, 5.4]);
    }
    biquad(o, 'lowpass', sr, 5000, 0.7);
  });
}
function ambienceLobby(sr: number, rng: Rng): Float32Array {
  return ambienceFrame(sr, (o, n) => {
    // calm hall hum: detuned sines with slow tremolo + soft filtered air
    const f = [110, 165, 220, 330];
    for (let i = 0; i < f.length; i++) {
      const hz = 0.25 + i * 0.125; // 2..5 cycles per loop
      const k = 0.35 / (1 + i * 0.5);
      const trem = lfo(n, sr, hz, k * 0.7, k * 0.3, i);
      osc(o, sr, 'sine', f[i]!, trem);
      if (i < 2) osc(o, sr, 'sine', f[i]! + 0.25, trem); // slow beating partner
    }
    const air = pinkNoise(n, rng);
    biquad(air, 'bandpass', sr, 900, 0.5);
    addShaped(o, air, 0.7, mapCurve(smoothRandom(n, sr, 0.2, rng), 0.6, 0.4));
    for (const [st, fr] of [[1.4, 1318.5], [4.2, 1568], [6.5, 1174.7]] as const) {
      const sp = alloc(sr, 1.8);
      osc(sp, sr, 'sine', fr, (t) => 0.4 * envAD(t, 0.01, 0.25));
      echo(sp, sr, 0.3, 0.4, 0.5);
      mixInto(o, sp, 0.18, Math.round(st * sr));
    }
    biquad(o, 'lowpass', sr, 5000, 0.7);
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Table

export const RECIPES: Readonly<Record<SfxId, Recipe>> = {
  pulse_fire: { duration: 0.24, variants: 3, render: pulseFire, gain: 0.55, priority: 70, ref: 2.5, maxVoices: 8 },
  shotgun_fire: { duration: 1.0, variants: 1, render: shotgunFire, gain: 0.95, priority: 75, ref: 4, maxVoices: 4 },
  shotgun_pump: { duration: 0.42, variants: 1, render: shotgunPump, gain: 0.6, priority: 60, ref: 2, maxVoices: 3 },
  plasma_fire: { duration: 0.34, variants: 2, render: plasmaFire, gain: 0.6, priority: 70, ref: 2.5, maxVoices: 8 },
  plasma_impact: { duration: 0.34, variants: 1, render: plasmaImpact, gain: 0.6, priority: 50, ref: 2.5, maxVoices: 6 },
  rocket_fire: { duration: 0.95, variants: 1, render: rocketFire, gain: 0.9, priority: 75, ref: 4, maxVoices: 4 },
  rocket_flight: { duration: 0.6, variants: 1, render: rocketFlight, loop: true, gain: 0.4, priority: 65, ref: 3, maxVoices: 4 },
  explosion: { duration: 1.8, variants: 2, render: explosion, gain: 1.0, priority: 80, ref: 6, maxVoices: 4 },
  rail_fire: { duration: 1.0, variants: 1, render: railFire, gain: 0.9, priority: 75, ref: 4, maxVoices: 3 },
  rail_charge: { duration: 1.4, variants: 1, render: railCharge, gain: 0.3, priority: 60, ref: 2, maxVoices: 1 },
  rail_ready: { duration: 0.26, variants: 1, render: railReady, gain: 0.45, priority: 60, ref: 2, maxVoices: 2 },
  impact_metal: { duration: 0.28, variants: 3, render: impactMetal, gain: 0.4, priority: 50, ref: 1.5, maxVoices: 6 },
  impact_energy: { duration: 0.3, variants: 1, render: impactEnergy, gain: 0.4, priority: 50, ref: 1.5, maxVoices: 6 },
  ricochet: { duration: 0.45, variants: 2, render: ricochet, gain: 0.3, priority: 45, ref: 1.5, maxVoices: 3 },
  weapon_switch: { duration: 0.17, variants: 1, render: weaponSwitch, gain: 0.45, priority: 60, ref: 1.5, maxVoices: 2 },
  weapon_raise: { duration: 0.22, variants: 1, render: weaponRaise, gain: 0.55, priority: 60, ref: 1.5, maxVoices: 2 },
  dry_fire: { duration: 0.13, variants: 1, render: dryFire, gain: 0.45, priority: 60, ref: 1.5, maxVoices: 2 },
  reload_start: { duration: 0.32, variants: 1, render: reloadStart, gain: 0.45, priority: 55, ref: 1.5, maxVoices: 3 },
  reload_end: { duration: 0.34, variants: 1, render: reloadEnd, gain: 0.55, priority: 55, ref: 1.5, maxVoices: 3 },
  footstep_metal: { duration: 0.26, variants: 4, render: footstepMetal, gain: 0.4, priority: 20, ref: 1.5, maxVoices: 6 },
  footstep_grate: { duration: 0.3, variants: 4, render: footstepGrate, gain: 0.4, priority: 20, ref: 1.5, maxVoices: 6 },
  footstep_concrete: { duration: 0.22, variants: 4, render: footstepConcrete, gain: 0.34, priority: 20, ref: 1.5, maxVoices: 6 },
  jump: { duration: 0.28, variants: 1, render: jump, gain: 0.4, priority: 30, ref: 1.5, maxVoices: 3 },
  land: { duration: 0.34, variants: 1, render: land, gain: 0.45, priority: 30, ref: 1.5, maxVoices: 3 },
  jumppad: { duration: 0.85, variants: 1, render: jumppad, gain: 0.5, priority: 40, ref: 4, maxVoices: 3 },
  pickup_health: { duration: 0.55, variants: 1, render: pickupHealth, gain: 0.55, priority: 40, ref: 3, maxVoices: 3 },
  pickup_mega: { duration: 1.2, variants: 1, render: pickupMega, gain: 0.7, priority: 45, ref: 6, maxVoices: 2 },
  pickup_armor: { duration: 0.6, variants: 1, render: pickupArmor, gain: 0.6, priority: 40, ref: 3, maxVoices: 3 },
  pickup_shard: { duration: 0.22, variants: 1, render: pickupShard, gain: 0.45, priority: 40, ref: 2, maxVoices: 3 },
  pickup_weapon: { duration: 0.7, variants: 1, render: pickupWeapon, gain: 0.65, priority: 45, ref: 4, maxVoices: 3 },
  pickup_ammo: { duration: 0.36, variants: 1, render: pickupAmmo, gain: 0.5, priority: 40, ref: 3, maxVoices: 3 },
  item_respawn: { duration: 0.6, variants: 1, render: itemRespawn, gain: 0.4, priority: 30, ref: 4, maxVoices: 3 },
  hit_marker: { duration: 0.09, variants: 1, render: hitMarker, gain: 0.5, priority: 90, maxVoices: 2 },
  kill_confirm: { duration: 0.45, variants: 1, render: killConfirm, gain: 0.7, priority: 90, maxVoices: 2 },
  hurt: { duration: 0.4, variants: 2, render: hurt, gain: 0.5, priority: 90, maxVoices: 2 },
  death_bot: { duration: 0.9, variants: 1, render: deathBot, gain: 0.5, priority: 60, ref: 3, maxVoices: 4 },
  respawn: { duration: 0.7, variants: 1, render: respawn, gain: 0.55, priority: 55, ref: 4, maxVoices: 3 },
  ui_hover: { duration: 0.07, variants: 1, render: uiHover, gain: 0.35, priority: 50, maxVoices: 2 },
  ui_click: { duration: 0.12, variants: 1, render: uiClick, gain: 0.5, priority: 50, maxVoices: 2 },
  ui_back: { duration: 0.14, variants: 1, render: uiBack, gain: 0.5, priority: 50, maxVoices: 2 },
  countdown_beep: { duration: 0.26, variants: 1, render: countdownBeep, gain: 0.45, priority: 90, maxVoices: 2 },
  match_start: { duration: 1.0, variants: 1, render: matchStart, gain: 0.7, priority: 90, maxVoices: 1 },
  match_end: { duration: 1.6, variants: 1, render: matchEnd, gain: 0.65, priority: 90, maxVoices: 1 },
  ambience_foundry: { duration: AMB_LOOP, variants: 1, render: ambienceFoundry, loop: true, sampleRate: AMB_SR, gain: 0.7 },
  ambience_reactor: { duration: AMB_LOOP, variants: 1, render: ambienceReactor, loop: true, sampleRate: AMB_SR, gain: 0.5 },
  ambience_spire: { duration: AMB_LOOP, variants: 1, render: ambienceSpire, loop: true, sampleRate: AMB_SR, gain: 0.4 },
  ambience_temple: { duration: AMB_LOOP, variants: 1, render: ambienceTemple, loop: true, sampleRate: AMB_SR, gain: 0.45 },
  ambience_district: { duration: AMB_LOOP, variants: 1, render: ambienceDistrict, loop: true, sampleRate: AMB_SR, gain: 0.45 },
  ambience_archive: { duration: AMB_LOOP, variants: 1, render: ambienceArchive, loop: true, sampleRate: AMB_SR, gain: 0.5 },
  ambience_caravan: { duration: AMB_LOOP, variants: 1, render: ambienceCaravan, loop: true, sampleRate: AMB_SR, gain: 0.5 },
  ambience_lobby: { duration: AMB_LOOP, variants: 1, render: ambienceLobby, loop: true, sampleRate: AMB_SR, gain: 0.55 },
};

export const SFX_IDS: readonly SfxId[] = Object.keys(RECIPES) as SfxId[];

export function isLoopRecipe(id: SfxId): boolean {
  return RECIPES[id].loop === true;
}

/** Sample rate a recipe is rendered at, given the bank's base rate. */
export function recipeSampleRate(id: SfxId, baseSr: number): number {
  return RECIPES[id].sampleRate ?? baseSr;
}

/** Number of samples `render` returns for (id, baseSr). */
export function recipeLength(id: SfxId, baseSr: number): number {
  return samples(recipeSampleRate(id, baseSr), RECIPES[id].duration);
}

/** Deterministic seed for (id, variant). */
export function recipeSeed(id: SfxId, variant: number): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (Math.imul(h ^ (variant + 1), 0x9e3779b1) >>> 0) || 1;
}
