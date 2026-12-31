// Best values of the player (docs/variants-records, docs/survival): one table over all arenas for the chosen mode, difficulty
// and variant.
import { chapterDef, LAST_CHAPTER } from '../config/campaign';
import { chapterEntry, type CampaignBook } from '../config/campaignRecords';
import { MEDAL_TIMES, MEDALS, medalOf } from '../config/climb';
import { climbRecordOf, type ClimbBook } from '../config/climbRecords';
import { favouriteWeapon, recordOf, type RecordBook, type RecordEntry } from '../config/records';
import { MODE_IDS, type ModeId } from '../config/survival';
import { survivalRecordOf, type SurvivalBook, type SurvivalEntry } from '../config/survivalRecords';
import type { VariantId } from '../config/variants';
import { WEAPONS } from '../config/weapons';
import { DIFFICULTY_IDS, MOVE_SPEED_IDS, type DifficultyId, type MapId, type MoveSpeedId } from '../core/types';
import { decimal, t, type MessageKey } from '../i18n/i18n';
import { MAPS, MENU_MAPS } from '../maps/registry';
import { chapterTitle } from './menu/chapters';
import { LEAN, rgba } from './hud/tokens';
import { drawText } from './hud/type';
import { drawMedal, MEDAL_COLOR, MEDAL_TEXT } from './ClimbResults';
import { DIFFICULTY_LABEL, ENEMIES_LABEL, MODE_LABEL, MOVE_SPEED_LABEL, RULE_LABEL, VARIANT_LABEL, variantsOf } from './MatchSetup';
import { ARENA_COLOR } from './menu/arenaInfo';
import { button, label, MENU, MENU_COLORS, menuFrame, MenuScreen, menuTitle, option, PAD } from './menu/kit';
import { drawLanguages, languageOf, titleLanguages } from './menu/languages';
import type { PanelSurface } from './Panel';
import { formatClock, formatTime } from './theme';
import type { Widget } from './widgets';

const CELLS_X = 330, CELL_H = 64, ROWS_Y = [116, 184, 252] as const, HEAD_Y = 342, TABLE_Y = 352, BACK_Y = 768;
/** Height of a table row: eleven arenas have to end above the button. */
const pitchOf = (rows: number): number => Math.min(50, Math.floor((BACK_Y - 8 - TABLE_Y) / rows));
/** Lower edge of the table. */
export const recordsBottom = (rows: number): number => TABLE_Y + rows * pitchOf(rows);
/** Right edges of the number columns; the weapon stands at the end. */
interface Column { head: MessageKey; right: number; w: number }
const COLUMNS: readonly Column[] = [
  { head: 'WINS', right: 640, w: 150 }, { head: 'STREAK', right: 790, w: 130 }, { head: 'HIT RATE', right: 950, w: 140 },
  { head: 'FRAGS/MIN', right: 1130, w: 170 }, { head: 'BEST WEAPON', right: 1384, w: 240 },
];
const SURVIVAL_COLUMNS: readonly Column[] = [
  { head: 'BEST WAVE', right: 640, w: 170 }, { head: 'FRAGS', right: 820, w: 160 }, { head: 'TIME PLAYED', right: 1020, w: 180 },
  { head: 'HIT RATE', right: 1200, w: 160 }, { head: 'RUNS', right: 1384, w: 160 },
];

const CLIMB_COLUMNS: readonly Column[] = [
  { head: 'BEST TIME', right: 800, w: 200 }, { head: 'FEWEST FALLS', right: 1010, w: 190 }, { head: 'TARGETS', right: 1200, w: 170 }, { head: 'RUNS', right: 1384, w: 160 },
];
/** One row per chapter, on the chosen difficulty. */
const CAMPAIGN_COLUMNS: readonly Column[] = [
  { head: 'BEST TIME', right: 960, w: 200 }, { head: 'LIVES LEFT', right: 1200, w: 200 }, { head: 'WINS', right: 1384, w: 160 },
];
/** The climb knows neither difficulty nor variant, only with or without enemies: below that one tall row per move speed. */
const CLIMB_HEAD_Y = 284, CLIMB_Y = 298, CLIMB_PITCH = 152;

const orDash = (v: number, text: string): string => (v > 0 ? text : '-');

function cells(prefix: string, ids: readonly string[], y: number): Widget[] {
  const gap = 2, w = Math.floor((MENU.w - PAD - 14 - CELLS_X - gap * (ids.length - 1)) / ids.length);
  return ids.map((id, i) => ({ id: `${prefix}:${id}`, x: CELLS_X + i * (w + gap), y, w, h: CELL_H }));
}

export function recordsLayout(mode: ModeId = 'deathmatch'): { modes: Widget[]; difficulties: Widget[]; variants: Widget[]; enemies: Widget[]; back: Widget } {
  return {
    modes: cells('mode', MODE_IDS, ROWS_Y[0]),
    difficulties: mode === 'climb' ? [] : cells('difficulty', DIFFICULTY_IDS, ROWS_Y[1]),
    variants: mode === 'climb' || mode === 'campaign' ? [] : cells('variant', variantsOf(mode), ROWS_Y[2]),
    enemies: mode === 'climb' ? cells('enemies', ['on', 'off'], ROWS_Y[1]) : [],
    back: { id: 'back', x: PAD, y: BACK_Y, w: 280, h: 92 },
  };
}

export class RecordsScreen extends MenuScreen {
  onClose: () => void = () => {};
  readonly focusStart = 'back';
  private layout = recordsLayout();
  private book: RecordBook = {};
  private runs: SurvivalBook = {};
  private climbs: ClimbBook = {};
  private campaign: CampaignBook = {};
  private mode: ModeId = 'deathmatch';
  private difficulty: DifficultyId = 'medium';
  private variant: VariantId = 'classic';
  /** Which climbs are shown. */
  enemies = true;

  constructor(surface?: PanelSurface) {
    super({ name: 'ui.records', surface });
    this.placeWidgets();
  }

  private placeWidgets(): void {
    const l = this.layout = recordsLayout(this.mode);
    this.widgets = [...l.modes, ...l.difficulties, ...l.variants, ...l.enemies, l.back, ...titleLanguages()];
  }

  /** Shows the table for one mode, difficulty and variant (those of the match setup when the screen opens). */
  show(difficulty: DifficultyId, variant: VariantId, mode: ModeId = this.mode): void {
    this.difficulty = difficulty;
    this.variant = variantsOf(mode).includes(variant) ? variant : 'classic';
    if (mode !== this.mode) {
      this.mode = mode;
      this.placeWidgets();
    }
    this.markDirty();
  }

  setBook(book: RecordBook): void {
    this.book = book;
    this.markDirty();
  }

  setRuns(runs: SurvivalBook): void {
    this.runs = runs;
    this.markDirty();
  }

  setClimbs(climbs: ClimbBook): void {
    this.climbs = climbs;
    this.markDirty();
  }

  setCampaign(campaign: CampaignBook): void {
    this.campaign = campaign;
    this.markDirty();
  }

  onBack(): void {
    this.onClose();
  }

  onClick(widget: string): void {
    const language = languageOf(widget), [kind, id] = widget.split(':');
    if (language !== null) this.onLanguage(language);
    else if (widget === 'back') this.onBack();
    else if (kind === 'mode') this.show(this.difficulty, this.variant, id as ModeId);
    else if (kind === 'difficulty') this.show(id as DifficultyId, this.variant);
    else if (kind === 'enemies') { this.enemies = id === 'on'; this.markDirty(); }
    else if (kind === 'variant') this.show(this.difficulty, id as VariantId);
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    const C = MENU_COLORS, { modes, difficulties, variants, back } = this.layout, columns = this.mode === 'survival' ? SURVIVAL_COLUMNS : this.mode === 'campaign' ? CAMPAIGN_COLUMNS : COLUMNS;
    menuFrame(ctx, 0, 0, MENU.w, MENU.h);
    menuTitle(ctx, 'records', t('RECORDS'), t('Saved on this device.'));
    drawLanguages(ctx, this.widgets, 'code', (id) => this.look(id));
    label(ctx, t(RULE_LABEL.mode), PAD + 20, ROWS_Y[0] + 42, 22, CELLS_X - PAD - 40, C.ink, { weight: 0.18 });
    MODE_IDS.forEach((id, i) => option(ctx, modes[i]!, t(MODE_LABEL[id]), id === this.mode, this.look(modes[i]!.id)));
    button(ctx, back, { label: t('BACK'), icon: 'back', kind: 'quiet', size: 26 }, this.look('back'));
    if (this.mode === 'climb') {
      this.drawClimbs(ctx);
      return;
    }
    label(ctx, t(RULE_LABEL.difficulty), PAD + 20, ROWS_Y[1] + 42, 22, CELLS_X - PAD - 40, C.ink, { weight: 0.18 });
    if (variants.length > 0) label(ctx, t(RULE_LABEL.variant), PAD + 20, ROWS_Y[2] + 42, 22, CELLS_X - PAD - 40, C.ink, { weight: 0.18 });
    DIFFICULTY_IDS.forEach((id, i) => option(ctx, difficulties[i]!, t(DIFFICULTY_LABEL[id]), id === this.difficulty, this.look(difficulties[i]!.id)));
    if (variants.length > 0) variantsOf(this.mode).forEach((id, i) => option(ctx, variants[i]!, t(VARIANT_LABEL[id]), id === this.variant, this.look(variants[i]!.id)));

    label(ctx, t(this.mode === 'campaign' ? 'CHAPTER' : 'ARENA'), PAD + 20, HEAD_Y, 15, 200, C.inkDim, { weight: 0.155 });
    for (const c of columns) label(ctx, t(c.head), c.right, HEAD_Y, 15, c.w, C.inkDim, { align: 'right', weight: 0.155 });
    if (this.mode === 'campaign') for (let n = 1; n <= LAST_CHAPTER; n++) this.drawRow(ctx, chapterDef(n).map, n - 1);
    else MENU_MAPS.forEach((id, i) => this.drawRow(ctx, id, i));
  }

  private drawClimbs(ctx: CanvasRenderingContext2D): void {
    label(ctx, t(RULE_LABEL.enemies), PAD + 20, ROWS_Y[1] + 42, 22, CELLS_X - PAD - 40, MENU_COLORS.ink, { weight: 0.18 });
    for (const w of this.layout.enemies) { const on = w.id === 'enemies:on'; option(ctx, w, t(ENEMIES_LABEL[on ? 'on' : 'off']), on === this.enemies, this.look(w.id)); }
    label(ctx, t(RULE_LABEL.speed), PAD + 20, CLIMB_HEAD_Y, 15, 300, MENU_COLORS.inkDim, { weight: 0.155 });
    for (const c of CLIMB_COLUMNS) label(ctx, t(c.head), c.right, CLIMB_HEAD_Y, 15, c.w, MENU_COLORS.inkDim, { align: 'right', weight: 0.155 });
    MOVE_SPEED_IDS.forEach((id, i) => this.drawClimb(ctx, id, CLIMB_Y + i * CLIMB_PITCH));
  }

  private drawClimb(ctx: CanvasRenderingContext2D, speed: MoveSpeedId, y: number): void {
    const C = MENU_COLORS, h = CLIMB_PITCH - 12, e = climbRecordOf(this.climbs, speed, this.enemies), medal = e === null ? null : medalOf(speed, e.bestTime), base = y + 62;
    ctx.fillStyle = rgba(C.steel, 0.07);
    ctx.fillRect(PAD, y, MENU.w - PAD * 2, h);
    ctx.fillStyle = medal === null ? rgba(C.steel, 0.5) : MEDAL_COLOR[medal];
    ctx.fillRect(PAD, y, 5, h);
    label(ctx, t(MOVE_SPEED_LABEL[speed]), PAD + 24, base, 28, 300, e === null ? C.inkDim : C.ink, { weight: 0.18 });
    drawMedal(ctx, medal, 510, y + 78, 40);
    const texts = e === null ? null : [formatTime(e.bestTime), String(e.fewestFalls), String(e.mostTargets), String(e.runs)];
    CLIMB_COLUMNS.forEach((c, k) => drawText(ctx, texts?.[k] ?? '-', c.right, base, k === 0 ? 34 : 26, texts === null ? rgba(C.inkDim, 0.6) : C.ink, { lean: LEAN, weight: 0.17, align: 'right' }));
    const goals = [...MEDALS].reverse().map((m) => `${t(MEDAL_TEXT[m])} ${formatClock(MEDAL_TIMES[speed][m])}`).join('   ');
    label(ctx, goals, 1384, y + 116, 17, 780, C.inkDim, { align: 'right', weight: 0.155 });
  }

  private drawRow(ctx: CanvasRenderingContext2D, id: MapId, i: number): void {
    const C = MENU_COLORS, pitch = pitchOf(this.mode === 'campaign' ? LAST_CHAPTER : MENU_MAPS.length), y = TABLE_Y + i * pitch, base = y + pitch / 2 + 7;
    const scope = { mapId: id, difficulty: this.difficulty, variant: this.variant }, survival = this.mode === 'survival', chapter = this.mode === 'campaign' ? i + 1 : 0;
    const texts = chapter > 0 ? this.chapterTexts(chapter) : survival ? this.runTexts(survivalRecordOf(this.runs, scope)) : this.matchTexts(recordOf(this.book, scope)), played = texts !== null;
    if (i % 2 === 0) {
      ctx.fillStyle = rgba(C.steel, 0.07);
      ctx.fillRect(PAD, y, MENU.w - PAD * 2, pitch - 2);
    }
    ctx.fillStyle = ARENA_COLOR[id];
    ctx.fillRect(PAD, y, 5, pitch - 2);
    if (chapter > 0) drawText(ctx, String(chapter), PAD + 20, base, 20, C.inkDim, { lean: LEAN, weight: 0.17 });
    label(ctx, chapter > 0 ? chapterTitle(chapter) : MAPS[id].name, chapter > 0 ? PAD + 60 : PAD + 20, base, 20, chapter > 0 ? 620 : 400, played ? C.ink : C.inkDim, { weight: 0.18 });
    (chapter > 0 ? CAMPAIGN_COLUMNS : survival ? SURVIVAL_COLUMNS : COLUMNS).forEach((c, k) => {
      const text = texts?.[k] ?? '-';
      drawText(ctx, text, c.right, base, 20, text === '-' ? rgba(C.inkDim, 0.6) : C.ink, { lean: LEAN, weight: 0.17, align: 'right' });
    });
  }

  private chapterTexts(chapter: number): string[] | null {
    const e = chapterEntry(this.campaign, chapter, this.difficulty);
    return e === null ? null : [formatClock(e.bestSeconds), String(e.mostLives), String(e.wins)];
  }

  private runTexts(e: SurvivalEntry | null): string[] | null {
    return e === null ? null : [String(e.bestWave), String(e.bestKills), formatClock(e.bestSeconds), orDash(e.bestAccuracy, `${e.bestAccuracy}%`), String(e.runs)];
  }

  private matchTexts(e: RecordEntry | null): string[] | null {
    if (e === null) return null;
    const weapon = favouriteWeapon(e);
    return [
      `${e.wins}/${e.matches}`, orDash(e.bestSpree, String(e.bestSpree)), orDash(e.bestAccuracy, `${e.bestAccuracy}%`),
      orDash(e.bestPace, decimal(e.bestPace, 1)), weapon === null ? '-' : WEAPONS[weapon].shortName,
    ];
  }
}
