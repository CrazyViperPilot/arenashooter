// Every screen in every language, measured with the game's own typeface: a cut, too small, overflowing or overlapping text
// fails here. Also the language switch itself: on every menu, and usable without reading a word.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { BOT_ROSTER } from '../../src/config/botNames';
import { LANGUAGES, type Language } from '../../src/config/language';
import { LAST_CHAPTER } from '../../src/config/campaign';
import { recordKey } from '../../src/config/records';
import { DEFAULT_MATCH, validateMatchConfig, type MatchConfig } from '../../src/config/match';
import { DEFAULT_SETTINGS, type Settings } from '../../src/config/settings';
import { DIFFICULTY_IDS, MOVE_SPEED_IDS, WEAPON_ORDER } from '../../src/core/types';
import { setLanguage, t } from '../../src/i18n/i18n';
import { chapterStory } from '../../src/i18n/story';
import { MENU_MAPS } from '../../src/maps/registry';
import { announcementFor, campaignMessage, climbMessage, killMessage, waveTicker } from '../../src/ui/Announcements';
import { CampaignResults } from '../../src/ui/CampaignResults';
import { ClimbResults } from '../../src/ui/ClimbResults';
import { ClimbHudState, drawClimbHeader, drawClimbWrist } from '../../src/ui/hud/climb';
import { createGunPlateState, drawGunPlate } from '../../src/ui/hud/gunPlate';
import { HUD_SIZES } from '../../src/ui/hud/layout';
import { fitText, textWidth } from '../../src/ui/hud/type';
import { killPhrase } from '../../src/ui/KillFeed';
import { LOAD_STEPS, LoadingScreen } from '../../src/ui/LoadingScreen';
import { MainMenu, type MainMenuCallbacks } from '../../src/ui/MainMenu';
import { VARIANT_IDS } from '../../src/config/variants';
import { limitsText, matchText, opponentsText, rulesText, runText } from '../../src/ui/MatchSetup';
import { chapterText, levelText } from '../../src/ui/menu/chapters';
import { MENU, MIN_CAP, MIN_TARGET, type MenuScreen } from '../../src/ui/menu/kit';
import { SPECIAL_KINDS, SURVIVAL_VARIANTS } from '../../src/config/survival';
import { drawSurvivalHeader, drawSurvivalWrist, SurvivalHudState } from '../../src/ui/hud/survival';
import { createHudStyle } from '../../src/ui/hud/tokens';
import { SurvivalResults } from '../../src/ui/SurvivalResults';
import { TIPS, TIPS_CAMPAIGN, TIPS_CLIMB, TIPS_DESKTOP, TIPS_SURVIVAL, TIPS_VR } from '../../src/ui/menu/tips';
import type { Panel } from '../../src/ui/Panel';
import { PAUSE_FRAME, PauseMenu } from '../../src/ui/PauseMenu';
import { decisionText, ResultsScreen } from '../../src/ui/ResultsScreen';
import { Scoreboard, SCORE_SIZE, standingLine } from '../../src/ui/Scoreboard';
import { SETTINGS_TABS, SettingsMenu } from '../../src/ui/SettingsMenu';
import { ctxStub, documentStub } from '../ui/canvasStub';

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
afterEach(() => setLanguage('en'));

function texts(panel: Panel): Drawn[] {
  drawn.length = 0;
  panel.refresh();
  panel.update(0);
  return [...drawn];
}

function check(list: readonly Drawn[], what: string, box: { x: number; w: number }, minSize: number): void {
  for (const a of list) {
    expect(a.text.endsWith('..'), `${what}: "${a.text}" is cut`).toBe(false);
    expect(a.text, what).not.toMatch(/[{}|]|undefined|NaN/);
    expect(a.size, `${what}: "${a.text}"`).toBeGreaterThanOrEqual(minSize);
    expect(a.x0, `${what}: "${a.text}"`).toBeGreaterThanOrEqual(box.x);
    expect(a.x1, `${what}: "${a.text}"`).toBeLessThanOrEqual(box.x + box.w);
  }
  for (let i = 0; i < list.length; i++) for (let k = i + 1; k < list.length; k++) {
    const a = list[i]!, b = list[k]!;
    const apart = a.x1 <= b.x0 || b.x1 <= a.x0 || a.y <= b.y - b.size || b.y <= a.y - a.size;
    expect(apart, `${what}: "${a.text}" runs into "${b.text}"`).toBe(true);
  }
}
const readable = (panel: Panel, what: string, box: { x: number; w: number } = { x: 0, w: MENU.w }): void => {
  const list = texts(panel);
  expect(list.length, what).toBeGreaterThan(3);
  check(list, what, box, MIN_CAP);
};

const cbs: MainMenuCallbacks = { onStart: () => {}, onSettings: () => {}, onOpen: () => {}, onClose: () => {}, onExit: () => {}, onSettingsChanged: () => {} };
const WIDE: Partial<MatchConfig> = { botCount: 10, fragLimit: 30, timeLimitMin: 15 };
/** Widest name of a bot. */
const NAME = BOT_ROSTER.map((b) => b.name.toUpperCase()).reduce((a, b) => (textWidth(b, 20) > textWidth(a, 20) ? b : a));

describe.each(LANGUAGES)('%s', (language: Language) => {
  const inLanguage = (name: string, fn: () => void): void => it(name, () => { setLanguage(language); fn(); });

  inLanguage('home, arenas and rules', () => {
    for (const mapId of MENU_MAPS) for (const difficulty of DIFFICULTY_IDS) {
      const menu = new MainMenu(cbs, { ...DEFAULT_MATCH, ...WIDE, difficulty, mapId }, DEFAULT_SETTINGS);
      menu.setVr(difficulty === 'easy');
      readable(menu, `home ${mapId}`);
      readable(menu.arenas, `arenas ${mapId}`);
      for (const moveSpeed of MOVE_SPEED_IDS) {
        menu.config = { ...menu.config, moveSpeed, fragLimit: moveSpeed === 'fast' ? 0 : 30, timeLimitMin: moveSpeed === 'comfort' ? 0 : 15 };
        menu.settings = { ...DEFAULT_SETTINGS, knockback: moveSpeed === 'fast' ? 'full' : moveSpeed === 'comfort' ? 'off' : 'reduced' };
        readable(menu.rules, `rules ${mapId}`);
      }
    }
  });

  inLanguage('settings', () => {
    const variants: Settings[] = [
      { ...DEFAULT_SETTINGS },
      { ...DEFAULT_SETTINGS, dominantHand: 'left', turnMode: 'smooth', moveDirection: 'head', quality: 'performance', knockback: 'full', reticle: 'off' },
      { ...DEFAULT_SETTINGS, moveDirection: 'headFixed', quality: 'quality', knockback: 'off', heightOffset: -0.5 },
    ];
    for (const s of variants) {
      const menu = new SettingsMenu({ onSettingsChanged: () => {}, onClose: () => {} }, { ...s, language });
      for (const tab of SETTINGS_TABS) {
        menu.setTab(tab);
        readable(menu, `settings ${tab}`);
      }
      menu.setTab('comfort');
      menu.onClick('a:calibrate');
      menu.onClick('reset');
      readable(menu, 'settings, reset armed');
      menu.onClick('reset');
      readable(menu, 'settings, reset done');
      menu.setHeadHeight(1.2);
      menu.onClick('a:calibrate');
      readable(menu, 'settings, calibrating');
      menu.tick(4);
      readable(menu, 'settings, calibrated');
    }
  });

  inLanguage('pause', () => {
    const menu = new PauseMenu({ onResume: () => {}, onSettings: () => {}, onRestart: () => {}, onQuit: () => {} });
    const c = { ...DEFAULT_MATCH, ...WIDE }, frags = t('{n} frag|{n} frags', { n: 12 });
    for (const difficulty of DIFFICULTY_IDS) for (const clockLabel of [t('OVERTIME LEFT'), t('TIME PLAYED'), t('TIME LEFT')]) {
      menu.setInfo({
        mapId: 'reactor', opponents: opponentsText({ ...c, difficulty }), limits: limitsText(c), place: t('{place} OF {players}', { place: language === 'en' ? '10TH' : '10.', players: 11 }),
        score: t('{frags}, {gap} behind {name}', { frags, gap: 17, name: NAME }), clockLabel, clock: '14:59',
      });
      readable(menu, 'pause', PAUSE_FRAME);
    }
    for (const id of ['restart', 'quit']) {
      menu.onClick(id);
      readable(menu, `pause, confirm ${id}`, PAUSE_FRAME);
    }
  });

  inLanguage('results', () => {
    for (const n of [2, 11]) for (const difficulty of DIFFICULTY_IDS) {
      const actors = Array.from({ length: n }, (_, i) => ({ id: i, name: NAME, color: 0xffffff, kind: i === 0 ? 'player' : 'bot', frags: 30 - i, deaths: 28, shotsFired: 100, shotsHit: 40, damageDealt: 12345 }));
      const screen = new ResultsScreen(), summary = { arena: 'SUNKEN ARCHIVE', opponents: matchText({ botCount: 10, difficulty, variant: 'lowGravity' }) };
      for (const [player, winner, draw, overtime] of [[0, 0, false, false], [0, 1, false, true], [0, -1, true, true], [-1, 1, false, false]] as const) {
        screen.setResults(actors, player, winner, draw, { ...summary, own: { spree: 30, pace: 12.5, wins: 123, matches: 456, news: overtime ? ['spree'] : draw ? [] : ['spree', 'pace'] }, overtime, decision: decisionText(draw, overtime, winner === 1 ? 3 : 30, 30) });
        readable(screen, `results ${player} ${winner} ${n}`);
      }
    }
  });

  // The longest entry of every record column.
  const best = { runs: 1234, bestWave: 123, bestKills: 9999, bestSeconds: 5999, bestAccuracy: 100 };
  const runs = (lives: readonly number[]): MatchConfig[] => SURVIVAL_VARIANTS.flatMap((variant) => DIFFICULTY_IDS.flatMap((difficulty) =>
    lives.map((n): MatchConfig => ({ ...DEFAULT_MATCH, ...WIDE, mode: 'survival', difficulty, variant, lives: n, mapId: 'archive' }))));

  const bestClimb = { runs: 1234, bestTime: 599.9, fewestFalls: 88, mostTargets: 14, splits: [], ghost: '' };
  const climbs = MOVE_SPEED_IDS.flatMap((moveSpeed) => [true, false].flatMap((clock) => [true, false].map((enemies) => validateMatchConfig({ ...DEFAULT_MATCH, mode: 'climb', moveSpeed, clock, enemies }))));
  inLanguage('climb: menus, loading, pause and results', () => {
    const pause = new PauseMenu({ onResume: () => {}, onSettings: () => {}, onRestart: () => {}, onQuit: () => {} }), loading = new LoadingScreen(null), end = new ClimbResults();
    for (const c of climbs) for (const played of [false, true]) {
      const menu = new MainMenu(cbs, c, DEFAULT_SETTINGS);
      if (played) menu.setClimbs({ comfort: bestClimb, standard: bestClimb, fast: { ...bestClimb, bestTime: 40 }, 'comfort:enemies': bestClimb, 'standard:enemies': bestClimb, 'fast:enemies': bestClimb });
      readable(menu, 'home, climb');
      readable(menu.rules, 'rules, climb');
      menu.records.enemies = c.enemies;
      menu.records.show('medium', 'classic', 'climb');
      readable(menu.records, 'records, climb');
    }
    climbs.forEach((c, i) => {
      for (const seed of [i, i + climbs.length]) { loading.begin('highline', `${opponentsText(c)}, ${rulesText(c)}`, i % 2 === 0, seed, 'climb'); readable(loading, 'loading, climb'); }
      const score = `${t('Checkpoint {n}/{all}', { n: 14, all: 15 })}, ${t('{n} fall|{n} falls', { n: 88 })}`;
      for (const clockLabel of [t('YOUR TIME'), t('TIME ON THE WAY')]) {
        pause.setInfo({ mapId: 'highline', opponents: matchText(c), limits: limitsText(c), placeLabel: t('YOUR HEIGHT'), place: `113 ${t('M')}`, score, clockLabel, clock: '99:59' });
        readable(pause, 'pause, climb', PAUSE_FRAME);
      }
      for (const time of [40, 120, 200, 599.9]) for (const [best, before, news] of [[null, null, []], [bestClimb, 5999.9, ['time', 'falls', 'targets']], [bestClimb, 30, []]] as const) {
        end.setClimb({ place: 'HIGHLINE', speed: c.moveSpeed, time, falls: 88, targets: 14, total: 14, kills: c.enemies ? 10 : 0, enemies: c.enemies ? 10 : 0, news, best, before });
        readable(end, `end of a climb, ${time}`);
      }
    });
    expect(climbs.length * 2).toBeGreaterThanOrEqual(TIPS_CLIMB.length);
  });

  inLanguage('climb: display and messages on the way', () => {
    const st = createHudStyle(), s = new ClimbHudState();
    for (const clock of [true, false]) {
      Object.assign(s, { on: true, running: true, clock, seconds: 5999, height: 113, checkpoint: 14, checkpoints: 15, targets: 14, total: 14 });
      drawn.length = 0;
      drawClimbHeader(ctxStub, st, s);
      check([...drawn], 'header, climb', { x: 0, w: HUD_SIZES.match.w }, 14);
      for (const enemies of [false, true]) {
        Object.assign(s, { enemies, health: 100 });
        drawn.length = 0;
        drawClimbWrist(ctxStub, st, s);
        check([...drawn], 'wrist, climb', { x: 0, w: 640 }, 30);
      }
      for (const e of [{ type: 'countdown', seconds: 0 }, { type: 'courseStart' }, { type: 'checkpoint', index: 1, time: 80 }, { type: 'checkpoint', index: 2, time: 80 }, { type: 'target', left: 0 }, { type: 'kill', killer: 0, victim: 5 }, { type: 'courseEnd', time: 599 }]) {
        const m = climbMessage(e, { splits: [0, 200, -1], clock, targets: 14 });
        if (m == null) continue;
        const size = m.style === 'big' ? 40 : 20, room = HUD_SIZES.announce.w - 80;
        for (const text of [m.text, m.ticker ?? '']) expect(textWidth(text, size), text).toBeLessThan(room);
      }
    }
  });

  inLanguage('campaign: menus, briefing, loading, pause and records', () => {
    const pause = new PauseMenu({ onResume: () => {}, onSettings: () => {}, onRestart: () => {}, onQuit: () => {} }), loading = new LoadingScreen(null), entry = { wins: 99, bestSeconds: 5999, mostLives: 10 };
    let seed = 0;
    for (const difficulty of DIFFICULTY_IDS) for (let chapter = 1; chapter <= LAST_CHAPTER; chapter++) {
      const c = validateMatchConfig({ ...DEFAULT_MATCH, mode: 'campaign', difficulty, chapter }), menu = new MainMenu(cbs, c, DEFAULT_SETTINGS);
      const book = Object.fromEntries(Array.from({ length: chapter }, (_, i) => [`${i + 1}:${difficulty}`, entry]));
      for (const b of [{}, book]) {
        menu.setCampaign(b);
        readable(menu, `home, chapter ${chapter}`);
        readable(menu.chapters, `chapters ${chapter}`);
        menu.records.show(difficulty, 'classic', 'campaign');
        readable(menu.records, 'records, campaign');
      }
      readable(menu.rules, 'rules, campaign');
      readable(menu.briefing, `briefing ${chapter}`);
      for (const vr of [false, true]) {
        loading.begin(c.mapId, `${opponentsText(c)}, ${rulesText(c)}`, vr, seed++, 'campaign', chapter);
        readable(loading, `loading, chapter ${chapter}`);
      }
      for (const place of [t('THE CORE'), '40 / 40']) {
        pause.setInfo({ mapId: c.mapId, opponents: levelText(difficulty), limits: '', goal: chapterStory(chapter).goal, placeLabel: chapterText(chapter), place, score: t('{n} life left|{n} lives left', { n: 10 }), clockLabel: t('TIME PLAYED'), clock: '99:59' });
        readable(pause, 'pause, campaign', PAUSE_FRAME);
      }
    }
    expect(seed).toBeGreaterThanOrEqual(TIPS_CAMPAIGN.length);
  });

  inLanguage('campaign: results', () => {
    const end = new CampaignResults(null), entry = { wins: 9, bestSeconds: 5999, mostLives: 10 };
    for (let chapter = 1; chapter <= LAST_CHAPTER; chapter++) for (const won of [true, false]) for (const [best, news] of [[null, []], [entry, []], [entry, ['time', 'lives']]] as const) {
      end.setChapter({ chapter, difficulty: 'nightmare', won, seconds: 5999, lives: 10, kills: 99, accuracy: 100, left: chapter === LAST_CHAPTER ? 100 : 40, core: chapter === LAST_CHAPTER, best, news });
      readable(end, `end of chapter ${chapter}, ${won}`);
      if (!won || chapter === LAST_CHAPTER) continue;
      end.onClick('next');
      readable(end, `on to chapter ${chapter + 1}`);
    }
  });

  inLanguage('campaign: display and messages', () => {
    const st = createHudStyle(), s = new SurvivalHudState();
    Object.assign(s, { on: true, campaign: true, lives: 10, enemies: 40, count: 40, pause: 0, special: false });
    for (const over of [{ wave: 3, boss: -1, anchors: -1 }, { wave: 3, boss: 20, anchors: -1 }, { wave: 8, boss: 20, anchors: 3 }, { wave: 8, boss: 20, anchors: 0 }, { wave: 8, boss: 0, anchors: 0 }]) {
      Object.assign(s, over);
      drawn.length = 0;
      drawSurvivalHeader(ctxStub, st, s);
      check([...drawn], 'header, campaign', { x: 0, w: HUD_SIZES.match.w }, 14);
      drawn.length = 0;
      drawSurvivalWrist(ctxStub, st, s, 220, 92);
      check([...drawn], 'wrist, campaign', { x: 0, w: 640 }, 14);
    }
    const room = HUD_SIZES.announce.w;
    for (let chapter = 1; chapter <= LAST_CHAPTER; chapter++) for (const e of [
      { type: 'chapter', part: 'start' }, { type: 'chapter', part: 'commander' }, { type: 'core', part: 'open', stage: 0 }, { type: 'core', part: 'closed', stage: 1 }, { type: 'anchor', left: 2 }, { type: 'anchor', left: 1 },
      { type: 'coreAttack', attack: 'beam' }, { type: 'matchEnd', winner: 0 }, { type: 'matchEnd', winner: -1 },
    ]) {
      const m = campaignMessage(e, { chapter, orbs: 9 })!;
      for (const text of [m.text, m.ticker ?? '']) expect(text).not.toMatch(/[{}|]|undefined/);
      if (m.style === 'small') expect(textWidth(m.text, 23), m.text).toBeLessThanOrEqual(room - 190);
      else expect(textWidth(m.text, 36, 0.17), m.text).toBeLessThanOrEqual(room - 196);
      expect(textWidth(m.ticker ?? '', 23), m.ticker).toBeLessThanOrEqual(room - 190);
    }
  });

  inLanguage('survival: menus', () => {
    for (const c of runs([0, 1, 20])) {
      const menu = new MainMenu(cbs, c, DEFAULT_SETTINGS);
      readable(menu, `home ${c.variant}`);
      readable(menu.rules, `rules ${c.variant} ${c.lives}`);
    }
  });

  inLanguage('survival: records', () => {
    for (const c of runs([0])) {
      const { variant, difficulty } = c, menu = new MainMenu(cbs, c, DEFAULT_SETTINGS);
      menu.records.show(difficulty, variant, 'survival');
      readable(menu.records, 'runs, empty');
      menu.setRuns(Object.fromEntries(MENU_MAPS.map((mapId) => [recordKey({ mapId, difficulty, variant }), best])));
      readable(menu, 'home with runs');
      readable(menu.records, 'runs');
    }
  });

  inLanguage('survival: loading and pause', () => {
    const loading = new LoadingScreen(null), pause = new PauseMenu({ onResume: () => {}, onSettings: () => {}, onRestart: () => {}, onQuit: () => {} });
    runs([0, 1, 20]).forEach((c, seed) => { // more configs than tips: every tip comes up as well
      for (const vr of [false, true]) {
        loading.begin('archive', `${opponentsText(c)}, ${rulesText(c)}`, vr, seed, 'survival');
        readable(loading, `loading ${seed}`);
      }
      const score = `${t('{n} frag|{n} frags', { n: 999 })}, ${t('{n} life left|{n} lives left', { n: 20 })}`;
      pause.setInfo({ mapId: 'archive', opponents: matchText(c), limits: limitsText(c), placeLabel: t('YOUR RUN'), place: t('WAVE {n}', { n: 88 }), score, clockLabel: t('TIME PLAYED'), clock: '99:59' });
      readable(pause, 'pause', PAUSE_FRAME);
    });
    expect(runs([0, 1, 20]).length).toBeGreaterThanOrEqual(TIPS_SURVIVAL.length + Math.max(TIPS_VR.length, TIPS_DESKTOP.length));
  });

  inLanguage('survival: results', () => {
    for (const c of runs([0])) {
      const end = new SurvivalResults(), run = { arena: 'SUNKEN ARCHIVE', rules: runText(c), kills: 999, seconds: 5999, accuracy: 100, damage: 123456, spree: 99, livesBack: 3 };
      for (const wave of [1, 88]) for (const s of [
        { best: null, news: [], extraLives: true }, { best, news: [], extraLives: false }, { best: { ...best, runs: 1 }, news: [], extraLives: false },
        { best, news: ['wave', 'kills', 'seconds', 'accuracy'], extraLives: false },
      ] as const) {
        end.setRun({ ...run, wave, ...s });
        readable(end, `end of a run, wave ${wave}`);
      }
    }
  });

  inLanguage('survival: display during a run', () => {
    const st = createHudStyle(), ctx = ctxStub, s = new SurvivalHudState();
    Object.assign(s, { on: true, wave: 88, lives: 20, enemies: 36, count: 36 });
    for (const over of [{ pause: 0, special: true, boss: 20 }, { pause: 8, special: false, boss: -1 }, { pause: 0, special: false, boss: -1 }]) {
      Object.assign(s, over);
      drawn.length = 0;
      drawSurvivalHeader(ctx, st, s);
      check([...drawn], 'header', { x: 0, w: HUD_SIZES.match.w }, 14);
      drawn.length = 0;
      drawSurvivalWrist(ctx, st, s, 220, 92);
      check([...drawn], 'wrist', { x: 0, w: 640 }, 14);
    }
    const room = HUD_SIZES.announce.w, fits = (a: { text: string; style: string }): void => {
      expect(a.text).not.toMatch(/[{}|]|undefined/);
      if (a.style === 'small') expect(textWidth(a.text, 23), a.text).toBeLessThanOrEqual(room - 190);
      else expect(textWidth(a.text, 36, 0.17), a.text).toBeLessThanOrEqual(room - 196);
    };
    for (const e of [
      ...(['normal', ...SPECIAL_KINDS] as const).map((kind) => ({ type: 'waveStart', wave: 35, kind, count: 36 })), { type: 'waveClear', wave: 35, lifeBack: true }, { type: 'waveClear', wave: 4, lifeBack: false },
      { type: 'lastEnemy', actor: 1 }, ...[1, 2, 5, 19].map((lives) => ({ type: 'lifeLost', lives })), { type: 'matchEnd', winner: -1, draw: false },
    ]) {
      const a = announcementFor(e, () => NAME, 0)!, b = waveTicker(e);
      fits(a);
      if (b !== null) fits(b);
    }
  });

  inLanguage('variants and records', () => {
    for (const variant of VARIANT_IDS) for (const difficulty of DIFFICULTY_IDS) {
      const menu = new MainMenu(cbs, { ...DEFAULT_MATCH, ...WIDE, difficulty, variant }, DEFAULT_SETTINGS);
      readable(menu, `home ${variant}`);
      readable(menu.rules, `rules ${variant}`);
      menu.records.show(difficulty, variant);
      readable(menu.records, `records ${variant}, empty`);
      const e = { matches: 1234, wins: 1234, bestSpree: 100, bestAccuracy: 100, bestPace: 99.9, weaponKills: { pulse: 0, shotgun: 0, plasma: 0, rocket: 9, rail: 0 } };
      menu.setRecords(Object.fromEntries(MENU_MAPS.map((id) => [recordKey({ mapId: id, difficulty, variant }), e])));
      readable(menu, `home ${variant}, played`);
      readable(menu.records, `records ${variant}`);
      const c = { ...DEFAULT_MATCH, ...WIDE, difficulty, variant }, screen = new LoadingScreen(null), pause = new PauseMenu({ onResume: () => {}, onSettings: () => {}, onRestart: () => {}, onQuit: () => {} });
      screen.begin('archive', `${opponentsText(c)}, ${rulesText(c)}`, true, 1);
      readable(screen, `loading ${variant}`);
      pause.setInfo({ mapId: 'reactor', opponents: matchText(c), limits: limitsText(c), place: '', score: '', clockLabel: t('TIME LEFT'), clock: '14:59' });
      readable(pause, `pause ${variant}`, PAUSE_FRAME);
    }
  });

  inLanguage('loading', () => {
    const screen = new LoadingScreen(null), c = { ...DEFAULT_MATCH, ...WIDE, difficulty: 'nightmare' } as const;
    for (const mapId of MENU_MAPS) for (const vr of [false, true]) for (let seed = 0; seed < TIPS.length + 2; seed++) {
      screen.begin(mapId, `${opponentsText(c)}, ${limitsText(c)}`, vr, seed);
      readable(screen, `loading ${mapId} ${seed}`);
    }
    for (const step of LOAD_STEPS) {
      screen.step(step);
      readable(screen, step);
    }
  });

  inLanguage('scoreboard', () => {
    const board = new Scoreboard(), actors = Array.from({ length: 11 }, (_, i) => ({ id: i, name: NAME, color: 0xffffff, kind: 'bot', frags: 30 - i, deaths: 28, shotsFired: 100, shotsHit: 40, damageDealt: 12345, spree: 12 }));
    for (const overtime of [false, true]) for (const playerId of [-1, 0, 1, 10]) {
      board.sync(actors, playerId, { title: '', fragLimit: 30, clock: 899, overtime });
      check(texts(board), 'scoreboard', { x: 0, w: SCORE_SIZE.w }, MIN_CAP);
    }
    const row = (id: number, frags: number, isPlayer: boolean): Parameters<typeof standingLine>[0][number] => ({ id, name: NAME, color: 0, kind: '', frags, deaths: 0, accuracy: 0, damage: 0, spree: 0, isPlayer, rank: id });
    const line = standingLine([row(1, 12, false), row(10, 0, true)], 2, 30);
    expect(fitText(line, 20, SCORE_SIZE.w - 140)).toBe(line);
  });

  inLanguage('messages during a match', () => {
    const name = (): string => NAME, room = HUD_SIZES.announce.w;
    const events = [
      { type: 'countdown', seconds: 0 }, { type: 'firstBlood', actor: 0 }, { type: 'firstBlood', actor: 1 },
      ...[2, 3, 4, 5].map((count) => ({ type: 'multiKill', actor: 0, count })), ...[5, 10, 15].map((count) => ({ type: 'spree', actor: 0, count })),
      { type: 'leadChange', tied: true }, { type: 'leadChange', leader: 0 }, { type: 'leadChange', leader: 1 },
      ...[1, 2, 3].map((frags) => ({ type: 'fragsLeft', frags })), ...[300, 60, 10].map((secondsLeft) => ({ type: 'timeWarning', secondsLeft })),
      { type: 'matchPhase', phase: 'overtime' }, { type: 'matchEnd', draw: true }, { type: 'matchEnd', winner: 0 }, { type: 'matchEnd', winner: 1 },
      ...[...WEAPON_ORDER, 'world' as const].flatMap((cause) => [{ type: 'kill', killer: 0, victim: 1, cause }, { type: 'kill', killer: 1, victim: 0, cause }]),
    ];
    for (const e of events) {
      const a = announcementFor(e, name, 0) ?? killMessage(e, name, 0);
      expect(a, JSON.stringify(e)).not.toBeNull();
      expect(a!.text).not.toMatch(/[{}|]|undefined/);
      if (a!.style === 'small') expect(textWidth(a!.text, 23), a!.text).toBeLessThanOrEqual(room - 190);
      else expect(textWidth(a!.text, 36, 0.17), a!.text).toBeLessThanOrEqual(room - 196); // headlines shrink, but not below 36 px
    }
    expect(textWidth(t('CLICK TO CAPTURE MOUSE'), 23)).toBeLessThanOrEqual(room - 190);
    for (const phrase of [killPhrase({ cause: 'void', suicide: false }), killPhrase({ cause: 'void', suicide: false }, true), killPhrase({ cause: 'world', suicide: true }), killPhrase({ cause: 'rocket', suicide: true }), killPhrase({ cause: 'world', suicide: false })]) {
      expect(textWidth(phrase!, 14), phrase!).toBeLessThanOrEqual(190);
    }
  });

  inLanguage('displays', () => {
    drawn.length = 0;
    drawGunPlate(ctxStub, { ...createGunPlateState(), weapon: 'pulse', mag: 0, reserve: 0, reloading: false });
    drawGunPlate(ctxStub, { ...createGunPlateState(), weapon: 'pulse', mag: 3, reserve: 40, reloading: true, step: 2 });
    for (const d of drawn) {
      expect(d.x0, d.text).toBeGreaterThanOrEqual(16);
      expect(d.x1, d.text).toBeLessThanOrEqual(256 - 16);
    }
    expect(textWidth(t('EMPTY'), 32), 'corner display').toBeLessThanOrEqual(172 - 30);
    expect(textWidth(t('RELOAD'), 20), 'corner display').toBeLessThanOrEqual(236 - 30 - 13 - textWidth('000', 22) - 26);
    // respawn block: 400 px wide, the texts start behind the symbol and the seconds
    expect(textWidth(t('RESPAWN'), 20)).toBeLessThanOrEqual(400 - 151 - 24);
    for (const k of ['PRESS FIRE', 'WAIT'] as const) expect(textWidth(t(k), 16)).toBeLessThanOrEqual(400 - 151 - 24);
    expect(textWidth(t('SUDDEN DEATH'), 18)).toBeLessThanOrEqual(HUD_SIZES.match.w - 20);
  });
});

describe('language switch', () => {
  const screens = (): [string, MenuScreen][] => {
    const home = new MainMenu(cbs), settings = new SettingsMenu({ onSettingsChanged: () => {}, onClose: () => {} }, DEFAULT_SETTINGS);
    const pause = new PauseMenu({ onResume: () => {}, onSettings: () => {}, onRestart: () => {}, onQuit: () => {} });
    return [['home', home], ['arenas', home.arenas], ['rules', home.rules], ['records', home.records], ['settings', settings], ['pause', pause], ['results', new ResultsScreen()],
      ['chapters', home.chapters], ['briefing', home.briefing], ['campaign results', new CampaignResults(null)]];
  };

  it('is on every menu, one click per language, within reach of the pointer', () => {
    for (const [name, screen] of screens()) {
      const picked: Language[] = [];
      screen.onLanguage = (l) => picked.push(l);
      for (const l of LANGUAGES) {
        const w = screen.widgetList.find((v) => v.id === `lang:${l}`)!;
        expect(w, `${name} ${l}`).toBeDefined();
        expect(Math.min(w.w, w.h), name).toBeGreaterThanOrEqual(MIN_TARGET);
        expect(screen.catches(w.x + w.w / 2, w.y + w.h / 2), name).toBe(true);
        for (const o of screen.widgetList) if (o !== w) expect(o.x + o.w <= w.x || w.x + w.w <= o.x || o.y + o.h <= w.y || w.y + w.h <= o.y, `${name}: ${o.id} and ${w.id}`).toBe(true);
        (screen as unknown as { onClick(id: string): void }).onClick(w.id);
      }
      expect(picked, name).toEqual([...LANGUAGES]);
    }
  });

  it('writes every language under its own name, whatever the current one is', () => {
    for (const l of LANGUAGES) {
      setLanguage(l);
      expect(texts(new MainMenu(cbs)).map((d) => d.text)).toEqual(expect.arrayContaining(['English', 'Deutsch', 'Polski']));
    }
  });

  it('resetting the settings keeps the language', () => {
    const seen: Settings[] = [];
    const menu = new SettingsMenu({ onSettingsChanged: (s) => seen.push(s), onClose: () => {} }, { ...DEFAULT_SETTINGS, language: 'pl', invertY: true });
    menu.onClick('reset');
    menu.onClick('reset');
    expect(seen).toEqual([{ ...DEFAULT_SETTINGS, language: 'pl' }]);
  });

  it('is a setting as well', () => {
    const seen: Settings[] = [];
    const menu = new SettingsMenu({ onSettingsChanged: (s) => seen.push(s), onClose: () => {} }, DEFAULT_SETTINGS);
    menu.setTab('access');
    menu.onClick('s:language:de');
    expect(seen[0]?.language).toBe('de');
  });
});
