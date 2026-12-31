import { describe, expect, it } from 'vitest';
import { CAMPAIGN_SCALE, chapterTrait, chapterWave, CHAPTERS, LAST_CHAPTER, togetherNow } from '../../src/config/campaign';
import { validateMatchConfig, type MatchConfig } from '../../src/config/match';
import { CAMPAIGN_LIVES } from '../../src/config/survival';
import { DIFFICULTY_IDS } from '../../src/core/types';
import { MAPS } from '../../src/maps/registry';
import { botSlots, campaignGuide } from '../../src/sim/campaign';
import type { GameEvent } from '../../src/sim/events';
import { killActor } from '../../src/sim/match';
import { enemiesLeft, hostile } from '../../src/sim/survival';
import { World } from '../../src/sim/World';
import { ARENAS, navFor } from '../balance/harness';
import { chapterRun } from './runs';

function start(c: Partial<MatchConfig> = {}): { w: World; step: (seconds: number) => GameEvent[] } {
  const cfg = validateMatchConfig({ mode: 'campaign', chapter: 1, difficulty: 'medium', seed: 3, ...c }), w = new World(MAPS[cfg.mapId], navFor(cfg.mapId).col, cfg);
  w.addActor('player', 'YOU', 1);
  for (let i = 0; i < botSlots(cfg); i++) w.addActor('bot', `B${i}`, 2);
  w.start();
  return { w, step: (seconds) => { const out: GameEvent[] = []; for (let i = 0; i < Math.round(seconds * 60); i++) { w.step(); w.drainEvents(out); } return out; } };
}

describe('chapters', () => {
  it('lead through eight arenas, each once, and end in the volcano; FROST MERIDIAN, CONDOR CANYON and SPELLWICK HALL, built after the story, have no chapter', () => {
    expect(CHAPTERS.map((c) => c.map).sort()).toEqual(ARENAS.filter((id) => id !== 'meridian' && id !== 'canyon' && id !== 'academy').sort());
    expect(CHAPTERS[LAST_CHAPTER - 1]).toMatchObject({ map: 'caldera', commander: null });
    expect(CHAPTERS.filter((c) => c.commander === null)).toHaveLength(1);
  });

  it('the chapter decides the arena; the rules are the usual ones', () => {
    expect(validateMatchConfig({ mode: 'campaign', chapter: 3, mapId: 'spire', variant: 'rockets' })).toMatchObject({ mapId: CHAPTERS[2]!.map, chapter: 3, variant: 'classic' });
    expect(validateMatchConfig({ mode: 'campaign', chapter: 99 }).chapter).toBe(LAST_CHAPTER);
    expect(validateMatchConfig({ mode: 'campaign', chapter: Number.NaN }).chapter).toBe(1);
    expect(validateMatchConfig({ mode: 'deathmatch', chapter: 3, mapId: 'spire' }).mapId).toBe('spire');
  });

  it('get harder from chapter to chapter and from difficulty to difficulty', () => {
    for (const d of DIFFICULTY_IDS) for (let c = 2; c < LAST_CHAPTER; c++) expect(chapterWave(c, d).level).toBeGreaterThanOrEqual(chapterWave(c - 1, d).level);
    for (let c = 1; c <= LAST_CHAPTER; c++) for (let i = 1; i < DIFFICULTY_IDS.length; i++) {
      const a = chapterWave(c, DIFFICULTY_IDS[i - 1]!), b = chapterWave(c, DIFFICULTY_IDS[i]!);
      expect(b.count).toBeGreaterThanOrEqual(a.count);
      expect(b.level).toBeGreaterThan(a.level);
      expect(CAMPAIGN_SCALE[DIFFICULTY_IDS[i]!].damage).toBeGreaterThan(CAMPAIGN_SCALE[DIFFICULTY_IDS[i - 1]!].damage);
    }
  });

  it('start with two robots and never stand still for want of a place', () => {
    for (const d of DIFFICULTY_IDS) for (let c = 1; c <= LAST_CHAPTER; c++) {
      const def = chapterWave(c, d);
      expect(togetherNow(def, 0)).toBe(Math.min(2, def.together));
      expect(togetherNow(def, def.count)).toBe(def.together);
      if (c < LAST_CHAPTER) expect(chapterTrait(c, def, d, def.count - 1, 0).scale).toBeGreaterThan(1);
      expect(chapterTrait(c, def, d, 0, 0).scale).toBe(1);
    }
  });
});

describe('a chapter', () => {
  it('counts down its robots, sends the commander last and is won with them', () => {
    const { w, step } = start(), s = w.survival!, ev = step(4.5);
    expect(ev.some((e) => e.type === 'chapter' && e.part === 'start')).toBe(true);
    expect(hostile(w, 1, 2)).toBe(false);
    let commander = -1;
    for (let i = 0; i < 400 && w.match.phase === 'playing'; i++) {
      for (const a of w.actors) if (a.id > 0 && a.alive) {
        if (a.scale > 1) { commander = a.id; expect(enemiesLeft(s)).toBeLessThanOrEqual(2); }
        killActor(w, a, 0, 'pulse');
      }
      ev.push(...step(0.25));
    }
    expect(commander).toBeGreaterThan(0);
    expect(ev.filter((e) => e.type === 'chapter').map((e) => (e.type === 'chapter' ? e.part : ''))).toEqual(['start', 'half', 'commander', 'won']);
    expect(w.actors[0]!.kills).toBe(s.def.count);
    expect(w.match.winner).toBe(0);
  });

  it('shows the way to the last robot only', () => {
    const { w, step } = start();
    step(6);
    expect(campaignGuide(w, w.campaign!)).toBe(-1);
    for (let i = 0; i < 400 && w.campaign!.commander < 0; i++) { for (const a of w.actors) if (a.id > 0 && a.alive) killActor(w, a, 0, 'pulse'); step(0.2); }
    step(0.5);
    const id = campaignGuide(w, w.campaign!);
    if (enemiesLeft(w.survival!) === 1) expect(id).toBe(w.campaign!.commander);
  });

  it('is lost with the last life', () => {
    const { w, step } = start({ difficulty: 'hard', lives: 20 }), ev = step(4);
    expect(w.survival!.lives).toBe(CAMPAIGN_LIVES.hard); // the difficulty decides, whatever the survival mode was set to
    for (let i = 0; i < 100 && w.match.phase === 'playing'; i++) { if (w.actors[0]!.alive) killActor(w, w.actors[0]!, -1, 'world'); ev.push(...step(1)); }
    expect(w.match).toMatchObject({ phase: 'ended', winner: -1, draw: false });
    expect(ev.some((e) => e.type === 'chapter' && e.part === 'lost')).toBe(true);
  });
});

describe('simulated player', () => {
  it('gets through on Easy, the Core included', () => {
    for (const chapter of [1, 4, LAST_CHAPTER]) expect(chapterRun(chapter, 'easy', 2, 'medium'), `chapter ${chapter}`).toMatchObject({ won: true, ended: true });
  }, 60000);
});
