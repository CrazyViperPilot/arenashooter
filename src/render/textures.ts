// Procedural level textures (ARCHITECTURE §9.1). Everything is generated into plain greyscale buffers and uploaded as
// `DataTexture`s, so no canvas / DOM is needed (unit-testable in Node, same code path in the browser).
// Albedo textures stay light grey and are tinted by `MaterialSpec.color`; mid-grey seams / grooves give the panel detail.
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RepeatWrapping, SRGBColorSpace, UnsignedByteType } from 'three';
import { Rng } from '../core/rng';
import type { TexturePattern } from './themes';

/** Edge length of the big tiles. One tile covers `uvScale` metres (default 2 m). */
export const TEX_SIZE = 512;
/** Edge length of the masonry tile (2 m per repeat on every slot). */
export const ASHLAR_SIZE = 256;

/** Edge length of the boards (2 m per repeat on every slot). */
export const WOOD_SIZE = 128;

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

type Plating = 'panels' | 'tiles' | 'alloy' | 'deck';

/** Worn rolled plate, non-slip deck, coated steel and clean composite share
 * tooling, but have different joints, panel sizes and machining marks. */
function plating(rng: Rng, kind: Plating): Grey {
  const n = TEX_SIZE;
  const g = new Grey(n);
  const ceramic = kind === 'tiles';
  const deck = kind === 'deck';
  const alloy = kind === 'alloy';
  const inset = (x: number, y: number, w: number, h: number, cut: number, tone: number): void => {
    // Clipped corners, a recessed gasket, ground lip and narrow contact grime.
    for (let j = 0; j < h; j++) {
      const v = Math.min(j, h - 1 - j);
      for (let i = 0; i < w; i++) {
        const u = Math.min(i, w - 1 - i);
        const d = Math.min(u, v, (u + v - cut) * 0.707);
        if (d < 0) continue;
        const chip = d < 6 && !ceramic && rng.float() < 0.09;
        const lip = i + j < (w + h) / 2 ? 1.06 : 0.67;
        const value = d < 1.5 ? 0.31 : chip ? 0.96 : d < 3 ? lip : tone * (1 - 0.13 * Math.max(0, 1 - d / 10));
        g.set(x + i, y + j, value);
      }
    }
  };
  const bolt = (x: number, y: number): void => {
    g.disc(x, y, 4.8, 0.31);
    g.disc(x, y + 1, 3.4, 0.94);
    g.disc(x, y, 2, 0.4);
  };
  const widths = ceramic ? [320, 192] : deck ? [256, 256] : alloy ? [448, 64] : [104, 280, 128];
  let x = 0;
  g.d.fill(0.38);
  for (const w of widths) {
    const split = deck ? 256 : ceramic ? (x ? 184 : 328) : alloy ? 384 : (x ? 152 : 330);
    let y = 0;
    for (const h of [split, n - split]) {
      inset(x, y, w, h, ceramic ? 4 : deck ? 10 : 16, (ceramic ? 0.88 : 0.79) + 0.1 * rng.float());
      if (deck || (!ceramic && w < 160)) {
        for (const dy of [18, h - 19]) {
          bolt(x + 17, y + dy);
          if (deck) bolt(x + w - 18, y + dy);
        }
      }
      if (deck) {
        // Interrupted anti-slip grooves leave a burnished centre path.
        for (let i = 0; i < 2; i++) {
          const u = x + 30 + i * 168;
          for (let j = 0; j < 18; j++) {
            g.mul(u, y + 40 + j * 10, 28, 3, 0.76);
            g.mul(u, y + 43 + j * 10, 28, 1, 1.12);
          }
        }
        g.rect(x + 92, y + 12, 72, 4, 0.96);
      }
      y += h;
    }
    x += w;
  }
  if (kind === 'panels') {
    inset(132, 244, 208, 232, 24, 0.78);
    inset(149, 258, 174, 68, 9, 0.64);
    for (let j = 0; j < 6; j++) {
      g.rect(166, 268 + j * 9, 140, 4, 0.34);
      g.rect(166, 272 + j * 9, 140, 2, 0.92);
    }
    for (const u of [150, 320]) bolt(u, 452);
    for (const v of [341, 408]) inset(331, v, 17, 40, 3, 0.87);
    for (let k = 0; k < 5; k++) g.rect(164 + k * 10, 351, 5, 13, 0.94);
    // Short raised weld along the spine.
    for (let v = 40; v < 480; v += 4) g.disc(391, v, 3, 0.72 + rng.float() * 0.22);
  } else if (alloy) {
    inset(32, 408, 144, 76, 10, 0.68);
    for (let j = 0; j < 3; j++) g.rect(54, 426 + j * 15, 100, 6, 0.39);
    g.mul(410, 0, 18, n, 0.76);
    g.mul(403, 0, 3, n, 0.72);
  } else if (ceramic) {
    inset(344, 30, 144, 66, 8, 0.8);
    g.rect(365, 46, 65, 5, 0.6);
    for (const u of [18, 40, 62]) g.rect(u, 305, 16, 5, 0.68);
  } else {
    inset(343, 356, 86, 51, 8, 0.71);
    for (const u of [355, 416]) bolt(u, 381);
  }
  // Periodic low-frequency staining and finer rolling striations.
  const stain = noise(rng);
  for (let j = 0; j < n; j++) {
    const roll = (rng.float() - 0.5) * (ceramic ? 0.008 : 0.05);
    for (let i = 0; i < n; i++) {
      const m = stain.at(i >> 2, j >> 2) - 0.5;
      const fine = stain.at(i >> 1, j) - 0.5;
      const k = j * n + i;
      g.d[k] *= 1 + roll + (ceramic ? 0.08 : 0.32) * m + 0.09 * fine;
    }
  }
  for (let i = 0; i < (ceramic ? 24 : 145); i++) {
    const u = rng.int(n), v = rng.int(n), len = 3 + rng.int(38);
    const slope = rng.float() - 0.5;
    for (let j = 0; j < len; j++) {
      const y = v + Math.round(slope * j);
      g.set(u + j, y, g.at(u + j, y) * (i % 3 ? 1.12 : 0.82));
    }
  }
  g.grain(rng, ceramic ? 0.018 : 0.043);
  return g;
}

/**
 * Dressed sandstone, 2 x 2 m: three tall courses in running bond with a tooled margin, pitting and washed-out bedding. Half
 * the edge length of the plating tiles, because it repeats every 2 m on the wide slots too (same texel density).
 */
function ashlar(rng: Rng): Grey {
  const n = ASHLAR_SIZE;
  const g = new Grey(n, 0.5);
  const bed = noise(rng); // 128 px, twice across the tile
  let y = 0;
  for (const [h, x0, w0] of [[94, 0, 158], [70, 78, 122], [92, 30, 144]] as const) {
    for (const [x, w] of [[x0, w0], [x0 + w0, n - w0]] as const) {
      const tone = 0.8 + 0.09 * rng.float();
      const tilt = (rng.float() - 0.5) * 0.06;
      for (let j = 1; j < h - 1; j++) {
        for (let i = 1; i < w - 1; i++) {
          const d = Math.min(i, w - 1 - i, j, h - 1 - j);
          const worn = d + (bed.at(((x + i) >> 1) * 3, ((y + j) >> 1) * 3) - 0.5) * 1.5;
          if (worn < 0.9) continue; // open joint with a chipped edge
          const lip = d < 3 ? (j < 3 || i < 3 ? 1.07 : 0.86) : d < 9 ? 1.03 : 1;
          const layer = bed.at((x + i) >> 2, ((y + j) >> 1) * 2) - 0.5;
          g.set(x + i, y + j, tone * lip * (1 + 0.16 * layer + tilt * (j / h - 0.5)));
        }
      }
    }
    y += h;
  }
  for (let k = 0; k < 190; k++) { // pits, mostly hairline, a few finger-sized
    const r = rng.float() < 0.12 ? 1.9 : 0.9;
    g.disc(rng.int(n), rng.int(n), r, 0.52, 0.55);
  }
  g.grain(rng, 0.045);
  return g;
}

/**
 * Asphalt just after the rain, 4 x 4 m on the wide floor slot: fine aggregate, soft dark areas that hold water, one mended
 * trench, a few sealed cracks. `getReliefTexture` reads dark as smooth here, so the damp areas shine and the grit does not.
 */
function asphalt(rng: Rng): Grey {
  const n = TEX_SIZE;
  const g = new Grey(n, 0.74);
  const soft = noise(rng);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const w = soft.at(x >> 2, y >> 2);
      const damp = Math.max(0, Math.min(1, (w - 0.47) / 0.1));
      const grit = (rng.float() - 0.5) * 0.3 + (rng.float() < 0.035 ? 0.2 : 0);
      g.set(x, y, 0.8 - 0.24 * damp + grit * (1 - 0.75 * damp) + 0.1 * (soft.at((x >> 1) + 37, (y >> 1) + 11) - 0.5));
    }
  }
  // Trench: rolled smoother and darker, with a bitumen seam on both sides.
  for (let y = 0; y < n; y++) {
    const x = 338 + Math.round(3 * Math.sin((y * 2 * Math.PI) / n));
    for (let i = 0; i < 74; i++) g.mul(x + i, y, 1, 1, i < 4 || i > 69 ? 0.66 : 0.88);
  }
  // Sealed cracks: random walks that close over the tile border.
  for (const [x0, y0, len] of [[40, 90, 190], [210, 300, 230], [120, 420, 120]] as const) {
    let x = x0, y = y0;
    for (let i = 0; i < len; i++) {
      g.mul(Math.round(x), Math.round(y), 4, 4, 0.8);
      x += 0.9;
      y += (rng.float() - 0.5) * 2.6;
    }
  }
  return g;
}

/**
 * Oiled boards, 2 x 2 m on every slot: eight upright boards with grain along them and a few knots. A quarter of the edge length
 * of the plating tiles; the shelves are broken up by books and mouldings, and the shared texture budget is nearly spent.
 */
function wood(rng: Rng): Grey {
  const n = WOOD_SIZE, w = n / 8;
  const g = new Grey(n, 0.8);
  const soft = noise(rng); // 128 px, once across the tile
  for (let b = 0; b < 8; b++) {
    const tone = 0.74 + 0.16 * rng.float(), shift = rng.int(n), cut = rng.int(n);
    const knot = b % 3 === 1 ? rng.int(n) : -1;
    for (let y = 0; y < n; y++) {
      for (let i = 0; i < w; i++) {
        // Growth rings: thin across the board, long along it, pushed aside by the knot.
        let u = i + 3.2 * (soft.at((i >> 1) + b * 16, (y >> 1) + shift) - 0.5) * 2;
        let eye = 0;
        if (knot >= 0) {
          const dy = Math.min(Math.abs(y - knot), n - Math.abs(y - knot));
          const d = Math.hypot((i - w / 2) * 1.6, dy * 0.55);
          u += 9 * Math.exp(-d * 0.35);
          eye = Math.max(0, 1 - d / 3.2);
        }
        const ringed = 0.5 + 0.5 * Math.sin(u * 1.9 + b * 2.3);
        const v = tone * (0.86 + 0.17 * ringed + 0.16 * (soft.at((i * 3 + shift) | 0, (y >> 2) + b * 9) - 0.5)) * (1 - 0.45 * eye);
        g.set(b * w + i, y, i === 0 ? 0.4 : i === 1 ? v * 1.1 : i === w - 1 ? v * 0.86 : v);
      }
    }
    for (let i = 0; i < w; i++) g.set(b * w + i, cut, 0.48); // butt joint
  }
  g.grain(rng, 0.05);
  return g;
}

/** Catwalk grating: square holes between bars, heavier frame members every half tile. Gaps are dark but not black. */
function grate(rng: Rng): Grey {
  const n = TEX_SIZE;
  const g = new Grey(n, 0.46);
  const pitch = 32;
  const bar = 12;
  // Bars (bright, with a lit top edge), holes remain dark.
  for (let k = 0; k < n; k += pitch) {
    g.rect(k - bar / 2, 0, bar, n, 0.81);
    g.rect(0, k - bar / 2, n, bar, 0.74);
    g.rect(k - bar / 2, 0, 2, n, 0.93);
    g.rect(0, k - bar / 2, n, 2, 0.89);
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

/** Pure pixel generator (greyscale, with highlight headroom, row-major, `size × size`): used by the textures and by the unit tests. */
export function generatePattern(pattern: TexturePattern | 'noise' | 'glow'): { size: number; data: Float32Array } {
  const rng = new Rng(0x7e57 + pattern.length * 131 + pattern.charCodeAt(0));
  let g: Grey;
  switch (pattern) {
    case 'panels': case 'tiles': case 'alloy': case 'deck': g = plating(rng, pattern); break;
    case 'ashlar': g = ashlar(rng); break;
    case 'asphalt': g = asphalt(rng); break;
    case 'grate': g = grate(rng); break;
    case 'hazard': g = hazard(rng); break;
    case 'grid': g = grid(); break;
    case 'noise': g = noise(rng); break;
    case 'glow': g = glow(); break;
    case 'plain': g = plain(); break;
    case 'books': // the same boards, see `getTexture`
    case 'wood': g = wood(rng); break;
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
  if (!t && pattern === 'books') {
    // Spines are boards at a quarter of the width: a clone of the wood, so the pixels are uploaded once.
    t = getTexture('wood').clone();
    t.repeat.set(4, 1);
    t.name = 'tex:books';
    cache.set(pattern, t);
  }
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
    if (pattern !== 'ashlar' && pattern !== 'wood') t.repeat.set(0.5, 0.5); // masonry and boards keep their 2 m bond
    t.name = `tex:${pattern}:wide`;
    cache.set(key, t);
  }
  return t;
}

/** Packed tangent-space XYZ and roughness modulation. The clipped luminance
 * ramp isolates recesses from the much finer albedo grain. Wrap both axes
 * before differentiating. DataTexture row order follows increasing UV.y.
 * `wet`: dark areas hold water and are the smooth ones; elsewhere they are recesses with dull dirt. */
export function generateRelief(data: Float32Array, size: number, wet = false): Uint8Array {
  const px = new Uint8Array(size * size * 4);
  const height = (i: number): number => Math.max(0, Math.min(0.42, data[i] - 0.34));
  for (let y = 0; y < size; y++) {
    const up = ((y + 1) % size) * size;
    const down = ((y + size - 1) % size) * size;
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const dx = height(y * size + (x + size - 1) % size) - height(y * size + (x + 1) % size);
      const dy = height(down + x) - height(up + x);
      const inv = 127.5 / Math.sqrt(1 + dx * dx + dy * dy);
      px[i * 4] = Math.round(127.5 + dx * inv);
      px[i * 4 + 1] = Math.round(127.5 + dy * inv);
      px[i * 4 + 2] = Math.round(127.5 + inv);
      px[i * 4 + 3] = Math.round(255 * Math.min(1, Math.max(0.15, wet ? 0.36 + (data[i] - 0.5) * 1.6 : 0.5 + (0.83 - data[i]) * 1.45)));
    }
  }
  return px;
}

export function getReliefTexture(pattern: TexturePattern, wide: boolean): DataTexture {
  const key = pattern + ':relief' + (wide ? ':wide' : '');
  let t = cache.get(key);
  if (!t) {
    // Reuse the already generated albedo at upload precision.
    const color = wide ? getWideTexture(pattern) : getTexture(pattern);
    const twin = cache.get(pattern + ':relief' + (wide ? '' : ':wide'));
    if (twin) { // same pixels at another scale: share the source instead of uploading it twice
      t = twin.clone();
      t.name = key;
      t.repeat.copy(color.repeat);
      cache.set(key, t);
      return t;
    }
    const { data, width: full } = color.image;
    // Joints are wide and soft: half the resolution keeps the masonry inside the shared texture budget.
    // Damp asphalt is softer still, averaged so that the grit does not turn into noise.
    const step = pattern === 'asphalt' ? 4 : pattern === 'ashlar' ? 2 : 1;
    const width = full / step;
    const pixels = Float32Array.from({ length: width * width }, (_, i) => data![(Math.floor(i / width) * full + (i % width)) * step * 4]! / 255);
    if (pattern === 'asphalt') for (let i = 0; i < pixels.length; i++) {
      let sum = 0;
      for (let k = 0; k < step * step; k++) sum += data![((Math.floor(i / width) * step + Math.floor(k / step)) * full + (i % width) * step + (k % step)) * 4]!;
      pixels[i] = sum / (255 * step * step);
    }
    t = new DataTexture(generateRelief(pixels, width, pattern === 'asphalt'), width, width);
    t.name = key;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.copy(color.repeat);
    t.anisotropy = 2;
    t.generateMipmaps = true;
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    t.needsUpdate = true;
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
