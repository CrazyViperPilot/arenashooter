// Everything that is seen of the LAST CARAVAN: the surfaces of the `bare` prims and the decoration, assembled from the canyon, wreck
// and trading post builders. Visible faces only: colliders, navigation, spawns and sight lines come from `caravan.ts` alone.
import type { CollisionWorld } from '../../sim/collision/CollisionWorld';
import type { MapDef } from '../MapDef';
import { canyon } from './caravanRock';
import { tradingPost } from './caravanPost';
import { Skin } from './caravanSkin';
import { wreck } from './caravanWreck';
import type { Face } from './steelwork';

export function caravanDetails(map: MapDef, emit: Face, fine: boolean, solid: CollisionWorld, cull: boolean): void {
  const skin = new Skin(emit, fine, solid, cull);
  canyon(skin);
  wreck(skin);
  tradingPost(skin, map);
}
