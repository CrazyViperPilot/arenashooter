import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';

describe('Rng', () => {
  it('is deterministic for a seed and differs between seeds', () => {
    const a = new Rng(42), b = new Rng(42), c = new Rng(43);
    const sa = Array.from({ length: 20 }, () => a.float());
    const sb = Array.from({ length: 20 }, () => b.float());
    const sc = Array.from({ length: 20 }, () => c.float());
    expect(sa).toEqual(sb);
    expect(sa).not.toEqual(sc);
  });
  it('float is in [0,1), range/int respect bounds', () => {
    const r = new Rng(7);
    for (let i = 0; i < 2000; i++) {
      const f = r.float();
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);
      const x = r.range(-3, 5);
      expect(x).toBeGreaterThanOrEqual(-3);
      expect(x).toBeLessThan(5);
      const n = r.int(6);
      expect(Number.isInteger(n) && n >= 0 && n < 6).toBe(true);
    }
  });
  it('gaussian has roughly mean 0 and sd 1', () => {
    const r = new Rng(99);
    let s = 0, s2 = 0;
    const N = 20000;
    for (let i = 0; i < N; i++) { const g = r.gaussian(); s += g; s2 += g * g; }
    expect(Math.abs(s / N)).toBeLessThan(0.05);
    expect(Math.abs(s2 / N - 1)).toBeLessThan(0.08);
  });
  it('chance and pick', () => {
    const r = new Rng(5);
    let hits = 0;
    for (let i = 0; i < 4000; i++) if (r.chance(0.25)) hits++;
    expect(hits / 4000).toBeGreaterThan(0.2);
    expect(hits / 4000).toBeLessThan(0.3);
    const arr = ['a', 'b', 'c'] as const;
    for (let i = 0; i < 50; i++) expect(arr).toContain(r.pick(arr));
    expect(new Rng(1).chance(0)).toBe(false);
  });
  it('fork is deterministic, independent of consumption, and salt dependent', () => {
    const a = new Rng(10), b = new Rng(10);
    a.float(); a.float();
    expect(a.fork(3).float()).toBe(b.fork(3).float());
    expect(new Rng(10).fork(3).float()).not.toBe(new Rng(10).fork(4).float());
    const before = a.state;
    a.fork(1);
    expect(a.state).toBe(before);
  });
});
