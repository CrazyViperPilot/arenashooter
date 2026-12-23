import { describe, expect, it } from 'vitest';
import { box, cylinder, obb, prism, ramp } from '../../src/maps/helpers';
import { validateMap } from '../../src/maps/validate';
import { MAPS } from '../../src/maps/registry';
import { makeMap } from '../sim/testWorld';

describe('validateMap', () => {
  it('proto passes', () => {
    expect(validateMap(MAPS.proto)).toEqual([]);
  });

  it('accepts a minimal well-formed map', () => {
    const map = makeMap([], { spawns: [{ pos: [0, 0, 0], yawDeg: 0 }, { pos: [2, 0, 2], yawDeg: 0 }, { pos: [-2, 0, 2], yawDeg: 0 }, { pos: [2, 0, -2], yawDeg: 0 }] });
    expect(validateMap(map)).toEqual([]);
  });

  it('flags too few spawns (proto 4, arenas 12)', () => {
    expect(validateMap(makeMap()).join('\n')).toMatch(/1 spawns, needs at least 4/);
    const arena = makeMap([], { id: 'foundry', spawns: MAPS.proto.spawns.slice(0, 4) });
    expect(validateMap(arena).join('\n')).toMatch(/4 spawns, needs at least 12/);
  });

  it('flags a prism with a notch: its collider would be larger or smaller than what is seen', () => {
    const at = (...outline: [number, number][]): string => validateMap(makeMap([prism(outline, 1, 2, 'wall')])).join('\n');
    expect(at([-9, -9], [-5, -9], [-5, -5], [-9, -5])).not.toMatch(/not convex/);
    expect(at([-9, -9], [-5, -9], [-7, -7], [-5, -5], [-9, -5])).toMatch(/prism\) has an outline that is not convex/);
  });

  it('flags a spawn inside solid and a spawn without floor', () => {
    const spawns = [
      { pos: [0, 0, 0] as const, yawDeg: 0 },
      { pos: [5, 0, 5] as const, yawDeg: 0 }, // inside the pillar below
      { pos: [20, 5, 20] as const, yawDeg: 0 }, // floating 5 m up
      { pos: [-5, 0, -5] as const, yawDeg: 0 },
    ];
    const map = makeMap([box([4, 0, 4], [6, 3, 6], 'wall')], { spawns });
    const problems = validateMap(map).join('\n');
    expect(problems).toMatch(/spawn 1 at \(5, 0, 5\) is inside solid/);
    expect(problems).toMatch(/spawn 2 at \(20, 5, 20\) has no floor within 0.2 m/);
    expect(problems).not.toMatch(/spawn 0/);
    expect(problems).not.toMatch(/spawn 3/);
  });

  it('flags dummy spots, pickups and killY', () => {
    const map = makeMap([], {
      spawns: MAPS.proto.spawns.map((s) => ({ ...s, pos: [s.pos[0] / 10, 0, s.pos[2] / 10] as const })),
      dummySpots: [{ pos: [3, 2, 3], yawDeg: 0 }],
      pickups: [{ kind: 'health', pos: [0, 0, 0] }, { kind: 'mega', pos: [0, 4, 0] }],
      killY: 0,
    });
    const problems = validateMap(map).join('\n');
    expect(problems).toMatch(/dummy spot 0/);
    expect(problems).toMatch(/pickup 1 \(mega\)/);
    expect(problems).not.toMatch(/pickup 0/);
    expect(problems).toMatch(/killY 0 must be below bounds.min.y -2/);
  });

  it('flags prims outside the bounds, for every prim kind', () => {
    const map = makeMap([
      box([-50, 0, 0], [0, 1, 1], 'wall'),
      ramp([0, 0, 0], [60, 3, 3], '+x', 'floor'),
      cylinder([39, 0, 0], 2, 3, 'dark'),
      obb([38, 1, 0], [3, 1, 1], 45, 'metal'),
    ]);
    const problems = validateMap(map).join('\n');
    expect(problems).toMatch(/prim 1 \(box\) leaves the bounds on axis x/);
    expect(problems).toMatch(/prim 2 \(ramp\) leaves the bounds on axis x/);
    expect(problems).toMatch(/prim 3 \(cylinder\) leaves the bounds on axis x/);
    expect(problems).toMatch(/prim 4 \(obb\) leaves the bounds on axis x/);
    expect(problems).not.toMatch(/prim 0 /);
  });

  it('proto has 6 spawns, one pickup of every kind and 2 pads', () => {
    expect(MAPS.proto.spawns.length).toBe(6);
    expect(new Set(MAPS.proto.pickups.map((p) => p.kind)).size).toBe(14);
    expect(MAPS.proto.jumpPads).toHaveLength(2);
  });

  it('flags a jump pad that misses its target (simulated landing)', () => {
    const map = makeMap([box([8, 0, -12], [12, 3, -6], 'floor')], {
      spawns: MAPS.proto.spawns.map((s) => ({ ...s, pos: [s.pos[0] / 10, 0, s.pos[2] / 10] as const })),
      jumpPads: [{ pos: [0, 0, 5], radius: 1.2, target: [10, 3, -9], apex: 1.5 }],
    });
    expect(validateMap(map)).toEqual([]);
    const bad = { ...map, jumpPads: [{ ...map.jumpPads[0]!, target: [10, 3, -9] as const, apex: 1.5 }], prims: [map.prims[0]!] };
    // No platform under the target: reported as a pad target without floor, no simulation attempted.
    expect(validateMap(bad).join('\n')).toMatch(/jump pad 0 target/);
  });

  it('flags a pad whose launch is blocked (lands short of the target)', () => {
    const map = makeMap([box([8, 0, -12], [12, 3, -6], 'floor'), box([0, 0, 1], [3, 12, 3], 'wall')], {
      spawns: MAPS.proto.spawns.map((s) => ({ ...s, pos: [s.pos[0] / 10, 0, s.pos[2] / 10] as const })),
      jumpPads: [{ pos: [1.5, 0, 6], radius: 1.2, target: [10, 3, -9], apex: 1.5 }],
    });
    expect(validateMap(map).join('\n')).toMatch(/jump pad 0 lands/);
  });
});
