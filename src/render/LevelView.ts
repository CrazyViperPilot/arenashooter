// Builds / disposes the arena meshes from a MapDef (ARCHITECTURE §9.1). One static Mesh per MatSlot.
import { Group, Mesh } from 'three';
import type { BufferGeometry } from 'three';
import { buildMapGeometry } from '../maps/builders/geometry';
import type { MapDef, MatSlot } from '../maps/MapDef';
import { getLevelMaterials } from './materials';
import type { Quality } from './materials';

export class LevelView {
  readonly group = new Group();
  readonly meshes: Mesh[] = [];
  private geometries: BufferGeometry[] = [];

  constructor(readonly map: MapDef, quality: Quality = 'balanced') {
    this.group.name = `level:${map.id}`;
    this.group.matrixAutoUpdate = false;
    const materials = getLevelMaterials(map.theme, quality);
    const geos = buildMapGeometry(map);
    for (const [slot, geo] of geos as Map<MatSlot, BufferGeometry>) {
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
