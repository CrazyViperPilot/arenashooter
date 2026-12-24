// Scoreboard panel (ARCHITECTURE §6.7: 1.5 m in front of the head, world-locked while held). Rows are rebuilt from actors
// each sync() into pooled objects; the canvas redraws only when a displayed value changed (10 Hz cap from Panel).
import { t, type MessageKey } from '../i18n/i18n';
import { drawIcon } from './hud/icons';
import { gapText, ordinal } from './hud/model';
import { blade, bladePath } from './hud/shapes';
import { createHudStyle, HUD_COLORS, LEAN, rgba, type HudStyle } from './hud/tokens';
import { drawText, fitText, textWidth } from './hud/type';
import { Panel } from './Panel';
import { formatClock, hexCss } from './theme';

/** Canvas of the scoreboard and the results screen. */
export const SCORE_SIZE = { w: 1200, h: 800, widthM: 1.25 } as const;

export interface ScoreRow {
  id: number;
  name: string;
  color: number;
  kind: string;
  frags: number;
  deaths: number;
  accuracy: number; // whole percent 0..100
  damage: number; // damage dealt, whole points
  spree: number; // frags since the last death
  isPlayer: boolean;
  rank: number; // 1-based, ties share rank
}

export interface ScoreActor {
  id: number; name: string; color: number; kind: string; frags: number; deaths: number; shotsFired: number; shotsHit: number;
  damageDealt?: number; spree?: number;
}

export interface ScoreHeader { title: string; fragLimit: number; clock: number; overtime?: boolean; line?: string }

function blankRow(): ScoreRow {
  return { id: 0, name: '', color: 0xffffff, kind: '', frags: 0, deaths: 0, accuracy: 0, damage: 0, spree: 0, isPlayer: false, rank: 0 };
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
    r.damage = Math.round(a.damageDealt ?? 0); r.spree = a.spree ?? 0;
  }
  // insertion sort over the first n pooled rows (n <= MAX_ACTORS, no allocation)
  for (let i = 1; i < n; i++) {
    for (let j = i; j > 0 && compareRows(out[j - 1]!, out[j]!) > 0; j--) {
      const r = out[j - 1]!; out[j - 1] = out[j]!; out[j] = r;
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
      || x.name !== y.name || x.isPlayer !== y.isPlayer || x.damage !== y.damage || x.spree !== y.spree) return false;
  }
  return true;
}

export function copyRows(from: readonly ScoreRow[], n: number, to: ScoreRow[]): void {
  for (let i = 0; i < n; i++) {
    if (i >= to.length) to.push(blankRow());
    const f = from[i]!; const t = to[i]!;
    t.id = f.id; t.name = f.name; t.color = f.color; t.kind = f.kind; t.frags = f.frags; t.deaths = f.deaths;
    t.accuracy = f.accuracy; t.isPlayer = f.isPlayer; t.rank = f.rank;
    t.damage = f.damage; t.spree = f.spree;
  }
}

/** Place as text; shared places carry a sign: "=2". */
export function rankLabel(rows: readonly ScoreRow[], n: number, i: number): string {
  const r = rows[i]!;
  const tied = (i > 0 && rows[i - 1]!.rank === r.rank) || (i + 1 < n && rows[i + 1]!.rank === r.rank);
  return tied ? `=${r.rank}` : String(r.rank);
}

/** Footer line: own place and the distance that matters; without an own row the leader's margin. */
export function standingLine(rows: readonly ScoreRow[], n: number, fragLimit: number): string {
  if (n === 0) return '';
  const lead = rows[0]!;
  let me: ScoreRow | null = null;
  for (let i = 0; i < n; i++) if (rows[i]!.isPlayer) me = rows[i]!;
  const toWin = fragLimit > 0 ? ` - ${t('{n} FRAG TO WIN|{n} FRAGS TO WIN', { n: Math.max(0, fragLimit - (me ?? lead).frags) })}` : '';
  if (n === 1) return toWin.slice(3);
  if (me === null) {
    const gap = lead.frags - rows[1]!.frags;
    return (gap === 0 ? t('TIED FOR THE LEAD') : t('{name} LEADS BY {gap}', { name: lead.name, gap })) + toWin;
  }
  if (me === lead || me.frags === lead.frags) {
    const other = me === lead ? rows[1]! : lead, gap = me.frags - other.frags, name = other.name;
    return (gap === 0 ? t('LEVEL WITH {name}', { name }) : t('{gap} AHEAD OF {name}', { gap, name })) + toWin;
  }
  return t('{place} - {gap} BEHIND {name}', { place: ordinal(me.rank), gap: lead.frags - me.frags, name: lead.name }) + toWin;
}

// Right-aligned columns: label and distance of the right edge from the table's right edge, at the full width of 1140 px.
const COLUMNS = [
  { label: 'FRAGS', right: 592 }, { label: 'DEATHS', right: 466 }, { label: '+/-', right: 380 },
  { label: 'DAMAGE', right: 240 }, { label: 'HIT %', right: 134 }, { label: 'STREAK', right: 14 },
] as const satisfies readonly { label: MessageKey; right: number }[];

/** Shared table renderer (also used by ResultsScreen). `y` is the top of the header line, which is 34 px high. */
export function drawScoreTable(ctx: CanvasRenderingContext2D, style: HudStyle, rows: readonly ScoreRow[], n: number, x: number, y: number, w: number, rowH: number): void {
  const nameX = x + 128, cap = Math.min(24, rowH * 0.44);
  drawText(ctx, t('PILOT'), nameX, y + 20, 17, HUD_COLORS.inkDim);
  for (const c of COLUMNS) drawText(ctx, t(c.label), x + w - c.right, y + 20, 17, HUD_COLORS.inkDim, { align: 'right' });
  const top = y + 34, h = rowH - 6;
  for (let i = 0; i < n; i++) {
    const r = rows[i]!, ry = top + rowH * i, base = ry + h / 2 + cap / 2;
    const tw = w - LEAN * h;
    if (r.isPlayer) {
      bladePath(ctx, x, ry, tw, h, { notch: 12 });
      ctx.fillStyle = rgba(HUD_COLORS.self, 0.24);
      ctx.fill();
      blade(ctx, x, ry, 14, h, HUD_COLORS.self);
      blade(ctx, x, ry + h - 3, tw, 3, HUD_COLORS.self);
    } else {
      bladePath(ctx, x, ry, tw, h, { notch: 12 });
      ctx.fillStyle = rgba('#8fa6c8', i % 2 === 0 ? 0.13 : 0.07);
      ctx.fill();
    }
    const ink = HUD_COLORS.ink, dim = style.plateAlpha > 0.9 ? HUD_COLORS.ink : HUD_COLORS.inkDim;
    drawText(ctx, rankLabel(rows, n, i), x + 76, base, cap, r.rank === 1 ? HUD_COLORS.warn : dim, { lean: LEAN, align: 'right', weight: 0.17 });
    blade(ctx, x + 96, ry + h * 0.2, 9, h * 0.6, hexCss(r.color));
    const nameW = w - COLUMNS[0].right - 128 - 84;
    drawText(ctx, fitText(r.isPlayer ? t('YOU') : r.name, cap * 0.92, nameW), nameX, base, cap * 0.92, r.isPlayer ? HUD_COLORS.self : ink, { weight: 0.155 });
    const diff = r.frags - r.deaths;
    const cell = (k: number, text: string, color: string, size = cap): void => {
      drawText(ctx, text, x + w - COLUMNS[k]!.right, base, size, color, { align: 'right', lean: LEAN, weight: 0.16 });
    };
    cell(0, String(r.frags), ink, cap * 1.16);
    cell(1, String(r.deaths), dim);
    cell(2, gapText(diff), diff < 0 ? HUD_COLORS.warn : dim);
    cell(3, String(r.damage), dim);
    cell(4, String(r.accuracy), dim);
    cell(5, r.spree > 0 ? String(r.spree) : '-', dim);
    if (r.spree >= 3) drawIcon(ctx, 'streak', x + w - COLUMNS[5].right - textWidth(String(r.spree), cap) - cap - 8, base - cap, cap, HUD_COLORS.warn);
  }
}

/** Background, lit corner blade and title line shared by scoreboard and results. */
export function drawScoreFrame(ctx: CanvasRenderingContext2D, style: HudStyle, alpha: number, accent: string, H: number = SCORE_SIZE.h): void {
  const W = SCORE_SIZE.w;
  ctx.fillStyle = rgba(HUD_COLORS.plate, Math.max(alpha, style.plateAlpha));
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(W - 60, 0);
  ctx.lineTo(W, 60);
  ctx.lineTo(W, H);
  ctx.lineTo(60, H);
  ctx.lineTo(0, H - 60);
  ctx.closePath();
  ctx.fill();
  blade(ctx, -14, 0, 320, 8, accent, { lean: 0.9 });
}

const TABLE_TOP = 112;

/** Row height that fits `n` rows into `space` px. */
export function rowHeight(n: number, space: number): number {
  return Math.min(62, space / Math.max(1, n));
}

export class Scoreboard extends Panel {
  private rows: ScoreRow[] = [];
  private shown: ScoreRow[] = [];
  private shownCount = -1;
  private readonly count = { n: 0 };
  private header: ScoreHeader = { title: '', fragLimit: 0, clock: -1 };

  constructor(private readonly style: HudStyle = createHudStyle()) {
    const s = SCORE_SIZE;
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
    if (h.title !== header.title || h.fragLimit !== header.fragLimit || h.clock !== header.clock || h.overtime !== header.overtime || h.line !== header.line) {
      h.title = header.title; h.fragLimit = header.fragLimit; h.clock = header.clock; h.overtime = header.overtime; h.line = header.line;
      changed = true;
    }
    if (changed) this.markDirty();
  }

  setVisible(v: boolean): void {
    if (this.mesh.visible !== v) { this.mesh.visible = v; if (v) this.markDirty(); }
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    const W = SCORE_SIZE.w, h = this.header, n = Math.max(0, this.shownCount);
    const rowH = rowHeight(n, SCORE_SIZE.h - TABLE_TOP - 34 - 70), H = TABLE_TOP + 34 + rowH * n + 70;
    ctx.translate(0, Math.round((SCORE_SIZE.h - H) / 2)); // only as tall as the number of players needs
    drawScoreFrame(ctx, this.style, 0.88, h.overtime === true ? HUD_COLORS.danger : HUD_COLORS.self, H);
    drawText(ctx, h.title || t('SCOREBOARD'), 40, 80, 38, HUD_COLORS.ink, { lean: LEAN, weight: 0.18 });
    let right = W - 66;
    if (h.clock >= 0) {
      right -= drawText(ctx, formatClock(h.clock), right, 80, 38, h.overtime === true ? HUD_COLORS.danger : HUD_COLORS.ink, { lean: LEAN, weight: 0.18, align: 'right' }) + 44;
    }
    if (h.overtime === true) {
      drawText(ctx, t('SUDDEN DEATH'), right, 77, 22, HUD_COLORS.danger, { lean: LEAN, align: 'right', weight: 0.17 });
    } else if (h.fragLimit > 0) {
      right -= drawText(ctx, String(h.fragLimit), right, 80, 38, HUD_COLORS.ink, { lean: LEAN, weight: 0.18, align: 'right' }) + 14;
      drawIcon(ctx, 'target', right - 32, 45, 32, HUD_COLORS.inkDim);
    }
    drawScoreTable(ctx, this.style, this.shown, n, 34, TABLE_TOP, W - 60, rowH);
    const line = h.line ?? standingLine(this.shown, n, h.overtime === true ? 0 : h.fragLimit);
    drawText(ctx, fitText(line, 20, W - 140), 84, H - 28, 20, HUD_COLORS.ink, { lean: LEAN, weight: 0.16 });
  }
}
