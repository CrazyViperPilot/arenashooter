// Results screen (menu-style panel, §6.7 menu placement): winner banner, final table, Rematch / Menu buttons.
import { Panel, type PointerEvent3D, type Widget } from './Panel';
import { PANEL_SIZES, UI_COLORS, font } from './theme';
import { drawButton, type WidgetState } from './widgets';
import { buildScoreRows, copyRows, drawScoreTable, rowsEqual, type ScoreActor, type ScoreRow } from './Scoreboard';

export function resultsBanner(winnerName: string, winnerIsPlayer: boolean, draw: boolean): string {
  return draw ? 'DRAW' : winnerIsPlayer ? 'VICTORY' : `${winnerName} WINS`;
}

export class ResultsScreen extends Panel {
  onRematch: () => void = () => {};
  onMenu: () => void = () => {};
  private banner = '';
  private subtitle = '';
  private rows: ScoreRow[] = [];
  private shown: ScoreRow[] = [];
  private shownCount = 0;
  private readonly count = { n: 0 };

  constructor() {
    const s = PANEL_SIZES.scoreboard;
    super({ widthPx: s.w, heightPx: s.h, widthM: s.widthM * 1.3, maxHz: 20, transparent: false, mipmaps: true });
    this.mesh.name = 'results';
    const bw = 380; const bh = 90; const by = s.h - bh - 36;
    this.widgets = [
      { id: 'rematch', x: s.w / 2 - bw - 20, y: by, w: bw, h: bh },
      { id: 'menu', x: s.w / 2 + 20, y: by, w: bw, h: bh },
    ] satisfies Widget[];
  }

  /** Set final results once at match end. `winnerId` < 0 with draw = true for a draw. */
  setResults(actors: readonly ScoreActor[], playerId: number, winnerId: number, draw: boolean, subtitle = ''): void {
    const n = buildScoreRows(actors, playerId, this.rows, this.count);
    if (!rowsEqual(this.rows, n, this.shown, this.shownCount)) { copyRows(this.rows, n, this.shown); this.shownCount = n; }
    let wn = ''; let wp = false;
    for (let i = 0; i < actors.length; i++) if (actors[i]!.id === winnerId) { wn = actors[i]!.name; wp = winnerId === playerId; }
    this.banner = resultsBanner(wn, wp, draw);
    this.subtitle = subtitle;
    this.markDirty();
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
    const W = this.widthPx;
    ctx.fillStyle = UI_COLORS.bgSolid;
    ctx.fillRect(0, 0, W, this.heightPx);
    ctx.strokeStyle = UI_COLORS.border; ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, W - 6, this.heightPx - 6);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = font(100);
    ctx.fillStyle = this.banner === 'VICTORY' ? UI_COLORS.good : this.banner === 'DRAW' ? UI_COLORS.warn : UI_COLORS.accent;
    ctx.fillText(this.banner, W / 2, 80);
    if (this.subtitle !== '') { ctx.font = font(34); ctx.fillStyle = UI_COLORS.textDim; ctx.fillText(this.subtitle, W / 2, 150); }
    const rowH = Math.min(64, 380 / Math.max(1, this.shownCount + 1));
    drawScoreTable(ctx, this.shown, this.shownCount, 40, 185, W - 80, rowH);
    const [a, b] = this.widgets as [Widget, Widget];
    drawButton(ctx, a, 'REMATCH', this.state('rematch'));
    drawButton(ctx, b, 'MENU', this.state('menu'));
  }
}
