// Where fighters appear in survival (docs/survival): bots out of the player's sight and never next to them, the player away from
// the bots and, where possible, out of theirs. A handful of rays per spawn, no allocations.
import { Vector3 } from 'three';
import { BOT_EYE_HEIGHT, HULL_HALF_WIDTH } from '../config/constants';
import type { Rng } from '../core/rng';
import type { SpawnDef } from '../maps/MapDef';
import type { Actor } from './Actor';
import { createTrace } from './collision/trace';
import type { World } from './World';

/** Nearer than this counts as "next to the player" while there is any other place. */
export const BOT_SPAWN_MIN = 9;
/** Half the angle that counts as the field of view: a Quest 3 shows about 110 degrees, plus a turn of the head. */
export const VIEW_HALF_ANGLE = (65 * Math.PI) / 180;
const VIEW_COS = Math.cos(VIEW_HALF_ANGLE);
const OCCUPIED = HULL_HALF_WIDTH * 2 + 1;
const CHEST = 1.1;
const TOP = BOT_EYE_HEIGHT + 0.15;
const _to = new Vector3();
const _tr = createTrace();

function clear(world: World, from: Vector3, x: number, y: number, z: number): boolean {
  world.col.traceRay(from, _to.set(x, y, z), _tr);
  return !_tr.startSolid && _tr.fraction >= 1;
}

function sees(world: World, eye: Vector3, p: readonly [number, number, number]): boolean {
  return clear(world, eye, p[0], p[1] + CHEST, p[2]) || clear(world, eye, p[0], p[1] + TOP, p[2]);
}

function occupied(world: World, actor: Actor | null, x: number, z: number): boolean {
  for (let i = 0; i < world.actors.length; i++) {
    const o = world.actors[i]!;
    if (o === actor || !o.alive) continue;
    const dx = o.pos.x - x, dz = o.pos.z - z;
    if (dx * dx + dz * dz < OCCUPIED * OCCUPIED) return true;
  }
  return false;
}

/** Where a fighter looks. For the player that is the head: in VR the weapon points somewhere else. */
export function gazeYaw(a: Actor): number {
  return a.kind === 'player' ? a.rigYaw + a.cmd.headYaw : a.viewYaw;
}

/** Whether somebody at `p` would stand in front of the player's eyes: within the field of view and nothing in between. */
export function inView(world: World, me: Actor, p: readonly [number, number, number]): boolean {
  if (!me.alive) return false;
  const dx = p[0] - me.eyePos.x, dz = p[2] - me.eyePos.z, d = Math.hypot(dx, dz);
  const yaw = gazeYaw(me), ahead = d < 1e-6 ? 1 : (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / d;
  return ahead >= VIEW_COS && sees(world, me.eyePos, p);
}

/**
 * A spawn for a bot. Hidden behind something beats merely behind the player's back; among equals chance decides. While every
 * free place is too close or in view it returns null, with `insist` the best of those: far away before out of sight.
 */
export function pickBotSpawn(world: World, me: Actor, rng: Rng, insist: boolean): SpawnDef | null {
  const spawns = world.map.spawns;
  let best: SpawnDef | null = null, bestScore = -Infinity;
  for (let i = 0; i < spawns.length; i++) {
    const s = spawns[i]!;
    if (occupied(world, null, s.pos[0], s.pos[2])) continue;
    const d = Math.hypot(s.pos[0] - me.pos.x, s.pos[2] - me.pos.z, (s.pos[1] - me.pos.y) * 1.5);
    const near = d < BOT_SPAWN_MIN, seen = inView(world, me, s.pos);
    if ((near || seen) && !insist) continue;
    const open = !seen && me.alive && sees(world, me.eyePos, s.pos);
    const score = (near ? -200 : 0) + (seen ? -100 : 0) + (open ? -20 : 0) + rng.float() * 30 + (near || seen ? d : 0);
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best;
}

/** A spawn for the survivor: far from the bots, and rather where fewer of them look straight at it. Not the last one again. */
export function pickSurvivorSpawn(world: World, me: Actor): SpawnDef {
  const spawns = world.map.spawns, actors = world.actors;
  let best = 0, bestScore = -Infinity;
  for (let i = 0; i < spawns.length; i++) {
    const s = spawns[i]!;
    let near = 40, watched = 0;
    for (let k = 1; k < actors.length; k++) {
      const o = actors[k]!;
      if (!o.alive) continue;
      near = Math.min(near, Math.hypot(o.pos.x - s.pos[0], o.pos.y - s.pos[1], o.pos.z - s.pos[2]));
      if (sees(world, o.eyePos, s.pos)) watched++;
    }
    const score = near - Math.min(4, watched) * 5 - (i === me.lastSpawn ? 60 : 0) + world.rng.float() * 6;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  me.lastSpawn = best;
  return spawns[best]!;
}
