// Bot usage of DEEP CALDERA: launches per jump pad, seconds per level, drops taken, lava deaths, time spent on the crown.
import type { DifficultyId, MapId } from '../../src/core/types';
import { SIM_DT } from '../../src/config/constants';
import { LEVEL_Y } from '../../src/maps/caldera';
import { MAPS } from '../../src/maps/registry';
import { runTournament, uniform, type TournamentResult } from '../balance/harness';

export const LEVELS = 6;
/** Level 1 to 6 as 0 to 5: the floor a body stands on or has last passed. Ramps belong to the level they leave until half way. */
export function levelOf(y: number, heights: readonly number[] = LEVEL_Y): number {
  let l = 0;
  while (l < heights.length - 1 && y > heights[l + 1]! - 1.8) l++;
  return l;
}

export interface Usage {
  result: TournamentResult;
  pads: number[]; // launches per pad
  levels: number[]; // bot seconds alive per level
  /** Falls of 1.4 m or more, by "from level > to level", counted 1 to 6. */
  drops: Record<string, number>;
  /** Longest stay of one bot on the crown in seconds. */
  crownMax: number;
  /** Lava deaths without anybody's help (no attacker within the credit window). */
  ownFaults: number;
  minutes: number; // bot minutes alive
}

/** Works for every arena as far as pads, deaths and frags go; levels need the floor heights of the arena (at most six). */
export function measureUsage(d: DifficultyId, seconds: number, seed: number, bots = 7, map: MapId = 'caldera', heights: readonly number[] = LEVEL_Y): Usage {
  const u = { pads: new Array<number>(MAPS[map].jumpPads.length).fill(0), levels: new Array<number>(LEVELS).fill(0), drops: {} as Record<string, number>, crownMax: 0, ownFaults: 0, minutes: 0 };
  const pad = new Map<number, number>(), ground = new Map<number, number>(), crown = new Map<number, number>(), attacked = new Map<number, number>(), alive = new Map<number, boolean>();
  const result = runTournament(map, uniform(d, bots), seconds, seed, undefined, (world, _bots, actors) => {
    for (const a of actors) {
      if (!a.alive) {
        if (alive.get(a.id) === true && a.pos.y < world.map.killY && world.time - attacked.get(a.id)! > 4) u.ownFaults++;
        alive.set(a.id, false);
        ground.delete(a.id);
        crown.set(a.id, 0);
        continue;
      }
      alive.set(a.id, true);
      attacked.set(a.id, a.lastAttacker >= 0 && a.lastAttacker !== a.id ? a.lastAttackerTime : -Infinity);
      const level = levelOf(a.pos.y, heights);
      u.levels[level]! += SIM_DT;
      u.minutes += SIM_DT / 60;
      const stay = level === heights.length - 1 ? (crown.get(a.id) ?? 0) + SIM_DT : 0;
      crown.set(a.id, stay);
      u.crownMax = Math.max(u.crownMax, stay);
      if (a.grounded) {
        const from = ground.get(a.id);
        if (from !== undefined && from - a.pos.y >= 1.4) {
          const key = `${levelOf(from, heights) + 1} > ${level + 1}`;
          u.drops[key] = (u.drops[key] ?? 0) + 1;
        }
        ground.set(a.id, a.pos.y);
      }
      // A launch renews the pad cooldown of the actor; the nearest pad is the one it stands on.
      if (a.padCooldownUntil > (pad.get(a.id) ?? -1) && a.padCooldownUntil > world.time) {
        let best = 0, bd = Infinity;
        world.map.jumpPads.forEach((p, i) => {
          const dist = Math.hypot(p.pos[0] - a.pos.x, p.pos[1] - a.pos.y, p.pos[2] - a.pos.z);
          if (dist < bd) { bd = dist; best = i; }
        });
        u.pads[best]!++;
      }
      pad.set(a.id, a.padCooldownUntil);
    }
  }, false);
  return { result, ...u };
}
