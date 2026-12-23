import { describe, expect, it } from 'vitest';
import { buildMapGeometry, countTriangles } from '../../src/maps/builders/geometry';
import { separateCoplanar, STEP, type FaceStream } from '../../src/maps/builders/separate';
import { MAPS } from '../../src/maps/registry';

/** Level rectangle at height y, facing up. */
function rect(s: FaceStream, x0: number, z0: number, x1: number, z1: number, y = 0): number {
  const v = s.pos.length / 3;
  s.pos.push(x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0);
  s.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
  return v;
}
const height = (s: FaceStream, v: number): number => s.pos[v * 3 + 1]!;
const stream = (): FaceStream => ({ pos: [], idx: [] });

describe('flush surfaces', () => {
  it('lifts the smaller of two overlapping faces, in either order and across slots', () => {
    for (const smallFirst of [true, false]) {
      const a = stream(), b = stream();
      const small = smallFirst ? rect(a, 1, 1, 2, 2) : -1;
      const large = rect(a, 0, 0, 5, 5);
      const other = smallFirst ? -1 : rect(b, 1, 1, 2, 2);
      expect(separateCoplanar([a, b])).toBe(1);
      expect(height(a, large)).toBe(0);
      expect(smallFirst ? height(a, small) : height(b, other)).toBeCloseTo(STEP, 9);
    }
  });

  it('a surface of several pieces wins or loses as a whole', () => {
    const deck = stream(), hull = stream();
    // The hull is larger, but in pieces of which some are smaller than those of the deck.
    for (let i = 0; i < 6; i++) rect(hull, i, 0, i + 1, i % 2 ? 1 : 8);
    for (let i = 0; i < 3; i++) rect(deck, i * 2, 0, i * 2 + 2, 1.5);
    const before = [...hull.pos];
    separateCoplanar([deck, hull]);
    expect(hull.pos).toEqual(before);
    for (let v = 0; v < 12; v++) expect(height(deck, v)).toBeCloseTo(STEP, 9);
  });

  it('keeps a surface in one plane when only one of its pieces overlaps another surface', () => {
    const water = stream(), road = stream();
    const mark = rect(road, 0, 0, 1, 1); // under the first piece only, too close to it
    for (let i = 0; i < 4; i++) rect(water, i, 0, i + 1, 4, 0.001);
    separateCoplanar([water, road]);
    expect(height(road, mark)).toBe(0);
    for (let v = 0; v < 16; v++) expect(height(water, v)).toBeCloseTo(STEP, 9);
  });

  it('leaves neighbours, opposite sides and clear gaps alone', () => {
    const s = stream();
    rect(s, 0, 0, 1, 1);
    rect(s, 1, 0, 2, 1); // shares an edge
    rect(s, 0, 0, 1, 1, 0.01);
    const v = s.pos.length / 3;
    s.pos.push(0, 0, 0, 1, 0, 0, 1, 0, 1); // faces down in the same plane
    s.idx.push(v, v + 1, v + 2);
    const before = [...s.pos];
    expect(separateCoplanar([s])).toBe(0);
    expect(s.pos).toEqual(before);
  });

  it('keeps the order of a stack and widens a gap that is too small', () => {
    const s = stream(), base = rect(s, 0, 0, 4, 4), disc = rect(s, 1, 1, 3, 3, 0.001), mark = rect(s, 1, 1, 2, 2, 0.002);
    separateCoplanar([s]);
    expect(height(s, base)).toBe(0);
    expect(height(s, disc)).toBeCloseTo(STEP, 9);
    expect(height(s, mark)).toBeCloseTo(2 * STEP, 9);
  });

  it('adds and removes nothing in an arena and settles in one pass', () => {
    for (const id of ['foundry', 'district'] as const) {
      const g = buildMapGeometry(MAPS[id], { cell: 2, cull: true });
      const streams = [...g.values()].map((x) => ({ pos: Array.from(x.getAttribute('position').array), idx: Array.from(x.index!.array) }));
      expect(streams.reduce((n, s) => n + s.idx.length / 3, 0)).toBe(countTriangles(g));
      // A second pass finds next to nothing: hundreds of faces were flush before the first.
      expect(separateCoplanar(streams)).toBeLessThan(25);
    }
  });
});
