// What the menus really draw: every text is measured with the game's own typeface, so cut or overflowing texts fail here.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_MATCH, type MatchConfig } from '../../src/config/match';
import type { RecordBook } from '../../src/config/records';
import { DEFAULT_SETTINGS } from '../../src/config/settings';
import { VARIANT_IDS } from '../../src/config/variants';
import { createInputActions } from '../../src/input/InputActions';
import { MENU_MAPS } from '../../src/maps/registry';
import { LOAD_STEPS, LoadingScreen } from '../../src/ui/LoadingScreen';
import { MainMenu, type MainMenuCallbacks } from '../../src/ui/MainMenu';
import { limitsText, opponentsText } from '../../src/ui/MatchSetup';
import { menuKeyOf, nextFocus } from '../../src/ui/menu/focus';
import { MENU, MIN_CAP, wrapBody } from '../../src/ui/menu/kit';
import { coverRect } from '../../src/ui/menu/previews';
import { TIPS, TIPS_DESKTOP, TIPS_VR, tipFor } from '../../src/ui/menu/tips';
import { createPanelSurface, type Panel } from '../../src/ui/Panel';
import { PAUSE_FRAME, PauseMenu } from '../../src/ui/PauseMenu';
import { decisionText, ResultsScreen, type OwnSummary, RESULTS_PRESS_DELAY } from '../../src/ui/ResultsScreen';
import { SETTINGS_TABS, SettingsMenu } from '../../src/ui/SettingsMenu';
import { SCREEN_CHANGE_LOCK, UiManager, type UiSpace } from '../../src/ui/UiManager';
import type { Widget } from '../../src/ui/widgets';
import { documentStub } from './canvasStub';

interface Drawn { text: string; x0: number; x1: number; y: number; size: number }
const drawn: Drawn[] = [];
vi.mock('../../src/ui/hud/type', async (load) => {
  const real = await load<typeof import('../../src/ui/hud/type')>();
  return {
    ...real,
    drawText: (ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, o: import('../../src/ui/hud/type').TypeOptions = {}): number => {
      const w = real.textWidth(text, size, o.track, o.mixed);
      const x0 = o.align === 'right' ? x - w : o.align === 'center' ? x - w / 2 : x;
      drawn.push({ text, x0, x1: x0 + w, y, size });
      return real.drawText(ctx, text, x, y, size, color, o);
    },
  };
});

beforeAll(() => vi.stubGlobal('document', documentStub));
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => void (drawn.length = 0));

/** Draws a panel once and returns its texts. */
function texts(panel: Panel): Drawn[] {
  drawn.length = 0;
  panel.refresh();
  panel.update(0);
  return [...drawn];
}

function readable(panel: Panel, what: string, box: { x: number; w: number } = { x: 0, w: MENU.w }): void {
  const list = texts(panel);
  expect(list.length, what).toBeGreaterThan(3);
  for (const t of list) {
    expect(t.text.endsWith('..'), `${what}: "${t.text}" is cut`).toBe(false);
    expect(t.size, `${what}: "${t.text}"`).toBeGreaterThanOrEqual(MIN_CAP);
    expect(t.x0, `${what}: "${t.text}"`).toBeGreaterThanOrEqual(box.x);
    expect(t.x1, `${what}: "${t.text}"`).toBeLessThanOrEqual(box.x + box.w);
    expect(t.y, `${what}: "${t.text}"`).toBeLessThanOrEqual(MENU.h);
  }
}

const cbs: MainMenuCallbacks = { onStart: () => {}, onSettings: () => {}, onOpen: () => {}, onClose: () => {}, onExit: () => {}, onSettingsChanged: () => {} };
/** The longest names in every place. */
const WIDE: Partial<MatchConfig> = { botCount: 10, difficulty: 'nightmare', fragLimit: 30, timeLimitMin: 15 };

const FULL_BOOK: RecordBook = {};
for (const map of MENU_MAPS) for (const variant of VARIANT_IDS) {
  FULL_BOOK[`${map}/nightmare/${variant}`] = { matches: 1234, wins: 1234, bestSpree: 100, bestAccuracy: 100, bestPace: 99.9, weaponKills: { pulse: 0, shotgun: 0, plasma: 0, rocket: 9, rail: 0 } };
}

describe('menu texts', () => {
  it('home, arena selection and rules fit for every arena, on the monitor and in VR', () => {
    for (const mapId of MENU_MAPS) for (const vr of [false, true]) {
      const menu = new MainMenu(cbs, { ...DEFAULT_MATCH, ...WIDE, mapId }, DEFAULT_SETTINGS, { debug: true });
      menu.setVr(vr);
      readable(menu, `home ${mapId}`);
      readable(menu.arenas, `arenas ${mapId}`);
      readable(menu.rules, `rules ${mapId}`);
    }
  });

  it('variants and records fit, with nothing played and with every value', () => {
    for (const variant of VARIANT_IDS) {
      const menu = new MainMenu(cbs, { ...DEFAULT_MATCH, ...WIDE, variant }, DEFAULT_SETTINGS);
      readable(menu, `home ${variant}`);
      readable(menu.rules, `rules ${variant}`);
      menu.records.show('nightmare', variant);
      readable(menu.records, `records ${variant}, empty`);
      expect(texts(menu.records).filter((t) => t.text === '-')).toHaveLength(MENU_MAPS.length * 5);
      menu.setRecords(FULL_BOOK);
      readable(menu, `home ${variant}, played`);
      readable(menu.records, `records ${variant}`);
      expect(texts(menu.records).filter((t) => t.text === '1234/1234')).toHaveLength(MENU_MAPS.length);
    }
  });

  it('results show the own values, mark the beaten ones and count the matches otherwise', () => {
    const screen = new ResultsScreen(), all = [actor(0, 5), actor(1, 4)];
    const words = (own: OwnSummary | null): string[] => {
      screen.setResults(all, 0, 0, false, { arena: 'A', opponents: 'B', overtime: false, decision: '', own });
      readable(screen, 'results, own values');
      return texts(screen).map((t) => t.text);
    };
    const own: OwnSummary = { spree: 12, pace: 12.5, wins: 123, matches: 456, news: [] };
    expect(words(own)).toEqual(expect.arrayContaining(['12', '12.5', '123 OF 456 MATCHES WON HERE']));
    expect(words({ ...own, news: ['spree'] })).toContain('NEW RECORD!');
    expect(words({ ...own, news: ['spree', 'pace'] })).toContain('NEW RECORDS!');
    expect(words({ ...own, pace: 0 })).toContain('-');
    expect(words(null)).not.toContain('FRAGS/MIN');
  });

  it('settings fit in every group and with every choice', () => {
    const variants = [
      DEFAULT_SETTINGS,
      { ...DEFAULT_SETTINGS, dominantHand: 'left', turnMode: 'smooth', moveDirection: 'head', quality: 'performance', knockback: 'full', reticle: 'off' },
      { ...DEFAULT_SETTINGS, moveDirection: 'headFixed', quality: 'quality', knockback: 'off', heightOffset: -0.5 },
    ] as const;
    for (const s of variants) {
      const menu = new SettingsMenu({ onSettingsChanged: () => {}, onClose: () => {} }, s);
      for (const tab of SETTINGS_TABS) {
        menu.setTab(tab);
        readable(menu, `settings ${tab}`);
      }
      menu.setTab('comfort');
      menu.onClick('a:calibrate'); // no headset: explains itself
      menu.onClick('reset');
      readable(menu, 'settings, reset armed');
      menu.setHeadHeight(1.2);
      menu.onClick('a:calibrate');
      readable(menu, 'settings, calibrating');
    }
  });

  it('pause menu fits inside its plate', () => {
    for (const mapId of MENU_MAPS) {
      const menu = new PauseMenu({ onResume: () => {}, onSettings: () => {}, onRestart: () => {}, onQuit: () => {} });
      const c = { ...DEFAULT_MATCH, ...WIDE };
      menu.setInfo({ mapId, opponents: opponentsText(c), limits: limitsText(c), place: '10TH OF 11', score: '12 frags, 17 behind TREMOLO', clockLabel: 'OVERTIME LEFT', clock: '14:59' });
      readable(menu, `pause ${mapId}`, PAUSE_FRAME);
      menu.onClick('restart');
      expect(texts(menu).some((t) => t.text === 'REALLY RESTART?')).toBe(true);
      menu.onClick('quit');
      readable(menu, 'pause, confirm', PAUSE_FRAME);
    }
  });

  const actor = (id: number, frags: number, name = `TREMOLO ${id}`): Parameters<ResultsScreen['setResults']>[0][number] => ({
    id, name, color: 0xffffff, kind: id === 0 ? 'player' : 'bot', frags, deaths: 28, shotsFired: 100, shotsHit: 40, damageDealt: 12345,
  }) as never;
  it('results fit for every outcome, with two and with eleven players', () => {
    for (const n of [2, 11]) for (const mapId of MENU_MAPS) {
      const c = { ...DEFAULT_MATCH, ...WIDE };
      const actors = Array.from({ length: n }, (_, i) => actor(i, 30 - i));
      const screen = new ResultsScreen();
      for (const [winner, draw, overtime] of [[0, false, false], [1, false, true], [-1, true, true], [0, false, true]] as const) {
        screen.setResults(actors, 0, winner, draw, { arena: mapId, opponents: opponentsText(c), overtime, decision: decisionText(draw, overtime, 30, 30) });
        readable(screen, `results ${winner} ${draw} ${n}`);
      }
      screen.setResults(actors, -1, 1, false, { arena: mapId, opponents: opponentsText(c), overtime: false, decision: decisionText(false, false, 29, 30) });
      readable(screen, 'results, spectator');
    }
  });

  it('results name the outcome and how it came about', () => {
    expect(decisionText(false, false, 15, 15)).toBe('Frag limit of 15 reached.');
    expect(decisionText(false, false, 9, 15)).toBe('Time is up.');
    expect(decisionText(false, false, 9, 0)).toBe('Time is up.');
    expect(decisionText(false, true, 9, 15)).toContain('overtime');
    expect(decisionText(true, true, 9, 15)).toContain('level');
    const screen = new ResultsScreen(), all = [actor(0, 5), actor(1, 5)];
    const words = (winner: number, draw: boolean): string[] => {
      screen.setResults(all, 0, winner, draw, { arena: 'A', opponents: 'B', overtime: false, decision: '' });
      return texts(screen).map((t) => t.text);
    };
    expect(words(0, false)).toContain('VICTORY');
    expect(words(1, false)).toEqual(expect.arrayContaining(['DEFEAT', 'TREMOLO 1 WINS']));
    expect(words(-1, true)).toEqual(expect.arrayContaining(['DRAW', 'NO WINNER']));
    // Level on frags is first together, also with more deaths; the others keep their places.
    const trio = [{ ...actor(0, 8), deaths: 9 }, { ...actor(1, 8), deaths: 2 }, actor(2, 3)];
    screen.setResults(trio, 0, -1, true, { arena: 'A', opponents: 'B', overtime: true, decision: '' });
    const seen = texts(screen).map((t) => t.text);
    expect(seen.filter((t) => t === '=1')).toHaveLength(2);
    expect(seen).toEqual(expect.arrayContaining(['1ST', '3']));
    expect(seen).not.toContain('2ND');
  });

  it('loading screen fits for every arena, tip and step', () => {
    const screen = new LoadingScreen(null), c = { ...DEFAULT_MATCH, ...WIDE };
    const line = `${opponentsText(c)}, ${limitsText(c)}`;
    for (const mapId of MENU_MAPS) for (const vr of [false, true]) for (let seed = 0; seed < TIPS.length + 2; seed++) {
      screen.begin(mapId, line, vr, seed);
      readable(screen, `loading ${mapId} ${seed}`);
    }
    for (const step of LOAD_STEPS) {
      screen.step(step);
      readable(screen, step);
    }
  });

  it('tips: numbers are filled in, the right ones for the device, any seed works', () => {
    for (const t of [...TIPS, ...TIPS_VR, ...TIPS_DESKTOP]) expect(t).not.toMatch(/undefined|NaN|object/);
    const all = (vr: boolean): Set<string> => new Set(Array.from({ length: 200 }, (_, i) => tipFor(vr, 0xfffffff0 + i)));
    expect([...all(true)].some((t) => TIPS_DESKTOP.includes(t))).toBe(false);
    expect([...all(false)].some((t) => TIPS_VR.includes(t))).toBe(false);
    expect(all(true).size).toBe(TIPS.length + TIPS_VR.length);
  });

  it('wrapBody keeps every word, coverRect never distorts', () => {
    const text = 'one two three four five six seven eight nine ten';
    expect(wrapBody(text, 16, 200).join(' ')).toBe(text);
    expect(wrapBody(text, 16, 200, 2).at(-1)!.endsWith('...')).toBe(true);
    const r = coverRect(1280, 800, 300, 300, 0.5);
    expect(r).toEqual({ x: 240, y: 0, w: 800, h: 800 });
  });
});

// ---------------------------------------------------------------------------------------------------------------

const identity: UiSpace = { trackingToWorld: (p, o) => o.copy(p), trackingDirToWorld: (d, o) => o.copy(d) };

describe('keyboard', () => {
  it('knows its keys', () => {
    expect(['ArrowUp', 'KeyS', 'ArrowLeft', 'KeyD', 'Enter', 'Space', 'KeyX', 'toString'].map(menuKeyOf)).toEqual(['up', 'down', 'left', 'right', 'press', 'press', null, null]);
  });

  /** All widgets the focus can reach from the start of a screen. */
  function reachable(ws: readonly Widget[], start: string): Set<string> {
    const seen = new Set([start]), open = [start];
    while (open.length > 0) {
      const at = open.pop()!;
      for (const d of ['up', 'down', 'left', 'right'] as const) {
        const to = nextFocus(ws, at, d)!;
        if (!seen.has(to)) {
          seen.add(to);
          open.push(to);
        }
      }
    }
    return seen;
  }

  it('reaches every enabled widget of every screen', () => {
    const home = new MainMenu(cbs, DEFAULT_MATCH, DEFAULT_SETTINGS, { debug: true });
    const settings = new SettingsMenu({ onSettingsChanged: () => {}, onClose: () => {} }, DEFAULT_SETTINGS);
    const pause = new PauseMenu({ onResume: () => {}, onSettings: () => {}, onRestart: () => {}, onQuit: () => {} });
    const check = (p: Panel & { focusStart?: string }, name: string): void => {
      const on = p.widgetList.filter((w) => w.enabled !== false).map((w) => w.id), start = nextFocus(p.widgetList, null, 'down', p.focusStart)!;
      if (p.focusStart !== undefined) expect(start, name).toBe(p.focusStart);
      expect([...reachable(p.widgetList, start)].sort(), name).toEqual([...on].sort());
    };
    for (const [p, n] of [[home, 'home'], [home.arenas, 'arenas'], [home.rules, 'rules'], [pause, 'pause'], [new ResultsScreen(), 'results']] as const) check(p, n);
    for (const tab of SETTINGS_TABS) {
      settings.setTab(tab);
      check(settings, tab);
    }
  });

  it('starts a match with keys alone, and one press does one thing', () => {
    const ui = new UiManager({ desktop: true }), a = createInputActions(), starts: MatchConfig[] = [];
    a.head.valid = true;
    a.head.position.set(0, 1.6, 0);
    const menu: MainMenu = new MainMenu({ ...cbs, onStart: (c) => starts.push(c), onOpen: (s) => ui.push(s), onClose: () => void ui.pop() });
    ui.push(menu);
    const run = (s: number): void => { for (let t = 0; t < s; t += 1 / 60) ui.update(1 / 60, a, identity); };
    run(0.1);
    expect(ui.key('Enter')).toBe(false); // nothing focused yet
    for (const k of ['ArrowDown', 'ArrowDown']) ui.key(k);
    expect(menu.focus).toBe('arena');
    ui.key('Enter');
    expect(ui.top).toBe(menu.arenas);
    ui.key('ArrowRight');
    const at = menu.arenas.focus!;
    ui.key('Enter'); // still inside the lock after the screen change
    expect(menu.getConfig().mapId).toBe(DEFAULT_MATCH.mapId);
    run(SCREEN_CHANGE_LOCK + 0.05);
    ui.key('ArrowRight');
    ui.key('Enter');
    expect(`map:${menu.getConfig().mapId}`).toBe(menu.arenas.focus);
    expect(menu.arenas.focus).not.toBe(at);
    ui.back();
    run(SCREEN_CHANGE_LOCK + 0.05);
    ui.key('ArrowDown');
    ui.key('Space');
    expect(starts).toHaveLength(1);
  });
});

describe('screens on one shared surface', () => {
  it('draw again when they are shown, and disposing one leaves the surface alone', () => {
    const surface = createPanelSurface(MENU.w, MENU.h, true), ui = new UiManager({}), a = createInputActions();
    a.head.valid = true;
    a.head.position.set(0, 1.6, 0);
    let freed = 0;
    surface.texture.addEventListener('dispose', () => freed++);
    const menu = new MainMenu(cbs, DEFAULT_MATCH, DEFAULT_SETTINGS, { surface }), settings = new SettingsMenu({ onSettingsChanged: () => {}, onClose: () => {} }, DEFAULT_SETTINGS, surface);
    const last = (): string[] => {
      drawn.length = 0;
      ui.update(1 / 72, a, identity);
      return drawn.map((t) => t.text);
    };
    ui.push(menu);
    expect(last()).toContain('START MATCH');
    ui.push(settings);
    expect(last()).toContain('SETTINGS');
    ui.pop();
    expect(last()).toContain('START MATCH');
    settings.dispose();
    menu.dispose();
    expect(freed).toBe(0);
  });

  it('results ignore the trigger the player still holds', () => {
    const ui = new UiManager({}), a = createInputActions(), log: string[] = [];
    a.head.valid = true;
    a.head.position.set(0, 1.6, 0);
    a.pointer.valid = true;
    a.pointer.hand = 'right';
    const screen = new ResultsScreen();
    screen.onRematch = () => log.push('rematch');
    ui.push(screen);
    const frame = (press: boolean, held: boolean): void => {
      const w = screen.widgetList[0]!, m = MENU.widthM / MENU.w;
      a.pointer.origin.set(0, 1.6, 0);
      a.pointer.direction.set((w.x + w.w / 2 - MENU.w / 2) * m, -0.1 - (w.y + w.h / 2 - MENU.h / 2) * m, -1.9).normalize();
      a.pointer.selectPressed = press;
      a.pointer.selectHeld = held;
      ui.update(1 / 72, a, identity);
    };
    const pull = (): void => { frame(true, true); frame(false, false); };
    frame(false, false);
    pull();
    expect(log).toEqual([]);
    for (let t = 0; t < RESULTS_PRESS_DELAY; t += 1 / 72) frame(false, false);
    pull();
    expect(log).toEqual(['rematch']);
  });
});
