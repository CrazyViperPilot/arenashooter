import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Mesh, PlaneGeometry, Vector3 } from 'three';
import { MAX_BOTS } from '../../src/config/constants';
import { DEFAULT_MATCH, validateMatchConfig, type MatchConfig } from '../../src/config/match';
import { DEFAULT_SETTINGS, validateSettings, type Settings } from '../../src/config/settings';
import { createInputActions, type InputActions } from '../../src/input/InputActions';
import { MAPS } from '../../src/maps/registry';
import { buildMinimap, minimapTransform, worldToMinimap } from '../../src/ui/minimap';
import { createPointerHit, rayPanelHit, yawOfForward } from '../../src/ui/Pointer';
import { angleBetweenYaws, stepClamped, stepOption, UiManager, type UiSoundId, type UiSpace } from '../../src/ui/UiManager';
import {
  buildStartConfig, knockbackScale, mainMenuLayout, MainMenu, stepLimits, stepMatchRow, stepSettingsRow, type MenuRowKey,
} from '../../src/ui/MainMenu';
import {
  calibratedHeightOffset, SETTINGS_ROWS, SETTINGS_TABS, setSetting, settingsLayout, SettingsMenu, stepSetting,
} from '../../src/ui/SettingsMenu';
import { CONFIRM_SECONDS, pauseLayout, PauseMenu } from '../../src/ui/PauseMenu';
import { stepperHalves, type Widget } from '../../src/ui/widgets';

// Panels need `document.createElement('canvas')`; a recording-free stub is enough for logic tests.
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

describe('minimap', () => {
  it('transform fits the bounds uniformly inside the square', () => {
    const map = MAPS.proto;
    const t = minimapTransform(map, 200, 10);
    const a = { x: 0, y: 0 };
    const b = { x: 0, y: 0 };
    worldToMinimap(t, map.bounds.min[0], map.bounds.min[2], a);
    worldToMinimap(t, map.bounds.max[0], map.bounds.max[2], b);
    expect(a.x).toBeGreaterThanOrEqual(10 - 1e-6);
    expect(a.y).toBeGreaterThanOrEqual(10 - 1e-6);
    expect(b.x).toBeLessThanOrEqual(190 + 1e-6);
    expect(b.y).toBeLessThanOrEqual(190 + 1e-6);
    expect(b.x - a.x).toBeCloseTo((map.bounds.max[0] - map.bounds.min[0]) * t.scale, 6);
  });

  it('produces a background fill first and only in-canvas geometry for every arena', () => {
    for (const id of ['proto', 'foundry', 'reactor', 'spire', 'temple', 'district', 'archive', 'caravan'] as const) {
      const map = MAPS[id];
      const size = 128;
      const cmds = buildMinimap(map, size, { spawns: true });
      expect(cmds[0]!.op).toBe('fill');
      expect(cmds.length).toBeGreaterThan(5);
      for (const c of cmds) {
        if (c.op === 'rect') {
          expect(c.x).toBeGreaterThanOrEqual(-1e-6);
          expect(c.y).toBeGreaterThanOrEqual(-1e-6);
          expect(c.x + c.w).toBeLessThanOrEqual(size + 1e-6);
          expect(c.y + c.h).toBeLessThanOrEqual(size + 1e-6);
        } else if (c.op === 'circle') {
          expect(Number.isFinite(c.x + c.y + c.r)).toBe(true);
        } else if (c.op === 'poly') {
          expect(c.pts.length).toBeGreaterThanOrEqual(6);
          expect(c.pts.every(Number.isFinite)).toBe(true);
        }
      }
    }
  });

  it('draws prims low to high and skips invisible clip brushes', () => {
    const base = MAPS.proto;
    const map = {
      ...base,
      prims: [
        { kind: 'box', mat: 'wall', min: [-2, 3, -2], max: [2, 4, 2] },
        { kind: 'box', mat: 'floor', min: [-10, -1, -10], max: [10, 0, 10] },
        { kind: 'box', mat: 'wall', min: [-9, 0, -9], max: [9, 8, -8], visible: false },
      ],
      pickups: [],
      jumpPads: [],
    } as typeof base;
    const rects = buildMinimap(map, 100).filter((c) => c.op === 'rect');
    expect(rects).toHaveLength(2);
    // floor (low) is painted before the raised box and covers more area
    const [first, second] = rects as { w: number }[];
    expect(first!.w).toBeGreaterThan(second!.w);
  });

  it('skips ceiling slabs that would hide the arena from above', () => {
    const base = MAPS.proto;
    const map = {
      ...base,
      bounds: { min: [-10, -1, -10], max: [10, 13, 10] },
      prims: [
        { kind: 'box', mat: 'floor', min: [-10, -1, -10], max: [10, 0, 10] },
        { kind: 'box', mat: 'dark', min: [-10, 12, -10], max: [10, 12.5, 10] },
      ],
      pickups: [], jumpPads: [],
    } as typeof base;
    expect(buildMinimap(map, 100).filter((c) => c.op === 'rect')).toHaveLength(1);
  });

  it('counts pickups, pads and spawns as requested', () => {
    const map = MAPS.proto;
    const count = (o: Parameters<typeof buildMinimap>[2]): number => buildMinimap(map, 128, o).filter((c) => c.op === 'circle').length;
    const none = count({ pickups: false, pads: false, spawns: false });
    expect(count({ pickups: true, pads: false, spawns: false })).toBe(none + map.pickups.length);
    expect(count({ pickups: false, pads: true, spawns: false })).toBe(none + map.jumpPads.length);
    expect(count({ pickups: false, pads: false, spawns: true })).toBe(none + map.spawns.length);
  });

  it('rotates obb corners in the Object3D yaw sense', () => {
    const base = MAPS.proto;
    const map = {
      ...base,
      bounds: { min: [-10, -1, -10], max: [10, 5, 10] },
      prims: [{ kind: 'obb', mat: 'wall', center: [0, 1, 0], half: [4, 1, 1], yawDeg: 90 }],
      pickups: [], jumpPads: [],
    } as unknown as typeof base;
    const poly = buildMinimap(map, 200, { pad: 0 }).find((c) => c.op === 'poly');
    expect(poly?.op).toBe('poly');
    if (poly?.op !== 'poly') return;
    // yaw 90: local +x maps to -z, so the long axis runs along z: x extent small, y extent large.
    const xs = poly.pts.filter((_, i) => i % 2 === 0);
    const ys = poly.pts.filter((_, i) => i % 2 === 1);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(20, 4);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(80, 4);
  });
});

describe('pointer ray vs panel', () => {
  const geo = new PlaneGeometry(1.6, 1.2);
  const mesh = new Mesh(geo);
  mesh.position.set(0, 1.5, -2);
  mesh.updateMatrixWorld(true);
  const hit = createPointerHit();

  it('hits the centre with uv 0.5, 0.5 and distance to the plane', () => {
    expect(rayPanelHit(mesh.matrixWorld, new Vector3(0, 1.5, 0), new Vector3(0, 0, -1), 1.6, 1.2, false, hit)).toBe(true);
    expect(hit.uv.x).toBeCloseTo(0.5);
    expect(hit.uv.y).toBeCloseTo(0.5);
    expect(hit.distance).toBeCloseTo(2);
    expect(hit.inside).toBe(true);
  });

  it('uv origin is bottom-left (up and right increase uv)', () => {
    rayPanelHit(mesh.matrixWorld, new Vector3(0, 0, 0), new Vector3(0.4, 1.8, -2).normalize(), 1.6, 1.2, false, hit);
    expect(hit.uv.x).toBeCloseTo(0.5 + 0.4 / 1.6, 5);
    expect(hit.uv.y).toBeCloseTo(0.5 + 0.3 / 1.2, 5);
  });

  it('misses outside the rectangle unless extended (then uv is clamped)', () => {
    const o = new Vector3(0, 1.5, 0);
    const d = new Vector3(2, 0, -2).normalize();
    expect(rayPanelHit(mesh.matrixWorld, o, d, 1.6, 1.2, false, hit)).toBe(false);
    expect(rayPanelHit(mesh.matrixWorld, o, d, 1.6, 1.2, true, hit)).toBe(true);
    expect(hit.inside).toBe(false);
    expect(hit.uv.x).toBe(1);
  });

  it('ignores the back face and rays pointing away', () => {
    expect(rayPanelHit(mesh.matrixWorld, new Vector3(0, 1.5, -4), new Vector3(0, 0, 1), 1.6, 1.2, true, hit)).toBe(false);
    expect(rayPanelHit(mesh.matrixWorld, new Vector3(0, 1.5, 0), new Vector3(0, 0, 1), 1.6, 1.2, true, hit)).toBe(false);
  });

  it('works for a rotated panel', () => {
    const m = new Mesh(new PlaneGeometry(1, 1));
    m.position.set(2, 0, 0);
    m.rotation.y = Math.PI / 2; // normal +x
    m.updateMatrixWorld(true);
    expect(rayPanelHit(m.matrixWorld, new Vector3(5, 0, 0), new Vector3(-1, 0, 0), 1, 1, false, hit)).toBe(true);
    expect(hit.distance).toBeCloseTo(3);
    expect(rayPanelHit(m.matrixWorld, new Vector3(0, 0, 0), new Vector3(1, 0, 0), 1, 1, false, hit)).toBe(false);
  });

  it('yawOfForward follows the three.js yaw convention and rejects near-vertical', () => {
    expect(yawOfForward(new Vector3(0, 0, -1))).toBeCloseTo(0);
    expect(yawOfForward(new Vector3(-1, 0, 0))).toBeCloseTo(Math.PI / 2);
    expect(Number.isNaN(yawOfForward(new Vector3(0, 1, -0.01)))).toBe(true);
    expect(angleBetweenYaws(3, -3)).toBeCloseTo(2 * Math.PI - 6);
  });
});

describe('option stepping', () => {
  it('stepOption wraps both ways and recovers from unknown values', () => {
    const l = ['a', 'b', 'c'] as const;
    expect(stepOption(l, 'c', 1)).toBe('a');
    expect(stepOption(l, 'a', -1)).toBe('c');
    expect(stepOption(l, 'x' as 'a', 1)).toBe('a');
    expect(stepClamped(7, 1, 1, 7)).toBe(7);
    expect(stepClamped(1, -1, 1, 7)).toBe(1);
  });

  it('limits never leave both at OFF', () => {
    expect(stepLimits({ fragLimit: 5, timeLimitMin: 0 }, 'frag', -1)).toEqual({ fragLimit: 0, timeLimitMin: DEFAULT_MATCH.timeLimitMin });
    expect(stepLimits({ fragLimit: 0, timeLimitMin: 3 }, 'time', -1)).toEqual({ fragLimit: DEFAULT_MATCH.fragLimit, timeLimitMin: 0 });
    expect(stepLimits({ fragLimit: 15, timeLimitMin: 10 }, 'frag', 1)).toEqual({ fragLimit: 20, timeLimitMin: 10 });
  });

  it('match rows: bots 1..10 (0 only in debug), difficulty cycles, speed cycles', () => {
    const c = validateMatchConfig({ botCount: 1 });
    expect(stepMatchRow(c, 'bots', -1, false).botCount).toBe(1);
    expect(stepMatchRow(c, 'bots', -1, true).botCount).toBe(0);
    expect(stepMatchRow({ ...c, botCount: MAX_BOTS }, 'bots', 1, false).botCount).toBe(MAX_BOTS);
    expect(stepMatchRow({ ...c, difficulty: 'nightmare' }, 'difficulty', 1, false).difficulty).toBe('easy');
    expect(stepMatchRow({ ...c, moveSpeed: 'fast' }, 'speed', 1, false).moveSpeed).toBe('comfort');
    expect(stepMatchRow(c, 'turn', 1, false)).toBe(c);
  });

  it('comfort rows on the main menu return fresh validated settings', () => {
    const s = DEFAULT_SETTINGS;
    expect(stepSettingsRow(s, 'knockback', 1).knockback).toBe('full');
    expect(stepSettingsRow(s, 'turn', 1).turnMode).toBe('smooth');
    expect(stepSettingsRow(s, 'vignette', -1).vignette).toBe('low');
    expect(stepSettingsRow(s, 'bots' as MenuRowKey, 1)).toBe(s);
  });

  it('start config is valid, carries the knockback scale and a seed', () => {
    const full = { ...DEFAULT_SETTINGS, knockback: 'full' as const };
    const c = buildStartConfig({ ...DEFAULT_MATCH, mapId: 'reactor', botCount: 5 }, full, 1234, false);
    expect(c).toEqual(validateMatchConfig(c));
    expect(c.playerKnockbackScale).toBe(1);
    expect(c.seed).toBe(1234);
    expect(c.dummies).toBe(0);
    expect(knockbackScale('off')).toBe(0);
    expect(knockbackScale('reduced')).toBe(0.5);
    expect(buildStartConfig({ ...DEFAULT_MATCH, mapId: 'proto', botCount: 0 }, DEFAULT_SETTINGS, 1, true).dummies).toBe(2);
  });
});

describe('settings rows', () => {
  it('cover every Settings field exactly once', () => {
    const keys: string[] = [];
    for (const tab of SETTINGS_TABS) for (const r of SETTINGS_ROWS[tab]) if (r.kind !== 'action') keys.push(r.key);
    const expected = Object.keys(DEFAULT_SETTINGS).filter((k) => k !== 'version');
    expect([...keys].sort()).toEqual([...expected].sort());
  });

  it('choice options are valid values and every step keeps the settings valid', () => {
    for (const tab of SETTINGS_TABS) {
      for (const r of SETTINGS_ROWS[tab]) {
        if (r.kind !== 'choice') continue;
        for (const o of r.options) expect(validateSettings({ ...DEFAULT_SETTINGS, [r.key]: o.value })[r.key]).toBe(o.value);
        let s: Settings = DEFAULT_SETTINGS;
        for (let i = 0; i < r.options.length; i++) s = stepSetting(s, r, 1);
        expect(s[r.key]).toBe(DEFAULT_SETTINGS[r.key]);
      }
    }
  });

  it('slider ranges lie within the validated range of the setting', () => {
    for (const tab of SETTINGS_TABS) {
      for (const r of SETTINGS_ROWS[tab]) {
        if (r.kind !== 'slider') continue;
        expect(setSetting(DEFAULT_SETTINGS, r.key, r.min)[r.key]).toBe(r.min);
        expect(setSetting(DEFAULT_SETTINGS, r.key, r.max)[r.key]).toBe(r.max);
      }
    }
  });

  it('toggle labels end before the switch', () => { // 480 px row, bold 38 px type, 118 px switch
    for (const tab of SETTINGS_TABS) for (const r of SETTINGS_ROWS[tab]) if (r.kind === 'toggle') expect(r.label.length, r.label).toBeLessThanOrEqual(15);
  });

  it('seated calibration lifts a low head to standing height, clamped', () => {
    expect(calibratedHeightOffset(1.1)).toBeCloseTo(0.5);
    expect(calibratedHeightOffset(1.6)).toBe(0);
    expect(calibratedHeightOffset(0.2)).toBe(1);
    expect(calibratedHeightOffset(2.4)).toBe(-0.5);
  });
});

describe('layouts (VR hit areas)', () => {
  function check(ws: readonly Widget[], w: number, h: number): void {
    for (const x of ws) {
      expect(x.w, x.id).toBeGreaterThanOrEqual(64);
      expect(x.h, x.id).toBeGreaterThanOrEqual(64);
      expect(x.x, x.id).toBeGreaterThanOrEqual(0);
      expect(x.y, x.id).toBeGreaterThanOrEqual(0);
      expect(x.x + x.w, x.id).toBeLessThanOrEqual(w);
      expect(x.y + x.h, x.id).toBeLessThanOrEqual(h);
    }
  }
  it('main menu (normal and debug)', () => {
    check(mainMenuLayout(false).widgets, 1024, 768);
    const dbg = mainMenuLayout(true);
    check(dbg.widgets, 1024, 768);
    const arenas = ['foundry', 'reactor', 'spire', 'temple', 'district', 'archive'];
    // The seventh arena stands on a second page, the greybox of ?debug=1 behind it.
    for (const [debug, more] of [[false, ['caravan']], [true, ['caravan', 'proto']]] as const) {
      const first = mainMenuLayout(debug), second = mainMenuLayout(debug, 1);
      expect(first.cards.map((c) => c.mapId)).toEqual(arenas);
      expect(first.pages).toBe(2);
      expect(first.page!.h).toBeGreaterThanOrEqual(64);
      check(second.widgets, 1024, 768);
      expect(second.cards.map((c) => c.mapId)).toEqual(more);
      expect(second.page).toEqual(first.page); // the button stays under the pointer
    }
  });
  it('settings tabs', () => {
    for (const tab of SETTINGS_TABS) {
      const l = settingsLayout(tab);
      check([...l.tabs, ...l.slots.map((s) => s.rect), l.back], 1024, 768);
      expect(l.slots.length).toBeLessThanOrEqual(10);
    }
  });
  it('pause menu', () => {
    check(pauseLayout(), 768, 640);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// UiManager end to end with the real menus on the stub canvas

interface Rig {
  ui: UiManager;
  a: InputActions;
  haptics: string[];
  sounds: UiSoundId[];
}

function makeRig(): Rig {
  const haptics: string[] = [];
  const sounds: UiSoundId[] = [];
  const ui = new UiManager({ onHaptic: (h, k) => haptics.push(`${h}:${k}`), onSound: (s) => sounds.push(s) });
  const a = createInputActions();
  a.head.valid = true;
  a.head.position.set(0, 1.6, 0);
  a.pointer.valid = true;
  a.pointer.hand = 'right';
  return { ui, a, haptics, sounds };
}

/** Points the pointer at canvas px of the active panel. */
function aim(r: Rig, px: number, py: number): void {
  const panel = r.ui.top!.panel;
  const m = panel.mesh;
  const g = m.geometry as PlaneGeometry;
  const w = g.parameters.width;
  const h = g.parameters.height;
  const target = new Vector3((px / panel.widthPx - 0.5) * w, (0.5 - py / panel.heightPx) * h, 0).applyMatrix4(m.matrixWorld);
  r.a.pointer.origin.set(0.3, 1.2, 0);
  r.a.pointer.direction.copy(target).sub(r.a.pointer.origin).normalize();
}

function frame(r: Rig, press: boolean, held: boolean, dt = 1 / 72): void {
  r.a.pointer.selectPressed = press;
  r.a.pointer.selectHeld = held;
  r.ui.update(dt, r.a, identity);
}

function center(l: { widgets: readonly Widget[] }, id: string): [number, number] {
  const w = l.widgets.find((x) => x.id === id);
  if (w === undefined) throw new Error(`widget ${id}`);
  return [w.x + w.w / 2, w.y + w.h / 2];
}

function click(r: Rig, id: string, layout: { widgets: readonly Widget[] }): void {
  const [x, y] = center(layout, id);
  aim(r, x, y);
  frame(r, false, false);
  frame(r, true, true);
  frame(r, false, false);
}

describe('UiManager + MainMenu', () => {
  it('places the panel 1.9 m in front of the head, 0.1 m below the eyes, facing it', () => {
    const r = makeRig();
    const menu = new MainMenu({ onStart: () => {}, onSettings: () => {}, onSettingsChanged: () => {} });
    r.ui.push(menu);
    frame(r, false, false);
    const p = menu.mesh.position;
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(1.5);
    expect(p.z).toBeCloseTo(-1.9);
    expect(menu.mesh.rotation.y).toBeCloseTo(0);
  });

  it('start click emits a validated config and gives hover + click feedback', () => {
    const r = makeRig();
    const starts: MatchConfig[] = [];
    const menu = new MainMenu({ onStart: (c) => starts.push(c), onSettings: () => {}, onSettingsChanged: () => {} }, DEFAULT_MATCH, DEFAULT_SETTINGS, { makeSeed: () => 99 });
    r.ui.push(menu);
    frame(r, false, false);
    click(r, 'start', mainMenuLayout(false));
    expect(starts).toHaveLength(1);
    expect(starts[0]!.seed).toBe(99);
    expect(starts[0]!.mapId).toBe('foundry');
    expect(r.haptics).toEqual(['right:hover', 'right:click']);
    expect(r.sounds).toEqual(['ui_hover', 'ui_click']);
  });

  it('release off the pressed widget cancels the click', () => {
    const r = makeRig();
    const starts: MatchConfig[] = [];
    const menu = new MainMenu({ onStart: (c) => starts.push(c), onSettings: () => {}, onSettingsChanged: () => {} });
    r.ui.push(menu);
    const layout = mainMenuLayout(false);
    frame(r, false, false);
    const [sx, sy] = center(layout, 'start');
    aim(r, sx, sy);
    frame(r, true, true);
    const [ox, oy] = center(layout, 'settings');
    aim(r, ox, oy);
    frame(r, false, true);
    frame(r, false, false);
    expect(starts).toHaveLength(0);
  });

  it('desktop click (press and release inside one frame) still clicks, with mouse hand and no haptics', () => {
    const r = makeRig();
    r.a.pointer.hand = 'mouse';
    let settings = 0;
    const menu = new MainMenu({ onStart: () => {}, onSettings: () => settings++, onSettingsChanged: () => {} });
    r.ui.push(menu);
    frame(r, false, false);
    const [x, y] = center(mainMenuLayout(false), 'settings');
    aim(r, x, y);
    frame(r, false, false);
    frame(r, true, false);
    expect(settings).toBe(1);
    expect(r.haptics).toEqual([]);
    expect(r.ui.pointer.group.visible).toBe(false);
  });

  it('arena cards, steppers and comfort rows change state and emit callbacks', () => {
    const r = makeRig();
    const changed: MatchConfig[] = [];
    const settingsOut: Settings[] = [];
    const menu = new MainMenu({ onStart: () => {}, onSettings: () => {}, onSettingsChanged: (s) => settingsOut.push(s), onConfigChanged: (c) => changed.push(c) });
    r.ui.push(menu);
    const layout = mainMenuLayout(false);
    frame(r, false, false);
    click(r, 'map:spire', layout);
    expect(menu.getConfig().mapId).toBe('spire');
    click(r, 'bots:inc', layout);
    expect(menu.getConfig().botCount).toBe(DEFAULT_MATCH.botCount + 1);
    click(r, 'difficulty:dec', layout);
    expect(menu.getConfig().difficulty).toBe('easy');
    click(r, 'knockback', layout); // middle of the row steps forward
    expect(settingsOut.at(-1)!.knockback).toBe('full');
    click(r, 'turn:inc', layout);
    expect(settingsOut.at(-1)!.turnMode).toBe('smooth');
    expect(changed.length).toBe(3);
  });

  it('debug: the page button turns to the greybox and back, a stored greybox match opens on its page', () => {
    const r = makeRig();
    const cb = { onStart: () => {}, onSettings: () => {}, onSettingsChanged: () => {} };
    const menu = new MainMenu(cb, DEFAULT_MATCH, DEFAULT_SETTINGS, { debug: true });
    r.ui.push(menu);
    frame(r, false, false);
    click(r, 'page', mainMenuLayout(true));
    click(r, 'map:proto', mainMenuLayout(true, 1));
    expect(menu.getConfig().mapId).toBe('proto');
    click(r, 'page', mainMenuLayout(true, 1));
    click(r, 'map:archive', mainMenuLayout(true));
    expect(menu.getConfig().mapId).toBe('archive');
    const opened: MatchConfig[] = [], other = makeRig();
    other.ui.push(new MainMenu({ ...cb, onConfigChanged: (c) => opened.push(c) }, { ...DEFAULT_MATCH, mapId: 'proto' }, DEFAULT_SETTINGS, { debug: true }));
    frame(other, false, false);
    click(other, 'map:proto', mainMenuLayout(true, 1));
    expect(opened.map((c) => c.mapId)).toEqual(['proto']);
  });

  it('push / pop: lower screen is hidden, pop restores it and back() is routed', () => {
    const r = makeRig();
    const main = new MainMenu({ onStart: () => {}, onSettings: () => {}, onSettingsChanged: () => {} });
    let closed = 0;
    const settings = new SettingsMenu({ onSettingsChanged: () => {}, onClose: () => closed++ }, DEFAULT_SETTINGS);
    r.ui.push(main);
    r.ui.push(settings);
    expect(main.mesh.visible).toBe(false);
    expect(settings.mesh.visible).toBe(true);
    expect(r.ui.back()).toBe(true);
    expect(closed).toBe(1);
    r.ui.pop();
    expect(main.mesh.visible).toBe(true);
    expect(r.ui.top).toBe(main);
    expect(r.ui.back()).toBe(false);
    r.ui.clear();
    expect(r.ui.active).toBe(false);
  });
});

describe('UiManager + SettingsMenu', () => {
  it('toggles, steppers, tabs and disabled rows', () => {
    const r = makeRig();
    const out: Settings[] = [];
    const menu = new SettingsMenu({ onSettingsChanged: (s) => out.push(s), onClose: () => {} }, DEFAULT_SETTINGS);
    r.ui.push(menu);
    frame(r, false, false);
    const comfort = settingsLayout('comfort');
    const all = (): { widgets: Widget[] } => ({
      widgets: [...comfort.tabs, ...comfort.slots.flatMap((s) => [s.rect, stepperHalves(s.rect).left, stepperHalves(s.rect).right]), comfort.back],
    });
    click(r, 's:seated', all());
    expect(out.at(-1)!.seated).toBe(true);
    click(r, 's:vignette:inc', all());
    expect(out.at(-1)!.vignette).toBe('high');
    // Smooth turn speed slider is disabled while snap turning: clicking it does nothing.
    const n = out.length;
    click(r, 's:smoothTurnDegPerSec', all());
    expect(out.length).toBe(n);
    click(r, 's:turnMode:inc', all());
    expect(out.at(-1)!.turnMode).toBe('smooth');
    const n2 = out.length;
    click(r, 's:snapAngleDeg', all()); // now disabled
    expect(out.length).toBe(n2);
    click(r, 'tab:audio', all());
    expect(menu.currentTab).toBe('audio');
  });

  it('slider: press sets the value, dragging (even off the panel) follows, release stops', () => {
    const r = makeRig();
    const out: Settings[] = [];
    const menu = new SettingsMenu({ onSettingsChanged: (s) => out.push(s), onClose: () => {} }, DEFAULT_SETTINGS);
    menu.setTab('audio');
    r.ui.push(menu);
    frame(r, false, false);
    const l = settingsLayout('audio');
    const slot = l.slots[0]!;
    const x0 = slot.rect.x + 24;
    const x1 = slot.rect.x + slot.rect.w - 24;
    const cy = slot.rect.y + slot.rect.h / 2;
    aim(r, x0, cy);
    frame(r, false, false);
    frame(r, true, true);
    expect(out.at(-1)!.masterVolume).toBe(0);
    aim(r, (x0 + x1) / 2, cy);
    frame(r, false, true);
    expect(out.at(-1)!.masterVolume).toBeCloseTo(0.5);
    aim(r, 1100, cy); // beyond the right panel edge
    frame(r, false, true);
    expect(out.at(-1)!.masterVolume).toBe(1);
    const count = out.length;
    frame(r, false, false);
    aim(r, x0, cy);
    frame(r, false, false);
    expect(out.length).toBe(count);
  });

  it('calibration uses the head height and enables seated mode; unknown height gives no change', () => {
    const r = makeRig();
    const out: Settings[] = [];
    const menu = new SettingsMenu({ onSettingsChanged: (s) => out.push(s), onClose: () => {} }, DEFAULT_SETTINGS);
    r.ui.push(menu);
    frame(r, false, false);
    const l = settingsLayout('comfort');
    const layout = { widgets: l.slots.map((s) => s.rect) };
    click(r, 'a:calibrate', layout);
    expect(out).toHaveLength(0);
    menu.setHeadHeight(1.15);
    click(r, 'a:calibrate', layout);
    // T5.3: a 3 s countdown averages the head height before committing.
    expect(out).toHaveLength(0);
    expect(menu.calibrating).toBe(true);
    for (let i = 0; i < 3 * 72 + 2; i++) frame(r, false, false);
    expect(out.at(-1)!.seated).toBe(true);
    expect(out.at(-1)!.heightOffset).toBeCloseTo(0.45);
  });
});

describe('PauseMenu', () => {
  it('resume and settings act at once; restart and quit need a second click within the window', () => {
    const r = makeRig();
    const log: string[] = [];
    const menu = new PauseMenu({
      onResume: () => log.push('resume'), onSettings: () => log.push('settings'), onRestart: () => log.push('restart'), onQuit: () => log.push('quit'),
    });
    r.ui.push(menu);
    frame(r, false, false);
    const layout = { widgets: pauseLayout() };
    click(r, 'resume', layout);
    click(r, 'settings', layout);
    click(r, 'restart', layout);
    expect(log).toEqual(['resume', 'settings']);
    expect(menu.confirming).toBe('restart');
    click(r, 'restart', layout);
    expect(log).toEqual(['resume', 'settings', 'restart']);
    click(r, 'quit', layout);
    expect(menu.confirming).toBe('quit');
    for (let i = 0; i < Math.ceil((CONFIRM_SECONDS + 0.5) * 72); i++) frame(r, false, false);
    expect(menu.confirming).toBeNull();
    click(r, 'quit', layout);
    expect(log).not.toContain('quit');
    // back resumes
    r.ui.back();
    expect(log.at(-1)).toBe('resume');
  });
});
