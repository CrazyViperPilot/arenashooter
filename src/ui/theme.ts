// UI theme (ARCHITECTURE §4.18): colours, fonts and sizes shared by every canvas panel. Pure constants (Node-safe).

export const UI_FONT = 'system-ui, sans-serif';
export const UI_FONT_MONO = 'ui-monospace, monospace';

/** Canvas font shorthand, bold by default. */
export function font(px: number, bold = true, mono = false): string {
  return `${bold ? 'bold ' : ''}${px}px ${mono ? UI_FONT_MONO : UI_FONT}`;
}

export const UI_COLORS = {
  bg: 'rgba(8,12,20,0.78)',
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
  health: '#4dff88',
  healthLow: '#ff4040',
  armor: '#4aa8ff',
  ammo: '#ffd23e',
  danger: '#ff3a3a',
  warn: '#ffa630',
  good: '#4dff88',
} as const;

/** Standard canvas sizes (px) per panel kind (§4.18). */
export const PANEL_SIZES = {
  menu: { w: 1024, h: 768, widthM: 1.6 },
  hud: { w: 512, h: 256, widthM: 0.14 },
  killFeed: { w: 1024, h: 256, widthM: 0.9 },
  announce: { w: 1024, h: 256, widthM: 0.9 },
  wheel: { w: 512, h: 512, widthM: 0.25 },
  scoreboard: { w: 1024, h: 768, widthM: 1.2 },
} as const;

/** Health colour: green above 50, amber above 25, red below. */
export function healthColor(health: number): string {
  return health > 50 ? UI_COLORS.health : health > 25 ? UI_COLORS.warn : UI_COLORS.healthLow;
}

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
