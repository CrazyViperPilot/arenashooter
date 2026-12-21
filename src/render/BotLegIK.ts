import { Quaternion, Vector3 } from 'three';
import { clamp } from '../core/math';

// Joint centres in the authored leg. Keep the existing forward set of the
// knee in the bind pose, otherwise even a straight leg would overshoot.
export const KNEE = new Vector3(0, -0.418, -0.064);
export const ANKLE = new Vector3(0, -0.76, 0);
export const SOLE = 0.115;
export const THIGH = KNEE.length();
export const SHIN = KNEE.distanceTo(ANKLE);
export const REACH = THIGH + SHIN - 0.002;
const UPPER_REST = Math.atan2(-KNEE.z, -KNEE.y);
const LOWER_REST = Math.atan2(KNEE.z, KNEE.y - ANKLE.y);
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);

export class BotLegIK {
  readonly upper = new Quaternion();
  readonly knee = new Quaternion();
  readonly ankle = new Quaternion();
  private readonly q = new Quaternion();
  bend = 0;

  /** Hip and ankle in world space. Roll the hinge plane towards the lateral
   * offset, then solve the triangle in that plane. Only the forward knee
   * solution is allowed. Return local rotations for the two nested pivots. */
  solve(hip: Vector3, target: Vector3, yaw: number, boot: Quaternion): void {
    const dx = target.x - hip.x, dy = Math.max(0.06, hip.y - target.y), dz = target.z - hip.z;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const x = c * dx - s * dz, z = s * dx + c * dz;
    const vertical = Math.sqrt(x * x + dy * dy);
    const d = clamp(Math.sqrt(vertical * vertical + z * z), 0.31, REACH);
    const alpha = Math.acos((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d));
    this.bend = Math.acos((d * d - THIGH * THIGH - SHIN * SHIN) / (2 * THIGH * SHIN));
    this.upper.setFromAxisAngle(Y, yaw)
      .multiply(this.q.setFromAxisAngle(Z, Math.atan2(x, dy)))
      .multiply(this.q.setFromAxisAngle(X, Math.atan2(-z, vertical) + alpha - UPPER_REST));
    this.knee.setFromAxisAngle(X, UPPER_REST - LOWER_REST - this.bend);
    this.ankle.copy(this.upper).multiply(this.knee).invert().multiply(boot);
  }
}
