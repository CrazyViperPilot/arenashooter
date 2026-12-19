// Scoreboard panel (ARCHITECTURE §6.7: 1.5 m in front of the head, world-locked while held). Rows are rebuilt from actors
// each sync() into pooled objects; the canvas redraws only when a displayed value changed (10 Hz cap from Panel).
import { Panel } from './Panel';
import { PANEL_SIZES, UI_COLORS, font, formatClock, hexCss } from './theme';

export interface ScoreRow {
  id: number;
  name: string;
  color: number;
  kind: string;
  frags: number;
  deaths: number;
  accuracy: number; // whole percent 0..100
  isPlayer: boolean;
  rank: number; // 1-based, ties share rank
}

export interface ScoreActor { id: number; name: string; color: number; kind: string; frags: number; deaths: number; shotsFired: number; shotsHit: number }

export interface ScoreHeader { title: string; fragLimit: number; clock: number }

function blankRow(): ScoreRow {
  return { id: 0, name: '', color: 0xffffff, kind: '', frags: 0, deaths: 0, accuracy: 0, isPlayer: false, rank: 0 };
}

export function accuracyPercent(fired: number, hit: number): number {
  if (fired <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((hit / fired) * 100)));
}

/** Ordering identical to sim `standings`: frags desc, deaths asc, id asc. */
export function compareRows(a: ScoreRow, b: ScoreRow): number {
  return b.frags - a.frags || a.deaths - b.deaths || a.id - b.id;
}

/** Fill `out` (reused; pooled row objects) with sorted rows, dummies excluded, ranks assigned. Returns the row count. */
export function buildScoreRows(actors: readonly ScoreActor[], playerId: number, out: ScoreRow[], count: { n: number }): number {
  let n = 0;
  for (let i = 0; i < actors.length; i++) {
    const a = actors[i]!;
    if (a.kind === 'dummy') continue;
    if (n >= out.length) out.push(blankRow());
    const r = out[n++]!;
    r.id = a.id; r.name = a.name; r.color = a.color; r.kind = a.kind; r.frags = a.frags; r.deaths = a.deaths;
    r.accuracy = accuracyPercent(a.shotsFired, a.shotsHit); r.isPlayer = a.id === playerId; r.rank = 0;
  }
  // insertion sort over the first n pooled rows (n <= 8, no allocation)
  for (let i = 1; i < n; i++) {
    for (let j = i; j > 0 && compareRows(out[j - 1]!, out[j]!) > 0; j--) {
      const t = out[j - 1]!; out[j - 1] = out[j]!; out[j] = t;
    }
  }
  for (let i = 0; i < n; i++) {
    const r = out[i]!;
    const prev = i > 0 ? out[i - 1]! : null;
    r.rank = prev !== null && prev.frags === r.frags && prev.deaths === r.deaths ? prev.rank : i + 1;
  }
  count.n = n;
  return n;
}

export function rowsEqual(a: readonly ScoreRow[], an: number, b: readonly ScoreRow[], bn: number): boolean {
  if (an !== bn) return false;
  for (let i = 0; i < an; i++) {
    const x = a[i]!; const y = b[i]!;
    if (x.id !== y.id || x.frags !== y.frags || x.deaths !== y.deaths || x.accuracy !== y.accuracy || x.rank !== y.rank
      || x.name !== y.name || x.isPlayer !== y.isPlayer) return false;
  }
  return true;
}

export function copyRows(from: readonly ScoreRow[], n: number, to: ScoreRow[]): void {
  for (let i = 0; i < n; i++) {
    if (i >= to.length) to.push(blankRow());
    const f = from[i]!; const t = to[i]!;
    t.id = f.id; t.name = f.name; t.color = f.color; t.kind = f.kind; t.frags = f.frags; t.deaths = f.deaths;
    t.accuracy = f.accuracy; t.isPlayer = f.isPlayer; t.rank = f.rank;
  }
}

/** Shared table renderer (also used by ResultsScreen). Columns: rank, colour chip + name, frags, deaths, accuracy. */
export function drawScoreTable(ctx: CanvasRenderingContext2D, rows: readonly ScoreRow[], n: number, x: number, y: number, w: number, rowH: number): void {
  const colRank = x + 20;
  const colName = x + 110;
  const colFrags = x + w - 400;
  const colDeaths = x + w - 250;
  const colAcc = x + w - 30;
  const fs = Math.min(46, rowH * 0.62);
  ctx.textBaseline = 'middle';
  ctx.font = font(30);
  ctx.fillStyle = UI_COLORS.textDim;
  ctx.textAlign = 'left'; ctx.fillText('#', colRank, y + rowH * 0.5);
  ctx.fillText('PILOT', colName, y + rowH * 0.5);
  ctx.textAlign = 'right';
  ctx.fillText('FRAGS', colFrags + 70, y + rowH * 0.5);
  ctx.fillText('DEATHS', colDeaths + 80, y + rowH * 0.5);
  ctx.fillText('ACC', colAcc, y + rowH * 0.5);
  for (let i = 0; i < n; i++) {
    const r = rows[i]!;
    const ry = y + rowH * (i + 1);
    if (r.isPlayer) {
      ctx.fillStyle = 'rgba(62,240,255,0.22)';
      ctx.fillRect(x, ry, w, rowH - 4);
      ctx.strokeStyle = UI_COLORS.accent; ctx.lineWidth = 3;
      ctx.strokeRect(x + 1.5, ry + 1.5, w - 3, rowH - 7);
    } else if ((i & 1) === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(x, ry, w, rowH - 4);
    }
    const cy = ry + (rowH - 4) / 2;
    ctx.font = font(fs, true, true);
    ctx.fillStyle = r.rank === 1 ? UI_COLORS.ammo : UI_COLORS.text;
    ctx.textAlign = 'left'; ctx.fillText(String(r.rank), colRank, cy);
    ctx.fillStyle = hexCss(r.color);
    ctx.fillRect(colName - 4, cy - fs * 0.4, 12, fs * 0.8);
    ctx.fillStyle = r.isPlayer ? UI_COLORS.accent : UI_COLORS.text;
    ctx.font = font(fs);
    ctx.fillText(r.name, colName + 20, cy);
    ctx.font = font(fs, true, true);
    ctx.fillStyle = UI_COLORS.text;
    ctx.textAlign = 'right';
    ctx.fillText(String(r.frags), colFrags + 70, cy);
    ctx.fillStyle = UI_COLORS.textDim;
    ctx.fillText(String(r.deaths), colDeaths + 80, cy);
    ctx.fillText(`${r.accuracy}%`, colAcc, cy);
  }
}

export class Scoreboard extends Panel {
  private rows: ScoreRow[] = [];
  private shown: ScoreRow[] = [];
  private shownCount = -1;
  private readonly count = { n: 0 };
  private header: ScoreHeader = { title: '', fragLimit: 0, clock: -1 };

  constructor() {
    const s = PANEL_SIZES.scoreboard;
    super({ widthPx: s.w, heightPx: s.h, widthM: s.widthM, maxHz: 5, transparent: true, mipmaps: true });
    this.mesh.name = 'scoreboard';
    this.mesh.visible = false;
  }

  /** Call each frame while visible (or on a timer): re-reads actors, redraws only if something changed. */
  sync(actors: readonly ScoreActor[], playerId: number, header: ScoreHeader): void {
    const n = buildScoreRows(actors, playerId, this.rows, this.count);
    let changed = !rowsEqual(this.rows, n, this.shown, this.shownCount);
    if (changed) { copyRows(this.rows, n, this.shown); this.shownCount = n; }
    const h = this.header;
    if (h.title !== header.title || h.fragLimit !== header.fragLimit || h.clock !== header.clock) {
      h.title = header.title; h.fragLimit = header.fragLimit; h.clock = header.clock;
      changed = true;
    }
    if (changed) this.markDirty();
  }

  setVisible(v: boolean): void {
    if (this.mesh.visible !== v) { this.mesh.visible = v; if (v) this.markDirty(); }
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    const W = this.widthPx; const H = this.heightPx;
    ctx.fillStyle = UI_COLORS.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = UI_COLORS.border; ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, W - 6, H - 6);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = font(52);
    ctx.fillStyle = UI_COLORS.accent;
    ctx.fillText(this.header.title || 'SCOREBOARD', 40, 60);
    ctx.textAlign = 'right';
    ctx.font = font(40, true, true);
    ctx.fillStyle = UI_COLORS.text;
    const lim = this.header.fragLimit > 0 ? `FIRST TO ${this.header.fragLimit}   ` : '';
    ctx.fillText(`${lim}${this.header.clock >= 0 ? formatClock(this.header.clock) : ''}`, W - 40, 60);
    const rowH = Math.min(78, (H - 150) / Math.max(1, this.shownCount + 1));
    drawScoreTable(ctx, this.shown, Math.max(0, this.shownCount), 30, 110, W - 60, rowH);
  }
}
