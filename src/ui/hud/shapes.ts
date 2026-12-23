// HUD building blocks: sheared blades with one notched corner, one lit edge instead of frames, and segment bars.
import { HUD_COLORS, LEAN, rgba, type HudStyle } from './tokens';

export interface BladeOptions {
  /** Cut corner in px: 'tr' top right or 'bl' bottom left. */
  notch?: number;
  notchAt?: 'tr' | 'bl';
  lean?: number;
}

/** Path of a parallelogram leaning right: (x, y) is the upper left corner of the bounding box's lower edge column. */
export function bladePath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, o: BladeOptions = {}): void {
  const s = (o.lean ?? LEAN) * h, n = o.notch ?? 0;
  ctx.beginPath();
  if (n > 0 && o.notchAt === 'bl') {
    ctx.moveTo(x + s, y);
    ctx.lineTo(x + s + w, y);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x + n, y + h);
    ctx.lineTo(x + (o.lean ?? LEAN) * n, y + h - n);
  } else {
    ctx.moveTo(x + s, y);
    ctx.lineTo(x + s + w - n, y);
    if (n > 0) ctx.lineTo(x + s + w - (o.lean ?? LEAN) * n, y + n);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
  }
  ctx.closePath();
}

/** Dark translucent plate that fades out towards one side, so panels end without a frame. */
export function plate(
  ctx: CanvasRenderingContext2D, style: HudStyle, x: number, y: number, w: number, h: number,
  fade: 'left' | 'right' | 'none' = 'none', o: BladeOptions = {},
): void {
  const a = style.plateAlpha;
  bladePath(ctx, x, y, w, h, o);
  if (fade === 'none') {
    ctx.fillStyle = rgba(HUD_COLORS.plate, a);
  } else {
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    const end = rgba(HUD_COLORS.plate, a * style.fadeTo);
    g.addColorStop(fade === 'left' ? 1 : 0, rgba(HUD_COLORS.plate, a));
    g.addColorStop(0.5, rgba(HUD_COLORS.plate, a * Math.max(0.94, style.fadeTo)));
    g.addColorStop(fade === 'left' ? 0 : 1, end);
    ctx.fillStyle = g;
  }
  ctx.fill();
}

/** Solid blade in one colour (lit edges, inverted states, markers). */
export function blade(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, o: BladeOptions = {}): void {
  bladePath(ctx, x, y, w, h, o);
  ctx.fillStyle = color;
  ctx.fill();
}

/** Filled share (0..1) of segment `i` when `value` of `max` is spread over `count` segments. */
export function segmentFill(i: number, count: number, value: number, max: number): number {
  return max <= 0 ? 0 : Math.min(1, Math.max(0, (value / max) * count - i));
}

export interface BarOptions {
  /** Value before a loss: the lost part stays visible in `trailColor`. */
  trail?: number;
  trailColor?: string;
  gap?: number;
  lean?: number;
  offColor?: string;
}

/** Segmented bar: `count` leaning cells, filled left to right with a partial last cell, empty cells as thin floor lines. */
export function segmentBar(
  ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, count: number, value: number, max: number, color: string, o: BarOptions = {},
): void {
  const gap = o.gap ?? 4, cell = (w - gap * (count - 1)) / count, lean = o.lean ?? LEAN;
  const off = o.offColor ?? rgba(HUD_COLORS.track, 0.75);
  const floor = Math.max(2, h * 0.16);
  for (let i = 0; i < count; i++) {
    const cx = x + i * (cell + gap);
    const f = segmentFill(i, count, value, max), t = segmentFill(i, count, o.trail ?? value, max);
    if (f < 1 && t < 1) blade(ctx, cx, y + h - floor, cell, floor, off, { lean });
    if (t > f) blade(ctx, cx + cell * f, y, cell * (t - f), h, o.trailColor ?? HUD_COLORS.ink, { lean });
    if (f > 0) blade(ctx, cx, y, Math.max(1.5, cell * f), h, color, { lean });
  }
}

/** Diagonal warning ticks along a horizontal edge: shape cue for critical states. */
export function hazardTicks(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, pitch = h * 2): void {
  for (let cx = x; cx + pitch * 0.5 <= x + w + 0.01; cx += pitch) blade(ctx, cx, y, pitch * 0.5, h, color, { lean: 0.9 });
}
