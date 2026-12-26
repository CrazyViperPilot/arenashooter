// Match rules (docs/menu-lobby, docs/survival): the rows of the chosen mode, every value directly selectable, one line on what the current value means.
import { t, tr, type MessageKey } from '../i18n/i18n';
import { MAPS } from '../maps/registry';
import { opponentsText, startText, RULE_LABEL, ruleKeys, ruleNote, ruleOptions, ruleValue, setRule, type MatchDraft, type RuleKey, type RuleOption } from './MatchSetup';
import type { ModeId } from '../config/survival';
import { arenaFacts } from './menu/arenaInfo';
import { body, button, caption, label, MENU, MENU_COLORS, menuFrame, MenuScreen, menuTitle, option, PAD } from './menu/kit';
import { drawLanguages, languageOf, titleLanguages } from './menu/languages';
import type { PanelSurface } from './Panel';
import { rgba } from './hud/tokens';
import type { Widget } from './widgets';

export interface RuleRow { key: RuleKey; rect: Widget; cells: { widget: Widget; option: RuleOption }[] }

const TOP = 118, PITCH = 80, CELL_H = 64, CELLS_X = 474;
/** What a run is like, below the rows. */
const BRIEF: Readonly<Partial<Record<ModeId, readonly MessageKey[]>>> = {
  survival: [
    'It begins with two easy bots. Then more come, and better ones. A few seconds to stock up lie between the waves.',
    'Every fifth wave is special and gives a lost life back, three times in a run at most.',
  ],
  campaign: [
    'Eight chapters, one after the other. Each one opens the next, and what is done can be played again.',
    'All robots are after you, a few at a time. When only the last one is left, the commander comes.',
    'When you fall you come back, as long as you have a life left. Every chapter gives you all of them again.',
    'In the volcano the Core waits: destroy its three anchors, then hit it while it is open.',
  ],
  climb: [
    'Up the outside of a tower, over beams, gratings and glass, and at the end down again in one flight.',
    'A fall costs only seconds: it goes dark at once, and you stand at the last checkpoint.',
    'Where the way forks, the wide one has railings and the narrow one is faster.',
    'Balloons are targets. Each one takes two seconds off the clock.',
    'Enemies wait on the roofs and hover beside the beams. Each one you shoot takes three seconds off.',
    'No hit pushes you off an edge. Every checkpoint heals you, and whoever is knocked out stands there again.',
    'The clock starts when you leave the terrace. Your best run climbs with you as a ghost.',
  ],
};

export function matchRulesLayout(debug: boolean, mode: ModeId = 'deathmatch'): { rows: RuleRow[]; back: Widget; start: Widget } {
  const right = MENU.w - PAD - 14;
  const rows = ruleKeys(mode).map((key, r): RuleRow => {
    const y = TOP + r * PITCH, options = ruleOptions(key, debug, mode), gap = 2;
    const w = Math.floor((right - CELLS_X - gap * (options.length - 1)) / options.length);
    return {
      key, rect: { id: key, x: PAD, y, w: MENU.w - PAD * 2, h: PITCH - 8 },
      cells: options.map((option, i) => ({ option, widget: { id: `${key}:${option.value}`, x: CELLS_X + i * (w + gap), y: y + (PITCH - 8 - CELL_H) / 2, w, h: CELL_H } })),
    };
  });
  return { rows, back: { id: 'back', x: PAD, y: 768, w: 280, h: 92 }, start: { id: 'start', x: MENU.w - PAD - 580, y: 768, w: 580, h: 92 } };
}

export class MatchRules extends MenuScreen {
  private layout: ReturnType<typeof matchRulesLayout>;
  private mode: ModeId;

  constructor(private readonly draft: MatchDraft, surface?: PanelSurface) {
    super({ name: 'ui.matchRules', surface });
    this.mode = draft.config.mode;
    this.layout = matchRulesLayout(draft.debug, this.mode);
    this.placeWidgets();
  }

  private placeWidgets(): void {
    this.widgets = [...this.layout.rows.flatMap((r) => r.cells.map((c) => c.widget)), this.layout.back, this.layout.start, ...titleLanguages()];
  }

  /** The mode decides which rows there are. */
  private syncMode(): void {
    const { mode } = this.draft.config;
    if (mode === this.mode) return;
    this.mode = mode;
    this.layout = matchRulesLayout(this.draft.debug, mode);
    this.placeWidgets();
  }

  override markDirty(): void {
    this.syncMode(); // the pointer hits the new rows at once, not only after the redraw
    super.markDirty();
  }

  get focusStart(): string {
    const first = this.layout.rows[0]!.key;
    return `${first}:${ruleValue(first, this.draft.config, this.draft.settings)}`;
  }

  onBack(): void {
    this.draft.close();
  }

  onClick(widget: string): void {
    const language = languageOf(widget);
    if (language !== null) this.onLanguage(language);
    else if (widget === 'back') this.onBack();
    else if (widget === 'start') this.draft.start();
    else {
      const [key, value] = widget.split(':') as [RuleKey, string];
      const next = setRule(key, value, this.draft.config, this.draft.settings);
      this.draft.change(next.config, next.settings);
    }
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    this.syncMode();
    const C = MENU_COLORS, { config, settings } = this.draft, { rows, back, start } = this.layout;
    menuFrame(ctx, 0, 0, MENU.w, MENU.h);
    menuTitle(ctx, 'rules', t('MATCH RULES'), t(config.mode === 'campaign' ? 'Campaign, all robots against you.' : config.mode === 'climb' ? (config.enemies ? 'Climb, and somebody is waiting up there.' : 'Climb, only you and the tower.') : config.mode === 'survival' ? 'Survival, all bots against you.' : 'Deathmatch, everyone for themselves.'));
    drawLanguages(ctx, this.widgets, 'code', (id) => this.look(id));
    const bots = arenaFacts(config.mapId).bots;
    rows.forEach((row, i) => {
      const { rect } = row, value = ruleValue(row.key, config, settings);
      if (i % 2 === 0) {
        ctx.fillStyle = rgba(C.steel, 0.06);
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      }
      label(ctx, t(RULE_LABEL[row.key]), rect.x + 20, rect.y + 34, 23, 400, C.ink, { weight: 0.18 });
      body(ctx, ruleNote(row.key, config, settings, bots), rect.x + 18, rect.y + 59, 15, CELLS_X - rect.x - 30, C.inkDim, 1);
      for (const c of row.cells) option(ctx, c.widget, tr(c.option.text), c.option.value === value, this.look(c.widget.id), row.cells.length > 5 ? 22 : 20);
    });
    const brief = BRIEF[config.mode];
    if (brief !== undefined) this.drawBrief(ctx, brief, TOP + rows.length * PITCH + 14);
    button(ctx, back, { label: t('BACK'), icon: 'back', kind: 'quiet', size: 26 }, this.look('back'));
    button(ctx, start, { label: startText(config.mode), icon: 'play', kind: 'primary', size: 32, sub: `${MAPS[config.mapId].name} - ${opponentsText(config)}` }, this.look('start'));
  }

  private drawBrief(ctx: CanvasRenderingContext2D, lines: readonly MessageKey[], y: number): void {
    const C = MENU_COLORS, h = 66 + lines.length * 30, w = MENU.w - PAD * 2;
    ctx.fillStyle = rgba(C.self, 0.07);
    ctx.fillRect(PAD, y, w, h);
    ctx.fillStyle = C.self;
    ctx.fillRect(PAD, y, 5, h);
    caption(ctx, t('HOW A RUN GOES'), PAD + 20, y + 34);
    lines.forEach((line, i) => body(ctx, t(line), PAD + 20, y + 66 + i * 30, 16, w - 40, C.ink, 1));
  }
}
