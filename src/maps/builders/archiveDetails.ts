// Everything that is seen of the SUNKEN ARCHIVE: the surfaces of the `bare` prims and the decoration, assembled from the hall, shelf
// and globe builders. Visible faces only: colliders, navigation, spawns and sight lines come from `archive.ts` alone.
import type { MapDef } from '../MapDef';
import { GALLERY, GALLERY_Y } from '../archive';
import { balustrade, dropEdge, pedestal, polarFrame } from './archiveParts';
import { column, dome, floors, landing, outerWall, sea, stairCases, study } from './archiveHall';
import { bridges, flotsam, globe, landingMark, pad, readingTable, upperRails, upperSoffits } from './archiveGlobe';
import { footing, shelfRows } from './archiveShelves';
import { type Face, Frame, type Point } from './steelwork';
import { place, spin } from './templeParts';

/** Balustrades stand exactly on the invisible clips along the deck edges. */
function railings(f: Frame, map: MapDef): void {
  for (const p of map.prims) {
    if (p.visible !== false) continue;
    if (p.kind === 'obb') { // sides of the gallery ring; x of an `in` frame runs with the long side
      if (Math.abs(p.half[1] - 0.55) > 1e-6 || Math.abs(p.half[0] - 0.1) > 1e-6) continue;
      const [x, y, z] = p.center;
      balustrade(polarFrame(place(f, x, y - p.half[1], z), p.yawDeg, 0), -p.half[2], p.half[2]);
    } else if (p.kind === 'box') {
      const w = p.max[0] - p.min[0], d = p.max[2] - p.min[2];
      if (Math.abs(p.max[1] - p.min[1] - 1.1) > 1e-6 || Math.abs(Math.min(w, d) - 0.2) > 1e-6) continue; // windows, dome, flights
      const l = Math.max(w, d) / 2;
      balustrade(place(f, (p.min[0] + p.max[0]) / 2, p.min[1], (p.min[2] + p.max[2]) / 2, w > d ? 0 : 1), -l, l);
    }
  }
}

/** Lamps burn hottest at their lower edge and turn to amber above, instead of being one flat colour. */
const flame = (emit: Face): Face => (slot, tint, points, tints) => {
  if (slot !== 'trim' || tints) return emit(slot, tint, points, tints);
  const ys = points.map((p) => p[1]), low = Math.min(...ys), span = Math.max(...ys) - low;
  if (span < 0.03) return emit(slot, tint, points);
  emit(slot, tint, points, ys.map((y): Point => {
    const t = (y - low) / span;
    return [Math.max(0.3, tint[0] * (1.12 - 0.3 * t)), Math.max(0.3, tint[1] * (1.1 - 0.48 * t)), Math.max(0.3, tint[2] * (1.05 - 0.66 * t))];
  }));
};

export function archiveDetails(map: MapDef, emitAll: Face, fine: boolean): void {
  const emit = flame(emitAll);
  const f = new Frame(emit, [0, 0, 0], 0, fine);
  floors(f);
  for (let a = 0; a < 360; a += 45) {
    outerWall(f, a);
    if (a % 90) study(f, a);
  }
  dome(f);
  shelfRows(f);
  globe(f);
  bridges(f);
  sea(f);
  for (const p of map.prims) if (p.kind === 'cylinder' && p.radius === 0.35) column(f, p.base[0], p.base[2], p.radius, p.height);
  for (let k = 0; k < 4; k += 2) { // one half, then turned by 180 degrees
    const g = spin(f, k);
    landing(g);
    readingTable(g);
    flotsam(g);
    upperRails(g);
    upperSoffits(g);
    footing(g);
    stairCases(g);
    // The north flight is the east one mirrored at the diagonal: (x, z) -> (-z, -x).
    footing(new Frame((m, t, p, v) => g.emit(m, t, p.map(([x, y, z]) => g.at(-z, y, -x)).reverse(), v?.slice().reverse()), [0, 0, 0], 0, fine));
    // Gaps in the balustrade that are meant for dropping.
    dropEdge(place(g, -4.1, GALLERY_Y, -GALLERY), 2.2);
    dropEdge(place(g, GALLERY, GALLERY_Y, 4.1, 3), 2.2);
    dropEdge(polarFrame(g, -45, GALLERY, 3.9, GALLERY_Y), 2.2);
  }
  railings(f, map);
  for (const { pos } of map.pickups) pedestal(place(f, ...pos));
  for (const p of map.jumpPads) {
    const [x, y, z] = p.pos, [tx, ty, tz] = p.target, yaw = Math.atan2(tx - x, tz - z);
    pad(place(f, x, y, z), p.radius, yaw);
    landingMark(place(f, tx, ty, tz), yaw);
  }
}
