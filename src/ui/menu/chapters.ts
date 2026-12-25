// The campaign in the menus (docs/campaign): what stands on the page before and after a chapter, drawn once for the briefing and
// for the results.
import { chapterDef, chapterWave, LAST_CHAPTER } from '../../config/campaign';
import type { MatchConfig } from '../../config/match';
import { startLives } from '../../config/survival';
import type { DifficultyId } from '../../core/types';
import { t } from '../../i18n/i18n';
import { chapterStory } from '../../i18n/story';
import { MAPS } from '../../maps/registry';
import { DIFFICULTY_LABEL } from '../MatchSetup';
import { drawIcon, type IconId } from '../hud/icons';
import { blade } from '../hud/shapes';
import { LEAN, rgba } from '../hud/tokens';
import { drawText } from '../hud/type';
import { ARENA_COLOR } from './arenaInfo';
import { body, caption, label, MENU, MENU_COLORS, PAD } from './kit';
import { drawPreview, type ArenaPreviews } from './previews';

/** Colour of the enemy in the menus of the campaign. */
export const CORE_INK = '#ff5a48';

/** "CHAPTER 3" */
export function chapterText(chapter: number): string {
  return t('CHAPTER {n}', { n: chapter });
}
export function chapterTitle(chapter: number): string {
  return chapterStory(chapter).title.toUpperCase();
}

/** Lives, robots and what waits at the end, as they are on the chosen difficulty. */
function facts(chapter: number, difficulty: DifficultyId): readonly (readonly [IconId, string, string])[] {
  const lives = startLives({ mode: 'campaign', lives: 0, difficulty }), core = chapterDef(chapter).commander === null;
  return [
    ['life', String(lives), t('LIVES')],
    core ? ['target', '3 x 3', t('ANCHORS')] : ['target', String(chapterWave(chapter, difficulty).count), t('ROBOTS')],
    ['hazard', '', core ? t('THE CORE') : t('COMMANDER')],
  ];
}

/** A paragraph block: running text in several paragraphs, returns the baseline after it. */
export function paragraphs(ctx: CanvasRenderingContext2D, texts: readonly string[], x: number, y: number, size: number, w: number, color: string): number {
  let base = y;
  for (const text of texts) base = body(ctx, text, x, base, size, w, color) + Math.round(size * 0.75);
  return base;
}

/** The goal on a bar of its own. */
export function goalBar(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, w: number): void {
  const C = MENU_COLORS, h = 64;
  blade(ctx, x, y, w - LEAN * h, h, rgba(C.warn, 0.16), { notch: 14 });
  blade(ctx, x, y, 10, h, C.warn);
  drawIcon(ctx, 'target', x + 46, y + 17, 30, C.warn);
  body(ctx, text, x + 98, y + 42, 21, w - 150, C.ink, 1);
}

/** The whole page of a briefing below a title row: picture and facts on the left, the story and the goal on the right. */
export function drawBriefing(ctx: CanvasRenderingContext2D, previews: ArenaPreviews | null, c: Pick<MatchConfig, 'difficulty'>, chapter: number, top: number): void {
  const C = MENU_COLORS, def = chapterDef(chapter), story = chapterStory(chapter), left = PAD, iw = 520, ih = 410, x = left + iw + 44, w = MENU.w - PAD - 20 - x;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(left + iw - 40, top);
  ctx.lineTo(left + iw, top + 40);
  ctx.lineTo(left + iw, top + ih);
  ctx.lineTo(left + 40, top + ih);
  ctx.lineTo(left, top + ih - 40);
  ctx.closePath();
  ctx.clip();
  drawPreview(ctx, previews, def.map, left, top, iw, ih);
  const g = ctx.createLinearGradient(0, top + ih - 130, 0, top + ih);
  g.addColorStop(0, rgba(C.plate, 0));
  g.addColorStop(1, rgba(C.plate, 0.95));
  ctx.fillStyle = g;
  ctx.fillRect(left, top + ih - 130, iw, 130);
  ctx.fillStyle = ARENA_COLOR[def.map];
  ctx.fillRect(left, top, iw, 6);
  ctx.restore();
  label(ctx, MAPS[def.map].name, left + 36, top + ih - 24, 28, iw - 70, C.ink, { weight: 0.18 });

  const list = facts(chapter, c.difficulty), fy = top + ih + 24, cw = (iw - 16) / 3;
  list.forEach(([icon, value, name], i) => {
    const fx = left + i * (cw + 8), last = value === '';
    ctx.fillStyle = rgba(C.steel, 0.1);
    ctx.fillRect(fx, fy, cw, 104);
    drawIcon(ctx, icon, last ? fx + cw / 2 - 20 : fx + 18, fy + 16, 40, last ? CORE_INK : C.self);
    if (!last) drawText(ctx, value, fx + 72, fy + 52, 32, C.ink, { lean: LEAN, weight: 0.18 });
    label(ctx, name, fx + cw / 2, fy + 86, 16, cw - 16, C.inkDim, { align: 'center', weight: 0.155 });
  });

  caption(ctx, `${chapterText(chapter)} / ${LAST_CHAPTER}`, x, top + 20, C.inkDim, 18);
  label(ctx, chapterTitle(chapter), x - 8, top + 76, 40, w, chapter === LAST_CHAPTER ? CORE_INK : C.ink, { weight: 0.19 });
  paragraphs(ctx, story.briefing, x - 8, top + 132, 19, w, C.ink);
  goalBar(ctx, story.goal, x - 14, top + ih + 64, w + 20);
}

/** "Medium", for the foot of a page. */
export function levelText(difficulty: DifficultyId): string {
  return t(DIFFICULTY_LABEL[difficulty]);
}
