// Scalar / yaw helpers. Yaw convention (ARCHITECTURE header): forward(θ) = (-sin θ, 0, -cos θ), right(θ) = (cos θ, 0, -sin θ).
import type { Vector3 } from 'three';

const TWO_PI = Math.PI * 2;

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Frame-rate independent exponential smoothing toward target; lambda in 1/s. */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

/** Wrap to (-π, π]. */
export function wrapAngle(a: number): number {
  let r = a % TWO_PI;
  if (r > Math.PI) r -= TWO_PI;
  else if (r <= -Math.PI) r += TWO_PI;
  return r;
}

/** Shortest signed rotation taking angle `from` to angle `to`, in (-π, π]. */
export function angleDiff(from: number, to: number): number {
  return wrapAngle(to - from);
}

/** Yaw of a horizontal direction (x, z): inverse of forwardFromYaw. */
export function yawOf(x: number, z: number): number {
  return Math.atan2(-x, -z);
}

export function forwardFromYaw(yaw: number, out: Vector3): Vector3 {
  return out.set(-Math.sin(yaw), 0, -Math.cos(yaw));
}

export function rightFromYaw(yaw: number, out: Vector3): Vector3 {
  return out.set(Math.cos(yaw), 0, -Math.sin(yaw));
}

/** Hermite smoothstep of t between edge0 and edge1. */
export function smoothstep(edge0: number, edge1: number, t: number): number {
  const x = clamp((t - edge0) / (edge1 - edge0), 0, 1);
  return x * x * (3 - 2 * x);
}
