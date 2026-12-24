import { expect, it } from 'vitest';
import { MatchTally } from '../../src/app/matchTally';
import type { DamageCause } from '../../src/core/types';

it('counts the player\'s own frags per weapon and keeps the best streak', () => {
  const tally = new MatchTally();
  const kill = (killer: number, cause: DamageCause, spree: number, suicide = false): void => tally.onKill({ type: 'kill', victim: 3, killer, cause, suicide }, 0, spree);
  kill(0, 'rail', 1);
  kill(0, 'rocket', 2);
  kill(0, 'void', 3); // pushed over the edge: a frag, but of no weapon
  kill(2, 'rail', 3); // somebody else
  kill(0, 'rocket', 1); // after a death
  kill(-1, 'rocket', 0, true);
  expect(tally.spree).toBe(3);
  expect(tally.weaponKills).toEqual({ pulse: 0, shotgun: 0, plasma: 0, rocket: 2, rail: 1 });
});
