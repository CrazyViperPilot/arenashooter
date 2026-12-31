import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Euler, Mesh, Object3D, PlaneGeometry, Vector3 } from 'three';
import { MAX_BOTS } from '../../src/config/constants';
import { MODE_IDS } from '../../src/config/survival';
import { DEFAULT_MATCH, validateMatchConfig, type MatchConfig } from '../../src/config/match';
import { DEFAULT_SETTINGS, validateSettings, type Settings } from '../../src/config/settings';
import { createInputActions, type InputActions } from '../../src/input/InputActions';
import { LAST_CHAPTER } from '../../src/config/campaign';
import { MAPS, MENU_MAPS } from '../../src/maps/registry';
import { buildMinimap, minimapTransform, worldToMinimap } from '../../src/ui/minimap';
import { createPointerHit, rayPanelHit, yawOfForward } from '../../src/ui/Pointer';
import { angleBetweenYaws, stepClamped, stepOption, UiManager, type UiSoundId, type UiSpace } from '../../src/ui/UiManager';
import { arenaSelectLayout } from '../../src/ui/ArenaSelect';
import { mainMenuLayout, MainMenu, type MainMenuCallbacks } from '../../src/ui/MainMenu';
import { matchRulesLayout } from '../../src/ui/MatchRules';
import { buildStartConfig, knockbackScale, limitsText, opponentsText, ruleKeys, RULE_KEYS, ruleOptions, ruleValue, setLimit, setRule, stepLimits, stepMatchRow } from '../../src/ui/MatchSetup';
import { MENU, MIN_TARGET, sliderTrack } from '../../src/ui/menu/kit';
import {
  calibratedHeightOffset, SETTINGS_ROWS, SETTINGS_TABS, setSetting, settingsLayout, SettingsMenu, stepSetting, type SettingsTab,
} from '../../src/ui/SettingsMenu';
import { CONFIRM_SECONDS, PAUSE_FRAME, pauseLayout, PauseMenu } from '../../src/ui/PauseMenu';
import { recordsBottom, recordsLayout } from '../../src/ui/RecordsScreen';
import type { Widget } from '../../src/ui/widgets';
import { documentStub } from './canvasStub';

beforeAll(() => {
  vi.stubGlobal('document', documentStub);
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
    for (const id of ['proto', 'foundry', 'reactor', 'spire', 'temple', 'district', 'archive', 'caravan', 'caldera', 'meridian', 'canyon', 'academy'] as const) {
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
    expect(stepMatchRow(c, 'knockback', 1, false)).toBe(c);
  });

  it('every rule offers its current value, sets it directly and leaves the other object alone', () => {
    const c = validateMatchConfig(DEFAULT_MATCH), st = DEFAULT_SETTINGS;
    for (const debug of [false, true]) {
      for (const key of RULE_KEYS) {
        const options = ruleOptions(key, debug);
        expect(options.map((o) => o.value), key).toContain(ruleValue(key, c, st));
        for (const o of options) {
          const next = setRule(key, o.value, c, st);
          expect(ruleValue(key, next.config, next.settings), `${key} ${o.value}`).toBe(o.value);
          expect(key === 'knockback' ? next.config : next.settings).toBe(key === 'knockback' ? c : st);
        }
      }
    }
    expect(ruleOptions('bots', false).map((o) => o.value)).toEqual(Array.from({ length: MAX_BOTS }, (_, i) => String(i + 1)));
    expect(ruleOptions('bots', true)[0]!.value).toBe('0');
    expect(setRule('bots', String(c.botCount), c, st)).toEqual({ config: c, settings: st });
  });

  it('turning the last limit off brings the other one back', () => {
    expect(setLimit({ fragLimit: 0, timeLimitMin: 5 }, 'time', 0)).toEqual({ fragLimit: DEFAULT_MATCH.fragLimit, timeLimitMin: 0 });
    expect(setLimit({ fragLimit: 20, timeLimitMin: 0 }, 'frag', 0)).toEqual({ fragLimit: 0, timeLimitMin: DEFAULT_MATCH.timeLimitMin });
  });

  it('names a match in one line', () => {
    expect(limitsText({ fragLimit: 15, timeLimitMin: 10 })).toBe('15 frags or 10 min');
    expect(limitsText({ fragLimit: 0, timeLimitMin: 3 })).toBe('3 min');
    expect(opponentsText({ botCount: 1, difficulty: 'hard' })).toBe('1 bot - Hard');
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

  it('explain themselves: every row has a label and a sentence', () => {
    for (const tab of SETTINGS_TABS) for (const r of SETTINGS_ROWS[tab]) {
      expect(r.label.length, r.label).toBeGreaterThan(2);
      expect(r.note, r.label).toMatch(/^[A-Z0-9].{8,}\.$/);
    }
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
  /** No two hit areas may share a point. */
  function apart(ws: readonly Widget[]): void {
    ws.forEach((a, i) => ws.slice(i + 1).forEach((b) => {
      const over = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.01 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.01;
      expect(over, `${a.id} / ${b.id}`).toBe(false);
    }));
  }
  function both(ws: readonly Widget[]): void {
    check(ws, MENU.w, MENU.h);
    apart(ws);
  }

  it('hit areas are at least 85 mm wide and high at 1.9 m', () => {
    expect(MIN_TARGET).toBeGreaterThanOrEqual(64);
    expect((MIN_TARGET / MENU.w) * MENU.widthM).toBeGreaterThan(0.085);
  });
  it('home', () => both(mainMenuLayout()));
  it('arena selection shows all eleven arenas on one page, the greybox only with ?debug=1', () => {
    const arenas = ['foundry', 'reactor', 'spire', 'temple', 'district', 'archive', 'caravan', 'caldera', 'meridian', 'canyon', 'academy'];
    for (const debug of [false, true]) {
      const l = arenaSelectLayout(debug);
      expect(l.cards.map((c) => c.mapId)).toEqual(arenas);
      expect(l.proto === null).toBe(!debug);
      both([...l.cards, l.info, l.back, l.start, ...(l.proto === null ? [] : [l.proto])]);
    }
  });
  it('match rules', () => {
    for (const debug of [false, true]) for (const mode of MODE_IDS) {
      const l = matchRulesLayout(debug, mode);
      expect(l.rows.map((r) => r.key)).toEqual([...ruleKeys(mode)]);
      both([...l.rows.flatMap((r) => r.cells.map((c) => c.widget)), l.back, l.start]);
    }
  });
  it('records', () => {
    for (const mode of MODE_IDS) {
      const l = recordsLayout(mode);
      both([...l.modes, ...l.difficulties, ...l.variants, l.back]);
      for (const rows of [MENU_MAPS.length, LAST_CHAPTER]) expect(recordsBottom(rows), 'table above the button').toBeLessThanOrEqual(l.back.y);
    }
  });
  it('settings: six groups, at most eight rows', () => {
    expect(SETTINGS_TABS).toEqual(['graphics', 'audio', 'controls', 'comfort', 'gameplay', 'access']);
    for (const tab of SETTINGS_TABS) {
      const l = settingsLayout(tab);
      both([...l.tabs, ...l.slots.flatMap((s) => (s.cells.length > 0 ? s.cells.map((c) => c.widget) : [s.control])), l.back, l.reset]);
      expect(l.slots.length).toBeLessThanOrEqual(8);
      for (const s of l.slots) check([s.rect], MENU.w, MENU.h);
    }
  });
  it('pause menu', () => {
    both(pauseLayout());
    for (const w of pauseLayout()) {
      expect(w.x).toBeGreaterThanOrEqual(PAUSE_FRAME.x);
      expect(w.y + w.h).toBeLessThanOrEqual(PAUSE_FRAME.y + PAUSE_FRAME.h);
    }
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

const cbs = (o: Partial<MainMenuCallbacks> = {}): MainMenuCallbacks => ({
  onStart: () => {}, onSettings: () => {}, onOpen: () => {}, onClose: () => {}, onExit: () => {}, onSettingsChanged: () => {}, ...o,
});
const home = { widgets: mainMenuLayout() };
const arenaWidgets = (debug = false): { widgets: Widget[] } => {
  const l = arenaSelectLayout(debug);
  return { widgets: [...l.cards, ...(l.proto === null ? [] : [l.proto]), l.back, l.start] };
};
const ruleWidgets = { widgets: [...matchRulesLayout(false).rows.flatMap((r) => r.cells.map((c) => c.widget)), matchRulesLayout(false).back, matchRulesLayout(false).start] };
const settingsWidgets = (tab: SettingsTab): { widgets: Widget[] } => {
  const l = settingsLayout(tab);
  return { widgets: [...l.tabs, ...l.slots.flatMap((s) => (s.cells.length > 0 ? s.cells.map((c) => c.widget) : [s.control])), l.back, l.reset] };
};
/** Lets the lock after a screen change run out. */
const settle = (r: Rig): void => { for (let i = 0; i < 30; i++) frame(r, false, false); };

describe('UiManager + MainMenu', () => {
  it('places the panel 1.9 m in front of the head, 0.1 m below the eyes, facing it', () => {
    const r = makeRig();
    const menu = new MainMenu(cbs());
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
    const menu = new MainMenu(cbs({ onStart: (c) => starts.push(c) }), DEFAULT_MATCH, DEFAULT_SETTINGS, { makeSeed: () => 99 });
    r.ui.push(menu);
    frame(r, false, false);
    click(r, 'start', home);
    expect(starts).toHaveLength(1);
    expect(starts[0]!.seed).toBe(99);
    expect(starts[0]!.mapId).toBe('foundry');
    expect(r.haptics).toEqual(['right:hover', 'right:click']);
    expect(r.sounds).toEqual(['ui_hover', 'ui_click']);
  });

  it('release off the pressed widget cancels the click', () => {
    const r = makeRig();
    const starts: MatchConfig[] = [];
    const menu = new MainMenu(cbs({ onStart: (c) => starts.push(c) }));
    r.ui.push(menu);
    const layout = home;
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
    const menu = new MainMenu(cbs({ onSettings: () => settings++ }));
    r.ui.push(menu);
    frame(r, false, false);
    const [x, y] = center(home, 'settings');
    aim(r, x, y);
    frame(r, false, false);
    frame(r, true, false);
    expect(settings).toBe(1);
    expect(r.haptics).toEqual([]);
    expect(r.ui.pointer.group.visible).toBe(false);
  });

  it('desktop: the menu stands square in the middle of the view, wherever the player looked when it opened', () => {
    const r = makeRig(), root = new Object3D(), forward = new Vector3(), at = new Vector3();
    const space: UiSpace = {
      trackingToWorld: (p, out) => out.copy(p).applyQuaternion(root.quaternion).add(root.position),
      trackingDirToWorld: (d, out) => out.copy(d).applyQuaternion(root.quaternion),
    };
    root.position.set(4, 2, -7);
    r.ui.setDesktop(true);
    r.ui.push(new MainMenu(cbs({})));
    for (const [yaw, pitch] of [[0, 0], [2.4, 0.9], [-1.1, -1.553], [3.1, 1.553]] as const) {
      root.rotation.y = yaw;
      r.a.head.quaternion.setFromEuler(new Euler(pitch, 0, 0));
      r.ui.update(1 / 72, r.a, space);
      const eye = space.trackingToWorld(r.a.head.position, new Vector3()), m = r.ui.top!.panel.mesh;
      space.trackingDirToWorld(forward.set(0, 0, -1).applyQuaternion(r.a.head.quaternion), forward);
      expect(at.copy(m.position).sub(eye).normalize().dot(forward)).toBeCloseTo(1, 5);
      expect(at.set(0, 0, -1).applyQuaternion(m.quaternion).dot(forward)).toBeCloseTo(1, 5);
      expect(at.set(1, 0, 0).applyQuaternion(m.quaternion).y).toBeCloseTo(0, 5); // no roll
    }
  });

  it('arena selection and match rules change the shared setup, start plays it', () => {
    const r = makeRig();
    const changed: MatchConfig[] = [], starts: MatchConfig[] = [], settingsOut: Settings[] = [];
    const menu: MainMenu = new MainMenu(cbs({
      onStart: (c) => starts.push(c), onOpen: (s) => r.ui.push(s), onClose: () => void r.ui.pop(),
      onSettingsChanged: (s) => settingsOut.push(s), onConfigChanged: (c) => changed.push(c),
    }));
    r.ui.push(menu);
    frame(r, false, false);
    click(r, 'arena', home);
    expect(r.ui.top).toBe(menu.arenas);
    settle(r);
    click(r, 'map:spire', arenaWidgets());
    click(r, 'map:spire', arenaWidgets()); // already chosen
    expect(menu.getConfig().mapId).toBe('spire');
    expect(changed).toHaveLength(1);
    click(r, 'back', arenaWidgets());
    expect(r.ui.top).toBe(menu);
    settle(r);
    click(r, 'rules', home);
    expect(r.ui.top).toBe(menu.rules);
    settle(r);
    click(r, 'bots:7', ruleWidgets);
    click(r, 'difficulty:easy', ruleWidgets);
    click(r, 'frag:0', ruleWidgets);
    click(r, 'time:0', ruleWidgets); // both off is impossible
    click(r, 'knockback:full', ruleWidgets);
    expect(menu.getConfig()).toMatchObject({ mapId: 'spire', botCount: 7, difficulty: 'easy', timeLimitMin: 0, fragLimit: DEFAULT_MATCH.fragLimit });
    expect(settingsOut.at(-1)!.knockback).toBe('full');
    expect(changed).toHaveLength(5);
    click(r, 'start', ruleWidgets);
    expect(starts).toHaveLength(1);
    expect(starts[0]).toMatchObject({ mapId: 'spire', botCount: 7, playerKnockbackScale: 1 });
    r.ui.back();
    expect(r.ui.top).toBe(menu);
  });

  it('the last button leaves; the middle of the home screen lets the pointer through', () => {
    const r = makeRig();
    let left = 0;
    const menu = new MainMenu(cbs({ onExit: () => left++ }));
    r.ui.push(menu);
    frame(r, false, false);
    click(r, 'exit', home);
    expect(left).toBe(1);
    expect(menu.catches(1000, 300)).toBe(false);
    for (const w of mainMenuLayout()) expect(menu.catches(w.x + w.w / 2, w.y + w.h / 2), w.id).toBe(true);
  });

  it('debug: the greybox can be chosen and left again; without debug a stored greybox match falls back to an arena', () => {
    const r = makeRig();
    const menu = new MainMenu(cbs(), DEFAULT_MATCH, DEFAULT_SETTINGS, { debug: true });
    r.ui.push(menu.arenas);
    frame(r, false, false);
    click(r, 'map:proto', arenaWidgets(true));
    expect(menu.getConfig().mapId).toBe('proto');
    click(r, 'map:archive', arenaWidgets(true));
    expect(menu.getConfig().mapId).toBe('archive');
    expect(new MainMenu(cbs(), { ...DEFAULT_MATCH, mapId: 'proto' }).getConfig().mapId).toBe('foundry');
  });

  it('push / pop: lower screen is hidden, pop restores it and back() is routed', () => {
    const r = makeRig();
    const main = new MainMenu(cbs());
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
  it('toggles, values, groups and disabled rows', () => {
    const r = makeRig();
    const out: Settings[] = [];
    const menu = new SettingsMenu({ onSettingsChanged: (s) => out.push(s), onClose: () => {} }, DEFAULT_SETTINGS);
    r.ui.push(menu);
    frame(r, false, false);
    click(r, 'tab:comfort', settingsWidgets('graphics'));
    expect(menu.currentTab).toBe('comfort');
    const all = settingsWidgets('comfort');
    click(r, 's:seated:true', all);
    expect(out.at(-1)!.seated).toBe(true);
    click(r, 's:vignette:high', all);
    expect(out.at(-1)!.vignette).toBe('high');
    // Smooth turn speed slider is disabled while snap turning: clicking it does nothing.
    const n = out.length;
    click(r, 's:vignette:high', all); // chosen already
    click(r, 's:smoothTurnDegPerSec', all);
    expect(out.length).toBe(n);
    click(r, 's:turnMode:smooth', all);
    expect(out.at(-1)!.turnMode).toBe('smooth');
    const n2 = out.length;
    click(r, 's:snapAngleDeg:90', all); // now disabled
    expect(out.length).toBe(n2);
    click(r, 'tab:audio', all);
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
    const { x0, x1 } = sliderTrack(slot.control);
    const cy = slot.control.y + slot.control.h / 2;
    aim(r, x0, cy);
    frame(r, false, false);
    frame(r, true, true);
    expect(out.at(-1)!.masterVolume).toBe(0);
    aim(r, (x0 + x1) / 2, cy);
    frame(r, false, true);
    expect(out.at(-1)!.masterVolume).toBeCloseTo(0.5);
    aim(r, MENU.w + 80, cy); // beyond the right panel edge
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
    menu.setTab('comfort');
    const layout = settingsWidgets('comfort');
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
