import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PlaneGeometry, Vector3 } from 'three';
import { DEFAULT_SETTINGS, defaultSettings, type Settings } from '../../src/config/settings';
import { createInputActions } from '../../src/input/InputActions';
import { UiManager, type UiSpace } from '../../src/ui/UiManager';
import { CALIBRATE_SECONDS, RESET_CONFIRM_SECONDS, SETTINGS_ROWS, SETTINGS_TABS, settingsLayout, SettingsMenu } from '../../src/ui/SettingsMenu';
import { MENU } from '../../src/ui/menu/kit';
import { documentStub } from './canvasStub';

beforeAll(() => {
  vi.stubGlobal('document', documentStub);
});
afterAll(() => {
  vi.unstubAllGlobals();
});
const identity: UiSpace = { trackingToWorld: (p, o) => o.copy(p), trackingDirToWorld: (d, o) => o.copy(d) };

function rig() {
  const ui = new UiManager({});
  const a = createInputActions();
  a.head.valid = true;
  a.head.position.set(0, 1.6, 0);
  a.pointer.valid = true;
  const out: Settings[] = [];
  const menu = new SettingsMenu({ onSettingsChanged: (s) => out.push(s), onClose: () => {} }, { ...DEFAULT_SETTINGS });
  ui.push(menu);
  const frame = (press: boolean, held: boolean, dt = 1 / 72): void => {
    a.pointer.selectPressed = press;
    a.pointer.selectHeld = held;
    ui.update(dt, a, identity);
  };
  const click = (id: string): void => {
    // `reset` / tab buttons are fixed rects; slots come from the layout of the current tab.
    const l = settingsLayout(menu.currentTab);
    const w = [...l.tabs, ...l.slots.flatMap((s) => [s.control, ...s.cells.map((c) => c.widget)]), l.back, l.reset].find((x) => x.id === id)!;
    const panel = menu.panel;
    const g = panel.mesh.geometry as PlaneGeometry;
    const px = w.x + w.w / 2, py = w.y + w.h / 2;
    const target = new Vector3((px / panel.widthPx - 0.5) * g.parameters.width, (0.5 - py / panel.heightPx) * g.parameters.height, 0).applyMatrix4(panel.mesh.matrixWorld);
    a.pointer.origin.set(0.3, 1.2, 0);
    a.pointer.direction.copy(target).sub(a.pointer.origin).normalize();
    frame(false, false);
    frame(true, true);
    frame(false, false);
  };
  frame(false, false);
  return { menu, out, frame, click, a };
}

describe('settings menu (T5.3)', () => {
  it('every tab fits: reset button inside the panel, <= 8 rows, 6 tabs', () => {
    expect(SETTINGS_TABS).toHaveLength(6);
    for (const tab of SETTINGS_TABS) {
      const l = settingsLayout(tab);
      expect(l.slots.length).toBeLessThanOrEqual(8);
      expect(l.reset.x + l.reset.w).toBeLessThanOrEqual(MENU.w);
      expect(l.reset.y + l.reset.h).toBeLessThanOrEqual(MENU.h);
      expect(l.reset.x).toBeGreaterThanOrEqual(l.back.x + l.back.w); // no overlap with BACK
      expect(l.reset.w).toBeGreaterThanOrEqual(64);
    }
    expect(SETTINGS_ROWS.access.some((r) => r.kind === 'choice' && r.key === 'botPalette')).toBe(true);
  });

  it('reset to defaults needs a second click inside the window and restores every field', () => {
    const { menu, out, frame, click } = rig();
    click('tab:comfort');
    click('s:seated:true');
    click('s:vignette:high');
    expect(out.at(-1)!.seated).toBe(true);
    const n = out.length;
    click('reset');
    expect(out).toHaveLength(n); // armed only
    for (let i = 0; i < (RESET_CONFIRM_SECONDS + 0.5) * 72; i++) frame(false, false);
    click('reset');
    expect(out).toHaveLength(n); // window expired: armed again, not applied
    click('reset');
    expect(out).toHaveLength(n + 1);
    expect(out.at(-1)).toEqual(defaultSettings());
    expect(menu.getSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('turning seated mode off returns to the real height', () => {
    const { out, click } = rig();
    click('tab:comfort');
    click('s:seated:true');
    expect(out.at(-1)!.seated).toBe(true);
    click('s:heightOffset'); // slider press: any value
    const withOffset = { ...out.at(-1)! };
    expect(withOffset.seated).toBe(true);
    click('s:seated:false');
    expect(out.at(-1)!.seated).toBe(false);
    expect(out.at(-1)!.heightOffset).toBe(0);
  });

  it('calibration averages the head height over the countdown and is cancelled by a tab change', () => {
    const { menu, out, frame, click, a } = rig();
    menu.setTab('comfort');
    menu.setHeadHeight(1.2);
    click('a:calibrate');
    expect(menu.calibrating).toBe(true);
    // head sinks and rises: the mean (1.2 + 1.0)/2 = 1.1 -> offset +0.5
    for (let i = 0; i < CALIBRATE_SECONDS * 72 + 2; i++) {
      menu.setHeadHeight(i < (CALIBRATE_SECONDS * 72) / 2 ? 1.2 : 1.0);
      frame(false, false);
    }
    void a;
    expect(menu.calibrating).toBe(false);
    expect(out.at(-1)!.seated).toBe(true);
    expect(out.at(-1)!.heightOffset).toBeCloseTo(0.5, 1);

    const n = out.length;
    click('a:calibrate');
    expect(menu.calibrating).toBe(true);
    menu.setTab('audio');
    for (let i = 0; i < 4 * 72; i++) frame(false, false);
    expect(menu.calibrating).toBe(false);
    expect(out).toHaveLength(n);
  });

  it('every choice of every group can be selected directly', () => {
    for (const tab of SETTINGS_TABS) {
      for (const slot of settingsLayout(tab).slots) {
        if (slot.row.kind !== 'choice' && slot.row.kind !== 'toggle') continue;
        const { menu, out, click } = rig();
        menu.setTab(tab);
        const key = slot.row.key;
        // the current value last, so every click changes something
        const now = menu.getSettings()[key], cells = [...slot.cells].sort((a, b) => Number(a.value === now) - Number(b.value === now));
        for (const c of cells) {
          click(c.widget.id);
          expect(out.at(-1)![key], c.widget.id).toBe(c.value);
        }
      }
    }
  });

  it('jump button names follow the weapon hand', () => {
    const row = SETTINGS_ROWS.controls.find((r) => r.kind === 'choice' && r.key === 'jumpButton')!;
    const text = (hand: Settings['dominantHand']): string[] => (row.kind === 'choice' ? row.options.map((o) => row.format!(o.value, { ...DEFAULT_SETTINGS, dominantHand: hand })) : []);
    expect(text('right')).toEqual(['A button', 'Left trigger', 'Right grip']);
    expect(text('left')).toEqual(['X button', 'Right trigger', 'Left grip']);
  });

  it('a stored reticle beam shows as on, and stays until something else is chosen', () => {
    const { menu, out, click } = rig();
    menu.setSettings({ ...DEFAULT_SETTINGS, reticle: 'dotBeam' });
    menu.setTab('gameplay');
    click('s:reticle:dot');
    expect(out).toHaveLength(0);
    click('s:reticle:off');
    expect(out.at(-1)!.reticle).toBe('off');
  });

  it('arrow keys move a slider by one step and stop at its ends', () => {
    const { menu, out } = rig();
    menu.setTab('audio');
    expect(menu.onAdjust('s:masterVolume', -1)).toBe(true);
    expect(out.at(-1)!.masterVolume).toBeCloseTo(DEFAULT_SETTINGS.masterVolume - 0.05);
    for (let i = 0; i < 40; i++) menu.onAdjust('s:masterVolume', 1);
    expect(out.at(-1)!.masterVolume).toBe(1);
    expect(menu.onAdjust('tab:audio', 1)).toBe(false);
  });
});

describe('turn speed row', () => {
  it('is adjustable for smooth turning and for turning with the gaze', () => {
    const row = SETTINGS_ROWS.comfort.find((r) => r.kind === 'slider' && r.key === 'smoothTurnDegPerSec')!;
    const on = (over: Partial<Settings>): boolean => row.kind === 'slider' && row.enabledWhen!({ ...DEFAULT_SETTINGS, ...over });
    expect(on({ turnMode: 'snap', moveDirection: 'stick' })).toBe(false);
    expect(on({ turnMode: 'snap', moveDirection: 'headFixed' })).toBe(false);
    expect(on({ turnMode: 'smooth', moveDirection: 'stick' })).toBe(true);
    expect(on({ turnMode: 'snap', moveDirection: 'head' })).toBe(true);
  });
});
