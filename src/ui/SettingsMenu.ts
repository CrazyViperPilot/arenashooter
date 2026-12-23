// Settings menu (docs/menu-lobby): every `Settings` field in six groups, each with one line on what it does, seated height
// calibration and "applies later" notes. Emits `onSettingsChanged` with a fresh validated object on every change.
import { LANGUAGE_NAME, LANGUAGES } from '../config/language';
import { defaultSettings, validateSettings, type Settings } from '../config/settings';
import { decimal, t, tr, type MessageKey } from '../i18n/i18n';
import type { MenuIconId } from './menu/icons';
import { body, button, label, MENU, MENU_COLORS, menuFrame, MenuScreen, menuTitle, option, PAD, slider, sliderTrack } from './menu/kit';
import { drawLanguages, languageOf, titleLanguages } from './menu/languages';
import type { PanelSurface } from './Panel';
import { rgba } from './hud/tokens';
import { stepOption } from './UiManager';
import { fraction, sliderValueAt, type Widget } from './widgets';

export interface SettingsMenuCallbacks {
  onSettingsChanged(settings: Settings): void;
  /** Back button / B / Esc: the caller pops the screen. */
  onClose(): void;
}

export type SettingsTab = 'graphics' | 'audio' | 'controls' | 'comfort' | 'gameplay' | 'access';
export const SETTINGS_TABS: readonly SettingsTab[] = ['graphics', 'audio', 'controls', 'comfort', 'gameplay', 'access'];
const TAB: Readonly<Record<SettingsTab, { label: MessageKey; icon: MenuIconId }>> = {
  graphics: { label: 'GRAPHICS', icon: 'graphics' }, audio: { label: 'AUDIO', icon: 'audio' }, controls: { label: 'CONTROLS', icon: 'controls' },
  comfort: { label: 'VR COMFORT', icon: 'comfort' }, gameplay: { label: 'GAMEPLAY', icon: 'gameplay' }, access: { label: 'ACCESSIBILITY', icon: 'access' },
};

type SettingKey = Exclude<keyof Settings, 'version'>;
export interface ChoiceOption { value: string | number; text: string }
/** All texts are English here; the screen translates them. */
interface RowText {
  label: MessageKey;
  /** What it does, in plain words. */
  note: MessageKey;
  enabledWhen?: (s: Settings) => boolean;
}
export type SettingRow = RowText & (
  | { kind: 'choice'; key: SettingKey; options: readonly ChoiceOption[]; format?: (v: string | number, s: Settings) => string; noteOf?: (s: Settings) => MessageKey }
  | { kind: 'slider'; key: SettingKey; min: number; max: number; step: number; format: (v: number) => string }
  | { kind: 'toggle'; key: SettingKey }
  | { kind: 'action'; id: 'calibrate' });

const pct = (v: number): string => `${Math.round(v * 100)}%`;
const opts = (...pairs: (readonly [string | number, string])[]): ChoiceOption[] => pairs.map(([value, text]) => ({ value, text }));

const JUMP_LABEL_RIGHT: Readonly<Record<Settings['jumpButton'], MessageKey>> = { primary: 'A button', offhandTrigger: 'Left trigger', dominantGrip: 'Right grip' };
const JUMP_LABEL_LEFT: Readonly<Record<Settings['jumpButton'], MessageKey>> = { primary: 'X button', offhandTrigger: 'Right trigger', dominantGrip: 'Left grip' };
const QUALITY_NOTE: Readonly<Record<Settings['quality'], MessageKey>> = {
  performance: 'Simple light, coarser baking. For 90 Hz or a warm headset.',
  balanced: 'Full materials and reflections. Made for Quest 3 at 72 Hz.',
  quality: 'Sharper headset picture, shots light the arena. For a fast PC.',
};
const TURN_NOTE: Readonly<Record<Settings['turnMode'], MessageKey>> = { snap: 'The stick turns you in steps.', smooth: 'The stick turns you evenly.' };
const MOVE_NOTE: Readonly<Record<Settings['moveDirection'], MessageKey>> = {
  stick: 'VR: forward is where the turn stick points you.', head: 'VR: forward is where you look, and it turns you.', headFixed: 'VR: forward is where you look, without turning.',
};
const KNOCKBACK_NOTE: Readonly<Record<Settings['knockback'], MessageKey>> = {
  off: 'Hits and blasts never push you.', reduced: 'Half the push. Easier on the stomach in VR.', full: 'Full push. Needed for high rocket jumps.',
};

export const SETTINGS_ROWS: Readonly<Record<SettingsTab, readonly SettingRow[]>> = {
  graphics: [
    {
      kind: 'choice', key: 'quality', label: 'Quality', note: QUALITY_NOTE.balanced, noteOf: (s) => QUALITY_NOTE[s.quality],
      options: opts(['performance', 'Performance'], ['balanced', 'Balanced'], ['quality', 'Quality']),
    },
    { kind: 'choice', key: 'refreshRate', label: 'Refresh rate', note: 'Pictures per second in the headset. 90 Hz needs more power.', options: opts([72, '72 Hz'], [90, '90 Hz']) },
    { kind: 'toggle', key: 'showStats', label: 'Show stats', note: 'Frame rate and render load in a corner of the browser window.' },
  ],
  audio: [
    { kind: 'slider', key: 'masterVolume', label: 'Master volume', note: 'Everything you hear.', min: 0, max: 1, step: 0.05, format: pct },
    { kind: 'slider', key: 'sfxVolume', label: 'Effects', note: 'Weapons, hits, steps and pickups.', min: 0, max: 1, step: 0.05, format: pct },
    { kind: 'slider', key: 'announcerVolume', label: 'Announcer', note: 'The voice that calls streaks, leads and the last minutes.', min: 0, max: 1, step: 0.05, format: pct },
    { kind: 'slider', key: 'ambienceVolume', label: 'Ambience', note: 'Machines, wind and rain of the arena.', min: 0, max: 1, step: 0.05, format: pct },
  ],
  controls: [
    { kind: 'choice', key: 'dominantHand', label: 'Weapon hand', note: 'VR: this hand aims, fires and turns, the other one moves.', options: opts(['left', 'Left'], ['right', 'Right']) },
    {
      kind: 'choice', key: 'jumpButton', label: 'Jump button', note: 'VR: with the grip as jump, the main button swaps weapons.',
      options: opts(['primary', 'A button'], ['offhandTrigger', 'Left trigger'], ['dominantGrip', 'Right grip']),
      format: (v, s) => (s.dominantHand === 'left' ? JUMP_LABEL_LEFT : JUMP_LABEL_RIGHT)[v as Settings['jumpButton']] ?? String(v),
    },
    {
      kind: 'choice', key: 'moveDirection', label: 'Move direction', note: MOVE_NOTE.stick, noteOf: (s) => MOVE_NOTE[s.moveDirection],
      options: opts(['stick', 'Stick'], ['head', 'Gaze + turn'], ['headFixed', 'Gaze']),
    },
    { kind: 'slider', key: 'haptics', label: 'Haptics', note: 'How strongly the controllers shake.', min: 0, max: 1, step: 0.05, format: pct },
    { kind: 'slider', key: 'mouseSensitivity', label: 'Mouse speed', note: 'Desktop: how far a mouse movement turns the view.', min: 0.1, max: 5, step: 0.1, format: (v) => decimal(v, 1) },
    { kind: 'toggle', key: 'invertY', label: 'Invert Y', note: 'Desktop: mouse forward looks down.' },
  ],
  comfort: [
    { kind: 'choice', key: 'turnMode', label: 'Turning', note: TURN_NOTE.snap, noteOf: (s) => TURN_NOTE[s.turnMode], options: opts(['snap', 'Snap'], ['smooth', 'Smooth']) },
    { kind: 'choice', key: 'snapAngleDeg', label: 'Snap angle', note: 'Degrees of one turning step.', options: opts([30, '30'], [45, '45'], [60, '60'], [90, '90']), enabledWhen: (s) => s.turnMode === 'snap' },
    { kind: 'toggle', key: 'snapBlink', label: 'Snap blink', note: 'Darkens the edges for each step.', enabledWhen: (s) => s.turnMode === 'snap' },
    {
      kind: 'slider', key: 'smoothTurnDegPerSec', label: 'Turn speed', note: 'Smooth turning and turning by gaze.', min: 60, max: 180, step: 10,
      format: (v) => t('{n} deg/s', { n: Math.round(v) }), enabledWhen: (s) => s.turnMode === 'smooth' || s.moveDirection === 'head',
    },
    { kind: 'choice', key: 'vignette', label: 'Vignette', note: 'Darkens the edges while you move.', options: opts(['off', 'Off'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']) },
    { kind: 'toggle', key: 'seated', label: 'Seated play', note: 'Raises you to standing height.' },
    { kind: 'slider', key: 'heightOffset', label: 'Height offset', note: 'Added to your real eye height.', min: -0.5, max: 1, step: 0.05, format: (v) => `${v >= 0 ? '+' : ''}${decimal(v, 2)} m` },
    { kind: 'action', id: 'calibrate', label: 'Seated height', note: 'Sit upright and look ahead for 3 s.' },
  ],
  gameplay: [
    {
      kind: 'choice', key: 'knockback', label: 'Knockback', note: KNOCKBACK_NOTE.reduced, noteOf: (s) => KNOCKBACK_NOTE[s.knockback],
      options: opts(['off', 'Off'], ['reduced', 'Reduced'], ['full', 'Full']),
    },
    { kind: 'choice', key: 'autoSwitch', label: 'Auto-switch', note: 'Draw a weapon the moment you pick it up.', options: opts(['never', 'Never'], ['better', 'If better'], ['always', 'Always']) },
    { kind: 'choice', key: 'reticle', label: 'Reticle', note: 'Mark on the spot your weapon points at.', options: opts(['off', 'Off'], ['dot', 'On']) },
    { kind: 'choice', key: 'reticleStyle', label: 'Reticle shape', note: 'A shape of its own for every weapon, or a plain dot.', options: opts(['weapon', 'Per weapon'], ['dot', 'Dot']), enabledWhen: (s) => s.reticle !== 'off' },
    { kind: 'toggle', key: 'christmas', label: 'Christmas mode', note: 'Santa hats, snowballs and music.' },
  ],
  access: [
    {
      kind: 'choice', key: 'language', label: 'Language', note: 'All texts and the announcer. Also at the top of every menu.',
      options: LANGUAGES.map((l) => ({ value: l, text: LANGUAGE_NAME[l] })),
    },
    { kind: 'toggle', key: 'subtitles', label: 'Subtitles', note: 'Shows what the announcer says.' },
    { kind: 'choice', key: 'botPalette', label: 'Bot colours', note: 'Matched to each arena, or safe with colour blindness.', options: opts(['standard', 'Standard'], ['colorblind', 'Colour-blind']) },
    { kind: 'slider', key: 'hudScale', label: 'HUD size', note: 'Displays, wrist panel and messages.', min: 0.8, max: 1.3, step: 0.05, format: pct },
    { kind: 'choice', key: 'hudContrast', label: 'HUD contrast', note: 'High: darker plates and stronger outlines.', options: opts(['standard', 'Standard'], ['high', 'High']) },
    { kind: 'toggle', key: 'reducedMotion', label: 'Reduce motion', note: 'Displays and menus without moving or pulsing parts.' },
  ],
};

/** Reminder in the foot row of a group. */
const TAB_NOTE: Readonly<Record<SettingsTab, MessageKey | ''>> = {
  graphics: 'A match keeps its quality until the next one starts.',
  audio: '',
  controls: '',
  comfort: 'Hold the Meta button to recenter the view.',
  gameplay: 'Christmas outfits arrive with the next match.',
  access: 'Bot colours change with the next match.',
};

/** Stored values that show as another option: the beam of an early version never shipped. */
const SHOWN_AS: Readonly<Partial<Record<string, string>>> = { dotBeam: 'dot' };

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

/** `cells` are the directly selectable values of a choice or toggle, `control` the whole right-hand area of the row. */
export interface SettingsSlot { row: SettingRow; id: string; rect: Widget; control: Widget; cells: { widget: Widget; value: string | number | boolean; text: string }[] }
export interface SettingsLayout { tabs: Widget[]; slots: SettingsSlot[]; back: Widget; reset: Widget }

const TOP = 128, SPACE = 624, LIST_W = 284, ROW_X = 344, CONTROL_W = 580;

/** Rectangles for one group (canvas px). Rows share the height, so short groups breathe and the longest one still fits. */
export function settingsLayout(tab: SettingsTab): SettingsLayout {
  const tabs: Widget[] = SETTINGS_TABS.map((t, i) => ({ id: `tab:${t}`, x: PAD, y: TOP + i * 104, w: LIST_W, h: 92 }));
  const rows = SETTINGS_ROWS[tab], pitch = Math.min(104, SPACE / rows.length), right = MENU.w - PAD;
  const slots = rows.map((row, i): SettingsSlot => {
    const id = row.kind === 'action' ? `a:${row.id}` : `s:${row.key}`;
    const y = TOP + i * pitch, h = pitch - 6, ch = Math.min(68, h - 6), x = right - CONTROL_W - 10;
    const control: Widget = { id, x, y: y + (h - ch) / 2, w: CONTROL_W, h: ch };
    const values: (readonly [string | number | boolean, string])[] = row.kind === 'choice' ? row.options.map((o) => [o.value, o.text] as const)
      : row.kind === 'toggle' ? [[false, 'OFF'], [true, 'ON']] : [];
    const w = Math.floor((CONTROL_W - 2 * (values.length - 1)) / values.length);
    return {
      row, id, control, rect: { id, x: ROW_X, y, w: right - ROW_X, h },
      cells: values.map(([value, text], k) => ({ value, text, widget: { id: `${id}:${String(value)}`, x: x + k * (w + 2), y: control.y, w, h: ch } })),
    };
  });
  return { tabs, slots, back: { id: 'back', x: PAD, y: 768, w: LIST_W, h: 92 }, reset: { id: 'reset', x: ROW_X, y: 768, w: 360, h: 92 } };
}

// ---------------------------------------------------------------------------------------------------------------

export class SettingsMenu extends MenuScreen {
  private settings: Settings;
  private tab: SettingsTab = 'graphics';
  private layout: SettingsLayout;
  private headY: number | null = null;
  private status = '';
  /** Seated calibration countdown (s left, 0 = idle) and the running mean of the head height. */
  private calLeft = 0;
  private calSum = 0;
  private calCount = 0;
  /** "Reset to defaults" confirm window (s left, 0 = not armed). */
  private resetLeft = 0;

  constructor(private readonly cb: SettingsMenuCallbacks, settings: Settings, surface?: PanelSurface) {
    super({ name: 'ui.settingsMenu', surface });
    this.settings = settings;
    this.layout = settingsLayout(this.tab);
    this.rebuildWidgets();
  }

  get focusStart(): string {
    return `tab:${this.tab}`;
  }

  getSettings(): Settings {
    return this.settings;
  }

  /** Sync after settings changed elsewhere (rules screen, loaded from storage). */
  setSettings(s: Settings): void {
    if (s.language !== this.settings.language) this.status = '';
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
    return t('Sit upright and look straight ahead... {n}', { n: Math.ceil(this.calLeft) });
  }

  private disarmReset(): void {
    if (this.resetLeft === 0) return;
    this.resetLeft = 0;
    this.markDirty();
  }

  private rowEnabled(row: SettingRow): boolean {
    return row.enabledWhen === undefined || row.enabledWhen(this.settings);
  }

  private rebuildWidgets(): void {
    const ws: Widget[] = [...this.layout.tabs];
    for (const { row, control, cells } of this.layout.slots) {
      const list = cells.length > 0 ? cells.map((c) => c.widget) : [control];
      ws.push(...(this.rowEnabled(row) ? list : list.map((w) => ({ ...w, enabled: false }))));
    }
    ws.push(this.layout.back, this.layout.reset, ...titleLanguages());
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
    if (slot === undefined || slot.row.kind !== 'slider') return;
    const { x0, x1 } = sliderTrack(slot.control);
    this.applySlider(slot.row, sliderValueAt(px, x0, x1, slot.row.min, slot.row.max, slot.row.step));
  }

  onDrag(widget: string, px: number): void {
    this.onPress(widget, px);
  }

  /** Arrow keys on a focused slider move it by one step. */
  onAdjust(widget: string, dir: 1 | -1): boolean {
    const row = this.slotFor(widget)?.row;
    if (row === undefined || row.kind !== 'slider') return false;
    this.applySlider(row, Math.min(row.max, Math.max(row.min, (this.settings[row.key] as number) + dir * row.step)));
    return true;
  }

  private applySlider(row: Extract<SettingRow, { kind: 'slider' }>, value: number): void {
    const rounded = Math.round(value * 1000) / 1000;
    if (rounded === this.settings[row.key]) return;
    this.commit(setSetting(this.settings, row.key, rounded));
  }

  onClick(widget: string): void {
    const language = languageOf(widget);
    if (language !== null) {
      this.onLanguage(language);
      return;
    }
    if (widget === 'back') {
      this.onBack();
      return;
    }
    if (widget === 'reset') {
      if (this.resetLeft > 0) {
        this.resetLeft = 0;
        this.calLeft = 0;
        this.status = t('All settings reset to defaults.');
        this.commit({ ...defaultSettings(), language: this.settings.language }); // never leave the player with a menu they cannot read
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
    if (widget === 'a:calibrate') {
      this.calibrate();
      return;
    }
    for (const { row, cells } of this.layout.slots) {
      const cell = cells.find((c) => c.widget.id === widget);
      if (cell === undefined || row.kind === 'action') continue;
      if (this.isChosen(row.key, cell.value)) return;
      // Leaving seated mode returns to the real standing height.
      if (row.key === 'seated' && cell.value === false) this.commit(validateSettings({ ...this.settings, seated: false, heightOffset: 0 }));
      else this.commit(setSetting(this.settings, row.key, cell.value));
      return;
    }
  }

  private isChosen(key: SettingKey, value: string | number | boolean): boolean {
    const cur = this.settings[key];
    return cur === value || (typeof cur === 'string' && SHOWN_AS[cur] === value);
  }

  /** Starts the countdown; the head height is averaged over it (a lean or a glance at the panel does not skew it). */
  private calibrate(): void {
    if (this.headY === null) {
      this.status = t('Head height unknown: put the headset on and try again.');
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
    this.status = t('Seated mode on, height offset {offset} m.', { offset: `${offset >= 0 ? '+' : ''}${decimal(offset, 2)}` });
    this.commit(validateSettings({ ...this.settings, seated: true, heightOffset: offset }));
  }

  get calibrating(): boolean {
    return this.calLeft > 0;
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    const C = MENU_COLORS;
    menuFrame(ctx, 0, 0, MENU.w, MENU.h);
    menuTitle(ctx, 'settings', t('SETTINGS'), t('Saved at once on this device.'));
    drawLanguages(ctx, this.widgets, 'code', (id) => this.look(id));
    for (const w of this.layout.tabs) {
      const id = w.id.slice(4) as SettingsTab;
      button(ctx, w, { label: t(TAB[id].label), icon: TAB[id].icon, kind: id === this.tab ? 'primary' : 'quiet', size: 22 }, this.look(w.id));
    }
    this.layout.slots.forEach((slot, i) => this.drawRow(ctx, slot, i));
    const armed = this.resetLeft > 0;
    button(ctx, this.layout.back, { label: t('BACK'), icon: 'back', kind: 'quiet', size: 26 }, this.look('back'));
    button(ctx, this.layout.reset, { label: t(armed ? 'REALLY RESET ALL?' : 'RESET DEFAULTS'), icon: 'reset', kind: armed ? 'danger' : 'quiet', size: 22 }, this.look('reset'));
    const text = this.status !== '' ? this.status : tr(TAB_NOTE[this.tab]);
    if (text !== '') body(ctx, text, 744, 808, 17, MENU.w - PAD - 760, this.status !== '' ? C.health : C.inkDim, 2);
  }

  private drawRow(ctx: CanvasRenderingContext2D, slot: SettingsSlot, i: number): void {
    const C = MENU_COLORS, { row, rect, control, cells } = slot, on = this.rowEnabled(row), room = control.x - rect.x - 34;
    if (i % 2 === 0) {
      ctx.fillStyle = rgba(C.steel, 0.06);
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    }
    const lines = rect.h > 84 ? 2 : 1, top = rect.y + (rect.h - (lines === 2 ? 76 : 52)) / 2;
    label(ctx, t(row.label), rect.x + 20, top + 23, 22, room, on ? C.ink : rgba(C.inkDim, 0.6), { weight: 0.18 });
    const note = row.kind === 'choice' && row.noteOf !== undefined ? row.noteOf(this.settings) : row.note;
    body(ctx, t(note), rect.x + 18, top + 50, 15, room, on ? C.inkDim : rgba(C.inkDim, 0.55), lines);
    if (row.kind === 'slider') {
      const v = this.settings[row.key] as number;
      slider(ctx, on ? control : { ...control, enabled: false }, fraction(v, row.min, row.max), row.format(v), this.look(slot.id));
    } else if (row.kind === 'action') {
      button(ctx, control, { label: this.calLeft > 0 ? t('HOLD STILL {s}', { s: Math.ceil(this.calLeft) }) : t('CALIBRATE'), icon: 'comfort', size: 22, center: true }, this.look(slot.id));
    } else {
      for (const c of cells) {
        const text = row.kind === 'choice' && row.format !== undefined ? row.format(c.value as string | number, this.settings) : c.text;
        option(ctx, on ? c.widget : { ...c.widget, enabled: false }, tr(text), this.isChosen(row.key, c.value), this.look(c.widget.id), 19);
      }
    }
  }
}
