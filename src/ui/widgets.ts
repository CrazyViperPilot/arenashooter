// Canvas widgets (ARCHITECTURE §4.18): geometry/hit-test helpers (pure, Node-safe) and drawing functions that
// take a 2D context (browser only; they are only ever called from Panel.draw).
import { UI_COLORS, font } from './theme';

export interface Widget { id: string; x: number; y: number; w: number; h: number; enabled?: boolean } // canvas px

export type WidgetState = 'normal' | 'hover' | 'press';

/** Topmost (last) enabled widget containing canvas point (px, py), or null. */
export function hitWidget(widgets: readonly Widget[], px: number, py: number): string | null {
  for (let i = widgets.length - 1; i >= 0; i--) {
    const w = widgets[i]!;
    if (w.enabled === false) continue;
    if (px >= w.x && px <= w.x + w.w && py >= w.y && py <= w.y + w.h) return w.id;
  }
  return null;
}

/** Texture uv (origin bottom-left) to canvas px (origin top-left). */
export function uvToPx(u: number, v: number, widthPx: number, heightPx: number, out: { x: number; y: number }): void {
  out.x = u * widthPx;
  out.y = (1 - v) * heightPx;
}

/** Slider value in [min, max] from a canvas x over the track [x0, x1], snapped to `step` when > 0. */
export function sliderValueAt(px: number, x0: number, x1: number, min: number, max: number, step = 0): number {
  const t = Math.min(1, Math.max(0, (px - x0) / Math.max(1e-6, x1 - x0)));
  let v = min + t * (max - min);
  if (step > 0) v = Math.min(max, Math.max(min, Math.round((v - min) / step) * step + min));
  return v;
}

/** Normalised fill 0..1 of a value within a range. */
export function fraction(value: number, min: number, max: number): number {
  return max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
}

/** Rectangle halves of a stepper widget: left arrow / right arrow hit areas. */
export function stepperHalves(w: Widget): { left: Widget; right: Widget } {
  const aw = Math.min(w.h, w.w / 3);
  return {
    left: { id: `${w.id}:dec`, x: w.x, y: w.y, w: aw, h: w.h },
    right: { id: `${w.id}:inc`, x: w.x + w.w - aw, y: w.y, w: aw, h: w.h },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Drawing (browser only)

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function drawButton(ctx: CanvasRenderingContext2D, w: Widget, label: string, state: WidgetState = 'normal'): void {
  const enabled = w.enabled !== false;
  ctx.fillStyle = !enabled ? UI_COLORS.panel : state === 'press' ? UI_COLORS.press : state === 'hover' ? UI_COLORS.hover : UI_COLORS.panelLight;
  roundRect(ctx, w.x, w.y, w.w, w.h, 14);
  ctx.fill();
  ctx.lineWidth = state === 'hover' ? 5 : 3;
  ctx.strokeStyle = enabled ? UI_COLORS.border : UI_COLORS.disabled;
  ctx.stroke();
  ctx.fillStyle = !enabled ? UI_COLORS.disabled : state === 'press' ? UI_COLORS.bgSolid : UI_COLORS.text;
  ctx.font = font(Math.min(56, w.h * 0.5));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, w.x + w.w / 2, w.y + w.h / 2 + 2);
}

export function drawToggle(ctx: CanvasRenderingContext2D, w: Widget, label: string, on: boolean, state: WidgetState = 'normal'): void {
  drawButton(ctx, w, '', state);
  ctx.font = font(Math.min(48, w.h * 0.45));
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = UI_COLORS.text;
  ctx.fillText(label, w.x + 24, w.y + w.h / 2 + 2);
  const tw = w.h * 1.4;
  const th = w.h * 0.5;
  const tx = w.x + w.w - tw - 24;
  const ty = w.y + (w.h - th) / 2;
  ctx.fillStyle = on ? UI_COLORS.accentDim : UI_COLORS.panel;
  roundRect(ctx, tx, ty, tw, th, th / 2);
  ctx.fill();
  ctx.fillStyle = on ? UI_COLORS.accent : UI_COLORS.textDim;
  ctx.beginPath();
  ctx.arc(on ? tx + tw - th / 2 : tx + th / 2, ty + th / 2, th * 0.38, 0, Math.PI * 2);
  ctx.fill();
}

export function drawStepper(ctx: CanvasRenderingContext2D, w: Widget, label: string, value: string, state: WidgetState = 'normal'): void {
  drawButton(ctx, w, '', state);
  const { left, right } = stepperHalves(w);
  ctx.fillStyle = UI_COLORS.accent;
  ctx.font = font(Math.min(64, w.h * 0.6));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('<', left.x + left.w / 2, w.y + w.h / 2);
  ctx.fillText('>', right.x + right.w / 2, w.y + w.h / 2);
  ctx.fillStyle = UI_COLORS.textDim;
  ctx.font = font(Math.min(30, w.h * 0.28));
  ctx.fillText(label, w.x + w.w / 2, w.y + w.h * 0.28);
  ctx.fillStyle = UI_COLORS.text;
  ctx.font = font(Math.min(48, w.h * 0.42));
  ctx.fillText(value, w.x + w.w / 2, w.y + w.h * 0.68);
}

export function drawSlider(ctx: CanvasRenderingContext2D, w: Widget, label: string, t: number, valueText: string, state: WidgetState = 'normal'): void {
  drawButton(ctx, w, '', state);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = UI_COLORS.text;
  ctx.font = font(Math.min(44, w.h * 0.4));
  ctx.fillText(label, w.x + 24, w.y + w.h * 0.3);
  ctx.textAlign = 'right';
  ctx.fillText(valueText, w.x + w.w - 24, w.y + w.h * 0.3);
  const x0 = w.x + 24;
  const x1 = w.x + w.w - 24;
  const ty = w.y + w.h * 0.72;
  ctx.fillStyle = UI_COLORS.panel;
  roundRect(ctx, x0, ty - 8, x1 - x0, 16, 8);
  ctx.fill();
  const c = Math.min(1, Math.max(0, t));
  ctx.fillStyle = UI_COLORS.accent;
  roundRect(ctx, x0, ty - 8, Math.max(16, (x1 - x0) * c), 16, 8);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x0 + (x1 - x0) * c, ty, 16, 0, Math.PI * 2);
  ctx.fillStyle = UI_COLORS.text;
  ctx.fill();
}

/** Horizontal bar with a dim track; `t` in 0..1. */
export function drawBar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, t: number, color: string): void {
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fill();
  const c = Math.min(1, Math.max(0, t));
  if (c <= 0) return;
  ctx.fillStyle = color;
  roundRect(ctx, x, y, Math.max(h, w * c), h, h / 2);
  ctx.fill();
}
