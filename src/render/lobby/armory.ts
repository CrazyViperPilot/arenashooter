// The five weapons on the rack of the lobby: the models of the game (first-person detail) merged into one lit and one shining
// geometry, so the whole display costs two draw calls.
import { Matrix4, Mesh, Vector3, type BufferGeometry, type Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ALL_WEAPON_IDS, buildViewmodel } from '../viewmodels/weaponModels';
import { rackPart, rackSlot } from './fittings';
import { Part, Workpiece } from './kit';

const SCALE = 1.16;

export interface Armory { lit: BufferGeometry; glow: BufferGeometry; litMaterial: Material; glowMaterial: Material }

export function buildArmory(): Armory {
  const rack = rackPart(new Part(new Workpiece(1))), o = new Vector3(...rack.at(0, 0, 0));
  const axis = (x: number, y: number, z: number): Vector3 => new Vector3(...rack.at(x, y, z)).sub(o);
  // Barrel (model -z) to the left, towards the arena display; the model stays upright.
  const turn = new Matrix4().makeBasis(axis(0, 0, 1).negate(), axis(0, 1, 0), axis(1, 0, 0)).scale(new Vector3(SCALE, SCALE, SCALE));
  const lit: BufferGeometry[] = [], glow: BufferGeometry[] = [];
  let litMaterial: Material | null = null, glowMaterial: Material | null = null;
  ALL_WEAPON_IDS.forEach((id, row) => {
    const { root } = buildViewmodel(id);
    let near = Infinity, far = -Infinity;
    for (const m of root.children) if (m instanceof Mesh) {
      const g = m.geometry as BufferGeometry;
      g.computeBoundingBox();
      near = Math.min(near, g.boundingBox!.min.z + m.position.z);
      far = Math.max(far, g.boundingBox!.max.z + m.position.z);
    }
    const place = turn.clone().setPosition(new Vector3(...rack.at(...rackSlot(row)))).multiply(new Matrix4().makeTranslation(0, 0.02, -(near + far) / 2));
    for (const m of root.children) if (m instanceof Mesh) {
      m.updateMatrix();
      const g = (m.geometry as BufferGeometry).clone().applyMatrix4(place.clone().multiply(m.matrix));
      if (g.getAttribute('normal') === undefined) {
        glow.push(g);
        glowMaterial = m.material as Material;
      } else {
        lit.push(g);
        litMaterial = m.material as Material;
      }
    }
  });
  const a = mergeGeometries(lit), b = mergeGeometries(glow);
  if (a === null || b === null || litMaterial === null || glowMaterial === null) throw new Error('weapon rack: merge failed');
  for (const g of [...lit, ...glow]) g.dispose();
  return { lit: a, glow: b, litMaterial, glowMaterial };
}
