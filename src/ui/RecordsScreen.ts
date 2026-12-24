// Best values of the player (docs/variants-records): one table over all arenas for the chosen difficulty and variant.
import { favouriteWeapon, recordOf, type RecordBook } from '../config/records';
import { VARIANT_IDS, type VariantId } from '../config/variants';
import { WEAPONS } from '../config/weapons';
import { DIFFICULTY_IDS, type DifficultyId, type MapId } from '../core/types';
import { decimal, t, type MessageKey } from '../i18n/i18n';
import { MAPS, MENU_MAPS } from '../maps/registry';
import { LEAN, rgba } from './hud/tokens';
import { drawText } from './hud/type';
import { DIFFICULTY_LABEL, RULE_LABEL, VARIANT_LABEL } from './MatchSetup';
import { ARENA_COLOR } from './menu/arenaInfo';
import { button, label, MENU, MENU_COLORS, menuFrame, MenuScreen, menuTitle, option, PAD } from './menu/kit';
import { drawLanguages, languageOf, titleLanguages } from './menu/languages';
import type { PanelSurface } from './Panel';
import type { Widget } from './widgets';

const CELLS_X = 330, CELL_H = 64, ROWS_Y = [122, 194] as const, HEAD_Y = 290, TABLE_Y = 304, PITCH = 56;
/** Right edges of the number columns; the weapon stands at the end. */
const COLUMNS: readonly { head: MessageKey; right: number; w: number }[] = [
  { head: 'WINS', right: 640, w: 150 }, { head: 'STREAK', right: 790, w: 130 }, { head: 'HIT RATE', right: 950, w: 140 },
  { head: 'FRAGS/MIN', right: 1130, w: 170 }, { head: 'BEST WEAPON', right: 1384, w: 240 },
];

function cells(prefix: string, ids: readonly string[], y: number): Widget[] {
  const gap = 2, w = Math.floor((MENU.w - PAD - 14 - CELLS_X - gap * (ids.length - 1)) / ids.length);
  return ids.map((id, i) => ({ id: `${prefix}:${id}`, x: CELLS_X + i * (w + gap), y, w, h: CELL_H }));
}

export function recordsLayout(): { difficulties: Widget[]; variants: Widget[]; back: Widget } {
  return {
    difficulties: cells('difficulty', DIFFICULTY_IDS, ROWS_Y[0]),
    variants: cells('variant', VARIANT_IDS, ROWS_Y[1]),
    back: { id: 'back', x: PAD, y: 768, w: 280, h: 92 },
  };
}

export class RecordsScreen extends MenuScreen {
  onClose: () => void = () => {};
  readonly focusStart = 'back';
  private readonly layout = recordsLayout();
  private book: RecordBook = {};
  private difficulty: DifficultyId = 'medium';
  private variant: VariantId = 'classic';

  constructor(surface?: PanelSurface) {
    super({ name: 'ui.records', surface });
    this.widgets = [...this.layout.difficulties, ...this.layout.variants, this.layout.back, ...titleLanguages()];
  }

  /** Shows the table for one difficulty and variant (those of the match setup when the screen opens). */
  show(difficulty: DifficultyId, variant: VariantId): void {
    this.difficulty = difficulty;
    this.variant = variant;
    this.markDirty();
  }

  setBook(book: RecordBook): void {
    this.book = book;
    this.markDirty();
  }

  onBack(): void {
    this.onClose();
  }

  onClick(widget: string): void {
    const language = languageOf(widget), [kind, id] = widget.split(':');
    if (language !== null) this.onLanguage(language);
    else if (widget === 'back') this.onBack();
    else if (kind === 'difficulty') this.show(id as DifficultyId, this.variant);
    else if (kind === 'variant') this.show(this.difficulty, id as VariantId);
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    const C = MENU_COLORS, { difficulties, variants, back } = this.layout;
    menuFrame(ctx, 0, 0, MENU.w, MENU.h);
    menuTitle(ctx, 'records', t('RECORDS'), t('Saved on this device.'));
    drawLanguages(ctx, this.widgets, 'code', (id) => this.look(id));
    label(ctx, t(RULE_LABEL.difficulty), PAD + 20, ROWS_Y[0] + 42, 22, CELLS_X - PAD - 40, C.ink, { weight: 0.18 });
    label(ctx, t(RULE_LABEL.variant), PAD + 20, ROWS_Y[1] + 42, 22, CELLS_X - PAD - 40, C.ink, { weight: 0.18 });
    DIFFICULTY_IDS.forEach((id, i) => option(ctx, difficulties[i]!, t(DIFFICULTY_LABEL[id]), id === this.difficulty, this.look(difficulties[i]!.id)));
    VARIANT_IDS.forEach((id, i) => option(ctx, variants[i]!, t(VARIANT_LABEL[id]), id === this.variant, this.look(variants[i]!.id)));

    label(ctx, t('ARENA'), PAD + 20, HEAD_Y, 15, 200, C.inkDim, { weight: 0.155 });
    for (const c of COLUMNS) label(ctx, t(c.head), c.right, HEAD_Y, 15, c.w, C.inkDim, { align: 'right', weight: 0.155 });
    MENU_MAPS.forEach((id, i) => this.drawRow(ctx, id, i));
    button(ctx, back, { label: t('BACK'), icon: 'back', kind: 'quiet', size: 26 }, this.look('back'));
  }

  private drawRow(ctx: CanvasRenderingContext2D, id: MapId, i: number): void {
    const C = MENU_COLORS, y = TABLE_Y + i * PITCH, base = y + PITCH / 2 + 7;
    const e = recordOf(this.book, { mapId: id, difficulty: this.difficulty, variant: this.variant });
    if (i % 2 === 0) {
      ctx.fillStyle = rgba(C.steel, 0.07);
      ctx.fillRect(PAD, y, MENU.w - PAD * 2, PITCH - 2);
    }
    ctx.fillStyle = ARENA_COLOR[id];
    ctx.fillRect(PAD, y, 5, PITCH - 2);
    label(ctx, MAPS[id].name, PAD + 20, base, 20, 400, e === null ? C.inkDim : C.ink, { weight: 0.18 });
    const weapon = e === null ? null : favouriteWeapon(e), value = (v: number, text: string): string => (v > 0 ? text : '-');
    const texts = e === null ? COLUMNS.map(() => '-') : [
      `${e.wins}/${e.matches}`, value(e.bestSpree, String(e.bestSpree)), value(e.bestAccuracy, `${e.bestAccuracy}%`),
      value(e.bestPace, decimal(e.bestPace, 1)), weapon === null ? '-' : WEAPONS[weapon].shortName,
    ];
    COLUMNS.forEach((c, k) => drawText(ctx, texts[k]!, c.right, base, 20, texts[k] === '-' ? rgba(C.inkDim, 0.6) : C.ink, { lean: LEAN, weight: 0.17, align: 'right' }));
  }
}
