// UI theme (ARCHITECTURE §4.18): colours, fonts and sizes shared by every canvas panel. Pure constants (Node-safe).

export const UI_FONT = 'system-ui, sans-serif';
export const UI_FONT_MONO = 'ui-monospace, monospace';

/** Canvas font shorthand, bold by default. */
export function font(px: number, bold = true, mono = false): string {
  return `${bold ? 'bold ' : ''}${px}px ${mono ? UI_FONT_MONO : UI_FONT}`;
}

export const UI_COLORS = {
  bgSolid: '#080c14',
  panel: '#101a2a',
  panelLight: '#1a2a42',
  border: '#3ef0ff',
  text: '#f2f8ff',
  textDim: '#8ea4bf',
  accent: '#3ef0ff',
  accentDim: '#1b6f7a',
  hover: '#2a4a6a',
  press: '#3ef0ff',
  disabled: '#4a5666',
  danger: '#ff3a3a',
  warn: '#ffa630',
  good: '#4dff88',
} as const;

/** Menu canvas size (px); the HUD panels keep their sizes next to their drawing code (ui/hud, Scoreboard, WeaponWheel). */
export const PANEL_SIZES = {
  menu: { w: 1024, h: 768, widthM: 1.6 },
} as const;

/** '#rrggbb' from a 0xRRGGBB number. */
export function hexCss(c: number): string {
  return `#${(c & 0xffffff).toString(16).padStart(6, '0')}`;
}

/** mm:ss from whole seconds (negative clamps to 0). */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? '0' : ''}${r}`;
}
