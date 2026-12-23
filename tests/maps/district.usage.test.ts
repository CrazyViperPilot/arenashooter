import { expect, it } from 'vitest';
import type { DifficultyId } from '../../src/core/types';
import { AREAS, measureUsage, type Area } from './districtUsage';

// Seven bots, four two-minute matches per difficulty: all pads, all houses, all levels, many drops, nobody gets stuck.
it.each(['medium', 'nightmare'] as DifficultyId[])('%s bots use pads, houses, roofs and drops', (d) => {
  const pads = [0, 0, 0, 0], levels = [0, 0, 0, 0], area = Object.fromEntries(AREAS.map((a) => [a, 0])) as Record<Area, number>;
  const drops = new Map<string, number>();
  let total = 0, stuck = 0;
  for (const seed of [1, 2, 3, 4]) {
    const u = measureUsage(d, 120, seed);
    u.pads.forEach((n, i) => { pads[i]! += n; });
    u.levels.forEach((s, i) => { levels[i]! += s; total += s; });
    for (const a of AREAS) area[a] += u.seconds[a];
    for (const [k, n] of Object.entries(u.drops)) drops.set(k, (drops.get(k) ?? 0) + n);
    stuck = Math.max(stuck, u.result.stuckMax, u.result.brainStuckMax);
  }
  for (const [i, n] of pads.entries()) expect(n, 'pad ' + i).toBeGreaterThan(0);
  for (const a of AREAS) if (a.startsWith('house')) expect(area[a] / total, a).toBeGreaterThan(0.05);
  expect(levels[0]! / total, 'underpass').toBeGreaterThan(0.01);
  for (const l of [1, 2, 3]) expect(levels[l]! / total, 'level ' + l).toBeGreaterThan(0.1);
  for (const k of ['roofs > street', 'roofs > rooms', 'rooms > street']) expect(drops.get(k) ?? 0, k).toBeGreaterThan(5);
  expect(stuck).toBeLessThan(4.5);
}, 60_000);
