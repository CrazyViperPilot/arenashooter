// Results screen (docs/menu-lobby): the outcome as a stage across the top, how the match was decided, the final table and the
// player's own summary, Rematch / Lobby. Victory fills its blade, defeat only edges it, a draw sets two equal halves side by
// side, so the result reads without colour as well.
import type { RecordKind } from '../config/records';
import { decimal, t, type MessageKey } from '../i18n/i18n';
import { drawIcon, type IconId } from './hud/icons';
import { ordinal } from './hud/model';
import { blade, bladePath } from './hud/shapes';
import { createHudStyle, HUD_COLORS, LEAN, rgba, type HudStyle } from './hud/tokens';
import { drawText, fitText, textWidth } from './hud/type';
import { body, button, caption, label, MENU, menuFrame, MenuScreen, PAD } from './menu/kit';
import { drawLanguages, languageOf, languageWidgets } from './menu/languages';
import type { PanelSurface } from './Panel';
import { buildScoreRows, copyRows, drawScoreTable, rowHeight, rowsEqual, type ScoreActor, type ScoreRow } from './Scoreboard';
import type { Widget } from './widgets';

export function resultsBanner(winnerName: string, winnerIsPlayer: boolean, draw: boolean): string {
  return draw ? t('DRAW') : winnerIsPlayer ? t('VICTORY') : t('{name} WINS', { name: winnerName });
}

export type Outcome = 'victory' | 'defeat' | 'draw' | 'over';

/** Outcome from the local player's view; 'over' for spectators. */
export function outcomeOf(hasPlayer: boolean, winnerIsPlayer: boolean, draw: boolean): Outcome {
  return draw ? 'draw' : winnerIsPlayer ? 'victory' : hasPlayer ? 'defeat' : 'over';
}

/** One sentence on what ended the match. */
export function decisionText(draw: boolean, overtime: boolean, winnerFrags: number, fragLimit: number): string {
  if (draw) return t('Still level after two minutes of overtime.');
  if (overtime) return t('Decided by the next frag in overtime.');
  return fragLimit > 0 && winnerFrags >= fragLimit ? t('Frag limit of {n} reached.', { n: fragLimit }) : t('Time is up.');
}

/** A draw has no second place: everyone level at the top is first, whatever the deaths say. */
export function shareLead(rows: readonly ScoreRow[], n: number): void {
  for (let i = 1; i < n && rows[i]!.frags === rows[0]!.frags; i++) rows[i]!.rank = rows[0]!.rank;
}

/** "3 behind KERF": the distance to the winner, or from the winner to the next one. */
export function gapLine(rows: readonly ScoreRow[], n: number, me: ScoreRow): string {
  const other = me === rows[0] ? rows[1] : rows[0];
  if (n < 2 || other === undefined) return '';
  const gap = me.frags - other.frags, name = other.name;
  return gap === 0 ? t('Level with {name}', { name }) : gap > 0 ? t('{gap} ahead of {name}', { gap, name }) : t('{gap} behind {name}', { gap: -gap, name });
}

/** Top of the table and the space for the summary next to it (canvas px, inside the frame). */
export const RESULTS_TABLE_TOP = 176;
const BUTTON = { w: 430, h: 92, bottom: 28 } as const;
const HEAD_ROW = 34, SUMMARY_H = 530, SUMMARY_W = 350;
/** Widest outcome (px); a longer word gets smaller, so the texts beside it keep their room. */
const WORD_MAX = 660;
const FRAME_REST = RESULTS_TABLE_TOP + BUTTON.h + BUTTON.bottom + 22;
/** Presses are ignored this long after the table appears: the player was still firing a moment ago. */
export const RESULTS_PRESS_DELAY = 0.7;

/** The frame is only as tall as `n` players (and the summary) need and stays centred; the buttons follow its lower edge. */
export function resultsFrame(n: number): { top: number; h: number; rowH: number; buttonY: number } {
  const rowH = rowHeight(n, MENU.h - FRAME_REST - HEAD_ROW), h = FRAME_REST + Math.max(SUMMARY_H, HEAD_ROW + rowH * n), top = Math.round((MENU.h - h) / 2);
  return { top, h, rowH, buttonY: top + h - BUTTON.h - BUTTON.bottom };
}

/** The player's own values and how they stand to the best ones so far. `wins` and `matches` include this match. */
export interface OwnSummary { spree: number; pace: number; wins: number; matches: number; news: readonly RecordKind[] }
export interface MatchSummary { arena: string; opponents: string; decision: string; overtime: boolean; own?: OwnSummary | null }

const LOOK: Readonly<Record<Outcome, { text: MessageKey; color: string; icon: IconId }>> = {
  victory: { text: 'VICTORY', color: HUD_COLORS.self, icon: 'lead' },
  defeat: { text: 'DEFEAT', color: HUD_COLORS.danger, icon: 'down' },
  draw: { text: 'DRAW', color: HUD_COLORS.warn, icon: 'tied' },
  over: { text: 'MATCH OVER', color: HUD_COLORS.ink, icon: 'target' },
};

export class ResultsScreen extends MenuScreen {
  onRematch: () => void = () => {};
  onMenu: () => void = () => {};
  readonly pressDelay = RESULTS_PRESS_DELAY;
  readonly focusStart = 'rematch';
  private outcome: Outcome = 'draw';
  private banner = '';
  private summary: MatchSummary = { arena: '', opponents: '', decision: '', overtime: false };
  private rows: ScoreRow[] = [];
  private shown: ScoreRow[] = [];
  private shownCount = 0;
  private readonly count = { n: 0 };
  private frame = resultsFrame(0);

  constructor(private readonly style: HudStyle = createHudStyle(), surface?: PanelSurface) {
    super({ name: 'results', surface });
    const { w, h } = BUTTON;
    this.widgets = [{ id: 'rematch', x: MENU.w / 2 - w - 12, y: 0, w, h }, { id: 'menu', x: MENU.w / 2 + 12, y: 0, w, h }, ...languageWidgets('flag', MENU.w - PAD, 0)] satisfies Widget[];
    this.layoutFrame();
  }

  /** Set final results once at match end. `winnerId` < 0 with draw = true for a draw. */
  setResults(actors: readonly ScoreActor[], playerId: number, winnerId: number, draw: boolean, summary: MatchSummary): void {
    const n = buildScoreRows(actors, playerId, this.rows, this.count);
    if (draw) shareLead(this.rows, n);
    if (!rowsEqual(this.rows, n, this.shown, this.shownCount)) { copyRows(this.rows, n, this.shown); this.shownCount = n; }
    let wn = ''; let wp = false; let own = false;
    for (let i = 0; i < actors.length; i++) {
      if (actors[i]!.id === playerId) own = true;
      if (actors[i]!.id === winnerId) { wn = actors[i]!.name; wp = winnerId === playerId; }
    }
    this.layoutFrame();
    this.outcome = outcomeOf(own, wp, draw);
    this.banner = resultsBanner(wn, wp, draw);
    this.summary = summary;
    this.markDirty();
  }

  private layoutFrame(): void {
    this.frame = resultsFrame(this.shownCount);
    for (const w of this.widgets) w.y = this.frame.buttonY + (BUTTON.h - w.h) / 2;
  }

  override catches(_px: number, py: number): boolean {
    return py >= this.frame.top && py <= this.frame.top + this.frame.h;
  }

  onClick(widget: string): void {
    const language = languageOf(widget);
    if (language !== null) this.onLanguage(language);
    else if (widget === 'rematch') this.onRematch();
    else if (widget === 'menu') this.onMenu();
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    const look = LOOK[this.outcome], { top, h, rowH } = this.frame;
    menuFrame(ctx, 0, top, MENU.w, h, look.color);
    ctx.save();
    ctx.translate(0, top);
    this.drawStage(ctx);
    const tableW = MENU.w - PAD * 2 - SUMMARY_W - 34;
    drawScoreTable(ctx, this.style, this.shown, this.shownCount, PAD, RESULTS_TABLE_TOP, tableW, rowH);
    this.drawSummary(ctx, MENU.w - PAD - SUMMARY_W, RESULTS_TABLE_TOP);
    ctx.restore();
    const [a, b] = this.widgets as [Widget, Widget];
    drawLanguages(ctx, this.widgets, 'flag', (id) => this.look(id));
    button(ctx, a, { label: t('REMATCH'), icon: 'restart', kind: 'primary', size: 30, center: true }, this.look('rematch'));
    button(ctx, b, { label: t('LOBBY'), icon: 'lobby', size: 30, center: true }, this.look('menu'));
  }

  /** Outcome banner over the full width: rays in the outcome's colour, the word on its blade, the decision beside it. */
  private drawStage(ctx: CanvasRenderingContext2D): void {
    const look = LOOK[this.outcome], word = t(look.text), H = RESULTS_TABLE_TOP - 20, won = this.outcome === 'victory', W = MENU.w;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(W - 56, 0);
    ctx.lineTo(W, 56);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.clip();
    const rays = won ? 22 : this.outcome === 'defeat' ? 7 : 11;
    for (let i = 0; i < rays; i++) blade(ctx, W - 60 - i * (won ? 48 : 96) - (i % 3) * 10, 0, won ? 26 - (i % 4) * 5 : 14, H, rgba(look.color, (won ? 0.26 : 0.13) * (1 - i / rays)), { lean: 0.6 });
    ctx.fillStyle = rgba(look.color, won ? 0.1 : 0.06);
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = rgba(look.color, 0.7);
    ctx.fillRect(0, H - 3, W, 3);
    ctx.restore();

    const cap = Math.min(76, (76 * WORD_MAX) / textWidth(word, 76, 0.15)), tw = textWidth(word, cap, 0.15), bw = tw + 176, bh = 112, x = PAD, y = 22;
    if (won) blade(ctx, x, y, bw, bh, look.color, { notch: 26 });
    else {
      bladePath(ctx, x, y, bw, bh, { notch: 26 });
      ctx.fillStyle = rgba(HUD_COLORS.plate, 0.85);
      ctx.fill();
      ctx.fillStyle = rgba(look.color, 0.16);
      ctx.fill();
      blade(ctx, x, y, 12, bh, look.color);
      // a draw is balanced: the same edge on both ends
      if (this.outcome === 'draw') blade(ctx, x + bw - 12, y + 26, 12 - LEAN * 0, bh - 26, look.color);
    }
    const ink = won ? HUD_COLORS.inkDark : look.color;
    drawIcon(ctx, look.icon, x + 46, y + 26, 60, ink);
    drawText(ctx, word, x + 132, y + 56 + cap / 2, cap, ink, { lean: LEAN, weight: 0.2, track: 0.15 });

    const tx = x + bw + 60, room = W - tx - 60, s = this.summary;
    let ty = y + 34;
    if (this.outcome === 'defeat' || this.outcome === 'over') {
      drawText(ctx, fitText(this.banner, 28, room), tx, ty, 28, HUD_COLORS.ink, { lean: LEAN, weight: 0.18 });
      ty += 38;
    } else if (this.outcome === 'draw') {
      drawText(ctx, t('NO WINNER'), tx, ty, 28, HUD_COLORS.ink, { lean: LEAN, weight: 0.18 });
      ty += 38;
    } else {
      drawText(ctx, t('THE ARENA IS YOURS'), tx, ty, 28, HUD_COLORS.ink, { lean: LEAN, weight: 0.18 });
      ty += 38;
    }
    body(ctx, s.decision, tx - 8, ty, 17, room, s.overtime ? HUD_COLORS.warn : HUD_COLORS.ink, 1);
    body(ctx, `${s.arena}, ${s.opponents}`, tx - 16, ty + 32, 16, room, HUD_COLORS.inkDim, 1);
  }

  /** The player's own match; without a player that of the first in the table. */
  private drawSummary(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    const C = HUD_COLORS, n = this.shownCount;
    const r = this.shown.slice(0, n).find((v) => v.isPlayer) ?? this.shown[0];
    if (n === 0 || r === undefined) return;
    ctx.fillStyle = rgba('#8fa6c8', 0.08);
    ctx.fillRect(x, y, SUMMARY_W, SUMMARY_H - 10);
    blade(ctx, x, y, 90, 5, C.self, { lean: 0.9 });
    caption(ctx, r.isPlayer ? t('YOUR MATCH') : r.name, x + 22, y + 38);
    const rank = ordinal(r.rank), rw = drawText(ctx, rank, x + 24, y + 118, 60, C.ink, { lean: LEAN, weight: 0.2 });
    drawText(ctx, t('OF {players}', { players: n }), x + 24 + rw + 30, y + 118, 24, C.inkDim, { lean: LEAN, weight: 0.17 });
    label(ctx, gapLine(this.shown, n, r), x + 22, y + 152, 16, SUMMARY_W - 40, C.inkDim, { weight: 0.155 });
    const own = r.isPlayer ? this.summary.own ?? null : null;
    const cells: [name: string, value: string, kind?: RecordKind][] = [
      [t('FRAGS'), String(r.frags)], [t('DEATHS'), String(r.deaths)], [t('HIT RATE'), `${r.accuracy}%`, 'accuracy'], [t('DAMAGE'), String(r.damage)],
    ];
    if (own !== null) cells.push([t('STREAK'), String(own.spree), 'spree'], [t('FRAGS/MIN'), own.pace > 0 ? decimal(own.pace, 1) : '-', 'pace']);
    cells.forEach(([name, value, kind], i) => {
      const best = kind !== undefined && own !== null && own.news.includes(kind);
      const cx = x + 22 + (i % 2) * 164, cy = y + 178 + Math.floor(i / 2) * 98;
      ctx.fillStyle = best ? rgba(C.self, 0.9) : rgba('#8fa6c8', 0.1);
      ctx.fillRect(cx, cy, 150, 86);
      if (best) drawIcon(ctx, 'lead', cx + 118, cy + 10, 22, C.inkDark);
      drawText(ctx, value, cx + 14, cy + 44, 30, best ? C.inkDark : C.ink, { lean: LEAN, weight: 0.18 });
      drawText(ctx, name, cx + 12, cy + 70, 15, best ? C.inkDark : C.inkDim, { weight: 0.15 });
    });
    if (own === null) return;
    // foot line: a beaten record, else how the matches under these rules have gone so far
    if (own.news.length > 0) label(ctx, own.news.length > 1 ? t('NEW RECORDS!') : t('NEW RECORD!'), x + 22, y + 500, 24, SUMMARY_W - 40, C.self, { weight: 0.19 });
    else label(ctx, t('{wins} OF {n} MATCHES WON HERE', { wins: own.wins, n: own.matches }), x + 22, y + 498, 16, SUMMARY_W - 40, C.inkDim, { weight: 0.155 });
  }
}
