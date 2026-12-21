// Builds / disposes the arena meshes from a MapDef (ARCHITECTURE §9.1). One static Mesh per MatSlot.
// Geometry pipeline: hidden-face culling → ≤ 1 m cells (2 m in the performance preset) → vertex AO + light bake.
import { Group, Mesh } from 'three';
import type { BufferGeometry } from 'three';
import { bakeMapColors } from '../maps/builders/bake';
import type { BakeStats } from '../maps/builders/bake';
import { buildMapGeometry, buildSolidWorld } from '../maps/builders/geometry';
import type { MapDef, MatSlot } from '../maps/MapDef';
import { setEnvironmentQuality } from './environment';
import { getLevelMaterials } from './materials';
import type { Quality } from './materials';

/** Face cell size per quality preset: finer cells give the baked vertex lighting resolution. */
export const BAKE_CELL: Readonly<Record<Quality, number>> = { performance: 2, balanced: 1, quality: 1 };

export class LevelView {
  readonly group = new Group();
  readonly meshes: Mesh[] = [];
  /** Bake statistics of this build (ms, vertices, rays, AO range). */
  readonly bake: BakeStats;
  private geometries: BufferGeometry[] = [];

  constructor(readonly map: MapDef, quality: Quality = 'balanced') {
    this.group.name = `level:${map.id}`;
    this.group.matrixAutoUpdate = false;
    setEnvironmentQuality(quality);
    const materials = getLevelMaterials(map.theme, quality);
    const world = buildSolidWorld(map);
    const geos = buildMapGeometry(map, { cell: BAKE_CELL[quality], cull: true, world });
    // The bake also runs in the performance preset (CPU only at load; the Lambert shader cost is the same either way).
    this.bake = bakeMapColors(map, geos, world);
    for (const [slot, geo] of geos as Map<MatSlot, BufferGeometry>) {
      // Unlit glow slots never read normals; without them the trim shares its program with the viewmodel glow (T5.1).
      if (slot === 'trim' || slot === 'pad' || slot === 'accent') geo.deleteAttribute('normal');
      const mesh = new Mesh(geo, materials[slot]);
      mesh.name = `level:${map.id}:${slot}`;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.group.add(mesh);
      this.meshes.push(mesh);
      this.geometries.push(geo);
    }
    this.group.updateMatrix();
    this.group.updateMatrixWorld(true);
  }

  /** Total triangles across all level meshes. */
  get triangleCount(): number {
    let t = 0;
    for (const g of this.geometries) t += (g.index?.count ?? 0) / 3;
    return t;
  }

  /** Removes the meshes and frees geometries. Shared materials/textures are kept (see materials.ts). */
  dispose(): void {
    this.group.removeFromParent();
    this.group.clear();
    for (const g of this.geometries) g.dispose();
    this.geometries = [];
    this.meshes.length = 0;
  }
}
