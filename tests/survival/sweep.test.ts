// Pacing of survival (docs/survival). Gated: `SURVIVAL_SWEEP=easy,medium npx vitest run tests/survival/sweep.test.ts
// --disableConsoleIntercept` prints the reached waves per arena. Env: SURVIVAL_SEEDS (default 6), SURVIVAL_FROM (first seed),
// SURVIVOR (skill of the bot in the player's place, default: the difficulty), SURVIVAL_VARIANT, SURVIVAL_LIVES.
import { describe, it } from 'vitest';
import type { VariantId } from '../../src/config/variants';
import type { DifficultyId } from '../../src/core/types';
import { env } from '../balance/env';
import { ARENAS } from '../balance/harness';
import { median, survivalRun, type RunResult } from './runs';

const LIST = (env.SURVIVAL_SWEEP ?? '').split(',').filter((d) => d !== '') as DifficultyId[];
const SEEDS = Number(env.SURVIVAL_SEEDS ?? 6), FROM = Number(env.SURVIVAL_FROM ?? 1);
const avg = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);

(LIST.length > 0 ? describe : describe.skip)('survival sweep', () => {
  it.each(LIST)('%s', (d) => {
    const all: RunResult[] = [];
    for (const map of ARENAS) {
      const runs = Array.from({ length: SEEDS }, (_, i) => survivalRun(map, d, FROM + i, {
        survivor: (env.SURVIVOR ?? d) as DifficultyId, variant: (env.SURVIVAL_VARIANT ?? 'classic') as VariantId, maxMinutes: 40, lives: Number(env.SURVIVAL_LIVES ?? 0),
      }));
      all.push(...runs);
      console.log(`[survival] ${d.padEnd(9)} ${map.padEnd(9)} median ${median(runs.map((r) => r.wave))}  waves ${runs.map((r) => r.wave).sort((a, b) => a - b).join(' ')}  ` +
        `min ${avg(runs.map((r) => r.minutes)).toFixed(1)}  kills ${avg(runs.map((r) => r.kills)).toFixed(0)}${runs.every((r) => r.ended) ? '' : '  NOT ENDED'}`);
    }
    const waves = all.map((r) => r.wave).sort((a, b) => a - b), top = Math.max(...waves);
    const perWave = Array.from({ length: Math.min(top, 16) }, (_, i) => {
      const w = i + 1, there = all.filter((r) => r.wave >= w), done = all.filter((r) => r.waveSeconds[w] !== undefined);
      return `${w}: ${avg(there.map((r) => r.deathsInWave[w] ?? 0)).toFixed(2)}/${avg(done.map((r) => r.waveSeconds[w]!)).toFixed(0)}s`;
    });
    console.log(`[survival] ${d.padEnd(9)} ALL median ${median(waves)} mean ${avg(waves).toFixed(1)} range ${waves[0]}-${top} middle half ${waves[Math.floor(waves.length * 0.25)]}-${waves[Math.floor(waves.length * 0.75)]} ` +
      `minutes ${avg(all.map((r) => r.minutes)).toFixed(1)} kills ${avg(all.map((r) => r.kills)).toFixed(0)} most alive ${Math.max(...all.map((r) => r.mostAlive))}`);
    console.log(`[survival] ${d.padEnd(9)} deaths/duration per wave ${perWave.join('  ')}`);
  }, 1800000);
});
