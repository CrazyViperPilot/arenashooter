import { describe, expect, it } from 'vitest';
import html from '../../index.html?raw';
import { GAME_TITLE } from '../../src/core/types';
import { EMBLEM_BLADES, EMBLEM_RING, EMBLEM_SHOT, emblemPaths, wordmarkPaths, wordmarkWidth } from '../../src/ui/menu/brand';

describe('brand', () => {
  it('the page shows the same emblem and word mark as the game before any script runs', () => {
    const e = emblemPaths(), w = wordmarkPaths();
    for (const d of [e.ink, e.accent, w.ink, w.accent, w.leg]) expect(html).toContain(`d="${d}"`);
    expect(html).toContain(`<h1 aria-label="${GAME_TITLE}">`);
    expect(html).toContain(`<title>${GAME_TITLE}</title>`);
  });

  it('the emblem stays inside its box; the arena wall is point symmetric', () => {
    for (const p of [...EMBLEM_RING, ...EMBLEM_BLADES, EMBLEM_SHOT]) for (const v of p) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(100);
    }
    expect(EMBLEM_RING[1]).toEqual(EMBLEM_RING[0]!.map((v) => 100 - v));
  });

  it('the word mark scales with its cap height', () => {
    expect(wordmarkWidth(50)).toBeCloseTo(wordmarkWidth(100) / 2, 6);
  });
});
