import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MeshBasicMaterial, MeshLambertMaterial, MeshStandardMaterial, NoColorSpace, SRGBColorSpace } from 'three';
import { MAPS } from '../../src/maps/registry';
import { LevelView } from '../../src/render/LevelView';
import { disposeLevelMaterials, getLevelMaterials } from '../../src/render/materials';
import { allTextures, disposeTextures, generateRelief } from '../../src/render/textures';
import { buildPrimGeometry } from '../../src/maps/builders/geometry';
import { cylinder } from '../../src/maps/helpers';

it('uses wrapped negative height derivatives on both axes and packs roughness in alpha', () => {
  const height = new Float32Array(16).fill(0.4);
  height[3] = height[12] = 0.9;
  const a = generateRelief(height, 4);
  expect(a).toEqual(generateRelief(height, 4));
  expect(a[0]).toBeGreaterThan(128);
  expect(a[1]).toBeGreaterThan(128);
  expect(a[3]).toBeGreaterThan(a[15]);
  for (let i = 0; i < a.length; i += 4) {
    const xyz = a.slice(i, i + 3);
    const length = Math.hypot(...Array.from(xyz, v => v / 127.5 - 1));
    expect(Math.abs(1 - length)).toBeLessThan(0.012);
    expect(xyz[2]).toBeGreaterThan(220);
  }
});

it('closes the cylindrical UV seam in both ordinary and wide slots', () => {
  for (const slot of ['dark', 'metal'] as const) {
    const geo = buildPrimGeometry([cylinder([0, 0, 0], 4.5, 2, slot, { sides: 24 })]).get(slot)!;
    const uv = geo.getAttribute('uv');
    // Compaction reorders vertices by first use. Find the two bottom
    // vertices with coincident position and outward normal at angle zero.
    const pos = geo.getAttribute('position');
    const normal = geo.getAttribute('normal');
    const seam: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      if (normal.getX(i) === 1 && pos.getY(i) === 0) seam.push(uv.getX(i));
    }
    expect(seam).toHaveLength(2);
    const turns = Math.abs(seam[1] - seam[0]) * (slot === 'dark' ? 0.5 : 1);
    expect(turns).toBeGreaterThan(0);
    expect(Number.isInteger(turns)).toBe(true);
    geo.dispose();
  }
});

// One test per arena and preset, in this order: level materials live through a round of all arenas, textures through all rounds.
describe('levels of all arenas across presets', () => {
  beforeAll(() => {
    disposeLevelMaterials();
    disposeTextures();
  });
  for (const [round, quality] of (['performance', 'balanced', 'quality', 'performance'] as const).entries()) describe(`round ${round + 1}, ${quality}`, () => {
    it.each([MAPS.foundry, MAPS.reactor, MAPS.spire, MAPS.temple, MAPS.district, MAPS.archive, MAPS.caravan, MAPS.caldera, MAPS.meridian, MAPS.canyon, MAPS.academy])('$name reuses materials and frees its geometry', (map) => {
      const level = new LevelView(map, quality);
      const mats = getLevelMaterials(map.theme, quality);
      expect(mats).toBe(getLevelMaterials(map.theme, quality));
      expect(mats.trim).toBeInstanceOf(MeshBasicMaterial);
      expect(mats.accent.customProgramCacheKey()).toBe(mats.trim.customProgramCacheKey());
      expect(level.meshes.length).toBeLessThanOrEqual(10);
      expect(level.triangleCount).toBeLessThanOrEqual(60000);
      if (quality === 'performance') {
        expect(mats.floor).toBeInstanceOf(MeshLambertMaterial);
        expect((mats.floor as MeshLambertMaterial).normalMap).toBeNull();
      } else {
        const floor = mats.floor as MeshStandardMaterial;
        expect(floor).toBeInstanceOf(MeshStandardMaterial);
        expect(floor.map!.colorSpace).toBe(SRGBColorSpace);
        expect(floor.normalMap!.colorSpace).toBe(NoColorSpace);
        expect(floor.normalMap!.repeat.equals(floor.map!.repeat)).toBe(true);
        expect(floor.normalMap!.generateMipmaps).toBe(true);
        expect(Boolean((mats.metal as MeshStandardMaterial).normalMap)).toBe(quality === 'quality');
      }
      let freed = 0;
      const count = level.meshes.length;
      for (const mesh of level.meshes) mesh.geometry.addEventListener('dispose', () => freed++);
      level.dispose();
      expect(freed).toBe(count);
      expect(level.group.children).toHaveLength(0);
    });
    afterAll(disposeLevelMaterials);
  });
  it('bounds the cumulative level texture payload', () => {
    const textures = allTextures();
    const sources = new Set(textures.map(t => t.source));
    let payload = 0;
    for (const source of sources) payload += source.data.data!.byteLength * 4 / 3;
    expect(payload).toBeGreaterThan(0);
    expect(payload).toBeLessThan(16_000_000); // leave 32 MB for PMREM, UI, bots and effects
    let released = 0;
    for (const texture of textures) texture.addEventListener('dispose', () => released++);
    disposeTextures();
    expect(released).toBe(textures.length);
    expect(allTextures()).toHaveLength(0);
  });
});
