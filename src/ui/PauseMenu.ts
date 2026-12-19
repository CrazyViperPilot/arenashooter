// Pause menu (TASKS T3.6): Resume, Settings, Restart, Quit to menu. Restart and Quit need a second click within 3 s
// (accidental trigger pulls must not throw away a match). Emits typed callbacks only.
import { MenuPanel } from './UiManager';
import { UI_COLORS, font } from './theme';
import type { Widget } from './widgets';

export interface PauseMenuCallbacks {
  onResume(): void;
  /** Open the settings screen (the caller pushes it on the UiManager). */
  onSettings(): void;
  onRestart(): void;
  onQuit(): void;
}

export const PAUSE_W = 768;
export const PAUSE_H = 640;
export const CONFIRM_SECONDS = 3;

export type PauseButton = 'resume' | 'settings' | 'restart' | 'quit';
const LABEL: Readonly<Record<PauseButton, string>> = { resume: 'RESUME', settings: 'SETTINGS', restart: 'RESTART MATCH', quit: 'QUIT TO MENU' };
const CONFIRM_LABEL: Readonly<Partial<Record<PauseButton, string>>> = { restart: 'CONFIRM RESTART?', quit: 'CONFIRM QUIT?' };
const ORDER: readonly PauseButton[] = ['resume', 'settings', 'restart', 'quit'];

/** Button rectangles in canvas px (560 x 96, 14 px gaps). */
export function pauseLayout(): Widget[] {
  return ORDER.map((id, i) => ({ id, x: 104, y: 120 + i * 106, w: 560, h: 96 }));
}

export class PauseMenu extends MenuPanel {
  private armed: PauseButton | null = null;
  private armedFor = 0;
  private info = '';

  constructor(private readonly cb: PauseMenuCallbacks) {
    super({ widthPx: PAUSE_W, heightPx: PAUSE_H, widthM: 1.2, distance: 1.8 });
    this.mesh.name = 'ui.pauseMenu';
    this.widgets = pauseLayout();
  }

  /** One line under the title, e.g. "Slagworks - 4 bots - Hard". */
  setInfo(text: string): void {
    if (text === this.info) return;
    this.info = text;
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

  onClick(widget: string): void {
    const id = widget as PauseButton;
    if (id === 'resume') {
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
    this.drawFrame(ctx, 'PAUSED', 56);
    if (this.info !== '') {
      ctx.fillStyle = UI_COLORS.textDim;
      ctx.font = font(26, false);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.info, PAUSE_W / 2, 92);
    }
    for (const w of this.widgets) {
      const id = w.id as PauseButton;
      const confirm = this.armed === id;
      this.drawAction(ctx, w, confirm ? (CONFIRM_LABEL[id] ?? LABEL[id]) : LABEL[id], this.stateOf(id), id === 'resume', confirm);
    }
    ctx.fillStyle = UI_COLORS.textDim;
    ctx.font = font(24, false);
    ctx.textAlign = 'center';
    ctx.fillText('B / Y / Esc: resume', PAUSE_W / 2, PAUSE_H - 36);
  }
}
