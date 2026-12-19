import { describe, expect, it } from 'vitest';
import { Pool, RingBuffer } from '../../src/core/pool';

describe('Pool', () => {
  it('acquires up to capacity, then null; release recycles', () => {
    const p = new Pool(3, (i) => ({ i, v: 0 }), (o) => { o.v = 0; });
    const a = p.acquire()!, b = p.acquire()!, c = p.acquire()!;
    expect(new Set([a, b, c]).size).toBe(3);
    expect(p.acquire()).toBeNull();
    expect(p.activeCount).toBe(3);
    a.v = 5;
    expect(p.release(a)).toBe(true);
    expect(p.release(a)).toBe(false);
    expect(p.isActive(a)).toBe(false);
    const d = p.acquire()!;
    expect(d).toBe(a);
    expect(d.v).toBe(0);
    expect(p.release({ i: 9, v: 0 })).toBe(false);
    p.releaseAll();
    expect(p.activeCount).toBe(0);
  });
});

describe('RingBuffer', () => {
  it('overwrites the oldest when full', () => {
    const r = new RingBuffer<number>(3);
    r.push(1); r.push(2);
    expect(r.length).toBe(2);
    expect(r.push(3)).toBeUndefined();
    expect(r.push(4)).toBe(1);
    expect([r.get(0), r.get(1), r.get(2)]).toEqual([2, 3, 4]);
    expect(r.last()).toBe(4);
    expect(r.get(3)).toBeUndefined();
    r.clear();
    expect(r.length).toBe(0);
  });
});
