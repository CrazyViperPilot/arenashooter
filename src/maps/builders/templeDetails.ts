// Decoration of the GALE TEMPLE, assembled from the room and hall builders. Visible faces only: colliders, navigation,
// spawns and sight lines come from `temple.ts` alone.
import type { JumpPadDef, MapDef } from '../MapDef';
import { Frame, horizontal, radial, type Face, type Point } from './steelwork';
import { arrow, balustrade, column, landing, place, ring, signs, spin } from './templeParts';
import { corridor, flightHall, hall, stairHall, windScreen } from './templeHalls';
import { room } from './templeRooms';

/** Balustrades stand exactly on the invisible clips along the deck edges. */
function balustrades(g: Frame, map: MapDef): void {
  for (const p of map.prims) {
    if (p.kind !== 'box' || p.visible !== false) continue;
    const w = p.max[0] - p.min[0], d = p.max[2] - p.min[2];
    if (Math.abs(p.max[1] - p.min[1] - 1.1) > 1e-6 || Math.abs(Math.min(w, d) - 0.2) > 1e-6) continue; // stair clips
    const x = (p.min[0] + p.max[0]) / 2, z = (p.min[2] + p.max[2]) / 2, l = Math.max(w, d) / 2;
    balustrade(place(g, x, p.min[1], z, w > d ? 0 : 1), -l, l);
  }
}

/** Kerb around the shaft, arrows in the direction of the flight where the floor allows, and the landing field. */
function updraft(g: Frame, pad: JumpPadDef): void {
  const [x, y, z] = pad.pos, [tx, ty, tz] = pad.target;
  const yaw = Math.atan2(tx - x, tz - z);
  const at = place(g, x, y, z);
  // The pad glow is additive: a dark shaft plate keeps it jade on sunlit stone.
  const n = g.fine ? 20 : 12;
  at.face('soot', ...Array.from({ length: n }, (_, i): Point => {
    const a = (i * 2 * Math.PI) / n;
    return [Math.sin(a) * (pad.radius + 0.03), 0.012, Math.cos(a) * (pad.radius + 0.03)];
  }));
  ring(at, 0.014, pad.radius + 0.16, 0.13, 'gilt', n);
  const floor = horizontal(radial(at, yaw + Math.PI), 0); // local +Y along the flight
  if (y === 0) {
    for (let i = 0; i < 3; i++) arrow(floor, 0, pad.radius + 0.75 + i * 0.52, 0.56 - i * 0.08, i === 0 ? 'jadeHot' : 'jade', 0.012, 0.2);
  } else {
    for (const s of signs) floor.panel('jade', s * 0.62, pad.radius + 0.05, 0.013, 0.36, 0.1);
  }
  landing(place(g, tx, ty, tz), Math.PI + (Math.abs(tz - z) >= Math.abs(tx - x) ? (tz > z ? 0 : Math.PI) : tx > x ? Math.PI / 2 : -Math.PI / 2), ty > 8 ? 1.2 : 1.45);
}

export function templeDetails(map: MapDef, emit: Face, fine: boolean): void {
  const world = new Frame(emit, [0, 0, 0], 0, fine);
  for (let k = 0; k < 4; k++) {
    const g = spin(world, k);
    room(g, k);
    corridor(g, k, (k + 1) % 4);
    for (const z of [-3.5, 7.7]) column(g, 19.35, z, 0.4, 4.1);
    for (const z of [-18.8, -14.6]) column(g, 18.8, z, 0.4, 4.1);
    if (k % 2) continue;
    stairHall(g);
    flightHall(g);
    windScreen(g);
  }
  hall(world);
  balustrades(world, map);
  for (const pad of map.jumpPads) updraft(world, pad);
}
