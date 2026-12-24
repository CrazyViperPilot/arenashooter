// Jump pads (ARCHITECTURE §7.3): precomputed launch velocities and the per-tick trigger test. No per-tick allocations.
import { Vector3 } from 'three';
import { GRAVITY, PAD_AIR_LOCK, PAD_RETRIGGER } from '../config/constants';
import type { MapDef } from '../maps/MapDef';
import type { JumpPadState, World } from './World';

/** Trigger volume: cylinder of the pad radius, from just below the pad top to this height above it. */
export const PAD_TRIGGER_HEIGHT = 0.6;
const PAD_TRIGGER_BELOW = 0.1;

export function createPadStates(map: MapDef, gravity = GRAVITY): JumpPadState[] {
  return map.jumpPads.map((d, index) => {
    const pos = new Vector3(d.pos[0], d.pos[1], d.pos[2]);
    const target = new Vector3(d.target[0], d.target[1], d.target[2]);
    return { index, pos, radius: d.radius, target, launch: computeLaunch(pos, target, d.apex, gravity, new Vector3()) };
  });
}

/** Grounded or falling living actors inside a pad's trigger volume (and off cooldown) are launched. */
export function updateJumpPads(world: World): void {
  const pads = world.pads;
  if (pads.length === 0) return;
  const time = world.time;
  const actors = world.actors;
  for (let i = 0; i < pads.length; i++) {
    const pad = pads[i]!;
    const r2 = pad.radius * pad.radius;
    for (let j = 0; j < actors.length; j++) {
      const a = actors[j]!;
      if (!a.alive || time < a.padCooldownUntil) continue;
      if (!a.grounded && a.vel.y > 0) continue; // rising (jump / earlier launch / knockback): only grounded or falling
      const dy = a.pos.y - pad.pos.y;
      if (dy < -PAD_TRIGGER_BELOW || dy > PAD_TRIGGER_HEIGHT) continue;
      const dx = a.pos.x - pad.pos.x;
      const dz = a.pos.z - pad.pos.z;
      if (dx * dx + dz * dz > r2) continue;
      a.vel.copy(pad.launch);
      a.grounded = false;
      a.padLockUntil = time + PAD_AIR_LOCK;
      a.padCooldownUntil = time + PAD_RETRIGGER;
      a.takeoffSpeed = Math.hypot(pad.launch.x, pad.launch.z);
      a.jumpBufferUntil = -1;
      world.emit({ type: 'jumpPad', actor: a.id, index: pad.index });
    }
  }
}

/**
 * Launch velocity from `from` to `to` with an apex `apex` metres above max(from.y, to.y), gravity `g`:
 * `vy = sqrt(2g(apexY - from.y))`, `T = vy/g + sqrt(2(apexY - to.y)/g)`, `vxz = (to.xz - from.xz) / T`.
 */
export function computeLaunch(from: Vector3, to: Vector3, apex: number, g: number, out: Vector3): Vector3 {
  const apexY = Math.max(from.y, to.y) + apex;
  const vy = Math.sqrt(2 * g * (apexY - from.y));
  const t = vy / g + Math.sqrt(2 * (apexY - to.y) / g);
  return out.set((to.x - from.x) / t, vy, (to.z - from.z) / t);
}
