// Survival on screen: rows of the rules, HUD state, arrow to the last enemy.
import { Camera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { announcerLineFor } from '../../src/audio/Announcer';
import { DEFAULT_MATCH, validateMatchConfig, type MatchConfig } from '../../src/config/match';
import { DEFAULT_SETTINGS } from '../../src/config/settings';
import { DEFAULT_LIVES, SURVIVAL_VARIANTS } from '../../src/config/survival';
import { DIFFICULTY_IDS } from '../../src/core/types';
import { parseParams } from '../../src/debug/params';
import { EnemyLocator } from '../../src/ui/EnemyLocator';
import { SurvivalHudState } from '../../src/ui/hud/survival';
import { limitsText, matchText, opponentsText, ruleKeys, ruleNote, ruleOptions, ruleValue, setRule, stepMatchRow, type RuleKey } from '../../src/ui/MatchSetup';

const S = DEFAULT_SETTINGS;
const set = (c: MatchConfig, row: RuleKey, value: string): MatchConfig => setRule(row, value, c, S).config;
const survival = validateMatchConfig({ ...DEFAULT_MATCH, mode: 'survival' });

describe('rules of survival', () => {
  it('hide what does not apply', () => {
    for (const row of ['bots', 'frag', 'time'] as const) {
      expect(ruleKeys('survival')).not.toContain(row);
      expect(ruleKeys('deathmatch')).toContain(row);
    }
    expect(ruleKeys('deathmatch')).not.toContain('lives');
    expect(ruleOptions('variant', false, 'survival').map((o) => o.value)).toEqual([...SURVIVAL_VARIANTS]);
    expect(ruleOptions('variant', false).length).toBe(5);
  });

  it('a variant that does not fit falls back to the classic rules', () => {
    expect(set({ ...DEFAULT_MATCH, variant: 'oneHit' }, 'mode', 'survival')).toMatchObject({ mode: 'survival', variant: 'classic' });
    expect(set({ ...DEFAULT_MATCH, variant: 'lowGravity' }, 'mode', 'survival').variant).toBe('lowGravity');
  });

  it('the switch back keeps bots and limits', () => {
    const c = { ...DEFAULT_MATCH, botCount: 7, fragLimit: 25, timeLimitMin: 5 };
    expect(set(set(c, 'mode', 'survival'), 'mode', 'deathmatch')).toEqual(validateMatchConfig(c));
  });

  it('the lives follow the difficulty until they are chosen', () => {
    for (const d of DIFFICULTY_IDS) expect(ruleValue('lives', set(survival, 'difficulty', d), S)).toBe(String(DEFAULT_LIVES[d]));
    const chosen = set(survival, 'lives', '15');
    expect(ruleValue('lives', chosen, S)).toBe('15');
    expect(ruleNote('lives', chosen, S, '')).toContain('does not count');
    expect(ruleNote('lives', set(survival, 'lives', '1'), S, '')).not.toContain('does not count');
    expect(ruleValue('lives', set(chosen, 'difficulty', 'hard'), S)).toBe('3');
    expect(set(chosen, 'lives', String(DEFAULT_LIVES[survival.difficulty])).lives).toBe(0);
    expect(stepMatchRow(survival, 'lives', 1, false).lives).toBe(7);
  });

  it('lines about a match', () => {
    expect(opponentsText(survival)).toBe('Survival - Medium');
    expect(limitsText(survival)).toBe('5 lives');
    expect(limitsText({ ...survival, lives: 1 })).toBe('1 life');
    expect(matchText({ ...survival, variant: 'powerRush' })).toMatch(/^Survival - .+ - Medium$/);
    expect(opponentsText(DEFAULT_MATCH)).toMatch(/bots - /);
  });

  it('URL parameters', () => {
    expect(parseParams('?mode=survival&lives=3')).toMatchObject({ mode: 'survival', lives: 3 });
    expect(parseParams('?mode=foo')).toMatchObject({ mode: null, lives: null });
  });
});

describe('announcer', () => {
  it('has a line for every turn of a run', () => {
    const line = (e: object): string | null => announcerLineFor(e as never, 0);
    expect(line({ type: 'waveStart', wave: 1, kind: 'normal', count: 2 })).toBe('wave_new');
    expect(line({ type: 'waveStart', wave: 5, kind: 'rockets', count: 5 })).toBe('wave_special');
    expect(line({ type: 'waveStart', wave: 10, kind: 'boss', count: 1 })).toBe('wave_boss');
    expect(line({ type: 'lastEnemy', actor: 4 })).toBe('last_enemy');
    expect(line({ type: 'lifeLost', lives: 1 })).toBe('last_life');
    expect(line({ type: 'lifeLost', lives: 2 })).toBeNull();
    expect(line({ type: 'matchEnd', winner: -1, draw: false })).toBe('run_over');
    expect(line({ type: 'matchEnd', winner: -1, draw: true })).toBe('draw');
  });
});

describe('HUD state', () => {
  const world = (over: object, actors: object[] = [{}], time = 0): never =>
    ({ time, actors, survival: { phase: 'fight', wave: 4, down: 1, lives: 3, nextAt: 0, def: { count: 5, bosses: 0, kind: 'normal' }, ...over } }) as never;

  it('redraws only when something visible changes', () => {
    const s = new SurvivalHudState();
    expect(s.sync(world({}))).toBe(true);
    expect(s).toMatchObject({ on: true, wave: 4, lives: 3, enemies: 4, pause: 0, special: false, boss: -1, shownWave: 4 });
    expect(s.sync(world({}))).toBe(false);
    expect(s.sync(world({ down: 2 }))).toBe(true);
    expect(s.sync(world({ phase: 'pause', nextAt: 8 }, [{}], 0.3))).toBe(true);
    expect(s).toMatchObject({ pause: 8, enemies: 0, shownWave: 5 });
    expect(s.sync(world({ phase: 'pause', nextAt: 8 }, [{}], 0.9))).toBe(false);
    expect(s.sync(world({ phase: 'pause', nextAt: 8 }, [{}], 1.1))).toBe(true);
  });

  it('shows the health of a giant, not that of its helpers', () => {
    const s = new SurvivalHudState(), def = { count: 3, bosses: 1, kind: 'boss' };
    s.sync(world({ def }, [{}, { scale: 1.2, maxHealth: 600, health: 150, alive: true }, { scale: 1, maxHealth: 100, health: 100, alive: true }]));
    expect(s.bossShare).toBeCloseTo(0.25);
    expect(s.special).toBe(true);
  });
});

describe('way to the last enemy', () => {
  const setup = (): { cam: Camera; loc: EnemyLocator; tip: () => { x: number; y: number }; mid: () => Vector3 } => {
    const cam = new Camera();
    cam.position.set(0, 1.6, 0);
    cam.updateMatrixWorld();
    const loc = new EnemyLocator(cam), pos = (): ArrayLike<number> => loc.mesh.geometry.getAttribute('position').array;
    // vertex 12 is the tip of the bright chevron, vertex 17 the inner corner on the axis
    const at = (v: number): Vector3 => new Vector3(pos()[v * 3], pos()[v * 3 + 1], pos()[v * 3 + 2]);
    return { cam, loc, tip: () => { const d = at(12).sub(at(17)); return { x: d.x, y: d.y }; }, mid: () => at(17) };
  };

  it('costs nothing without a last enemy', () => {
    const { loc } = setup();
    loc.update(0.016, null, 0, true);
    expect(loc.mesh.visible).toBe(false);
    expect(loc.mode).toBe('off');
  });

  it('hangs over an enemy in front, points at the side or down to one that is not', () => {
    const { loc, tip, mid } = setup();
    loc.update(0.016, new Vector3(1, 0, -10), 1.6, true);
    expect(loc.mode).toBe('marker');
    expect(mid().x).toBeCloseTo(1);
    expect(mid().z).toBeCloseTo(-10);
    expect(tip().y).toBeLessThan(0);
    loc.update(0.016, new Vector3(10, 0, 0.01), 1.6, true);
    expect(loc.mode).toBe('arrow');
    expect(tip().x).toBeGreaterThan(0);
    expect(Math.abs(tip().x)).toBeGreaterThan(Math.abs(tip().y));
    loc.update(0.016, new Vector3(-10, 0, 2), 1.6, true);
    expect(tip().x).toBeLessThan(0);
    loc.update(0.016, new Vector3(0, 0, 10), 1.6, true); // right behind: down, not up
    expect(tip().y).toBeLessThan(0);
  });

  it('stays in reach of both eyes however far the enemy is', () => {
    const { loc, mid } = setup();
    loc.setXr(true);
    loc.update(0.016, new Vector3(0, 0, -90), 1.6, true);
    expect(mid().z).toBeCloseTo(-40);
  });
});
