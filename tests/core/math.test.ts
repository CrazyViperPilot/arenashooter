import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { angleDiff, clamp, damp, forwardFromYaw, lerp, rightFromYaw, smoothstep, wrapAngle, yawOf } from '../../src/core/math';

describe('math', () => {
  it('clamp / lerp / smoothstep', () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(clamp(-5, 0, 1)).toBe(0);
    expect(lerp(2, 4, 0.5)).toBe(3);
    expect(smoothstep(0, 1, -1)).toBe(0);
    expect(smoothstep(0, 1, 2)).toBe(1);
    expect(smoothstep(0, 1, 0.5)).toBeCloseTo(0.5, 9);
  });
  it('damp converges and is frame-rate independent', () => {
    let a = 0, b = 0;
    for (let i = 0; i < 60; i++) a = damp(a, 1, 8, 1 / 60);
    for (let i = 0; i < 120; i++) b = damp(b, 1, 8, 1 / 120);
    expect(a).toBeCloseTo(b, 9);
    expect(a).toBeGreaterThan(0.99);
  });
  it('wrapAngle / angleDiff', () => {
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(Math.PI, 9);
    expect(wrapAngle(-Math.PI)).toBeCloseTo(Math.PI, 9);
    expect(wrapAngle(0.5)).toBeCloseTo(0.5, 9);
    expect(angleDiff(0.1, 2 * Math.PI - 0.1)).toBeCloseTo(-0.2, 9);
    expect(angleDiff(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(0.2, 9);
  });
  it('yaw vectors follow the convention and yawOf inverts forward', () => {
    const v = new Vector3();
    forwardFromYaw(0, v);
    expect(v.x).toBeCloseTo(0, 9);
    expect(v.z).toBeCloseTo(-1, 9);
    forwardFromYaw(Math.PI / 2, v); // CCW from above: -Z turns toward -X
    expect(v.x).toBeCloseTo(-1, 9);
    expect(v.z).toBeCloseTo(0, 9);
    rightFromYaw(0, v);
    expect(v.x).toBeCloseTo(1, 9);
    for (const yaw of [-2.5, -1, 0, 0.7, 2.9]) {
      forwardFromYaw(yaw, v);
      expect(yawOf(v.x, v.z)).toBeCloseTo(yaw, 9);
    }
  });
});
