// Home screen of the menus (docs/menu-lobby): a slanted column of blades on the left (the four modes, start, arena, rules, records, settings, leave),
// the chosen arena on the right. The middle stays open, so the lobby with its arena viewport is part of the picture.
// Owns the match setup shared with ArenaSelect, ChapterSelect and MatchRules. Emits typed callbacks only.
import { chapterDef, LAST_CHAPTER } from '../config/campaign';
import { chapterReached, chaptersDone, type CampaignBook } from '../config/campaignRecords';
import { CLIMB_MAP } from '../config/climb';
import { DEFAULT_MATCH, validateMatchConfig, type MatchConfig } from '../config/match';
import { DEFAULT_SETTINGS, type Settings } from '../config/settings';
import { totalWins, type RecordBook } from '../config/records';
import { climbRecordOf, type ClimbBook } from '../config/climbRecords';
import { MODE_IDS, type ModeId } from '../config/survival';
import { survivalRecordOf, type SurvivalBook } from '../config/survivalRecords';
import type { MapId } from '../core/types';
import { t, tr, type MessageKey } from '../i18n/i18n';
import { chapterStory } from '../i18n/story';
import { MAPS, MENU_MAPS } from '../maps/registry';
import { ArenaSelect } from './ArenaSelect';
import { Briefing } from './Briefing';
import { ChapterSelect } from './ChapterSelect';
import { MatchRules } from './MatchRules';
import { buildStartConfig, CLOCK_LABEL, ENEMIES_LABEL, MODE_TITLE, MOVE_SPEED_LABEL, startText, opponentsText, rulesText, type MatchDraft } from './MatchSetup';
import type { PanelSurface } from './Panel';
import { RecordsScreen } from './RecordsScreen';
import { ARENA_COLOR, factList } from './menu/arenaInfo';
import { drawEmblem, drawWordmark } from './menu/brand';
import { chapterText, chapterTitle, CORE_INK } from './menu/chapters';
import { body, button, caption, fact, label, MENU, MENU_COLORS, MenuScreen, option } from './menu/kit';
import { drawLanguages, languageOf, languageWidgets } from './menu/languages';
import type { ArenaPreviews } from './menu/previews';
import { blade } from './hud/shapes';
import { LEAN, rgba } from './hud/tokens';
import { drawText } from './hud/type';
import { formatTime } from './theme';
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
  /** Progress of the campaign: without it only the first chapter is open. */
  campaign?: CampaignBook;
}

/** Right edge of the blade column at height y; everything in it follows this slant. */
const columnEdge = (y: number): number => 520 + LEAN * (MENU.h - y);
const BUTTONS = [['start', 290, 104], ['arena', 404, 78], ['rules', 490, 78], ['records', 576, 78], ['settings', 662, 78], ['exit', 752, 68]] as const;
/** Two by two. */
const MODES = { x: 40, y: 146, h: 66, gap: 2, columns: 2 } as const;
const BUTTON_W = 470;
const INFO = { x: 800, y: 604, h: 272 } as const;
/** Plate of the language switch in the free corner above the arena. */
const LANGS = { x: 792, y: 20, h: 104 } as const;

const SUBTITLE: Readonly<Record<ModeId, MessageKey>> = {
  deathmatch: 'DEATHMATCH AGAINST BOTS', survival: 'SURVIVAL AGAINST BOTS', climb: 'A CLIMB AGAINST THE CLOCK', campaign: 'EIGHT CHAPTERS TO THE CORE',
};

/**
 * The mode stands on top, everything below follows it. The climb has a place of its own: its clock stands where the arena is chosen.
 * In the campaign the chapters stand there.
 */
export function mainMenuLayout(mode: ModeId = 'deathmatch'): Widget[] {
  const { x: mx, y: my, h: mh, gap, columns } = MODES, room = Math.round(columnEdge(my + mh * 2 + gap) - 34 + LEAN * mh) - mx, mw = Math.floor((room - gap * (columns - 1)) / columns);
  const place = mode === 'climb' ? 'clock' : mode === 'campaign' ? 'chapters' : 'arena';
  return [
    ...MODE_IDS.map((id, i) => ({ id: `mode:${id}`, x: mx + (i % columns) * (mw + gap), y: my + Math.floor(i / columns) * (mh + gap), w: mw, h: mh })),
    ...BUTTONS.map(([id, y, h]) => ({ id: id === 'arena' ? place : id, x: Math.round(columnEdge(y + h) - 34 - BUTTON_W), y, w: BUTTON_W + Math.round(LEAN * h), h })),
    ...languageWidgets('name', MENU.w - 24, LANGS.y + 16),
  ];
}

export class MainMenu extends MenuScreen implements MatchDraft {
  config: MatchConfig;
  settings: Settings;
  readonly debug: boolean;
  readonly arenas: ArenaSelect;
  readonly chapters: ChapterSelect;
  readonly briefing: Briefing;
  readonly rules: MatchRules;
  readonly records: RecordsScreen;
  readonly focusStart = 'start';
  private readonly makeSeed: () => number;
  private vr = false;
  private wins = 0;
  private runs: SurvivalBook = {};
  private climbs: ClimbBook = {};
  private campaign: CampaignBook = {};
  /** Arena to go back to from the climb and the campaign. */
  private arena: MapId = DEFAULT_MATCH.mapId;
  private laidOut: ModeId | null = null;

  constructor(
    private readonly cb: MainMenuCallbacks,
    config: MatchConfig = DEFAULT_MATCH,
    settings: Settings = DEFAULT_SETTINGS,
    opts: MainMenuOptions = {},
  ) {
    super({ name: 'ui.mainMenu', surface: opts.surface });
    this.debug = opts.debug ?? false;
    this.makeSeed = opts.makeSeed ?? ((): number => Math.floor(Math.random() * 0xffffffff));
    this.campaign = opts.campaign ?? {};
    this.widgets = mainMenuLayout(config.mode);
    this.config = this.sanitize(config);
    this.keepArena();
    this.settings = settings;
    this.arenas = new ArenaSelect(this, opts.previews ?? null, opts.surface);
    this.chapters = new ChapterSelect(this, opts.previews ?? null, opts.surface);
    this.briefing = new Briefing(this, opts.previews ?? null, opts.surface);
    this.briefing.onStart = (): void => this.launch();
    this.rules = new MatchRules(this, opts.surface);
    this.records = new RecordsScreen(opts.surface);
    this.records.onClose = (): void => this.close();
    this.setCampaign(this.campaign);
  }

  getConfig(): MatchConfig {
    return this.config;
  }

  setConfig(c: MatchConfig): void {
    this.config = this.sanitize(c);
    this.keepArena();
    this.redraw();
  }

  private keepArena(): void {
    const { mode, mapId } = this.config;
    if (mode !== 'climb' && mode !== 'campaign') this.arena = mapId;
    if (mode !== this.laidOut) this.widgets = mainMenuLayout(mode);
    this.laidOut = mode;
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
    this.chapters.markDirty();
    this.briefing.markDirty();
    this.rules.markDirty();
    this.records.markDirty();
  }

  setRecords(book: RecordBook): void {
    this.wins = totalWins(book);
    this.records.setBook(book);
    this.markDirty();
  }

  setRuns(runs: SurvivalBook): void {
    this.runs = runs;
    this.records.setRuns(runs);
    this.markDirty();
  }

  setClimbs(climbs: ClimbBook): void {
    this.climbs = climbs;
    this.records.setClimbs(climbs);
    this.markDirty();
  }

  /** Progress of the campaign: opens the chapters up to the first unfinished one. */
  setCampaign(book: CampaignBook): void {
    this.campaign = book;
    this.chapters.setBook(book, this.reached);
    this.records.setCampaign(book);
    this.config = this.sanitize(this.config);
    this.markDirty();
  }

  /** Furthest chapter that may be started. */
  private get reached(): number {
    return this.debug ? LAST_CHAPTER : chapterReached(this.campaign);
  }

  private sanitize(c: MatchConfig): MatchConfig {
    const v = validateMatchConfig(c);
    if (!this.debug) {
      if (v.mapId === 'proto') v.mapId = MENU_MAPS[0]!;
      v.botCount = Math.max(1, v.botCount);
    }
    if (v.chapter > this.reached) {
      v.chapter = this.reached;
      if (v.mode === 'campaign') v.mapId = chapterDef(v.chapter).map;
    }
    return v;
  }

  change(config: MatchConfig, settings: Settings): void {
    const c = config !== this.config, s = settings !== this.settings;
    this.config = config;
    this.keepArena();
    this.settings = settings;
    if (c || s) this.redraw();
    if (c) this.cb.onConfigChanged?.(config);
    if (s) this.cb.onSettingsChanged(settings);
  }

  /** A chapter begins with its briefing, every other match at once. */
  start(): void {
    if (this.config.mode === 'campaign') this.cb.onOpen(this.briefing);
    else this.launch();
  }

  private launch(): void {
    this.cb.onStart(buildStartConfig(this.config, this.settings, this.makeSeed(), this.debug));
  }

  close(): void {
    this.cb.onClose();
  }

  onClick(widget: string): void {
    const language = languageOf(widget);
    if (language !== null) this.onLanguage(language);
    else if (widget === 'start') this.start();
    else if (widget.startsWith('mode:')) this.setMode(widget.slice(5) as ModeId);
    else if (widget === 'clock') this.change({ ...this.config, clock: !this.config.clock }, this.settings);
    else if (widget === 'arena') this.cb.onOpen(this.arenas);
    else if (widget === 'chapters') this.cb.onOpen(this.chapters);
    else if (widget === 'rules') this.cb.onOpen(this.rules);
    else if (widget === 'records') {
      this.records.enemies = this.config.enemies;
      this.records.show(this.config.difficulty, this.config.variant, this.config.mode);
      this.cb.onOpen(this.records);
    } else if (widget === 'settings') this.cb.onSettings();
    else if (widget === 'exit') this.cb.onExit();
  }

  private setMode(mode: ModeId): void {
    const c = this.config;
    if (mode !== c.mode) this.change(this.sanitize({ ...c, mode, mapId: this.arena }), this.settings);
  }

  /** Only the column and the two plates on the right catch the pointer; the view between them is open. */
  override catches(px: number, py: number): boolean {
    return px <= columnEdge(py) || (py >= INFO.y && py <= INFO.y + INFO.h && px >= INFO.x) || (py >= LANGS.y && py <= LANGS.y + LANGS.h && px >= LANGS.x);
  }

  override dispose(): void {
    super.dispose();
    this.arenas.dispose();
    this.chapters.dispose();
    this.briefing.dispose();
    this.rules.dispose();
    this.records.dispose();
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
    drawText(ctx, t(SUBTITLE[this.config.mode]), 146, 121, 15, C.inkDim, { weight: 0.15, track: 0.3 });

    const at = (id: string): Widget => this.widget(id);
    for (const id of MODE_IDS) option(ctx, at(`mode:${id}`), t(MODE_TITLE[id]), id === this.config.mode, this.look(`mode:${id}`), 17);
    button(ctx, at('start'), { label: startText(this.config.mode), icon: 'play', kind: 'primary', size: 36, sub: this.config.mode === 'climb' ? map.name : opponentsText(this.config) }, this.look('start'));
    if (this.config.mode === 'climb') button(ctx, at('clock'), { label: t('CLOCK'), icon: this.config.clock ? 'check' : 'restart', sub: t(CLOCK_LABEL[this.config.clock ? 'on' : 'off']) }, this.look('clock'));
    else if (this.config.mode === 'campaign') button(ctx, at('chapters'), { label: t('CHAPTERS'), icon: 'arena', sub: `${this.config.chapter} / ${LAST_CHAPTER}: ${chapterTitle(this.config.chapter)}` }, this.look('chapters'));
    else button(ctx, at('arena'), { label: t('ARENA'), icon: 'arena', sub: map.name }, this.look('arena'));
    button(ctx, at('rules'), { label: t('MATCH RULES'), icon: 'rules', sub: this.config.mode === 'climb' ? `${t(ENEMIES_LABEL[this.config.enemies ? 'on' : 'off'])} - ${t(MOVE_SPEED_LABEL[this.config.moveSpeed])}` : rulesText(this.config) }, this.look('rules'));
    button(ctx, at('records'), { label: t('RECORDS'), icon: 'records', sub: this.recordsText() }, this.look('records'));
    button(ctx, at('settings'), { label: t('SETTINGS'), icon: 'settings', sub: t('Graphics, sound, comfort') }, this.look('settings'));
    button(ctx, at('exit'), { label: t(this.vr ? 'LEAVE VR' : 'TITLE SCREEN'), icon: 'exit', kind: 'quiet', size: 24 }, this.look('exit'));
    body(ctx, t(this.vr ? 'Point and pull the trigger.' : 'Mouse, or arrow keys and Enter.'), 60, 862, 15, 430);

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

  /** In survival the wave to beat with the chosen rules, on the climb the time, else the matches won. */
  private recordsText(): string {
    if (this.config.mode === 'climb') {
      const best = climbRecordOf(this.climbs, this.config.moveSpeed, this.config.enemies);
      return best === null ? t('No run here yet') : t('Best time: {time}', { time: formatTime(best.bestTime) });
    }
    if (this.config.mode === 'campaign') return t('{n} of {all} chapters done', { n: chaptersDone(this.campaign), all: LAST_CHAPTER });
    if (this.config.mode !== 'survival') return t('{n} match won|{n} matches won', { n: this.wins });
    const e = survivalRecordOf(this.runs, this.config);
    return e === null ? t('No run here yet') : t('Best wave here: {n}', { n: e.bestWave });
  }

  private drawArena(ctx: CanvasRenderingContext2D, id: MapId): void {
    const C = MENU_COLORS, { x, y, h } = INFO, W = MENU.w, s = LEAN * h;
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
    if (this.config.mode === 'campaign') {
      const n = this.config.chapter, cell = 46;
      caption(ctx, `${chapterText(n)} / ${LAST_CHAPTER}`, tx, y + 40);
      label(ctx, chapterTitle(n), tx - 10, y + 96, 36, room - 20, n === LAST_CHAPTER ? CORE_INK : C.ink, { weight: 0.19 });
      body(ctx, chapterStory(n).goal, tx - 22, y + 138, 20, room + 10, C.ink, 2);
      label(ctx, MAPS[id].name, tx - 36, y + 200, 18, room, C.inkDim, { weight: 0.16 });
      for (let i = 1; i <= LAST_CHAPTER; i++) blade(ctx, tx - 50 + (i - 1) * (cell + 8), y + h - 42, cell - 8, 16, i < this.reached || chaptersDone(this.campaign) === LAST_CHAPTER ? C.self : i === this.reached ? C.warn : rgba(C.track, 0.9));
      return;
    }
    caption(ctx, id === CLIMB_MAP ? t('THE TOWER') : t('SELECTED ARENA'), tx, y + 40);
    label(ctx, MAPS[id].name, tx - 10, y + 96, 40, room - 20, C.ink, { weight: 0.19 });
    body(ctx, tr(MAPS[id].description), tx - 22, y + 134, 17, room + 16, C.inkDim, 3);
    let fx = tx - 48;
    const fy = y + h - 22;
    for (const [icon, value, name] of factList(id)) fx += fact(ctx, icon, value, name, fx, fy) + 30;
  }
}
