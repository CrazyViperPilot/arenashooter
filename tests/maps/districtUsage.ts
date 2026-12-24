// Bot usage of RAIN DISTRICT: launches per jump pad, seconds per area and level, drops taken, longest time without progress.
import type { DifficultyId } from '../../src/core/types';
import { SIM_DT } from '../../src/config/constants';
import { MAPS } from '../../src/maps/registry';
import { runTournament, uniform, type TournamentResult } from '../balance/harness';

export const AREAS = ['house NE', 'house SE', 'house SW', 'house NW', 'street N', 'street E', 'street S', 'street W', 'alley N', 'alley E', 'alley S', 'alley W', 'crossing'] as const;
export type Area = (typeof AREAS)[number];
export const LEVELS = ['underpass', 'street', 'rooms', 'roofs'] as const;

export function areaOf(x: number, z: number): Area {
  const ax = Math.abs(x), az = Math.abs(z);
  const side = az > ax ? (z < 0 ? 'N' : 'S') : (x > 0 ? 'E' : 'W');
  if (Math.max(ax, az) > 16.5) return `alley ${side}` as Area;
  if (ax >= 4.5 && az >= 4.5) return z < 0 ? (x > 0 ? 'house NE' : 'house NW') : (x > 0 ? 'house SE' : 'house SW');
  return ax < 7.5 && az < 7.5 ? 'crossing' : `street ${side}` as Area;
}
export const levelOf = (y: number): 0 | 1 | 2 | 3 => (y > 6.5 ? 3 : y > 3.2 ? 2 : y > -1.2 ? 1 : 0);

export interface Usage {
  result: TournamentResult;
  pads: number[]; // launches per pad
  seconds: Record<Area, number>; // bot seconds alive
  levels: [number, number, number, number];
  /** Falls of 3 m or more, by "from level > to level". */
  drops: Record<string, number>;
}

export function measureUsage(d: DifficultyId, seconds: number, seed: number, bots = 7): Usage {
  const u = {
    pads: new Array<number>(MAPS.district.jumpPads.length).fill(0),
    seconds: Object.fromEntries(AREAS.map((a) => [a, 0])) as Record<Area, number>,
    levels: [0, 0, 0, 0] as [number, number, number, number],
    drops: {} as Record<string, number>,
  };
  const last = new Map<number, number>();
  const ground = new Map<number, number>(); // height at which the actor last stood
  const result = runTournament('district', uniform(d, bots), seconds, seed, undefined, (world, _bots, actors) => {
    for (const a of actors) {
      if (!a.alive) { ground.delete(a.id); continue; }
      u.seconds[areaOf(a.pos.x, a.pos.z)] += SIM_DT;
      u.levels[levelOf(a.pos.y)] += SIM_DT;
      if (a.grounded) {
        const from = ground.get(a.id);
        if (from !== undefined && from - a.pos.y >= 3) {
          const key = `${LEVELS[levelOf(from)]} > ${LEVELS[levelOf(a.pos.y)]}`;
          u.drops[key] = (u.drops[key] ?? 0) + 1;
        }
        ground.set(a.id, a.pos.y);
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
