import { expect, it } from 'vitest';
import type { DifficultyId } from '../../src/core/types';
import { measureUsage } from './calderaUsage';

// Seven bots, six two-minute matches per difficulty: every level and pad is used, the crown is no permanent post, few slip by themselves.
it.each(['medium', 'nightmare'] as DifficultyId[])('%s bots use all six levels and all pads, and rarely fall into the lava by themselves', (d) => {
  const pads = new Array<number>(20).fill(0), levels = [0, 0, 0, 0, 0, 0], drops = new Map<string, number>();
  let total = 0, stuck = 0, own = 0, crown = 0, rail = 0, kills = 0, minutes = 0;
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const u = measureUsage(d, 120, seed);
    u.pads.forEach((n, i) => { pads[i]! += n; });
    u.levels.forEach((s, i) => { levels[i]! += s; total += s; });
    for (const [k, n] of Object.entries(u.drops)) drops.set(k, (drops.get(k) ?? 0) + n);
    stuck = Math.max(stuck, u.result.stuckMax, u.result.brainStuckMax);
    crown = Math.max(crown, u.crownMax);
    own += u.ownFaults;
    minutes += u.minutes;
    rail += u.result.killsByWeapon.rail;
    kills += u.result.totalKills;
  }
  // Ten kinds share the traffic that four had before: each is taken, and together they carry more than twice as much.
  for (let i = 0; i < pads.length; i += 2) expect(pads[i]! + pads[i + 1]!, 'pads ' + i).toBeGreaterThan(1);
  expect(pads.reduce((a, b) => a + b)).toBeGreaterThan(150);
  for (const [l, share] of [0.08, 0.08, 0.08, 0.08, 0.08, 0.01].entries()) expect(levels[l]! / total, 'level ' + (l + 1)).toBeGreaterThan(share);
  expect(levels[5]! / total, 'the crown is a prize, not a post').toBeLessThan(0.15);
  expect(crown).toBeLessThan(25);
  for (const k of ['2 > 1', '3 > 1']) expect(drops.get(k) ?? 0, k).toBeGreaterThan(5);
  expect(rail / kills, 'the long ring must not belong to the rail gun').toBeLessThan(0.4);
  expect(own / minutes, 'lava deaths without help per bot minute').toBeLessThan(0.02);
  expect(stuck).toBeLessThan(4.5);
}, 60_000);
