// Home screen of the menus (docs/menu-lobby): a slanted column of blades on the left (start, arena, rules, settings, leave),
// the chosen arena on the right. The middle stays open, so the lobby with its arena viewport is part of the picture.
// Owns the match setup shared with ArenaSelect and MatchRules. Emits typed callbacks only.
import { DEFAULT_MATCH, validateMatchConfig, type MatchConfig } from '../config/match';
import { DEFAULT_SETTINGS, type Settings } from '../config/settings';
import type { MapId } from '../core/types';
import { t, tr } from '../i18n/i18n';
import { MAPS, MENU_MAPS } from '../maps/registry';
import { ArenaSelect } from './ArenaSelect';
import { MatchRules } from './MatchRules';
import { buildStartConfig, limitsText, opponentsText, type MatchDraft } from './MatchSetup';
import type { PanelSurface } from './Panel';
import { arenaFacts, ARENA_COLOR } from './menu/arenaInfo';
import { drawEmblem, drawWordmark } from './menu/brand';
import { body, button, caption, fact, label, MENU, MENU_COLORS, MenuScreen } from './menu/kit';
import { drawLanguages, languageOf, languageWidgets } from './menu/languages';
import type { ArenaPreviews } from './menu/previews';
import { blade } from './hud/shapes';
import { LEAN, rgba } from './hud/tokens';
import { drawText } from './hud/type';
import type { UiScreen } from './UiManager';
import type { Widget } from './widgets';

export interface MainMenuCallbacks {
  /** Start pressed. The config is already validated and includes the knockback scale and a fresh seed. */
  onStart(config: MatchConfig): void;
  /** Open the settings screen (the caller pushes it on the UiManager). */
  onSettings(): void;
  /** Open one of the match setup screens / close it again. */
  onOpen(screen: UiScreen): void;
  onClose(): void;
  /** Leave VR, or back to the title screen on a monitor. */
  onExit(): void;
  /** A setting on the rules screen changed (persist it and apply it like any settings change). */
  onSettingsChanged(settings: Settings): void;
  /** Optional: the match setup changed (persist as the last match). */
  onConfigChanged?(config: MatchConfig): void;
}

export interface MainMenuOptions {
  /** `?debug=1`: greybox arena, 0 bots, 2 dummies on it. */
  debug?: boolean;
  /** Seed per started match (default: random). */
  makeSeed?: () => number;
  surface?: PanelSurface;
  previews?: ArenaPreviews;
}

/** Right edge of the blade column at height y; everything in it follows this slant. */
const columnEdge = (y: number): number => 520 + LEAN * (MENU.h - y);
const BUTTONS = [['start', 188, 132], ['arena', 340, 96], ['rules', 448, 96], ['settings', 556, 96], ['exit', 704, 76]] as const;
const BUTTON_W = 470;
const INFO = { x: 800, y: 604, h: 272 } as const;
/** Plate of the language switch in the free corner above the arena. */
const LANGS = { x: 792, y: 20, h: 104 } as const;

export function mainMenuLayout(): Widget[] {
  return [
    ...BUTTONS.map(([id, y, h]) => ({ id, x: Math.round(columnEdge(y + h) - 34 - BUTTON_W), y, w: BUTTON_W + Math.round(LEAN * h), h })),
    ...languageWidgets('name', MENU.w - 24, LANGS.y + 16),
  ];
}

export class MainMenu extends MenuScreen implements MatchDraft {
  config: MatchConfig;
  settings: Settings;
  readonly debug: boolean;
  readonly arenas: ArenaSelect;
  readonly rules: MatchRules;
  readonly focusStart = 'start';
  private readonly makeSeed: () => number;
  private vr = false;

  constructor(
    private readonly cb: MainMenuCallbacks,
    config: MatchConfig = DEFAULT_MATCH,
    settings: Settings = DEFAULT_SETTINGS,
    opts: MainMenuOptions = {},
  ) {
    super({ name: 'ui.mainMenu', surface: opts.surface });
    this.debug = opts.debug ?? false;
    this.makeSeed = opts.makeSeed ?? ((): number => Math.floor(Math.random() * 0xffffffff));
    this.widgets = mainMenuLayout();
    this.config = this.sanitize(config);
    this.settings = settings;
    this.arenas = new ArenaSelect(this, opts.previews ?? null, opts.surface);
    this.rules = new MatchRules(this, opts.surface);
  }

  getConfig(): MatchConfig {
    return this.config;
  }

  setConfig(c: MatchConfig): void {
    this.config = this.sanitize(c);
    this.redraw();
  }

  setSettings(s: Settings): void {
    this.settings = s;
    this.redraw();
  }

  /** The last button leaves VR or returns to the title screen, depending on where the menu is shown. */
  setVr(vr: boolean): void {
    if (vr === this.vr) return;
    this.vr = vr;
    this.markDirty();
  }

  /** Something the screens show has changed (an arena image arrived). */
  redraw(): void {
    this.markDirty();
    this.arenas.markDirty();
    this.rules.markDirty();
  }

  private sanitize(c: MatchConfig): MatchConfig {
    const v = validateMatchConfig(c);
    if (!this.debug) {
      if (v.mapId === 'proto') v.mapId = MENU_MAPS[0]!;
      v.botCount = Math.max(1, v.botCount);
    }
    return v;
  }

  change(config: MatchConfig, settings: Settings): void {
    const c = config !== this.config, s = settings !== this.settings;
    this.config = config;
    this.settings = settings;
    if (c || s) this.redraw();
    if (c) this.cb.onConfigChanged?.(config);
    if (s) this.cb.onSettingsChanged(settings);
  }

  start(): void {
    this.cb.onStart(buildStartConfig(this.config, this.settings, this.makeSeed(), this.debug));
  }

  close(): void {
    this.cb.onClose();
  }

  onClick(widget: string): void {
    const language = languageOf(widget);
    if (language !== null) this.onLanguage(language);
    else if (widget === 'start') this.start();
    else if (widget === 'arena') this.cb.onOpen(this.arenas);
    else if (widget === 'rules') this.cb.onOpen(this.rules);
    else if (widget === 'settings') this.cb.onSettings();
    else if (widget === 'exit') this.cb.onExit();
  }

  /** Only the column and the two plates on the right catch the pointer; the view between them is open. */
  override catches(px: number, py: number): boolean {
    return px <= columnEdge(py) || (py >= INFO.y && py <= INFO.y + INFO.h && px >= INFO.x) || (py >= LANGS.y && py <= LANGS.y + LANGS.h && px >= LANGS.x);
  }

  override dispose(): void {
    super.dispose();
    this.arenas.dispose();
    this.rules.dispose();
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    const C = MENU_COLORS, H = MENU.h, map = MAPS[this.config.mapId];
    // column
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(columnEdge(0), 0);
    ctx.lineTo(columnEdge(H), H);
    ctx.lineTo(48, H);
    ctx.lineTo(0, H - 48);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, rgba(C.plate, 0.95));
    g.addColorStop(1, rgba(C.plate, 0.9));
    ctx.fillStyle = g;
    ctx.fill();
    blade(ctx, columnEdge(H) - 10, 0, 6, H, rgba(C.self, 0.9));
    blade(ctx, columnEdge(H) + 8, 0, 3, H, rgba(C.self, 0.35));

    drawEmblem(ctx, 40, 36, 84);
    drawWordmark(ctx, 144, 92, 46);
    drawText(ctx, t('DEATHMATCH AGAINST BOTS'), 146, 121, 15, C.inkDim, { weight: 0.15, track: 0.3 });

    const at = (id: string): Widget => this.widget(id);
    button(ctx, at('start'), { label: t('START MATCH'), icon: 'play', kind: 'primary', size: 40, sub: opponentsText(this.config) }, this.look('start'));
    button(ctx, at('arena'), { label: t('ARENA'), icon: 'arena', sub: map.name }, this.look('arena'));
    button(ctx, at('rules'), { label: t('MATCH RULES'), icon: 'rules', sub: limitsText(this.config) }, this.look('rules'));
    button(ctx, at('settings'), { label: t('SETTINGS'), icon: 'settings', sub: t('Graphics, sound, comfort') }, this.look('settings'));
    button(ctx, at('exit'), { label: t(this.vr ? 'LEAVE VR' : 'TITLE SCREEN'), icon: 'exit', kind: 'quiet', size: 24 }, this.look('exit'));
    body(ctx, t(this.vr ? 'Point and pull the trigger.' : 'Mouse, or arrow keys and Enter.'), 60, 856, 15, 430);

    this.drawArena(ctx, this.config.mapId);
    ctx.beginPath();
    ctx.moveTo(LANGS.x + LEAN * LANGS.h, LANGS.y);
    ctx.lineTo(MENU.w, LANGS.y);
    ctx.lineTo(MENU.w, LANGS.y + LANGS.h);
    ctx.lineTo(LANGS.x, LANGS.y + LANGS.h);
    ctx.closePath();
    ctx.fillStyle = rgba(C.plate, 0.92);
    ctx.fill();
    drawLanguages(ctx, this.widgets, 'name', (id) => this.look(id));
  }

  private drawArena(ctx: CanvasRenderingContext2D, id: MapId): void {
    const C = MENU_COLORS, { x, y, h } = INFO, W = MENU.w, s = LEAN * h, facts = arenaFacts(id);
    ctx.beginPath();
    ctx.moveTo(x + s, y);
    ctx.lineTo(W - 44, y);
    ctx.lineTo(W, y + 44);
    ctx.lineTo(W, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    ctx.fillStyle = rgba(C.plate, 0.92);
    ctx.fill();
    blade(ctx, x, y, 10, h, ARENA_COLOR[id]);
    const tx = x + s + 26, room = W - 30 - tx;
    caption(ctx, t('SELECTED ARENA'), tx, y + 40);
    label(ctx, MAPS[id].name, tx - 10, y + 96, 40, room - 20, C.ink, { weight: 0.19 });
    body(ctx, tr(MAPS[id].description), tx - 22, y + 134, 17, room + 16, C.inkDim, 3);
    let fx = tx - 48;
    const fy = y + h - 22;
    fx += fact(ctx, 'bots', facts.bots, t('BOTS'), fx, fy) + 30;
    fx += fact(ctx, 'size', facts.size, t('M'), fx, fy) + 30;
    fact(ctx, 'pads', String(facts.pads), t('JUMP PADS'), fx, fy);
  }
}
