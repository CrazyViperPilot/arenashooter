// What distance, direction and walls do to a sound. Pure functions, so the engine, the arena sounds and the tests agree.

export const ROLLOFF = 1.1;
export const OPEN_HZ = 20000;

/** Level of WebAudio's 'inverse' distance model. */
export function attenuation(ref: number, dist: number): number {
  return ref / (ref + ROLLOFF * Math.max(0, dist - ref));
}

/**
 * Cutoff of the per-voice lowpass. Air alone would hardly be audible across 40 m; halving the top end from 5 m on makes
 * near and far different sounds instead of the same sound at two volumes, which is what survives in a loud fight.
 */
export function airCutoff(dist: number): number {
  return dist <= 5 ? OPEN_HZ : Math.max(1800, OPEN_HZ * Math.pow(5 / dist, 1.05));
}

export const OCCLUDED_CUTOFF = 0.32;
export const OCCLUDED_GAIN = 0.68;

export interface Listener { x: number; y: number; z: number; fx: number; fy: number; fz: number; ux: number; uy: number; uz: number }
export const listener = (): Listener => ({ x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: -1, ux: 0, uy: 1, uz: 0 });

/** Direction of a point seen from the listener: `side` −1 left..1 right, `front` −1 behind..1 ahead, `up` −1 below..1 above. */
export interface Bearing { side: number; front: number; up: number; dist: number }
export function bearing(l: Listener, x: number, y: number, z: number, out: Bearing): Bearing {
  const dx = x - l.x, dy = y - l.y, dz = z - l.z;
  const d = Math.hypot(dx, dy, dz);
  out.dist = d;
  if (d < 1e-4) { out.side = 0; out.front = 1; out.up = 0; return out; }
  const rx = l.fy * l.uz - l.fz * l.uy, ry = l.fz * l.ux - l.fx * l.uz, rz = l.fx * l.uy - l.fy * l.ux;
  out.side = (dx * rx + dy * ry + dz * rz) / d;
  out.front = (dx * l.fx + dy * l.fy + dz * l.fz) / d;
  out.up = dy / d; // world up: "above me" does not change when the head tilts
  return out;
}

/**
 * Extra damping by direction. Panned voices have no front/back at all, so behind gets duller for them; below gets duller for
 * every voice (floors, own body), which separates the pit from the bridge more clearly than a generic HRTF alone.
 */
export function directionCutoff(b: Bearing, hrtf: boolean): number {
  const behind = hrtf ? 1 : 1 - 0.55 * Math.max(0, -b.front);
  const below = 1 - 0.45 * Math.max(0, -b.up);
  return behind * below;
}

/** Outside the field of view (about 50° to each side), where only the ear can report an opponent. */
export function outOfView(b: Bearing): boolean {
  return b.front < 0.64;
}

/** Transfer curve of the last stage: linear up to `knee`, then bending towards `ceiling` without a corner. */
export function softClipCurve(knee = 0.8, ceiling = 0.97, points = 2049): Float32Array<ArrayBuffer> {
  const c = new Float32Array(points);
  for (let i = 0; i < points; i++) {
    const x = ((i / (points - 1)) * 2 - 1) * SOFT_CLIP_RANGE, a = Math.abs(x);
    c[i] = Math.sign(x) * (a <= knee ? a : knee + (ceiling - knee) * Math.tanh((a - knee) / (ceiling - knee)));
  }
  return c;
}
/** A WaveShaper only sees −1..1; the signal is scaled down by this before it so that overs reach the bend and not the edge. */
export const SOFT_CLIP_RANGE = 4;
