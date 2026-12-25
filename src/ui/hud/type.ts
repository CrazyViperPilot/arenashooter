// HUD typeface: capitals, digits and punctuation as strokes on a small grid (no font file, identical on every device).
// Chamfered corners, tabular digits; weight, tracking and lean are parameters. The outer edge of the strokes fills the cap
// box exactly at any weight, so layouts can rely on `size` = cap height in px.
//
// Glyph notation: strokes separated by '|', points as column + row. Columns: a = left, b = left + chamfer, m = middle,
// y = right - chamfer, z = right. Rows: 0 = top, 1 = top + chamfer, 2 = middle - chamfer, 3 = middle, 4 = middle + chamfer,
// 5 = bottom - chamfer, 6 = baseline. '*' closes a stroke, a single point is a dot.

import { ACCENT_LOWER, ACCENT_LOWER_ROW, ACCENT_ROW, ACCENT_UPPER } from './typeAccents';
import { EXTRA_SOURCE, LOWER_ROW, LOWER_SOURCE } from './typeLower';

const DIGIT = 0.62;
const LETTER = 0.64;
const CHAMFER = 0.15;
const DEFAULT_WEIGHT = 0.15;
const DEFAULT_TRACK = 0.15;
const SPACE = 0.34;

const SOURCE: Readonly<Record<string, readonly [number, string]>> = {
  '0': [DIGIT, 'b0 y0 z1 z5 y6 b6 a5 a1*'],
  '1': [DIGIT, 'b1 m0 m6'],
  '2': [DIGIT, 'a1 b0 y0 z1 z2 y3 b3 a4 a6 z6'],
  '3': [DIGIT, 'a0 y0 z1 z2 y3 z4 z5 y6 a6|b3 y3'],
  '4': [DIGIT, 'a0 a3 z3|z0 z6'],
  '5': [DIGIT, 'z0 a0 a3 y3 z4 z5 y6 a6'],
  '6': [DIGIT, 'z0 b0 a1 a5 b6 y6 z5 z4 y3 a3'],
  '7': [DIGIT, 'a0 z0 z1 m4 m6'],
  '8': [DIGIT, 'b0 y0 z1 z2 y3 z4 z5 y6 b6 a5 a4 b3 a2 a1*|b3 y3'],
  '9': [DIGIT, 'a6 y6 z5 z1 y0 b0 a1 a2 b3 z3'],
  A: [LETTER, 'a6 a1 b0 y0 z1 z6|a4 z4'],
  B: [LETTER, 'a0 y0 z1 z2 y3 z4 z5 y6 a6*|a3 y3'],
  C: [LETTER, 'z0 b0 a1 a5 b6 z6'],
  D: [LETTER, 'a0 y0 z1 z5 y6 a6*'],
  E: [0.58, 'z0 a0 a6 z6|a3 y3'],
  F: [0.58, 'z0 a0 a6|a3 y3'],
  G: [LETTER, 'z0 b0 a1 a5 b6 z6 z3 m3'],
  H: [LETTER, 'a0 a6|z0 z6|a3 z3'],
  I: [0.15, 'm0 m6'],
  J: [0.58, 'z0 z5 y6 b6 a5'],
  K: [LETTER, 'a0 a6|z0 z1 b3 z5 z6|a3 b3'],
  L: [0.56, 'a0 a6 z6'],
  M: [0.84, 'a6 a0 m3 z0 z6'],
  N: [0.68, 'a6 a0 z6 z0'],
  O: [LETTER, 'b0 y0 z1 z5 y6 b6 a5 a1*'],
  P: [LETTER, 'a6 a0 y0 z1 z2 y3 a3'],
  Q: [LETTER, 'b0 y0 z1 z5 y6 b6 a5 a1*|m4 z6'],
  R: [LETTER, 'a6 a0 y0 z1 z2 y3 a3|m3 z5 z6'],
  S: [LETTER, 'z0 b0 a1 a2 b3 y3 z4 z5 y6 a6'],
  T: [0.62, 'a0 z0|m0 m6'],
  U: [LETTER, 'a0 a5 b6 y6 z5 z0'], // both corners cut: with a square one the leaning U read as a V
  V: [0.68, 'a0 a3 m6 z3 z0'],
  W: [0.84, 'a0 a6 m3 z6 z0'],
  X: [LETTER, 'a0 a1 z5 z6|z0 z1 a5 a6'],
  Y: [LETTER, 'a0 a1 m3 z1 z0|m3 m6'],
  Z: [LETTER, 'a0 z0 z1 a5 a6 z6'],
  '-': [0.42, 'a3 z3'],
  '+': [0.56, 'a3 z3|m2 m4'],
  '=': [0.5, 'a2 z2|a4 z4'],
  '/': [0.44, 'z0 a6'],
  ':': [0.17, 'm2|m4'],
  '.': [0.17, 'm6'],
  ',': [0.2, 'm5 a6'],
  '!': [0.17, 'm0 m4|m6'],
  '?': [0.56, 'a0 y0 z1 z2 y3 m3 m4|m6'],
  "'": [0.17, 'm0 m1'],
  '"': [0.4, 'a0 a1|z0 z1'],
  '„': [0.44, 'b5 a6|z5 y6'],
  '“': [0.44, 'b0 a1|z0 y1'],
  '”': [0.44, 'b0 a1|z0 y1'],
  '(': [0.3, 'z0 a1 a5 z6'],
  ')': [0.3, 'a0 z1 z5 a6'],
  '_': [LETTER, 'a6 z6'],
  '#': [0.7, 'a2 z2|a4 z4|b0 b6|y0 y6'],
  '%': [0.7, 'z0 a6|a1|z5'],
  '&': [0.68, 'z6 a2 a1 b0 m1 a4 a5 b6 m6 z4'],
};

interface Stroke { readonly pts: Float32Array; readonly closed: boolean } // pts: x share, x chamfers, y share, y chamfers
interface Glyph { readonly w: number; readonly strokes: readonly Stroke[] }

const COLUMN: Readonly<Record<string, readonly [number, number]>> = { a: [0, 0], b: [0, 1], m: [0.5, 0], y: [1, -1], z: [1, 0], c: [0.2, 0], x: [0.8, 0] }; // c, x: pairs of dots
const ROW: readonly (readonly [number, number])[] = [[0, 0], [0, 1], [0.5, -1], [0.5, 0], [0.5, 1], [1, -1], [1, 0]];

function parse(w: number, src: string, rows = ROW): Glyph {
  return {
    w,
    strokes: src.split('|').map((s) => {
      const closed = s.endsWith('*');
      const pts = (closed ? s.slice(0, -1) : s).split(' ').flatMap((p) => [...COLUMN[p[0]!]!, ...rows[Number(p.slice(1))]!]);
      return { pts: new Float32Array(pts), closed };
    }),
  };
}

const GLYPHS: ReadonlyMap<string, Glyph> = new Map([
  ...Object.entries({ ...SOURCE, ...EXTRA_SOURCE }).map(([k, v]) => [k, parse(v[0], v[1])] as const),
  ...Object.entries(LOWER_SOURCE).map(([k, v]) => [k, parse(v[0], v[1], LOWER_ROW)] as const), // drawn with `mixed` only
  ...Object.entries(ACCENT_UPPER).map(([k, v]) => [k, parse(v[0], v[1], [...ROW, ...ACCENT_ROW])] as const),
  ...Object.entries(ACCENT_LOWER).map(([k, v]) => [k, parse(v[0], v[1], [...LOWER_ROW, ...ACCENT_LOWER_ROW])] as const),
]);

/** True when the typeface has its own glyph for every character (after upper-casing). */
export function hasGlyphs(text: string): boolean {
  for (const c of text.toUpperCase()) if (c !== ' ' && !GLYPHS.has(c)) return false;
  return true;
}

export interface TypeOptions {
  /** Stroke width as a share of the cap height. */
  weight?: number;
  /** Space between glyph boxes as a share of the cap height. */
  track?: number;
  /** Horizontal shear (tan of the angle); the baseline stays in place. */
  lean?: number;
  align?: 'left' | 'center' | 'right';
  /** Dark contour as a share of the cap height (0 = none): legibility over any background. */
  outline?: number;
  outlineColor?: string;
  /** Keep lower-case letters (running text in the menus). The HUD writes capitals. */
  mixed?: boolean;
}

/** Advance width of `text` in px at cap height `size` (without trailing tracking). */
export function textWidth(text: string, size: number, track = DEFAULT_TRACK, mixed = false): number {
  const t = mixed ? text : text.toUpperCase();
  let w = 0;
  for (const c of t) w += (c === ' ' ? SPACE : (GLYPHS.get(c)?.w ?? LETTER)) + track;
  return t.length === 0 ? 0 : (w - track) * size;
}

/** `text`, shortened with '..' until it fits `maxWidth`. */
export function fitText(text: string, size: number, maxWidth: number, track = DEFAULT_TRACK): string {
  if (textWidth(text, size, track) <= maxWidth) return text;
  for (let n = text.length - 1; n > 0; n--) {
    const s = `${text.slice(0, n).replace(/[\s\-_.]+$/, '')}..`;
    if (textWidth(s, size, track) <= maxWidth) return s;
  }
  return '..';
}

type Pen = Pick<CanvasRenderingContext2D, 'beginPath' | 'moveTo' | 'lineTo' | 'closePath'>;

function tracePath(ctx: Pen, text: string, x0: number, size: number, weight: number, track: number): void {
  const w = weight * size;
  const c = CHAMFER * size;
  const h = size - w;
  let x = x0;
  ctx.beginPath();
  for (const ch of text) {
    const g = GLYPHS.get(ch);
    if (g === undefined) {
      x += ((ch === ' ' ? SPACE : LETTER) + track) * size;
      continue;
    }
    const gw = Math.max(0, g.w * size - w);
    for (const s of g.strokes) {
      const p = s.pts;
      for (let i = 0; i < p.length; i += 4) {
        const px = x + w / 2 + p[i]! * gw + p[i + 1]! * c;
        const py = -size + w / 2 + p[i + 2]! * h + p[i + 3]! * c;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
        if (p.length === 4) ctx.lineTo(px, py + 0.01); // a dot: the square caps draw the square
      }
      if (s.closed) ctx.closePath();
    }
    x += (g.w + track) * size;
  }
}

/** Draws `text` with its baseline at y. Characters without a glyph fall back to the system font. Returns the width. */
export function drawText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, o: TypeOptions = {}): number {
  const mixed = o.mixed ?? false, t = mixed ? text : text.toUpperCase();
  const weight = o.weight ?? DEFAULT_WEIGHT, track = o.track ?? DEFAULT_TRACK, lean = o.lean ?? 0, outline = o.outline ?? 0;
  const width = textWidth(t, size, track, mixed);
  const x0 = o.align === 'right' ? x - width : o.align === 'center' ? x - width / 2 : x;
  ctx.save();
  ctx.transform(1, 0, -lean, 1, x0, y);
  ctx.lineJoin = 'miter';
  ctx.miterLimit = 2.6;
  ctx.lineCap = 'square';
  tracePath(ctx, t, 0, size, weight, track);
  if (outline > 0) {
    ctx.strokeStyle = o.outlineColor ?? 'rgba(5,7,11,0.82)';
    ctx.lineWidth = (weight + outline * 2) * size;
    ctx.stroke();
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = weight * size;
  ctx.stroke();
  if (!hasGlyphs(t)) {
    ctx.font = `bold ${Math.round(size * 1.3)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = color;
    let cx = 0;
    for (const ch of t) {
      const adv = ch === ' ' ? SPACE : (GLYPHS.get(ch)?.w ?? LETTER);
      if (ch !== ' ' && !GLYPHS.has(ch)) ctx.fillText(ch, cx + (adv * size) / 2, 0, adv * size);
      cx += (adv + track) * size;
    }
  }
  ctx.restore();
  return width;
}

/** The strokes of `text` as an SVG path (baseline at y = 0, cap height `size`); for the DOM parts of the menus. */
export function textPath(text: string, size: number, o: Pick<TypeOptions, 'weight' | 'track' | 'lean' | 'mixed'> = {}): { d: string; width: number; stroke: number } {
  const weight = o.weight ?? DEFAULT_WEIGHT, track = o.track ?? DEFAULT_TRACK, lean = o.lean ?? 0;
  const t = o.mixed === true ? text : text.toUpperCase();
  let d = '';
  const at = (c: string, x: number, y: number): void => { d += `${c}${(x - lean * y).toFixed(1)} ${y.toFixed(1)}`; };
  const pen = {
    beginPath: () => undefined, closePath: () => { d += 'Z'; },
    moveTo: (x: number, y: number) => at('M', x, y), lineTo: (x: number, y: number) => at('L', x, y),
  };
  tracePath(pen, t, 0, size, weight, track);
  return { d, width: textWidth(t, size, track, true), stroke: weight * size };
}
