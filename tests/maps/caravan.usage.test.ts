import { expect, it } from 'vitest';
import type { DifficultyId } from '../../src/core/types';
import { AREAS, measureUsage, type Area } from './caravanUsage';

// Seven bots, four two-minute matches per difficulty: all pads, all areas, all levels, many drops, nobody gets stuck, no weapon rules.
it.each(['medium', 'nightmare'] as DifficultyId[])('%s bots use pads, canyon, wreck, ledges and backs', (d) => {
  const pads = [0, 0, 0, 0, 0, 0], levels = [0, 0, 0, 0, 0], area = Object.fromEntries(AREAS.map((a) => [a, 0])) as Record<Area, number>;
  const drops = new Map<string, number>();
  let total = 0, stuck = 0, lost = 0, rail = 0, kills = 0;
  for (const seed of [1, 2, 3, 4]) {
    const u = measureUsage(d, 120, seed);
    u.pads.forEach((n, i) => { pads[i]! += n; });
    u.levels.forEach((s, i) => { levels[i]! += s; total += s; });
    for (const a of AREAS) area[a] += u.seconds[a];
    for (const [k, n] of Object.entries(u.drops)) drops.set(k, (drops.get(k) ?? 0) + n);
    stuck = Math.max(stuck, u.result.stuckMax, u.result.brainStuckMax);
    lost += u.result.voidDeaths;
    rail += u.result.killsByWeapon.rail;
    kills += u.result.totalKills;
  }
  for (const i of [0, 2, 4]) expect(pads[i]! + pads[i + 1]!, 'pads ' + i).toBeGreaterThan(8); // both halves of a pair
  for (const a of AREAS) expect(area[a] / total, a).toBeGreaterThan(0.004);
  for (const a of ['market', 'water tower', 'bow hold', 'stern hold'] as const) expect(area[a] / total, a).toBeGreaterThan(0.02);
  for (const [l, share] of [0.25, 0.05, 0.01, 0.2, 0.07].entries()) expect(levels[l]! / total, 'level ' + l).toBeGreaterThan(share);
  for (const k of ['ledges > canyon', 'back > ledges']) expect(drops.get(k) ?? 0, k).toBeGreaterThan(5);
  expect(rail / kills, 'the open canyon must not belong to the rail gun').toBeLessThan(0.36);
  expect(lost).toBe(0);
  expect(stuck).toBeLessThan(4.5);
}, 60_000);
