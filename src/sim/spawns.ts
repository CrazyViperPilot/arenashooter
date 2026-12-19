// Spawn selection and (re)spawning (minimal, T1.6): random free spawn without immediate repeat; dummies return home.
import { Vector3 } from 'three';
import { HULL_HALF_WIDTH, SPAWN_PROTECTION } from '../config/constants';
import type { SpawnDef } from '../maps/MapDef';
import type { Actor } from './Actor';
import { placeRigAtSpawn } from './tracking';
import type { World } from './World';

const DEG = Math.PI / 180;
const OCCUPIED_RADIUS = HULL_HALF_WIDTH * 2 + 1.0; // another living actor this close blocks a spawn
const SPAWN_LIFT = 0.01; // spawn a hair above the floor so the first hull trace never starts touching
const _candidates: number[] = [];
const _pos = new Vector3();

function occupied(world: World, actor: Actor, x: number, z: number): boolean {
  for (const o of world.actors) {
    if (o === actor || !o.alive) continue;
    const dx = o.pos.x - x, dz = o.pos.z - z;
    if (dx * dx + dz * dz < OCCUPIED_RADIUS * OCCUPIED_RADIUS) return true;
  }
  return false;
}

/** Dummies: their own dummy spot. Others: random spawn that is unoccupied and not the previous one (falls back gracefully). */
export function pickSpawn(world: World, actor: Actor): SpawnDef {
  const map = world.map;
  if (actor.kind === 'dummy' && map.dummySpots !== undefined) {
    for (const s of map.dummySpots) {
      if (Math.abs(s.pos[0] - actor.home.x) < 1e-6 && Math.abs(s.pos[2] - actor.home.z) < 1e-6) return s;
    }
  }
  const spawns = map.spawns;
  _candidates.length = 0;
  for (let i = 0; i < spawns.length; i++) {
    const s = spawns[i]!;
    if (i !== actor.lastSpawn && !occupied(world, actor, s.pos[0], s.pos[2])) _candidates.push(i);
  }
  if (_candidates.length === 0) {
    for (let i = 0; i < spawns.length; i++) if (!occupied(world, actor, spawns[i]!.pos[0], spawns[i]!.pos[2])) _candidates.push(i);
  }
  if (_candidates.length === 0) for (let i = 0; i < spawns.length; i++) _candidates.push(i);
  const idx = _candidates[world.rng.int(_candidates.length)]!;
  actor.lastSpawn = idx;
  return spawns[idx]!;
}

/** Brings an actor to life at a spawn: loadout, position, rig (player), protection, `spawn` event. */
export function respawnActor(world: World, actor: Actor): void {
  const def = pickSpawn(world, actor);
  const yaw = def.yawDeg * DEG;
  actor.alive = true;
  actor.resetLoadout();
  actor.pos.set(def.pos[0], def.pos[1] + SPAWN_LIFT, def.pos[2]);
  actor.prevPos.copy(actor.pos);
  actor.lastFreePos.copy(actor.pos);
  actor.vel.set(0, 0, 0);
  actor.grounded = false;
  actor.groundNormal.set(0, 1, 0);
  actor.lastGroundedTime = -1;
  actor.jumpBufferUntil = -1;
  actor.padLockUntil = -1;
  actor.padCooldownUntil = -1;
  actor.takeoffSpeed = 0;
  actor.stepAccum = 0;
  actor.lastAttacker = -1;
  actor.lastAttackerTime = -1;
  actor.spawnProtectUntil = world.time + SPAWN_PROTECTION;
  actor.respawnAt = 0;
  actor.viewYaw = yaw;
  actor.viewPitch = 0;
  if (actor.kind === 'player') {
    placeRigAtSpawn(actor, _pos.copy(actor.pos), yaw);
  } else {
    actor.cmd.aimDir.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    actor.cmd.moveForward = 0;
    actor.cmd.moveRight = 0;
  }
  world.emit({ type: 'spawn', actor: actor.id, pos: [actor.pos.x, actor.pos.y, actor.pos.z] });
}
