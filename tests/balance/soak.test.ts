// Soak tests (T5.4). The short one always runs (a few seconds); the long one is gated:
//   SOAK=1 NODE_OPTIONS=--expose-gc npx vitest run tests/balance/soak.test.ts --disableConsoleIntercept
// Env: SOAK_VARIANT (default classic), SOAK_SECONDS (default 1800 per arena), SOAK_SEED (default 1), SOAK_BOTS (default 7, at most 10).
import { describe, expect, it } from 'vitest';
import { MAX_BOTS } from '../../src/config/constants';
import { VARIANT_IDS } from '../../src/config/variants';
import { env } from './env';
import { ARENAS } from './harness';
import { runSoak, type SoakResult } from './soak';

const long = env.SOAK === '1' ? describe : describe.skip;
const SECONDS = Number(env.SOAK_SECONDS ?? 1800);
const SEED = Number(env.SOAK_SEED ?? 1);
const VARIANT = VARIANT_IDS.find((v) => v === env.SOAK_VARIANT) ?? 'classic';
const BOTS = Number(env.SOAK_BOTS ?? 7);

function summarize(r: SoakResult): string {
  const heap = r.heapMB.length > 0 ? ` heap ${r.heapMB[1]?.toFixed(1) ?? r.heapMB[0]!.toFixed(1)} -> ${r.heapMB[r.heapMB.length - 1]!.toFixed(1)} MB` : '';
  const matches = r.matches.filter((m) => m.endedAt >= 0);
  return `[soak] ${r.mapId.padEnd(8)} ${(r.seconds / 60).toFixed(0)} min: ${r.matches.length} matches (${matches.length} ended, ${matches.filter((m) => m.overtime).length} overtime, ${matches.filter((m) => m.draw).length} draw), ` +
    `kills ${r.kills} (suicides ${r.suicides}), pickups ${r.pickups}, stuck>4.5s ${r.stuck.length}, path-stuck max ${r.stuckPathMax.toFixed(2)} s, brain-stuck max ${r.brainStuckMax.toFixed(2)} s, ` +
    `nan ${r.nan.length}, max projectiles ${r.maxProjectiles}, max events/tick ${r.maxEvents}, actors ${r.maxActors}${heap}`;
}

function expectClean(r: SoakResult): void {
  expect(r.nan).toEqual([]);
  expect(r.stuck).toEqual([]);
  expect(r.inconsistencies).toEqual([]);
  expect(r.matches.flatMap((m) => m.problems)).toEqual([]);
  expect(r.maxPendingEvents).toBeLessThan(400);
  expect(r.maxProjectiles).toBeLessThanOrEqual(64);
}

describe('soak (short)', () => {
  it('7 nightmare bots, short matches with frag + time limits: rules hold, no NaN, nobody stuck', () => {
    const r = runSoak({ mapId: 'foundry', seconds: 150, seed: 7, limits: [[5, 5], [0, 1]], afterEndSeconds: 2 });
    expectClean(r);
    expect(r.matches.some((m) => m.endedAt >= 0)).toBe(true);
    expect(r.kills).toBeGreaterThan(10);
  }, 60000);

  it.each(ARENAS)('%s: a full match of ten nightmare bots keeps the same rules', (mapId) => {
    const r = runSoak({ mapId, seconds: 60, seed: 3, bots: MAX_BOTS, fragLimit: 0, timeLimitMin: 120 });
    expectClean(r);
    expect(r.maxActors).toBe(MAX_BOTS);
    expect(r.kills).toBeGreaterThan(10);
  }, 60000);

  it.each(VARIANT_IDS.filter((v) => v !== 'classic'))('variant %s: the same rules in every arena', (variant) => {
    for (const mapId of ARENAS) {
      const r = runSoak({ mapId, seconds: 30, seed: 11, variant, fragLimit: 0, timeLimitMin: 120 });
      expectClean(r);
      expect(r.kills, mapId).toBeGreaterThan(3);
    }
  }, 60000);
});

long('soak (30 min per arena)', () => {
  for (const mapId of ARENAS) {
    it(`${mapId}: one continuous match, ${BOTS} nightmare bots`, () => {
      const r = runSoak({ mapId, seconds: SECONDS, seed: SEED, variant: VARIANT, bots: BOTS, fragLimit: 0, timeLimitMin: 120 });
      console.log(summarize(r));
      expectClean(r);
      // Entity / memory stability: heap after the first minute vs the end (gc'd samples) within a few MB.
      if (r.heapMB.length > 4) expect(r.heapMB[r.heapMB.length - 1]! - r.heapMB[1]!).toBeLessThan(8);
    }, 3600000);
    it(`${mapId}: chained matches with frag / time limits (rules audit)`, () => {
      const r = runSoak({ mapId, seconds: SECONDS, seed: SEED + 100, variant: VARIANT, bots: BOTS, limits: [[10, 3], [25, 0], [0, 1], [15, 5]], afterEndSeconds: 4 });
      console.log(summarize(r));
      expectClean(r);
      expect(r.matches.filter((m) => m.endedAt >= 0).length).toBeGreaterThan(5);
    }, 3600000);
  }
});
