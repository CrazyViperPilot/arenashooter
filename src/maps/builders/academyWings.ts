// Stair towers, courts, rooms and cellar of SPELLWICK HALL. Written for the east wing; the west wing is its copy, turned by 180 degrees, with
// other pictures, books and colours. Decoration only, see academyDetails.ts.
import { BARREL, CELLAR_Y, CELLAR_Z, CHESTS, CROSSING, FLIGHT, GALLERY_Y, HALL_Y, ROOM_Z, SIDE, TERRACE, TOWER_Y, WALL } from '../academy';
import { carpet } from './academyHall';
import { archHead, banner, halves, lancet, portrait, shaded } from './academyParts';
import { bookcase, hash } from './archiveParts';
import { type Frame, type Finish, type Point } from './steelwork';
import { block, course, place, signs } from './templeParts';

const GLASS: readonly Finish[] = ['glassBlue', 'glassViolet', 'glassAmber', 'glassRose', 'glassGreen'];

/** Round flask, tall phial or cone: a silhouette, lit from the left, with neck and cork. */
function bottle(f: Frame, x: number, y: number, z: number, r: number, tall: number, m: Finish, kind: number): void {
  const h = kind === 0 ? r * 2 : tall * 0.7, w = kind === 1 ? r * 0.75 : r, foot = kind === 2 ? 1 : 0.6, waist = kind === 0 ? 0.5 : kind === 1 ? 0.85 : 0.12, neck = r * 0.32;
  for (const s of signs) {
    const p: Point[] = [[x, y, z], [x + s * w * foot, y, z], [x + s * w, y + h * waist, z], [x + s * neck, y + h, z], [x, y + h, z]];
    shaded(f, m, s > 0 ? p : p.reverse(), s > 0 ? [0.8, 0.7, 0.7, 0.75, 0.9] : [1, 1.2, 1.2, 0.95, 0.85]);
  }
  if (f.fine) f.face('oakDeep', [x - neck, y + h, z], [x + neck, y + h, z], [x + neck, y + h + 0.07, z], [x - neck, y + h + 0.07, z]);
}

/** Shelves full of bottles and jars on a wall. */
function apothecary(f: Frame, x0: number, x1: number, y0: number, rows: number, seed: number): void {
  const h = 0.52, d = 0.2;
  for (let j = 0; j < rows; j++) {
    const y = y0 + j * h;
    f.box('oakLight', (x0 + x1) / 2, y, d / 2, x1 - x0, 0.05, d, false);
    for (let x = x0 + 0.14, i = 0; x < x1 - 0.1; i++) {
      const q = hash(seed, i, j), r = 0.05 + 0.045 * q, tall = 0.16 + 0.2 * hash(seed, j, i, 2), m = hash(seed, i, j, 4) < 0.72 ? GLASS[Math.floor(hash(seed, i, j, 5) * GLASS.length)]! : 'parchment';
      if (f.fine || i % 3 === 0) bottle(f, x, y + 0.025, d - 0.06, r, tall, m, Math.floor(hash(seed, j, i, 7) * 3));
      x += 0.2 + 2 * r * (0.8 + q);
    }
  }
  for (const x of [x0, x1]) block(f, 'oak', x, y0 - 0.06, y0 + rows * h - 0.04, 0.06, d, 0);
}

/** Upright barrel with iron hoops. */
function barrel(f: Frame, x: number, z: number): void {
  const { r, h } = BARREL, p: Point = [x, CELLAR_Y, z];
  f.lathe('y', p, 8, [[0, r - 0.05, 'oak'], [h / 2, r + 0.03, 'oak'], [h, r - 0.05, 'oakDeep'], [h - 0.03, r - 0.08, 'oakDeep'], [h - 0.03, 0]]);
  for (const v of [0.2, h - 0.28]) f.lathe('y', p, 8, [[v, r, 'castIron'], [v + 0.08, r]]);
}

/** Travelling trunk with a slightly domed lid and brass bands. */
function chest(f: Frame, [a, b]: (typeof CHESTS)[number]): void {
  const x = (a[0] + b[0]) / 2, z = (a[2] + b[2]) / 2, w = b[0] - a[0], d = b[2] - a[2], h = b[1] - a[1], e = h * 0.9;
  f.box('oak', x, a[1] + e / 2, z, w, e, d);
  const lid = place(f, x, a[1] + e, z, 1), k = h - e, n = f.fine ? 4 : 2;
  const arc = Array.from({ length: n + 1 }, (_, i): [number, number] => [(d / 2) * Math.cos((Math.PI * i) / n), k * Math.sin((Math.PI * i) / n)]);
  lid.plate('oakLight', arc, -w / 2, w / 2, true);
  for (const s of signs) f.box('brassHot', x + s * w * 0.3, a[1] + e / 2, z, 0.1, e + 0.03, d + 0.06);
  f.box('brassHot', x, a[1] + e - 0.06, z, 0.16, 0.18, d + 0.05, false);
}

/** Flight that hangs free over the shaft: slabs of pale stone, a runner, moonlight below. */
function freeFlight(f: Frame): void {
  const { x: [x0, x1], z: [z0, z1], y: [y0, y1] } = FLIGHT.c, n = 21, dz = (z1 - z0) / n, dy = (y1 - y0) / n, x = (x0 + x1) / 2;
  for (let i = 0; i < n; i++) {
    const z = z0 + dz * (i + 0.5), y = y0 + dy * (i + 0.5) + 0.03;
    f.box('limePale', x, y - 0.19, z, x1 - x0, 0.38, dz - 0.02);
    f.face('carpetNight', [x - 0.75, y + 0.008, z + dz / 2 - 0.02], [x + 0.75, y + 0.008, z + dz / 2 - 0.02], [x + 0.75, y + 0.008, z - dz / 2 + 0.02], [x - 0.75, y + 0.008, z - dz / 2 + 0.02]);
    if (f.fine || i % 3 === 0) f.face('moonDim', [x - 0.5, y - 0.39, z - 0.05], [x + 0.5, y - 0.39, z - 0.05], [x + 0.5, y - 0.39, z + 0.05], [x - 0.5, y - 0.39, z + 0.05]);
  }
}

/** Ivy that climbs a wall from the floor: leaves in a loose fan. */
function ivy(f: Frame, x: number, y: number, h: number, w: number, seed: number): void {
  const n = Math.round(h * w * (f.fine ? 11 : 4));
  for (let i = 0; i < n; i++) {
    const v = hash(seed, i) ** 1.4, u = (hash(seed, i, 2) - 0.5) * w * (1 - 0.6 * v) + 0.25 * Math.sin(v * 7 + seed), s = 0.12 + 0.1 * hash(seed, i, 3), z = 0.03 + (0.08 * ((i * 7) % n)) / n;
    const cx = x + u, cy = y + v * h;
    f.face(i % 3 ? 'ivy' : 'ivyPale', [cx, cy - s, z + 0.03], [cx + s * 0.8, cy, z], [cx, cy + s * 0.7, z + 0.02], [cx - s * 0.8, cy, z]);
  }
}

/** Rack with three brooms. */
function brooms(f: Frame, x: number, y: number): void {
  f.box('oak', x, y + 1.35, 0.06, 1.5, 0.09, 0.12, false);
  for (let i = 0; i < 3; i++) {
    const u = x - 0.45 + i * 0.45;
    f.pipe('oakLight', 'y', [u, y + 1.25, 0.12], 0.022, 1.5, 4);
    f.lathe('y', [u, y + 0.08, 0.12], 5, [[0, 0.11, 'carpetTrim'], [0.32, 0.075, 'carpetTrim'], [0.44, 0.028, 'brassHot'], [0.5, 0.024]]);
  }
}

export function wings(f: Frame): void {
  halves(f, (g, side) => {
    const east = place(g, WALL, 0, 0, 3), inner = place(g, SIDE[1], 0, 0, 1), north = place(g, 0, 0, -WALL), south = place(g, 0, 0, WALL, 2);
    // --- stair tower: pictures climb with the stairs
    ([[-11.4, 3.4, 1.0, 1.3], [-7.6, 5.6, 1.2, 1.5], [-5.4, 6.7, 0.9, 1.1], [-1.4, 7.6, 1.1, 1.4], [0.4, 8.4, 0.9, 1.2], [1.8, 9.6, 1.1, 1.3], [4.7, 10.3, 0.9, 1.1], [-2.4, 2.2, 1.3, 1.7], [-0.6, 1.8, 0.9, 1.2], [1.2, 2.4, 1.2, 1.5], [3.0, 1.7, 1.0, 1.3], [-3.6, -1.6, 1.1, 1.3], [0.2, -1.5, 1.3, 1.0], [6.6, 0.2, 1.0, 1.3], [11, 2.0, 0.8, 1.0]] as const)
      .forEach(([z, y, w, h], i) => portrait(east, i * 5 + side * 2, z, y, w, h));
    for (const y of [-0.62, 3.6]) course(east, 'limePale', -CELLAR_Z, CELLAR_Z, y, 0.16, 0.08);
    freeFlight(g);
    // Undersides and edges of the landings.
    for (const [z0, z1, y] of [[CROSSING[0], CROSSING[1], GALLERY_Y], [TERRACE[0], TERRACE[1], TOWER_Y]] as const) for (const [z, turn] of [[z0, 2], [z1, 0]] as const) {
      const e = place(g, 0, 0, z, turn), s = turn === 2 ? -1 : 1;
      course(e, 'limePale', Math.min(s * SIDE[1], s * WALL), Math.max(s * SIDE[1], s * WALL), y - 0.14, 0.14, 0.05);
    }
    course(place(g, 0, 0, ROOM_Z, 2), 'limePale', -WALL, -SIDE[1], GALLERY_Y - 0.14, 0.14, 0.05);
    carpet(g, 13.8, 20.6, -4.2, -2.8, GALLERY_Y);
    carpet(g, 14, 20.6, 6.7, 8.3, TOWER_Y);
    banner(inner, side * 2, 2.6, 8.6, 11, 1.2);
    // --- court: ivy, brooms, lit windows of the school high up
    ivy(north, 14.7, HALL_Y, 5.4, 1.9, 3 + side);
    ivy(north, 20.2, HALL_Y, 7.4, 1.5, 5 + side);
    ivy(east, -20.3, HALL_Y, 6.4, 1.4, 17 + side);
    ivy(east, -13.2, HALL_Y, 3.6, 1.2, 9 + side);
    brooms(east, -16.8, HALL_Y);
    lancet(north, 17.4, 4.6, 8.4, 1.2, 61 + side);
    lancet(east, -16.8, 5.4, 8.8, 1.1, 65 + side);
    lancet(east, -14.2, 5.4, 8.8, 1.1, 66 + side);
    // --- lower room: a workshop of potions; upper room: books under the sky
    apothecary(south, -20.4, -14.6, 0.7, 5, 71 + side);
    apothecary(east, 13.2, 17.4, 0.7, 5, 75 + side);
    bookcase(south, side * 2, -20.8, -17.6, GALLERY_Y, 7.7, 7, 81 + side);
    bookcase(south, side * 2 + 1, -17.2, -13.8, GALLERY_Y, 7.7, 7, 85 + side);
    bookcase(east, side * 2, 13.1, 15.9, GALLERY_Y, 7.7, 7, 91 + side);
    bookcase(east, side * 2 + 1, 17.3, 20.8, GALLERY_Y, 7.7, 7, 95 + side);
    lancet(south, -17.4, 8.2, 10.8, 1.3, 71 + side);
    lancet(east, 17, 8.2, 10.8, 1.3, 73 + side);
    // --- cellar: arches from pillar to pillar, brews on the wall
    const wall = place(g, 0, CELLAR_Y, -CELLAR_Z);
    for (const x of [7.4]) {
      const v = place(g, x + 0.24, CELLAR_Y, 0, 1), top = -0.5 - CELLAR_Y;
      archHead(v, 0, 2.42, top, 0.48);
      for (const s of signs) archHead(v, s * 4.19, 0.81, top, 0.48);
    }
    apothecary(wall, 4.4, 8.6, 0.75, 4, 101 + side);
    apothecary(wall, 13.0, 15.3, 0.75, 4, 105 + side);
    apothecary(wall, 17.2, 20.6, 0.75, 4, 107 + side);
    apothecary(wall, -2.4, 2.4, 0.75, 4, 109 + side);
    CHESTS.forEach((c) => chest(g, c));
    for (const [x, z] of BARREL.at) barrel(g, x, z);
    // Herbs drying on a pole under the cellar vault.
    g.box('oakLight', 10.6, -0.58, -1.6, 5.2, 0.05, 0.05, false);
    if (g.fine) for (let i = 0; i < 12; i++) {
      const x = 8.3 + i * 0.42, z = -1.6, h = 0.24 + 0.16 * hash(i, side), p = (a: number, r: number, y: number): Point => [x + r * Math.cos(a), y, z + r * Math.sin(a)];
      for (let k = 0; k < 4; k++) g.face(i % 3 === 1 ? (k % 2 ? 'houseRose' : 'houseCopper') : k % 2 ? 'ivyPale' : 'parchment', p(k * 1.571, 0.1, -0.6 - h), p(k * 1.571 + 1.571, 0.1, -0.6 - h), [x, -0.58, z]);
    }
  });
}
