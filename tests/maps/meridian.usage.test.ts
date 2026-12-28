import { expect, it } from 'vitest';
import type { DifficultyId } from '../../src/core/types';
import { measureUsage } from './calderaUsage';

// Seven bots, twelve two-minute matches per difficulty: every kind of pad carries somebody, nobody gets stuck, few fall by themselves
// and no weapon rules the arena. The least counts leave a wide margin below what was measured (docs/frost-meridian/README.md).
const MATCHES = 12;
it.each(['medium', 'nightmare'] as DifficultyId[])('%s bots use all pads and rarely fall into the abyss by themselves', (d) => {
  const pads = new Array<number>(8).fill(0), arms = new Map<string, number>();
  let stuck = 0, own = 0, kills = 0, minutes = 0;
  for (let seed = 1; seed <= MATCHES; seed++) {
    const u = measureUsage(d, 120, seed, 7, 'meridian');
    u.pads.forEach((n, i) => { pads[i]! += n; });
    stuck = Math.max(stuck, u.result.stuckMax, u.result.brainStuckMax);
    own += u.ownFaults;
    minutes += u.minutes;
    kills += u.result.totalKills;
    for (const [k, n] of Object.entries(u.result.killsByWeapon)) arms.set(k, (arms.get(k) ?? 0) + n);
  }
  for (let i = 0; i < pads.length; i += 2) expect(pads[i]! + pads[i + 1]!, 'pads ' + i + ' of ' + pads.join()).toBeGreaterThanOrEqual(MATCHES / 3);
  expect(pads.reduce((a, b) => a + b)).toBeGreaterThanOrEqual(10 * MATCHES);
  for (const [k, n] of arms) expect(n / kills, k).toBeLessThan(0.6);
  expect(own / minutes, 'falls without help per bot minute').toBeLessThan(0.02);
  expect(stuck).toBeLessThan(4.5);
}, 60_000);
