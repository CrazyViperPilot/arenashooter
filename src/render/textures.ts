// Procedural level textures (ARCHITECTURE §9.1). Everything is generated into plain greyscale buffers and uploaded as
// `DataTexture`s, so no canvas / DOM is needed (unit-testable in Node, same code path in the browser).
// Albedo textures stay light grey and are tinted by `MaterialSpec.color`; mid-grey seams / grooves give the panel detail.
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RepeatWrapping, SRGBColorSpace, UnsignedByteType } from 'three';
import { Rng } from '../core/rng';
import type { TexturePattern } from './themes';

/** Edge length of the big tiles. One tile covers `uvScale` metres (default 2 m). */
export const TEX_SIZE = 512;

/** Square greyscale canvas with wrapping drawing primitives (so every pattern tiles seamlessly). */
class Grey {
  readonly d: Float32Array;
  constructor(readonly n: number, fill = 1) {
    this.d = new Float32Array(n * n).fill(fill);
  }
  at(x: number, y: number): number {
    const n = this.n;
    return this.d[(((y % n) + n) % n) * n + (((x % n) + n) % n)] as number;
  }
  set(x: number, y: number, v: number): void {
    const n = this.n;
    this.d[(((y % n) + n) % n) * n + (((x % n) + n) % n)] = v;
  }
  /** Multiply-blend a rectangle (wraps around the edges). */
  mul(x: number, y: number, w: number, h: number, v: number): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, this.at(x + i, y + j) * v);
  }
  /** Overwrite a rectangle (wraps). */
  rect(x: number, y: number, w: number, h: number, v: number): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, v);
  }
  /** Filled disc, `v` blended by `a`. */
  disc(cx: number, cy: number, r: number, v: number, a = 1): void {
    const r2 = r * r;
    const ri = Math.ceil(r);
    for (let j = -ri; j <= ri; j++) {
      for (let i = -ri; i <= ri; i++) {
        const d2 = i * i + j * j;
        if (d2 <= r2) {
          const k = Math.min(1, (r - Math.sqrt(d2)) * 1.2 + 0.2) * a;
          this.set(cx + i, cy + j, this.at(cx + i, cy + j) * (1 - k) + v * k);
        }
      }
    }
  }
  /** Beveled panel border: light top/left, dark bottom/right (inset rectangle outline of width `t`). */
  bevel(x: number, y: number, w: number, h: number, t: number, light: number, dark: number): void {
    for (let k = 0; k < t; k++) {
      for (let i = 0; i < w - k; i++) {
        this.set(x + i, y + k, this.at(x + i, y + k) * light);
        this.set(x + w - 1 - i, y + h - 1 - k, this.at(x + w - 1 - i, y + h - 1 - k) * dark);
      }
      for (let j = 0; j < h - k; j++) {
        this.set(x + k, y + j, this.at(x + k, y + j) * light);
        this.set(x + w - 1 - k, y + h - 1 - j, this.at(x + w - 1 - k, y + h - 1 - j) * dark);
      }
    }
  }
  /** Per-pixel multiplicative grain, amplitude `a` (0.05 = ±5 %). */
  grain(rng: Rng, a: number): void {
    for (let i = 0; i < this.d.length; i++) this.d[i] = (this.d[i] as number) * (1 + (rng.float() * 2 - 1) * a);
  }
}

// ---- patterns -------------------------------------------------------------------------------------------------------

/** 2 × 2 panels of 1 m: groove seams with bevel highlights, inset plates, bolts, vents and labels on alternating panels. */
function panels(rng: Rng): Grey {
  const n = TEX_SIZE;
  const g = new Grey(n, 0.88);
  const half = n / 2;
  const variation = [0.96, 1.0, 0.92, 0.98];
  for (let py = 0; py < 2; py++) {
    for (let px = 0; px < 2; px++) {
      const x0 = px * half;
      const y0 = py * half;
      g.mul(x0, y0, half, half, variation[py * 2 + px] as number);
      // Inset plate with bevel.
      g.bevel(x0 + 18, y0 + 18, half - 36, half - 36, 3, 1.1, 0.72);
      // Bolts in the plate corners.
      for (const [bx, by] of [[34, 34], [half - 35, 34], [34, half - 35], [half - 35, half - 35]] as const) {
        g.disc(x0 + bx, y0 + by, 7, 0.45, 0.9);
        g.disc(x0 + bx - 1, y0 + by - 1, 4, 1.0, 0.9);
      }
      // Detail alternates (kept low-contrast: it repeats every 2 m): vent slots / recessed label bar / emboss / plain plate.
      const kind = (px + py * 3) % 4;
      if (kind === 0) {
        for (let s = 0; s < 4; s++) {
          g.rect(x0 + 96, y0 + 110 + s * 14, half - 192, 5, 0.66);
          g.rect(x0 + 96, y0 + 115 + s * 14, half - 192, 2, 1.04);
        }
      } else if (kind === 1) {
        g.rect(x0 + 84, y0 + half / 2 - 10, half - 168, 20, 0.84);
        g.bevel(x0 + 84, y0 + half / 2 - 10, half - 168, 20, 2, 0.82, 1.1);
      } else if (kind === 2) {
        g.bevel(x0 + 56, y0 + 56, half - 112, half - 112, 2, 1.06, 0.84);
      }
    }
  }
  // Seams (groove + highlight), drawn across the wrap edge so the tile joins seamlessly.
  for (const o of [0, half]) {
    g.mul(o - 3, 0, 6, n, 0.42);
    g.mul(o + 3, 0, 2, n, 1.12);
    g.mul(0, o - 3, n, 6, 0.42);
    g.mul(0, o + 3, n, 2, 1.12);
  }
  g.grain(rng, 0.045);
  return g;
}

/** 4 × 4 floor tiles of 0.5 m with grout and a faint gradient per tile (reads glossy under the env map). */
function tiles(rng: Rng): Grey {
  const n = TEX_SIZE;
  const t = n / 4;
  const g = new Grey(n, 0.9);
  for (let ty = 0; ty < 4; ty++) {
    for (let tx = 0; tx < 4; tx++) {
      const x0 = tx * t;
      const y0 = ty * t;
      const base = 0.94 + rng.float() * 0.08 - ((tx + ty) % 2) * 0.035;
      for (let j = 0; j < t; j++) {
        for (let i = 0; i < t; i++) {
          const grad = 1.04 - 0.1 * ((i + j) / (2 * t));
          g.set(x0 + i, y0 + j, base * grad);
        }
      }
      g.bevel(x0 + 4, y0 + 4, t - 8, t - 8, 2, 1.08, 0.82);
      // Corner rivets.
      for (const [bx, by] of [[14, 14], [t - 15, 14], [14, t - 15], [t - 15, t - 15]] as const) g.disc(x0 + bx, y0 + by, 3.5, 0.55, 0.8);
    }
  }
  for (let k = 0; k < 4; k++) {
    const o = k * t;
    g.rect(o - 3, 0, 6, n, 0.34);
    g.rect(0, o - 3, n, 6, 0.34);
  }
  g.grain(rng, 0.04);
  return g;
}

/** Catwalk grating: square holes between bars, heavier frame members every half tile. Gaps are dark but not black. */
function grate(rng: Rng): Grey {
  const n = TEX_SIZE;
  const g = new Grey(n, 0.3);
  const pitch = 32;
  const bar = 10;
  // Bars (bright, with a lit top edge), holes remain dark.
  for (let k = 0; k < n; k += pitch) {
    g.rect(k - bar / 2, 0, bar, n, 0.9);
    g.rect(0, k - bar / 2, n, bar, 0.9);
    g.rect(k - bar / 2, 0, 2, n, 1.0);
    g.rect(0, k - bar / 2, n, 2, 1.0);
  }
  // Frame members (flat bright strips with a bevel).
  for (const o of [0, n / 2]) {
    g.rect(o - 8, 0, 16, n, 0.82);
    g.rect(0, o - 8, n, 16, 0.82);
    g.bevel(o - 8, 0, 16, n, 2, 1.12, 0.7);
  }
  // Rivets where frame members cross.
  for (const ox of [0, n / 2]) for (const oy of [0, n / 2]) g.disc(ox, oy, 6, 1.0);
  g.grain(rng, 0.06);
  return g;
}

/** Diagonal hazard stripes (white / dark), tinted yellow by the material colour. */
function hazard(rng: Rng): Grey {
  const n = TEX_SIZE;
  const g = new Grey(n, 1);
  const period = 128;
  const half = period / 2;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const phase = (x + y) % period;
      // Distance to the nearest stripe boundary (at 0 and half a period) -> soft AA edge.
      const dist = Math.min(phase, Math.abs(phase - half), period - phase);
      const sign = phase < half ? 1 : -1;
      const lit = 0.5 + sign * Math.min(1, dist / 2.5) * 0.5;
      g.set(x, y, 0.14 + 0.86 * lit);
    }
  }
  // Worn scratches.
  for (let i = 0; i < 40; i++) {
    const x = rng.int(n);
    const y = rng.int(n);
    g.rect(x, y, 3 + rng.int(18), 1, 0.7 + rng.float() * 0.3);
  }
  g.bevel(0, 0, n, n, 2, 1.0, 0.85);
  g.grain(rng, 0.06);
  return g;
}

/** Light grey with 1 m grid lines (greybox: the texture spans 2 m at the default uvScale). */
function grid(): Grey {
  const n = TEX_SIZE;
  const g = new Grey(n, 0.77);
  const half = n / 2;
  for (const o of [0, half]) {
    g.rect(o - 3, 0, 6, n, 0.55);
    g.rect(0, o - 3, n, 6, 0.55);
  }
  return g;
}

/** Tileable value noise 0..1 (fireball / smoke flipbooks, T4.2). */
function noise(rng: Rng): Grey {
  const n = 128;
  const g = new Grey(n, 0);
  const octaves = [8, 16, 32];
  const amp = [0.55, 0.3, 0.15];
  for (let o = 0; o < octaves.length; o++) {
    const cells = octaves[o] as number;
    const lat = new Float32Array(cells * cells);
    for (let i = 0; i < lat.length; i++) lat[i] = rng.float();
    const step = n / cells;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const fx = x / step;
        const fy = y / step;
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const tx = fx - x0;
        const ty = fy - y0;
        const sx = tx * tx * (3 - 2 * tx);
        const sy = ty * ty * (3 - 2 * ty);
        const v = (xx: number, yy: number): number => lat[(yy % cells) * cells + (xx % cells)] as number;
        const top = v(x0, y0) * (1 - sx) + v(x0 + 1, y0) * sx;
        const bot = v(x0, y0 + 1) * (1 - sx) + v(x0 + 1, y0 + 1) * sx;
        g.set(x, y, g.at(x, y) + (top * (1 - sy) + bot * sy) * (amp[o] as number));
      }
    }
  }
  return g;
}

/** Radial soft glow sprite (white, alpha in the red channel only: use as `alphaMap` / additive map). */
function glow(): Grey {
  const n = 64;
  const g = new Grey(n, 0);
  const c = (n - 1) / 2;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const d = Math.hypot(x - c, y - c) / c;
      const v = Math.max(0, 1 - d);
      g.set(x, y, v * v * (3 - 2 * v));
    }
  }
  return g;
}

function plain(): Grey {
  return new Grey(4, 1);
}

/** Pure pixel generator (greyscale, 0..1, row-major, `size × size`): used by the textures and by the unit tests. */
export function generatePattern(pattern: TexturePattern | 'noise' | 'glow'): { size: number; data: Float32Array } {
  const rng = new Rng(0x7e57 + pattern.length * 131 + pattern.charCodeAt(0));
  let g: Grey;
  switch (pattern) {
    case 'panels': g = panels(rng); break;
    case 'tiles': g = tiles(rng); break;
    case 'grate': g = grate(rng); break;
    case 'hazard': g = hazard(rng); break;
    case 'grid': g = grid(); break;
    case 'noise': g = noise(rng); break;
    case 'glow': g = glow(); break;
    case 'plain': g = plain(); break;
  }
  return { size: g.n, data: g.d };
}

// ---- GPU textures ---------------------------------------------------------------------------------------------------

function toTexture(pattern: TexturePattern | 'noise' | 'glow', srgb: boolean, mips: boolean): DataTexture {
  const { size, data } = generatePattern(pattern);
  const px = new Uint8Array(size * size * 4);
  for (let i = 0; i < data.length; i++) {
    const v = Math.max(0, Math.min(255, Math.round((data[i] as number) * 255)));
    px[i * 4] = v;
    px[i * 4 + 1] = v;
    px[i * 4 + 2] = v;
    px[i * 4 + 3] = 255;
  }
  const t = new DataTexture(px, size, size, RGBAFormat, UnsignedByteType);
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.colorSpace = srgb ? SRGBColorSpace : '';
  t.anisotropy = 4;
  t.generateMipmaps = mips;
  t.minFilter = mips ? LinearMipmapLinearFilter : LinearFilter;
  t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

const cache = new Map<string, DataTexture>();

/** Cached texture for a pattern (any environment: pure data). */
export function getTexture(pattern: TexturePattern): DataTexture {
  let t = cache.get(pattern);
  if (!t) {
    t = toTexture(pattern, true, pattern !== 'plain');
    t.name = `tex:${pattern}`;
    cache.set(pattern, t);
  }
  return t;
}

/** 128² tileable value noise (linear), for fireball / smoke effects. */
export function getNoiseTexture(): DataTexture {
  let t = cache.get('noise');
  if (!t) {
    t = toTexture('noise', false, true);
    t.name = 'tex:noise';
    cache.set('noise', t);
  }
  return t;
}

/** 64² radial glow sprite (linear, white falloff in all channels). */
export function getGlowTexture(): DataTexture {
  let t = cache.get('glow');
  if (!t) {
    t = toTexture('glow', false, true);
    t.wrapS = t.wrapT = 1001; // ClampToEdgeWrapping
    t.name = 'tex:glow';
    cache.set('glow', t);
  }
  return t;
}

/**
 * T5.4: the same pattern stretched to 4 m per repeat (panels read as 2 m instead of 1 m, so big wall / pillar / crate surfaces do not
 * show a visible 1 m locker grid). A cached clone sharing the pixel data (`repeat` 0.5): same shader program, no new draw call;
 * costs one extra texture object (the GPU upload is shared through the common `Source`).
 */
export function getWideTexture(pattern: TexturePattern): DataTexture {
  const key = `${pattern}:wide`;
  let t = cache.get(key);
  if (!t) {
    t = getTexture(pattern).clone();
    t.repeat.set(0.5, 0.5);
    t.name = `tex:${pattern}:wide`;
    cache.set(key, t);
  }
  return t;
}

/** Every texture created so far (for `renderer.initTexture` after a map load, ARCHITECTURE §2.4 rule 5). */
export function allTextures(): readonly DataTexture[] {
  return [...cache.values()];
}

export function disposeTextures(): void {
  for (const t of cache.values()) t.dispose();
  cache.clear();
}
