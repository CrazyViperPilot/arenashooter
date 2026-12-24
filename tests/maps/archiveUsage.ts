// Bot usage of SUNKEN ARCHIVE: launches per jump pad, seconds per area and level, drops taken, longest time without progress.
import type { DifficultyId } from '../../src/core/types';
import { SIM_DT } from '../../src/config/constants';
import { MAPS } from '../../src/maps/registry';
import { runTournament, uniform, type TournamentResult } from '../balance/harness';

/** Quarters are the collections (stacks, gallery and study of each), plus the axes between them. */
export const AREAS = [
  'reading room', 'inner ring', 'stacks NE', 'stacks SE', 'stacks SW', 'stacks NW', 'shelf tops NE', 'shelf tops SW',
  'gallery N', 'gallery E', 'gallery S', 'gallery W', 'gallery NE', 'gallery SE', 'gallery SW', 'gallery NW',
  'study NE', 'study SE', 'study SW', 'study NW', 'stairs', 'bridges', 'balconies',
] as const;
export type Area = (typeof AREAS)[number];
export const LEVELS = ['reading room', 'main floor', 'shelf tops', 'gallery', 'bridges'] as const;
export type Level = 0 | 1 | 2 | 3 | 4;

export const levelOf = (y: number): Level => (y > 6.7 ? 4 : y > 3.9 ? 3 : y > 2.6 ? 2 : y > -1.2 ? 1 : 0);

export function areaOf(x: number, y: number, z: number): Area {
  const level = levelOf(y), ax = Math.abs(x), az = Math.abs(z);
  const quarter = z < 0 ? (x > 0 ? 'NE' : 'NW') : (x > 0 ? 'SE' : 'SW');
  if (level === 4) return Math.max(ax, az) > 16.8 ? 'balconies' : 'bridges';
  if (level === 3) {
    if ((ax + az) * Math.SQRT1_2 > 21.3) return `study ${quarter}` as Area;
    if (Math.max(ax, az) < 16.9 && (ax + az) * Math.SQRT1_2 < 16.9) return 'stairs';
    if ((ax + az) * Math.SQRT1_2 > Math.max(ax, az)) return `gallery ${quarter}` as Area;
    return az > ax ? (z < 0 ? 'gallery N' : 'gallery S') : (x > 0 ? 'gallery E' : 'gallery W');
  }
  if (level === 2) return quarter === 'NE' || quarter === 'SW' ? `shelf tops ${quarter}` as Area : 'stairs';
  if (level === 0) return 'reading room';
  return Math.max(ax, az, (ax + az) * Math.SQRT1_2) < 11 ? 'inner ring' : `stacks ${quarter}` as Area;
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
    pads: new Array<number>(MAPS.archive.jumpPads.length).fill(0),
    seconds: Object.fromEntries(AREAS.map((a) => [a, 0])) as Record<Area, number>,
    levels: [0, 0, 0, 0, 0] as [number, number, number, number, number],
    drops: {} as Record<string, number>,
  };
  const last = new Map<number, number>();
  const ground = new Map<number, number>(); // height at which the actor last stood
  const result = runTournament('archive', uniform(d, bots), seconds, seed, undefined, (world, _bots, actors) => {
    for (const a of actors) {
      if (!a.alive) { ground.delete(a.id); continue; }
      u.seconds[areaOf(a.pos.x, a.pos.y, a.pos.z)] += SIM_DT;
      u.levels[levelOf(a.pos.y)] += SIM_DT;
      if (a.grounded) {
        const from = ground.get(a.id);
        if (from !== undefined && from - a.pos.y >= 1.4) {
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
