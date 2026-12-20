// Pure DSP on Float32Array (no WebAudio): oscillators, noise, envelopes, RBJ biquads, one-pole filters, distortion,
// reverb tail, mixing and normalisation (ARCHITECTURE §10.2). Everything is deterministic given the Rng.
import type { Rng } from '../../core/rng';

export const TWO_PI = Math.PI * 2;

export type Shape = 'sine' | 'saw' | 'square' | 'triangle';
export type FilterKind = 'lowpass' | 'highpass' | 'bandpass' | 'notch' | 'peaking' | 'lowshelf' | 'highshelf';
/** A constant, a function of time in seconds, or a per-sample array (index 0 = start of the layer). */
export type Param = number | ((t: number) => number) | Float32Array;

// ---------------------------------------------------------------------------------------------------------------
// Buffers and measurement

export function samples(sr: number, seconds: number): number {
  return Math.max(1, Math.round(sr * seconds));
}

export function alloc(sr: number, seconds: number): Float32Array {
  return new Float32Array(samples(sr, seconds));
}

export function peak(buf: Float32Array): number {
  let p = 0;
  for (let i = 0; i < buf.length; i++) {
    const a = Math.abs(buf[i]!);
    if (a > p) p = a;
  }
  return p;
}

export function rms(buf: Float32Array): number {
  if (buf.length === 0) return 0;
  let s = 0;
  for (let i = 0; i < buf.length; i++) s += buf[i]! * buf[i]!;
  return Math.sqrt(s / buf.length);
}

export function dbToLin(db: number): number {
  return Math.pow(10, db / 20);
}

export function linToDb(x: number): number {
  return 20 * Math.log10(Math.max(x, 1e-9));
}

export function isFiniteBuffer(buf: Float32Array): boolean {
  for (let i = 0; i < buf.length; i++) if (!Number.isFinite(buf[i]!)) return false;
  return true;
}

// ---------------------------------------------------------------------------------------------------------------
// Envelopes and sweeps (pure functions of time)

/** Exponential decay with time constant `tau` (1 → 1/e at t = tau). */
export function envExp(t: number, tau: number): number {
  return t < 0 ? 0 : Math.exp(-t / tau);
}

/** Linear attack over `a` seconds, then exponential decay with time constant `tau`. */
export function envAD(t: number, a: number, tau: number): number {
  if (t < 0) return 0;
  if (t < a) return t / a;
  return Math.exp(-(t - a) / tau);
}

/** Classic ADSR; total note length `hold` (time at which release starts), release `r`. */
export function adsr(t: number, a: number, d: number, s: number, r: number, hold: number): number {
  if (t < 0) return 0;
  if (t < a) return t / a;
  if (t < a + d) return 1 - (1 - s) * ((t - a) / d);
  if (t < hold) return s;
  if (t < hold + r) return s * (1 - (t - hold) / r);
  return 0;
}

/** Exponential sweep f0 → f1 over `dur` seconds (clamped after). */
export function expSweep(t: number, f0: number, f1: number, dur: number): number {
  const k = t <= 0 ? 0 : t >= dur ? 1 : t / dur;
  return f0 * Math.pow(f1 / f0, k);
}

/** Linear interpolation helper. */
export function lerp(a: number, b: number, k: number): number {
  return a + (b - a) * k;
}

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

// ---------------------------------------------------------------------------------------------------------------
// Noise

export function whiteNoise(len: number, rng: Rng): Float32Array {
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) out[i] = rng.float() * 2 - 1;
  return out;
}

/** Pink-ish noise (Paul Kellet's economy filter), roughly ±1. */
export function pinkNoise(len: number, rng: Rng): Float32Array {
  const out = new Float32Array(len);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < len; i++) {
    const w = rng.float() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.016898;
    out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
    b6 = w * 0.115926;
  }
  return out;
}

/** Sparse random clicks (crackle): `density` expected clicks per second, decaying amplitude via `amp(t)`. */
export function crackle(sr: number, len: number, rng: Rng, density: number, amp: (t: number) => number): Float32Array {
  const out = new Float32Array(len);
  const p = density / sr;
  for (let i = 0; i < len; i++) {
    if (rng.float() < p) {
      const a = amp(i / sr) * (rng.float() * 2 - 1);
      out[i] = a;
      if (i + 1 < len) out[i + 1] = -a * 0.6;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Oscillators (additive into `out`)

function polyBlep(t: number, dt: number): number {
  if (t < dt) {
    const x = t / dt;
    return x + x - x * x - 1;
  }
  if (t > 1 - dt) {
    const x = (t - 1) / dt;
    return x * x + x + x + 1;
  }
  return 0;
}

/** Waveform value for phase in [0, 1) with band-limiting for saw / square. `dt` = frequency / sampleRate. */
function wave(shape: Shape, ph: number, dt: number): number {
  switch (shape) {
    case 'sine': return Math.sin(ph * TWO_PI);
    case 'saw': return 2 * ph - 1 - polyBlep(ph, dt);
    case 'square': {
      let v = ph < 0.5 ? 1 : -1;
      v += polyBlep(ph, dt);
      const p2 = ph + 0.5 >= 1 ? ph - 0.5 : ph + 0.5;
      v -= polyBlep(p2, dt);
      return v;
    }
    case 'triangle': return 4 * Math.abs(ph - 0.5) - 1;
  }
}

export interface OscOptions {
  /** Start offset in seconds. */
  start?: number;
  /** Duration in seconds (default: until the end of the buffer). */
  dur?: number;
  /** Initial phase in cycles. */
  phase?: number;
}

/** Adds an oscillator with time-varying frequency (Hz) and amplitude (phase accumulator). */
export function osc(out: Float32Array, sr: number, shape: Shape, freq: Param, amp: Param, o: OscOptions = {}): void {
  const s0 = Math.max(0, Math.round((o.start ?? 0) * sr));
  const s1 = o.dur === undefined ? out.length : Math.min(out.length, s0 + Math.round(o.dur * sr));
  let ph = o.phase ?? 0;
  const fConst = typeof freq === 'number';
  const fArr = typeof freq !== 'number' && typeof freq !== 'function';
  const aConst = typeof amp === 'number';
  const aArr = typeof amp !== 'number' && typeof amp !== 'function';
  const f0 = fConst ? (freq as number) : 0;
  const a0 = aConst ? (amp as number) : 0;
  const isSine = shape === 'sine';
  const inv = 1 / sr;
  for (let i = s0; i < s1; i++) {
    const k = i - s0;
    const f = fConst ? f0 : fArr ? (freq as Float32Array)[k]! : (freq as (t: number) => number)(k * inv);
    const a = aConst ? a0 : aArr ? (amp as Float32Array)[k]! : (amp as (t: number) => number)(k * inv);
    out[i] = out[i]! + a * (isSine ? Math.sin(ph * TWO_PI) : wave(shape, ph, Math.min(0.49, Math.abs(f) * inv)));
    ph += f * inv;
    ph -= Math.floor(ph);
  }
}

/** Adds a two-operator FM voice: carrier at `freq`, modulator at `freq * ratio` with modulation index `index(t)`. */
export function fm(out: Float32Array, sr: number, freq: Param, ratio: number, index: Param, amp: Param, o: OscOptions = {}): void {
  const s0 = Math.max(0, Math.round((o.start ?? 0) * sr));
  const s1 = o.dur === undefined ? out.length : Math.min(out.length, s0 + Math.round(o.dur * sr));
  let pc = 0, pm = 0;
  for (let i = s0; i < s1; i++) {
    const t = (i - s0) / sr;
    const k = i - s0;
    const f = typeof freq === 'number' ? freq : typeof freq === 'function' ? freq(t) : freq[k]!;
    const idx = typeof index === 'number' ? index : typeof index === 'function' ? index(t) : index[k]!;
    const a = typeof amp === 'number' ? amp : typeof amp === 'function' ? amp(t) : amp[k]!;
    out[i] = out[i]! + a * Math.sin(pc * TWO_PI + idx * Math.sin(pm * TWO_PI));
    pc += f / sr; pc -= Math.floor(pc);
    pm += (f * ratio) / sr; pm -= Math.floor(pm);
  }
}

/** Adds shaped noise (a pre-generated noise buffer scaled by `amp(t)`), optionally offset in time. */
export function addNoise(out: Float32Array, sr: number, noise: Float32Array, amp: Param, start = 0, dur?: number): void {
  const s0 = Math.max(0, Math.round(start * sr));
  const s1 = dur === undefined ? out.length : Math.min(out.length, s0 + Math.round(dur * sr));
  for (let i = s0; i < s1 && i - s0 < noise.length; i++) {
    const k = i - s0;
    const a = typeof amp === 'number' ? amp : typeof amp === 'function' ? amp(k / sr) : amp[k]!;
    out[i] = out[i]! + noise[k]! * a;
  }
}

/** Multiplies `buf` by an envelope function of time (from `start`, silence before). */
export function applyEnv(buf: Float32Array, sr: number, env: (t: number) => number, start = 0): Float32Array {
  const s0 = Math.round(start * sr);
  for (let i = 0; i < buf.length; i++) buf[i] = i < s0 ? 0 : buf[i]! * env((i - s0) / sr);
  return buf;
}

// ---------------------------------------------------------------------------------------------------------------
// Filters

interface Coef { b0: number; b1: number; b2: number; a1: number; a2: number }

/** RBJ cookbook coefficients (normalised by a0). `q` is Q (bandwidth for peaking), `gainDb` for peaking / shelves. */
export function biquadCoefs(kind: FilterKind, sr: number, freq: number, q: number, gainDb = 0, out?: Coef): Coef {
  const f = clamp(freq, 10, sr * 0.45);
  const Q = Math.max(0.1, q);
  const w0 = (TWO_PI * f) / sr;
  const cw = Math.cos(w0), sw = Math.sin(w0);
  const alpha = sw / (2 * Q);
  const A = Math.pow(10, gainDb / 40);
  let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
  switch (kind) {
    case 'lowpass': b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; break;
    case 'highpass': b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; break;
    case 'bandpass': b0 = alpha; b1 = 0; b2 = -alpha; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; break; // 0 dB peak
    case 'notch': b0 = 1; b1 = -2 * cw; b2 = 1; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; break;
    case 'peaking': b0 = 1 + alpha * A; b1 = -2 * cw; b2 = 1 - alpha * A; a0 = 1 + alpha / A; a1 = -2 * cw; a2 = 1 - alpha / A; break;
    case 'lowshelf': {
      const sq = 2 * Math.sqrt(A) * alpha;
      b0 = A * (A + 1 - (A - 1) * cw + sq); b1 = 2 * A * (A - 1 - (A + 1) * cw); b2 = A * (A + 1 - (A - 1) * cw - sq);
      a0 = A + 1 + (A - 1) * cw + sq; a1 = -2 * (A - 1 + (A + 1) * cw); a2 = A + 1 + (A - 1) * cw - sq;
      break;
    }
    case 'highshelf': {
      const sq = 2 * Math.sqrt(A) * alpha;
      b0 = A * (A + 1 + (A - 1) * cw + sq); b1 = -2 * A * (A - 1 + (A + 1) * cw); b2 = A * (A + 1 + (A - 1) * cw - sq);
      a0 = A + 1 - (A - 1) * cw + sq; a1 = 2 * (A - 1 - (A + 1) * cw); a2 = A + 1 - (A - 1) * cw - sq;
      break;
    }
  }
  const c = out ?? { b0: 0, b1: 0, b2: 0, a1: 0, a2: 0 };
  c.b0 = b0 / a0; c.b1 = b1 / a0; c.b2 = b2 / a0; c.a1 = a1 / a0; c.a2 = a2 / a0;
  return c;
}

/** In-place biquad (direct form I → transposed II). Returns `buf`. */
export function biquad(buf: Float32Array, kind: FilterKind, sr: number, freq: number, q = 0.707, gainDb = 0): Float32Array {
  const c = biquadCoefs(kind, sr, freq, q, gainDb);
  let z1 = 0, z2 = 0;
  for (let i = 0; i < buf.length; i++) {
    const x = buf[i]!;
    const y = c.b0 * x + z1;
    z1 = c.b1 * x - c.a1 * y + z2;
    z2 = c.b2 * x - c.a2 * y;
    buf[i] = y;
  }
  return buf;
}

/**
 * In-place biquad with exponentially swept centre frequency f0 → f1 over `dur` seconds from `start` (coefficients
 * re-evaluated every 16 samples; state kept, which is stable for slowly varying coefficients). Before `start` the
 * filter sits at f0, after `start + dur` at f1.
 */
export function biquadSweep(buf: Float32Array, kind: FilterKind, sr: number, f0: number, f1: number, dur: number, q = 0.707, gainDb = 0, start = 0): Float32Array {
  const c: Coef = { b0: 0, b1: 0, b2: 0, a1: 0, a2: 0 };
  let z1 = 0, z2 = 0;
  const step = 16;
  for (let i = 0; i < buf.length; i++) {
    if ((i & (step - 1)) === 0) biquadCoefs(kind, sr, expSweep(i / sr - start, f0, f1, dur), q, gainDb, c);
    const x = buf[i]!;
    const y = c.b0 * x + z1;
    z1 = c.b1 * x - c.a1 * y + z2;
    z2 = c.b2 * x - c.a2 * y;
    buf[i] = y;
  }
  return buf;
}

/** In-place biquad whose cutoff is a function of time (Hz). */
export function biquadFn(buf: Float32Array, kind: FilterKind, sr: number, freqAt: (t: number) => number, q = 0.707, gainDb = 0): Float32Array {
  const c: Coef = { b0: 0, b1: 0, b2: 0, a1: 0, a2: 0 };
  let z1 = 0, z2 = 0;
  for (let i = 0; i < buf.length; i++) {
    if ((i & 15) === 0) biquadCoefs(kind, sr, freqAt(i / sr), q, gainDb, c);
    const x = buf[i]!;
    const y = c.b0 * x + z1;
    z1 = c.b1 * x - c.a1 * y + z2;
    z2 = c.b2 * x - c.a2 * y;
    buf[i] = y;
  }
  return buf;
}

export function lowpass1(buf: Float32Array, sr: number, fc: number): Float32Array {
  const a = 1 - Math.exp((-TWO_PI * clamp(fc, 1, sr * 0.45)) / sr);
  let y = 0;
  for (let i = 0; i < buf.length; i++) {
    y += a * (buf[i]! - y);
    buf[i] = y;
  }
  return buf;
}

export function highpass1(buf: Float32Array, sr: number, fc: number): Float32Array {
  const a = 1 - Math.exp((-TWO_PI * clamp(fc, 1, sr * 0.45)) / sr);
  let y = 0;
  for (let i = 0; i < buf.length; i++) {
    const x = buf[i]!;
    y += a * (x - y);
    buf[i] = x - y;
  }
  return buf;
}

/** Removes DC offset (one-pole high-pass at ~15 Hz). */
export function dcBlock(buf: Float32Array, sr: number): Float32Array {
  return highpass1(buf, sr, 15);
}

// ---------------------------------------------------------------------------------------------------------------
// Distortion

/** tanh waveshaper, normalised so that full scale stays full scale. */
export function drive(buf: Float32Array, amount: number): Float32Array {
  const n = Math.tanh(amount);
  for (let i = 0; i < buf.length; i++) buf[i] = Math.tanh(buf[i]! * amount) / n;
  return buf;
}

/** Hard clip to ±limit. */
export function hardClip(buf: Float32Array, limit: number): Float32Array {
  for (let i = 0; i < buf.length; i++) buf[i] = clamp(buf[i]!, -limit, limit);
  return buf;
}

/** Bit depth reduction + sample-and-hold downsampling. */
export function bitCrush(buf: Float32Array, bits: number, hold = 1): Float32Array {
  const levels = Math.pow(2, Math.max(1, bits) - 1);
  let held = 0;
  for (let i = 0; i < buf.length; i++) {
    if (i % Math.max(1, hold) === 0) held = Math.round(buf[i]! * levels) / levels;
    buf[i] = held;
  }
  return buf;
}

// ---------------------------------------------------------------------------------------------------------------
// Time effects

/** Feedback echo (in place). */
export function echo(buf: Float32Array, sr: number, delaySec: number, feedback: number, mix: number): Float32Array {
  const d = Math.max(1, Math.round(delaySec * sr));
  const line = new Float32Array(d);
  let w = 0;
  for (let i = 0; i < buf.length; i++) {
    const x = buf[i]!;
    const wet = line[w]!;
    line[w] = x + wet * feedback;
    buf[i] = x + wet * mix;
    w = w + 1 === d ? 0 : w + 1;
  }
  return buf;
}

/**
 * Small Schroeder reverb (4 damped combs + 2 allpass), in place. `decay` = RT60 in seconds, `wet` = mix of the
 * reverberated signal added to the dry signal, `size` scales the delay lengths. The buffer must already contain
 * room for the tail (silence at the end); it is not extended.
 */
export function reverb(buf: Float32Array, sr: number, decay: number, wet: number, size = 1, damp = 0.35): Float32Array {
  const len0 = Math.max(8, Math.round(29.7e-3 * size * sr));
  const len1 = Math.max(8, Math.round(37.1e-3 * size * sr));
  const len2 = Math.max(8, Math.round(41.1e-3 * size * sr));
  const len3 = Math.max(8, Math.round(43.7e-3 * size * sr));
  const l0 = new Float32Array(len0), l1 = new Float32Array(len1), l2 = new Float32Array(len2), l3 = new Float32Array(len3);
  const rt = Math.max(0.05, decay);
  const fb0 = Math.pow(10, (-3 * len0) / sr / rt), fb1 = Math.pow(10, (-3 * len1) / sr / rt);
  const fb2 = Math.pow(10, (-3 * len2) / sr / rt), fb3 = Math.pow(10, (-3 * len3) / sr / rt);
  const apLen0 = Math.max(4, Math.round(5.0e-3 * sr));
  const apLen1 = Math.max(4, Math.round(1.7e-3 * sr));
  const a0 = new Float32Array(apLen0), a1 = new Float32Array(apLen1);
  let p0 = 0, p1 = 0, p2 = 0, p3 = 0, q0 = 0, q1 = 0;
  let s0 = 0, s1 = 0, s2 = 0, s3 = 0;
  const d1 = 1 - damp;
  for (let i = 0; i < buf.length; i++) {
    const x = buf[i]! * 0.25;
    const y0 = l0[p0]!, y1 = l1[p1]!, y2 = l2[p2]!, y3 = l3[p3]!;
    s0 += d1 * (y0 - s0); s1 += d1 * (y1 - s1); s2 += d1 * (y2 - s2); s3 += d1 * (y3 - s3);
    l0[p0] = x + s0 * fb0; l1[p1] = x + s1 * fb1; l2[p2] = x + s2 * fb2; l3[p3] = x + s3 * fb3;
    if (++p0 === len0) p0 = 0;
    if (++p1 === len1) p1 = 0;
    if (++p2 === len2) p2 = 0;
    if (++p3 === len3) p3 = 0;
    let acc = y0 + y1 + y2 + y3;
    const da = a0[q0]!;
    const va = acc + da * 0.7;
    a0[q0] = va;
    acc = da - va * 0.7;
    if (++q0 === apLen0) q0 = 0;
    const db = a1[q1]!;
    const vb = acc + db * 0.7;
    a1[q1] = vb;
    acc = db - vb * 0.7;
    if (++q1 === apLen1) q1 = 0;
    buf[i] = buf[i]! + acc * wet;
  }
  return buf;
}

// ---------------------------------------------------------------------------------------------------------------
// Mixing, fades, normalisation, loops

/** dst[offset + i] += src[i] * gain (clipped to the length of dst). */
export function mixInto(dst: Float32Array, src: Float32Array, gain = 1, offsetSamples = 0): Float32Array {
  const start = Math.max(0, offsetSamples);
  for (let i = 0; i < src.length; i++) {
    const j = start + i;
    if (j >= dst.length) break;
    dst[j] = dst[j]! + src[i]! * gain;
  }
  return dst;
}

export function scale(buf: Float32Array, gain: number): Float32Array {
  for (let i = 0; i < buf.length; i++) buf[i] = buf[i]! * gain;
  return buf;
}

export function fadeIn(buf: Float32Array, n: number): Float32Array {
  const m = Math.min(n, buf.length);
  for (let i = 0; i < m; i++) buf[i] = buf[i]! * (i / m);
  return buf;
}

/** Cosine-shaped fade over the last `n` samples (guarantees the buffer ends at exactly 0). */
export function fadeOut(buf: Float32Array, n: number): Float32Array {
  const m = Math.min(n, buf.length);
  for (let i = 0; i < m; i++) {
    const g = 0.5 + 0.5 * Math.cos((Math.PI * (i + 1)) / m);
    buf[buf.length - m + i] = buf[buf.length - m + i]! * g;
  }
  return buf;
}

/** Scales so that the absolute peak equals `targetDb` dBFS (default −1). Silent buffers are left alone. */
export function normalize(buf: Float32Array, targetDb = -1): Float32Array {
  const p = peak(buf);
  if (p < 1e-9) return buf;
  return scale(buf, dbToLin(targetDb) / p);
}

/**
 * Seamless loop: `buf` has length N + X (X = crossfade samples of extra material at the end). Returns N samples whose
 * head is an equal-power blend of the head and the extra tail, so out[N − 1] → out[0] continues buf[N − 1] → buf[N].
 */
export function makeLoop(buf: Float32Array, xfade: number): Float32Array {
  const n = buf.length - xfade;
  const out = buf.slice(0, n);
  for (let i = 0; i < xfade; i++) {
    const a = (i / xfade) * (Math.PI / 2);
    out[i] = buf[i]! * Math.sin(a) + buf[n + i]! * Math.cos(a);
  }
  return out;
}

/** `base + depth * sin(2π hz t + phase)` as a per-sample array (cheap LFO for `osc` / `addNoise` amplitudes). */
export function lfo(len: number, sr: number, hz: number, base: number, depth: number, phase = 0): Float32Array {
  const out = new Float32Array(len);
  const w = (TWO_PI * hz) / sr;
  for (let i = 0; i < len; i++) out[i] = base + depth * Math.sin(w * i + phase);
  return out;
}

/** Maps a ±1 curve to `base + depth * curve[(i + shift) % len]` (new array). */
export function mapCurve(curve: Float32Array, base: number, depth: number, shift = 0): Float32Array {
  const n = curve.length;
  const out = new Float32Array(n);
  const sh = ((shift % n) + n) % n;
  for (let i = 0; i < n; i++) out[i] = base + depth * curve[(i + sh) % n]!;
  return out;
}

/** Slow smooth random curve (value noise with cosine interpolation), range ±1. Useful for LFO-like drifts. */
export function smoothRandom(len: number, sr: number, rateHz: number, rng: Rng): Float32Array {
  const out = new Float32Array(len);
  const step = Math.max(1, Math.round(sr / rateHz));
  let a = rng.float() * 2 - 1;
  let b = rng.float() * 2 - 1;
  for (let i = 0; i < len; i++) {
    const k = (i % step) / step;
    const s = (1 - Math.cos(k * Math.PI)) * 0.5;
    out[i] = a + (b - a) * s;
    if ((i + 1) % step === 0) {
      a = b;
      b = rng.float() * 2 - 1;
    }
  }
  return out;
}
