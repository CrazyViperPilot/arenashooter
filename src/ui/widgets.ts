// Canvas widgets (ARCHITECTURE §4.18): geometry and hit-test helpers. Pure, Node-safe; `ui/menu/kit.ts` draws them.

export interface Widget { id: string; x: number; y: number; w: number; h: number; enabled?: boolean } // canvas px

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
