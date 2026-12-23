// Decoration of the RAIN DISTRICT, assembled from the street, room and roof builders. Visible faces only: colliders,
// navigation, spawns and sight lines come from `district.ts` alone.
import { ROOF_Y, ROOM_Y } from '../district';
import type { MapDef } from '../MapDef';
import { slopeAt } from '../slope';
import { alleyProps, alleys, fronts, road, stall, streetLights, underpass, van } from './districtStreets';
import { billboards, drops, fish, monorail, neighbours, pad, roof, roofCables } from './districtRoofs';
import { flightGuard, guard } from './districtParts';
import { room } from './districtRooms';
import { Frame, type Face, type Point } from './steelwork';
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

/**
 * Brightness range of the two unlit slots, relative to the palette values (steelwork.ts): vertex colours stay within 0.3-2.5
 * like in every arena, so tubes and lamps use `trim` and dark windows, screens and water the otherwise unused `pad` slot
 * with a dim, bluish base colour. `THEMES.district` holds the matching base colours.
 */
export const GLOW: Point = [0.44, 0.4, 0.6];
export const DIM: Point = [0.1, 0.11, 0.22];

/**
 * Sorts glowing faces by brightness into the two slots; `pad` faces are dim ones whatever they carry (water, whose streaks
 * must not change slot half way). Too bright colours are scaled down as a whole, so that the hue stays. The fish (above
 * y 12.5) moves in the shader of `trim`.
 */
function splitGlow(emit: Face): Face {
  return (slot, tint, points, tints) => {
    if (slot !== 'trim' && slot !== 'pad') return emit(slot, tint, points, tints);
    const dim = slot === 'pad' || points[0]![1] < 12.5 && (tints ?? [tint]).every((t) => t.every((v, i) => v <= DIM[i]! * 2.5));
    const base = dim ? DIM : GLOW;
    const scale = (t: Point): Point => {
      const over = Math.max(1, ...t.map((v, i) => v / (base[i]! * 2.5)));
      return t.map((v, i) => Math.max(0.3, v / (base[i]! * over))) as Point;
    };
    emit(dim ? 'pad' : 'trim', scale(tint), points, tints?.map(scale));
  };
}

/** Same shape as `addPedestal` (geometry.ts), visible faces only: 54 instead of 124 triangles for each of the many items. */
function pedestal(f: Frame): void {
  const n = 12, ring = (r: number, y: number): Point[] => Array.from({ length: n }, (_, i) => {
    const a = (-i * 2 * Math.PI) / n; // this way round the discs face up
    return [r * Math.cos(a), y, r * Math.sin(a)] as Point;
  });
  const low = ring(0.45, 0), rim = ring(0.45, 0.08);
  for (let i = 0; i < n; i++) f.face('zinc', low[(i + 1) % n]!, rim[(i + 1) % n]!, rim[i]!, low[i]!);
  f.face('zinc', ...rim);
  f.face('tubeWhite', ...ring(0.41, 0.082));
  f.face('pitch', ...ring(0.33, 0.088));
}

export function districtDetails(map: MapDef, emitAll: Face, fine: boolean): void {
  const emit = splitGlow(emitAll);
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
  for (const { pos } of map.pickups) if (slopeAt(map, pos) === null) pedestal(place(world, ...pos));
  for (const p of map.jumpPads) {
    const [x, y, z] = p.pos, [tx, ty, tz] = p.target;
    pad(place(world, x, y, z), place(world, tx, ty, tz), p.radius, Math.atan2(tx - x, tz - z), 1.4);
  }
}
