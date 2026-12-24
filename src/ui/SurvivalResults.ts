// End of a survival run (docs/survival): the reached wave as a stage across the top, filled and with "NEW RECORD!" beside it when
// no run got further, below it six large numbers. One that beat an old best is filled and says so itself.
// New run / Lobby, language switch between them as on the results screen.
import type { RunRecord, SurvivalEntry } from '../config/survivalRecords';
import { t } from '../i18n/i18n';
import { drawIcon, type IconId } from './hud/icons';
import { blade, bladePath } from './hud/shapes';
import { HUD_COLORS, LEAN, rgba } from './hud/tokens';
import { drawText, textWidth } from './hud/type';
import { body, button, label, MENU, menuFrame, MenuScreen, PAD } from './menu/kit';
import { drawLanguages, languageOf, languageWidgets } from './menu/languages';
import type { PanelSurface } from './Panel';
import { RESULTS_PRESS_DELAY } from './ResultsScreen';
import { formatClock } from './theme';
import type { Widget } from './widgets';

export interface RunSummary {
  arena: string;
  /** "Medium" (MatchSetup.runText) */
  rules: string;
  wave: number;
  kills: number;
  seconds: number;
  accuracy: number;
  damage: number;
  spree: number;
  livesBack: number;
  /** Beaten best values, and the best ones with this run included; null when nothing was stored (cheats, extra lives). */
  news: readonly RunRecord[];
  best: SurvivalEntry | null;
  /** The run had more lives than the difficulty gives. */
  extraLives: boolean;
}

const FRAME = { y: 80, h: 740 } as const;
const STAGE_H = 236, CELLS_Y = STAGE_H + 28, CELL = { w: 440, h: 152, gap: 24 } as const;
const BUTTON = { w: 430, h: 92, bottom: 28 } as const;
const WORD_MAX = 720;
const EMPTY: RunSummary = { arena: '', rules: '', wave: 0, kills: 0, seconds: 0, accuracy: 0, damage: 0, spree: 0, livesBack: 0, news: [], best: null, extraLives: false };

export class SurvivalResults extends MenuScreen {
  onRematch: () => void = () => {};
  onMenu: () => void = () => {};
  readonly pressDelay = RESULTS_PRESS_DELAY;
  readonly focusStart = 'rematch';
  private s: RunSummary = EMPTY;

  constructor(surface?: PanelSurface) {
    super({ name: 'survivalResults', surface });
    const { w, h } = BUTTON, y = FRAME.y + FRAME.h - h - BUTTON.bottom;
    this.widgets = [{ id: 'rematch', x: MENU.w / 2 - w - 12, y, w, h }, { id: 'menu', x: MENU.w / 2 + 12, y, w, h }, ...languageWidgets('flag', MENU.w - PAD, y)] satisfies Widget[];
    for (const l of this.widgets.slice(2)) l.y = y + (h - l.h) / 2;
  }

  setRun(s: RunSummary): void {
    this.s = s;
    this.markDirty();
  }

  override catches(_px: number, py: number): boolean {
    return py >= FRAME.y && py <= FRAME.y + FRAME.h;
  }

  onClick(widget: string): void {
    const language = languageOf(widget);
    if (language !== null) this.onLanguage(language);
    else if (widget === 'rematch') this.onRematch();
    else if (widget === 'menu') this.onMenu();
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    menuFrame(ctx, 0, FRAME.y, MENU.w, FRAME.h, HUD_COLORS.self);
    ctx.save();
    ctx.translate(0, FRAME.y);
    this.drawStage(ctx);
    this.drawCells(ctx);
    ctx.restore();
    drawLanguages(ctx, this.widgets, 'flag', (id) => this.look(id));
    button(ctx, this.widget('rematch'), { label: t('NEW RUN'), icon: 'restart', kind: 'primary', size: 30, center: true }, this.look('rematch'));
    button(ctx, this.widget('menu'), { label: t('LOBBY'), icon: 'lobby', size: 30, center: true }, this.look('menu'));
  }

  private drawStage(ctx: CanvasRenderingContext2D): void {
    const C = HUD_COLORS, s = this.s, W = MENU.w, H = STAGE_H, record = s.news.includes('wave');
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(W - 56, 0);
    ctx.lineTo(W, 56);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.clip();
    const rays = record ? 22 : 10;
    for (let i = 0; i < rays; i++) blade(ctx, W - 60 - i * (record ? 48 : 100) - (i % 3) * 10, 0, record ? 26 - (i % 4) * 5 : 14, H, rgba(C.self, (record ? 0.26 : 0.12) * (1 - i / rays)), { lean: 0.6 });
    ctx.fillStyle = rgba(C.self, 0.07);
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = rgba(C.self, 0.7);
    ctx.fillRect(0, H - 3, W, 3);
    ctx.restore();

    const word = t('WAVE {n}', { n: s.wave }), cap = Math.min(96, (96 * WORD_MAX) / textWidth(word, 96, 0.15)), bw = textWidth(word, cap, 0.15) + 220, bh = 150, x = PAD, y = 34;
    if (record) blade(ctx, x, y, bw, bh, C.self, { notch: 30 });
    else {
      bladePath(ctx, x, y, bw, bh, { notch: 30 });
      ctx.fillStyle = rgba(C.plate, 0.85);
      ctx.fill();
      ctx.fillStyle = rgba(C.self, 0.14);
      ctx.fill();
      blade(ctx, x, y, 12, bh, C.self);
    }
    const ink = record ? C.inkDark : C.self;
    drawIcon(ctx, 'wave', x + 58, y + 38, 78, ink);
    drawText(ctx, word, x + 164, y + bh / 2 + cap / 2, cap, ink, { lean: LEAN, weight: 0.2, track: 0.15 });

    const tx = x + bw + 56, room = W - tx - 50;
    label(ctx, record ? t('NEW RECORD!') : t('RUN OVER'), tx, y + 46, 38, room, record ? C.self : C.ink, { weight: 0.19 });
    const note = s.extraLives ? t('Extra lives: not counted as a record.') : s.best === null ? '' : s.best.runs <= 1 ? t('Your first run here.') : t('Best run here: wave {n}.', { n: s.best.bestWave });
    if (note !== '') body(ctx, note, tx - 10, y + 92, 17, room, C.ink, 1);
    body(ctx, `${s.arena}, ${s.rules}`, tx - 20, y + 130, 16, room, C.inkDim, 1);
  }

  private drawCells(ctx: CanvasRenderingContext2D): void {
    const C = HUD_COLORS, s = this.s, b = s.best;
    const cells: [icon: IconId, name: string, value: string, best: string, kind: RunRecord | null][] = [
      ['eliminate', t('FRAGS'), String(s.kills), b === null ? '' : String(b.bestKills), 'kills'],
      ['clock', t('TIME PLAYED'), formatClock(Math.floor(s.seconds)), b === null ? '' : formatClock(b.bestSeconds), 'seconds'],
      ['target', t('HIT RATE'), `${s.accuracy}%`, b === null || b.bestAccuracy === 0 ? '' : `${b.bestAccuracy}%`, 'accuracy'],
      ['streak', t('STREAK'), String(s.spree), '', null],
      ['hazard', t('DAMAGE'), String(s.damage), '', null],
      ['life', t('LIVES WON BACK'), String(s.livesBack), '', null],
    ];
    const left = (MENU.w - CELL.w * 3 - CELL.gap * 2) / 2;
    cells.forEach(([icon, name, value, best, kind], i) => {
      const x = left + (i % 3) * (CELL.w + CELL.gap), y = CELLS_Y + Math.floor(i / 3) * (CELL.h + CELL.gap - 4), won = kind !== null && s.news.includes(kind);
      ctx.fillStyle = won ? rgba(C.self, 0.9) : rgba('#8fa6c8', 0.1);
      ctx.fillRect(x, y, CELL.w, CELL.h);
      drawIcon(ctx, icon, x + 26, y + 32, 56, won ? C.inkDark : C.self);
      drawText(ctx, value, x + 112, y + 84, 54, won ? C.inkDark : C.ink, { lean: LEAN, weight: 0.19 });
      label(ctx, name, x + 104, y + 124, 19, best === '' && !won ? CELL.w - 130 : 164, won ? C.inkDark : C.inkDim, { weight: 0.16 });
      if (won) label(ctx, t('NEW RECORD!'), x + CELL.w - 16, y + 124, 17, 152, C.inkDark, { align: 'right', weight: 0.18 });
      else if (best !== '') label(ctx, `${t('BEST')} ${best}`, x + CELL.w - 16, y + 124, 17, 152, C.inkDim, { align: 'right', weight: 0.155 });
    });
  }
}
