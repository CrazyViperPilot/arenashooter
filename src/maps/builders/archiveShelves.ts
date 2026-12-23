// Shelf rows of the SUNKEN ARCHIVE. Joinery and books stand a hand in front of the block of the collider,
// because the baked light cannot reach into a solid. Every collection has its own cupboard row, its own gable and its own lamp.
import { type Shelf, F_SHORT, HALF_SHELF, PLANKS, SHELVES, TOP_Y, UNDER_FLIGHT } from '../archive';
import { bookcase, CLOTH, hash, ledge, level, mark, medallion, polarFrame, post, PROUD, sheet, wallLamp } from './archiveParts';
import { quarter } from './archiveHall';
import type { Finish, Frame, Point } from './steelwork';
import { place, signs } from './templeParts';

/** The one board that is no book board: 0 map drawers, 1 scrolls, 2 lit alcoves with shells, 3 lattice with star discs. */
function special(f: Frame, id: number, x0: number, x1: number, y0: number, y1: number, seed: number): void {
  const w = x1 - x0, h = y1 - y0, cy = (y0 + y1) / 2;
  if (id === 0) {
    const n = Math.max(1, Math.round(w / 0.95)), rows = 2;
    f.face('oakDeep', [x0, y0, 0.03], [x1, y0, 0.03], [x1, y1, 0.03], [x0, y1, 0.03]);
    for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) {
      const x = x0 + (w * (i + 0.5)) / n, y = y0 + (h * (j + 0.5)) / rows;
      f.panel('oakLight', x, y, 0.09, w / n - 0.06, h / rows - 0.05);
      f.panel('brassHot', x, y, 0.096, 0.2, 0.05);
    }
  } else if (id === 1) {
    const r = h / 4.4, n = Math.floor(w / (f.fine ? 0.3 : 0.6)), sides = f.fine ? 6 : 5;
    for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) {
      if (hash(seed, i, j) < 0.16) continue;
      const x = x0 + (w * (i + 0.28 + 0.44 * j)) / n, y = y0 + r * (1.05 + 1.8 * j);
      const disc = (q: number, z: number): Point[] => Array.from({ length: sides }, (_, k): Point => [x + q * Math.cos((k * 2 * Math.PI) / sides), y + q * Math.sin((k * 2 * Math.PI) / sides), z]);
      f.face(hash(seed, i, j, 2) < 0.24 ? 'clothOchre' : 'vellum', ...disc(r, 0.06));
      if (f.fine) f.face('clothGreen', ...disc(r * 0.4, 0.066).filter((_, k) => k % 2 === 0));
    }
  } else if (id === 2) {
    const n = Math.max(1, Math.round(w / 0.85));
    f.face('lampDim', [x0, y0, 0.004], [x1, y0, 0.004], [x1, y1, 0.004], [x0, y1, 0.004]);
    for (let i = 0; i < n; i++) {
      const x = x0 + (w * (i + 0.5)) / n, k = w / n / 2, r = h * 0.34;
      for (const s of signs) { // shoulders of a round alcove
        const p: Point[] = [[x + s * k, y1, 0.085], [x + s * k, y0, 0.085], [x + s * (k - 0.07), y0, 0.085], [x + s * (k - 0.07), y1 - h * 0.42, 0.085], [x + s * (k - 0.16), y1 - 0.07, 0.085], [x, y1 - 0.03, 0.085], [x, y1, 0.085]];
        f.face('oakLight', ...(s > 0 ? p.reverse() : p));
      }
      if (hash(seed, i) < 0.5) mark(f, 2, x, y0 + r * 1.05, 0.03, r, 'clothWine');
      else f.plate('brassWork', [[x - 0.07, y0], [x + 0.07, y0], [x + 0.13, y0 + h * 0.3], [x + 0.05, y0 + h * 0.52], [x + 0.06, y0 + h * 0.64], [x - 0.06, y0 + h * 0.64], [x - 0.05, y0 + h * 0.52], [x - 0.13, y0 + h * 0.3]], 0.03, 0.03);
    }
  } else {
    const n = Math.max(1, Math.round(w / 0.62));
    for (let i = 0; i < n; i++) {
      const a = x0 + (w * i) / n, b = x0 + (w * (i + 1)) / n, x = (a + b) / 2;
      f.beam('oakLight', a, y0, b, y1, 0.07, 0.05, 0);
      f.beam('oakLight', a, y1, b, y0, 0.074, 0.05, 0);
      if (!f.fine && i % 2) continue;
      const sides = 6, r = h * 0.16, up = hash(seed, i) < 0.5 ? 0.26 : -0.26;
      f.face(hash(seed, i, 2) < 0.4 ? 'enamelBlue' : 'brassHot', ...Array.from({ length: sides }, (_, k): Point => [x + r * Math.cos((k * Math.PI) / 3), cy + up * h + r * Math.sin((k * Math.PI) / 3), 0.085]));
    }
  }
}

function longSide(f: Frame, id: number, l: number, h: number, seed: number): void {
  const x0 = -l + 0.13, x1 = l - 0.13, y0 = 0.26, y1 = h - 0.3, rows = Math.round((y1 - y0) / 0.47), step = (y1 - y0) / rows;
  const base = place(f, 0, 0, PROUD - 0.03), face = place(f, 0, 0, PROUD);
  sheet(base, 'oakDeep', -l, l, 0, y0, 0, 2);
  ledge(f, 'oakLight', -l, l, y0 - 0.05, 0.05, PROUD + 0.02, false, 9);
  f.face('shadow', [x0, y0, 0.002], [x1, y0, 0.002], [x1, y1, 0.002], [x0, y1, 0.002]);
  // Cupboard row: drawers low, scrolls and lattice at eye level, alcoves above it.
  const [k, size] = ([[0, 2], [3, 1], [3, 1], [2, 1]] as const)[id]!;
  if (k > 0) bookcase(f, id, x0, x1, y0, y0 + k * step, k, seed);
  special(f, id, x0, x1, y0 + k * step + 0.05, y0 + (k + size) * step, seed);
  f.face('oakLight', [x0, y0 + k * step, 0.086], [x1, y0 + k * step, 0.086], [x1, y0 + k * step + 0.05, 0.086], [x0, y0 + k * step + 0.05, 0.086]);
  if (k + size < rows) bookcase(f, id, x0, x1, y0 + (k + size) * step, y1, rows - k - size, seed + 7);
  for (const s of signs) { // end posts with their inner cheeks
    const a = s > 0 ? x1 : -l, b = s > 0 ? l : x0;
    sheet(face, 'oakLight', a, b, y0, y1, 0, 2.6);
    const e = s > 0 ? x1 : x0, cheek: Point[] = [[e, y0, 0.004], [e, y0, PROUD], [e, y1, PROUD], [e, y1, 0.004]];
    f.face('oakDeep', ...(s < 0 ? cheek.reverse() : cheek));
  }
  sheet(face, 'oak', -l, l, y1, h, 0, 2);
  face.face('oakDeep', [-l, y1, -PROUD], [l, y1, -PROUD], [l, y1, 0], [-l, y1, 0]);
  face.panel('brassHot', 0, h - 0.055, 0.006, 2 * l, 0.05);
  face.panel('brassWork', 0, y1 + 0.03, 0.006, 2 * l, 0.03);
}

/** Short end: panelled oak, sign of the collection, its lamp above. `lit` ends face the open floor. */
function shortEnd(f: Frame, id: number, h: number, lit: boolean, gable: boolean, lamp = true): void {
  const w = HALF_SHELF + PROUD;
  sheet(f, 'oak', -w, w, 0, h, 0, 1.7);
  if (f.fine) for (const s of signs) post(f, 'oakLight', s * (w - 0.09), 0, h - 0.3, 0.18, 0.035, 0, 9);
  ledge(f, 'oakLight', -w, w, h - 0.3, 0.3, 0.04, true, 9);
  f.panel('brassHot', 0, h - 0.055, 0.046, 2 * w, 0.05);
  ledge(f, 'oakDeep', -w, w, 0, 0.26, 0.04, false, 9);
  if (f.fine) f.panel('oakDeep', 0, 0.78, 0.012, 0.86, 0.72, 0.1);
  if (!lit) { f.panel('oakDeep', 0, 1.85, 0.012, 0.86, 1.1, 0.1); return; }
  medallion(f, id, 0, 1.68, 0.36);
  if (lamp) wallLamp(f, id, 0, h - 0.62, 0.32, 1.05);
  if (!gable) return;
  // Crest over the end of the tall rows: a round one for the tides, a pointed one for the heavens.
  const top: [number, number][] = id === 1
    ? Array.from({ length: 7 }, (_, i): [number, number] => [w * Math.cos((i * Math.PI) / 6), h + 0.42 * Math.sin((i * Math.PI) / 6)])
    : [[w, h], [0.16, h + 0.34], [0, h + 0.62], [-0.16, h + 0.34], [-w, h]];
  f.plate('oak', top, -0.08, 0.04, true);
  mark(f, id, 0, h + 0.16, 0.046, 0.13, 'brassHot');
}

function shelf(f: Frame, s: Shelf): void {
  const id = quarter(s.angle), r = (s.r0 + s.r1) / 2, l = (s.r1 - s.r0) / 2, seed = Math.round(s.angle * 2 + s.r0 * 10);
  longSide(polarFrame(f, s.angle, r, HALF_SHELF, 0, 'cw'), id, l, s.h, seed);
  longSide(polarFrame(f, s.angle, r, -HALF_SHELF, 0, 'ccw'), id, l, s.h, seed + 3);
  shortEnd(polarFrame(f, s.angle, s.r0, 0, 0, 'in'), id, s.h, true, s.h > TOP_Y, !UNDER_FLIGHT.includes(s.angle));
  if (s.r1 < 21) shortEnd(polarFrame(f, s.angle, s.r1, 0, 0, 'out'), id, s.h, s.r1 < 17, s.h > TOP_Y);
  const top = polarFrame(f, s.angle, 0, 0, 0, 'cw');
  level(top, s.top ? 'oakLight' : 'oakDeep', s.r0, s.r1, -HALF_SHELF - PROUD, HALF_SHELF + PROUD, s.h);
  if (!s.top) return;
  // The way over the rows: a runner in the colour of the collection between two brass edges.
  level(top, CLOTH[id]!, s.r0 + 0.25, s.r1 - 0.25, -0.34, 0.34, s.h + 0.01, 1.4);
  for (const t of signs) level(top, 'brassHot', s.r0, s.r1, Math.min(t * 0.76, t * (HALF_SHELF + PROUD)), Math.max(t * 0.76, t * (HALF_SHELF + PROUD)), s.h + 0.008, 4);
}

/** Plank between two rows, seen from all sides. */
function plank(f: Frame, angle: number, r: number, half: number): void {
  const mid = angle + 11.25, k = (11.25 * Math.PI) / 180, span = r * Math.sin(k) - 0.3, c = r * Math.cos(k);
  const g = polarFrame(f, mid, c, 0, TOP_Y, 'cw');
  level(g, 'oakLight', -half, half, -span, span, 0.004);
  level(g, 'oakDeep', -half, half, -span, span, -0.2, undefined, true);
  for (const s of signs) {
    const e = polarFrame(f, mid, c + s * half, 0, TOP_Y, s > 0 ? 'out' : 'in');
    e.face('oak', [-span, -0.2, 0], [span, -0.2, 0], [span, 0.004, 0], [-span, 0.004, 0]);
    e.panel('brassHot', 0, -0.05, 0.008, 2 * span, 0.05);
  }
}

/** Footing of the short flight from the shelf tops to the gallery. East; the north one is its mirror image. */
export function footing(f: Frame): void {
  const { a0, b0, b1 } = F_SHORT, x0 = 12.8, m: Finish = 'oak';
  level(f, 'oakLight', x0, a0, b0, b1, TOP_Y + 0.004);
  level(f, 'oakDeep', x0, a0, b0, b1, TOP_Y - 0.2, undefined, true);
  sheet(place(f, (x0 + a0) / 2, 0, b1), m, -(a0 - x0) / 2, (a0 - x0) / 2, TOP_Y - 0.2, TOP_Y);
  sheet(place(f, (x0 + a0) / 2, 0, b0, 2), m, -(a0 - x0) / 2, (a0 - x0) / 2, TOP_Y - 0.2, TOP_Y);
}

export function shelfRows(f: Frame): void {
  for (const s of SHELVES) shelf(f, s);
  for (const p of PLANKS) plank(f, p.angle, p.r, p.half);
}
