import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { interpVec3, lerpAngle } from '../../src/render/interp';

describe('interp', () => {
  it('lerpAngle takes the short way around', () => {
    const r = lerpAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.5);
    expect(Math.abs(Math.abs(r) - Math.PI)).toBeLessThan(1e-9);
    expect(lerpAngle(0, 1, 0.25)).toBeCloseTo(0.25);
  });
  it('interpVec3 lerps and snaps on teleports', () => {
    const out = new Vector3();
    interpVec3(out, new Vector3(0, 0, 0), new Vector3(2, 0, 0), 0.5);
    expect(out.x).toBeCloseTo(1);
    interpVec3(out, new Vector3(0, 0, 0), new Vector3(20, 0, 0), 0.5);
    expect(out.x).toBe(20);
  });
});
