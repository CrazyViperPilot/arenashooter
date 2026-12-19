import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { Rng } from '../../src/core/rng';
import { closestPointOnSegment, rayCapsule } from '../../src/sim/collision/capsule';

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const dirOf = (x: number, y: number, z: number): Vector3 => v(x, y, z).normalize();

// Upright capsule: segment from (0,0.3,0) to (0,1.4,0), radius 0.3 (feet at 0, top at 1.7).
const A = v(0, 0.3, 0), B = v(0, 1.4, 0), R = 0.3;

describe('rayCapsule', () => {
  it('hits the cylinder side at the expected distance', () => {
    expect(rayCapsule(v(-5, 1, 0), v(1, 0, 0), 100, A, B, R)).toBeCloseTo(4.7, 9);
    expect(rayCapsule(v(0, 1, 7), v(0, 0, -1), 100, A, B, R)).toBeCloseTo(6.7, 9);
  });

  it('hits the end caps', () => {
    expect(rayCapsule(v(0, 5, 0), v(0, -1, 0), 100, A, B, R)).toBeCloseTo(5 - 1.7, 9);
    expect(rayCapsule(v(0, -5, 0), v(0, 1, 0), 100, A, B, R)).toBeCloseTo(5, 9);
  });

  it('hits the hemispherical cap off-axis (sphere region)', () => {
    // Horizontal ray at y = 1.6 passes through the top cap (centre y 1.4, r 0.3): offset dy = 0.2.
    const d = rayCapsule(v(-5, 1.6, 0), v(1, 0, 0), 100, A, B, R);
    expect(d).toBeCloseTo(5 - Math.sqrt(0.09 - 0.04), 9);
    // Same on the bottom cap.
    const d2 = rayCapsule(v(-5, 0.1, 0), v(1, 0, 0), 100, A, B, R);
    expect(d2).toBeCloseTo(5 - Math.sqrt(0.09 - 0.04), 9);
  });

  it('misses beside, above, behind and beyond maxDist', () => {
    expect(rayCapsule(v(-5, 1, 0.31), v(1, 0, 0), 100, A, B, R)).toBe(-1);
    expect(rayCapsule(v(-5, 1.75, 0), v(1, 0, 0), 100, A, B, R)).toBe(-1);
    expect(rayCapsule(v(5, 1, 0), v(1, 0, 0), 100, A, B, R)).toBe(-1); // pointing away
    expect(rayCapsule(v(-5, 1, 0), v(1, 0, 0), 4.6, A, B, R)).toBe(-1);
    expect(rayCapsule(v(-5, 1, 0), v(1, 0, 0), 4.7001, A, B, R)).toBeGreaterThan(0);
  });

  it('origin inside the capsule returns 0', () => {
    expect(rayCapsule(v(0, 1, 0), v(1, 0, 0), 100, A, B, R)).toBe(0);
    expect(rayCapsule(v(0.2, 0.2, 0), dirOf(1, 1, 0), 100, A, B, R)).toBe(0); // inside bottom cap
  });

  it('works for a ray parallel to the axis, grazing and offset', () => {
    expect(rayCapsule(v(0.2, 5, 0), v(0, -1, 0), 100, A, B, R)).toBeGreaterThan(0);
    expect(rayCapsule(v(0.4, 5, 0), v(0, -1, 0), 100, A, B, R)).toBe(-1);
  });

  it('oblique rays: hit point lies on the capsule surface', () => {
    const rng = new Rng(3);
    const a = v(1, 0.5, -2), b = v(2, 1.8, -1), r = 0.4;
    const tmp = new Vector3();
    let hits = 0;
    for (let i = 0; i < 400; i++) {
      const o = v(rng.range(-6, 6), rng.range(-3, 5), rng.range(-6, 6));
      const target = v(rng.range(0.2, 2.8), rng.range(-0.2, 2.5), rng.range(-3.2, 0.8)); // around the capsule
      const d = target.sub(o).normalize();
      const t = rayCapsule(o, d, 50, a, b, r);
      if (t < 0) continue;
      hits++;
      const p = o.clone().addScaledVector(d, t);
      closestPointOnSegment(a, b, p, tmp);
      expect(p.distanceTo(tmp)).toBeCloseTo(r, 6);
      // Nothing closer: sampled points before the hit are outside the capsule.
      for (const f of [0.25, 0.5, 0.9]) {
        const q = o.clone().addScaledVector(d, t * f);
        closestPointOnSegment(a, b, q, tmp);
        expect(q.distanceTo(tmp)).toBeGreaterThan(r - 1e-9);
      }
    }
    expect(hits).toBeGreaterThan(50);
  });

  it('agrees with brute-force sampling on random rays (hit / miss)', () => {
    const rng = new Rng(11);
    const tmp = new Vector3(), p = new Vector3();
    for (let i = 0; i < 300; i++) {
      const o = v(rng.range(-4, 4), rng.range(-1, 3), rng.range(-4, 4));
      const d = dirOf(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1));
      const t = rayCapsule(o, d, 12, A, B, R);
      let sampled = -1;
      for (let s = 0; s <= 12; s += 0.002) {
        p.copy(o).addScaledVector(d, s);
        closestPointOnSegment(A, B, p, tmp);
        if (p.distanceTo(tmp) <= R) { sampled = s; break; }
      }
      if (sampled < 0) expect(t).toBe(-1);
      else expect(Math.abs(t - sampled)).toBeLessThan(0.0021);
    }
  });

  it('degenerate capsule (a == b) behaves as a sphere', () => {
    const c = v(0, 1, 0);
    expect(rayCapsule(v(-5, 1, 0), v(1, 0, 0), 100, c, c, 0.5)).toBeCloseTo(4.5, 9);
    expect(rayCapsule(v(-5, 1.6, 0), v(1, 0, 0), 100, c, c, 0.5)).toBe(-1);
  });
});

describe('closestPointOnSegment', () => {
  const out = new Vector3();
  const a = v(0, 0, 0), b = v(10, 0, 0);
  it('projects inside, clamps at both ends and returns out', () => {
    expect(closestPointOnSegment(a, b, v(4, 3, 2), out)).toBe(out);
    expect(out.toArray()).toEqual([4, 0, 0]);
    closestPointOnSegment(a, b, v(-5, 1, 0), out);
    expect(out.toArray()).toEqual([0, 0, 0]);
    closestPointOnSegment(a, b, v(15, 1, 0), out);
    expect(out.toArray()).toEqual([10, 0, 0]);
  });
  it('degenerate segment returns the point a', () => {
    closestPointOnSegment(a, a, v(3, 3, 3), out);
    expect(out.toArray()).toEqual([0, 0, 0]);
  });
});
