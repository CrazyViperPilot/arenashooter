// Procedural effect atlas (ARCHITECTURE §9.1): 4x4 tiles of 128 px. Shared by the particle pools and the glow-sprite mesh
// so every effect samples one texture. Channels: A = coverage, R = heat (white-hot core of sparks, temperature of the fire
// frames), G = shade (lit / shadowed side of smoke, 255 elsewhere), B unused. Generated once at start-up; nothing here runs
// per frame. Every tile fades to exactly 0 before its border (`borderMask`), so no quad edge can show up as a rectangle and
// the box-filtered mips of neighbouring tiles cannot bleed into each other.
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, UnsignedByteType } from 'three';

export const ATLAS_SIZE = 512;
export const ATLAS_TILES = 4; // per row
const TILE = ATLAS_SIZE / ATLAS_TILES;

/** Tile indices (row-major, origin at the bottom-left like GL UVs). */
export const T_GLOW = 0; // soft radial blob
export const T_STAR = 1; // 4-point sparkle
export const T_RING = 2; // thin ring
export const T_STREAK = 3; // horizontal streak (long axis = local X)
export const T_SMOKE = 4; // noisy soft puff
export const T_FIRE = 5; // 4 flipbook frames: 5, 6, 7, 8 (billowing -> wispy)
export const FIRE_FRAMES = 4;
export const T_DOT = 9; // hard little disc
export const T_SHARD = 10; // diamond shard
export const T_BURST = 11; // spiky 8-ray muzzle burst
export const T_WAVE = 12; // thick soft shock wave ring
export const T_JET = 13; // tapered exhaust / muzzle jet (root at -X, tip at +X)
export const T_ARC = 14; // jagged electric arc along X
export const T_SCORCH = 15; // cracked, glowing burn mark

function hash(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function vnoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, seed), b = hash(ix + 1, iy, seed), c = hash(ix, iy + 1, seed), d = hash(ix + 1, iy + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function fbm(x: number, y: number, seed: number): number {
  let s = 0, amp = 0.5, f = 1;
  for (let o = 0; o < 4; o++) {
    s += vnoise(x * f, y * f, seed + o * 17) * amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return s / 0.9375;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (e0: number, e1: number, x: number): number => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

/** Alpha of tile `t` at (x, y) in [-1, 1]. */
function sample(t: number, x: number, y: number): number {
  const r = Math.sqrt(x * x + y * y);
  const ax = Math.abs(x), ay = Math.abs(y);
  switch (t) {
    case T_GLOW: {
      const g = Math.max(0, 1 - r);
      return g * g * (0.65 + 0.35 * g);
    }
    case T_STAR: {
      const cross = Math.exp(-ax * 13) * Math.pow(Math.max(0, 1 - ay), 3) + Math.exp(-ay * 13) * Math.pow(Math.max(0, 1 - ax), 3);
      return clamp01(cross * 0.9 + Math.pow(Math.max(0, 1 - r), 3) * 0.9);
    }
    case T_RING:
      return Math.exp(-(((r - 0.8) / 0.085) ** 2)) * smooth(1.0, 0.93, r);
    case T_STREAK: {
      const along = Math.pow(Math.max(0, 1 - ax), 1.3);
      const core = Math.exp(-((y * 3.2) ** 2));
      const halo = Math.exp(-((y * 1.4) ** 2)) * 0.28;
      return clamp01(along * (core + halo) * smooth(1, 0.8, ax) * smooth(1, 0.6, ay));
    }
    case T_SMOKE: {
      const base = smooth(1.0, 0.25, r);
      const n = fbm(x * 2.2 + 3.1, y * 2.2 + 7.7, 11);
      return clamp01((base * (0.55 + 0.9 * n) - 0.12) * 1.5) * 0.85;
    }
    case T_FIRE + 0: case T_FIRE + 1: case T_FIRE + 2: case T_FIRE + 3: {
      const k = t - T_FIRE;
      // one fixed noise field, progressively eroded: frame 0 a dense billow, frame 3 torn wisps
      const base = smooth(1.0, 0.1, r);
      const n = fbm(x * 2.6 + 5.3, y * 2.6 + 1.9, 29 + k * 3);
      const n2 = fbm(x * 5.1 - 2.0, y * 5.1 + 4.4, 41);
      const heat = base * (0.45 + 0.85 * n) + (n2 - 0.5) * 0.25;
      const cut = 0.1 + k * 0.17;
      const v = clamp01((heat - cut) * 2.3);
      // hot core stays bright longest
      return clamp01(v + Math.pow(Math.max(0, 1 - r * 1.6), 2) * (0.6 - k * 0.14));
    }
    case T_DOT:
      return clamp01((1 - r) * 2.6) * (0.55 + 0.45 * smooth(0.5, 0, r));
    case T_SHARD:
      return clamp01((0.92 - (ax * 1.5 + ay * 0.85)) * 5);
    case T_BURST: {
      const th = Math.atan2(y, x);
      const rays = Math.pow(Math.abs(Math.cos(th * 4)), 9) * 0.9 + Math.pow(Math.abs(Math.cos(th * 3 + 1.1)), 14) * 0.7;
      const fall = Math.pow(Math.max(0, 1 - r), 1.4);
      return clamp01(rays * fall + Math.pow(Math.max(0, 1 - r * 1.5), 2));
    }
    case T_WAVE: {
      const band = Math.exp(-(((r - 0.72) / 0.2) ** 2));
      return clamp01(band * smooth(1.0, 0.85, r) * (0.7 + 0.3 * smooth(0.4, 0.8, r)));
    }
    case T_JET: {
      // half-width: quick flare behind the root, long taper to the tip; the edge is gently torn by noise
      const u = (x + 1) / 2;
      const w = 0.62 * Math.pow(smooth(0, 0.16, u), 0.6) * Math.pow(Math.max(0, 1 - u), 0.75) + 0.02;
      const n = vnoise(x * 5.3 + 9.1, y * 7.0 + 3.3, 53) - 0.5;
      const q = ay / (w * (1 + 0.5 * n * u));
      return clamp01(Math.exp(-q * q * 1.5) * Math.pow(Math.max(0, 1 - u), 0.55) * smooth(0, 0.05, u) * 1.1);
    }
    case T_ARC: {
      // displaced centre line pinned at both ends + one faint fork
      const pin = smooth(1, 0.72, ax);
      const line = (sd: number, amp: number): number => ((vnoise(x * 3.1 + 5, 0.5, sd) - 0.5) * 1.5 + (vnoise(x * 8.3 + 2, 0.5, sd + 7) - 0.5) * 0.7) * amp * pin;
      const d = Math.abs(y - line(61, 0.75)), d2 = Math.abs(y - line(83, 1.0));
      return clamp01(Math.exp(-d * 26) + Math.exp(-d * 6) * 0.22 + Math.exp(-d2 * 30) * 0.4 * smooth(0.9, 0.2, ax));
    }
    case T_SCORCH: {
      const n = fbm(x * 3.0 + 2.2, y * 3.0 + 6.6, 71);
      const crack = Math.pow(1 - Math.abs(2 * fbm(x * 4.2 + 1.7, y * 4.2 + 8.4, 97) - 1), 9);
      const body = smooth(0.95, 0.15, r + (n - 0.5) * 0.55);
      return clamp01(body * (0.16 + 0.95 * crack + 0.4 * Math.pow(Math.max(0, 1 - r * 1.7), 2)));
    }
    default:
      return 0;
  }
}

/** Heat (R channel) of tile `t`: how far the texel is lifted to white-hot; for fire frames the local temperature. */
function heat(t: number, x: number, y: number, a: number): number {
  const r = Math.sqrt(x * x + y * y);
  if (t >= T_FIRE && t < T_FIRE + FIRE_FRAMES) {
    const n = fbm(x * 3.4 - 1.3, y * 3.4 + 2.8, 37 + (t - T_FIRE) * 3);
    return clamp01((1 - r * 0.85) * 0.75 + (n - 0.5) * 1.1);
  }
  switch (t) {
    case T_STREAK: return Math.exp(-((y * 5.5) ** 2)) * smooth(1, 0.45, Math.abs(x));
    case T_JET: return clamp01((a - 0.45) * 1.9);
    case T_ARC: return clamp01((a - 0.5) * 2);
    case T_DOT: return smooth(0.6, 0.1, r);
    case T_STAR: case T_BURST: return clamp01((a - 0.5) * 2);
    default: return 0;
  }
}

/** Shade (G channel): smoke billows get a lit upper and a shadowed lower side from the noise gradient; 1 elsewhere. */
function shade(t: number, x: number, y: number): number {
  if (t !== T_SMOKE) return 1;
  const e = 0.12;
  const g = fbm(x * 2.2 + 3.1, (y + e) * 2.2 + 7.7, 11) - fbm(x * 2.2 + 3.1, (y - e) * 2.2 + 7.7, 11);
  return clamp01(0.74 + y * 0.18 - g * 1.5);
}

/** 1 inside, exactly 0 on the outer 3 % of the tile: the coverage of every tile ends before its border. */
function borderMask(x: number, y: number): number {
  return smooth(0.97, 0.86, Math.max(Math.abs(x), Math.abs(y)));
}

/** Builds the atlas (trilinear: thin sparks and distant flashes do not flicker; empty tile borders keep the mips clean). */
export function makeFxAtlas(): DataTexture {
  const data = new Uint8Array(ATLAS_SIZE * ATLAS_SIZE * 4);
  for (let ty = 0; ty < ATLAS_TILES; ty++) {
    for (let tx = 0; tx < ATLAS_TILES; tx++) {
      const t = ty * ATLAS_TILES + tx;
      for (let py = 0; py < TILE; py++) {
        for (let px = 0; px < TILE; px++) {
          const x = ((px + 0.5) / TILE) * 2 - 1;
          const y = ((py + 0.5) / TILE) * 2 - 1;
          const o = ((ty * TILE + py) * ATLAS_SIZE + tx * TILE + px) * 4;
          const a = clamp01(sample(t, x, y)) * borderMask(x, y);
          data[o] = a > 0 ? Math.round(255 * heat(t, x, y, a)) : 0;
          data[o + 1] = a > 0 ? Math.round(255 * shade(t, x, y)) : 255;
          data[o + 2] = 255;
          data[o + 3] = Math.round(255 * a);
        }
      }
    }
  }
  const tex = new DataTexture(data, ATLAS_SIZE, ATLAS_SIZE, RGBAFormat, UnsignedByteType);
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * GLSL helper shared by the particle and sprite shaders: uv inside `tile` -> atlas uv (half-texel inset). The tile arrives as an
 * interpolated varying, so 12 can turn into 11.99999 on single fragments; without the rounding those sampled another tile
 * and punched a flickering pattern of holes into every shock ring, smoke puff and fourth fire frame (tiles 4, 8, 12).
 */
export const ATLAS_GLSL = /* glsl */ `
vec2 atlasUv(float tile, vec2 uv) {
  tile = floor(tile + 0.5);
  float cx = mod(tile, ${ATLAS_TILES}.0);
  float cy = floor(tile / ${ATLAS_TILES}.0);
  vec2 inner = mix(vec2(0.5 / ${TILE}.0), vec2(1.0 - 0.5 / ${TILE}.0), uv);
  return (vec2(cx, cy) + inner) / ${ATLAS_TILES}.0;
}`;
