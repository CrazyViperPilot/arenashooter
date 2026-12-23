// Settings menu (TASKS T3.6): every `Settings` field in four tabs (Comfort / Controls / Graphics / Audio), seated height
// calibration, "applies on next Enter VR" note. Emits `onSettingsChanged` with a fresh validated object on every change.
import { defaultSettings, validateSettings, type Settings } from '../config/settings';
import { MenuPanel, stepOption, wrapText } from './UiManager';
import { UI_COLORS, font } from './theme';
import { drawSlider, drawToggle, fraction, sliderValueAt, stepperHalves, type Widget } from './widgets';

export interface SettingsMenuCallbacks {
  onSettingsChanged(settings: Settings): void;
  /** Back button / B / Esc: the caller pops the screen. */
  onClose(): void;
}

export type SettingsTab = 'comfort' | 'controls' | 'graphics' | 'audio';
export const SETTINGS_TABS: readonly SettingsTab[] = ['comfort', 'controls', 'graphics', 'audio'];
const TAB_LABEL: Readonly<Record<SettingsTab, string>> = { comfort: 'COMFORT', controls: 'CONTROLS', graphics: 'GRAPHICS', audio: 'AUDIO' };

type SettingKey = Exclude<keyof Settings, 'version'>;
export interface ChoiceOption { value: string | number; text: string }
export type SettingRow =
  | { kind: 'choice'; key: SettingKey; label: string; options: readonly ChoiceOption[]; format?: (v: string | number, s: Settings) => string; enabledWhen?: (s: Settings) => boolean }
  | { kind: 'slider'; key: SettingKey; label: string; min: number; max: number; step: number; format: (v: number) => string; enabledWhen?: (s: Settings) => boolean }
  | { kind: 'toggle'; key: SettingKey; label: string }
  | { kind: 'action'; id: 'calibrate'; label: string };

const pct = (v: number): string => `${Math.round(v * 100)}%`;
const opts = (...pairs: (readonly [string | number, string])[]): ChoiceOption[] => pairs.map(([value, text]) => ({ value, text }));

const JUMP_LABEL_RIGHT: Readonly<Record<Settings['jumpButton'], string>> = {
  primary: 'A button',
  offhandTrigger: 'Left trigger',
  dominantGrip: 'Right grip',
};
const JUMP_LABEL_LEFT: Readonly<Record<Settings['jumpButton'], string>> = {
  primary: 'X button',
  offhandTrigger: 'Right trigger',
  dominantGrip: 'Left grip',
};

export const SETTINGS_ROWS: Readonly<Record<SettingsTab, readonly SettingRow[]>> = {
  comfort: [
    { kind: 'choice', key: 'turnMode', label: 'Turn mode', options: opts(['snap', 'Snap'], ['smooth', 'Smooth']) },
    { kind: 'choice', key: 'snapAngleDeg', label: 'Snap angle', options: opts([30, '30\u00b0'], [45, '45\u00b0'], [60, '60\u00b0'], [90, '90\u00b0']), enabledWhen: (s) => s.turnMode === 'snap' },
    { kind: 'toggle', key: 'snapBlink', label: 'Snap-turn blink' },
    { kind: 'slider', key: 'smoothTurnDegPerSec', label: 'Turn speed', min: 60, max: 180, step: 10, format: (v) => `${Math.round(v)}\u00b0/s`, enabledWhen: (s) => s.turnMode === 'smooth' || s.moveDirection === 'head' },
    { kind: 'choice', key: 'vignette', label: 'Comfort vignette', options: opts(['off', 'Off'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']) },
    { kind: 'choice', key: 'moveDirection', label: 'Move direction (VR)', options: opts(['stick', 'Turn stick'], ['head', 'Gaze'], ['headFixed', 'Gaze, no turn']) },
    { kind: 'choice', key: 'dominantHand', label: 'Dominant hand', options: opts(['right', 'Right'], ['left', 'Left']) },
    { kind: 'toggle', key: 'seated', label: 'Seated mode' },
    { kind: 'slider', key: 'heightOffset', label: 'Height offset', min: -0.5, max: 1, step: 0.05, format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)} m` },
    { kind: 'action', id: 'calibrate', label: 'Calibrate seated height' },
  ],
  controls: [
    {
      kind: 'choice',
      key: 'jumpButton',
      label: 'Jump button (VR)',
      options: opts(['primary', 'A button'], ['offhandTrigger', 'Left trigger'], ['dominantGrip', 'Right grip']),
      format: (v, s) => (s.dominantHand === 'left' ? JUMP_LABEL_LEFT : JUMP_LABEL_RIGHT)[v as Settings['jumpButton']] ?? String(v),
    },
    { kind: 'choice', key: 'reticle', label: 'Reticle', options: opts(['dot', 'On'], ['dotBeam', 'On + beam'], ['off', 'Off']) },
    { kind: 'choice', key: 'reticleStyle', label: 'Reticle shape', options: opts(['weapon', 'Per weapon'], ['dot', 'Dot']) },
    { kind: 'choice', key: 'knockback', label: 'Knockback', options: opts(['reduced', 'Reduced (comfort)'], ['full', 'Full (rocket jumps)'], ['off', 'Off']) },
    { kind: 'choice', key: 'autoSwitch', label: 'Auto-switch on pickup', options: opts(['better', 'Better weapon'], ['always', 'Always'], ['never', 'Never']) },
    { kind: 'slider', key: 'haptics', label: 'Haptics', min: 0, max: 1, step: 0.05, format: pct },
    { kind: 'slider', key: 'mouseSensitivity', label: 'Mouse sensitivity', min: 0.1, max: 5, step: 0.1, format: (v) => v.toFixed(1) },
    { kind: 'toggle', key: 'invertY', label: 'Invert Y' },
  ],
  graphics: [
    { kind: 'choice', key: 'quality', label: 'Quality', options: opts(['performance', 'Performance'], ['balanced', 'Balanced'], ['quality', 'Quality']) },
    { kind: 'choice', key: 'refreshRate', label: 'Refresh rate', options: opts([72, '72 Hz'], [90, '90 Hz']) },
    { kind: 'choice', key: 'botPalette', label: 'Bot colours', options: opts(['standard', 'Standard (per arena)'], ['colorblind', 'Colour-blind safe']) },
    { kind: 'toggle', key: 'showStats', label: 'Show stats' },
    { kind: 'toggle', key: 'christmas', label: 'Christmas mode' },
    { kind: 'slider', key: 'hudScale', label: 'HUD size', min: 0.8, max: 1.3, step: 0.05, format: pct },
    { kind: 'choice', key: 'hudContrast', label: 'HUD contrast', options: opts(['standard', 'Standard'], ['high', 'High']) },
    { kind: 'toggle', key: 'reducedMotion', label: 'Reduced HUD motion' },
  ],
  audio: [
    { kind: 'slider', key: 'masterVolume', label: 'Master volume', min: 0, max: 1, step: 0.05, format: pct },
    { kind: 'slider', key: 'sfxVolume', label: 'Effects', min: 0, max: 1, step: 0.05, format: pct },
    { kind: 'slider', key: 'announcerVolume', label: 'Announcer', min: 0, max: 1, step: 0.05, format: pct },
    { kind: 'slider', key: 'ambienceVolume', label: 'Ambience', min: 0, max: 1, step: 0.05, format: pct },
    { kind: 'toggle', key: 'subtitles', label: 'Subtitles' },
  ],
};

const TAB_NOTE: Readonly<Record<SettingsTab, string>> = {
  comfort: 'Seated: sit upright, press Calibrate and look ahead for 3 s. Hold the Meta button to recenter.',
  controls: 'Grip jump swaps quick-switch to A / X. Mouse options apply on desktop only.',
  graphics: 'Quality, refresh rate, bot colours and Christmas mode apply to the next match / Enter VR.',
  audio: '',
};

/** Seconds the player holds still during the seated calibration; the head height is averaged over the countdown. */
export const CALIBRATE_SECONDS = 3;
/** Seconds the "Reset to defaults" button stays armed after the first click. */
export const RESET_CONFIRM_SECONDS = 3;

/** Standing eye height the seated calibration aims for (m). */
export const STANDING_EYE_HEIGHT = 1.6;

/** Height offset that lifts a head at `headY` (tracking-space metres) to standing eye height; clamped to the settings range. */
export function calibratedHeightOffset(headY: number, target = STANDING_EYE_HEIGHT): number {
  const v = Math.min(1, Math.max(-0.5, target - headY));
  return Math.round(v * 100) / 100;
}

/** Applies one choice step (`dir`) for `key`. Returns a fresh validated Settings. */
export function stepSetting(s: Settings, row: Extract<SettingRow, { kind: 'choice' }>, dir: 1 | -1): Settings {
  const values = row.options.map((o) => o.value);
  const next = stepOption(values, s[row.key] as string | number, dir);
  return validateSettings({ ...s, [row.key]: next });
}

export function setSetting(s: Settings, key: SettingKey, value: unknown): Settings {
  return validateSettings({ ...s, [key]: value });
}

export interface SettingsSlot { row: SettingRow; rect: Widget; id: string }
export interface SettingsLayout { tabs: Widget[]; slots: SettingsSlot[]; back: Widget; reset: Widget }

export const SETTINGS_W = 1024;
export const SETTINGS_H = 768;

/** Rectangles for one tab (canvas px). Tab buttons are 232 x 80, rows 480 x 84. */
export function settingsLayout(tab: SettingsTab): SettingsLayout {
  const tabs: Widget[] = SETTINGS_TABS.map((t, i) => ({ id: `tab:${t}`, x: 24 + i * 248, y: 92, w: 232, h: 80 }));
  const slots: SettingsSlot[] = SETTINGS_ROWS[tab].map((row, i) => {
    const col = i % 2;
    const r = Math.floor(i / 2);
    const id = row.kind === 'action' ? `a:${row.id}` : `s:${row.key}`;
    return { row, id, rect: { id, x: 24 + col * 496, y: 188 + r * 92, w: 480, h: 84 } };
  });
  return { tabs, slots, back: { id: 'back', x: 24, y: 676, w: 240, h: 80 }, reset: { id: 'reset', x: 280, y: 676, w: 300, h: 80 } };
}

// ---------------------------------------------------------------------------------------------------------------

export class SettingsMenu extends MenuPanel {
  private settings: Settings;
  private tab: SettingsTab = 'comfort';
  private layout: SettingsLayout;
  private headY: number | null = null;
  private status = '';
  /** Seated calibration countdown (s left, 0 = idle) and the running mean of the head height. */
  private calLeft = 0;
  private calSum = 0;
  private calCount = 0;
  /** "Reset to defaults" confirm window (s left, 0 = not armed). */
  private resetLeft = 0;

  constructor(private readonly cb: SettingsMenuCallbacks, settings: Settings) {
    super({ widthPx: SETTINGS_W, heightPx: SETTINGS_H, widthM: 1.6 });
    this.mesh.name = 'ui.settingsMenu';
    this.settings = settings;
    this.layout = settingsLayout(this.tab);
    this.rebuildWidgets();
  }

  getSettings(): Settings {
    return this.settings;
  }

  /** Sync after settings changed elsewhere (main menu quick options, loaded from storage). */
  setSettings(s: Settings): void {
    this.settings = s;
    this.disarmReset();
    this.rebuildWidgets();
    this.markDirty();
  }

  /** Current head height in tracking space (`InputActions.head.position.y`); needed by the calibration button. */
  setHeadHeight(y: number | null): void {
    this.headY = y;
  }

  setTab(tab: SettingsTab): void {
    if (tab === this.tab) return;
    this.tab = tab;
    this.layout = settingsLayout(tab);
    this.status = '';
    this.calLeft = 0;
    this.disarmReset();
    this.rebuildWidgets();
    this.markDirty();
  }

  get currentTab(): SettingsTab {
    return this.tab;
  }

  onBack(): void {
    this.calLeft = 0;
    this.cb.onClose();
  }

  onEnter(): void {
    this.calLeft = 0;
    this.status = '';
    this.disarmReset();
  }

  /** Seated calibration countdown and the reset-confirm window. */
  tick(dt: number): void {
    if (this.calLeft > 0) {
      if (this.headY !== null) {
        this.calSum += this.headY;
        this.calCount++;
      }
      const before = Math.ceil(this.calLeft);
      this.calLeft = Math.max(0, this.calLeft - dt);
      if (this.calLeft === 0) this.finishCalibration();
      else if (Math.ceil(this.calLeft) !== before) {
        this.status = this.countdownText();
        this.markDirty();
      }
    }
    if (this.resetLeft > 0) {
      this.resetLeft = Math.max(0, this.resetLeft - dt);
      if (this.resetLeft === 0) this.markDirty();
    }
  }

  private countdownText(): string {
    return `Sit upright and look straight ahead... ${Math.ceil(this.calLeft)}`;
  }

  private disarmReset(): void {
    if (this.resetLeft === 0) return;
    this.resetLeft = 0;
    this.markDirty();
  }

  private rebuildWidgets(): void {
    const ws: Widget[] = [...this.layout.tabs];
    for (const { row, rect } of this.layout.slots) {
      const enabled = row.kind === 'action' || row.kind === 'toggle' || row.enabledWhen === undefined || row.enabledWhen(this.settings);
      const r: Widget = enabled ? rect : { ...rect, enabled: false };
      ws.push(r);
      if (row.kind === 'choice') {
        const { left, right } = stepperHalves(r);
        if (!enabled) {
          left.enabled = false;
          right.enabled = false;
        }
        ws.push(left, right);
      }
    }
    ws.push(this.layout.back, this.layout.reset);
    this.widgets = ws;
  }

  private commit(next: Settings): void {
    this.settings = next;
    this.rebuildWidgets();
    this.markDirty();
    this.cb.onSettingsChanged(next);
  }

  private slotFor(id: string): SettingsSlot | undefined {
    return this.layout.slots.find((s) => s.id === id);
  }

  onPress(widget: string, px: number): void {
    const slot = this.slotFor(widget);
    if (slot !== undefined && slot.row.kind === 'slider') this.applySlider(slot, px);
  }

  onDrag(widget: string, px: number): void {
    this.onPress(widget, px);
  }

  private applySlider(slot: SettingsSlot, px: number): void {
    const row = slot.row;
    if (row.kind !== 'slider') return;
    const v = sliderValueAt(px, slot.rect.x + 24, slot.rect.x + slot.rect.w - 24, row.min, row.max, row.step);
    const rounded = Math.round(v * 1000) / 1000;
    if (rounded === this.settings[row.key]) return;
    this.commit(setSetting(this.settings, row.key, rounded));
  }

  onClick(widget: string): void {
    if (widget === 'back') {
      this.onBack();
      return;
    }
    if (widget === 'reset') {
      if (this.resetLeft > 0) {
        this.resetLeft = 0;
        this.calLeft = 0;
        this.status = 'All settings reset to defaults.';
        this.commit(defaultSettings());
      } else {
        this.resetLeft = RESET_CONFIRM_SECONDS;
        this.markDirty();
      }
      return;
    }
    if (widget.startsWith('tab:')) {
      this.setTab(widget.slice(4) as SettingsTab);
      return;
    }
    const sep = widget.indexOf(':', 2);
    const id = sep < 0 ? widget : widget.slice(0, sep);
    const dir: 1 | -1 = widget.endsWith(':dec') ? -1 : 1;
    const slot = this.slotFor(id);
    if (slot === undefined) return;
    const row = slot.row;
    if (row.kind === 'choice') {
      this.commit(stepSetting(this.settings, row, dir));
    } else if (row.kind === 'toggle') {
      const on = !(this.settings[row.key] as boolean);
      // Leaving seated mode returns to the real standing height.
      if (row.key === 'seated' && !on) this.commit(validateSettings({ ...this.settings, seated: false, heightOffset: 0 }));
      else this.commit(setSetting(this.settings, row.key, on));
    } else if (row.kind === 'action' && row.id === 'calibrate') {
      this.calibrate();
    }
  }

  /** Starts the countdown; the head height is averaged over it (a lean or a glance at the panel does not skew it). */
  private calibrate(): void {
    if (this.headY === null) {
      this.status = 'Head height unknown: put the headset on and try again.';
      this.markDirty();
      return;
    }
    this.calLeft = CALIBRATE_SECONDS;
    this.calSum = 0;
    this.calCount = 0;
    this.status = this.countdownText();
    this.markDirty();
  }

  private finishCalibration(): void {
    const mean = this.calCount > 0 ? this.calSum / this.calCount : this.headY;
    if (mean === null) return;
    const offset = calibratedHeightOffset(mean);
    this.status = `Seated mode on, height offset ${offset >= 0 ? '+' : ''}${offset.toFixed(2)} m.`;
    this.commit(validateSettings({ ...this.settings, seated: true, heightOffset: offset }));
  }

  get calibrating(): boolean {
    return this.calLeft > 0;
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    this.drawFrame(ctx, 'SETTINGS');
    for (const t of this.layout.tabs) {
      const id = t.id.slice(4) as SettingsTab;
      const active = id === this.tab;
      this.drawAction(ctx, t, TAB_LABEL[id], this.stateOf(t.id), active);
      if (active) {
        ctx.fillStyle = UI_COLORS.accent;
        ctx.fillRect(t.x + 16, t.y + t.h - 8, t.w - 32, 5);
      }
    }
    for (const { row, rect, id } of this.layout.slots) {
      const w = this.widgets.find((x) => x.id === id) ?? rect;
      const st = this.stateOf(id);
      if (row.kind === 'choice') {
        const cur = this.settings[row.key] as string | number;
        const text = row.format ? row.format(cur, this.settings) : (row.options.find((o) => o.value === cur)?.text ?? String(cur));
        this.drawChoice(ctx, w, row.label, text, st);
      } else if (row.kind === 'slider') {
        const v = this.settings[row.key] as number;
        drawSlider(ctx, w, row.label, fraction(v, row.min, row.max), row.format(v), st);
        if (w.enabled === false) this.dim(ctx, w);
      } else if (row.kind === 'toggle') {
        drawToggle(ctx, w, row.label, this.settings[row.key] as boolean, st);
      } else {
        this.drawAction(ctx, w, this.calLeft > 0 ? `CALIBRATING ${Math.ceil(this.calLeft)}...` : row.label, st);
      }
      if (row.kind === 'choice' && w.enabled === false) this.dim(ctx, w);
    }
    this.drawAction(ctx, this.layout.back, 'BACK', this.stateOf('back'));
    const armed = this.resetLeft > 0;
    this.drawAction(ctx, this.layout.reset, armed ? 'CONFIRM RESET?' : 'RESET DEFAULTS', this.stateOf('reset'), false, armed);
    const note = this.status !== '' ? this.status : TAB_NOTE[this.tab];
    if (note !== '') {
      ctx.fillStyle = this.status !== '' ? UI_COLORS.good : UI_COLORS.textDim;
      ctx.font = font(22, false);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const lines = wrapText(ctx, note, 410, 3);
      for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i]!, 600, 692 + i * 26);
    }
  }

  private dim(ctx: CanvasRenderingContext2D, w: Widget): void {
    ctx.fillStyle = 'rgba(8,12,20,0.6)';
    ctx.fillRect(w.x, w.y, w.w, w.h);
  }
}
