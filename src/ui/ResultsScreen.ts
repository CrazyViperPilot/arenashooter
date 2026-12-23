// Results screen (menu-style panel, §6.7 menu placement): outcome, winner, final table, Rematch / Menu buttons.
import { drawIcon, type IconId } from './hud/icons';
import { blade, bladePath } from './hud/shapes';
import { createHudStyle, HUD_COLORS, LEAN, rgba, type HudStyle } from './hud/tokens';
import { drawText, fitText, textWidth } from './hud/type';
import { Panel, type PointerEvent3D, type Widget } from './Panel';
import type { WidgetState } from './widgets';
import { buildScoreRows, copyRows, drawScoreFrame, drawScoreTable, rowHeight, rowsEqual, SCORE_SIZE, type ScoreActor, type ScoreRow } from './Scoreboard';

export function resultsBanner(winnerName: string, winnerIsPlayer: boolean, draw: boolean): string {
  return draw ? 'DRAW' : winnerIsPlayer ? 'VICTORY' : `${winnerName} WINS`;
}

export type Outcome = 'victory' | 'defeat' | 'draw' | 'over';

/** Outcome from the local player's view; 'over' for spectators. */
export function outcomeOf(hasPlayer: boolean, winnerIsPlayer: boolean, draw: boolean): Outcome {
  return draw ? 'draw' : winnerIsPlayer ? 'victory' : hasPlayer ? 'defeat' : 'over';
}

const TABLE_TOP = 142;
const BUTTON = { w: 380, h: 82, bottom: 30 } as const;
/** Table head above and buttons below the rows. */
const FRAME_REST = TABLE_TOP + 34 + BUTTON.h + BUTTON.bottom + 26;

/** The frame is only as tall as `n` players need and stays centred; the buttons follow its lower edge (canvas px). */
export function resultsFrame(n: number): { top: number; h: number; rowH: number; buttonY: number } {
  const rowH = rowHeight(n, SCORE_SIZE.h - FRAME_REST), h = FRAME_REST + rowH * n, top = Math.round((SCORE_SIZE.h - h) / 2);
  return { top, h, rowH, buttonY: top + h - BUTTON.h - BUTTON.bottom };
}

const LOOK: Readonly<Record<Outcome, { text: string; color: string; icon: IconId }>> = {
  victory: { text: 'VICTORY', color: HUD_COLORS.self, icon: 'lead' },
  defeat: { text: 'DEFEAT', color: HUD_COLORS.danger, icon: 'down' },
  draw: { text: 'DRAW', color: HUD_COLORS.warn, icon: 'tied' },
  over: { text: 'MATCH OVER', color: HUD_COLORS.ink, icon: 'target' },
};

export class ResultsScreen extends Panel {
  onRematch: () => void = () => {};
  onMenu: () => void = () => {};
  private outcome: Outcome = 'draw';
  private banner = '';
  private subtitle = '';
  private rows: ScoreRow[] = [];
  private shown: ScoreRow[] = [];
  private shownCount = 0;
  private readonly count = { n: 0 };
  private frame = resultsFrame(0);

  constructor(private readonly style: HudStyle = createHudStyle()) {
    const s = SCORE_SIZE;
    // Transparent material with an almost opaque background: the program of the other HUD panels, no additional one.
    super({ widthPx: s.w, heightPx: s.h, widthM: s.widthM * 1.25, maxHz: 20, transparent: true, mipmaps: true });
    this.mesh.name = 'results';
    const { w, h } = BUTTON;
    this.widgets = [
      { id: 'rematch', x: s.w / 2 - w - 16, y: 0, w, h },
      { id: 'menu', x: s.w / 2 + 16, y: 0, w, h },
    ] satisfies Widget[];
    this.layoutFrame();
  }

  /** Set final results once at match end. `winnerId` < 0 with draw = true for a draw. */
  setResults(actors: readonly ScoreActor[], playerId: number, winnerId: number, draw: boolean, subtitle = ''): void {
    const n = buildScoreRows(actors, playerId, this.rows, this.count);
    if (!rowsEqual(this.rows, n, this.shown, this.shownCount)) { copyRows(this.rows, n, this.shown); this.shownCount = n; }
    let wn = ''; let wp = false; let own = false;
    for (let i = 0; i < actors.length; i++) {
      if (actors[i]!.id === playerId) own = true;
      if (actors[i]!.id === winnerId) { wn = actors[i]!.name; wp = winnerId === playerId; }
    }
    this.layoutFrame();
    this.outcome = outcomeOf(own, wp, draw);
    this.banner = resultsBanner(wn, wp, draw);
    this.subtitle = subtitle;
    this.markDirty();
  }

  private layoutFrame(): void {
    this.frame = resultsFrame(this.shownCount);
    for (const w of this.widgets) w.y = this.frame.buttonY;
  }

  override onPointer(e: PointerEvent3D): void {
    const wasPressed = this.pressed;
    super.onPointer(e);
    if (e.type === 'release' && wasPressed !== null && wasPressed === e.widget) {
      if (wasPressed === 'rematch') this.onRematch();
      else if (wasPressed === 'menu') this.onMenu();
    }
  }

  private state(id: string): WidgetState {
    return this.pressed === id ? 'press' : this.hovered === id ? 'hover' : 'normal';
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    const W = SCORE_SIZE.w, look = LOOK[this.outcome];
    ctx.save();
    ctx.translate(0, this.frame.top);
    drawScoreFrame(ctx, this.style, 0.97, look.color, this.frame.h);
    // outcome blade: victory filled, everything else only edged, so the result reads without colour as well
    const cap = 62, tw = textWidth(look.text, cap, 0.17), bw = tw + 150, bh = 100, filled = this.outcome === 'victory';
    if (filled) blade(ctx, 30, 24, bw, bh, look.color, { notch: 22 });
    else {
      bladePath(ctx, 30, 24, bw, bh, { notch: 22 });
      ctx.fillStyle = rgba(look.color, 0.14);
      ctx.fill();
      blade(ctx, 30, 24, 10, bh, look.color);
    }
    const ink = filled ? HUD_COLORS.inkDark : look.color;
    drawIcon(ctx, look.icon, 72, 48, 52, ink);
    drawText(ctx, look.text, 142, 24 + bh - 19, cap, ink, { lean: LEAN, weight: 0.19, track: 0.17 });
    const tx = 30 + bw + 48, room = W - tx - 70;
    if (this.outcome === 'defeat' || this.outcome === 'over') drawText(ctx, fitText(this.banner, 28, room), tx, 68, 28, HUD_COLORS.ink, { lean: LEAN, weight: 0.17 });
    if (this.subtitle !== '') drawText(ctx, fitText(this.subtitle, 17, room), tx - 8, 108, 17, HUD_COLORS.inkDim, { weight: 0.15 });
    drawScoreTable(ctx, this.style, this.shown, this.shownCount, 34, TABLE_TOP, W - 60, this.frame.rowH);
    ctx.restore();
    const [a, b] = this.widgets as [Widget, Widget];
    this.drawAction(ctx, a, 'REMATCH', true);
    this.drawAction(ctx, b, 'MENU', false);
  }

  /** Blade button inside the widget's hit area; hover adds a bright foot line, press fills it. */
  private drawAction(ctx: CanvasRenderingContext2D, w: Widget, label: string, primary: boolean): void {
    const state = this.state(w.id), press = state === 'press', hover = state === 'hover';
    const bw = w.w - LEAN * w.h, color = HUD_COLORS.self;
    bladePath(ctx, w.x, w.y, bw, w.h, { notch: 18 });
    ctx.fillStyle = press ? HUD_COLORS.ink : primary ? rgba(color, hover ? 1 : 0.85) : rgba('#8fa6c8', hover ? 0.42 : 0.2);
    ctx.fill();
    if (hover) blade(ctx, w.x, w.y + w.h - 7, bw, 7, HUD_COLORS.ink);
    drawText(ctx, label, w.x + w.w / 2, w.y + w.h / 2 + 15, 30, press || primary ? HUD_COLORS.inkDark : HUD_COLORS.ink, { lean: LEAN, weight: 0.18, align: 'center' });
  }
}
