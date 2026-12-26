// T5.2 balance checks. Always-on (headless, seeded, ~30 s): item layout, weapon table sanity, and short
// bot tournaments (difficulty ladder, weapon share, item control, accuracy, stuck). The long sweep that produced the
// numbers in TASKS.md (6 seeds x 180 s) is gated: `BALANCE_SWEEP=1 npx vitest run tests/balance/sweep.test.ts`.
// The thresholds here are looser than the sweep targets because these runs are short (two or three seeds).
import { describe, expect, it } from 'vitest';
import { PICKUPS } from '../../src/config/pickups';
import { WEAPONS } from '../../src/config/weapons';
import { WEAPON_ORDER, type DifficultyId, type MapId, type PickupKind, type WeaponId } from '../../src/core/types';
import { MAPS } from '../../src/maps/registry';
import { env } from './env';
import { ARENAS, DIFFICULTIES, emptyWeaponCounts, runTournament, split, uniform, type TournamentResult } from './harness';

const WEAPON_PICKUP: Record<WeaponId, PickupKind | null> = {
  pulse: null, shotgun: 'weaponShotgun', plasma: 'weaponPlasma', rocket: 'weaponRocket', rail: 'weaponRail',
};
const POWER_KINDS: readonly PickupKind[] = ['weaponShotgun', 'weaponPlasma', 'weaponRocket', 'weaponRail'];

describe('weapon table', () => {
  it('no non-pulse weapon one-shots a fresh 100 hp spawn; the pulse is the weakest sustained weapon', () => {
    for (const id of WEAPON_ORDER) {
      const w = WEAPONS[id];
      expect(w.damage * w.pellets, id).toBeLessThan(100);
    }
    const dps = (id: WeaponId): number => {
      const w = WEAPONS[id];
      return (w.damage * w.pellets) / Math.max(w.cooldown, 0.05);
    };
    for (const id of ['shotgun', 'plasma', 'rocket'] as const) expect(dps(id), id).toBeGreaterThan(dps('pulse'));
    // The M3 / T5.2 weapon pickups come back quickly (a fresh spawn finds one)
    for (const k of POWER_KINDS) expect(PICKUPS[k].respawn).toBeLessThanOrEqual(5);
    // Power items stay timed contests, not instant refills
    expect(PICKUPS.mega.respawn).toBeGreaterThanOrEqual(35);
    expect(PICKUPS.armorHeavy.respawn).toBeGreaterThanOrEqual(25);
  });
});

describe('item layout (spawn-side weapons)', () => {
  for (const id of ARENAS) {
    const map = MAPS[id];
    it(`${id}: >= 3 of each weapon pickup, a weapon 4-12 m from every spawn`, () => {
      for (const w of WEAPON_ORDER) {
        const kind = WEAPON_PICKUP[w];
        if (kind === null) continue;
        expect(map.pickups.filter((p) => p.kind === kind).length, kind).toBeGreaterThanOrEqual(3);
      }
      const dist = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
      const weapons = map.pickups.filter((p) => POWER_KINDS.includes(p.kind));
      for (const [i, s] of map.spawns.entries()) {
        const near = Math.min(...weapons.map((p) => dist(p.pos, s.pos)));
        expect(near, `spawn ${i} nearest weapon`).toBeLessThanOrEqual(12);
      }
      // no weapon sits on top of a spawn (spawn camping / telefrag-style pickups)
      for (const p of weapons) for (const s of map.spawns) expect(dist(p.pos, s.pos)).toBeGreaterThanOrEqual(4);
    });
  }
});

// --- short tournaments --------------------------------------------------------------------------------------------
const log = (m: string): void => {
  if (env.BALANCE_VERBOSE === '1') console.log(m);
};
// Shares, item control and accuracy are pooled over these seeds: a single one has as few as 60 kills at easy, so any change in
// the bots' paths could break a limit by chance. Stuck times are checked run by run.
const SEEDS = [11, 12, 13] as const;
const SECONDS = 120;
const uniformRunCache = new Map<string, TournamentResult[]>();
/** One tournament per seed. */
function uniformRuns(d: DifficultyId, map: MapId): TournamentResult[] {
  const key = `${d}/${map}`;
  let r = uniformRunCache.get(key);
  if (r === undefined) {
    r = SEEDS.map((seed) => runTournament(map, uniform(d, 7), SECONDS, seed));
    uniformRunCache.set(key, r);
  }
  return r;
}

describe('bot tournaments (headless, seeded)', () => {
  it('each difficulty beats the one below (mixed 4 v 4, frag share >= 55 % in the short run, 2 seeds x 4 arenas)', () => {
    const pairs: [DifficultyId, DifficultyId][] = [['medium', 'easy'], ['hard', 'medium'], ['nightmare', 'hard']];
    for (const [hi, lo] of pairs) {
      let k = 0, t = 0;
      for (const map of ARENAS) {
        for (const seed of [1, 2]) {
          const r = runTournament(map, split(hi, lo), SECONDS, seed);
          expect(r.nan).toBe(false);
          k += r.groups[0]!.kills;
          t += r.groups[0]!.kills + r.groups[1]!.kills;
        }
      }
      expect(t, `${hi} v ${lo} kills`).toBeGreaterThan(100);
      log(`[balance] ${hi} v ${lo}: ${(100 * k / t).toFixed(0)} % of ${t} kills`);
      expect(k / t, `${hi} v ${lo} share`).toBeGreaterThanOrEqual(0.55);
    }
  }, 60000);

  // One test per difficulty: the first use of `uniformRuns` simulates the matches, too much for a single time limit on a slow CI machine.
  for (const d of DIFFICULTIES) {
    it(`no weapon dominates: share of kills per weapon, pooled over arenas and seeds (${d})`, () => {
      const w = emptyWeaponCounts();
      for (const map of ARENAS) for (const r of uniformRuns(d, map)) for (const id of WEAPON_ORDER) w[id] += r.killsByWeapon[id];
      const tot = WEAPON_ORDER.reduce((a, id) => a + w[id], 0);
      expect(tot, `${d} kills`).toBeGreaterThan(40 * SEEDS.length);
      for (const id of WEAPON_ORDER) {
        const s = w[id] / tot;
        expect(s, `${d} ${id} share`).toBeLessThanOrEqual(0.45);
        expect(s, `${d} ${id} share`).toBeGreaterThanOrEqual(0.03);
      }
      // the starting pulse rifle used to take 85-96 % of the kills at hard / nightmare
      expect(w.pulse / tot, `${d} pulse`).toBeLessThanOrEqual(0.45);
      log(`[balance] ${d} kills by weapon: ${WEAPON_ORDER.map((id) => `${id} ${(100 * w[id] / tot).toFixed(0)}%`).join(' ')}`);
    }, 60000);
  }

  it('item control: mega + heavy armor are taken at least once a minute on average', () => {
    for (const d of DIFFICULTIES) {
      let n = 0, mins = 0;
      for (const map of ARENAS) for (const r of uniformRuns(d, map)) {
        n += (r.pickups.mega ?? 0) + (r.pickups.armorHeavy ?? 0);
        mins += SECONDS / 60;
      }
      log(`[balance] ${d} mega + heavy per minute: ${(n / mins).toFixed(2)}`);
      expect(n / mins, `${d} mega + heavy per minute`).toBeGreaterThanOrEqual(1);
    }
  }, 60000);

  it('bots are not stuck: no path-following or wants-to-move stretch >= 3 s, no NaN', () => {
    for (const d of DIFFICULTIES) {
      for (const map of ARENAS) for (const r of uniformRuns(d, map)) {
        expect(r.nan).toBe(false);
        expect(r.stuckMax, `${d} ${map} seed ${r.seed} path stuck`).toBeLessThan(3);
        expect(r.brainStuckMax, `${d} ${map} seed ${r.seed} brain stuck`).toBeLessThan(3);
      }
    }
  }, 60000);

  it('pulse accuracy stays in the VR-fairness bands (easy 7-14, medium 14-22, hard 18-28, nightmare 31-41 %, +-4 points for the short run)', () => {
    const bands: Record<DifficultyId, [number, number]> = {
      easy: [0.04, 0.18], medium: [0.1, 0.26], hard: [0.14, 0.32], nightmare: [0.27, 0.45],
    };
    for (const d of DIFFICULTIES) {
      let shots = 0, hits = 0;
      for (const map of ARENAS) for (const r of uniformRuns(d, map)) {
        const g = r.groups[0]!;
        shots += g.pulseShots;
        hits += g.pulseHits;
      }
      log(`[balance] ${d} pulse accuracy ${(100 * hits / shots).toFixed(1)} % of ${shots}`);
      expect(shots, `${d} pulse shots`).toBeGreaterThan(300 * SEEDS.length);
      expect(hits / shots, `${d} pulse accuracy`).toBeGreaterThanOrEqual(bands[d][0]);
      expect(hits / shots, `${d} pulse accuracy`).toBeLessThanOrEqual(bands[d][1]);
    }
  }, 60000);

  it('is deterministic for a seed', () => {
    const a = runTournament('reactor', split('hard', 'medium', 3), 30, 5);
    const b = runTournament('reactor', split('hard', 'medium', 3), 30, 5);
    expect(b.positions).toEqual(a.positions);
    expect(b.killsByWeapon).toEqual(a.killsByWeapon);
  }, 60000);
});
