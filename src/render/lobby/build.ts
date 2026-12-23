// Lobby geometry (docs/menu-lobby): builds the room, bakes its light with the arenas' own light bake and returns one geometry
// per level material slot. Pure; the browser part is `LobbyView`.
import type { BufferGeometry } from 'three';
import { bakeMapColors } from '../../maps/builders/bake';
import { buildSolidWorld } from '../../maps/builders/geometry';
import type { MapDef, MatSlot } from '../../maps/MapDef';
import { fittingLights, fittingPrims, fittings } from './fittings';
import { GLOW_SLOTS, Part, Workpiece } from './kit';
import { room, roomLights, ROOM, shellPrims } from './room';

/** Light sources and occluders of the lobby in the arenas' format. It is no arena: nothing collides, nobody spawns. */
export const LOBBY_LIGHTING: MapDef = {
  id: 'proto', name: 'Lobby', description: '', theme: 'lobby',
  bounds: { min: [-ROOM.half - 1, -1, -ROOM.half - 1], max: [ROOM.half + 1, ROOM.height + 1, ROOM.half + 1] },
  killY: -10, prims: [...shellPrims(), ...fittingPrims()], spawns: [], pickups: [], jumpPads: [],
  lights: [...roomLights(), ...fittingLights()], recommendedBots: [0, 0],
};

/** `cell`: edge length of the light grid in metres. */
export function buildLobbyGeometry(cell: number): Map<MatSlot, BufferGeometry> {
  const work = new Workpiece(cell), root = new Part(work);
  room(root);
  fittings(root);
  const geos = work.build(), paint = new Map<MatSlot, Float32Array>();
  for (const [slot, g] of geos) {
    if (GLOW_SLOTS.has(slot)) g.deleteAttribute('normal');
    else {
      const c = g.getAttribute('color').array as Float32Array;
      paint.set(slot, c.slice());
      c.fill(1);
    }
  }
  bakeMapColors(LOBBY_LIGHTING, geos, buildSolidWorld(LOBBY_LIGHTING));
  for (const [slot, tint] of paint) {
    const c = geos.get(slot)!.getAttribute('color').array as Float32Array;
    for (let i = 0; i < c.length; i++) c[i]! *= tint[i]!;
  }
  return geos;
}
