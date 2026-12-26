// The climb in the menus: chosen on the home screen, with a place of its own, and only rows that matter.
import { Vector2 } from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DEFAULT_MATCH, type MatchConfig } from '../../src/config/match';
import { DEFAULT_SETTINGS } from '../../src/config/settings';
import { MODE_IDS } from '../../src/config/survival';
import { MENU_MAPS } from '../../src/maps/registry';
import { climbMessage, gapTime } from '../../src/ui/Announcements';
import { MainMenu, mainMenuLayout } from '../../src/ui/MainMenu';
import { ruleKeys } from '../../src/ui/MatchSetup';
import { MENU } from '../../src/ui/menu/kit';
import { formatTime } from '../../src/ui/theme';
import { documentStub } from '../ui/canvasStub';

beforeAll(() => vi.stubGlobal('document', documentStub));
afterAll(() => vi.unstubAllGlobals());

function menu(config: Partial<MatchConfig> = {}): { m: MainMenu; started: MatchConfig[] } {
  const started: MatchConfig[] = [], none = (): void => {};
  return { started, m: new MainMenu({ onStart: (c) => started.push(c), onSettings: none, onOpen: none, onClose: none, onExit: none, onSettingsChanged: none }, { ...DEFAULT_MATCH, ...config }, DEFAULT_SETTINGS) };
}

describe('home screen', () => {
  it('switches the mode in one click and remembers the arena and its rules over a climb', () => {
    const { m, started } = menu({ mapId: 'archive', variant: 'oneHit', botCount: 8 });
    m.onClick('mode:climb');
    expect(m.config).toMatchObject({ mode: 'climb', mapId: 'highline', clock: true });
    m.onClick('clock');
    expect(m.config.clock).toBe(false);
    m.onClick('start');
    expect(started[0]).toMatchObject({ mode: 'climb', mapId: 'highline', clock: false });
    m.onClick('mode:deathmatch');
    expect(m.config).toMatchObject({ mode: 'deathmatch', mapId: 'archive', botCount: 8 });
    m.onClick('mode:survival');
    expect(m.config).toMatchObject({ mode: 'survival', mapId: 'archive' });
  });

  it('has the same buttons at the same places in every mode; the clock stands where the arena is chosen', () => {
    const ids = (mode: (typeof MODE_IDS)[number]): string[] => mainMenuLayout(mode).map((w) => w.id);
    expect(ids('survival')).toEqual(ids('deathmatch'));
    expect(ids('climb')).toEqual(ids('deathmatch').map((id) => (id === 'arena' ? 'clock' : id)));
    expect(ids('campaign')).toEqual(ids('deathmatch').map((id) => (id === 'arena' ? 'chapters' : id)));
    expect(mainMenuLayout('climb').map((w) => w.y)).toEqual(mainMenuLayout().map((w) => w.y));
    const { m } = menu({ mode: 'climb' }), w = mainMenuLayout().find((v) => v.id === 'arena')!, hit = (): string | null => m.hitTest(new Vector2((w.x + 60) / MENU.w, 1 - (w.y + 20) / MENU.h));
    expect(hit()).toBe('clock');
    m.setConfig(DEFAULT_MATCH);
    expect(hit()).toBe('arena');
  });

  it('the tower is no arena, and the rules show only what counts in the mode', () => {
    expect(MENU_MAPS).not.toContain('highline');
    expect(ruleKeys('climb')).toEqual(['clock', 'enemies', 'speed']);
    for (const mode of MODE_IDS) expect(ruleKeys(mode)).not.toContain('mode');
  });
});

describe('on the way', () => {
  const run = { splits: [0, 20, -1], clock: true, targets: 14 };
  it('a checkpoint tells how far the run is ahead of the best one or behind it', () => {
    expect(climbMessage({ type: 'checkpoint', index: 1, time: 18.7 }, run)).toMatchObject({ text: 'CHECKPOINT -1.3', meta: { tone: 'self' } });
    expect(climbMessage({ type: 'checkpoint', index: 1, time: 21.04 }, run)).toMatchObject({ text: 'CHECKPOINT +1.0', meta: { tone: 'warn' } });
    for (const other of [{ ...run, splits: [] }, { ...run, clock: false }]) expect(climbMessage({ type: 'checkpoint', index: 1, time: 9 }, other)!.text).toBe('CHECKPOINT');
    expect(climbMessage({ type: 'checkpoint', index: 2, time: 9 }, run)!.text).toBe('CHECKPOINT'); // the best run passed it by
  });

  it('says nothing about a match: no start of a fight, no winner', () => {
    expect(climbMessage({ type: 'countdown', seconds: 0 }, run)!.text).toBe('UP YOU GO!');
    expect(climbMessage({ type: 'countdown', seconds: 2 }, run)).toBeUndefined();
    expect(climbMessage({ type: 'matchEnd', winner: -1, draw: false }, run)).toBeNull();
    expect(climbMessage({ type: 'courseStart' }, { ...run, clock: false })).toBeNull();
  });

  it('an enemy down is told in seconds while the clock counts, and as in a match without it', () => {
    const kill = { type: 'kill', killer: 0, victim: 3, weapon: 'pulse' };
    expect(climbMessage(kill, run)).toMatchObject({ text: 'ENEMY DOWN: 3 S LESS' });
    expect(climbMessage(kill, { ...run, clock: false })).toBeUndefined();
    expect(climbMessage({ ...kill, killer: 3, victim: 0 }, run)).toBeUndefined();
  });

  it('times', () => {
    expect([0, 59.96, 60, 92.44, 600].map(formatTime)).toEqual(['0:00.0', '0:59.9', '1:00.0', '1:32.4', '10:00.0']);
    expect([1.44, -0.8, 0].map(gapTime)).toEqual(['+1.4', '-0.8', '+0.0']);
  });
});
