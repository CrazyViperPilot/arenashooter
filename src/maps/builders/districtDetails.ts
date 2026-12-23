// Decoration of the RAIN DISTRICT, assembled from the street, room and roof builders. Visible faces only: colliders,
// navigation, spawns and sight lines come from `district.ts` alone.
import { ROOF_Y, ROOM_Y } from '../district';
import type { MapDef } from '../MapDef';
import { alleyProps, alleys, fronts, road, stall, streetLights, underpass, van } from './districtStreets';
import { billboards, drops, fish, monorail, neighbours, pad, roof, roofCables } from './districtRoofs';
import { flightGuard, guard } from './districtParts';
import { room } from './districtRooms';
import { Frame, type Face } from './steelwork';
import { place, spin } from './templeParts';

/** Railings stand exactly on the invisible clips along the deck edges. */
function railings(g: Frame, map: MapDef): void {
  for (const p of map.prims) {
    if (p.kind !== 'box' || p.visible !== false) continue;
    const w = p.max[0] - p.min[0], d = p.max[2] - p.min[2];
    if (Math.abs(p.max[1] - p.min[1] - 1.1) > 1e-6 || Math.abs(Math.min(w, d) - 0.2) > 1e-6) continue; // stair clips, fence
    const x = (p.min[0] + p.max[0]) / 2, z = (p.min[2] + p.max[2]) / 2, l = Math.max(w, d) / 2;
    guard(place(g, x, p.min[1], z, w > d ? 0 : 1), -l, l);
  }
}

export function districtDetails(map: MapDef, emit: Face, fine: boolean): void {
  const world = new Frame(emit, [0, 0, 0], 0, fine);
  for (let k = 0; k < 4; k++) {
    const g = spin(world, k);
    fronts(g, k);
    alleys(g, k);
    road(g, k);
    alleyProps(g, k);
    streetLights(g, k);
    room(g, k);
    roof(g, k);
    billboards(g, k);
    roofCables(g, k);
    drops(g, k);
    // Fire escape: frames with x along the flight (turn 1: local x = -z).
    flightGuard(place(g, 19.25, 0, 0, 1), 6, 0, 12.6, ROOM_Y);
    flightGuard(place(g, 18.75, 0, 0, 1), 6.8, ROOF_Y, 12.6, ROOM_Y);
    if (k % 2) continue;
    van(g, k);
    stall(g, 3.35, 4.4, -8.3, -6.1, k);
    stall(g, -15.2, -12, -4.4, -3.4, k + 1);
    underpass(g);
  }
  monorail(world);
  fish(world);
  neighbours(world);
  railings(world, map);
  for (const p of map.jumpPads) {
    const [x, y, z] = p.pos, [tx, ty, tz] = p.target;
    pad(place(world, x, y, z), place(world, tx, ty, tz), p.radius, Math.atan2(tx - x, tz - z), 1.4);
  }
}
