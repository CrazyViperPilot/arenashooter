import { describe, expect, it } from 'vitest';
import { Color } from 'three';
import { THEME_IDS } from '../../src/core/types';
import { MAT_SLOTS } from '../../src/render/materials';
import { generatePattern, getGlowTexture, getNoiseTexture, getTexture, getWideTexture, disposeTextures, ASHLAR_SIZE, WOOD_SIZE, TEX_SIZE } from '../../src/render/textures';
import { THEMES } from '../../src/render/themes';
import type { TexturePattern } from '../../src/render/themes';

const PATTERNS: TexturePattern[] = ['deck', 'alloy', 'panels', 'grate', 'hazard', 'tiles', 'grid', 'plain', 'ashlar'];

function stats(data: Float32Array): { mean: number; sd: number; min: number; max: number } {
  let sum = 0, min = Infinity, max = -Infinity;
  for (const v of data) { sum += v; if (v < min) min = v; if (v > max) max = v; }
  const mean = sum / data.length;
  let sq = 0;
  for (const v of data) sq += (v - mean) * (v - mean);
  return { mean, sd: Math.sqrt(sq / data.length), min, max };
}

describe('procedural textures', () => {
  it('generate deterministic, finite, in-range pixels', () => {
    for (const p of [...PATTERNS, 'noise', 'glow'] as const) {
      const a = generatePattern(p);
      const b = generatePattern(p);
      expect(a.data).toEqual(b.data);
      const s = stats(a.data);
      expect(s.min).toBeGreaterThanOrEqual(0);
      expect(s.max).toBeLessThanOrEqual(1.5);
      expect(Number.isFinite(s.mean)).toBe(true);
    }
  });

  it('albedo patterns are light enough to tint (mean 0.3..1) and carry detail', () => {
    for (const p of ['deck', 'alloy', 'panels', 'grate', 'hazard', 'tiles', 'ashlar', 'wood'] as const) {
      const { size, data } = generatePattern(p);
      expect(size).toBe(p === 'ashlar' ? ASHLAR_SIZE : p === 'wood' ? WOOD_SIZE : TEX_SIZE);
      const s = stats(data);
      expect(s.mean).toBeGreaterThan(0.3);
      expect(s.mean).toBeLessThan(1.0);
      expect(s.sd).toBeGreaterThan(0.05);
    }
  });

  it('tile seamlessly: the wrap seam is no rougher than the interior', () => {
    for (const p of ['panels', 'tiles', 'grate', 'hazard', 'ashlar', 'wood'] as const) {
      const { size: n, data: d } = generatePattern(p);
      const grad = (x0: number, x1: number): number => {
        let sum = 0;
        for (let y = 0; y < n; y++) sum += Math.abs((d[y * n + x1] as number) - (d[y * n + x0] as number));
        return sum / n;
      };
      let interior = 0;
      for (let x = 8; x < n - 8; x += 7) interior += grad(x, x + 1);
      interior /= (n - 16) / 7;
      expect(grad(n - 1, 0)).toBeLessThan(interior * 3 + 0.05);
    }
  });

  it('hazard stripes alternate bright and dark', () => {
    const { data } = generatePattern('hazard');
    const s = stats(data);
    expect(s.max).toBeGreaterThan(0.9);
    expect(s.min).toBeLessThan(0.25);
  });

  it('DataTextures need no DOM and are cached', () => {
    const t = getTexture('panels');
    expect(t.image.width).toBe(TEX_SIZE);
    expect(getTexture('panels')).toBe(t);
    // T5.4: the wide variant shares the pixel data and repeats every 4 m
    const w = getWideTexture('panels');
    expect(getWideTexture('panels')).toBe(w);
    expect(w).not.toBe(t);
    expect(w.source).toBe(t.source);
    expect(w.repeat.x).toBe(0.5);
    expect(getNoiseTexture().image.width).toBe(128);
    expect(getGlowTexture().image.width).toBe(64);
    disposeTextures();
  });
});

describe('themes', () => {
  const luminance = (hex: number): number => {
    const c = new Color(hex);
    return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  };

  it('every theme defines every slot with valid specs', () => {
    for (const id of THEME_IDS) {
      const t = THEMES[id];
      expect(t.id).toBe(id);
      for (const slot of MAT_SLOTS) {
        const m = t.materials[slot];
        expect(m).toBeDefined();
        expect(m.roughness).toBeGreaterThanOrEqual(0);
        expect(m.roughness).toBeLessThanOrEqual(1);
        expect(m.metalness).toBeGreaterThanOrEqual(0);
        expect(m.metalness).toBeLessThanOrEqual(1);
      }
      expect(t.fog.near).toBeLessThan(t.fog.far);
      expect(t.envIntensity).toBeGreaterThanOrEqual(0);
    }
  });

  it('no near-black structure: lit-surface albedos stay above a floor', () => {
    for (const id of ['foundry', 'reactor', 'spire', 'temple', 'district', 'archive', 'caravan', 'caldera', 'meridian', 'canyon', 'academy', 'lobby'] as const) {
      for (const slot of ['floor', 'grate', 'wall', 'metal', 'dark', 'hazard'] as const) {
        expect(luminance(THEMES[id].materials[slot].color)).toBeGreaterThan(0.025);
      }
    }
  });

  it('arena palettes are distinct (accent hue and fog colour)', () => {
    const hue = (hex: number): number => new Color(hex).getHSL({ h: 0, s: 0, l: 0 }).h;
    const accents = (['foundry', 'reactor', 'spire', 'temple', 'district', 'archive', 'caravan', 'caldera', 'meridian', 'canyon'] as const).map((id) => hue(THEMES[id].accent));
    for (let i = 0; i < accents.length; i++) {
      for (let j = i + 1; j < accents.length; j++) {
        const d = Math.abs((accents[i] as number) - (accents[j] as number));
        expect(Math.min(d, 1 - d)).toBeGreaterThan(0.08);
      }
    }
    expect(new Set(['foundry', 'reactor', 'spire', 'temple', 'district', 'archive', 'caravan', 'caldera', 'meridian', 'canyon', 'academy'].map((id) => THEMES[id as 'foundry'].fog.color)).size).toBe(11);
  });

  it('the moonlight of the school, which has hardly any hue, is as far from every other accent as those are from each other (Lab dE)', () => {
    const lab = (hex: number): readonly [number, number, number] => {
      const { r, g, b } = new Color(hex), f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
      const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
      return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
    };
    const far = (a: number, b: number): number => { const p = lab(a), q = lab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
    const others = (['foundry', 'reactor', 'spire', 'temple', 'district', 'archive', 'caravan', 'caldera', 'meridian', 'canyon'] as const).map((id) => THEMES[id].accent);
    const closest = Math.min(...others.flatMap((a, i) => others.slice(i + 1).map((b) => far(a, b))));
    expect(closest).toBeGreaterThan(20);
    for (const a of others) expect(far(THEMES.academy.accent, a)).toBeGreaterThanOrEqual(closest);
  });

  it('sky dome only where the sky is visible; spire and lobby have stars, the temple a day sky, the district a city, the archive the sea, the caravan a low sun, the caldera ash clouds, the canyon a high sun, the school a moon', () => {
    expect(THEMES.foundry.sky.dome).toBe(false);
    expect(THEMES.reactor.sky.dome).toBe(false);
    expect(THEMES.spire.sky.dome).toBe(true);
    expect(THEMES.spire.sky.stars).toBe(true);
    expect(THEMES.temple.sky.dome).toBe(true);
    expect(THEMES.temple.sky.stars).toBe(false);
    expect(THEMES.district.sky.dome).toBe(true);
    expect(THEMES.district.sky.city).toBe(true);
    expect(THEMES.archive.sky.dome).toBe(true);
    expect(THEMES.archive.sky.sea).toBe(true);
    expect(THEMES.caravan.sky.dome).toBe(true);
    expect(THEMES.caravan.sky.dusk).toBeDefined();
    expect(THEMES.caldera.sky.dome).toBe(true);
    expect(THEMES.caldera.sky.ash).toBe(true);
    expect(THEMES.canyon.sky.dome).toBe(true);
    expect(THEMES.canyon.sky.noon).toBeDefined();
    expect(THEMES.academy.sky.dome).toBe(true);
    expect(THEMES.academy.sky.moon).toBeDefined();
    expect(THEMES.lobby.sky.stars).toBe(true);
  });

  it('animated emissive styles per arena', () => {
    expect(THEMES.foundry.anim).toBe('slag');
    expect(THEMES.reactor.anim).toBe('core');
    expect(THEMES.spire.anim).toBe('pulse');
    expect(THEMES.temple.anim).toBe('wind');
    expect(THEMES.district.anim).toBe('neon');
    expect(THEMES.archive.anim).toBe('sea');
    expect(THEMES.caravan.anim).toBe('ion');
    expect(THEMES.caldera.anim).toBe('lava');
    expect(THEMES.academy.anim).toBe('candle');
  });
});
