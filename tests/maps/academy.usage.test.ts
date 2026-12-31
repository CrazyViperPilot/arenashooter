import { expect, it } from 'vitest';
import type { DifficultyId } from '../../src/core/types';
import { HEIGHTS } from '../../src/maps/academy';
import { measureUsage } from './calderaUsage';

// Seven bots, twelve two-minute matches per difficulty: every kind of pad carries somebody, all four storeys are fought over, nobody gets
// stuck and no weapon rules the arena. The least counts leave a wide margin below what was measured (docs/spellwick-hall/README.md).
const MATCHES = 12;
it.each(['medium', 'nightmare'] as DifficultyId[])('%s bots use all pads and all storeys', (d) => {
  const pads = new Array<number>(6).fill(0), arms = new Map<string, number>(), levels = HEIGHTS.map(() => 0);
  let stuck = 0, own = 0, kills = 0;
  for (let seed = 1; seed <= MATCHES; seed++) {
    const u = measureUsage(d, 120, seed, 7, 'academy', HEIGHTS);
    u.pads.forEach((n, i) => { pads[i]! += n; });
    levels.forEach((n, i) => { levels[i] = n + u.levels[i]!; });
    stuck = Math.max(stuck, u.result.stuckMax, u.result.brainStuckMax);
    own += u.ownFaults;
    kills += u.result.totalKills;
    for (const [k, n] of Object.entries(u.result.killsByWeapon)) arms.set(k, (arms.get(k) ?? 0) + n);
  }
  for (let i = 0; i < pads.length; i++) expect(pads[i]!, 'pad ' + i + ' of ' + pads.join()).toBeGreaterThanOrEqual(MATCHES);
  const time = levels.reduce((a, b) => a + b);
  levels.forEach((n, i) => expect(n / time, 'storey ' + i + ' of ' + levels.map((v) => (v / time).toFixed(2)).join()).toBeGreaterThan(0.04));
  for (const [k, n] of arms) expect(n / kills, k).toBeLessThan(0.55);
  expect(own, 'nobody can fall out of the school').toBe(0);
  expect(stuck).toBeLessThan(4.5);
}, 60_000);
