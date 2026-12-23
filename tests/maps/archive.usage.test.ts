import { expect, it } from 'vitest';
import type { DifficultyId } from '../../src/core/types';
import { AREAS, measureUsage, type Area } from './archiveUsage';

// Seven bots, four two-minute matches per difficulty: all pads, all collections, all levels, many drops, nobody gets stuck.
it.each(['medium', 'nightmare'] as DifficultyId[])('%s bots use pads, stacks, shelf tops, gallery and bridges', (d) => {
  const pads = [0, 0, 0, 0, 0, 0], levels = [0, 0, 0, 0, 0], area = Object.fromEntries(AREAS.map((a) => [a, 0])) as Record<Area, number>;
  const drops = new Map<string, number>();
  let total = 0, stuck = 0, lost = 0;
  for (const seed of [1, 2, 3, 4]) {
    const u = measureUsage(d, 120, seed);
    u.pads.forEach((n, i) => { pads[i]! += n; });
    u.levels.forEach((s, i) => { levels[i]! += s; total += s; });
    for (const a of AREAS) area[a] += u.seconds[a];
    for (const [k, n] of Object.entries(u.drops)) drops.set(k, (drops.get(k) ?? 0) + n);
    stuck = Math.max(stuck, u.result.stuckMax, u.result.brainStuckMax);
    lost += u.result.voidDeaths;
  }
  for (const i of [0, 2, 4]) expect(pads[i]! + pads[i + 1]!, 'pads ' + i).toBeGreaterThan(2); // both halves of a pair
  for (const a of AREAS) expect(area[a] / total, a).toBeGreaterThan(0.002);
  for (const q of ['NE', 'SE', 'SW', 'NW']) expect(area[`stacks ${q}` as Area] / total, 'stacks ' + q).toBeGreaterThan(0.02);
  for (const [l, share] of [0.03, 0.2, 0.02, 0.15, 0.03].entries()) expect(levels[l]! / total, 'level ' + l).toBeGreaterThan(share);
  for (const k of ['gallery > main floor', 'shelf tops > main floor']) expect(drops.get(k) ?? 0, k).toBeGreaterThan(5);
  expect(lost).toBe(0);
  expect(stuck).toBeLessThan(4.5);
}, 60_000);
