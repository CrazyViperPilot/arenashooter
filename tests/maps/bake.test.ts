import { describe, expect, it } from 'vitest';
import { Vector3, type BufferGeometry } from 'three';
import { bakeMapColors } from '../../src/maps/builders/bake';
import { buildMapGeometry, buildSolidWorld, countTriangles } from '../../src/maps/builders/geometry';
import { box, cylinder } from '../../src/maps/helpers';
import type { MapDef, MatSlot } from '../../src/maps/MapDef';
import { MAPS } from '../../src/maps/registry';

const ARENAS = ['foundry', 'reactor', 'spire', 'temple', 'district', 'archive', 'caravan', 'caldera', 'meridian', 'canyon', 'academy'] as const;

function colors(geos: Map<MatSlot, BufferGeometry>): Map<MatSlot, Float32Array> {
  const out = new Map<MatSlot, Float32Array>();
  for (const [slot, g] of geos) out.set(slot, (g.getAttribute('color').array as Float32Array).slice());
  return out;
}

function tinyMap(prims: MapDef['prims'], lights: MapDef['lights'] = []): MapDef {
  return { ...MAPS.proto, prims, lights, pickups: [] };
}

function bakeArena(id: (typeof ARENAS)[number]): { geos: Map<MatSlot, BufferGeometry>; stats: ReturnType<typeof bakeMapColors> } {
  const map = MAPS[id];
  const world = buildSolidWorld(map);
  const geos = buildMapGeometry(map, { cell: 1, cull: true, world });
  return { geos, stats: bakeMapColors(map, geos, world) };
}

describe('vertex bake', () => {
  it.each(ARENAS)('is deterministic: two bakes of %s give identical colours', (id) => {
    const a = bakeArena(id);
    const b = bakeArena(id);
    const ca = colors(a.geos);
    const cb = colors(b.geos);
    for (const [slot, arr] of ca) expect(cb.get(slot)).toEqual(arr);
  });

  it('AO and colours stay inside the budgeted range, no NaN', () => {
    for (const id of ARENAS) {
      const { geos, stats } = bakeArena(id);
      expect(stats.aoMin).toBeGreaterThanOrEqual(0.3);
      expect(stats.aoMin).toBeLessThan(0.95); // corners really are darkened
      expect(stats.aoMax).toBeLessThanOrEqual(1);
      expect(stats.aoMax).toBeGreaterThan(0.95); // open surfaces stay bright
      expect(stats.colorMax).toBeLessThanOrEqual(2.5);
      expect(stats.colorMax).toBeGreaterThan(1.05); // local lights lift some vertices above 1
      // Every value is checked, with one assertion per slot: 1.9 million values times three `expect` calls took 30 s on CI.
      for (const [slot, g] of geos) {
        const outside = (g.getAttribute('color').array as Float32Array).filter((v) => !(Number.isFinite(v) && v >= 0.3 && v <= 2.5));
        expect([...outside.slice(0, 5)], `${id} ${slot}`).toEqual([]);
      }
    }
  }, 30_000); // CI runners bake 4 arenas in ~8 s

  it('traces coincident vertices once, also across material slots, with identical colours', () => {
    const map = tinyMap([box([-6, -1, -6], [6, 0, 6], 'floor'), box([-6, 0, -6], [-5, 3, 6], 'floor')], [{ pos: [3, 2, 0], color: 0xff8000, intensity: 1, range: 6 }]);
    const world = buildSolidWorld(map);
    const build = (): BufferGeometry => buildMapGeometry(map, { cell: 1, cull: true, world }).get('floor') as BufferGeometry;
    const single = new Map<MatSlot, BufferGeometry>([['floor', build()]]);
    const twice = new Map<MatSlot, BufferGeometry>([['floor', build()], ['wall', build()]]);
    const a = bakeMapColors(map, single, world);
    const b = bakeMapColors(map, twice, world);
    expect(b.vertices).toBe(a.vertices * 2);
    expect(b.rays).toBe(a.rays);
    const reference = single.get('floor')!.getAttribute('color').array;
    expect(twice.get('floor')!.getAttribute('color').array).toEqual(reference);
    expect(twice.get('wall')!.getAttribute('color').array).toEqual(reference);
  });

  it('preserves authored intensity on unlit slots through compaction and baking', () => {
    const map = MAPS.foundry;
    const world = buildSolidWorld(map);
    const geos = buildMapGeometry(map, { cell: 1, cull: true, world });
    const original = colors(geos);
    const trim = original.get('trim')!;
    expect(trim.includes(1)).toBe(true);
    expect(trim.some(v => v < 0.5)).toBe(true);
    expect(trim.includes(2.5)).toBe(true);
    bakeMapColors(map, geos, world);
    for (const slot of ['trim', 'accent'] as const) {
      expect(geos.get(slot)!.getAttribute('color').array).toEqual(original.get(slot));
    }
  });

  it('keeps coincident vertices finite and compresses intense overlapping sources', () => {
    const map = tinyMap([box([-2, -1, -2], [2, 0, 2], 'floor')], [
      { pos: [0, 0, 0], color: 0xffffff, intensity: 1, range: 4 },
      { pos: [0, 1, 0], color: 0xff8000, intensity: 50, range: 5 },
    ]);
    const world = buildSolidWorld(map);
    const geos = buildMapGeometry(map, { cell: 1, world });
    const { colorMax } = bakeMapColors(map, geos, world);
    expect(colorMax).toBeGreaterThan(2);
    expect(colorMax).toBeLessThan(2.5);
    expect(geos.get('floor')!.getAttribute('color').array.every(Number.isFinite)).toBe(true);
  });

  it('a floor corner is darker than the open floor; a lit vertex is brighter than an unlit one', () => {
    const map = tinyMap([box([-6, -1, -6], [6, 0, 6], 'floor'), box([-6, 0, -6], [-5, 3, 6], 'wall')], [{ pos: [3, 2, 0], color: 0xffffff, intensity: 1, range: 6 }]);
    const world = buildSolidWorld(map);
    const geos = buildMapGeometry(map, { cell: 1, cull: true, world });
    bakeMapColors(map, geos, world);
    const g = geos.get('floor') as BufferGeometry;
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    const col = g.getAttribute('color');
    const at = (x: number, z: number): number => {
      for (let i = 0; i < pos.count; i++) {
        if (nor.getY(i) > 0.9 && Math.abs(pos.getX(i) - x) < 1e-3 && Math.abs(pos.getZ(i) - z) < 1e-3) return col.getX(i);
      }
      throw new Error(`no vertex at ${x},${z}`);
    };
    expect(at(-4, 0)).toBeLessThan(at(-1, 5)); // next to the wall (AO) vs open floor, both unlit
    expect(at(3, 0)).toBeGreaterThan(at(-1, 5)); // under the light
    expect(at(3, 0)).toBeGreaterThan(1);
  });

  it('keeps fixture samples outside the opaque geometry that blocks them', () => {
    const half = new Vector3(0.01, 0.01, 0.01);
    for (const id of ARENAS) {
      const map = MAPS[id];
      const world = buildSolidWorld(map);
      const buried = map.lights.filter(light => world.testBox(new Vector3(...light.pos), half));
      expect(buried, id).toEqual([]);
    }
  });

  it('light is blocked by geometry (shadow ray)', () => {
    const lit = tinyMap([box([-6, -1, -6], [6, 0, 6], 'floor')], [{ pos: [0, 3, 0], color: 0xffffff, intensity: 1, range: 8 }]);
    const shadowed = tinyMap([box([-6, -1, -6], [6, 0, 6], 'floor'), box([-2, 1.5, -2], [2, 2, 2], 'metal')], lit.lights);
    const sample = (m: MapDef): number => {
      const world = buildSolidWorld(m);
      const geos = buildMapGeometry(m, { cell: 1, cull: true, world });
      bakeMapColors(m, geos, world, { canopyRange: 0 });
      const g = geos.get('floor') as BufferGeometry;
      const pos = g.getAttribute('position');
      const nor = g.getAttribute('normal');
      for (let i = 0; i < pos.count; i++) if (nor.getY(i) > 0.9 && pos.getX(i) === 0 && pos.getZ(i) === 0) return g.getAttribute('color').getX(i);
      throw new Error('no vertex');
    };
    expect(sample(lit)).toBeGreaterThan(sample(shadowed));
  });
});

describe('arena geometry budgets (balanced preset: culling + 1 m cells + bake)', () => {
  for (const id of ARENAS) {
    it(`${id}: ≤ 60k triangles, ≤ 10 static draw calls, bake ≤ 800 ms`, () => {
      const { geos, stats } = bakeArena(id);
      expect(countTriangles(geos)).toBeLessThanOrEqual(60000);
      expect(geos.size).toBeLessThanOrEqual(10);
      expect(stats.ms).toBeLessThanOrEqual(800);
    });
  }
});

describe('hidden-face culling', () => {
  // One test per arena: together the eleven arenas would take nearly the whole time limit of a single test.
  it.each([...ARENAS])('drops buried faces but keeps every visible top surface: %s', (id) => {
    const map = MAPS[id];
    const world = buildSolidWorld(map);
    const full = buildMapGeometry(map, { cell: 1 });
    const culled = buildMapGeometry(map, { cell: 1, cull: true, world });
    expect(countTriangles(culled)).toBeLessThan(countTriangles(full));
    // Top-down height map of all up-facing triangles: culling must not open holes (thin parapets may fall between samples).
    let mismatches = 0;
    const a = heightMap(full);
    const b = heightMap(culled);
    for (let k = 0; k < a.length; k++) if (Math.abs((a[k] as number) - (b[k] as number)) > 0.05) mismatches++;
    expect(mismatches).toBeLessThanOrEqual(id === 'spire' ? 150 : 0);
  });

  it('a standing cylinder keeps its side faces and loses only the floor under it', () => {
    const map = tinyMap([box([-4, -1, -4], [4, 0, 4], 'floor'), cylinder([0, 0, 0], 2, 3, 'metal', { sides: 16 })]);
    const world = buildSolidWorld(map);
    const culled = buildMapGeometry(map, { cell: 1, cull: true, world });
    const full = buildMapGeometry(map, { cell: 1 });
    const metalCulled = culled.get('metal') as BufferGeometry;
    const metalFull = full.get('metal') as BufferGeometry;
    // Bottom cap is buried in the floor (16 triangles); the sides and the top cap remain.
    expect((metalFull.index?.count ?? 0) / 3 - (metalCulled.index?.count ?? 0) / 3).toBe(16);
    const floorCulled = culled.get('floor') as BufferGeometry;
    const floorFull = full.get('floor') as BufferGeometry;
    expect(floorCulled.index?.count ?? 0).toBeLessThan(floorFull.index?.count ?? 0);
  });

  it('compacts vertices: every vertex is referenced', () => {
    const map = MAPS.foundry;
    const geos = buildMapGeometry(map, { cell: 1, cull: true });
    for (const g of geos.values()) {
      const used = new Uint8Array(g.getAttribute('position').count);
      for (const i of (g.index as NonNullable<BufferGeometry['index']>).array) used[i as number] = 1;
      expect(used.every((v) => v === 1)).toBe(true);
    }
  });
});

const RES = 0.25;
const N = 192;
const O = -24;
/** Max height of any up-facing surface per 25 cm column (-99 = none). */
function heightMap(geos: Map<MatSlot, BufferGeometry>): Float32Array {
  const h = new Float32Array(N * N).fill(-99);
  for (const g of geos.values()) {
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    const idx = g.index as NonNullable<BufferGeometry['index']>;
    for (let t = 0; t < idx.count; t += 3) {
      const i0 = idx.getX(t), i1 = idx.getX(t + 1), i2 = idx.getX(t + 2);
      if (nor.getY(i0) < 0.5) continue;
      const ax = pos.getX(i0), ay = pos.getY(i0), az = pos.getZ(i0);
      const bx = pos.getX(i1), by = pos.getY(i1), bz = pos.getZ(i1);
      const cx = pos.getX(i2), cy = pos.getY(i2), cz = pos.getZ(i2);
      const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(den) < 1e-9) continue;
      const gx0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - O) / RES));
      const gx1 = Math.min(N - 1, Math.floor((Math.max(ax, bx, cx) - O) / RES));
      const gz0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - O) / RES));
      const gz1 = Math.min(N - 1, Math.floor((Math.max(az, bz, cz) - O) / RES));
      for (let gz = gz0; gz <= gz1; gz++) {
        for (let gx = gx0; gx <= gx1; gx++) {
          const x = O + (gx + 0.5) * RES;
          const z = O + (gz + 0.5) * RES;
          const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / den;
          const l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / den;
          const l3 = 1 - l1 - l2;
          if (l1 < -0.01 || l2 < -0.01 || l3 < -0.01) continue;
          const y = l1 * ay + l2 * by + l3 * cy;
          const k = gz * N + gx;
          if (y > (h[k] as number)) h[k] = y;
        }
      }
    }
  }
  return h;
}
