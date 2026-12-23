// Language switch of the menus (docs/languages): a flag plus the language's own name or code, on every menu at the top. It
// works for a player who cannot read a word of the current language, so nothing in here is ever translated.
import { LANGUAGES, LANGUAGE_NAME, type Language } from '../../config/language';
import { getLanguage } from '../../i18n/i18n';
import { blade, bladePath } from '../hud/shapes';
import { LEAN, rgba } from '../hud/tokens';
import { drawText, textWidth } from '../hud/type';
import type { Widget } from '../widgets';
import { focusMark, MENU_COLORS, type Look } from './kit';

/** `name`: flag and own name, `code`: flag and two letters, `flag`: the flag alone. */
export type LanguageFace = 'name' | 'code' | 'flag';
const GAP = 4;
/** Cell size per face (px). */
const CELL: Readonly<Record<LanguageFace, { w: number; h: number }>> = { name: { w: 196, h: 72 }, code: { w: 108, h: 68 }, flag: { w: 76, h: 72 } };

/** Three cells whose row ends at `right`. */
export function languageWidgets(face: LanguageFace, right: number, y: number): Widget[] {
  const { w, h } = CELL[face], x = right - LANGUAGES.length * (w + GAP) + GAP;
  return LANGUAGES.map((l, i) => ({ id: `lang:${l}`, x: x + i * (w + GAP), y, w, h }));
}

/** The switch in the title row of a full menu, left of the emblem. */
export function titleLanguages(): Widget[] {
  return languageWidgets('code', 1290, 20);
}

/** Language of a widget of `languageWidgets`, null for any other widget. */
export function languageOf(widget: string): Language | null {
  return LANGUAGES.find((l) => widget === `lang:${l}`) ?? null;
}

/** Flat flags on a grid of 36 x 24: filled areas, or lines when `line` gives their width. */
export interface FlagShape { color: string; points: readonly number[]; line?: number }
export const FLAG = { w: 36, h: 24 } as const;
const area = (color: string, x: number, y: number, w: number, h: number): FlagShape => ({ color, points: [x, y, x + w, y, x + w, y + h, x, y + h] });
const line = (color: string, width: number, ...points: number[]): FlagShape => ({ color, points, line: width });
const WHITE = '#ffffff', RED = '#c8102e';
export const FLAG_SHAPES: Readonly<Record<Language, readonly FlagShape[]>> = {
  en: [
    area('#012169', 0, 0, 36, 24), line(WHITE, 5, 0, 0, 36, 24), line(WHITE, 5, 36, 0, 0, 24), line(RED, 1.8, 0, 0, 36, 24), line(RED, 1.8, 36, 0, 0, 24),
    area(WHITE, 14, 0, 8, 24), area(WHITE, 0, 8, 36, 8), area(RED, 15.6, 0, 4.8, 24), area(RED, 0, 9.6, 36, 4.8),
  ],
  de: [area('#101010', 0, 0, 36, 8), area('#dd0000', 0, 8, 36, 8), area('#ffce00', 0, 16, 36, 8)],
  pl: [area(WHITE, 0, 0, 36, 12), area('#dc143c', 0, 12, 36, 12)],
};

export function drawFlag(ctx: CanvasRenderingContext2D, language: Language, x: number, y: number, h: number): void {
  const k = h / FLAG.h;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.fillStyle = rgba(MENU_COLORS.ink, 0.9); // light rim: black and white both keep their edge on any plate
  ctx.fillRect(-1.2, -1.2, FLAG.w + 2.4, FLAG.h + 2.4);
  ctx.beginPath();
  ctx.rect(0, 0, FLAG.w, FLAG.h);
  ctx.clip();
  for (const s of FLAG_SHAPES[language]) {
    ctx.beginPath();
    for (let i = 0; i < s.points.length; i += 2) {
      if (i === 0) ctx.moveTo(s.points[0]!, s.points[1]!);
      else ctx.lineTo(s.points[i]!, s.points[i + 1]!);
    }
    if (s.line === undefined) {
      ctx.fillStyle = s.color;
      ctx.fill();
    } else {
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.line;
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Draws the cells among `widgets`; the current language is filled. */
export function drawLanguages(ctx: CanvasRenderingContext2D, widgets: readonly Widget[], face: LanguageFace, look: (id: string) => Look): void {
  const C = MENU_COLORS, now = getLanguage();
  for (const w of widgets) {
    const language = languageOf(w.id);
    if (language === null) continue;
    const { x, y, h } = w, bw = w.w - LEAN * h, on = language === now, l = look(w.id);
    bladePath(ctx, x, y, bw, h, { notch: 10 });
    ctx.fillStyle = l.press ? C.ink : on ? rgba(C.self, l.hover ? 1 : 0.88) : rgba(C.steel, l.hover ? 0.42 : 0.17);
    ctx.fill();
    if (on || l.hover) blade(ctx, x, y + h - 6, bw, 6, l.press ? C.self : C.ink);
    if (l.focus) focusMark(ctx, w, 10);
    const fh = face === 'name' ? 26 : 24, fw = (fh * FLAG.w) / FLAG.h;
    const text = face === 'name' ? LANGUAGE_NAME[language] : language, size = face === 'name' ? 19 : 17, gap = face === 'name' ? 13 : 9;
    const tw = face === 'flag' ? 0 : gap + textWidth(text, size), at = x + (w.w - fw - tw) / 2 - 3;
    drawFlag(ctx, language, at, y + (h - fh) / 2, fh);
    if (face !== 'flag') drawText(ctx, text, at + fw + gap, y + (h + size) / 2, size, on || l.press ? C.inkDark : C.ink, { lean: LEAN, weight: 0.18 });
  }
}
