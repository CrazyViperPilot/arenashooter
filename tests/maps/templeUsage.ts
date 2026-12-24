// Bot usage of GALE TEMPLE: launches per jump pad, seconds per area and level, longest time without progress.
import type { DifficultyId } from '../../src/core/types';
import { SIM_DT } from '../../src/config/constants';
import { Vector3 } from 'three';
import { HULL_HALF_WIDTH, HULL_HEIGHT } from '../../src/config/constants';
import type { Vec3T } from '../../src/core/types';
import { buildColliders } from '../../src/maps/builders/colliders';
import { MAPS } from '../../src/maps/registry';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { runTournament, uniform, type TournamentResult } from '../balance/harness';

export const AREAS = ['room NE', 'room SE', 'room SW', 'room NW', 'ring N', 'ring E', 'ring S', 'ring W', 'stub N', 'stub E', 'stub S', 'stub W', 'hall'] as const;
export type Area = (typeof AREAS)[number];

export function areaOf(x: number, z: number): Area {
  const ax = Math.abs(x), az = Math.abs(z);
  if (ax >= 9 && az >= 9) return z < 0 ? (x > 0 ? 'room NE' : 'room NW') : (x > 0 ? 'room SE' : 'room SW');
  if (ax < 8 && az < 8) return 'hall';
  const side = az > ax ? (z < 0 ? 'N' : 'S') : (x > 0 ? 'E' : 'W');
  return `${Math.max(ax, az) > 16.5 ? 'ring' : 'stub'} ${side}` as Area;
}

export interface Usage {
  result: TournamentResult;
  pads: number[]; // launches per pad
  seconds: Record<Area, number>; // bot seconds alive
  upper: Record<Area, number>; // the part of it above 3.5 m
  levels: [number, number, number]; // ground, galleries, high platform
}

export function measureUsage(d: DifficultyId, seconds: number, seed: number, bots = 7): Usage {
  const zero = (): Record<Area, number> => Object.fromEntries(AREAS.map((a) => [a, 0])) as Record<Area, number>;
  const padCount = MAPS.temple.jumpPads.length;
  const u = { pads: new Array<number>(padCount).fill(0), seconds: zero(), upper: zero(), levels: [0, 0, 0] as [number, number, number] };
  const last = new Map<number, number>();
  const result = runTournament('temple', uniform(d, bots), seconds, seed, undefined, (world, _bots, actors) => {
    for (const a of actors) {
      if (!a.alive) continue;
      const area = areaOf(a.pos.x, a.pos.z);
      u.seconds[area] += SIM_DT;
      if (a.pos.y > 3.5) u.upper[area] += SIM_DT;
      u.levels[a.pos.y > 8.5 ? 2 : a.pos.y > 3.5 ? 1 : 0] += SIM_DT;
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

const col = new CollisionWorld(buildColliders(MAPS.temple));
const RELIEF = 0.15; // plinths and piers stand this far out of the walls
const half = new Vector3(HULL_HALF_WIDTH + RELIEF, HULL_HEIGHT / 2 - 0.02, HULL_HALF_WIDTH + RELIEF);
/** Point on the pad at the given offset, pulled towards the centre until a player fits (a balustrade stands beside the ring pads). */
export function standable(pad: Vec3T, dx: number, dz: number): [number, number, number] {
  for (let k = 1; ; k -= 0.05) {
    const p: [number, number, number] = [pad[0] + dx * k, pad[1], pad[2] + dz * k];
    if (!col.testBox(new Vector3(p[0], p[1] + HULL_HEIGHT / 2, p[2]), half)) return p;
    if (k < 0.3) throw new Error('pad is blocked at ' + pad);
  }
}
