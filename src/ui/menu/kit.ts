// Drawing kit of the menus in the HUD's "shear & notch" language (docs/menu-lobby): one large plate, leaning blade buttons,
// option cells, sliders and running text. Every state has a shape of its own besides its colour:
//   hover = brighter blade with a lit foot, focus (keyboard) = outline with a pointer, press = inverted to white,
//   selected = filled with a tick, disabled = hatched and dim, confirm = hazard ticks.
import { Panel, type PanelSurface } from '../Panel';
import { blade, bladePath, hazardTicks } from '../hud/shapes';
import { HUD_COLORS, LEAN, rgba } from '../hud/tokens';
import { drawText, fitText, textWidth, type TypeOptions } from '../hud/type';
import type { UiScreen } from '../UiManager';
import type { Widget } from '../widgets';
import type { Language } from '../../config/language';
import { drawEmblem } from './brand';
import { drawMenuIcon, type MenuIconId } from './icons';

/** Canvas of every menu: 750 px per metre, about one display pixel per canvas pixel on Quest 3 at 1.9 m. */
export const MENU = { w: 1440, h: 900, widthM: 1.92 } as const;
/** Outer margin of the menu content (px). */
export const PAD = 36;
/** Smallest cap height used in a menu (px); 0.6 degrees at 1.9 m. */
export const MIN_CAP = 15;
/** Smallest hit area (px): 85 mm at 1.9 m, 2.6 degrees. */
export const MIN_TARGET = 64;

export const MENU_COLORS = { ...HUD_COLORS, steel: '#8fa6c8', line: '#2a3648' } as const;
const C = MENU_COLORS;

export interface Look { hover: boolean; press: boolean; focus: boolean }
const IDLE: Look = { hover: false, press: false, focus: false };

// ---------------------------------------------------------------------------------------------------------------
// Text

export const TEXT = { lean: LEAN, weight: 0.17 } as const;
export const BODY = { mixed: true, weight: 0.135, track: 0.17 } as const;

/** Word wrap of running text to `maxW` px at cap height `size`; at most `maxLines` lines, the last one cut with dots. */
export function wrapBody(text: string, size: number, maxW: number, maxLines = 99): string[] {
  const lines: string[] = [];
  let cur = '';
  for (const word of text.split(' ')) {
    const next = cur === '' ? word : `${cur} ${word}`;
    if (cur !== '' && textWidth(next, size, BODY.track, true) > maxW) {
      lines.push(cur);
      cur = word;
    } else cur = next;
  }
  if (cur !== '') lines.push(cur);
  if (lines.length <= maxLines) return lines;
  const cut = lines.slice(0, maxLines);
  let last = cut[maxLines - 1]!;
  while (last.length > 1 && textWidth(`${last}...`, size, BODY.track, true) > maxW) last = last.slice(0, -1).trimEnd();
  cut[maxLines - 1] = `${last}...`;
  return cut;
}

/** Running text; returns the baseline after the last line. */
export function body(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, maxW: number, color: string = C.inkDim, maxLines = 99): number {
  let base = y;
  for (const line of wrapBody(text, size, maxW, maxLines)) {
    drawText(ctx, line, x, base, size, color, BODY);
    base += Math.round(size * 1.85);
  }
  return base;
}

/** Label in capitals, shrunk down to MIN_CAP before it is cut. */
export function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, maxW: number, color: string = C.ink, o: TypeOptions = {}): number {
  let s = size;
  const track = o.track ?? 0.16;
  while (s > MIN_CAP && textWidth(text, s, track) > maxW) s -= 0.5;
  return drawText(ctx, fitText(text, s, maxW, track), x, y, s, color, { ...TEXT, ...o });
}

// ---------------------------------------------------------------------------------------------------------------
// Plates

/** Big menu plate with two cut corners, the lit blade on its upper edge and the title row. */
export function menuFrame(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, accent: string = C.self, cut = 56): void {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w - cut, y);
  ctx.lineTo(x + w, y + cut);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + cut, y + h);
  ctx.lineTo(x, y + h - cut);
  ctx.closePath();
  ctx.fillStyle = rgba(C.plate, 0.95);
  ctx.fill();
  ctx.save();
  ctx.clip();
  // machined look: one lighter band under the title row and a fine line where it ends
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, rgba(C.steel, 0.1));
  g.addColorStop(0.35, rgba(C.steel, 0.02));
  g.addColorStop(1, rgba(C.steel, 0.05));
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  blade(ctx, x - 10, y, 300, 8, accent, { lean: 0.9 });
  ctx.restore();
}

/** Left edge of the language switch in the title row (menu/languages.ts); titles and notes end before it. */
export const TITLE_END = 940;

/** Title row inside a frame: symbol, title, and the emblem at the far end. */
export function menuTitle(ctx: CanvasRenderingContext2D, icon: MenuIconId, title: string, note = '', accent: string = C.self): void {
  drawMenuIcon(ctx, icon, PAD + 4, 34, 48, accent);
  const w = drawText(ctx, title, PAD + 72, 76, 36, C.ink, { lean: LEAN, weight: 0.19 });
  if (note !== '') {
    const x = PAD + 72 + w + 34;
    let size = 17;
    while (size > MIN_CAP && textWidth(note, size, BODY.track, true) > TITLE_END - x) size -= 0.5;
    body(ctx, note, x, 75, size, TITLE_END - x, C.inkDim, 1);
  }
  drawEmblem(ctx, MENU.w - PAD - 96, 30, 56, rgba(C.ink, 0.85));
  ctx.fillStyle = C.line;
  ctx.fillRect(PAD, 108, MENU.w - PAD * 2, 2);
}

/** Small caption with a leading blade. */
export function caption(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string = C.inkDim, size = 16): void {
  blade(ctx, x, y - size, 7, size, C.self);
  drawText(ctx, text, x + 22, y, size, color, { lean: LEAN, weight: 0.16 });
}

// ---------------------------------------------------------------------------------------------------------------
// Controls

/** Keyboard focus: outline just outside the blade plus a pointer on its left. */
export function focusMark(ctx: CanvasRenderingContext2D, w: Widget, notch: number): void {
  const g = 5;
  bladePath(ctx, w.x - g, w.y - g, w.w - LEAN * w.h + g * 2 - LEAN * g * 2, w.h + g * 2, { notch: notch + 3 });
  ctx.lineWidth = 3;
  ctx.strokeStyle = C.ink;
  ctx.stroke();
}

function hatch(ctx: CanvasRenderingContext2D, w: Widget, notch: number): void {
  const bw = w.w - LEAN * w.h;
  ctx.save();
  bladePath(ctx, w.x, w.y, bw, w.h, { notch });
  ctx.fillStyle = rgba(C.track, 0.16);
  ctx.fill();
  ctx.clip();
  ctx.strokeStyle = rgba(C.track, 0.5);
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = w.x - w.h; x < w.x + w.w + w.h; x += 16) {
    ctx.moveTo(x, w.y + w.h);
    ctx.lineTo(x + w.h, w.y);
  }
  ctx.stroke();
  ctx.restore();
}

export type ButtonKind = 'primary' | 'normal' | 'quiet' | 'danger';
export interface ButtonContent {
  label: string;
  icon?: MenuIconId;
  /** Second line (current values). */
  sub?: string;
  /** Value at the right end. */
  value?: string;
  kind?: ButtonKind;
  size?: number;
  center?: boolean;
}

/** Leaning button inside the widget's hit area. */
export function button(ctx: CanvasRenderingContext2D, w: Widget, o: ButtonContent, look: Look = IDLE): void {
  const { x, y, h } = w, bw = w.w - LEAN * h, kind = o.kind ?? 'normal', notch = Math.min(22, h * 0.24);
  const off = w.enabled === false, main = kind === 'primary', danger = kind === 'danger';
  const accent = danger ? C.danger : C.self;
  if (off) hatch(ctx, w, notch);
  else {
    bladePath(ctx, x, y, bw, h, { notch });
    ctx.fillStyle = look.press ? C.ink
      : main ? rgba(C.self, look.hover ? 1 : 0.88)
      : danger ? rgba(C.danger, look.hover ? 0.95 : 0.8)
      : rgba(C.steel, look.hover ? 0.42 : kind === 'quiet' ? 0.1 : 0.19);
    ctx.fill();
    if (danger && !look.press) {
      ctx.save();
      ctx.clip();
      hazardTicks(ctx, x - 20, y + h - 9, w.w + 40, 9, rgba(C.inkDark, 0.55), 26);
      ctx.restore();
    }
    if (kind === 'normal' || kind === 'quiet') blade(ctx, x, y, look.hover || look.press ? 12 : 6, h, look.press ? C.self : accent);
    if (look.hover && !look.press) blade(ctx, x, y + h - 6, bw, 6, C.ink);
  }
  if (look.focus) focusMark(ctx, w, notch);
  const ink = off ? rgba(C.inkDim, 0.55) : look.press || main || danger ? C.inkDark : C.ink;
  const dim = off ? ink : look.press || main || danger ? rgba(C.inkDark, 0.82) : C.inkDim;
  const size = o.size ?? Math.min(34, h * 0.34), icon = o.icon === undefined ? 0 : Math.round(h * 0.42);
  const two = o.sub !== undefined && o.sub !== '';
  const base = y + (h + size - (two ? 34 : 0)) / 2; // label 34 px above the second line
  const left = x + LEAN * h * 0.5 + (icon > 0 ? h * 0.3 : 30);
  if (o.center === true) {
    const tw = Math.min(bw - 40 - icon * 1.5, textWidth(o.label, size, 0.16)), total = tw + (icon > 0 ? icon * 1.35 : 0);
    const cx = x + w.w / 2 - total / 2;
    if (o.icon !== undefined) drawMenuIcon(ctx, o.icon, cx, y + (h - icon) / 2, icon, ink);
    label(ctx, o.label, cx + (icon > 0 ? icon * 1.35 : 0), base, size, bw - 40 - icon * 1.35, ink, { weight: 0.18 });
    return;
  }
  if (o.icon !== undefined) drawMenuIcon(ctx, o.icon, left, y + (h - icon) / 2, icon, off ? ink : main || danger || look.press ? C.inkDark : C.self);
  const tx = left + (icon > 0 ? icon + h * 0.26 : 0), right = x + bw - 18;
  const vw = o.value === undefined ? 0 : textWidth(o.value, 18, 0.16);
  if (o.value !== undefined) label(ctx, o.value, right, base - (size - 18) / 2, 18, right - tx - 120, dim, { align: 'right', weight: 0.16 });
  label(ctx, o.label, tx, base, size, right - tx - (vw > 0 ? vw + 24 : 0), ink, { weight: 0.18 });
  if (two) label(ctx, o.sub!, tx - LEAN * 34, base + 34, 18, right - tx, dim, { weight: 0.155 });
}

/** One value of a choice: click selects it directly. */
export function option(ctx: CanvasRenderingContext2D, w: Widget, text: string, selected: boolean, look: Look = IDLE, size = 20): void {
  const { x, y, h } = w, bw = w.w - LEAN * h, off = w.enabled === false, notch = 10;
  if (off) hatch(ctx, w, notch);
  if (!off || selected) {
    bladePath(ctx, x, y, bw, h, { notch });
    ctx.fillStyle = look.press ? C.ink : selected ? rgba(C.self, off ? 0.28 : look.hover ? 1 : 0.88) : rgba(C.steel, look.hover ? 0.4 : 0.15);
    ctx.fill();
  }
  if (selected && !off) blade(ctx, x, y + h - 6, bw, 6, look.press ? C.self : C.ink);
  else if (look.hover && !look.press) blade(ctx, x, y + h - 4, bw, 4, C.ink);
  if (look.focus) focusMark(ctx, w, notch);
  const ink = off ? rgba(C.inkDim, 0.6) : selected || look.press ? C.inkDark : C.ink;
  // the tick marks the choice without colour; narrow cells keep the filled plate and the foot line
  const tick = selected && w.w >= 128 ? size * 0.9 : 0;
  const room = bw - 18 - (tick > 0 ? tick + 8 : 0), tw = Math.min(room, textWidth(text, size, 0.16));
  const cx = x + w.w / 2 - (tw + (tick > 0 ? tick + 8 : 0)) / 2;
  if (tick > 0) drawMenuIcon(ctx, 'check', cx, y + h / 2 - tick / 2, tick, ink);
  label(ctx, text, cx + (tick > 0 ? tick + 8 : 0), y + h / 2 + size / 2, size, room, ink, { weight: 0.17 });
}

/** Left and right end of the track of a slider widget (px): the value text stands behind it. */
export function sliderTrack(w: Widget): { x0: number; x1: number } {
  return { x0: w.x + 26, x1: w.x + w.w - 150 };
}

/** Track of leaning cells with a handle; `t` is 0..1. */
export function slider(ctx: CanvasRenderingContext2D, w: Widget, t: number, text: string, look: Look = IDLE): void {
  const { x, y, h } = w, bw = w.w - LEAN * h, off = w.enabled === false, { x0, x1 } = sliderTrack(w);
  if (off) hatch(ctx, w, 10);
  else {
    bladePath(ctx, x, y, bw, h, { notch: 10 });
    ctx.fillStyle = rgba(C.steel, look.hover || look.press ? 0.3 : 0.13);
    ctx.fill();
  }
  if (look.focus) focusMark(ctx, w, 10);
  const color = off ? rgba(C.track, 0.8) : C.self, n = 24, gap = 4, cell = (x1 - x0 - gap * (n - 1)) / n;
  const th = 16, ty = y + h / 2 - th / 2, v = Math.min(1, Math.max(0, t));
  for (let i = 0; i < n; i++) {
    const on = (i + 0.5) / n <= v;
    blade(ctx, x0 + i * (cell + gap), on ? ty : ty + th - 5, cell, on ? th : 5, on ? color : rgba(C.track, 0.9));
  }
  const hx = x0 + (x1 - x0) * v - 7;
  if (!off) blade(ctx, hx - LEAN * 20, y + h / 2 - 20, 14, 40, look.press ? C.self : C.ink);
  label(ctx, text, x + bw - 6, y + h / 2 + 10, 20, 128, off ? rgba(C.inkDim, 0.6) : C.ink, { align: 'right', weight: 0.17 });
}

/** Fact chip: symbol, number, unit. Returns the width. */
export function fact(ctx: CanvasRenderingContext2D, icon: MenuIconId, value: string, unit: string, x: number, y: number, size = 22): number {
  drawMenuIcon(ctx, icon, x, y - size, size, C.self);
  const v = drawText(ctx, value, x + size + 12, y, size, C.ink, { lean: LEAN, weight: 0.18 });
  const u = drawText(ctx, unit, x + size + 12 + v + 10, y, 15, C.inkDim, { weight: 0.15 });
  return size + 22 + v + u;
}

// ---------------------------------------------------------------------------------------------------------------
// Base class

export interface MenuScreenOptions { name: string; surface?: PanelSurface; distance?: number }

/** A menu on the shared menu canvas. */
export abstract class MenuScreen extends Panel implements UiScreen {
  readonly distance: number | undefined;
  /** A cell of the language switch was clicked. The App sets it for every menu. */
  onLanguage: (language: Language) => void = () => {};

  constructor(o: MenuScreenOptions) {
    super({ widthPx: MENU.w, heightPx: MENU.h, widthM: MENU.widthM, maxHz: 30, transparent: true, mipmaps: true, surface: o.surface });
    this.mesh.name = o.name;
    this.distance = o.distance;
  }

  get panel(): Panel {
    return this;
  }

  protected look(id: string): Look {
    return { hover: this.hovered === id, press: this.pressed === id, focus: this.focused === id };
  }

  protected widget(id: string): Widget {
    const w = this.widgets.find((x) => x.id === id);
    if (w === undefined) throw new Error(`No widget ${id}`);
    return w;
  }
}
