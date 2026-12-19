// Pure stick processing (ARCHITECTURE §6.4). Stick convention here: x = right, y = UP (callers flip gamepad axis 3).
import { Vector2 } from 'three';

export const MOVE_DEADZONE = 0.15;
export const SMOOTH_TURN_DEADZONE = 0.2;
export const SNAP_FIRE_THRESHOLD = 0.7;
export const SNAP_REARM_THRESHOLD = 0.3;
export const FLICK_FIRE_THRESHOLD = 0.75;
export const FLICK_REARM_THRESHOLD = 0.3;
const FLICK_TAN = Math.tan((35 * Math.PI) / 180);

/** Radial deadzone, rescaled so the output magnitude runs 0..1 over [dz, 1]. Writes into `out`. */
export function applyRadialDeadzone(x: number, y: number, dz: number, out: Vector2): Vector2 {
  const m = Math.hypot(x, y);
  if (m <= dz || m === 0) return out.set(0, 0);
  const scaled = Math.min(1, (m - dz) / (1 - dz));
  const k = scaled / m;
  return out.set(x * k, y * k);
}

/** One snap per stick push: fires at |x| ≥ 0.7 inside ±45° of the x axis, re-arms when |x| < 0.3. */
export class SnapTurnState {
  armed = true;
  /** Returns +1 when the stick was pushed right, −1 left, 0 otherwise. */
  update(x: number, y: number): -1 | 0 | 1 {
    const ax = Math.abs(x);
    if (!this.armed) {
      if (ax < SNAP_REARM_THRESHOLD) this.armed = true;
      return 0;
    }
    if (ax >= SNAP_FIRE_THRESHOLD && Math.abs(y) <= ax) {
      this.armed = false;
      return x > 0 ? 1 : -1;
    }
    return 0;
  }
  reset(): void {
    this.armed = true;
  }
}

/** Weapon-cycle flick: fires at |y| ≥ 0.75 inside ±35° of the y axis, re-arms when |y| < 0.3. */
export class FlickState {
  armed = true;
  /** Returns +1 for up, −1 for down, 0 otherwise. */
  update(x: number, y: number): -1 | 0 | 1 {
    const ay = Math.abs(y);
    if (!this.armed) {
      if (ay < FLICK_REARM_THRESHOLD) this.armed = true;
      return 0;
    }
    if (ay >= FLICK_FIRE_THRESHOLD && Math.abs(x) <= ay * FLICK_TAN) {
      this.armed = false;
      return y > 0 ? 1 : -1;
    }
    return 0;
  }
  reset(): void {
    this.armed = true;
  }
}
