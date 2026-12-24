import { describe, expect, it } from 'vitest';
import { MAX_BOTS } from '../../src/config/constants';
import { DIFFICULTY } from '../../src/config/difficulty';
import { botTrait, levelProfile, PACE, waveDef, waveKind } from '../../src/config/survival';
import { DIFFICULTY_IDS } from '../../src/core/types';

describe('waves', () => {
  it('starts with two easy bots at every difficulty', () => {
    for (const d of DIFFICULTY_IDS) expect(waveDef(1, d, 5)).toMatchObject({ kind: 'normal', count: 2, together: 2, shooters: 1, level: 0 });
  });

  it('climbs slowly and never lets more than ten in', () => {
    for (const d of DIFFICULTY_IDS) {
      let prev = waveDef(1, d, 1);
      for (let w = 2; w <= 60; w++) {
        const def = waveDef(w, d, 1);
        expect(def.together).toBeLessThanOrEqual(MAX_BOTS);
        expect(def.shooters).toBeLessThanOrEqual(PACE[d].shootersMax);
        expect(def.shooters).toBeGreaterThanOrEqual(1);
        if (def.kind !== 'normal') continue;
        expect(def.count).toBeGreaterThanOrEqual(prev.count);
        expect(def.level).toBeGreaterThanOrEqual(prev.level);
        expect(def.count - prev.count).toBeLessThanOrEqual(4);
        prev = def;
      }
    }
  });

  it('a higher difficulty climbs faster', () => {
    for (let i = 1; i < DIFFICULTY_IDS.length; i++) {
      const lo = waveDef(4, DIFFICULTY_IDS[i - 1]!, 1), hi = waveDef(4, DIFFICULTY_IDS[i]!, 1);
      expect(hi.count).toBeGreaterThanOrEqual(lo.count);
      expect(hi.level).toBeGreaterThan(lo.level);
    }
  });

  it('every fifth wave is special, every tenth a boss, and four runs show four different first ones', () => {
    for (let w = 1; w <= 40; w++) expect(waveKind(w, 7) !== 'normal').toBe(w % 5 === 0);
    for (let w = 10; w <= 40; w += 10) expect(waveKind(w, 7)).toBe('boss');
    expect(new Set([0, 1, 2, 3].map((s) => waveKind(5, s))).size).toBe(4);
    expect(new Set([5, 15, 25, 35].map((w) => waveKind(w, 9))).size).toBe(4);
  });

  it('the first boss comes alone, tough and larger; a railgun wave carries nothing but railguns', () => {
    const boss = waveDef(10, 'medium', 1), t = botTrait(boss, 'medium', 0, 0.5);
    expect(boss).toMatchObject({ count: 1, bosses: 1 });
    expect(t.health).toBeGreaterThanOrEqual(400);
    expect(t.scale).toBeGreaterThan(1);
    const seed = [0, 1, 2, 3].find((s) => waveKind(5, s) === 'railguns')!, rail = waveDef(5, 'medium', seed);
    for (let i = 0; i < rail.count; i++) expect(botTrait(rail, 'medium', i, 0.5).kit).toEqual(['rail']);
    expect(rail.shooters).toBeLessThanOrEqual(2);
  });
});

describe('bot levels', () => {
  it('whole levels are the four difficulties themselves, steps lie between their neighbours', () => {
    DIFFICULTY_IDS.forEach((d, i) => expect(levelProfile(i)).toBe(DIFFICULTY[d]));
    const half = levelProfile(0.5);
    expect(half.reactionTime).toBeCloseTo((DIFFICULTY.easy.reactionTime + DIFFICULTY.medium.reactionTime) / 2, 6);
    expect(levelProfile(-4)).toBe(DIFFICULTY.easy);
    expect(levelProfile(9)).toBe(DIFFICULTY.nightmare);
  });
});
