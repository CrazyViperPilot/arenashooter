// End of a climb (docs/highline): the time as a stage across the top with the medal beside it, below it six large numbers. One that beat
// an old best is filled and says so itself. New run / Lobby, language switch between them as on the results screen.
import { KILL_BONUS, MEDAL_TIMES, MEDALS, medalOf, TARGET_BONUS, type Medal } from '../config/climb';
import type { ClimbEntry, ClimbRecord } from '../config/climbRecords';
import type { MoveSpeedId } from '../core/types';
import { t, type MessageKey } from '../i18n/i18n';
import { gapTime } from './Announcements';
import { drawIcon, type IconId } from './hud/icons';
import { blade, bladePath } from './hud/shapes';
import { HUD_COLORS, LEAN, rgba } from './hud/tokens';
import { drawText, textWidth } from './hud/type';
import { ENEMIES_LABEL, MOVE_SPEED_LABEL } from './MatchSetup';
import { body, button, label, MENU, menuFrame, MenuScreen, PAD } from './menu/kit';
import { drawLanguages, languageOf, languageWidgets } from './menu/languages';
import type { PanelSurface } from './Panel';
import { RESULTS_PRESS_DELAY } from './ResultsScreen';
import { formatClock, formatTime } from './theme';
import type { Widget } from './widgets';

export interface ClimbSummary {
  place: string;
  speed: MoveSpeedId;
  /** Seconds after the bonus. */
  time: number;
  falls: number;
  targets: number;
  total: number;
  /** Enemies shot and how many there were; 0 of 0 on a climb alone. */
  kills: number;
  enemies: number;
  /** Beaten best values, and the best ones with this run included; null when nothing was stored (cheats). */
  news: readonly ClimbRecord[];
  best: ClimbEntry | null;
  /** Best time before this run. */
  before: number | null;
}

export const MEDAL_COLOR: Readonly<Record<Medal, string>> = { gold: '#ffcf4a', silver: '#d5e0ec', bronze: '#e0935a' };
export const MEDAL_TEXT: Readonly<Record<Medal, MessageKey>> = { gold: 'GOLD', silver: 'SILVER', bronze: 'BRONZE' };

const FRAME = { y: 80, h: 740 } as const;
const STAGE_H = 236, CELLS_Y = STAGE_H + 28, CELL = { w: 440, h: 152, gap: 24 } as const;
const BUTTON = { w: 430, h: 92, bottom: 28 } as const;
const EMPTY: ClimbSummary = { place: '', speed: 'standard', time: 0, falls: 0, targets: 0, total: 0, kills: 0, enemies: 0, news: [], best: null, before: null };

/** Medal of a run: a hanging plate whose shape is the same for all three, its name stands beside it. */
export function drawMedal(ctx: CanvasRenderingContext2D, medal: Medal | null, x: number, y: number, r: number): void {
  const C = HUD_COLORS, color = medal === null ? rgba(C.inkDim, 0.35) : MEDAL_COLOR[medal];
  blade(ctx, x - r * 0.62, y - r * 1.5, r * 0.46, r, rgba(C.self, medal === null ? 0.25 : 0.9), { lean: -0.35 });
  blade(ctx, x + r * 0.16, y - r * 1.5, r * 0.46, r, rgba(C.self, medal === null ? 0.18 : 0.6), { lean: 0.35 });
  const oct = (k: number): void => {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) { const a = (i + 0.5) * (Math.PI / 4); ctx.lineTo(x + Math.cos(a) * r * k, y + Math.sin(a) * r * k); }
    ctx.closePath();
  };
  oct(1);
  ctx.fillStyle = color;
  ctx.fill();
  oct(0.78);
  ctx.fillStyle = C.plate;
  ctx.fill();
  const place = medal === null ? '-' : String(MEDALS.indexOf(medal) + 1);
  drawText(ctx, place, x, y + r * 0.36, r * 0.72, color, { lean: LEAN, weight: 0.2, align: 'center' });
}

export class ClimbResults extends MenuScreen {
  onRematch: () => void = () => {};
  onMenu: () => void = () => {};
  readonly pressDelay = RESULTS_PRESS_DELAY;
  readonly focusStart = 'rematch';
  private s: ClimbSummary = EMPTY;

  constructor(surface?: PanelSurface) {
    super({ name: 'climbResults', surface });
    const { w, h } = BUTTON, y = FRAME.y + FRAME.h - h - BUTTON.bottom;
    this.widgets = [{ id: 'rematch', x: MENU.w / 2 - w - 12, y, w, h }, { id: 'menu', x: MENU.w / 2 + 12, y, w, h }, ...languageWidgets('flag', MENU.w - PAD, y)] satisfies Widget[];
    for (const l of this.widgets.slice(2)) l.y = y + (h - l.h) / 2;
  }

  setClimb(s: ClimbSummary): void {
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
    const C = HUD_COLORS, s = this.s, W = MENU.w, H = STAGE_H, record = s.news.includes('time'), medal = medalOf(s.speed, s.time);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(W - 56, 0);
    ctx.lineTo(W, 56);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = rgba(C.self, 0.07);
    ctx.fillRect(0, 0, W, H);
    // storeys of a tower, narrower towards the top
    for (let i = 0; i < 9; i++) blade(ctx, W - 420 + i * 16, H - 26 - i * 25, 380 - i * 32, 12, rgba(medal === null ? C.self : MEDAL_COLOR[medal], 0.1 + i * 0.012), { lean: 0.6 });
    ctx.fillStyle = rgba(C.self, 0.7);
    ctx.fillRect(0, H - 3, W, 3);
    ctx.restore();

    const word = formatTime(s.time), cap = 96, bw = textWidth(word, cap, 0.1) + 220, bh = 150, x = PAD, y = 34;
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
    drawIcon(ctx, 'clock', x + 58, y + 38, 78, ink);
    drawText(ctx, word, x + 164, y + bh / 2 + cap / 2, cap, ink, { lean: LEAN, weight: 0.2, track: 0.1 });

    drawMedal(ctx, medal, W - 170, 138, 62);
    const tx = x + bw + 50, room = W - 260 - tx;
    label(ctx, record ? t('NEW RECORD!') : t('YOU MADE IT'), tx, y + 46, 34, room, record ? C.self : C.ink, { weight: 0.19 });
    label(ctx, medal === null ? t('NO MEDAL YET') : t(MEDAL_TEXT[medal]), tx - 10, y + 92, 24, room, medal === null ? C.inkDim : MEDAL_COLOR[medal], { weight: 0.18 });
    body(ctx, `${s.place}, ${t(MOVE_SPEED_LABEL[s.speed])}, ${t(ENEMIES_LABEL[s.enemies > 0 ? 'on' : 'off'])}`, tx - 20, y + 130, 16, room, C.inkDim, 1);
  }

  private drawCells(ctx: CanvasRenderingContext2D): void {
    const C = HUD_COLORS, s = this.s, b = s.best, times = MEDAL_TIMES[s.speed], now = medalOf(s.speed, s.time);
    const next = now === null ? 'bronze' : MEDALS[MEDALS.indexOf(now) - 1], gap = s.before === null ? 0 : s.time - s.before;
    const cells: [icon: IconId, name: string, value: string, best: string, kind: ClimbRecord | null][] = [
      ['void', t('FALLS'), String(s.falls), b === null ? '' : String(b.fewestFalls), 'falls'],
      ['target', t('TARGETS'), `${s.targets}/${s.total}`, b === null ? '' : String(b.mostTargets), 'targets'],
      ['down', t('TIME SAVED'), t('{n} s', { n: s.targets * TARGET_BONUS + s.kills * KILL_BONUS }), '', null],
      ['lead', t('BEST TIME'), b === null ? '-' : formatTime(b.bestTime), '', 'time'],
      [gap < 0 ? 'up' : 'clock', t('TO YOUR BEST'), s.before === null ? '-' : gapTime(gap), '', null],
      ['streak', next === undefined ? t('ALL MEDALS') : t('NEXT: {medal}', { medal: t(MEDAL_TEXT[next]) }), next === undefined ? '3/3' : formatClock(times[next]), '', null],
    ];
    // The best time stands two cells further on anyway: with enemies their number takes the place of the gap.
    if (s.enemies > 0) { cells.splice(4, 1); cells.splice(2, 0, ['eliminate', t('ENEMIES'), `${s.kills}/${s.enemies}`, '', null]); }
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
