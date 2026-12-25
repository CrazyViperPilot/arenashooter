// After a chapter (docs/campaign): what the player finds out, four numbers, and the way on. NEXT CHAPTER turns the page to its briefing,
// so the story never needs a detour through the lobby. A lost chapter offers another try, the last one ends the story.
import type { ChapterEntry, ChapterRecord } from '../config/campaignRecords';
import { LAST_CHAPTER } from '../config/campaign';
import type { DifficultyId } from '../core/types';
import { RADIO_LINES, radioLine, radioText } from '../config/radio';
import { getLanguage, t } from '../i18n/i18n';
import { chapterStory, epilogue } from '../i18n/story';
import { drawIcon, type IconId } from './hud/icons';
import { blade } from './hud/shapes';
import { HUD_COLORS, LEAN, rgba } from './hud/tokens';
import { drawText, textWidth } from './hud/type';
import { chapterText, chapterTitle, CORE_INK, drawBriefing, levelText, paragraphs } from './menu/chapters';
import { button, caption, label, MENU, MENU_COLORS, menuFrame, MenuScreen, menuTitle, PAD } from './menu/kit';
import { drawLanguages, languageOf, languageWidgets } from './menu/languages';
import type { ArenaPreviews } from './menu/previews';
import type { PanelSurface } from './Panel';
import { SPEAKER_NAME } from './RadioPanel';
import { RESULTS_PRESS_DELAY } from './ResultsScreen';
import { formatClock } from './theme';

export interface ChapterSummary {
  chapter: number;
  difficulty: DifficultyId;
  won: boolean;
  seconds: number;
  /** Lives left. */
  lives: number;
  kills: number;
  accuracy: number;
  /** Robots that were still to come or stood when the last life was gone; with `core`, percent of the Core. */
  left: number;
  core: boolean;
  /** Beaten best values, and the best ones with this chapter; null when nothing was stored. */
  news: readonly ChapterRecord[];
  best: ChapterEntry | null;
}
const EMPTY: ChapterSummary = { chapter: 1, difficulty: 'medium', won: false, seconds: 0, lives: 0, kills: 0, accuracy: 0, left: 0, core: false, news: [], best: null };

const FOOT_Y = 768, CELL_Y = 612, CELL_H = 124;

export class CampaignResults extends MenuScreen {
  /** Another try, or the same chapter again. */
  onRematch: () => void = () => {};
  onNext: () => void = () => {};
  onMenu: () => void = () => {};
  readonly pressDelay = RESULTS_PRESS_DELAY;
  private s: ChapterSummary = EMPTY;
  /** The briefing of the next chapter is on display. */
  private page: 'end' | 'next' = 'end';
  /** s the page still ignores presses after it was turned: the button stays where it is, and a second press must not skip the briefing. */
  private lock = 0;

  constructor(private readonly previews: ArenaPreviews | null, surface?: PanelSurface) {
    super({ name: 'campaignResults', surface });
    this.place();
  }

  /** NEXT CHAPTER is only there when there is one to go to. */
  private get more(): boolean {
    return this.s.won && this.s.chapter < LAST_CHAPTER;
  }

  get focusStart(): string {
    return this.more ? 'next' : this.s.won ? 'menu' : 'rematch';
  }

  private place(): void {
    const end = MENU.w - PAD, y = FOOT_Y, h = 92;
    const quiet = { id: 'menu', x: PAD, y, w: 280, h }, langs = languageWidgets('flag', 640, y);
    for (const l of langs) l.y = y + (h - l.h) / 2;
    this.widgets = this.page === 'next' ? [quiet, { id: 'next', x: end - 580, y, w: 580, h }, ...langs]
      : this.more ? [quiet, { id: 'rematch', x: 700, y, w: 280, h }, { id: 'next', x: end - 410, y, w: 410, h }, ...langs]
      : [quiet, { id: 'rematch', x: end - 580, y, w: 580, h }, ...langs];
  }

  setChapter(s: ChapterSummary): void {
    this.s = s;
    this.page = 'end';
    this.place();
    this.markDirty();
  }

  tick(dt: number): void {
    this.lock = Math.max(0, this.lock - dt);
  }

  onClick(widget: string): void {
    if (this.lock > 0) return;
    const language = languageOf(widget);
    if (language !== null) this.onLanguage(language);
    else if (widget === 'rematch') this.onRematch();
    else if (widget === 'menu') this.onMenu();
    else if (widget === 'next' && this.page === 'next') this.onNext();
    else if (widget === 'next') {
      this.page = 'next';
      this.lock = RESULTS_PRESS_DELAY;
      this.place();
      this.markDirty();
    }
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    const s = this.s, last = s.chapter === LAST_CHAPTER;
    menuFrame(ctx, 0, 0, MENU.w, MENU.h, s.won ? HUD_COLORS.self : HUD_COLORS.danger);
    drawLanguages(ctx, this.widgets, 'flag', (id) => this.look(id));
    button(ctx, this.widget('menu'), { label: t('LOBBY'), icon: 'lobby', kind: 'quiet', size: 26 }, this.look('menu'));
    if (this.page === 'next') {
      menuTitle(ctx, 'play', t('BRIEFING'));
      drawBriefing(ctx, this.previews, s, s.chapter + 1, 136);
      button(ctx, this.widget('next'), { label: t('START MISSION'), icon: 'play', kind: 'primary', size: 32, sub: `${chapterText(s.chapter + 1)} - ${levelText(s.difficulty)}` }, this.look('next'));
      return;
    }
    this.drawHead(ctx);
    if (s.won) this.drawStory(ctx, last ? epilogue() : [chapterStory(s.chapter).after]);
    else this.drawStory(ctx, [t('HALCYON logs the incident and moves on. The chapter starts again, the way so far is safe.'), chapterStory(s.chapter).goal]);
    this.drawCells(ctx);
    button(ctx, this.widget('rematch'), this.more ? { label: t('AGAIN'), icon: 'restart', size: 26 } : { label: t(s.won ? 'AGAIN' : 'TRY AGAIN'), icon: 'restart', kind: s.won ? 'normal' : 'primary', size: 32 }, this.look('rematch'));
    if (this.more) button(ctx, this.widget('next'), { label: t('NEXT CHAPTER'), icon: 'play', kind: 'primary', size: 30 }, this.look('next'));
  }

  private drawHead(ctx: CanvasRenderingContext2D): void {
    const C = HUD_COLORS, s = this.s, last = s.chapter === LAST_CHAPTER, accent = s.won ? C.self : C.danger, H = 210;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(MENU.w - 56, 0);
    ctx.lineTo(MENU.w, 56);
    ctx.lineTo(MENU.w, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = rgba(accent, 0.08);
    ctx.fillRect(0, 0, MENU.w, H);
    const rays = s.won ? 20 : 8;
    for (let i = 0; i < rays; i++) blade(ctx, MENU.w - 40 - i * (s.won ? 46 : 90) - (i % 3) * 10, 0, 24 - (i % 4) * 5, H, rgba(accent, (s.won ? 0.24 : 0.14) * (1 - i / rays)), { lean: 0.6 });
    ctx.fillStyle = rgba(accent, 0.7);
    ctx.fillRect(0, H - 3, MENU.w, 3);
    ctx.restore();
    // Every chapter of the way as one cell, the finished ones lit.
    const n = LAST_CHAPTER, w = 40, gap = 8, x0 = MENU.w - PAD - 30 - n * (w + gap), y = 40;
    for (let i = 1; i <= n; i++) blade(ctx, x0 + (i - 1) * (w + gap), y, w - 8, 16, i < s.chapter || (i === s.chapter && s.won) ? C.self : i === s.chapter ? C.danger : rgba(C.track, 0.8));
    caption(ctx, `${chapterText(s.chapter)}: ${chapterTitle(s.chapter)}`, PAD + 10, 66, C.inkDim, 19);
    label(ctx, !s.won ? t('MISSION FAILED') : last ? t('THE CORE IS SILENT') : t('SECTOR CLEAR'), PAD + 4, 150, 62, MENU.w - PAD * 2 - 60, s.won ? C.ink : CORE_INK, { weight: 0.2 });
  }

  private drawStory(ctx: CanvasRenderingContext2D, texts: readonly string[]): void {
    const C = MENU_COLORS;
    ctx.fillStyle = this.s.won ? C.self : CORE_INK;
    ctx.fillRect(PAD + 10, 254, 5, 316);
    const y = paragraphs(ctx, texts, PAD + 46, 288, 22, MENU.w - PAD * 2 - 110, C.ink);
    // What Mara said on the radio stands here once more, the panel in the match was gone too soon to read it twice.
    const id = this.s.chapter === LAST_CHAPTER && this.s.won ? null : radioLine(this.s.chapter, this.s.won ? 'won' : 'lost');
    if (id === null) return;
    drawText(ctx, SPEAKER_NAME[RADIO_LINES[id].who], PAD + 50, y + 22, 17, this.s.won ? C.self : CORE_INK, { lean: LEAN, weight: 0.18 });
    paragraphs(ctx, [radioText(id, getLanguage())], PAD + 50, y + 62, 20, MENU.w - PAD * 2 - 110, C.inkDim);
  }

  private drawCells(ctx: CanvasRenderingContext2D): void {
    const C = HUD_COLORS, s = this.s, b = s.best;
    const cells: [IconId, string, string, string, boolean][] = [
      ['clock', t('TIME PLAYED'), formatClock(Math.floor(s.seconds)), b === null ? '' : formatClock(b.bestSeconds), s.news.includes('time')],
      s.won ? ['life', t('LIVES LEFT'), String(s.lives), b === null ? '' : String(b.mostLives), s.news.includes('lives')] : s.core ? ['hazard', t('CORE LEFT'), `${s.left}%`, '', false] : ['target', t('ROBOTS LEFT'), String(s.left), '', false],
      ['eliminate', t('FRAGS'), String(s.kills), '', false],
      ['target', t('HIT RATE'), `${s.accuracy}%`, '', false],
    ];
    const gap = 16, w = (MENU.w - PAD * 2 - gap * 3) / 4;
    cells.forEach(([icon, name, value, best, won], i) => {
      const x = PAD + i * (w + gap), y = CELL_Y;
      ctx.fillStyle = won ? rgba(C.self, 0.9) : rgba('#8fa6c8', 0.1);
      ctx.fillRect(x, y, w, CELL_H);
      drawIcon(ctx, icon, x + 20, y + 22, 44, won ? C.inkDark : C.self);
      drawText(ctx, value, x + 84, y + 64, 42, won ? C.inkDark : C.ink, { lean: LEAN, weight: 0.19 });
      const second = won ? t('NEW BEST') : best === '' ? '' : `${t('BEST')} ${best}`;
      label(ctx, name, x + 20, y + 104, 17, second === '' ? w - 40 : w * 0.52, won ? C.inkDark : C.inkDim, { weight: 0.16 });
      if (second !== '') label(ctx, second, x + w - 14, y + 104, 16, w - 48 - Math.min(w * 0.52, textWidth(name, 17)), won ? C.inkDark : C.inkDim, { align: 'right', weight: 0.155 });
    });
  }
}
