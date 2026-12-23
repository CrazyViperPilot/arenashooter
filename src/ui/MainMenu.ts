// Main menu / match setup (ARCHITECTURE §6.7, TASKS T3.6): arena cards with top-down thumbnails, bots, difficulty, limits,
// move speed, knockback and the two quickest comfort options, plus Start and Settings. Emits typed callbacks only.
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
    case 'bots': return { ...c, botCount: stepClamped(c.botCount, dir, debug ? 0 : 1, 7) };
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

/** Card text for cards too narrow for any whole clause of the description (four arenas, five with the test arena). */
const CARD_TAGLINES: Record<MapId, string> = {
  proto: 'Greybox test arena.',
  foundry: 'Slag pit under a high bridge.',
  reactor: 'Coolant trench around a glowing core.',
  spire: 'Islands and a spire over the void.',
  temple: 'Wind temple with twelve updrafts.',
  district: 'Neon streets, rooms and roofs.',
};

/** Lines of one arena card: the description, shortened at a clause, or the tagline where that would cut a clause. */
export function cardBlurb(measure: (s: string) => number, mapId: MapId, maxW: number): string[] {
  const lines = blurbLines(measure, MAPS[mapId].description, maxW, CARD_BLURB_LINES);
  return lines.at(-1)!.endsWith('...') ? blurbLines(measure, CARD_TAGLINES[mapId], maxW, CARD_BLURB_LINES) : lines;
}

export const CARD_BLURB_PX = 20;
export const CARD_BLURB_STEP = 24;
export const CARD_BLURB_LINES = 3;
/** Arena card from top to bottom: name over the full width, thumbnail with the bot count beside it, blurb. */
export const CARD_THUMB_Y = 46;
export const CARD_THUMB = 66;

export interface CardRect extends Widget { mapId: MapId }
export interface RowRect { key: MenuRowKey; rect: Widget }
export interface MainMenuLayout { widgets: Widget[]; cards: CardRect[]; rows: RowRect[]; start: Widget; settings: Widget }

export const MAIN_MENU_W = 1024;
export const MAIN_MENU_H = 768;

const ROW_KEYS: readonly (readonly [MenuRowKey, MenuRowKey])[] = [['bots', 'difficulty'], ['frag', 'time'], ['speed', 'knockback'], ['turn', 'vignette']];

/** Widget rectangles in canvas px (every hit area ≥ 64 px). Stepper rows register the whole row, then its `:dec` / `:inc` arrows. */
export function mainMenuLayout(debug: boolean): MainMenuLayout {
  const maps: readonly MapId[] = debug ? ['proto', ...MENU_MAPS] : MENU_MAPS;
  const n = maps.length;
  const gap = n > 3 ? 16 : 20;
  const cw = (MAIN_MENU_W - 48 - gap * (n - 1)) / n;
  const widgets: Widget[] = [];
  const cards: CardRect[] = maps.map((mapId, i) => ({ id: `map:${mapId}`, mapId, x: 24 + i * (cw + gap), y: 92, w: cw, h: 196 }));
  widgets.push(...cards);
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
  return { widgets, cards, rows, start, settings };
}

// ---------------------------------------------------------------------------------------------------------------

export class MainMenu extends MenuPanel {
  private config: MatchConfig;
  private settings: Settings;
  private readonly debug: boolean;
  private readonly layout: MainMenuLayout;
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
  }

  getConfig(): MatchConfig {
    return this.config;
  }

  setConfig(c: MatchConfig): void {
    this.config = this.sanitize(c);
    this.markDirty();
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
    this.drawFrame(ctx, GAME_TITLE, 60);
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

    ctx.drawImage(getMinimapCanvas(map, 160), card.x + 14, card.y + CARD_THUMB_Y, CARD_THUMB, CARD_THUMB);
    ctx.lineWidth = 2;
    ctx.strokeStyle = selected ? accent : UI_COLORS.disabled;
    ctx.strokeRect(card.x + 14, card.y + CARD_THUMB_Y, CARD_THUMB, CARD_THUMB);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = UI_COLORS.text;
    ctx.font = font(this.fit(ctx, map.name, card.w - 28, 30));
    ctx.fillText(map.name, card.x + 14, card.y + 27);
    const tx = card.x + 14 + CARD_THUMB + 14;
    ctx.fillStyle = selected ? accent : UI_COLORS.textDim;
    ctx.font = font(30);
    ctx.fillText(`${map.recommendedBots[0]}-${map.recommendedBots[1]}`, tx, card.y + CARD_THUMB_Y + 20);
    ctx.font = font(22, false);
    ctx.fillText('bots', tx, card.y + CARD_THUMB_Y + 48);
    ctx.fillStyle = UI_COLORS.textDim;
    ctx.font = font(CARD_BLURB_PX, false);
    const lines = cardBlurb((t) => ctx.measureText(t).width, card.mapId, card.w - 28);
    for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i]!, card.x + 14, card.y + CARD_THUMB_Y + CARD_THUMB + 18 + i * CARD_BLURB_STEP);
  }
}
