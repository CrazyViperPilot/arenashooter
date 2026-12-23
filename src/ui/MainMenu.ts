// Main menu / match setup (ARCHITECTURE §6.7, TASKS T3.6): arena cards with top-down thumbnails, bots, difficulty, limits,
// move speed, knockback and the two quickest comfort options, plus Start and Settings. Emits typed callbacks only.
import { MAX_BOTS } from '../config/constants';
import { DEFAULT_MATCH, FRAG_LIMIT_OPTIONS, TIME_LIMIT_OPTIONS, validateMatchConfig, type MatchConfig } from '../config/match';
import { DEFAULT_SETTINGS, validateSettings, type Settings } from '../config/settings';
import { DIFFICULTY_IDS, GAME_TITLE, MOVE_SPEED_IDS, type DifficultyId, type MapId, type MoveSpeedId } from '../core/types';
import { MAPS, MENU_MAPS } from '../maps/registry';
import { THEMES } from '../render/themes';
import { getMinimapCanvas } from './minimap';
import { MenuPanel, stepClamped, stepOption } from './UiManager';
import { UI_COLORS, font, hexCss } from './theme';
import { roundRect, stepperHalves, type Widget } from './widgets';

export interface MainMenuCallbacks {
  /** Start pressed. The config is already validated and includes the knockback scale and a fresh seed. */
  onStart(config: MatchConfig): void;
  /** Open the settings screen (the caller pushes it on the UiManager). */
  onSettings(): void;
  /** A comfort option on this screen changed (persist it and apply it like any settings change). */
  onSettingsChanged(settings: Settings): void;
  /** Optional: the match setup changed (persist as the last match). */
  onConfigChanged?(config: MatchConfig): void;
}

export interface MainMenuOptions {
  /** `?debug=1`: proto arena card, 0 bots, 2 dummies on proto. */
  debug?: boolean;
  /** Seed per started match (default: random). */
  makeSeed?: () => number;
}

// ---------------------------------------------------------------------------------------------------------------
// Pure logic

export type MenuRowKey = 'bots' | 'difficulty' | 'frag' | 'time' | 'speed' | 'knockback' | 'turn' | 'vignette';

export const DIFFICULTY_LABEL: Readonly<Record<DifficultyId, string>> = { easy: 'Easy', medium: 'Medium', hard: 'Hard', nightmare: 'Nightmare' };
export const MOVE_SPEED_LABEL: Readonly<Record<MoveSpeedId, string>> = { comfort: 'Comfort', standard: 'Standard', fast: 'Fast' };
export const KNOCKBACK_LABEL: Readonly<Record<Settings['knockback'], string>> = { reduced: 'Reduced (comfort)', full: 'Full (rocket jumps)', off: 'Off' };
export const KNOCKBACK_ORDER: readonly Settings['knockback'][] = ['reduced', 'full', 'off'];
export const VIGNETTE_ORDER: readonly Settings['vignette'][] = ['off', 'low', 'medium', 'high'];
export const VIGNETTE_LABEL: Readonly<Record<Settings['vignette'], string>> = { off: 'Off', low: 'Low', medium: 'Medium', high: 'High' };
export const TURN_LABEL: Readonly<Record<Settings['turnMode'], string>> = { snap: 'Snap turn', smooth: 'Smooth turn' };

/** `Settings.knockback` → `MatchConfig.playerKnockbackScale`. */
export function knockbackScale(k: Settings['knockback']): number {
  return k === 'full' ? 1 : k === 'off' ? 0 : 0.5;
}

export function limitLabel(value: number, unit: string): string {
  return value === 0 ? 'OFF' : `${value} ${unit}`;
}

/** Steps the frag or time limit; never leaves both at 0 (the other one falls back to a default). */
export function stepLimits(c: Pick<MatchConfig, 'fragLimit' | 'timeLimitMin'>, which: 'frag' | 'time', dir: 1 | -1): { fragLimit: number; timeLimitMin: number } {
  let fragLimit = c.fragLimit;
  let timeLimitMin = c.timeLimitMin;
  if (which === 'frag') fragLimit = stepOption(FRAG_LIMIT_OPTIONS, c.fragLimit as (typeof FRAG_LIMIT_OPTIONS)[number], dir);
  else timeLimitMin = stepOption(TIME_LIMIT_OPTIONS, c.timeLimitMin as (typeof TIME_LIMIT_OPTIONS)[number], dir);
  if (fragLimit === 0 && timeLimitMin === 0) {
    if (which === 'frag') timeLimitMin = DEFAULT_MATCH.timeLimitMin;
    else fragLimit = DEFAULT_MATCH.fragLimit;
  }
  return { fragLimit, timeLimitMin };
}

/** Applies one stepper click to the match setup. Rows that belong to Settings return the config unchanged. */
export function stepMatchRow(c: MatchConfig, row: MenuRowKey, dir: 1 | -1, debug: boolean): MatchConfig {
  switch (row) {
    case 'bots': return { ...c, botCount: stepClamped(c.botCount, dir, debug ? 0 : 1, MAX_BOTS) };
    case 'difficulty': return { ...c, difficulty: stepOption(DIFFICULTY_IDS, c.difficulty, dir) };
    case 'frag':
    case 'time': return { ...c, ...stepLimits(c, row, dir) };
    case 'speed': return { ...c, moveSpeed: stepOption(MOVE_SPEED_IDS, c.moveSpeed, dir) };
    default: return c;
  }
}

/** Applies one stepper click to the comfort options shown on the main menu. Other rows return the settings unchanged. */
export function stepSettingsRow(s: Settings, row: MenuRowKey, dir: 1 | -1): Settings {
  switch (row) {
    case 'knockback': return validateSettings({ ...s, knockback: stepOption(KNOCKBACK_ORDER, s.knockback, dir) });
    case 'turn': return validateSettings({ ...s, turnMode: s.turnMode === 'snap' ? 'smooth' : 'snap' });
    case 'vignette': return validateSettings({ ...s, vignette: stepOption(VIGNETTE_ORDER, s.vignette, dir) });
    default: return s;
  }
}

/** The config handed to `onStart`: validated, knockback scale from Settings, practice dummies on proto in debug. */
export function buildStartConfig(c: MatchConfig, s: Settings, seed: number, debug: boolean): MatchConfig {
  return validateMatchConfig({
    ...c,
    seed,
    playerKnockbackScale: knockbackScale(s.knockback),
    spectate: false,
    dummies: debug && c.mapId === 'proto' ? 2 : 0,
  });
}

/**
 * Word-wraps `text` into at most `maxLines` lines that fit `maxW` (`measure` = text width in px). Text that does not fit
 * is shortened at clause boundaries (the last comma / " and " that leaves a fitting remainder, ended with a full stop),
 * and as a last resort cut with an ellipsis, so a map card never shows a half sentence cut by the card edge.
 */
export function blurbLines(measure: (s: string) => number, text: string, maxW: number, maxLines: number): string[] {
  const wrap = (t: string): { lines: string[]; rest: boolean } => {
    const lines: string[] = [];
    let cur = '';
    const words = t.split(' ');
    for (let i = 0; i < words.length; i++) {
      const w = words[i]!;
      const next = cur === '' ? w : `${cur} ${w}`;
      if (cur !== '' && measure(next) > maxW) {
        lines.push(cur);
        if (lines.length === maxLines) return { lines, rest: true };
        cur = w;
      } else {
        cur = next;
      }
    }
    if (cur !== '') lines.push(cur);
    return { lines, rest: false };
  };
  const full = wrap(text);
  if (!full.rest) return full.lines;
  // clause boundaries, latest first
  const cuts: number[] = [];
  for (let i = text.length - 1; i > 0; i--) {
    if (text[i] === ',' || (text[i] === ' ' && text.startsWith('and ', i + 1))) cuts.push(i);
  }
  for (const c of cuts) {
    const t = `${text.slice(0, c).replace(/[,\s]+$/, '')}.`;
    const r = wrap(t);
    if (!r.rest) return r.lines;
  }
  // last resort: ellipsis on the final line
  const lines = full.lines.slice();
  let last = lines[lines.length - 1] ?? '';
  while (last.length > 1 && measure(`${last}...`) > maxW) last = last.slice(0, -1).trimEnd();
  lines[lines.length - 1] = `${last}...`;
  return lines;
}

/** One line for cards too narrow for a whole clause of the description. */
const CARD_TAGLINES: Record<MapId, string> = {
  proto: 'Greybox test arena.',
  foundry: 'Slag pit and bridge.',
  reactor: 'Coolant and a core.',
  spire: 'Islands in the void.',
  temple: 'Twelve updrafts.',
  district: 'Neon and wet roofs.',
  archive: 'Stacks under the sea.',
  caravan: 'A wreck at sunset.',
};

/** Lines of one arena card: the description, shortened at a clause, or the tagline where that would cut a clause. */
export function cardBlurb(measure: (s: string) => number, mapId: MapId, maxW: number): string[] {
  const lines = blurbLines(measure, MAPS[mapId].description, maxW, CARD_BLURB_LINES);
  return lines.at(-1)!.endsWith('...') ? blurbLines(measure, CARD_TAGLINES[mapId], maxW, CARD_BLURB_LINES) : lines;
}

/**
 * Arena cards stand in two rows of three: thumbnail on the left, beside it name, bot count and one line of text.
 * More than six arenas (`?debug=1`) turn over with a button in the title row, so every card keeps its size.
 */
export const CARD_COLUMNS = 3;
export const CARDS_PER_PAGE = CARD_COLUMNS * 2;
export const CARD_THUMB = 68;
export const CARD_PAD = 8;
export const CARD_TEXT_X = CARD_PAD + CARD_THUMB + 8;
export const CARD_BLURB_PX = 20;
export const CARD_BLURB_Y = 73;
export const CARD_BLURB_LINES = 1;

export interface CardRect extends Widget { mapId: MapId }
export interface RowRect { key: MenuRowKey; rect: Widget }
/** `cards` holds the arenas of the shown page only; `page` is null while one page is enough. */
export interface MainMenuLayout { widgets: Widget[]; cards: CardRect[]; rows: RowRect[]; start: Widget; settings: Widget; page: Widget | null; pages: number }

export const MAIN_MENU_W = 1024;
export const MAIN_MENU_H = 768;

const ROW_KEYS: readonly (readonly [MenuRowKey, MenuRowKey])[] = [['bots', 'difficulty'], ['frag', 'time'], ['speed', 'knockback'], ['turn', 'vignette']];

/** Arenas in menu order. The greybox comes last, so the first page is the same with and without `?debug=1`. */
export function menuMaps(debug: boolean): readonly MapId[] {
  return debug ? [...MENU_MAPS, 'proto'] : MENU_MAPS;
}

/** Widget rectangles in canvas px (every hit area ≥ 64 px). Stepper rows register the whole row, then its `:dec` / `:inc` arrows. */
export function mainMenuLayout(debug: boolean, page = 0): MainMenuLayout {
  const all = menuMaps(debug), pages = Math.ceil(all.length / CARDS_PER_PAGE);
  const maps = all.slice(page * CARDS_PER_PAGE, (page + 1) * CARDS_PER_PAGE);
  const gap = 6, ch = 96;
  const cw = (MAIN_MENU_W - 48 - gap * (CARD_COLUMNS - 1)) / CARD_COLUMNS;
  const widgets: Widget[] = [];
  const cards: CardRect[] = maps.map((mapId, i) => ({
    id: `map:${mapId}`, mapId, x: 24 + (i % CARD_COLUMNS) * (cw + gap), y: 92 + Math.floor(i / CARD_COLUMNS) * (ch + gap), w: cw, h: ch,
  }));
  widgets.push(...cards);
  const turn: Widget | null = pages > 1 ? { id: 'page', x: 870, y: 18, w: 130, h: 64 } : null;
  if (turn !== null) widgets.push(turn);
  const rows: RowRect[] = [];
  const colW = 480;
  for (let r = 0; r < ROW_KEYS.length; r++) {
    for (let c = 0; c < 2; c++) {
      const key = ROW_KEYS[r]![c]!;
      const rect: Widget = { id: key, x: 24 + c * (colW + 16), y: 300 + r * 92, w: colW, h: 84 };
      rows.push({ key, rect });
      const { left, right } = stepperHalves(rect);
      widgets.push(rect, left, right);
    }
  }
  const start: Widget = { id: 'start', x: 24, y: 676, w: 600, h: 80 };
  const settings: Widget = { id: 'settings', x: 640, y: 676, w: 360, h: 80 };
  widgets.push(start, settings);
  return { widgets, cards, rows, start, settings, page: turn, pages };
}

// ---------------------------------------------------------------------------------------------------------------

export class MainMenu extends MenuPanel {
  private config: MatchConfig;
  private settings: Settings;
  private readonly debug: boolean;
  private layout: MainMenuLayout;
  private page = 0;
  private readonly makeSeed: () => number;

  constructor(
    private readonly cb: MainMenuCallbacks,
    config: MatchConfig = DEFAULT_MATCH,
    settings: Settings = DEFAULT_SETTINGS,
    opts: MainMenuOptions = {},
  ) {
    super({ widthPx: MAIN_MENU_W, heightPx: MAIN_MENU_H, widthM: 1.6 });
    this.mesh.name = 'ui.mainMenu';
    this.debug = opts.debug ?? false;
    this.makeSeed = opts.makeSeed ?? ((): number => Math.floor(Math.random() * 0xffffffff));
    this.layout = mainMenuLayout(this.debug);
    this.widgets = this.layout.widgets;
    this.config = this.sanitize(config);
    this.settings = settings;
    this.showPageOf(this.config.mapId);
  }

  private showPageOf(id: MapId): void {
    this.turnTo(Math.max(0, Math.floor(menuMaps(this.debug).indexOf(id) / CARDS_PER_PAGE)));
  }

  private turnTo(page: number): void {
    this.page = page;
    this.layout = mainMenuLayout(this.debug, page);
    this.widgets = this.layout.widgets;
    this.markDirty();
  }

  getConfig(): MatchConfig {
    return this.config;
  }

  setConfig(c: MatchConfig): void {
    this.config = this.sanitize(c);
    this.showPageOf(this.config.mapId);
  }

  setSettings(s: Settings): void {
    this.settings = s;
    this.markDirty();
  }

  private sanitize(c: MatchConfig): MatchConfig {
    const v = validateMatchConfig(c);
    if (!this.debug) {
      if (v.mapId === 'proto') v.mapId = MENU_MAPS[0]!;
      v.botCount = Math.max(1, v.botCount);
    }
    return v;
  }

  onClick(widget: string): void {
    if (widget.startsWith('map:')) {
      this.config = { ...this.config, mapId: widget.slice(4) as MapId };
      this.changed();
      return;
    }
    if (widget === 'start') {
      this.cb.onStart(buildStartConfig(this.config, this.settings, this.makeSeed(), this.debug));
      return;
    }
    if (widget === 'page') {
      this.turnTo((this.page + 1) % this.layout.pages);
      return;
    }
    if (widget === 'settings') {
      this.cb.onSettings();
      return;
    }
    const sep = widget.indexOf(':');
    const key = (sep < 0 ? widget : widget.slice(0, sep)) as MenuRowKey;
    const dir: 1 | -1 = widget.endsWith(':dec') ? -1 : 1;
    const nextConfig = stepMatchRow(this.config, key, dir, this.debug);
    if (nextConfig !== this.config) {
      this.config = nextConfig;
      this.changed();
      return;
    }
    const nextSettings = stepSettingsRow(this.settings, key, dir);
    if (nextSettings !== this.settings) {
      this.settings = nextSettings;
      this.markDirty();
      this.cb.onSettingsChanged(nextSettings);
    }
  }

  private changed(): void {
    this.markDirty();
    this.cb.onConfigChanged?.(this.config);
  }

  private rowText(key: MenuRowKey): { label: string; value: string } {
    const c = this.config;
    const s = this.settings;
    switch (key) {
      case 'bots': return { label: 'Bots', value: String(c.botCount) };
      case 'difficulty': return { label: 'Difficulty', value: DIFFICULTY_LABEL[c.difficulty] };
      case 'frag': return { label: 'Frag limit', value: limitLabel(c.fragLimit, 'frags') };
      case 'time': return { label: 'Time limit', value: limitLabel(c.timeLimitMin, 'min') };
      case 'speed': return { label: 'Move speed', value: MOVE_SPEED_LABEL[c.moveSpeed] };
      case 'knockback': return { label: 'Knockback', value: KNOCKBACK_LABEL[s.knockback] };
      case 'turn': return { label: 'Turning', value: s.turnMode === 'snap' ? `Snap ${s.snapAngleDeg}\u00b0` : 'Smooth' };
      case 'vignette': return { label: 'Comfort vignette', value: VIGNETTE_LABEL[s.vignette] };
    }
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    this.drawHeader(ctx);
    for (const card of this.layout.cards) this.drawCard(ctx, card);
    for (const { key, rect } of this.layout.rows) {
      const t = this.rowText(key);
      this.drawChoice(ctx, rect, t.label, t.value, this.stateOf(key));
    }
    this.drawAction(ctx, this.layout.start, 'START MATCH', this.stateOf('start'), true);
    this.drawAction(ctx, this.layout.settings, 'SETTINGS', this.stateOf('settings'));
  }

  private drawCard(ctx: CanvasRenderingContext2D, card: CardRect): void {
    const map = MAPS[card.mapId];
    const selected = this.config.mapId === card.mapId;
    const state = this.stateOf(card.id);
    const accent = hexCss(THEMES[map.theme].accent);
    ctx.fillStyle = state === 'press' ? UI_COLORS.hover : state === 'hover' ? UI_COLORS.hover : selected ? UI_COLORS.panelLight : UI_COLORS.panel;
    roundRect(ctx, card.x, card.y, card.w, card.h, 16);
    ctx.fill();
    ctx.lineWidth = selected ? 8 : state === 'hover' ? 5 : 3;
    ctx.strokeStyle = selected ? accent : state === 'hover' ? UI_COLORS.border : UI_COLORS.disabled;
    ctx.stroke();

    const ty = card.y + (card.h - CARD_THUMB) / 2;
    ctx.drawImage(getMinimapCanvas(map, 160), card.x + CARD_PAD, ty, CARD_THUMB, CARD_THUMB);
    ctx.lineWidth = 2;
    ctx.strokeStyle = selected ? accent : UI_COLORS.disabled;
    ctx.strokeRect(card.x + CARD_PAD, ty, CARD_THUMB, CARD_THUMB);

    const x = card.x + CARD_TEXT_X, w = card.w - CARD_TEXT_X - CARD_PAD;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = UI_COLORS.text;
    ctx.font = font(this.fit(ctx, map.name, w, 30));
    ctx.fillText(map.name, x, card.y + 21);
    ctx.fillStyle = selected ? accent : UI_COLORS.textDim;
    ctx.font = font(24);
    ctx.fillText(`${map.recommendedBots[0]}-${map.recommendedBots[1]} bots`, x, card.y + 48);
    ctx.fillStyle = UI_COLORS.textDim;
    ctx.font = font(CARD_BLURB_PX, false);
    for (const line of cardBlurb((t) => ctx.measureText(t).width, card.mapId, w)) ctx.fillText(line, x, card.y + CARD_BLURB_Y);
  }

  /** Title on the left, beside it more about the selected arena, and the button that turns the page if there is one. */
  private drawHeader(ctx: CanvasRenderingContext2D): void {
    this.drawFrame(ctx, '');
    const { page, pages } = this.layout;
    ctx.textAlign = 'left';
    ctx.fillStyle = UI_COLORS.text;
    ctx.font = font(this.fit(ctx, GAME_TITLE, 400, 58));
    ctx.fillText(GAME_TITLE, 28, 48);
    const x = 40 + ctx.measureText(GAME_TITLE).width + 16, right = page === null ? MAIN_MENU_W - 28 : page.x - 16;
    ctx.fillStyle = UI_COLORS.textDim;
    ctx.font = font(22, false);
    const lines = blurbLines((t) => ctx.measureText(t).width, MAPS[this.config.mapId].description, right - x, 2);
    lines.forEach((line, i) => ctx.fillText(line, x, 50 + (i - (lines.length - 1) / 2) * 27));
    if (page !== null) this.drawAction(ctx, page, `${this.page + 1}/${pages}  >`, this.stateOf('page'));
  }
}
