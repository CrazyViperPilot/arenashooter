// Everything that is seen of DEEP CALDERA: the surfaces of the `bare` prims and the decoration, assembled from the rock, lava and station
// builders. Visible faces only: colliders, navigation, spawns and sight lines come from `caldera.ts` alone.
import type { CollisionWorld } from '../../sim/collision/CollisionWorld';
import type { MapDef } from '../MapDef';
import { lava } from './calderaLava';
import { rock } from './calderaRock';
import { station } from './calderaStation';
import { Skin } from './caravanSkin';
import type { Face } from './steelwork';

export function calderaDetails(map: MapDef, emit: Face, fine: boolean, solid: CollisionWorld, cull: boolean): void {
  const skin = new Skin(emit, fine, solid, cull);
  rock(skin);
  lava(skin);
  station(skin, map);
}
