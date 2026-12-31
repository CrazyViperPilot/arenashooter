import { afterEach, describe, expect, it } from 'vitest';
import {
  BOT_PALETTES, BOT_ROSTER, botColor, botIdentity, botPatternOf, setBotPalette, type BotPaletteId, type BotPaletteTheme,
} from '../../src/config/botNames';
import { MAX_BOTS } from '../../src/config/constants';
import { THEMES } from '../../src/render/themes';

function hsv(c: number): { h: number; s: number; v: number } {
  const r = ((c >> 16) & 255) / 255, g = ((c >> 8) & 255) / 255, b = (c & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d > 0) {
    if (mx === r) h = ((g - b) / d) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: mx === 0 ? 0 : d / mx, v: mx };
}
const hueDist = (a: number, b: number): number => {
  const d = Math.abs(hsv(a).h - hsv(b).h) % 360;
  return Math.min(d, 360 - d);
};
function lab(c: number): [number, number, number] {
  const lin = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const r = lin(((c >> 16) & 255) / 255), g = lin(((c >> 8) & 255) / 255), b = lin((c & 255) / 255);
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, y = 0.2126 * r + 0.7152 * g + 0.0722 * b, z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
const deltaE = (a: number, b: number): number => {
  const p = lab(a), q = lab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};

const ARENAS = ['foundry', 'reactor', 'spire', 'temple', 'district', 'archive', 'caravan', 'caldera', 'meridian', 'canyon', 'academy'] as const;
const PALETTES: BotPaletteId[] = ['standard', 'colorblind'];

afterEach(() => setBotPalette('standard', 'grey'));

describe('bot palettes', () => {
  it('default is the original roster', () => {
    setBotPalette('standard', 'grey');
    for (let i = 0; i < BOT_ROSTER.length; i++) expect(botIdentity(i).color).toBe(BOT_ROSTER[i]!.color);
    expect(botIdentity(11).name).toBe(BOT_ROSTER[1]!.name);
  });

  it('every bot of a full match has its own name and colour', () => {
    expect(new Set(BOT_ROSTER.map((b) => b.name)).size).toBe(MAX_BOTS);
    for (const p of PALETTES) for (const t of Object.keys(BOT_PALETTES[p]) as BotPaletteTheme[]) {
      expect(new Set(BOT_PALETTES[p][t]).size, `${p}/${t}`).toBe(MAX_BOTS);
    }
  });

  it('hues stay >= 35 degrees away from the arena accent, secondary and pad colours', () => {
    for (const p of PALETTES) for (const arena of ARENAS) {
      const th = THEMES[arena];
      const refs = [th.accent, th.secondary, th.padColor].filter((c) => hsv(c).s > 0.25);
      for (const c of BOT_PALETTES[p][arena]) {
        if (hsv(c).s <= 0.25) continue; // near-white reads as white, not as an accent hue
        for (const r of refs) expect(hueDist(c, r), `${p}/${arena} 0x${c.toString(16)} vs 0x${r.toString(16)}`).toBeGreaterThanOrEqual(35);
      }
    }
  });

  it('colours in one table are perceptually distinct (Lab dE >= 18)', () => {
    for (const p of PALETTES) for (const t of Object.keys(BOT_PALETTES[p]) as BotPaletteTheme[]) {
      const cols = BOT_PALETTES[p][t];
      for (let i = 0; i < cols.length; i++) for (let j = i + 1; j < cols.length; j++) {
        expect(deltaE(cols[i]!, cols[j]!), `${p}/${t} ${i}-${j}`).toBeGreaterThanOrEqual(18);
      }
    }
  });

  it('colour-blind tables use both light and dark steps (lightness spread >= 25)', () => {
    for (const arena of ARENAS) {
      const l = BOT_PALETTES.colorblind[arena].map((c) => lab(c)[0]);
      expect(Math.max(...l) - Math.min(...l)).toBeGreaterThanOrEqual(25);
    }
  });

  it('botIdentity / botColor follow setBotPalette; patterns map back to the roster slot', () => {
    setBotPalette('colorblind', 'spire');
    for (let i = 0; i < MAX_BOTS; i++) {
      expect(botIdentity(i).color).toBe(BOT_PALETTES.colorblind.spire[i]);
      expect(botColor(i + MAX_BOTS)).toBe(botColor(i));
      expect(botPatternOf(botColor(i))).toBe(i);
    }
    expect(botPatternOf(0x123456)).toBe(0);
    setBotPalette('standard', 'foundry');
    expect(botIdentity(0).color).toBe(BOT_PALETTES.standard.foundry[0]);
    setBotPalette('standard', 'nonsense');
    expect(botIdentity(3).color).toBe(BOT_ROSTER[3]!.color);
  });
});
