// HUD design language "shear & notch" (docs/hud-redesign): colours, lean and contrast maths. Pure, Node-safe.
// Colour never stands alone: every state below also has its own shape (icon, plate inversion, notch, label).

/** Horizontal lean of blades and numerals: tan(12 deg). Plates, bars and big digits share it. */
export const LEAN = 0.2126;

export const HUD_COLORS = {
  ink: '#f4f7fb',
  inkDim: '#b3c0d1',
  /** Text on filled (inverted) plates. */
  inkDark: '#10070a',
  plate: '#090c12',
  self: '#3ef0ff',
  health: '#5dffd0', // the health pickup
  overheal: '#ff7ae8', // the mega health pickup, lightened for contrast
  armor: '#8fb8ff',
  warn: '#ffc24a',
  danger: '#ff6a45',
  track: '#46536a',
} as const;

export const PLATE_ALPHA = { standard: 0.7, high: 0.94 } as const;

/** Look of a HUD canvas; one shared, mutable instance per match (`Settings.hudContrast`, `Settings.reducedMotion`). */
export interface HudStyle {
  plateAlpha: number;
  /** Share of `plateAlpha` left at the faded end of a plate (bright floors must not wash out bars and gains). */
  fadeTo: number;
  /** Dark outline around free-standing text and symbols, as a fraction of the cap height. */
  outline: number;
  reducedMotion: boolean;
}

export function createHudStyle(contrast: 'standard' | 'high' = 'standard', reducedMotion = false): HudStyle {
  return { plateAlpha: PLATE_ALPHA[contrast], fadeTo: contrast === 'high' ? 0.95 : 0.6, outline: contrast === 'high' ? 0.16 : 0.09, reducedMotion };
}

/** 0xRRGGBB → 'rgba(r,g,b,a)'. */
export function rgba(hex: string, a: number): string {
  const c = parseInt(hex.slice(1), 16);
  return `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${a})`;
}

/** Mix two '#rrggbb' colours; t = 0 gives a. */
export function mixHex(a: string, b: string, t: number): string {
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  let out = 0;
  for (const s of [16, 8, 0]) out |= Math.round(((x >> s) & 255) * (1 - t) + ((y >> s) & 255) * t) << s;
  return `#${out.toString(16).padStart(6, '0')}`;
}

/** Weapon identity colour lifted towards white: readable as a symbol on dark plates, still the known hue. */
export function weaponTint(color: number): string {
  return mixHex(`#${color.toString(16).padStart(6, '0')}`, '#ffffff', 0.22);
}

/** WCAG relative luminance of '#rrggbb'. */
export function luminance(hex: string): number {
  const c = parseInt(hex.slice(1), 16);
  const f = (v: number): number => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f((c >> 16) & 255) + 0.7152 * f((c >> 8) & 255) + 0.0722 * f(c & 255);
}

/** WCAG contrast ratio of two opaque colours (1..21). */
export function contrastRatio(a: string, b: string): number {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
