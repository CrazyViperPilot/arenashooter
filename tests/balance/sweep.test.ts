// Long balance sweep (T5.2). Gated: `BALANCE_SWEEP=1 npx vitest run tests/balance/sweep.test.ts --disableConsoleIntercept`
// prints the tables quoted in the TASKS.md notes (difficulty ladder, weapon share per difficulty / arena, item
// pickups per minute, accuracy, stuck). Env: BALANCE_SECONDS (default 180), BALANCE_SEEDS (default 6), BALANCE_BOTS (7).
import { describe, it } from 'vitest';
import type { DifficultyId, PickupKind } from '../../src/core/types';
import { WEAPON_ORDER } from '../../src/core/types';
import { env } from './env';
import { ARENAS, DIFFICULTIES, emptyWeaponCounts, runTournament, split, uniform } from './harness';

const run = env.BALANCE_SWEEP === '1' ? describe : describe.skip;
const SECONDS = Number(env.BALANCE_SECONDS ?? 180);
const SEEDS = Number(env.BALANCE_SEEDS ?? 6);
const BOTS = Number(env.BALANCE_BOTS ?? 7);
const pct = (v: number): string => `${(v * 100).toFixed(0).padStart(3)}%`;

run('balance sweep', () => {
  it('difficulty ladder (4 bots vs 4 bots)', () => {
    const pairs: [DifficultyId, DifficultyId][] = [['medium', 'easy'], ['hard', 'medium'], ['nightmare', 'hard'], ['nightmare', 'easy']];
    for (const [hi, lo] of pairs) {
      const parts: string[] = [];
      let k = 0, t = 0;
      for (const map of ARENAS) {
        let kk = 0, tt = 0;
        for (let s = 1; s <= SEEDS; s++) {
          const r = runTournament(map, split(hi, lo), SECONDS, s);
          kk += r.groups[0]!.kills; tt += r.groups[0]!.kills + r.groups[1]!.kills;
        }
        parts.push(`${map} ${pct(kk / Math.max(1, tt))} (${kk}/${tt})`);
        k += kk; t += tt;
      }
      console.log(`[ladder] ${hi} vs ${lo}: ${parts.join(' | ')} | all ${pct(k / Math.max(1, t))}`);
    }
  }, 1800000);

  it('weapon-only variants: every bot owns just one weapon (kills per minute, damage per alive second, hit rate)', () => {
    for (const d of DIFFICULTIES) {
      for (const w of WEAPON_ORDER) {
        let kills = 0, dmg = 0, alive = 0, shots = 0, hits = 0, deaths = 0;
        for (const map of ARENAS) {
          for (let s = 1; s <= Math.max(1, Math.floor(SEEDS / 2)); s++) {
            const g = runTournament(map, uniform(d, BOTS), 90, s, w).groups[0]!;
            kills += g.kills; dmg += g.damage; alive += g.aliveSeconds; shots += g.shots; hits += g.hits; deaths += g.deaths;
          }
        }
        const mins = (ARENAS.length * Math.max(1, Math.floor(SEEDS / 2)) * 90) / 60;
        console.log(
          `[weapon-only] ${d.padEnd(9)} ${w.padEnd(7)} kills/min ${(kills / mins).toFixed(1).padStart(5)} | ` +
          `damage per alive s ${(dmg / alive).toFixed(1)} | hit rate ${pct(hits / Math.max(1, shots))} | mean life ${(alive / Math.max(1, deaths)).toFixed(1)} s`,
        );
      }
    }
  }, 1800000);

  it('weapon share, item pickups, accuracy, stuck (uniform matches)', () => {
    for (const d of DIFFICULTIES) {
      const all = emptyWeaponCounts();
      let aPS = 0, aPH = 0, aShots = 0, aHits = 0, aMins = 0, aMega = 0, aHeavy = 0, aStuck = 0, aBrain = 0;
      for (const map of ARENAS) {
        const w = emptyWeaponCounts();
        const pk: Partial<Record<PickupKind, number>> = {};
        let shots = 0, hits = 0, ps = 0, ph = 0, stuck = 0, brain = 0, kills = 0, secs = 0;
        for (let s = 1; s <= SEEDS; s++) {
          const r = runTournament(map, uniform(d, BOTS), SECONDS, s);
          for (const id of WEAPON_ORDER) { w[id] += r.killsByWeapon[id]; all[id] += r.killsByWeapon[id]; }
          for (const [k, v] of Object.entries(r.pickups)) pk[k as PickupKind] = (pk[k as PickupKind] ?? 0) + v;
          shots += r.groups[0]!.shots; hits += r.groups[0]!.hits; ps += r.groups[0]!.pulseShots; ph += r.groups[0]!.pulseHits; stuck = Math.max(stuck, r.stuckMax); brain = Math.max(brain, r.brainStuckMax);
          kills += r.totalKills; secs += SECONDS;
        }
        const tot = WEAPON_ORDER.reduce((a, id) => a + w[id], 0);
        const mins = secs / 60;
        console.log(
          `[weapons] ${d.padEnd(9)} ${map.padEnd(8)} kills/min ${(kills / mins).toFixed(1).padStart(5)} | ` +
          `${WEAPON_ORDER.map((id) => `${id} ${pct(w[id] / Math.max(1, tot))}`).join(' ')} | ` +
          `mega ${((pk.mega ?? 0) / mins).toFixed(2)}/min heavy ${((pk.armorHeavy ?? 0) / mins).toFixed(2)}/min | ` +
          `acc ${pct(hits / Math.max(1, shots))} (pulse ${pct(ph / Math.max(1, ps))}) | stuck ${stuck.toFixed(1)} s (path) ${brain.toFixed(1)} s (brain)`,
        );
        aShots += shots; aHits += hits; aPS += ps; aPH += ph; aMins += mins; aMega += pk.mega ?? 0; aHeavy += pk.armorHeavy ?? 0; aStuck = Math.max(aStuck, stuck); aBrain = Math.max(aBrain, brain);
      }
      const tot = WEAPON_ORDER.reduce((a, id) => a + all[id], 0);
      console.log(
        `[weapons] ${d.padEnd(9)} ALL      | ${WEAPON_ORDER.map((id) => `${id} ${pct(all[id] / Math.max(1, tot))}`).join(' ')} | ` +
        `mega ${(aMega / aMins).toFixed(2)}/min heavy ${(aHeavy / aMins).toFixed(2)}/min | acc ${pct(aHits / Math.max(1, aShots))} (pulse ${pct(aPH / Math.max(1, aPS))}) | stuck ${aStuck.toFixed(1)} / ${aBrain.toFixed(1)} s`,
      );
    }
  }, 1800000);
});
