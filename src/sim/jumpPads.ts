// STUB (T1.6): createPadStates / updateJumpPads are filled in by T2.3. `computeLaunch` is already the real formula (§4.12).
import type { Vector3 } from 'three';
import type { MapDef } from '../maps/MapDef';
import type { JumpPadState, World } from './World';

export function createPadStates(_map: MapDef): JumpPadState[] {
  return [];
}

export function updateJumpPads(_world: World): void {}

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
