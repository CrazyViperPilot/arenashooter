// Procedural effect atlas (ARCHITECTURE §9.1): 4x4 tiles of 64 px, alpha channel only (RGB white). Shared by the
// particle pools and the glow-sprite mesh so every additive/alpha effect samples one texture. Generated once at
// start-up (~65 k texels, a few ms); nothing here runs per frame.
import { DataTexture, LinearFilter, RGBAFormat, UnsignedByteType } from 'three';

export const ATLAS_SIZE = 256;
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
      return clamp01(along * (core + halo) * smooth(1, 0.8, ax));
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
    default:
      return 0;
  }
}

/** Builds the atlas (linear filtering, no mips: tiles must not bleed). */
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
          data[o] = data[o + 1] = data[o + 2] = 255;
          data[o + 3] = Math.round(255 * clamp01(sample(t, x, y)));
        }
      }
    }
  }
  const tex = new DataTexture(data, ATLAS_SIZE, ATLAS_SIZE, RGBAFormat, UnsignedByteType);
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** GLSL helper shared by the particle and sprite shaders: uv inside `tile` -> atlas uv (half-texel inset). */
export const ATLAS_GLSL = /* glsl */ `
vec2 atlasUv(float tile, vec2 uv) {
  float cx = mod(tile, ${ATLAS_TILES}.0);
  float cy = floor(tile / ${ATLAS_TILES}.0);
  vec2 inner = mix(vec2(0.5 / ${TILE}.0), vec2(1.0 - 0.5 / ${TILE}.0), uv);
  return (vec2(cx, cy) + inner) / ${ATLAS_TILES}.0;
}`;
