// Bot usage of LAST CARAVAN: launches per jump pad, seconds per area and level, drops taken, longest time without progress.
import type { DifficultyId } from '../../src/core/types';
import { SIM_DT } from '../../src/config/constants';
import { HULL } from '../../src/maps/caravan';
import { MAPS } from '../../src/maps/registry';
import { runTournament, uniform, type TournamentResult } from '../balance/harness';

export const AREAS = [
  'market', 'water tower', 'strip NW', 'strip SE', 'break', 'bow hold', 'stern hold', 'bow deck', 'stern deck', 'bow back', 'stern back', 'hub',
  'ledge N', 'ledge E', 'ledge S', 'ledge W', 'platform NE', 'platform SE', 'platform SW', 'platform NW', 'bridges', 'ramps and tops',
] as const;
export type Area = (typeof AREAS)[number];
export const LEVELS = ['canyon', 'hold', 'deck', 'ledges', 'back'] as const;
export type Level = 0 | 1 | 2 | 3 | 4;

const inHull = (x: number, z: number): boolean => x > HULL.x0 && x < HULL.x1 && z > HULL.z0 && z < HULL.z1;

export function areaOf(x: number, y: number, z: number): Area {
  const bow = inHull(x, z), stern = inHull(-x, -z);
  if (y > 6.6) return Math.hypot(x, z) < 3.4 ? 'hub' : x < 0 ? 'bow back' : 'stern back';
  if (bow || stern) return y > 3.6 ? (bow ? 'bow deck' : 'stern deck') : bow ? 'bow hold' : 'stern hold';
  if (y > 3.6) {
    const ax = Math.abs(x), az = Math.abs(z);
    if (ax > 17 && az > 14.8 || ax > 12.3 && az > 14.8) return `platform ${z < 0 ? 'N' : 'S'}${x < 0 ? 'W' : 'E'}` as Area;
    if (y < 4.45 || (az < 17 && ax < 17)) return 'bridges';
    return az > ax ? (z < 0 ? 'ledge N' : 'ledge S') : x > 0 ? 'ledge E' : 'ledge W';
  }
  if (y > 0.5) return 'ramps and tops';
  if (Math.abs(x) < 3.2 && Math.abs(z) < 7.1) return 'break';
  return z < 0 ? (x > -3.2 ? 'market' : 'strip NW') : x < 3.2 ? 'water tower' : 'strip SE';
}
export function levelOf(x: number, y: number, z: number): Level {
  if (y > 6.6) return 4;
  const hull = inHull(x, z) || inHull(-x, -z);
  return y > 3.6 ? (hull ? 2 : 3) : hull ? 1 : 0;
}

export interface Usage {
  result: TournamentResult;
  pads: number[]; // launches per pad
  seconds: Record<Area, number>; // bot seconds alive
  levels: [number, number, number, number, number];
  /** Falls of 1.4 m or more, by "from level > to level". */
  drops: Record<string, number>;
}

export function measureUsage(d: DifficultyId, seconds: number, seed: number, bots = 7): Usage {
  const u = {
    pads: new Array<number>(MAPS.caravan.jumpPads.length).fill(0),
    seconds: Object.fromEntries(AREAS.map((a) => [a, 0])) as Record<Area, number>,
    levels: [0, 0, 0, 0, 0] as [number, number, number, number, number],
    drops: {} as Record<string, number>,
  };
  const last = new Map<number, number>();
  const ground = new Map<number, { y: number; level: Level }>(); // where the actor last stood
  const result = runTournament('caravan', uniform(d, bots), seconds, seed, undefined, (world, _bots, actors) => {
    for (const a of actors) {
      if (!a.alive) { ground.delete(a.id); continue; }
      const level = levelOf(a.pos.x, a.pos.y, a.pos.z);
      u.seconds[areaOf(a.pos.x, a.pos.y, a.pos.z)] += SIM_DT;
      u.levels[level] += SIM_DT;
      if (a.grounded) {
        const from = ground.get(a.id);
        if (from !== undefined && from.y - a.pos.y >= 1.4) {
          const key = `${LEVELS[from.level]} > ${LEVELS[level]}`;
          u.drops[key] = (u.drops[key] ?? 0) + 1;
        }
        ground.set(a.id, { y: a.pos.y, level });
      }
      // A launch renews the pad cooldown of the actor; the nearest pad is the one it stands on.
      if (a.padCooldownUntil > (last.get(a.id) ?? -1) && a.padCooldownUntil > world.time) {
        let best = 0, bd = Infinity;
        world.map.jumpPads.forEach((p, i) => {
          const dist = Math.hypot(p.pos[0] - a.pos.x, p.pos[1] - a.pos.y, p.pos[2] - a.pos.z);
          if (dist < bd) { bd = dist; best = i; }
        });
        u.pads[best]!++;
      }
      last.set(a.id, a.padCooldownUntil);
    }
  }, false);
  return { result, ...u };
}
