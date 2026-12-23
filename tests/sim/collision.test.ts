import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { Rng } from '../../src/core/rng';
import type { MapDef, Prim } from '../../src/maps/MapDef';
import { buildColliders } from '../../src/maps/builders/colliders';
import {
  brushFromBox, brushFromCylinder, brushFromObb, brushFromPrism, brushFromRamp, pointInBrush,
  type Brush,
} from '../../src/sim/collision/Brush';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { TRACE_EPSILON, createTrace } from '../../src/sim/collision/trace';

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const S = Math.SQRT1_2;

function ray(world: CollisionWorld, a: Vector3, b: Vector3) {
  return world.traceRay(a, b, createTrace());
}
function box(world: CollisionWorld, a: Vector3, b: Vector3, half: Vector3) {
  return world.traceBox(a, b, half, createTrace());
}
function worldOf(...b: Brush[]): CollisionWorld {
  return new CollisionWorld(b);
}

describe('brush builders', () => {
  it('box has exactly six axial planes and a matching AABB', () => {
    const b = brushFromBox([0, 0, 0], [2, 3, 4], 'metal');
    expect(b.planeCount).toBe(6);
    expect(b.planes.length).toBe(24);
    expect(b.min.toArray()).toEqual([0, 0, 0]);
    expect(b.max.toArray()).toEqual([2, 3, 4]);
    expect(pointInBrush(b, v(1, 1, 1))).toBe(true);
    expect(pointInBrush(b, v(2.1, 1, 1))).toBe(false);
  });

  it('ramp has 5 planes plus the axial bevels that are not duplicates, all normals unit', () => {
    const b = brushFromRamp([0, 0, 0], [4, 2, 2], '+x', 'metal');
    expect(b.planeCount).toBeGreaterThanOrEqual(7);
    for (let i = 0; i < b.planeCount; i++) {
      expect(Math.hypot(b.planes[4 * i]!, b.planes[4 * i + 1]!, b.planes[4 * i + 2]!)).toBeCloseTo(1, 12);
    }
    expect(pointInBrush(b, v(3.5, 1, 1))).toBe(true); // below the slope near the high end
    expect(pointInBrush(b, v(0.5, 1, 1))).toBe(false); // above the slope near the low end
  });

  it('cylinder has 12 side planes + top + bottom + 4 axial side bevels deduplicated', () => {
    const b = brushFromCylinder([5, 1, 5], 2, 3, 12, 'metal');
    expect(b.planeCount).toBe(14);
    expect(b.min.x).toBeCloseTo(3, 9);
    expect(b.max.x).toBeCloseTo(7, 9);
    expect(b.min.y).toBe(1);
    expect(b.max.y).toBe(4);
  });

  it('obb at yaw 0 equals a box, at 45 degrees gets axial bevels', () => {
    expect(brushFromObb([0, 1, 0], [1, 1, 2], 0, 'metal').planeCount).toBe(6);
    const b = brushFromObb([0, 1, 0], [1, 1, 1], 45, 'metal');
    expect(b.planeCount).toBe(10);
    expect(b.max.x).toBeCloseTo(Math.SQRT2, 9);
  });

  it('prism between two outlines: the same planes for either winding, tight bounds, a box when it is one', () => {
    const at = (y: number, r: number): [number, number, number][] => [[-r, y, -r], [r, y, -r], [r, y, r], [-r, y, r]];
    const plain = brushFromPrism(at(0, 1), at(2, 1), 'concrete');
    expect(plain.planeCount).toBe(6);
    for (const [a, c] of [[at(0, 2), at(2, 1)], [at(0, 2).reverse(), at(2, 1).reverse()]] as const) {
      const b = brushFromPrism(a, c, 'concrete'); // a stump that leans back
      for (let i = 0; i < b.planeCount; i++) expect(Math.hypot(b.planes[4 * i]!, b.planes[4 * i + 1]!, b.planes[4 * i + 2]!)).toBeCloseTo(1, 9);
      expect(b.min.toArray()).toEqual([-2, 0, -2]);
      expect(b.max.toArray()).toEqual([2, 2, 2]);
      expect(pointInBrush(b, v(1.4, 1, 0))).toBe(true);
      expect(pointInBrush(b, v(1.6, 1, 0))).toBe(false);
      expect(ray(worldOf(b), v(5, 1, 0), v(-5, 1, 0)).endPos.x).toBeCloseTo(1.5, 2);
    }
  });
});

describe('traceRay / traceBox on boxes', () => {
  const w = worldOf(brushFromBox([0, 0, 0], [2, 2, 2], 'grate'));

  it('hits each face with the right fraction, normal and surface', () => {
    const cases: [Vector3, Vector3, [number, number, number], number][] = [
      [v(-4, 1, 1), v(6, 1, 1), [-1, 0, 0], 0.4],
      [v(6, 1, 1), v(-4, 1, 1), [1, 0, 0], 0.4],
      [v(1, 1, -4), v(1, 1, 6), [0, 0, -1], 0.4],
      [v(1, 1, 6), v(1, 1, -4), [0, 0, 1], 0.4],
      [v(1, 6, 1), v(1, -4, 1), [0, 1, 0], 0.4],
      [v(1, -4, 1), v(1, 6, 1), [0, -1, 0], 0.4],
    ];
    for (const [a, b, n, f] of cases) {
      const r = ray(w, a, b);
      expect(r.fraction).toBeCloseTo(f - TRACE_EPSILON / 10, 6);
      expect(r.normal.toArray()).toEqual(n);
      expect(r.brush).toBe(0);
      expect(r.surface).toBe('grate');
      expect(r.startSolid).toBe(false);
      expect(r.allSolid).toBe(false);
      // endPos lies slightly in front of the face (never inside).
      expect(r.endPos.distanceTo(a.clone().lerp(b, r.fraction))).toBeLessThan(1e-12);
    }
  });

  it('stops TRACE_EPSILON in front of the surface', () => {
    const r = ray(w, v(-4, 1, 1), v(6, 1, 1));
    expect(r.endPos.x).toBeCloseTo(-TRACE_EPSILON, 9);
  });

  it('miss returns fraction 1, endPos = end, brush -1', () => {
    const end = v(6, 5, 1);
    const r = ray(w, v(-4, 3, 1), end);
    expect(r.fraction).toBe(1);
    expect(r.brush).toBe(-1);
    expect(r.endPos.equals(end)).toBe(true);
  });

  it('box trace expands by the half extents', () => {
    const half = v(0.3, 0.85, 0.3);
    const r = box(w, v(-4, 1, 1), v(6, 1, 1), half);
    expect(r.endPos.x).toBeCloseTo(-0.3 - TRACE_EPSILON, 9);
    // Passing just beside the expanded box misses, just inside hits.
    expect(box(w, v(-4, 1, 2.31), v(6, 1, 2.31), half).fraction).toBe(1);
    const inside = box(w, v(-4, 1, 2.29), v(6, 1, 2.29), half);
    expect(inside.fraction).toBeLessThan(1);
    expect(inside.normal.toArray()).toEqual([-1, 0, 0]);
  });

  it('corner and edge approaches give axial normals thanks to the bevels', () => {
    const half = v(0.3, 0.3, 0.3);
    // Diagonal approach to the vertical edge at (0, *, 0): enters the x-expanded and z-expanded slab.
    const r = box(w, v(-3, 1, -3), v(1, 1, 1), half);
    expect(r.fraction).toBeLessThan(1);
    const n = r.normal;
    expect(Math.abs(n.x) + Math.abs(n.z)).toBeCloseTo(1, 12);
    expect(n.y).toBe(0);
    // Top-edge approach from above and outside.
    const top = box(w, v(-2, 4, 1), v(1, 1, 1), half);
    expect(top.fraction).toBeLessThan(1);
    expect(Math.abs(top.normal.x) + Math.abs(top.normal.y)).toBeCloseTo(1, 12);
  });

  it('a box sliding along a face (separated by epsilon) does not hit', () => {
    const half = v(0.3, 0.85, 0.3);
    const hit = box(w, v(-4, 1, 1), v(6, 1, 1), half);
    const slide = box(w, hit.endPos, v(hit.endPos.x, 1, 9), half);
    expect(slide.fraction).toBe(1);
    expect(slide.startSolid).toBe(false);
  });

  it('zero-length trace outside is a miss', () => {
    const p = v(-5, 1, 1);
    expect(ray(w, p, p).fraction).toBe(1);
  });
});

describe('start-solid / all-solid', () => {
  const w = worldOf(brushFromBox([0, 0, 0], [4, 4, 4], 'metal'));

  it('starting inside: startSolid, fraction 0, endPos = start', () => {
    const r = ray(w, v(2, 2, 2), v(8, 2, 2));
    expect(r.startSolid).toBe(true);
    expect(r.allSolid).toBe(false);
    expect(r.fraction).toBe(0);
    expect(r.brush).toBe(0);
    expect(r.endPos.toArray()).toEqual([2, 2, 2]);
  });

  it('start and end inside: allSolid', () => {
    const r = ray(w, v(1, 1, 1), v(3, 3, 3));
    expect(r.startSolid).toBe(true);
    expect(r.allSolid).toBe(true);
    expect(r.fraction).toBe(0);
  });

  it('a box overlapping a brush at start is startSolid', () => {
    const r = box(w, v(4.2, 2, 2), v(8, 2, 2), v(0.3, 0.3, 0.3));
    expect(r.startSolid).toBe(true);
    expect(r.allSolid).toBe(false);
  });

  it('flags are reset between uses of the same result object', () => {
    const out = createTrace();
    w.traceRay(v(2, 2, 2), v(3, 2, 2), out);
    expect(out.allSolid).toBe(true);
    w.traceRay(v(-5, 2, 2), v(-6, 2, 2), out);
    expect(out.startSolid).toBe(false);
    expect(out.allSolid).toBe(false);
    expect(out.brush).toBe(-1);
    expect(out.fraction).toBe(1);
  });
});

describe('ramps', () => {
  const dirs: [string, '+x' | '-x' | '+z' | '-z', [number, number, number]][] = [
    ['+x', '+x', [-S, S, 0]],
    ['-x', '-x', [S, S, 0]],
    ['+z', '+z', [0, S, -S]],
    ['-z', '-z', [0, S, S]],
  ];

  it.each(dirs)('slope normal for a 45 degree ramp rising %s', (_n, up, expected) => {
    const w = worldOf(brushFromRamp([0, 0, 0], [4, 4, 4], up, 'metal'));
    // Drop a ray straight down onto the middle of the slope.
    const r = ray(w, v(2, 10, 2), v(2, -1, 2));
    expect(r.normal.x).toBeCloseTo(expected[0], 12);
    expect(r.normal.y).toBeCloseTo(expected[1], 12);
    expect(r.normal.z).toBeCloseTo(expected[2], 12);
    expect(r.endPos.y).toBeCloseTo(2 + TRACE_EPSILON / S, 6); // surface height 2 at the middle
  });

  it('surface height interpolates along the run; low edge is flush with the floor', () => {
    const w = worldOf(brushFromRamp([0, 1, 0], [10, 3, 2], '+x', 'metal'));
    for (const [x, y] of [[1, 1.2], [5, 2], [9, 2.8]] as const) {
      const r = ray(w, v(x, 6, 1), v(x, 0, 1));
      expect(r.endPos.y).toBeGreaterThan(y);
      expect(r.endPos.y).toBeLessThan(y + 0.01);
    }
  });

  it('walking up the ramp from the low side hits the slope, the back wall is vertical', () => {
    const w = worldOf(brushFromRamp([0, 0, 0], [4, 2, 2], '+x', 'metal'));
    const back = ray(w, v(8, 1, 1), v(-1, 1, 1));
    expect(back.normal.toArray()).toEqual([1, 0, 0]);
    expect(back.endPos.x).toBeCloseTo(4 + TRACE_EPSILON, 9);
    const side = ray(w, v(2, 0.2, -3), v(2, 0.2, 5));
    expect(side.normal.toArray()).toEqual([0, 0, -1]);
    const under = ray(w, v(2, -3, 1), v(2, 3, 1));
    expect(under.normal.toArray()).toEqual([0, -1, 0]);
    // A horizontal ray at low height from the low end enters the wedge through the slope.
    const front = ray(w, v(-3, 0.5, 1), v(8, 0.5, 1));
    expect(front.normal.y).toBeGreaterThan(0.7);
    expect(front.endPos.x).toBeCloseTo(1, 1);
  });

  it('a hull moving down a 30 degree ramp stays on it (trace down finds a walkable normal)', () => {
    const rise = Math.tan((30 * Math.PI) / 180) * 6;
    const w = worldOf(brushFromRamp([0, 0, 0], [6, rise, 3], '+x', 'metal'));
    const r = box(w, v(3, 5, 1.5), v(3, -1, 1.5), v(0.3, 0.85, 0.3));
    expect(r.normal.y).toBeCloseTo(Math.cos((30 * Math.PI) / 180), 6);
    expect(r.normal.y).toBeGreaterThan(0.7);
  });
});

describe('cylinder', () => {
  const w = worldOf(brushFromCylinder([10, 0, 10], 2, 3, 12, 'metal'));

  it('axial faces are tangent at the radius', () => {
    const r = ray(w, v(0, 1, 10), v(20, 1, 10));
    expect(r.normal.x).toBeCloseTo(-1, 12);
    expect(r.endPos.x).toBeCloseTo(8 - TRACE_EPSILON, 6);
    const z = ray(w, v(10, 1, 20), v(10, 1, 0));
    expect(z.normal.z).toBeCloseTo(1, 12);
  });

  it('a 30 degree facet has a diagonal normal', () => {
    const a = (30 * Math.PI) / 180;
    const dir = v(Math.cos(a), 0, Math.sin(a));
    const start = v(10, 1, 10).addScaledVector(dir, 6);
    const r = ray(w, start, v(10, 1, 10));
    expect(r.normal.x).toBeCloseTo(Math.cos(a), 9);
    expect(r.normal.z).toBeCloseTo(Math.sin(a), 9);
    expect(r.endPos.distanceTo(v(10, 1, 10))).toBeCloseTo(2 + TRACE_EPSILON, 6);
  });

  it('top and bottom caps, and passing beside the prism misses', () => {
    expect(ray(w, v(10, 8, 10), v(10, -2, 10)).normal.toArray()).toEqual([0, 1, 0]);
    expect(ray(w, v(10, 1, 12.1), v(10, 1, 20)).fraction).toBe(1);
    expect(ray(w, v(12.1, 1, 0), v(12.1, 1, 20)).fraction).toBe(1);
  });
});

describe('obb', () => {
  it('yaw 45 presents a diagonal face', () => {
    const w = worldOf(brushFromObb([0, 1, 0], [1, 1, 1], 45, 'metal'));
    // Local +x axis = (cos, 0, -sin) = (S, 0, -S). A ray travelling towards -local x from +local x hits that face.
    const r = ray(w, v(5 * S, 1, -5 * S), v(0, 1, 0));
    expect(r.normal.x).toBeCloseTo(S, 9);
    expect(r.normal.z).toBeCloseTo(-S, 9);
    expect(Math.hypot(r.endPos.x, r.endPos.z)).toBeCloseTo(1 + TRACE_EPSILON, 6);
  });

  it('yaw 90 swaps the extents', () => {
    const w = worldOf(brushFromObb([0, 1, 0], [3, 1, 1], 90, 'metal'));
    const r = ray(w, v(-10, 1, 0), v(10, 1, 0));
    expect(r.endPos.x).toBeCloseTo(-1 - TRACE_EPSILON, 6);
    const z = ray(w, v(0, 1, -10), v(0, 1, 10));
    expect(z.endPos.z).toBeCloseTo(-3 - TRACE_EPSILON, 6);
  });
});

describe('testBox', () => {
  const w = worldOf(brushFromBox([0, 0, 0], [2, 2, 2], 'metal'), brushFromRamp([10, 0, 0], [14, 2, 2], '+x', 'metal'));
  it('detects overlap and clearance', () => {
    expect(w.testBox(v(1, 1, 1), v(0.3, 0.3, 0.3))).toBe(true);
    expect(w.testBox(v(2.2, 1, 1), v(0.3, 0.3, 0.3))).toBe(true);
    expect(w.testBox(v(2.4, 1, 1), v(0.3, 0.3, 0.3))).toBe(false);
    expect(w.testBox(v(11, 0.3, 1), v(0.2, 0.2, 0.2))).toBe(true); // inside the wedge
    expect(w.testBox(v(11, 1.5, 1), v(0.2, 0.2, 0.2))).toBe(false); // above the slope
    expect(w.testBox(v(-50, 0, 50), v(1, 1, 1))).toBe(false); // outside the grid
  });
  it('agrees with a zero-length box trace', () => {
    const rng = new Rng(7);
    const out = createTrace();
    for (let i = 0; i < 200; i++) {
      const c = v(rng.range(-2, 16), rng.range(-1, 3), rng.range(-2, 4));
      const h = v(rng.range(0.05, 0.6), rng.range(0.05, 0.6), rng.range(0.05, 0.6));
      w.traceBox(c, c, h, out);
      expect(w.testBox(c, h)).toBe(out.startSolid);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------

function randomScene(rng: Rng): Brush[] {
  const brushes: Brush[] = [];
  const pos = (): [number, number, number] => [rng.range(-40, 40), rng.range(0, 6), rng.range(-40, 40)];
  for (let i = 0; i < 160; i++) {
    const [x, y, z] = pos();
    const kind = rng.int(5);
    if (kind === 0 || kind === 4) {
      brushes.push(brushFromBox([x, y, z], [x + rng.range(0.5, 8), y + rng.range(0.3, 4), z + rng.range(0.5, 8)], 'metal'));
    } else if (kind === 1) {
      const up = rng.pick(['+x', '-x', '+z', '-z'] as const);
      brushes.push(brushFromRamp([x, y, z], [x + rng.range(2, 8), y + rng.range(0.5, 4), z + rng.range(2, 8)], up, 'grate'));
    } else if (kind === 2) {
      brushes.push(brushFromCylinder([x, y, z], rng.range(0.4, 3), rng.range(1, 6), 12, 'energy'));
    } else {
      brushes.push(brushFromObb([x, y, z], [rng.range(0.5, 4), rng.range(0.3, 2), rng.range(0.5, 4)], rng.range(0, 360), 'concrete'));
    }
  }
  // Big floor slab spanning several cells.
  brushes.push(brushFromBox([-50, -1, -50], [50, 0, 50], 'metal'));
  return brushes;
}

describe('grid broadphase equals brute force', () => {
  const rng = new Rng(20260519);
  const brushes = randomScene(rng);
  const world = new CollisionWorld(brushes);
  const a = createTrace(), b = createTrace();

  function same(): void {
    expect(a.fraction).toBe(b.fraction);
    expect(a.brush).toBe(b.brush);
    expect(a.startSolid).toBe(b.startSolid);
    expect(a.allSolid).toBe(b.allSolid);
    expect(a.surface).toBe(b.surface);
    expect(a.endPos.equals(b.endPos)).toBe(true);
    expect(a.normal.equals(b.normal)).toBe(true);
  }

  it('500 seeded box traces (short and long)', () => {
    let hits = 0;
    for (let i = 0; i < 500; i++) {
      const s = v(rng.range(-45, 45), rng.range(-0.5, 8), rng.range(-45, 45));
      const reach = i % 3 === 0 ? 40 : 8;
      const e = s.clone().add(v(rng.range(-reach, reach), rng.range(-6, 6), rng.range(-reach, reach)));
      const h = v(rng.range(0.1, 0.5), rng.range(0.1, 1), rng.range(0.1, 0.5));
      world.traceBox(s, e, h, a);
      world.traceBoxBruteForce(s, e, h, b);
      same();
      if (a.fraction < 1) hits++;
    }
    expect(hits).toBeGreaterThan(100);
  });

  it('500 seeded ray traces (short, 16 m+ DDA, axis-aligned, outside the grid)', () => {
    let hits = 0, long = 0;
    for (let i = 0; i < 500; i++) {
      let s = v(rng.range(-60, 60), rng.range(0.1, 8), rng.range(-60, 60));
      let e = s.clone().add(v(rng.range(-70, 70), rng.range(-5, 5), rng.range(-70, 70)));
      if (i % 10 === 0) e.x = s.x; // dx = 0
      if (i % 10 === 1) e.z = s.z; // dz = 0
      if (i % 10 === 2) s = v(Math.round(s.x), s.y, Math.round(s.z)); // on cell-ish boundaries
      if (i % 10 === 3) e = v(Math.round(e.x / 4) * 4, e.y, Math.round(e.z / 4) * 4);
      world.traceRay(s, e, a);
      world.traceBoxBruteForce(s, e, v(0, 0, 0), b);
      same();
      if (a.fraction < 1) hits++;
      if (Math.hypot(e.x - s.x, e.z - s.z) > 16) long++;
    }
    expect(hits).toBeGreaterThan(150);
    expect(long).toBeGreaterThan(250);
  });

  it('testBox equals brute-force overlap (box trace of length zero)', () => {
    for (let i = 0; i < 300; i++) {
      const c = v(rng.range(-45, 45), rng.range(-1, 8), rng.range(-45, 45));
      const h = v(rng.range(0.1, 1), rng.range(0.1, 1), rng.range(0.1, 1));
      world.traceBoxBruteForce(c, c, h, b);
      expect(world.testBox(c, h)).toBe(b.startSolid);
    }
  });

  it('is deterministic: repeated queries on the same world return identical results', () => {
    const s = v(-30, 3, -30), e = v(30, 2, 30);
    world.traceRay(s, e, a);
    world.traceRay(s, e, b);
    same();
  });
});

describe('result object hygiene (no allocation)', () => {
  it('traceBox/traceRay reuse and return the passed result and its vectors', () => {
    const w = worldOf(brushFromBox([0, 0, 0], [2, 2, 2], 'metal'));
    const out = createTrace();
    const endPos = out.endPos, normal = out.normal;
    expect(w.traceRay(v(-3, 1, 1), v(5, 1, 1), out)).toBe(out);
    expect(w.traceBox(v(-3, 1, 1), v(5, 1, 1), v(0.1, 0.1, 0.1), out)).toBe(out);
    expect(out.endPos).toBe(endPos);
    expect(out.normal).toBe(normal);
  });

  it('empty world never hits', () => {
    const w = new CollisionWorld([]);
    expect(ray(w, v(0, 0, 0), v(100, 0, 100)).fraction).toBe(1);
    expect(w.testBox(v(0, 0, 0), v(1, 1, 1))).toBe(false);
  });
});

describe('buildColliders', () => {
  const prims: Prim[] = [
    { kind: 'box', mat: 'floor', min: [0, -0.5, 0], max: [10, 0, 10] },
    { kind: 'box', mat: 'grate', min: [0, 0, 0], max: [2, 0.1, 2] },
    { kind: 'box', mat: 'pad', min: [3, 0, 0], max: [4, 0.1, 1] },
    { kind: 'ramp', mat: 'metal', min: [5, 0, 0], max: [8, 2, 2], up: '+x' },
    { kind: 'stairs', mat: 'wall', min: [0, 0, 5], max: [4, 2, 7], up: '+x', steps: 8 },
    { kind: 'cylinder', mat: 'wall', base: [8, 0, 8], radius: 1, height: 3, sides: 24 },
    { kind: 'obb', mat: 'wall', center: [2, 1, 8], half: [1, 1, 1], yawDeg: 30 },
    { kind: 'box', mat: 'trim', min: [0, 0, 0], max: [1, 1, 1], collide: false },
    { kind: 'box', mat: 'dark', min: [9, 0, 0], max: [9.1, 3, 10], visible: false },
  ];
  const map = { prims } as unknown as MapDef;
  const brushes = buildColliders(map);

  it('skips collide:false, includes invisible clip brushes', () => {
    expect(brushes.length).toBe(8);
    expect(brushes[7]!.max.x).toBeCloseTo(9.1, 12);
  });

  it('maps surfaces from material slots', () => {
    expect(brushes.map((b) => b.surface)).toEqual(['metal', 'grate', 'energy', 'metal', 'metal', 'metal', 'metal', 'metal']);
  });

  it('stairs collide as a smooth ramp', () => {
    const w = new CollisionWorld(brushes);
    const r = ray(w, v(2, 6, 6), v(2, -1, 6));
    // rise 2 over run 4: n = (-2, 4) / sqrt(20); one smooth slope, no per-step collision.
    expect(r.normal.x).toBeCloseTo(-2 / Math.sqrt(20), 9);
    expect(r.normal.y).toBeCloseTo(4 / Math.sqrt(20), 9);
    expect(r.endPos.y).toBeCloseTo(1, 2);
  });

  it('cylinders collide as 12-sided prisms regardless of the render side count', () => {
    expect(brushes[5]!.planeCount).toBe(14);
  });

  it('obb prim is rotated', () => {
    expect(brushes[6]!.planeCount).toBe(10);
  });
});
