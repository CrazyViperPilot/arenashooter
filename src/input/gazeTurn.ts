// Turning with the gaze (VR, `moveDirection === 'head'`), ARCHITECTURE §6.4.
// Pushing the move stick forward while looking aside turns the rig towards the gaze, so the game is playable seated or
// standing still. A headset only knows the head, so the off-hand controller stands in for the torso: turning just the
// head opens an angle between the two, turning the whole body moves both and leaves the angle (and the rig) alone.
import { Vector3, type Quaternion } from 'three';
import { angleDiff, wrapAngle, yawOf } from '../core/math';

/** Head-to-body angle (rad) that starts a turn; smaller looks aside and hand motion while aiming never do. */
export const GAZE_TURN_START = (15 * Math.PI) / 180;
/** A running turn goes on down to this angle (rad). Ending it at the start angle would leave the neck twisted by 15°. */
export const GAZE_TURN_STOP = (5 * Math.PI) / 180;
/** Head-to-body angle (rad) that reaches the full turn rate. */
export const GAZE_TURN_FULL = (40 * Math.PI) / 180;
/** Fastest turn with the gaze relative to the turn speed setting: at 1 the view trails behind a quick look. */
export const GAZE_TURN_SPEED = 1.5;
/** Easing time constant of the turn rate (s). */
const RATE_TAU = 0.05;
/**
 * Learning how the controller rests relative to the body (time constants in s): from looking roughly ahead, slower from
 * looking aside, and not at all from a turn, which would shift the middle with every curve. Only a turn longer than
 * `TURN_LEARN_AFTER` (s) is taken for a new way of holding the controller, and fades out.
 */
const REST_TAU_AHEAD = 10;
const REST_TAU_ASIDE = 20;
const REST_TAU_LONG_TURN = 5;
const TURN_LEARN_AFTER = 4;
/** Rates below this (rad/s) snap to zero, so an eased-out turn ends. */
const RATE_EPS = 1e-3;

const _fwd = new Vector3();
const _up = new Vector3();

/** Signed rate (rad/s, positive = left) of a running turn for a head-to-body angle and the forward part of the move stick. */
export function gazeTurnRate(offset: number, forward: number, maxRate: number): number {
  const a = Math.abs(offset);
  if (forward <= 0 || a <= GAZE_TURN_STOP) return 0;
  return Math.sign(offset) * Math.min(1, a / GAZE_TURN_FULL) * Math.min(1, forward) * maxRate;
}

/**
 * Heading of a hand-held controller. The plain forward vector flips when the controller hangs down past the vertical;
 * mixing in the up vector by pitch keeps the heading there and leaves a level controller independent of its roll.
 */
export function handHeadingYaw(q: Quaternion): number {
  _fwd.set(0, 0, -1).applyQuaternion(q);
  _up.set(0, 1, 0).applyQuaternion(q);
  return yawOf(_fwd.x - _up.x * _fwd.y, _fwd.z - _up.z * _fwd.y);
}

export class GazeTurnState {
  private rate = 0;
  /** Side of the running turn (1 = left, -1 = right, 0 = none) and how long it has run (s). */
  private side = 0;
  private turnTime = 0;
  /** Head yaw minus controller yaw when looking straight ahead (how the controller is held); null until first seen. */
  private rest: number | null = null;

  /**
   * Per XR frame. Yaws are in tracking space, null while the pose is not tracked. Returns the rotation for this frame
   * (rad). Turning the rig does not change tracking space, so the turn runs until the player looks ahead again.
   */
  update(headYaw: number | null, handYaw: number | null, forward: number, maxRate: number, dt: number): number {
    let target = 0;
    if (headYaw !== null && handYaw !== null) {
      const held = angleDiff(handYaw, headYaw);
      this.rest ??= held;
      const offset = angleDiff(this.rest, held);
      const a = Math.abs(offset);
      const side = Math.sign(offset);
      if (forward <= 0 || a <= GAZE_TURN_STOP || side !== this.side) this.endTurn();
      if (this.side === 0 && forward > 0 && a > GAZE_TURN_START) this.side = side;
      let tau = a <= GAZE_TURN_START ? REST_TAU_AHEAD : REST_TAU_ASIDE;
      if (this.side !== 0) {
        target = gazeTurnRate(offset, forward, maxRate);
        this.turnTime += dt;
        tau = this.turnTime > TURN_LEARN_AFTER ? REST_TAU_LONG_TURN : Infinity;
      }
      this.rest = wrapAngle(this.rest + offset * (1 - Math.exp(-dt / tau)));
    }
    this.rate += (target - this.rate) * (1 - Math.exp(-dt / RATE_TAU));
    if (target === 0 && Math.abs(this.rate) < RATE_EPS) this.rate = 0;
    return this.rate * dt;
  }

  /** Stops the turn at once (mode off, weapon wheel open); the learned controller angle stays. */
  stop(): void {
    this.rate = 0;
    this.endTurn();
  }

  private endTurn(): void {
    this.side = 0;
    this.turnTime = 0;
  }
}
