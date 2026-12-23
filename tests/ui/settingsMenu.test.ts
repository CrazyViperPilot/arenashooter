import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PlaneGeometry, Vector3 } from 'three';
import { DEFAULT_SETTINGS, defaultSettings, type Settings } from '../../src/config/settings';
import { createInputActions } from '../../src/input/InputActions';
import { MAPS } from '../../src/maps/registry';
import { UiManager, type UiSpace } from '../../src/ui/UiManager';
import { CALIBRATE_SECONDS, RESET_CONFIRM_SECONDS, SETTINGS_ROWS, SETTINGS_TABS, settingsLayout, SettingsMenu } from '../../src/ui/SettingsMenu';
import { stepperHalves } from '../../src/ui/widgets';
import { blurbLines, cardBlurb, CARD_BLURB_LINES, CARD_BLURB_PX, CARD_BLURB_Y, CARD_PAD, CARD_TEXT_X, CARD_THUMB, mainMenuLayout } from '../../src/ui/MainMenu';

const ctxStub = new Proxy({}, {
  get: (_t, k) => (k === 'measureText' ? (s: string) => ({ width: s.length * 12 }) : () => undefined),
  set: () => true,
});
beforeAll(() => {
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctxStub }) });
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
    const w = [...l.tabs, ...l.slots.flatMap((s) => [s.rect, stepperHalves(s.rect).left, stepperHalves(s.rect).right]), l.back, l.reset].find((x) => x.id === id)!;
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
  it('every tab fits: reset button inside the panel, <= 10 rows, 4 tabs', () => {
    expect(SETTINGS_TABS).toHaveLength(4);
    for (const tab of SETTINGS_TABS) {
      const l = settingsLayout(tab);
      expect(l.slots.length).toBeLessThanOrEqual(10);
      expect(l.reset.x + l.reset.w).toBeLessThanOrEqual(1024);
      expect(l.reset.y + l.reset.h).toBeLessThanOrEqual(768);
      expect(l.reset.x).toBeGreaterThanOrEqual(l.back.x + l.back.w); // no overlap with BACK
      expect(l.reset.w).toBeGreaterThanOrEqual(64);
    }
    expect(SETTINGS_ROWS.graphics.some((r) => r.kind === 'choice' && r.key === 'botPalette')).toBe(true);
  });

  it('reset to defaults needs a second click inside the window and restores every field', () => {
    const { menu, out, frame, click } = rig();
    click('s:seated');
    click('s:vignette:inc');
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
    click('s:seated');
    expect(out.at(-1)!.seated).toBe(true);
    click('s:heightOffset'); // slider press: any value
    const withOffset = { ...out.at(-1)! };
    expect(withOffset.seated).toBe(true);
    click('s:seated');
    expect(out.at(-1)!.seated).toBe(false);
    expect(out.at(-1)!.heightOffset).toBe(0);
  });

  it('calibration averages the head height over the countdown and is cancelled by a tab change', () => {
    const { menu, out, frame, click, a } = rig();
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

  it('bot colour option cycles standard <-> colorblind', () => {
    const { menu, out, click } = rig();
    menu.setTab('graphics');
    click('s:botPalette:inc');
    expect(out.at(-1)!.botPalette).toBe('colorblind');
    click('s:botPalette:inc');
    expect(out.at(-1)!.botPalette).toBe('standard');
  });

  it('jump button option in controls cycles primary -> offhandTrigger -> dominantGrip -> primary', () => {
    const { menu, out, click } = rig();
    menu.setTab('controls');
    click('s:jumpButton:inc');
    expect(out.at(-1)!.jumpButton).toBe('offhandTrigger');
    click('s:jumpButton:inc');
    expect(out.at(-1)!.jumpButton).toBe('dominantGrip');
    click('s:jumpButton:inc');
    expect(out.at(-1)!.jumpButton).toBe('primary');
    click('s:jumpButton:dec');
    expect(out.at(-1)!.jumpButton).toBe('dominantGrip');
  });

  it('move direction option in comfort cycles stick -> head -> headFixed -> stick', () => {
    const { out, click } = rig();
    click('s:moveDirection:inc');
    expect(out.at(-1)!.moveDirection).toBe('head');
    click('s:moveDirection:inc');
    expect(out.at(-1)!.moveDirection).toBe('headFixed');
    click('s:moveDirection:inc');
    expect(out.at(-1)!.moveDirection).toBe('stick');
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

describe('lobby map cards', () => {
  const measure = (t: string): number => t.length * 10.5; // ~ 20 px bold sans

  it('cards stay clear of the first stepper row and the blurb block fits inside the card', () => {
    for (const l of [mainMenuLayout(false), mainMenuLayout(true), mainMenuLayout(true, 1)]) for (const c of l.cards) {
      expect(c.y + c.h).toBeLessThanOrEqual(l.rows[0]!.rect.y - 4);
      expect(CARD_BLURB_Y + CARD_BLURB_PX / 2 + 4).toBeLessThanOrEqual(c.h);
      expect(CARD_THUMB + 2 * 8).toBeLessThanOrEqual(c.h);
    }
  });

  it('keeps all six cards wide enough for arena names of 24 px or more', () => {
    for (const page of [0, 1]) for (const c of mainMenuLayout(true, page).cards) {
      expect(MAPS[c.mapId].name.length * 24 * 0.68).toBeLessThanOrEqual(c.w - CARD_TEXT_X - CARD_PAD); // ~ bold sans capitals
    }
  });

  it('every arena description is shortened at a clause, fits in the lines and keeps a full stop', () => {
    for (const c of [...mainMenuLayout(false).cards, ...mainMenuLayout(true, 1).cards]) {
      const lines = cardBlurb(measure, c.mapId, c.w - CARD_TEXT_X - CARD_PAD);
      expect(lines.length).toBeGreaterThan(0);
      expect(lines.length).toBeLessThanOrEqual(CARD_BLURB_LINES);
      for (const ln of lines) expect(measure(ln)).toBeLessThanOrEqual(c.w - CARD_TEXT_X - CARD_PAD);
      expect(lines.at(-1)!.endsWith('.')).toBe(true);
      expect(lines.join(' ').endsWith('...')).toBe(false);
    }
  });

  it('blurbLines: short text untouched, unbreakable overflow gets an ellipsis', () => {
    expect(blurbLines(measure, 'Small arena.', 300, 3)).toEqual(['Small arena.']);
    const l = blurbLines(measure, 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen', 150, 2);
    expect(l.length).toBeLessThanOrEqual(2);
    expect(l.at(-1)!.endsWith('...')).toBe(true);
    expect(measure(l.at(-1)!)).toBeLessThanOrEqual(150);
  });
});
