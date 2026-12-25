// Before a chapter (docs/campaign): where it plays, what has happened, what to do. START MISSION begins it.
import { t } from '../i18n/i18n';
import { opponentsText, type MatchDraft } from './MatchSetup';
import { MAPS } from '../maps/registry';
import { chapterText, drawBriefing } from './menu/chapters';
import { button, MENU, menuFrame, MenuScreen, menuTitle, PAD } from './menu/kit';
import { drawLanguages, languageOf, titleLanguages } from './menu/languages';
import type { ArenaPreviews } from './menu/previews';
import type { PanelSurface } from './Panel';

export class Briefing extends MenuScreen {
  readonly focusStart = 'start';
  onStart: () => void = () => {};

  constructor(private readonly draft: MatchDraft, private readonly previews: ArenaPreviews | null, surface?: PanelSurface) {
    super({ name: 'ui.briefing', surface });
    this.widgets = [{ id: 'back', x: PAD, y: 768, w: 280, h: 92 }, { id: 'start', x: MENU.w - PAD - 580, y: 768, w: 580, h: 92 }, ...titleLanguages()];
  }

  onBack(): void {
    this.draft.close();
  }

  onClick(widget: string): void {
    const language = languageOf(widget);
    if (language !== null) this.onLanguage(language);
    else if (widget === 'back') this.onBack();
    else if (widget === 'start') this.onStart();
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    const { config } = this.draft;
    menuFrame(ctx, 0, 0, MENU.w, MENU.h);
    menuTitle(ctx, 'play', t('BRIEFING'));
    drawLanguages(ctx, this.widgets, 'code', (id) => this.look(id));
    drawBriefing(ctx, this.previews, config, config.chapter, 136);
    button(ctx, this.widget('back'), { label: t('BACK'), icon: 'back', kind: 'quiet', size: 26 }, this.look('back'));
    button(ctx, this.widget('start'), { label: t('START MISSION'), icon: 'play', kind: 'primary', size: 32, sub: `${chapterText(config.chapter)}: ${MAPS[config.mapId].name} - ${opponentsText(config)}` }, this.look('start'));
  }
}
