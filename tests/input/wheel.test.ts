import { describe, expect, it } from 'vitest';
import { wheelSectorFromStick } from '../../src/input/wheel';

describe('wheelSectorFromStick', () => {
  it('returns -1 inside 0.5', () => {
    expect(wheelSectorFromStick(0, 0, 5)).toBe(-1);
    expect(wheelSectorFromStick(0.3, 0.3, 5)).toBe(-1);
    expect(wheelSectorFromStick(0, 0.49, 5)).toBe(-1);
  });
  it('sector 0 is up, sectors run clockwise (5 sectors of 72°)', () => {
    expect(wheelSectorFromStick(0, 1, 5)).toBe(0);
    for (let i = 0; i < 5; i++) {
      const a = (i * 72 * Math.PI) / 180;
      expect(wheelSectorFromStick(Math.sin(a), Math.cos(a), 5)).toBe(i);
    }
  });
  it('sector borders at half-steps', () => {
    const at = (deg: number) => wheelSectorFromStick(Math.sin((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 180), 5);
    expect(at(35)).toBe(0);
    expect(at(37)).toBe(1);
    expect(at(-35)).toBe(0);
    expect(at(-37)).toBe(4);
    expect(at(144)).toBe(2);
  });
  it('works for other counts', () => {
    expect(wheelSectorFromStick(1, 0, 4)).toBe(1);
    expect(wheelSectorFromStick(0, -1, 4)).toBe(2);
    expect(wheelSectorFromStick(-1, 0, 4)).toBe(3);
  });
});
