// Building blocks shared by the sound recipes: shaped noise, struck metal, bells, body thumps, room reflections and the final trim.
// Every function draws from the generator it is given, so a sound is the same on every start.
import type { Rng } from '../../core/rng';
import { addNoise, alloc, biquad, dcBlock, envAD, envExp, expSweep, fadeIn, fadeOut, lowpass1, makeLoop, mixInto, normalize, osc, whiteNoise } from './dsp';

export const LEVEL_DB = -1;

/** Fade the end (no click), normalise to −1 dBFS. */
export function finish(buf: Float32Array, sr: number, tailMs = 6): Float32Array {
  fadeIn(buf, Math.max(1, Math.round(sr * 0.0003)));
  fadeOut(buf, Math.round(sr * tailMs * 0.001));
  return normalize(buf, LEVEL_DB);
}

/** Shaped noise layers. */
export function noiseBP(len: number, rng: Rng, sr: number, f: number, q: number): Float32Array {
  return biquad(whiteNoise(len, rng), 'bandpass', sr, f, q);
}
export function noiseHP(len: number, rng: Rng, sr: number, f: number): Float32Array {
  return biquad(whiteNoise(len, rng), 'highpass', sr, f, 0.707);
}
export function noiseLP(len: number, rng: Rng, sr: number, f: number): Float32Array {
  return biquad(whiteNoise(len, rng), 'lowpass', sr, f, 0.707);
}

export const METAL_PARTIALS = [1, 2.76, 5.4, 8.93];

/** Inharmonic metallic ping (bell-like) added at `start`. */
export function ping(out: Float32Array, sr: number, f: number, tau: number, amp: number, start = 0, partials: readonly number[] = METAL_PARTIALS): void {
  for (let p = 0; p < partials.length; p++) {
    const fr = f * partials[p]!;
    if (fr > sr * 0.45) break;
    osc(out, sr, 'sine', fr, (t) => amp * envExp(t, tau / (1 + p * 0.7)) / (1 + p * 0.6), { start, dur: Math.min(tau * 7, out.length / sr - start) });
  }
}

/** Soft bell / pluck note (sine + triangle octave). */
export function bell(out: Float32Array, sr: number, f: number, start: number, tau: number, amp: number): void {
  osc(out, sr, 'sine', f, (t) => amp * envAD(t, 0.003, tau), { start, dur: tau * 6 });
  osc(out, sr, 'triangle', f * 2, (t) => amp * 0.3 * envAD(t, 0.002, tau * 0.5), { start, dur: tau * 4 });
}

export function jitter(rng: Rng, v: number, spread: number): number {
  return 1 + (v - 1) * spread + rng.range(-spread * 0.4, spread * 0.4);
}

export function renderWith(seconds: number, sr: number, fn: (out: Float32Array, n: number) => void): Float32Array {
  const out = alloc(sr, seconds);
  fn(out, out.length);
  return out;
}

/** Struck body with free mode frequencies (Hz), decay (s) and level each: plates, barrels, ceramic. */
export function modes(out: Float32Array, sr: number, list: readonly (readonly [number, number, number])[], amp: number, start = 0): void {
  for (const [f, tau, a] of list) {
    if (f > sr * 0.45) continue;
    osc(out, sr, 'sine', f, (t) => amp * a * envExp(t, tau), { start, dur: Math.min(tau * 7, out.length / sr - start), phase: 0.1 });
  }
}

/** Broadband contact of a few milliseconds: the edge that makes a sound precise. */
export function click(out: Float32Array, sr: number, rng: Rng, hz: number, tau: number, amp: number, start = 0): void {
  const len = Math.min(0.06, tau * 8 + 0.002);
  addNoise(out, sr, noiseHP(Math.ceil(len * sr) + 2, rng, sr, hz), (t) => amp * envExp(t, tau), start, len);
}

/** Falling low sine: the weight under a shot or a step. */
export function thump(out: Float32Array, sr: number, f0: number, f1: number, sweep: number, tau: number, amp: number, start = 0): void {
  osc(out, sr, 'sine', (t) => expSweep(t, f0, f1, sweep), (t) => amp * envAD(t, 0.0015, tau), { start, dur: tau * 7 });
}

/** A few discrete, increasingly dull reflections (seconds, gain): size of the room without the cost of a long reverb. */
export function reflections(buf: Float32Array, sr: number, taps: readonly (readonly [number, number])[], hz: number): void {
  const dry = buf.slice();
  for (const [at, gain] of taps) mixInto(buf, lowpass1(dry, sr, hz), gain, Math.round(at * sr));
}

/** Seamless loop of `seconds` with a crossfaded tail. Tones must fit a whole number of cycles into the loop. */
export function loopOf(sr: number, seconds: number, fade: number, build: (buf: Float32Array, n: number) => void): Float32Array {
  const total = alloc(sr, seconds + fade);
  build(total, total.length);
  dcBlock(total, sr); // before the crossfade: the start-up of the filter lies in the part that is faded out
  return normalize(makeLoop(total, Math.round(fade * sr)), LEVEL_DB);
}

/** out += noise * gain * curve (curve per sample). */
export function addShaped(out: Float32Array, noise: Float32Array, gain: number, curve: Float32Array): void {
  const n = Math.min(out.length, noise.length, curve.length);
  for (let i = 0; i < n; i++) out[i] = out[i]! + noise[i]! * gain * curve[i]!;
}
