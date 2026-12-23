// Shell of the SUNKEN ARCHIVE: floors and flooded reading room, the eight walls with their windows, the dome and the four studies.
// All surfaces lie on the `bare` prims of `archive.ts`; a wall frame has +Z pointing into the room and x running with `t`.
import { DECK, DOME, F_LAND, GALLERY, GALLERY_Y, POOL, POOL_Y, ROSE, SHELVES, HALF_SHELF, SPRING, STUDY, TAN, WALL, WINDOW } from '../archive';
import {
  archHead, around, band, banner, bookcase, CLOTH, deskLamp, type Flat, hash, ledge, level, mark, medallion, paint, pave, polarFrame, post, PROUD, roundHole, sector, sheet, wallLamp,
} from './archiveParts';
import { type Finish, Frame, horizontal, type Point } from './steelwork';
import { place, signs } from './templeParts';

const HALF = WALL * TAN; // half length of an outer wall
const UNDER = GALLERY_Y - DECK;

/** Collection of a direction: 0 north-east, 1 south-east, 2 south-west, 3 north-west. */
export const quarter = (angle: number): number => [0, 3, 2, 1][Math.floor((((angle % 360) + 360) % 360) / 90)]!;

// --- floors ---------------------------------------------------------------------------------------------------------------
/** Inside the footprint of a shelf, a little short of its edge. */
function underShelf([x, z]: Flat): boolean {
  return SHELVES.some(({ angle, r0, r1 }) => {
    const c = Math.cos((angle * Math.PI) / 180), s = Math.sin((angle * Math.PI) / 180), r = x * c - z * s, t = x * s + z * c;
    return r > r0 + 0.02 && r < r1 - 0.02 && Math.abs(t) < HALF_SHELF - 0.02;
  });
}

export function floors(f: Frame): void {
  const cell = f.fine ? 1.4 : 2.9;
  // Water: one opaque sheet a finger above the pool floor, lighter towards the rim. The lines of light come from the shader.
  const wet = new Frame((slot, tint, p) => {
    f.emit(slot, tint, p, p.map(([x, , z]): Point => {
      const r = Math.max(Math.abs(x), Math.abs(z), (Math.abs(x) + Math.abs(z)) * Math.SQRT1_2) / POOL, k = 0.62 + 0.62 * r * r + 0.12 * Math.sin(x * 1.3 + z * 0.7);
      return [Math.max(0.3, tint[0] * k), Math.max(0.3, tint[1] * k), tint[2] * k];
    }));
  }, [0, 0, 0], 0, f.fine);
  for (let a = 0; a < 360; a += 45) {
    pave(wet, 'tide', sector(a, 0.01, POOL), POOL_Y + 0.014, cell * 1.2);
    // Rim of the reading room: pale coping with a sunk line of light, a dark walk, then the flags of the stacks.
    band(f, 'limePale', a, POOL, POOL + 0.42, 0.002, f.fine ? 4 : 2);
    band(f, 'flagDeep', a, POOL + 0.42, POOL + 0.62, 0.001, f.fine ? 4 : 2);
    pave(f, 'flagPale', sector(a, POOL + 0.62, 10), 0, cell);
    band(f, 'flagDeep', a, 10, 10.25, 0, f.fine ? 6 : 3);
    pave(f, 'flag', sector(a, 10.25, GALLERY), 0, cell, underShelf);
    band(f, 'flagDeep', a, GALLERY, GALLERY + 0.25, 0, f.fine ? 8 : 4);
    pave(f, 'flagPale', sector(a, GALLERY + 0.25, WALL), 0, cell, underShelf);
    poolWall(polarFrame(f, a, POOL, 0, 0), a);
    galleryDeck(f, a, cell);
  }
}

/** Side of the flooded room: pale stone with a tide mark; the flights stand in front of the east and west side. */
function poolWall(f: Frame, a: number): void {
  const h = POOL * TAN;
  for (const [x0, x1] of a % 180 === 0 ? [[-h, -1.6], [1.6, h]] as const : [[-h, h]] as const) {
    sheet(f, 'limeDeep', x0, x1, POOL_Y, POOL_Y + 0.5);
    sheet(f, 'limestone', x0, x1, POOL_Y + 0.5, -0.34);
    ledge(f, 'limePale', x0, x1, -0.34, 0.342, 0.07);
    f.panel('ultraHot', (x0 + x1) / 2, -0.44, 0.012, x1 - x0 - 0.1, 0.05);
  }
}

function galleryDeck(f: Frame, a: number, cell: number): void {
  pave(f, 'flagPale', sector(a, GALLERY, GALLERY + 0.55), GALLERY_Y, cell);
  pave(f, 'flag', sector(a, GALLERY + 0.55, WALL - 0.4), GALLERY_Y, cell);
  pave(f, 'flagDeep', sector(a, WALL - 0.4, WALL), GALLERY_Y, cell);
  pave(f, 'oak', sector(a, GALLERY, WALL), UNDER, f.fine ? 2 : 3.4, undefined, true);
  const h = GALLERY * TAN, g = polarFrame(f, a, GALLERY, 0, 0);
  const spans: readonly (readonly [number, number])[] = a % 180 === 90 ? [[-h, -1.6], [1.6, h]] : [[-h, h]];
  for (const [x0, x1] of spans) {
    sheet(g, 'limePale', x0, x1, UNDER, GALLERY_Y, 0, f.fine ? 1.6 : 3.4);
    ledge(g, 'brassWork', x0, x1, UNDER + 0.04, 0.07, 0.05, true, 4);
    if (f.fine) g.panel('brassHot', (x0 + x1) / 2, GALLERY_Y - 0.05, 0.008, x1 - x0, 0.05);
  }
  // Joists under the deck, one on each column line and between.
  for (const t of f.fine ? [-5.2, -3.4, -1.6, 1.6, 3.4, 5.2] : [-3.4, 3.4]) {
    const j = polarFrame(f, a, (GALLERY + WALL) / 2, t, UNDER, 'cw'), l = (WALL - GALLERY) / 2;
    for (const s of signs) j.face('oakDeep', ...([[-l, -0.18, s * 0.09], [l, -0.18, s * 0.09], [l, 0, s * 0.09], [-l, 0, s * 0.09]] as Point[]).slice()[s > 0 ? 'slice' : 'reverse']());
    j.face('oakDeep', [-l, -0.18, -0.09], [l, -0.18, -0.09], [l, -0.18, 0.09], [-l, -0.18, 0.09]);
  }
}

/** Triangle between the flight along the gallery and its diagonal side: floor, soffit, edge. For the south-east; turned for the other. */
export function landing(f: Frame): void {
  const { x0, z0, z1 } = F_LAND, tri: Flat[] = [[x0, z0], [GALLERY, z0], [x0, z1]];
  pave(f, 'flagPale', tri, GALLERY_Y, 1.4);
  pave(f, 'oak', tri, UNDER, 2.6, undefined, true);
  sheet(place(f, x0, 0, (z0 + z1) / 2, 3), 'limePale', -(z1 - z0) / 2, (z1 - z0) / 2, UNDER, GALLERY_Y);
}

/** Columns under the edge of the gallery: fluted shaft, brass collar, spreading capital. */
export function column(f: Frame, x: number, z: number, r: number, h: number): void {
  const n = f.fine ? 9 : 6, c: Point = [x, 0, z];
  f.lathe('y', c, n, f.fine
    ? [[0, r + 0.14, 'limePale'], [0.24, r + 0.14, 'limePale'], [0.36, r + 0.01, 'limestone'], [1.7, r, 'limestone'], [h - 0.62, r - 0.03, 'brassHot'], [h - 0.5, r + 0.03, 'limePale'], [h - 0.14, r + 0.26, 'limePale'], [h, r + 0.26]]
    : [[0, r + 0.13, 'limePale'], [0.34, r + 0.01, 'limestone'], [h - 0.55, r, 'limePale'], [h - 0.12, r + 0.26, 'limePale'], [h, r + 0.26]]);
}

// --- walls ----------------------------------------------------------------------------------------------------------------------
type Case = readonly [x0: number, x1: number, y0: number, y1: number, rows: number];
/** Wall field with bookcases let into it, left to right: masonry around them, an oak frame, the books. */
function wallCases(f: Frame, id: number, x0: number, x1: number, y0: number, y1: number, cases: readonly Case[], seed: number, m: Finish = 'limestone'): void {
  let x = x0;
  cases.forEach(([a, b, c, d, rows], i) => {
    if (a - x > 0.01) sheet(f, m, x, a, y0, y1);
    sheet(f, m, a, b, y0, c);
    sheet(f, m, a, b, d, y1);
    bookcase(f, id, a, b, c, d, rows, seed * 7 + i);
    for (const s of signs) {
      const e = s < 0 ? a : b;
      post(f, 'oakLight', e, c - 0.1, d, 0.14, PROUD + 0.03);
    }
    ledge(f, 'oakLight', a - 0.12, b + 0.12, d, 0.18, 0.2);
    ledge(f, 'oakLight', a - 0.12, b + 0.12, c - 0.14, 0.14, 0.17);
    x = b;
  });
  if (x1 - x > 0.01) sheet(f, m, x, x1, y0, y1);
}

/** Books let into the masonry of the main stairs, on both sides. North; turned for the south. */
export function stairCases(f: Frame): void {
  for (const s of signs) {
    const g = place(f, s * 1.6, 0, 0, s > 0 ? 1 : 3), id = s > 0 ? 0 : 3; // local x runs against z on the east side, with it on the west
    const a = s > 0 ? 14.7 : -16.7, b = a + 2, y0 = 0.32, y1 = 2.6;
    bookcase(g, id, a, b, y0, y1, 5, 90 + s);
    for (const e of [a, b]) post(g, 'oakLight', e, y0 - 0.1, y1, 0.14, PROUD + 0.03);
    ledge(g, 'oakLight', a - 0.12, b + 0.12, y1, 0.16, 0.2);
    ledge(g, 'oakLight', a - 0.12, b + 0.12, y0 - 0.14, 0.14, 0.17);
  }
}

export function outerWall(f: Frame, a: number): void {
  const g = polarFrame(f, a, WALL, 0, 0), diagonal = a % 90 !== 0;
  const side = (s: number): number => quarter(a - s * 12);
  // Under the gallery.
  const low: Case[] = diagonal
    ? [[-7.4, -4.9, 0.4, 3.1, 5], [-3.7, -1.5, 0.4, 3.1, 5], [1.5, 3.7, 0.4, 3.1, 5], [4.9, 7.4, 0.4, 3.1, 5]]
    : [[-7.4, -4.4, 0.4, 3.1, 5], [-1.7, 1.7, 0.4, 3.1, 5], [4.4, 7.4, 0.4, 3.1, 5]];
  const mid = diagonal ? [[-HALF, HALF, side(0), low]] as const
    : [[-HALF, 0, side(-1), [low[0]!, [-1.7, -0.07, 0.4, 3.1, 5]]], [0, HALF, side(1), [[0.07, 1.7, 0.4, 3.1, 5], low[2]!]]] as const;
  for (const [x0, x1, id, cases] of mid) wallCases(g, id, x0, x1, 0, UNDER, cases as readonly Case[], a + x1);
  ledge(g, 'limePale', -HALF, HALF, 3.62, 0.16, 0.12, true);
  for (const s of signs) {
    wallLamp(g, side(s), s * (diagonal ? 4.3 : 3.05), 2.5);
    post(g, 'limePale', s * (HALF - 0.3), 0, UNDER, 0.6, 0.14);
    post(g, 'limePale', s * (HALF - 0.3), GALLERY_Y, SPRING - 0.5, 0.6, 0.14);
    if (f.fine) g.panel('brassHot', s * (HALF - 0.34), 8.4, 0.146, 0.1, 6.4);
  }
  if (diagonal) studyFront(g, side(0), a);
  else windows(g, side, a);
  // Cornice at the foot of the dome.
  ledge(g, 'limePale', -HALF, HALF, SPRING - 0.5, 0.24, 0.2);
  ledge(g, 'brassWork', -HALF, HALF, SPRING - 0.26, 0.1, 0.3);
  ledge(g, 'limePale', -HALF, HALF, SPRING - 0.16, 0.2, 0.42);
}

/** Three round-headed windows open to the sea, books and banners of the two neighbouring collections beside them. */
function windows(g: Frame, side: (s: number) => number, a: number): void {
  const { half, y0, y1 } = WINDOW, bay = half / 3, r = 1.78, spring = y1 - 0.22 - r, back = 0.6;
  // Bench under the windows.
  sheet(g, 'limestone', -half, half, GALLERY_Y, y0);
  for (let i = 0; i < 6; i++) g.panel('oakDeep', -half + (half / 3) * (i + 0.5), GALLERY_Y + 0.5, 0.012, half / 3 - 0.3, 0.56, 0.06);
  ledge(g, 'limePale', -half, half, y0 - 0.12, 0.14, 0.16);
  for (const c of [-2 * bay, 0, 2 * bay]) {
    level(g, 'limePale', c - r, c + r, -back, 0, y0 + 0.02);
    for (const s of signs) {
      sheet(g, 'limestone', c + Math.min(s * r, s * bay), c + Math.max(s * r, s * bay), y0, spring);
      const p: Point[] = [[c + s * r, y0, 0], [c + s * r, y0, -back], [c + s * r, spring, -back], [c + s * r, spring, 0]];
      g.face('limePale', ...(s > 0 ? p : p.reverse()));
    }
    archHead(g, 'limestone', c, bay, spring, y1, r, back, g.fine ? 10 : 6);
    // Brass glazing bars: a mullion, two transoms, a wheel in the head.
    const z = -0.34;
    g.box('brassWork', c, (y0 + spring) / 2 + 0.3, z, 0.1, spring - y0 + 0.6, 0.1, false);
    for (const y of [y0 + 1.35, spring]) g.box('brassWork', c, y, z, 2 * r, 0.08, 0.08, false);
    const n = g.fine ? 12 : 8;
    g.lathe('z', [c, spring + 0.86, z], n, [[0, 0.86, 'brassWork'], [0.05, 0.86, 'brassHot'], [0.05, 0.76]]);
    if (g.fine) mark(g, side(c || -1), c, spring + 0.86, z + 0.02, 0.6, 'brassHot');
  }
  sheet(g, 'limestone', -half, half, y1, SPRING - 0.4);
  for (const s of signs) {
    const x0 = Math.min(s * half, s * HALF), id = side(s);
    wallCases(g, id, x0, x0 + HALF - half, GALLERY_Y, 8, [[s > 0 ? 6.85 : -8.05, s > 0 ? 8.05 : -6.85, 4.9, 7.5, 5]], a * 3 + s);
    sheet(g, 'limestone', x0, x0 + HALF - half, 8, SPRING - 0.4);
    banner(g, id, s * 7.4, 8.7, 11.5, 1.15);
  }
  for (const c of [-bay, bay]) wallLamp(g, side(c), c, 7.35, 0.4, 1.25);
}

/** Two arched doors into the study, the sign of the collection between them, a rose window above. */
function studyFront(g: Frame, id: number, a: number): void {
  const { door0, door1, head } = STUDY, x = (door0 + door1) / 2, w = (door1 - door0) / 2, spring = head - 0.08 - w;
  sheet(g, 'limestone', -door0, door0, GALLERY_Y, head);
  medallion(g, id, 0, 6.35, 0.82);
  for (const s of signs) {
    archHead(g, 'limestone', s * x, w, spring, head, w, 0.4);
    for (const e of [-1, 1]) {
      const c = s * x + e * w, p: Point[] = [[c, GALLERY_Y, 0], [c, GALLERY_Y, -0.4], [c, spring, -0.4], [c, spring, 0]];
      g.face('limePale', ...(e > 0 ? p : p.reverse()));
      post(g, 'limePale', c + e * 0.11, GALLERY_Y, spring, 0.22, 0.05);
    }
    // Architrave: brass bow around the door head.
    const n = g.fine ? 8 : 5;
    for (let i = 0; i < n; i++) {
      const p = (k: number, r: number): Point => [s * x - r * Math.cos((k * Math.PI) / n), spring + r * Math.sin((k * Math.PI) / n), 0.03];
      g.face('brassHot', p(i, w + 0.14), p(i, w + 0.02), p(i + 1, w + 0.02), p(i + 1, w + 0.14));
    }
    const x0 = Math.min(s * door1, s * HALF);
    wallCases(g, id, x0, x0 + HALF - door1, GALLERY_Y, head, [[s > 0 ? 4.9 : -7.5, s > 0 ? 7.5 : -4.9, 4.9, 6.85, 4]], a * 5 + s);
    wallLamp(g, id, s * 4.3, 6.5, 0.38, 1.15);
    banner(g, id, s * 5.9, 8.9, 11.6, 1.6);
  }
  sheet(g, 'limestone', -HALF, HALF, head, ROSE.y0);
  ledge(g, 'limePale', -HALF, HALF, 7.5, 0.2, 0.16);
  ledge(g, 'brassWork', -HALF, HALF, 7.7, 0.07, 0.1);
  const cy = (ROSE.y0 + ROSE.y1) / 2, r = 1.5, n = g.fine ? 16 : 12;
  around(g, 'limestone', -HALF, HALF, ROSE.y0, SPRING - 0.4, 0, cy, r * 1.06);
  roundHole(g, 'limePale', 0, cy, r, 0.4, n);
  g.lathe('z', [0, cy, 0], n, [[0.01, r + 0.16, 'brassWork'], [0.06, r + 0.12, 'brassHot'], [0.05, r]]);
  g.lathe('z', [0, cy, -0.25], n, [[0.06, 0.62, 'brassHot'], [0.06, 0.5]]);
  for (let i = 0; i < 8; i++) {
    const t = (i * Math.PI) / 4;
    g.beam('brassWork', 0.55 * Math.cos(t), cy + 0.55 * Math.sin(t), r * Math.cos(t), cy + r * Math.sin(t), -0.22, 0.07, 0.05);
  }
  mark(g, id, 0, cy, -0.2, 0.42, 'brassHot');
}

// --- studies ------------------------------------------------------------------------------------------------------------------------
export function study(f: Frame, a: number): void {
  const { half, back, ceiling, door0, door1, head } = STUDY, id = quarter(a), y = GALLERY_Y;
  const g = polarFrame(f, a, 0, 0, 0, 'cw'); // x outwards, z sideways (with t)
  level(g, 'flagDeep', WALL, WALL + 0.4, -door1, -door0, y);
  level(g, 'flagDeep', WALL, WALL + 0.4, door0, door1, y);
  level(g, 'oakLight', WALL + 0.4, back, -half, half, y);
  // Carpet in the colour of the collection.
  const r0 = 22.1, r1 = 24.5;
  level(g, 'oakDeep', r0 - 0.03, r1 + 0.03, -1.73, 1.73, y + 0.008, 9);
  level(g, CLOTH[id]!, r0, r1, -1.7, 1.7, y + 0.012, 9);
  level(g, RUG[id]!, r0 + 0.27, r1 - 0.27, -1.43, 1.43, y + 0.014);
  for (const s of signs) {
    level(g, 'vellum', r0 + 0.2, r1 - 0.2, Math.min(s * 1.46, s * 1.5), Math.max(s * 1.46, s * 1.5), y + 0.015, 9);
    const r = (r0 + r1) / 2 + s * 0.98;
    level(g, 'vellum', r - 0.02, r + 0.02, -1.46, 1.46, y + 0.015, 9);
  }
  mark(horizontal(polarFrame(f, a, (r0 + r1) / 2, 0, 0), y), id, 0, 0, 0.016, 0.72, 'vellum');
  level(g, 'oak', WALL + 0.4, back, -half, half, ceiling, undefined, true);
  // Back wall: tall cases left and right, a painted chart over the desk.
  const b = polarFrame(f, a, back, 0, 0);
  wallCases(b, id, -half, half, y, ceiling, [[-3.7, -1.45, 4.9, 7.2, 5], [1.45, 3.7, 4.9, 7.2, 5]], a + 11);
  chart(b, id);
  desk(b, id, a);
  for (const s of signs) {
    const w = polarFrame(f, a, (WALL + 0.4 + back) / 2, s * half, 0, s > 0 ? 'ccw' : 'cw'), l = (back - WALL - 0.4) / 2;
    wallCases(w, id, -l, l, y, ceiling, [[-1.35, 1.35, 4.9, 7.2, 5]], a + s * 3 + 50);
    ledge(w, 'oakLight', -l, l, ceiling - 0.22, 0.22, 0.14, true, 9);
  }
  ledge(b, 'oakLight', -half, half, ceiling - 0.22, 0.22, 0.14, true, 9);
  // Inner side of the front wall.
  const i = polarFrame(f, a, WALL + 0.4, 0, 0, 'out'), x = (door0 + door1) / 2, w = (door1 - door0) / 2;
  sheet(i, 'limestone', -door0, door0, y, head);
  sheet(i, 'limestone', -half, half, head, ceiling);
  for (const s of signs) {
    sheet(i, 'limestone', Math.min(s * door1, s * half), Math.max(s * door1, s * half), y, head);
    archHead(i, 'limestone', s * x, w, head - 0.08 - w, head, w, 0.02, i.fine ? 8 : 5);
  }
  banner(i, id, 0, 5.5, 7.1, 1.3);
  // Ceiling beams and one hanging lamp.
  for (const s of signs) {
    const j = place(g, 23.6, ceiling, s * 1.9);
    j.box('oakDeep', 0, -0.09, 0, back - WALL - 0.4, 0.18, 0.2, false);
    j.face('oakDeep', [-2.05, -0.18, -0.1], [2.05, -0.18, -0.1], [2.05, -0.18, 0.1], [-2.05, -0.18, 0.1]);
    j.face('oakDeep', [2.05, -0.18, -0.1], [-2.05, -0.18, -0.1], [-2.05, 0, -0.1], [2.05, 0, -0.1]);
  }
  pendant(place(f, ...at(a, 23.2)), id, ceiling, 0.62);
}
const RUG: readonly Finish[] = ['rugOchre', 'rugGreen', 'rugWine', 'rugPlum'];
/** Land on the painted charts, in contrast to the banner beside them. */
const CARPET: readonly Finish[] = ['clothWine', 'clothOchre', 'clothPlum', 'enamelBlue'];
const at = (a: number, r: number): [number, number, number] => [r * Math.cos((a * Math.PI) / 180), 0, -r * Math.sin((a * Math.PI) / 180)];

/** Wall chart above the desk: vellum in a brass frame with coast lines, rings or stars. */
function chart(f: Frame, id: number): void {
  const y = 6.55;
  f.box('brassWork', 0, y, 0.03, 2.3, 1.36, 0.06, false);
  f.panel('vellum', 0, y, 0.066, 2.14, 1.2);
  for (let i = 0; i < 3; i++) f.panel('clothOchre', 0, y - 0.35 + i * 0.35, 0.068, 2.1, 0.012);
  for (let i = 0; i < 4; i++) f.panel('clothOchre', -0.75 + i * 0.5, y, 0.068, 0.012, 1.16);
  for (let i = 0; i < (f.fine ? 5 : 3); i++) {
    const x = -0.82 + hash(id, i, 1) * 1.64, v = y - 0.4 + hash(id, i, 2) * 0.8, r = 0.1 + 0.17 * hash(id, i, 3), n = 6;
    f.face(CARPET[id]!, ...Array.from({ length: n }, (_, k): Point => { const q = r * (0.65 + 0.7 * hash(id, i, k, 4)), t = (k * 2 * Math.PI) / n; return [x + q * Math.cos(t), v + q * Math.sin(t), 0.07]; }));
  }
  mark(f, id, 0, y, 0.074, 0.3, 'enamelBlue');
}

/** Desk of 2.4 x 0.9 m in front of the back wall. */
function desk(f: Frame, id: number, seed: number): void {
  const y = GALLERY_Y, h = 0.95, d = 0.9, w = 1.2;
  level(f, 'oakLight', -w, w, 0, d, y + h);
  sheet(f, 'oak', -w, w, y, y + h, d);
  for (const s of signs) {
    const p: Point[] = [[s * w, y, d], [s * w, y, 0], [s * w, y + h, 0], [s * w, y + h, d]];
    f.face('oak', ...(s > 0 ? p : p.reverse()));
    f.box('oakLight', s * 0.8, y + 0.45, d + 0.012, 0.62, 0.66, 0.024, false);
    f.panel('brassHot', s * 0.8, y + 0.62, d + 0.026, 0.2, 0.04);
  }
  f.panel('brassHot', 0, y + h - 0.05, d + 0.012, 2 * w, 0.05);
  deskLamp(f, 0.78, y + h, 0.42);
  // Open book: two pages, slightly raised in the fold, and a stack beside it.
  for (const s of signs) {
    const p: Point[] = [[0, y + h + 0.03, 0.62], [s * 0.34, y + h + 0.05, 0.62], [s * 0.34, y + h + 0.05, 0.2], [0, y + h + 0.03, 0.2]];
    f.face('vellum', ...(s > 0 ? p : p.reverse()));
  }
  for (let i = 0; i < 3; i++) {
    const g = place(f, -0.8 + 0.05 * hash(seed, i), y + h + 0.09 * i, 0.4);
    g.box((['clothWine', 'clothGreen', 'clothOchre'] as const)[(i + id) % 3]!, 0, 0.045, 0, 0.44 - 0.05 * i, 0.085, 0.3, false);
    horizontal(g, 0.09).panel(i === 2 ? 'vellum' : 'shadow', 0, 0, 0, 0.42 - 0.05 * i, 0.3);
  }
}

/** Hanging lamp in the form of a collection, its light well above every head. */
export function pendant(f: Frame, id: number, y: number, drop: number, s = 1): void {
  const n = f.fine ? 10 : 6, c: Point = [0, y - drop, 0];
  f.lathe('y', [0, y - drop / 2, 0], 4, [[-drop / 2, 0.025, 'brassWork'], [drop / 2, 0.025]]);
  if (id === 0) {
    f.lathe('y', c, 6, [[-0.44 * s, 0, 'brassWork'], [-0.4 * s, 0.28 * s, 'readingLamp'], [-0.06 * s, 0.34 * s, 'brassHot'], [0, 0.4 * s, 'brassWork'], [0.16 * s, 0.05]]);
  } else if (id === 1) {
    f.lathe('y', c, n, [[-0.5 * s, 0, 'readingLamp'], [-0.44 * s, 0.2 * s, 'readingLamp'], [-0.24 * s, 0.31 * s, 'lampShade'], [-0.04 * s, 0.2 * s, 'brassHot'], [0.05, 0.05]]);
  } else if (id === 2) {
    f.lathe('y', c, n, [[-0.3 * s, 0, 'readingLamp'], [-0.22 * s, 0.34 * s, 'lampShade'], [-0.06 * s, 0.46 * s, 'brassHot'], [0, 0.44 * s, 'brassWork'], [0.1 * s, 0.05]]);
  } else {
    f.lathe('y', c, n, [[-0.26 * s, 0, 'readingLamp'], [-0.3 * s, 0.4 * s, 'brassHot'], [-0.24 * s, 0.42 * s, 'brassWork'], [0.1 * s, 0.05]]);
  }
}

// --- dome -----------------------------------------------------------------------------------------------------------------------------
/** Smooth curve through the steps of the clips: apothem and height. The last ring is the lantern eye. */
const CURVE: readonly (readonly [number, number])[] = [
  [WALL, SPRING], [20.3, 13.55], [(DOME[1][0] + DOME[2][0]) / 2 + 1, 15.05], [(DOME[2][0] + DOME[3][0]) / 2 + 1, 16.3], [8, 17.2], [3.2, 17.7],
];

/**
 * Eight stone ribs, two brass bars per field and five rings. Only the lowest row is closed; everything above opens to the sea of
 * the sky shader, so nothing here is transparent.
 */
export function dome(f: Frame): void {
  for (let a = 0; a < 360; a += 45) {
    const g = polarFrame(f, a, 0, 0, 0);
    const p = (i: number, u: number, lift = 0): Point => [u * CURVE[i]![0] * TAN, CURVE[i]![1] - lift * 0.6, -CURVE[i]![0] + lift * 0.8];
    const fields = f.fine ? 6 : 3;
    for (let k = 0; k < fields; k++) {
      const u = -1 + (2 * k) / fields, v = -1 + (2 * (k + 1)) / fields;
      g.face('limestone', p(0, u), p(0, v), p(1, v), p(1, u));
    }
    // Painted coffers with the mark of the quarter on the closed row.
    for (const u of [-0.56, 0, 0.56]) {
      const q = (i: number, s: number, k: number): Point => { const e = p(0, u + s * 0.22, 0.02), h = p(1, u + s * 0.22, 0.02); return [e[0] + (h[0] - e[0]) * k, e[1] + (h[1] - e[1]) * k, e[2] + (h[2] - e[2]) * k + i * 0]; };
      g.face('enamelBlue', q(0, -1, 0.42), q(0, 1, 0.42), q(0, 1, 0.9), q(0, -1, 0.9));
    }
    for (let i = 1; i < CURVE.length; i++) {
      // Ring: a brass band facing the hall, its shadow side below.
      const [r, y] = CURVE[i]!, h = r * TAN, w = i === 1 ? 0.3 : i === CURVE.length - 1 ? 0.34 : 0.2;
      g.face('brassWork', [-h, y - w, -r + 0.16], [h, y - w, -r + 0.16], [h, y + 0.1, -r + 0.16], [-h, y + 0.1, -r + 0.16]);
      g.face('brassDim', [-h, y - w, -r - 0.12], [h, y - w, -r - 0.12], [h, y - w, -r + 0.16], [-h, y - w, -r + 0.16]);
      if (i === CURVE.length - 1) continue;
      for (const u of f.fine ? [-0.5, 0, 0.5] : [0]) {
        if (i > 3 && u) continue;
        const d = 0.05, [ax, ay, az] = p(i, u, 0.08), [bx, by, bz] = p(i + 1, u, 0.08);
        g.face('brassWork', [ax - d, ay, az], [ax + d, ay, az], [bx + d, by, bz], [bx - d, by, bz]);
      }
    }
    rib(polarFrame(f, a + 22.5, 0, 0, 0));
  }
  // Eye: a brass star in the crown.
  const [r, y] = CURVE[CURVE.length - 1]!, e = horizontal(f, y - 0.1, true);
  for (let i = 0; i < 8; i++) {
    const t = ((i + 0.5) * Math.PI) / 4, c = Math.cos(t), s = Math.sin(t), k = r / Math.cos(Math.PI / 8);
    e.beam('brassWork', 0.7 * c, 0.7 * s, k * c, k * s, 0, 0.14, 0);
  }
  e.lathe('z', [0, 0, 0], f.fine ? 16 : 8, [[0, 0.95, 'brassHot'], [0.1, 0.85, 'brassWork'], [0.1, 0.6, 'ultraHot'], [0.04, 0]]);
}

/** Stone rib on a corner of the octagon, with a brass fillet on its face. */
function rib(f: Frame): void {
  const k = 1 / Math.cos(Math.PI / 8), pts = CURVE.map(([r, y]): readonly [number, number] => [-r * k, y]);
  const edge = (i: number, d: number): readonly [number, number] => {
    const a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(pts.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [pts[i]![0] + (d * (b[1] - a[1])) / l, pts[i]![1] - (d * (b[0] - a[0])) / l];
  };
  for (let i = 0; i + 1 < pts.length; i++) {
    const w0 = 0.42 - i * 0.045, w1 = 0.42 - (i + 1) * 0.045, d0 = 0.62 - i * 0.07, d1 = 0.62 - (i + 1) * 0.07;
    const [az, ay] = edge(i, d0), [bz, by] = edge(i + 1, d1), [cz, cy] = edge(i, -0.1), [dz, dy] = edge(i + 1, -0.1);
    f.face('limePale', [-w0, ay, az], [w0, ay, az], [w1, by, bz], [-w1, by, bz]);
    f.face('brassHot', [-0.07, ay - 0.012, az + 0.012], [0.07, ay - 0.012, az + 0.012], [0.07, by - 0.012, bz + 0.012], [-0.07, by - 0.012, bz + 0.012]);
    f.face('limestone', [w0, ay, az], [w0, cy, cz], [w1, dy, dz], [w1, by, bz]);
    f.face('limestone', [-w0, cy, cz], [-w0, ay, az], [-w1, by, bz], [-w1, dy, dz]);
  }
}

// --- the sea outside ----------------------------------------------------------------------------------------------------------------------
/**
 * Silhouettes on the dim slot, seen through the windows and the dome: three broken ridges of reef with fans and stacks, and two whales
 * whose slow circle comes from the vertex shader (`SPIN_GLSL` in render/materials.ts moves everything above y 6.5 and beyond 30 m).
 */
export function sea(f: Frame): void {
  const n = f.fine ? 48 : 26;
  const rows = [[33, 0.9, [0.3, 0.42, 1.0]], [41, 2.4, [0.32, 0.52, 1.25]], [50, 3.6, [0.42, 0.7, 1.5]]] as const;
  rows.forEach(([r, base, tint], k) => {
    const top = (i: number): number => Math.min(6, base - 1.4 + 4.6 * hash(i % n, k, 1) ** 1.6 + 1.6 * hash(i % n, k, 2));
    for (let i = 0; i < n; i++) {
      const p = (j: number, y: number): Point => { const a = ((j + (j % n === 0 ? 0 : 0.35 * hash(j, k, 4))) * 2 * Math.PI) / n; return [r * Math.cos(a), y, r * Math.sin(a)]; };
      const lit = tint.map((v) => Math.min(2.5, v * 1.25)) as Point, low = tint.map((v) => Math.max(0.3, v * 0.7)) as Point;
      paint(f, 'pad', [p(i, -7), p(i + 1, -7), p(i + 1, top(i + 1)), p(i, top(i))], [low, low, lit, lit]);
    }
  });
  whale(f, 37, 13.4, 0.4, 1);
  whale(f, 43, 17.2, 2.9, 0.72);
}

/** Humpback seen from the side: back, pale throat, long flipper, flukes. Swims with growing angle; length about 13 m at size 1. */
function whale(f: Frame, r: number, y: number, start: number, size: number): void {
  // Station along the body from the snout: distance, upper and lower edge, half width.
  const body = [[0, 0.1, -0.35, 0.1], [0.9, 0.85, -0.95, 0.75], [2.6, 1.3, -1.35, 1.15], [4.6, 1.42, -1.3, 1.25], [6.6, 1.3, -0.85, 0.95], [8.6, 0.85, -0.35, 0.55], [10.6, 0.42, 0.0, 0.24], [11.8, 0.3, 0.12, 0.14]] as const;
  const at = (s: number, h: number, w: number): Point => { // w > 0 is the side that faces the dome
    const a = start - (s * size) / r, q = r - w * size;
    return [q * Math.cos(a), y + h * size, q * Math.sin(a)];
  };
  const back: Point = [0.32, 0.6, 1.35], belly: Point = [1.0, 1.35, 2.1], mid: Point = [0.5, 0.85, 1.7];
  const quad = (p: Point[], t: Point[]): void => { paint(f, 'pad', p, t); };
  for (let i = 0; i + 1 < body.length; i++) {
    const [s0, u0, d0, w0] = body[i]!, [s1, u1, d1, w1] = body[i + 1]!, m0 = (u0 + d0) / 2, m1 = (u1 + d1) / 2;
    // s grows against the angle; seen from the middle the snout is on the right.
    quad([at(s1, m1, w1), at(s0, m0, w0), at(s0, u0, 0), at(s1, u1, 0)], [mid, mid, back, back]);
    quad([at(s1, d1, 0), at(s0, d0, 0), at(s0, m0, w0), at(s1, m1, w1)], [belly, belly, mid, mid]);
    quad([at(s1, d1, 0), at(s1, m1, -w1), at(s0, m0, -w0), at(s0, d0, 0)], [belly, mid, mid, belly]);
  }
  const both = (p: Point[], t: Point): void => { quad(p, p.map(() => t)); quad(p.slice().reverse(), p.map(() => t)); };
  both([at(3.4, -0.5, 1.1), at(4.2, -0.5, 1.1), at(7.2, -2.3, 2.6), at(6.4, -2.4, 2.8)], mid);
  both([at(3.4, -0.5, -1.0), at(4.2, -0.5, -1.0), at(6.8, -1.9, -2.6), at(6.1, -2.0, -2.8)], back);
  both([at(8.0, 0.98, 0), at(8.9, 0.75, 0), at(8.9, 1.25, 0)], back);
  for (const s of signs) both([at(11.5, 0.25, 0), at(12.3, 0.25, 0), at(13.3, 0.6, s * 2.1), at(12.7, 0.5, s * 1.9)], mid);
}
