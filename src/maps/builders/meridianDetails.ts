// Everything that is seen of FROST MERIDIAN: the surfaces of the `bare` prims and the decoration, assembled from the builders of snow
// and ice, of the masonry and of the dome. Visible faces only: colliders, navigation, spawns and sight lines come from `meridian.ts`.
import type { CollisionWorld } from '../../sim/collision/CollisionWorld';
import type { MapDef } from '../MapDef';
import { Skin } from './caravanSkin';
import { dome } from './meridianDome';
import { masonry } from './meridianMasonry';
import { winter } from './meridianSnow';
import type { Face } from './steelwork';

export function meridianDetails(map: MapDef, emit: Face, fine: boolean, solid: CollisionWorld, cull: boolean): void {
  const skin = new Skin(emit, fine, solid, cull);
  winter(skin, map);
  masonry(skin, map);
  dome(skin);
}
