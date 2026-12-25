// The chapters of the campaign (docs/campaign): the way from the works to the volcano as eight cards. What was never reached stays
// covered; what is done can be played again at any time.
import { chapterDone, chapterEntry, type CampaignBook } from '../config/campaignRecords';
import { chapterDef, LAST_CHAPTER } from '../config/campaign';
import { t } from '../i18n/i18n';
import { chapterStory } from '../i18n/story';
import { MAPS } from '../maps/registry';
import { DIFFICULTY_LABEL, opponentsText, type MatchDraft } from './MatchSetup';
import { ARENA_COLOR } from './menu/arenaInfo';
import { chapterText, chapterTitle, CORE_INK } from './menu/chapters';
import { drawMenuIcon } from './menu/icons';
import { body, button, caption, label, MENU, MENU_COLORS, menuFrame, MenuScreen, menuTitle, PAD, type Look } from './menu/kit';
import { drawLanguages, languageOf, titleLanguages } from './menu/languages';
import { drawPreview, type ArenaPreviews } from './menu/previews';
import type { PanelSurface } from './Panel';
import { blade } from './hud/shapes';
import { LEAN, rgba } from './hud/tokens';
import { drawText } from './hud/type';
import { formatClock } from './theme';
import type { Widget } from './widgets';

const COLUMNS = 4, GAP = 16, TOP = 122, CARD_H = 248, CARD_W = (MENU.w - PAD * 2 - GAP * (COLUMNS - 1)) / COLUMNS, IMAGE_H = 164, CUT = 24;
const INFO: Widget = { id: 'info', x: PAD, y: TOP + 2 * CARD_H + GAP + 14, w: MENU.w - PAD * 2, h: 108 };

/** `reached`: cards behind it are closed. */
export function chapterSelectLayout(reached: number): { cards: Widget[]; back: Widget; start: Widget } {
  return {
    cards: Array.from({ length: LAST_CHAPTER }, (_, i) => ({ id: `chapter:${i + 1}`, x: PAD + (i % COLUMNS) * (CARD_W + GAP), y: TOP + Math.floor(i / COLUMNS) * (CARD_H + GAP), w: CARD_W, h: CARD_H, enabled: i < reached })),
    back: { id: 'back', x: PAD, y: 768, w: 280, h: 92 },
    start: { id: 'start', x: MENU.w - PAD - 580, y: 768, w: 580, h: 92 },
  };
}

export class ChapterSelect extends MenuScreen {
  private book: CampaignBook = {};
  private reached = 1;
  private layout = chapterSelectLayout(1);

  constructor(private readonly draft: MatchDraft, private readonly previews: ArenaPreviews | null, surface?: PanelSurface) {
    super({ name: 'ui.chapters', surface });
    this.place();
  }

  private place(): void {
    const { cards, back, start } = this.layout;
    this.widgets = [...cards, back, start, ...titleLanguages()];
  }

  setBook(book: CampaignBook, reached: number): void {
    this.book = book;
    this.reached = reached;
    this.layout = chapterSelectLayout(reached);
    this.place();
    this.markDirty();
  }

  get focusStart(): string {
    return `chapter:${this.draft.config.chapter}`;
  }

  onBack(): void {
    this.draft.close();
  }

  onClick(widget: string): void {
    const language = languageOf(widget);
    if (language !== null) this.onLanguage(language);
    else if (widget === 'back') this.onBack();
    else if (widget === 'start') this.draft.start();
    else if (widget.startsWith('chapter:')) {
      const chapter = Number(widget.slice(8)), { config, settings } = this.draft;
      if (chapter <= this.reached && chapter !== config.chapter) this.draft.change({ ...config, chapter, mapId: chapterDef(chapter).map }, settings);
    }
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    const { cards, back, start } = this.layout, { config } = this.draft, now = config.chapter;
    menuFrame(ctx, 0, 0, MENU.w, MENU.h);
    menuTitle(ctx, 'arena', t('CHAPTERS'), t('From the works to the volcano.'));
    drawLanguages(ctx, this.widgets, 'code', (id) => this.look(id));
    cards.forEach((c, i) => this.drawCard(ctx, c, i + 1, i + 1 === now, this.look(c.id)));
    this.drawInfo(ctx, now);
    button(ctx, back, { label: t('BACK'), icon: 'back', kind: 'quiet', size: 26 }, this.look('back'));
    button(ctx, start, { label: t('BRIEFING'), icon: 'play', kind: 'primary', size: 32, sub: `${chapterText(now)} - ${opponentsText(config)}` }, this.look('start'));
  }

  private drawCard(ctx: CanvasRenderingContext2D, w: Widget, chapter: number, on: boolean, look: Look): void {
    const C = MENU_COLORS, { x, y, h } = w, cw = w.w, open = chapter <= this.reached, map = chapterDef(chapter).map, done = chapterDone(this.book, chapter);
    const outline = (g: number): void => {
      ctx.beginPath();
      ctx.moveTo(x - g, y - g);
      ctx.lineTo(x + cw - CUT + g * 0.4, y - g);
      ctx.lineTo(x + cw + g, y + CUT - g * 0.4);
      ctx.lineTo(x + cw + g, y + h + g);
      ctx.lineTo(x + CUT - g * 0.4, y + h + g);
      ctx.lineTo(x - g, y + h - CUT + g * 0.4);
      ctx.closePath();
    };
    const accent = chapter === LAST_CHAPTER ? CORE_INK : ARENA_COLOR[map];
    ctx.save();
    outline(0);
    ctx.fillStyle = look.press && open ? C.ink : on ? rgba(C.self, 0.88) : rgba(C.steel, !open ? 0.07 : look.hover ? 0.4 : 0.16);
    ctx.fill();
    ctx.clip();
    if (open) {
      drawPreview(ctx, this.previews, map, x, y, cw, IMAGE_H);
      if (!on && !look.hover) {
        ctx.fillStyle = rgba(C.plate, 0.16);
        ctx.fillRect(x, y, cw, IMAGE_H);
      }
    } else {
      // static on the line: nobody has been here yet
      for (let k = 0; k < 26; k++) {
        ctx.fillStyle = rgba(C.steel, 0.04 + 0.05 * ((k * 7) % 5) / 4);
        ctx.fillRect(x, y + k * 6.4, cw, 3);
      }
      drawMenuIcon(ctx, 'lock', x + cw / 2 - 26, y + IMAGE_H / 2 - 30, 52, rgba(C.inkDim, 0.8));
    }
    ctx.fillStyle = on || (look.press && open) ? C.ink : open ? accent : rgba(C.steel, 0.35);
    ctx.fillRect(x, y + IMAGE_H, cw, open && (on || look.hover) ? 6 : 4);
    ctx.restore();
    const flip = on || (look.press && open), ink = flip ? C.inkDark : open ? C.ink : rgba(C.inkDim, 0.75), dim = flip ? rgba(C.inkDark, 0.85) : C.inkDim;
    blade(ctx, x, y, 62, 46, on ? C.self : rgba(C.plate, 0.9));
    drawText(ctx, String(chapter), x + 26, y + 36, 27, on ? C.inkDark : open ? accent : C.inkDim, { lean: LEAN, weight: 0.19 });
    if (done !== null) {
      blade(ctx, x + cw - 68, y + IMAGE_H - 40, 46, 40, C.self);
      drawMenuIcon(ctx, 'check', x + cw - 53, y + IMAGE_H - 33, 26, C.inkDark);
    }
    label(ctx, open ? chapterTitle(chapter) : chapterText(chapter), x + 22, y + IMAGE_H + 42, 24, cw - 40, ink, { weight: 0.18 });
    const note = !open ? t('Finish chapter {n} first.', { n: chapter - 1 }) : done !== null ? t('Done on {level}.', { level: t(DIFFICULTY_LABEL[done]) }) : MAPS[map].name;
    if (open && done === null) label(ctx, note, x + 22, y + IMAGE_H + 70, 15, cw - 40, dim, { weight: 0.155 });
    else body(ctx, note, x + 24, y + IMAGE_H + 70, 15, cw - 36, dim, 1);
    if (open && (look.hover || look.focus)) {
      outline(look.focus ? 5 : 3);
      ctx.lineWidth = look.focus ? 5 : 2;
      ctx.strokeStyle = C.ink;
      ctx.stroke();
    }
  }

  private drawInfo(ctx: CanvasRenderingContext2D, chapter: number): void {
    const C = MENU_COLORS, w = INFO, x = w.x + 22, map = chapterDef(chapter).map, e = chapterEntry(this.book, chapter, this.draft.config.difficulty);
    ctx.fillStyle = chapter === LAST_CHAPTER ? CORE_INK : ARENA_COLOR[map];
    ctx.fillRect(w.x, w.y, 6, w.h);
    caption(ctx, `${chapterText(chapter)} / ${LAST_CHAPTER}`, x, w.y + 28);
    label(ctx, MAPS[map].name, x, w.y + 76, 28, 380, C.ink, { weight: 0.18 });
    body(ctx, chapterStory(chapter).goal, x + 416, w.y + 40, 20, 560, C.ink, 2);
    const right = MENU.w - PAD - 20;
    label(ctx, t('BEST TIME'), right, w.y + 28, 16, 300, C.inkDim, { align: 'right', weight: 0.155 });
    drawText(ctx, e === null ? '-' : formatClock(e.bestSeconds), right, w.y + 76, 32, e === null ? C.inkDim : C.ink, { lean: LEAN, weight: 0.18, align: 'right' });
  }
}
