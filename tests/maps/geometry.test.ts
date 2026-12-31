import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';
import { buildMapGeometry, buildPrimGeometry, countTriangles } from '../../src/maps/builders/geometry';
import { box, cylinder, mirrorX, obb, platform, ramp, ring8, rotate180, stairs } from '../../src/maps/helpers';
import type { Prim } from '../../src/maps/MapDef';
import { MAPS } from '../../src/maps/registry';
import { slopeAt } from '../../src/maps/slope';
import { MAP_IDS } from '../../src/core/types';

function single(prim: Prim): BufferGeometry {
  const m = buildPrimGeometry([prim]);
  expect(m.size).toBe(1);
  return [...m.values()][0];
}
const verts = (g: BufferGeometry): number => g.getAttribute('position').count;
const indices = (g: BufferGeometry): number => g.index?.count ?? 0;

/** Every triangle's winding must agree with its vertex normals, and normals must be unit length. */
function checkNormalsAndWinding(g: BufferGeometry): void {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const idx = g.index as NonNullable<BufferGeometry['index']>;
  for (let i = 0; i < nor.count; i++) {
    expect(Math.hypot(nor.getX(i), nor.getY(i), nor.getZ(i))).toBeCloseTo(1, 5);
  }
  for (let t = 0; t < idx.count; t += 3) {
    const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2);
    const e1 = [pos.getX(b) - pos.getX(a), pos.getY(b) - pos.getY(a), pos.getZ(b) - pos.getZ(a)];
    const e2 = [pos.getX(c) - pos.getX(a), pos.getY(c) - pos.getY(a), pos.getZ(c) - pos.getZ(a)];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const d = n[0] * nor.getX(a) + n[1] * nor.getY(a) + n[2] * nor.getZ(a);
    expect(d).toBeGreaterThan(0);
  }
}

describe('geometry builder', () => {
  it('box 2 m: 6 faces, 24 vertices, 36 indices', () => {
    const g = single(box([0, 0, 0], [2, 2, 2], 'floor'));
    expect(verts(g)).toBe(24);
    expect(indices(g)).toBe(36);
    checkNormalsAndWinding(g);
  });

  it('box subdivides to <= 2 m cells', () => {
    const g = single(box([0, 0, 0], [4, 2, 2], 'floor'));
    expect(indices(g) / 3).toBe(20);
    checkNormalsAndWinding(g);
  });

  it('ramp in all four directions', () => {
    for (const up of ['+x', '-x', '+z', '-z'] as const) {
      const g = single(ramp([0, 0, 0], [2, 2, 2], up, 'floor'));
      expect(verts(g)).toBe(26); // bottom 4 + back 4 + sloped top 6 (2.8 m) + 2 side triangles 6 each
      expect(indices(g)).toBe(48);
      checkNormalsAndWinding(g);
    }
  });

  it('stairs: visual steps, 18 quads for 4 steps', () => {
    for (const up of ['+x', '-x', '+z', '-z'] as const) {
      const g = single(stairs([0, 0, 0], [2, 2, 2], up, 4, 'metal'));
      expect(verts(g)).toBe(72);
      expect(indices(g)).toBe(108);
      checkNormalsAndWinding(g);
    }
  });

  it('cylinder (8 sides, 1 m): side + two caps', () => {
    const g = single(cylinder([0, 0, 0], 0.5, 1, 'dark', { sides: 8 }));
    expect(verts(g)).toBe(36);
    expect(indices(g)).toBe(96);
    checkNormalsAndWinding(g);
  });

  it('obb has box counts and valid normals', () => {
    const g = single(obb([1, 1, 1], [1, 1, 1], 30, 'metal'));
    expect(verts(g)).toBe(24);
    expect(indices(g)).toBe(36);
    checkNormalsAndWinding(g);
  });

  it('edgeGlow adds trim strips; invisible prims are skipped', () => {
    const m = buildPrimGeometry([box([0, 0, 0], [2, 1, 2], 'floor', { edgeGlow: true }), box([5, 0, 5], [6, 1, 6], 'wall', { visible: false })]);
    expect([...m.keys()].sort()).toEqual(['floor', 'trim']);
  });

  it('vertex colours are 1 and UVs are world-space box projected', () => {
    const g = single(box([0, 0, 0], [2, 2, 2], 'floor', { uvScale: 1 }));
    const col = g.getAttribute('color');
    for (let i = 0; i < col.count; i++) expect(col.getX(i)).toBe(1);
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    const uv = g.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) {
      if (nor.getY(i) === 1) {
        expect(uv.getX(i)).toBeCloseTo(pos.getX(i), 6);
        expect(uv.getY(i)).toBeCloseTo(pos.getZ(i), 6);
      }
    }
  });

  it('merges per MatSlot', () => {
    const m = buildPrimGeometry([box([0, 0, 0], [1, 1, 1], 'floor'), box([3, 0, 0], [4, 1, 1], 'floor'), box([6, 0, 0], [7, 1, 1], 'wall')]);
    expect(m.size).toBe(2);
    expect(verts(m.get('floor') as BufferGeometry)).toBe(48);
  });

  it('pickup spots get pedestals', () => {
    const m = buildMapGeometry({ ...MAPS.proto, prims: [], pickups: [{ kind: 'health', pos: [0, 0, 0] }] });
    expect(m.has('metal')).toBe(true); // base disc
    expect(m.has('trim')).toBe(true); // glowing rim ring
    expect(m.has('dark')).toBe(true); // inner disc
  });
});

describe('item spots on slopes', () => {
  it('finds the ramp or stairs under a spot and leaves level ground alone', () => {
    const prims = [ramp([0, 0, 0], [4, 2, 2], '+x', 'floor'), stairs([0, 0, 5], [2, 2, 9], '-z', 8, 'floor'), box([0, -1, -4], [4, 0, 0], 'floor')];
    expect(slopeAt({ prims }, [2, 1, 1])).toEqual({ dx: 0.5, dz: 0, edge: 0 });
    expect(slopeAt({ prims }, [1, 1, 7])).toEqual({ dx: 0, dz: -0.5, edge: 0.25 });
    expect(slopeAt({ prims }, [2, 0, -2])).toBeNull();
    expect(slopeAt({ prims }, [2, 3, 1])).toBeNull(); // a deck above the ramp
  });

  it('only armour shards lie on ramps and stairs, so only they go without a pedestal', () => {
    for (const [id, n] of [['foundry', 6], ['reactor', 8], ['temple', 6], ['district', 6], ['spire', 0]] as const) {
      expect(MAPS[id].pickups.filter((p) => slopeAt(MAPS[id], p.pos) !== null).map((p) => p.kind), id).toEqual(Array(n).fill('armorShard'));
    }
  });
});

describe('proto and registry', () => {
  it('proto stays under 10k triangles with valid geometry', () => {
    const geos = buildMapGeometry(MAPS.proto);
    expect(countTriangles(geos)).toBeLessThan(10000);
    for (const g of geos.values()) checkNormalsAndWinding(g);
  });

  it('registry has all map ids with their own theme; arenas are real maps (not proto clones)', () => {
    for (const id of MAP_IDS) {
      expect(MAPS[id].id).toBe(id);
      expect(MAPS[id].spawns.length).toBeGreaterThanOrEqual(MAPS[id].course === undefined ? 4 : 1); // a course has one climber
    }
    for (const id of ['foundry', 'reactor', 'spire', 'temple', 'district', 'archive', 'caravan', 'caldera', 'meridian', 'canyon', 'academy', 'highline'] as const) {
      expect(MAPS[id].prims).not.toBe(MAPS.proto.prims);
      expect(MAPS[id].theme).toBe(id);
    }
    expect(MAPS.reactor.theme).toBe('reactor');
    expect(MAPS.proto.theme).toBe('grey');
    expect(MAPS.proto.dummySpots?.length).toBe(2);
  });

  it('every proto prim lies inside bounds and killY is below', () => {
    const { min, max } = MAPS.proto.bounds;
    expect(MAPS.proto.killY).toBeLessThan(min[1]);
    for (const p of MAPS.proto.prims) {
      if (p.kind === 'cylinder') {
        expect(p.base[0] - p.radius).toBeGreaterThanOrEqual(min[0]);
        expect(p.base[1] + p.height).toBeLessThanOrEqual(max[1]);
      } else if (p.kind !== 'obb' && p.kind !== 'prism') {
        for (let i = 0; i < 3; i++) {
          expect(p.min[i]).toBeGreaterThanOrEqual(min[i]);
          expect(p.max[i]).toBeLessThanOrEqual(max[i]);
        }
      }
    }
  });
});

describe('helpers', () => {
  it('platform: top at topY, extends thickness downward', () => {
    const p = platform(10, 20, 6, 4, 3, 2, 'floor');
    expect(p.min).toEqual([7, 1, 18]);
    expect(p.max).toEqual([13, 3, 22]);
  });

  it('rotate180 maps points, flips ramp direction and adds 180 deg to obb', () => {
    const [r, o, c] = rotate180([ramp([1, 0, 2], [3, 1, 4], '+x', 'floor'), obb([2, 1, 3], [1, 1, 1], 10, 'metal'), cylinder([2, 0, 3], 1, 2, 'dark')]);
    expect(r).toMatchObject({ min: [-3, 0, -4], max: [-1, 1, -2], up: '-x' });
    expect(o).toMatchObject({ center: [-2, 1, -3], yawDeg: 190 });
    expect(c).toMatchObject({ base: [-2, 0, -3] });
  });

  it('mirrorX mirrors across x = cx and only flips x ramps', () => {
    const [r, r2] = mirrorX([ramp([1, 0, 2], [3, 1, 4], '+x', 'floor'), ramp([1, 0, 2], [3, 1, 4], '+z', 'floor')], 0);
    expect(r).toMatchObject({ min: [-3, 0, 2], max: [-1, 1, 4], up: '-x' });
    expect(r2).toMatchObject({ up: '+z' });
  });

  it('ring8 places 8 items on the circle', () => {
    const items = ring8(0, 0, 5, (x, z) => cylinder([x, 0, z], 0.2, 1, 'dark'));
    expect(items).toHaveLength(8);
    for (const p of items) {
      if (p.kind === 'cylinder') expect(Math.hypot(p.base[0], p.base[2])).toBeCloseTo(5, 6);
    }
  });
});
