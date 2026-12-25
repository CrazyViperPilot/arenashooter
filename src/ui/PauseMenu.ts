// Pause menu (docs/menu-lobby): Resume, Settings, Restart, Back to the lobby on the left, the state of the match on the right.
// Restart and leaving need a second click within 3 s (accidental trigger pulls must not throw away a match).
import type { MapId } from '../core/types';
import { t, type MessageKey } from '../i18n/i18n';
import { MAPS } from '../maps/registry';
import { blade } from './hud/shapes';
import { rgba } from './hud/tokens';
import { drawText } from './hud/type';
import type { MenuIconId } from './menu/icons';
import { body, button, caption, label, MENU_COLORS, menuFrame, MenuScreen } from './menu/kit';
import { drawLanguages, languageOf, languageWidgets } from './menu/languages';
import { drawPreview, type ArenaPreviews } from './menu/previews';
import type { PanelSurface } from './Panel';
import type { Widget } from './widgets';

export interface PauseMenuCallbacks {
  onResume(): void;
  /** Open the settings screen (the caller pushes it on the UiManager). */
  onSettings(): void;
  onRestart(): void;
  onQuit(): void;
}

/** What the player sees about the interrupted match. */
export interface PauseInfo {
  mapId: MapId;
  /** e.g. "7 bots - Hard" and "20 frags or 10 min" */
  opponents: string;
  limits: string;
  /** Campaign: what to do, in place of the limits. */
  goal?: string;
  /** e.g. "2ND of 8", empty for spectators. */
  place: string;
  /** Caption above `place`; default "YOUR PLACE". */
  placeLabel?: string;
  /** e.g. "12 frags, 3 behind KERF" */
  score: string;
  clockLabel: string;
  clock: string;
}

export const CONFIRM_SECONDS = 3;
export const PAUSE_FRAME = { x: 130, y: 116, w: 1180, h: 668 } as const;

export type PauseButton = 'resume' | 'settings' | 'restart' | 'quit';
const LABEL: Readonly<Record<PauseButton, { text: MessageKey; icon: MenuIconId; confirm?: MessageKey }>> = {
  resume: { text: 'RESUME', icon: 'play' }, settings: { text: 'SETTINGS', icon: 'settings' },
  restart: { text: 'RESTART MATCH', icon: 'restart', confirm: 'REALLY RESTART?' }, quit: { text: 'BACK TO LOBBY', icon: 'lobby', confirm: 'REALLY LEAVE?' },
};
const ORDER: readonly PauseButton[] = ['resume', 'settings', 'restart', 'quit'];
const HEIGHT: Readonly<Record<PauseButton, number>> = { resume: 124, settings: 96, restart: 96, quit: 96 };

/** Button rectangles in canvas px, then the language switch beside the title. */
export function pauseLayout(): Widget[] {
  let y = PAUSE_FRAME.y + 134;
  const buttons = ORDER.map((id) => {
    const w: Widget = { id, x: PAUSE_FRAME.x + 34, y, w: 540, h: HEIGHT[id] };
    y += HEIGHT[id] + 16;
    return w;
  });
  return [...buttons, ...languageWidgets('name', PAUSE_FRAME.x + PAUSE_FRAME.w - 34, PAUSE_FRAME.y + 34)];
}

export class PauseMenu extends MenuScreen {
  readonly focusStart = 'resume';
  private armed: PauseButton | null = null;
  private armedFor = 0;
  private info: PauseInfo | null = null;

  constructor(private readonly cb: PauseMenuCallbacks, private readonly previews: ArenaPreviews | null = null, surface?: PanelSurface) {
    super({ name: 'ui.pauseMenu', surface });
    this.widgets = pauseLayout();
  }

  setInfo(info: PauseInfo): void {
    this.info = info;
    this.markDirty();
  }

  get confirming(): PauseButton | null {
    return this.armed;
  }

  onEnter(): void {
    this.disarm();
  }

  onBack(): void {
    this.disarm();
    this.cb.onResume();
  }

  tick(dt: number): void {
    if (this.armed === null) return;
    this.armedFor += dt;
    if (this.armedFor >= CONFIRM_SECONDS) this.disarm();
  }

  private disarm(): void {
    if (this.armed === null) return;
    this.armed = null;
    this.armedFor = 0;
    this.markDirty();
  }

  override catches(px: number, py: number): boolean {
    const f = PAUSE_FRAME;
    return px >= f.x && px <= f.x + f.w && py >= f.y && py <= f.y + f.h;
  }

  onClick(widget: string): void {
    const id = widget as PauseButton, language = languageOf(widget);
    if (language !== null) this.onLanguage(language);
    else if (id === 'resume') {
      this.disarm();
      this.cb.onResume();
    } else if (id === 'settings') {
      this.disarm();
      this.cb.onSettings();
    } else if (id === 'restart' || id === 'quit') {
      if (this.armed === id) {
        this.disarm();
        if (id === 'restart') this.cb.onRestart();
        else this.cb.onQuit();
      } else {
        this.armed = id;
        this.armedFor = 0;
        this.markDirty();
      }
    }
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    const C = MENU_COLORS, f = PAUSE_FRAME;
    menuFrame(ctx, f.x, f.y, f.w, f.h);
    blade(ctx, f.x + 40, f.y + 44, 14, 44, C.self);
    blade(ctx, f.x + 64, f.y + 44, 14, 44, C.self);
    drawText(ctx, t('PAUSED'), f.x + 112, f.y + 88, 44, C.ink, { lean: 0.2126, weight: 0.19 });
    drawLanguages(ctx, this.widgets, 'name', (id) => this.look(id));
    for (const w of this.widgets) {
      if (languageOf(w.id) !== null) continue;
      const id = w.id as PauseButton, confirm = this.armed === id, l = LABEL[id];
      button(ctx, w, { label: t(confirm ? l.confirm! : l.text), icon: l.icon, kind: confirm ? 'danger' : id === 'resume' ? 'primary' : 'normal', size: id === 'resume' ? 36 : 27 }, this.look(id));
    }
    if (this.info !== null) this.drawInfo(ctx, this.info);
  }

  private drawInfo(ctx: CanvasRenderingContext2D, i: PauseInfo): void {
    const C = MENU_COLORS, f = PAUSE_FRAME, x = f.x + 628, w = f.x + f.w - 34 - x, top = f.y + 134, ih = 196;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x + w - 28, top);
    ctx.lineTo(x + w, top + 28);
    ctx.lineTo(x + w, top + ih);
    ctx.lineTo(x, top + ih);
    ctx.closePath();
    ctx.clip();
    drawPreview(ctx, this.previews, i.mapId, x, top, w, ih);
    const g = ctx.createLinearGradient(0, top, 0, top + ih);
    g.addColorStop(0.45, rgba(C.plate, 0));
    g.addColorStop(1, rgba(C.plate, 0.92));
    ctx.fillStyle = g;
    ctx.fillRect(x, top, w, ih);
    ctx.restore();
    label(ctx, MAPS[i.mapId].name, x + 20, top + ih - 18, 28, w - 40, C.ink, { weight: 0.18 });
    let y = top + ih + 40;
    body(ctx, i.goal !== undefined ? `${i.opponents}: ${i.goal}` : `${i.opponents}, ${i.limits}`, x + 2, y, 16, w, C.inkDim, 1);
    y += 34;
    ctx.fillStyle = C.line;
    ctx.fillRect(x, y, w, 2);
    y += 38;
    const right = i.place === '' ? x : x + w * 0.55;
    if (i.place !== '') {
      caption(ctx, i.placeLabel ?? t('YOUR PLACE'), x + 2, y);
      label(ctx, i.place, x + 2, y + 54, 36, w * 0.52, C.ink, { weight: 0.19 });
      body(ctx, i.score, x + 2, y + 94, 17, w, C.ink, 1);
    }
    caption(ctx, i.clockLabel, right + 2, y);
    label(ctx, i.clock, right + 2, y + 54, 36, w * 0.4, C.ink, { weight: 0.19 });
  }
}
