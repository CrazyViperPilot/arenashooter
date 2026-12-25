// Pacing of the campaign (docs/campaign). Gated: `CAMPAIGN_SWEEP=easy,medium npx vitest run tests/campaign/sweep.test.ts
// --disableConsoleIntercept` prints wins, lives and minutes per chapter. Env: CAMPAIGN_SEEDS (default 6), SURVIVOR (skill of the bot in
// the player's place, default: the difficulty), CAMPAIGN_CHAPTERS (e.g. 1,8).
import { describe, it } from 'vitest';
import { CHAPTERS } from '../../src/config/campaign';
import type { DifficultyId } from '../../src/core/types';
import { env } from '../balance/env';
import { chapterRun } from './runs';

const LIST = (env.CAMPAIGN_SWEEP ?? '').split(',').filter((d) => d !== '') as DifficultyId[], SEEDS = Number(env.CAMPAIGN_SEEDS ?? 6);
const ONLY = (env.CAMPAIGN_CHAPTERS ?? CHAPTERS.map((_, i) => i + 1).join(',')).split(',').map(Number);
const avg = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);

(LIST.length > 0 ? describe : describe.skip)('campaign sweep', () => {
  it.each(LIST)('%s', (d) => {
    for (const c of ONLY) {
      const runs = Array.from({ length: SEEDS }, (_, i) => chapterRun(c, d, i + 1, (env.SURVIVOR ?? d) as DifficultyId)), last = runs[0]!;
      console.log(`[campaign] ${d.padEnd(9)} ${c} ${CHAPTERS[c - 1]!.map.padEnd(9)} won ${runs.filter((r) => r.won).length}/${SEEDS}  lives left ${avg(runs.map((r) => r.lives)).toFixed(1)}  ` +
        `min ${avg(runs.map((r) => r.minutes)).toFixed(1)}  kills ${avg(runs.map((r) => r.kills)).toFixed(0)}  most ${Math.max(...runs.map((r) => r.mostAlive))}` +
        `${runs.every((r) => r.ended) ? '' : '  NOT ENDED'}${last.stage < 0 ? '' : `  stages ${runs.map((r) => r.stage).join('')} attacks ${last.events['fan'] ?? 0}/${last.events['lobs'] ?? 0}/${last.events['beam'] ?? 0}`}`);
    }
  }, 1800000);
});
