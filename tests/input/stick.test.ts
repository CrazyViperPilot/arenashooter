import { describe, expect, it } from 'vitest';
import { Vector2 } from 'three';
import { FlickState, SnapTurnState, applyRadialDeadzone } from '../../src/input/stick';

describe('applyRadialDeadzone', () => {
  const out = new Vector2();
  it('zeroes inside the deadzone', () => {
    expect(applyRadialDeadzone(0.1, 0.1, 0.15, out).length()).toBe(0);
    expect(applyRadialDeadzone(0, 0, 0.15, out).length()).toBe(0);
  });
  it('rescales to 0..1 radially and keeps direction', () => {
    applyRadialDeadzone(0.575, 0, 0.15, out);
    expect(out.x).toBeCloseTo(0.5, 5);
    applyRadialDeadzone(1, 0, 0.15, out);
    expect(out.x).toBeCloseTo(1, 5);
    applyRadialDeadzone(0.6, 0.6, 0.15, out);
    expect(out.x).toBeCloseTo(out.y, 6);
    applyRadialDeadzone(1, 1, 0.15, out);
    expect(out.length()).toBeLessThanOrEqual(1 + 1e-9);
  });
});

describe('SnapTurnState', () => {
  it('fires once per push and re-arms below 0.3', () => {
    const s = new SnapTurnState();
    expect(s.update(0.5, 0)).toBe(0);
    expect(s.update(0.9, 0)).toBe(1);
    expect(s.update(1, 0)).toBe(0);
    expect(s.update(0.5, 0)).toBe(0); // not yet re-armed
    expect(s.update(0.9, 0)).toBe(0);
    expect(s.update(0.1, 0)).toBe(0); // re-arm
    expect(s.update(-0.8, 0)).toBe(-1);
  });
  it('ignores pushes outside ±45° of the x axis', () => {
    const s = new SnapTurnState();
    expect(s.update(0.75, 0.9)).toBe(0);
    expect(s.armed).toBe(true);
    expect(s.update(0.75, 0.7)).toBe(1);
  });
});

describe('FlickState', () => {
  it('fires up / down inside ±35° of the y axis', () => {
    const f = new FlickState();
    expect(f.update(0, 0.9)).toBe(1);
    expect(f.update(0, 0.9)).toBe(0);
    expect(f.update(0, 0.2)).toBe(0); // re-arm
    expect(f.update(0, -0.8)).toBe(-1);
  });
  it('rejects the diagonal zone and sub-threshold pushes', () => {
    const f = new FlickState();
    expect(f.update(0.8, 0.8)).toBe(0); // 45°
    expect(f.update(0.7, 0.8)).toBe(0); // ~41°
    expect(f.update(0, 0.7)).toBe(0); // below 0.75
    expect(f.update(0.4, 0.8)).toBe(1); // ~26.5°
  });
  it('stays disarmed until the stick returns', () => {
    const f = new FlickState();
    expect(f.update(0, 1)).toBe(1);
    expect(f.update(0, 0.4)).toBe(0);
    expect(f.update(0, 1)).toBe(0);
    f.update(0, 0);
    expect(f.update(0, 1)).toBe(1);
  });
});
