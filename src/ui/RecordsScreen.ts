// Best values of the player (docs/variants-records, docs/survival): one table over all arenas for the chosen mode, difficulty
// and variant.
import { favouriteWeapon, recordOf, type RecordBook, type RecordEntry } from '../config/records';
import { MODE_IDS, type ModeId } from '../config/survival';
import { survivalRecordOf, type SurvivalBook, type SurvivalEntry } from '../config/survivalRecords';
import type { VariantId } from '../config/variants';
import { WEAPONS } from '../config/weapons';
import { DIFFICULTY_IDS, type DifficultyId, type MapId } from '../core/types';
import { decimal, t, type MessageKey } from '../i18n/i18n';
import { MAPS, MENU_MAPS } from '../maps/registry';
import { LEAN, rgba } from './hud/tokens';
import { drawText } from './hud/type';
import { DIFFICULTY_LABEL, MODE_LABEL, RULE_LABEL, VARIANT_LABEL, variantsOf } from './MatchSetup';
import { ARENA_COLOR } from './menu/arenaInfo';
import { button, label, MENU, MENU_COLORS, menuFrame, MenuScreen, menuTitle, option, PAD } from './menu/kit';
import { drawLanguages, languageOf, titleLanguages } from './menu/languages';
import type { PanelSurface } from './Panel';
import { formatClock } from './theme';
import type { Widget } from './widgets';

const CELLS_X = 330, CELL_H = 64, ROWS_Y = [116, 184, 252] as const, HEAD_Y = 342, TABLE_Y = 352, PITCH = 50;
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

const orDash = (v: number, text: string): string => (v > 0 ? text : '-');

function cells(prefix: string, ids: readonly string[], y: number): Widget[] {
  const gap = 2, w = Math.floor((MENU.w - PAD - 14 - CELLS_X - gap * (ids.length - 1)) / ids.length);
  return ids.map((id, i) => ({ id: `${prefix}:${id}`, x: CELLS_X + i * (w + gap), y, w, h: CELL_H }));
}

export function recordsLayout(mode: ModeId = 'deathmatch'): { modes: Widget[]; difficulties: Widget[]; variants: Widget[]; back: Widget } {
  return {
    modes: cells('mode', MODE_IDS, ROWS_Y[0]),
    difficulties: cells('difficulty', DIFFICULTY_IDS, ROWS_Y[1]),
    variants: cells('variant', variantsOf(mode), ROWS_Y[2]),
    back: { id: 'back', x: PAD, y: 768, w: 280, h: 92 },
  };
}

export class RecordsScreen extends MenuScreen {
  onClose: () => void = () => {};
  readonly focusStart = 'back';
  private layout = recordsLayout();
  private book: RecordBook = {};
  private runs: SurvivalBook = {};
  private mode: ModeId = 'deathmatch';
  private difficulty: DifficultyId = 'medium';
  private variant: VariantId = 'classic';

  constructor(surface?: PanelSurface) {
    super({ name: 'ui.records', surface });
    this.placeWidgets();
  }

  private placeWidgets(): void {
    const l = this.layout = recordsLayout(this.mode);
    this.widgets = [...l.modes, ...l.difficulties, ...l.variants, l.back, ...titleLanguages()];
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

  onBack(): void {
    this.onClose();
  }

  onClick(widget: string): void {
    const language = languageOf(widget), [kind, id] = widget.split(':');
    if (language !== null) this.onLanguage(language);
    else if (widget === 'back') this.onBack();
    else if (kind === 'mode') this.show(this.difficulty, this.variant, id as ModeId);
    else if (kind === 'difficulty') this.show(id as DifficultyId, this.variant);
    else if (kind === 'variant') this.show(this.difficulty, id as VariantId);
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    const C = MENU_COLORS, { modes, difficulties, variants, back } = this.layout, columns = this.mode === 'survival' ? SURVIVAL_COLUMNS : COLUMNS;
    menuFrame(ctx, 0, 0, MENU.w, MENU.h);
    menuTitle(ctx, 'records', t('RECORDS'), t('Saved on this device.'));
    drawLanguages(ctx, this.widgets, 'code', (id) => this.look(id));
    label(ctx, t(RULE_LABEL.mode), PAD + 20, ROWS_Y[0] + 42, 22, CELLS_X - PAD - 40, C.ink, { weight: 0.18 });
    label(ctx, t(RULE_LABEL.difficulty), PAD + 20, ROWS_Y[1] + 42, 22, CELLS_X - PAD - 40, C.ink, { weight: 0.18 });
    label(ctx, t(RULE_LABEL.variant), PAD + 20, ROWS_Y[2] + 42, 22, CELLS_X - PAD - 40, C.ink, { weight: 0.18 });
    MODE_IDS.forEach((id, i) => option(ctx, modes[i]!, t(MODE_LABEL[id]), id === this.mode, this.look(modes[i]!.id)));
    DIFFICULTY_IDS.forEach((id, i) => option(ctx, difficulties[i]!, t(DIFFICULTY_LABEL[id]), id === this.difficulty, this.look(difficulties[i]!.id)));
    variantsOf(this.mode).forEach((id, i) => option(ctx, variants[i]!, t(VARIANT_LABEL[id]), id === this.variant, this.look(variants[i]!.id)));

    label(ctx, t('ARENA'), PAD + 20, HEAD_Y, 15, 200, C.inkDim, { weight: 0.155 });
    for (const c of columns) label(ctx, t(c.head), c.right, HEAD_Y, 15, c.w, C.inkDim, { align: 'right', weight: 0.155 });
    MENU_MAPS.forEach((id, i) => this.drawRow(ctx, id, i));
    button(ctx, back, { label: t('BACK'), icon: 'back', kind: 'quiet', size: 26 }, this.look('back'));
  }

  private drawRow(ctx: CanvasRenderingContext2D, id: MapId, i: number): void {
    const C = MENU_COLORS, y = TABLE_Y + i * PITCH, base = y + PITCH / 2 + 7;
    const scope = { mapId: id, difficulty: this.difficulty, variant: this.variant }, survival = this.mode === 'survival';
    const texts = survival ? this.runTexts(survivalRecordOf(this.runs, scope)) : this.matchTexts(recordOf(this.book, scope)), played = texts !== null;
    if (i % 2 === 0) {
      ctx.fillStyle = rgba(C.steel, 0.07);
      ctx.fillRect(PAD, y, MENU.w - PAD * 2, PITCH - 2);
    }
    ctx.fillStyle = ARENA_COLOR[id];
    ctx.fillRect(PAD, y, 5, PITCH - 2);
    label(ctx, MAPS[id].name, PAD + 20, base, 20, 400, played ? C.ink : C.inkDim, { weight: 0.18 });
    (survival ? SURVIVAL_COLUMNS : COLUMNS).forEach((c, k) => {
      const text = texts?.[k] ?? '-';
      drawText(ctx, text, c.right, base, 20, text === '-' ? rgba(C.inkDim, 0.6) : C.ink, { lean: LEAN, weight: 0.17, align: 'right' });
    });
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
