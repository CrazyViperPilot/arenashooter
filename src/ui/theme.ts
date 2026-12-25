// Small text helpers of the UI. Pure (Node-safe). Colours: `ui/hud/tokens.ts`, typeface: `ui/hud/type.ts`.
import { decimal } from '../i18n/i18n';

/** '#rrggbb' from a 0xRRGGBB number. */
export function hexCss(c: number): string {
  return `#${(c & 0xffffff).toString(16).padStart(6, '0')}`;
}

/** "1:32.4", with tenths. */
export function formatTime(seconds: number): string {
  const tenths = Math.floor(Math.max(0, seconds) * 10 + 1e-6), m = Math.floor(tenths / 600), r = (tenths % 600) / 10;
  return `${m}:${r < 10 ? '0' : ''}${decimal(r, 1)}`;
}

/** mm:ss from whole seconds (negative clamps to 0). */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? '0' : ''}${r}`;
}
