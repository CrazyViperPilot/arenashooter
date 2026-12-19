// Test support for sim tests: tiny maps and a World with a player already in the 'playing' phase.
import { DEFAULT_MATCH, validateMatchConfig, type MatchConfig } from '../../src/config/match';
import { buildColliders } from '../../src/maps/builders/colliders';
import { box } from '../../src/maps/helpers';
import type { MapDef, Prim } from '../../src/maps/MapDef';
import type { Actor } from '../../src/sim/Actor';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { placeRigAtSpawn } from '../../src/sim/tracking';
import { World } from '../../src/sim/World';
import { Vector3 } from 'three';

/** 60 x 60 m floor (top at y = 0) plus `prims`. Spawn at the origin; one dummy spot at (5, 0, 0). */
export function makeMap(prims: Prim[] = [], overrides: Partial<MapDef> = {}): MapDef {
  return {
    id: 'proto',
    name: 'TEST',
    description: 'test map',
    theme: 'grey',
    bounds: { min: [-40, -2, -40], max: [40, 20, 40] },
    killY: -10,
    prims: [box([-30, -2, -30], [30, 0, 30], 'floor'), ...prims],
    spawns: [{ pos: [0, 0, 0], yawDeg: 0 }],
    dummySpots: [{ pos: [5, 0, 0], yawDeg: 90 }],
    pickups: [],
    jumpPads: [],
    lights: [],
    recommendedBots: [1, 3],
    ...overrides,
  };
}

export interface TestWorld { world: World; player: Actor }

export function makeWorld(prims: Prim[] = [], cfg: Partial<MatchConfig> = {}, mapOverrides: Partial<MapDef> = {}): TestWorld {
  const map = makeMap(prims, mapOverrides);
  const col = new CollisionWorld(buildColliders(map));
  const config = validateMatchConfig({ ...DEFAULT_MATCH, botCount: 0, ...cfg });
  const world = new World(map, col, config);
  world.start();
  world.match.phase = 'playing'; // skip the countdown
  const player = world.actors[0]!;
  return { world, player };
}

/** Teleports the (tracked) player to feet position (x, y, z) facing `yaw`, standing still. */
export function place(a: Actor, x: number, y: number, z: number, yaw = 0): void {
  a.pos.set(x, y, z);
  a.prevPos.copy(a.pos);
  a.lastFreePos.copy(a.pos);
  a.vel.set(0, 0, 0);
  a.grounded = false;
  placeRigAtSpawn(a, new Vector3(x, y, z), yaw);
}

export function run(world: World, ticks: number, each?: (tick: number) => void): void {
  for (let i = 0; i < ticks; i++) {
    each?.(i);
    world.step();
  }
}

export function hSpeed(a: Actor): number {
  return Math.hypot(a.vel.x, a.vel.z);
}
