// Everything that is seen of SPELLWICK HALL beyond its plain walls and floors: great hall, wings, castle, candles, railings and pads.
// Visible faces only: colliders, navigation, spawns and sight lines come from `academy.ts`.
import { PILLARS, RAILS, SCONCES } from '../academy';
import type { MapDef } from '../MapDef';
import { slopeAt } from '../slope';
import { castle } from './academyCastle';
import { hall } from './academyHall';
import { cauldron, halves, landing, moonDial, pedestal, pillar, rail, sconce } from './academyParts';
import { wings } from './academyWings';
import { Frame, type Face } from './steelwork';
import { place } from './templeParts';

export function academyDetails(map: MapDef, emit: Face, fine: boolean): void {
  const f = new Frame(emit, [0, 0, 0], 0, fine);
  hall(f);
  wings(f);
  castle(f);
  halves(f, (g) => {
    for (const [x, z, y0, y1] of PILLARS) pillar(g, x, z, 0.5, y0, y1);
    for (const [a, b] of RAILS) rail(g, a, b);
    for (const { at: [x, y, z], turn } of SCONCES) sconce(place(g, x, y, z, turn), 0, 0);
  });
  for (const pad of map.jumpPads) {
    const g = place(f, ...pad.pos), yaw = Math.atan2(pad.pos[0] - pad.target[0], pad.pos[2] - pad.target[2]);
    if (pad.pos[1] < -1) cauldron(g, pad.radius);
    else moonDial(g, pad.radius, yaw);
    landing(place(f, ...pad.target), yaw + Math.PI / 2);
  }
  for (const spot of map.pickups) if (slopeAt(map, spot.pos) === null) pedestal(place(f, ...spot.pos));
}
