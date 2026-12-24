import { expect, it } from 'vitest';
import type { DifficultyId } from '../../src/core/types';
import { AREAS, measureUsage, type Area } from './templeUsage';

// Seven bots, twelve two-minute matches per difficulty: every updraft is taken at least once in four matches on average, no
// room stays empty, nobody gets stuck. (Four matches were too few: the rarest updraft was missing in 5 of 12 samples.)
const MATCHES = 12;
it.each(['medium', 'nightmare'] as DifficultyId[])('%s bots use all twelve updrafts, all rooms and all three levels', (d) => {
  const pads = new Array<number>(12).fill(0), levels = [0, 0, 0];
  const area = Object.fromEntries(AREAS.map((a) => [a, 0])) as Record<Area, number>;
  let total = 0, stuck = 0;
  for (let seed = 1; seed <= MATCHES; seed++) {
    const u = measureUsage(d, 120, seed);
    u.pads.forEach((n, i) => { pads[i]! += n; });
    u.levels.forEach((s, i) => { levels[i]! += s; total += s; });
    for (const a of AREAS) area[a] += u.seconds[a];
    stuck = Math.max(stuck, u.result.stuckMax, u.result.brainStuckMax);
  }
  for (const [i, n] of pads.entries()) expect(n, 'pad ' + i).toBeGreaterThanOrEqual(MATCHES / 4);
  for (const a of AREAS) if (a.startsWith('room') || a === 'hall') expect(area[a] / total, a).toBeGreaterThan(0.04);
  expect(levels[0]! / total).toBeGreaterThan(0.25);
  expect(levels[1]! / total).toBeGreaterThan(0.2);
  expect(levels[2]! / total).toBeGreaterThan(0.02);
  expect(stuck).toBeLessThan(10);
}, 60_000);
