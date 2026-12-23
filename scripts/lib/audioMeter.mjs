// Level measurement for the audio scripts, after ITU-R BS.1770: K-weighting, gated integrated loudness, windowed maxima and a
// four times oversampled true peak. Plus WAV writing and a small spectrum. No dependencies.
import { writeFileSync } from 'node:fs';

export const db = (x) => 20 * Math.log10(Math.max(x, 1e-9));
const lufs = (ms) => -0.691 + 10 * Math.log10(Math.max(ms, 1e-12));

function biquad(x, b0, b1, b2, a1, a2) {
  const y = new Float64Array(x.length);
  let z1 = 0, z2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i], o = b0 * v + z1;
    z1 = b1 * v - a1 * o + z2;
    z2 = b2 * v - a2 * o;
    y[i] = o;
  }
  return y;
}

/** Head shelf and high-pass of BS.1770, with the coefficients derived for any sample rate. */
export function kWeight(x, sr) {
  let f = 1681.974450955533, q = 0.7071752369554196, k = Math.tan((Math.PI * f) / sr);
  const vh = 10 ** (3.999843853973347 / 20), vb = vh ** 0.4996667741545416;
  let a0 = 1 + k / q + k * k;
  const s = biquad(x, (vh + (vb * k) / q + k * k) / a0, (2 * (k * k - vh)) / a0, (vh - (vb * k) / q + k * k) / a0, (2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0);
  f = 38.13547087602444; q = 0.5003270373238773; k = Math.tan((Math.PI * f) / sr);
  a0 = 1 + k / q + k * k;
  return biquad(s, 1, -2, 1, (2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0);
}

/** Loudness of each window (seconds, 75 % overlap) over all channels. */
export function windows(channels, sr, seconds) {
  const n = Math.max(1, Math.round(sr * seconds)), hop = Math.max(1, Math.round(n / 4)), len = channels[0].length;
  const cum = channels.map((c) => { const k = kWeight(c, sr), s = new Float64Array(k.length + 1); for (let i = 0; i < k.length; i++) s[i + 1] = s[i] + k[i] * k[i]; return s; });
  const out = [];
  for (let i = 0; i === 0 || i + n <= len; i += hop) {
    const e = Math.min(len, i + n);
    let sum = 0;
    for (const s of cum) sum += (s[e] - s[i]) / n;
    out.push(lufs(sum));
  }
  return out;
}

export function integrated(channels, sr) {
  const w = windows(channels, sr, 0.4), power = (l) => 10 ** ((l + 0.691) / 10);
  const mean = (ls) => lufs(ls.reduce((a, l) => a + power(l), 0) / Math.max(1, ls.length));
  const abs = w.filter((l) => l > -70);
  if (abs.length === 0) return -Infinity;
  const gate = mean(abs) - 10;
  return mean(abs.filter((l) => l > gate));
}

export function samplePeak(channels) {
  let p = 0;
  for (const c of channels) for (let i = 0; i < c.length; i++) { const a = Math.abs(c[i]); if (a > p) p = a; }
  return p;
}

const TAPS = 24;
const PHASES = [1, 2, 3].map((p) => Float64Array.from({ length: TAPS }, (_, i) => {
  const t = i - TAPS / 2 + 1 - p / 4, w = 0.5 + 0.5 * Math.cos((Math.PI * t) / (TAPS / 2 + 1));
  return (t === 0 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t)) * w;
}));
export function truePeak(channels) {
  const sp = samplePeak(channels);
  let p = sp;
  for (const c of channels) for (let i = TAPS; i < c.length - TAPS; i++) {
    if (Math.abs(c[i]) < sp * 0.6 && Math.abs(c[i + 1]) < sp * 0.6) continue;
    for (const h of PHASES) { let s = 0; for (let k = 0; k < TAPS; k++) s += h[k] * c[i + k - TAPS / 2 + 1]; if (Math.abs(s) > p) p = Math.abs(s); }
  }
  return p;
}

export function percentile(list, q) {
  const s = [...list].sort((a, b) => a - b);
  return s.length === 0 ? NaN : s[Math.min(s.length - 1, Math.floor(q * s.length))];
}

/** Energy share (dB relative to the total) per band and the spectral centroid of the loudest 8192 samples. */
export function spectrum(x, sr, bands = [[20, 120], [120, 500], [500, 2000], [2000, 6000], [6000, 16000]]) {
  const N = 8192;
  let best = 0, at = 0, sum = 0;
  for (let i = 0; i < x.length; i++) { sum += x[i] * x[i] - (i >= N ? x[i - N] * x[i - N] : 0); if (sum > best) { best = sum; at = Math.max(0, i - N + 1); } }
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < N; i++) re[i] = (x[at + i] ?? 0);
  fft(re, im);
  let total = 0, weighted = 0;
  const e = bands.map(() => 0);
  for (let k = 1; k < N / 2; k++) {
    const f = (k * sr) / N, p = re[k] ** 2 + im[k] ** 2;
    total += p; weighted += Math.sqrt(p) * f;
    bands.forEach(([a, b], i) => { if (f >= a && f < b) e[i] += p; });
  }
  let mag = 0;
  for (let k = 1; k < N / 2; k++) mag += Math.hypot(re[k], im[k]);
  return { bands: e.map((v) => 10 * Math.log10(Math.max(v / Math.max(total, 1e-20), 1e-9))), centroid: weighted / Math.max(mag, 1e-12) };
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) {
      const c = Math.cos(a * k), s = Math.sin(a * k), p = i + k, q = p + len / 2;
      const r = re[q] * c - im[q] * s, m = re[q] * s + im[q] * c;
      re[q] = re[p] - r; im[q] = im[p] - m; re[p] += r; im[p] += m;
    }
  }
}

/** Summary of a stereo or mono recording. */
export function measure(channels, sr) {
  const over = channels.reduce((n, c) => { for (let i = 0; i < c.length; i++) if (Math.abs(c[i]) > 1) n++; return n; }, 0);
  const m = windows(channels, sr, 0.4), s = windows(channels, sr, 3);
  const r = (v) => Math.round(v * 10) / 10;
  return {
    seconds: r(channels[0].length / sr), integratedLufs: r(integrated(channels, sr)), momentaryMax: r(Math.max(...m)), momentaryMedian: r(percentile(m, 0.5)),
    shortTermMax: r(Math.max(...s)), samplePeakDb: r(db(samplePeak(channels))), truePeakDb: r(db(truePeak(channels))), samplesOverFullScale: over,
  };
}

/** 16 bit PCM. Values above full scale are clipped, as a converter would. */
export function writeWav(path, channels, sr) {
  const n = channels[0].length, c = channels.length, buf = Buffer.alloc(44 + n * c * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * c * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); buf.writeUInt16LE(c, 22); buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * c * 2, 28);
  buf.writeUInt16LE(c * 2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * c * 2, 40);
  for (let i = 0, o = 44; i < n; i++) for (const ch of channels) { buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, ch[i])) * 32767), o); o += 2; }
  writeFileSync(path, buf);
}
