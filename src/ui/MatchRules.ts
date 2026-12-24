// Match rules (docs/menu-lobby): seven rows, every value directly selectable, one line on what the current value means.
import { t, tr } from '../i18n/i18n';
import { MAPS } from '../maps/registry';
import { opponentsText, RULE_KEYS, RULE_LABEL, ruleNote, ruleOptions, ruleValue, setRule, type MatchDraft, type RuleKey, type RuleOption } from './MatchSetup';
import { arenaFacts } from './menu/arenaInfo';
import { body, button, label, MENU, MENU_COLORS, menuFrame, MenuScreen, menuTitle, option, PAD } from './menu/kit';
import { drawLanguages, languageOf, titleLanguages } from './menu/languages';
import type { PanelSurface } from './Panel';
import { rgba } from './hud/tokens';
import type { Widget } from './widgets';

export interface RuleRow { key: RuleKey; rect: Widget; cells: { widget: Widget; option: RuleOption }[] }

const TOP = 122, PITCH = 90, CELL_H = 64, CELLS_X = 474;

export function matchRulesLayout(debug: boolean): { rows: RuleRow[]; back: Widget; start: Widget } {
  const right = MENU.w - PAD - 14;
  const rows = RULE_KEYS.map((key, r): RuleRow => {
    const y = TOP + r * PITCH, options = ruleOptions(key, debug), gap = 2;
    const w = Math.floor((right - CELLS_X - gap * (options.length - 1)) / options.length);
    return {
      key, rect: { id: key, x: PAD, y, w: MENU.w - PAD * 2, h: PITCH - 8 },
      cells: options.map((option, i) => ({ option, widget: { id: `${key}:${option.value}`, x: CELLS_X + i * (w + gap), y: y + (PITCH - 8 - CELL_H) / 2, w, h: CELL_H } })),
    };
  });
  return { rows, back: { id: 'back', x: PAD, y: 768, w: 280, h: 92 }, start: { id: 'start', x: MENU.w - PAD - 580, y: 768, w: 580, h: 92 } };
}

export class MatchRules extends MenuScreen {
  private readonly layout: ReturnType<typeof matchRulesLayout>;

  constructor(private readonly draft: MatchDraft, surface?: PanelSurface) {
    super({ name: 'ui.matchRules', surface });
    this.layout = matchRulesLayout(draft.debug);
    this.widgets = [...this.layout.rows.flatMap((r) => r.cells.map((c) => c.widget)), this.layout.back, this.layout.start, ...titleLanguages()];
  }

  get focusStart(): string {
    return `bots:${this.draft.config.botCount}`;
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
    const C = MENU_COLORS, { config, settings } = this.draft, { rows, back, start } = this.layout;
    menuFrame(ctx, 0, 0, MENU.w, MENU.h);
    menuTitle(ctx, 'rules', t('MATCH RULES'), t('Deathmatch, everyone for themselves.'));
    drawLanguages(ctx, this.widgets, 'code', (id) => this.look(id));
    const bots = arenaFacts(config.mapId).bots;
    rows.forEach((row, i) => {
      const { rect } = row, value = ruleValue(row.key, config, settings);
      if (i % 2 === 0) {
        ctx.fillStyle = rgba(C.steel, 0.06);
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      }
      label(ctx, t(RULE_LABEL[row.key]), rect.x + 20, rect.y + 38, 24, 400, C.ink, { weight: 0.18 });
      body(ctx, ruleNote(row.key, config, settings, bots), rect.x + 18, rect.y + 66, 15, CELLS_X - rect.x - 30, C.inkDim, 1);
      for (const c of row.cells) option(ctx, c.widget, tr(c.option.text), c.option.value === value, this.look(c.widget.id), row.cells.length > 5 ? 22 : 20);
    });
    button(ctx, back, { label: t('BACK'), icon: 'back', kind: 'quiet', size: 26 }, this.look('back'));
    button(ctx, start, { label: t('START MATCH'), icon: 'play', kind: 'primary', size: 32, sub: `${MAPS[config.mapId].name} - ${opponentsText(config)}` }, this.look('start'));
  }
}
