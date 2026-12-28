// Everything that is seen of CONDOR CANYON: the surfaces of the `bare` prims and the decoration, assembled from the builders of the rock,
// the far canyon, the river and the works of people. Visible faces only: colliders, navigation, spawns and sight lines come from `canyon.ts`.
import type { CollisionWorld } from '../../sim/collision/CollisionWorld';
import { SUN } from '../canyon';
import type { MapDef } from '../MapDef';
import { river } from './canyonRiver';
import { rock } from './canyonRock';
import { vista } from './canyonVista';
import { works } from './canyonWorks';
import { scale, Skin, unit } from './caravanSkin';
import type { Face, Point } from './steelwork';

export function canyonDetails(map: MapDef, emit: Face, fine: boolean, solid: CollisionWorld, cull: boolean): void {
  const skin = new Skin(emit, fine, solid, cull, unit(scale([...SUN] as Point, -1)));
  rock(skin, map);
  river(skin);
  vista(skin);
  works(skin, map);
}
