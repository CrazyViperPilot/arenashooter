// Settings menu (TASKS T3.6): every `Settings` field in four tabs (Comfort / Controls / Graphics / Audio), seated height
// calibration, "applies on next Enter VR" note. Emits `onSettingsChanged` with a fresh validated object on every change.
import { validateSettings, type Settings } from '../config/settings';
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
  | { kind: 'choice'; key: SettingKey; label: string; options: readonly ChoiceOption[]; enabledWhen?: (s: Settings) => boolean }
  | { kind: 'slider'; key: SettingKey; label: string; min: number; max: number; step: number; format: (v: number) => string; enabledWhen?: (s: Settings) => boolean }
  | { kind: 'toggle'; key: SettingKey; label: string }
  | { kind: 'action'; id: 'calibrate'; label: string };

const pct = (v: number): string => `${Math.round(v * 100)}%`;
const opts = (...pairs: (readonly [string | number, string])[]): ChoiceOption[] => pairs.map(([value, text]) => ({ value, text }));

export const SETTINGS_ROWS: Readonly<Record<SettingsTab, readonly SettingRow[]>> = {
  comfort: [
    { kind: 'choice', key: 'turnMode', label: 'Turn mode', options: opts(['snap', 'Snap'], ['smooth', 'Smooth']) },
    { kind: 'choice', key: 'snapAngleDeg', label: 'Snap angle', options: opts([30, '30\u00b0'], [45, '45\u00b0'], [60, '60\u00b0'], [90, '90\u00b0']), enabledWhen: (s) => s.turnMode === 'snap' },
    { kind: 'toggle', key: 'snapBlink', label: 'Snap-turn blink' },
    { kind: 'slider', key: 'smoothTurnDegPerSec', label: 'Turn speed', min: 60, max: 180, step: 10, format: (v) => `${Math.round(v)}\u00b0/s`, enabledWhen: (s) => s.turnMode === 'smooth' },
    { kind: 'choice', key: 'vignette', label: 'Comfort vignette', options: opts(['off', 'Off'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']) },
    { kind: 'choice', key: 'moveDirection', label: 'Move direction', options: opts(['controller', 'Off-hand controller'], ['head', 'Head']) },
    { kind: 'choice', key: 'dominantHand', label: 'Dominant hand', options: opts(['right', 'Right'], ['left', 'Left']) },
    { kind: 'toggle', key: 'seated', label: 'Seated mode' },
    { kind: 'slider', key: 'heightOffset', label: 'Height offset', min: -0.5, max: 1, step: 0.05, format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)} m` },
    { kind: 'action', id: 'calibrate', label: 'Calibrate seated height' },
  ],
  controls: [
    { kind: 'choice', key: 'reticle', label: 'Reticle', options: opts(['dot', 'Dot'], ['dotBeam', 'Dot + beam'], ['off', 'Off']) },
    { kind: 'choice', key: 'knockback', label: 'Knockback', options: opts(['reduced', 'Reduced (comfort)'], ['full', 'Full (rocket jumps)'], ['off', 'Off']) },
    { kind: 'choice', key: 'autoSwitch', label: 'Auto-switch on pickup', options: opts(['better', 'Better weapon'], ['always', 'Always'], ['never', 'Never']) },
    { kind: 'slider', key: 'haptics', label: 'Haptics', min: 0, max: 1, step: 0.05, format: pct },
    { kind: 'slider', key: 'mouseSensitivity', label: 'Mouse sensitivity', min: 0.1, max: 5, step: 0.1, format: (v) => v.toFixed(1) },
    { kind: 'toggle', key: 'invertY', label: 'Invert Y' },
  ],
  graphics: [
    { kind: 'choice', key: 'quality', label: 'Quality', options: opts(['performance', 'Performance'], ['balanced', 'Balanced'], ['quality', 'Quality']) },
    { kind: 'choice', key: 'refreshRate', label: 'Refresh rate', options: opts([72, '72 Hz'], [90, '90 Hz']) },
    { kind: 'toggle', key: 'showStats', label: 'Show stats' },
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
  comfort: 'Seated: sit comfortably, then calibrate to lift your view to standing eye height.',
  controls: 'Mouse options only apply when playing on desktop.',
  graphics: 'Quality and refresh rate apply the next time you Enter VR.',
  audio: '',
};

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
export interface SettingsLayout { tabs: Widget[]; slots: SettingsSlot[]; back: Widget }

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
  return { tabs, slots, back: { id: 'back', x: 24, y: 676, w: 300, h: 80 } };
}

// ---------------------------------------------------------------------------------------------------------------

export class SettingsMenu extends MenuPanel {
  private settings: Settings;
  private tab: SettingsTab = 'comfort';
  private layout: SettingsLayout;
  private headY: number | null = null;
  private status = '';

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
    this.rebuildWidgets();
    this.markDirty();
  }

  get currentTab(): SettingsTab {
    return this.tab;
  }

  onBack(): void {
    this.cb.onClose();
  }

  private rebuildWidgets(): void {
    const ws: Widget[] = [...this.layout.tabs];
    for (const { row, rect } of this.layout.slots) {
      const enabled = row.kind === 'action' || row.kind === 'toggle' || row.enabledWhen === undefined || row.enabledWhen(this.settings);
      const r: Widget = enabled ? rect : { ...rect, enabled: false };
      ws.push(r);
      if (row.kind === 'choice') {
        const { left, right } = stepperHalves(r);
        ws.push(left, right);
      }
    }
    ws.push(this.layout.back);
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
      this.cb.onClose();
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
      this.commit(setSetting(this.settings, row.key, !(this.settings[row.key] as boolean)));
    } else if (row.kind === 'action' && row.id === 'calibrate') {
      this.calibrate();
    }
  }

  private calibrate(): void {
    if (this.headY === null) {
      this.status = 'Head height unknown: put the headset on and try again.';
      this.markDirty();
      return;
    }
    const offset = calibratedHeightOffset(this.headY);
    this.status = `Seated mode on, height offset ${offset >= 0 ? '+' : ''}${offset.toFixed(2)} m.`;
    this.commit(validateSettings({ ...this.settings, seated: true, heightOffset: offset }));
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
        const text = row.options.find((o) => o.value === cur)?.text ?? String(cur);
        this.drawChoice(ctx, w, row.label, text, st);
      } else if (row.kind === 'slider') {
        const v = this.settings[row.key] as number;
        drawSlider(ctx, w, row.label, fraction(v, row.min, row.max), row.format(v), st);
        if (w.enabled === false) this.dim(ctx, w);
      } else if (row.kind === 'toggle') {
        drawToggle(ctx, w, row.label, this.settings[row.key] as boolean, st);
      } else {
        this.drawAction(ctx, w, row.label, st);
      }
      if (row.kind === 'choice' && w.enabled === false) this.dim(ctx, w);
    }
    this.drawAction(ctx, this.layout.back, 'BACK', this.stateOf('back'));
    const note = this.status !== '' ? this.status : TAB_NOTE[this.tab];
    if (note !== '') {
      ctx.fillStyle = this.status !== '' ? UI_COLORS.good : UI_COLORS.textDim;
      ctx.font = font(26, false);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const lines = wrapText(ctx, note, 640, 2);
      for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i]!, 350, 696 + i * 32);
    }
  }

  private dim(ctx: CanvasRenderingContext2D, w: Widget): void {
    ctx.fillStyle = 'rgba(8,12,20,0.6)';
    ctx.fillRect(w.x, w.y, w.w, w.h);
  }
}
