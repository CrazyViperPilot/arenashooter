// Joinery, masonry, lamps, books and signs shared by the rooms of the SUNKEN ARCHIVE. Everything here is decoration: no
// colliders, no effect on navigation. A wall frame has +Z pointing into the room; heights and radii are metres.
import type { MatSlot } from '../MapDef';
import { TAN } from '../archive';
import { Frame, type Finish, horizontal, type Point } from './steelwork';
import { place, signs } from './templeParts';

export type Flat = readonly [number, number]; // (x, z) of a floor point

const rad = (deg: number): number => (deg * Math.PI) / 180;

/**
 * Frame at a polar position (see `polar` in archive.ts). `face` is the direction of its +Z: `in` towards the middle (local x runs
 * with t), `out` away from it, `cw` with t (local x runs outwards), `ccw` against t (local x runs inwards).
 */
export function polarFrame(f: Frame, angle: number, r: number, t = 0, y = 0, face: 'in' | 'out' | 'cw' | 'ccw' = 'in'): Frame {
  const c = Math.cos(rad(angle)), s = Math.sin(rad(angle));
  const ox = r * c + t * s, oz = -r * s + t * c;
  const [zx, zz] = face === 'in' ? [-c, s] : face === 'out' ? [c, -s] : face === 'cw' ? [s, c] : [-s, -c];
  // x axis = y axis cross z axis = (zz, 0, -zx)
  return new Frame((m, tint, p, v) => f.emit(m, tint, p.map(([x, h, z]) => f.at(ox + x * zz + z * zx, y + h, oz - x * zx + z * zz)), v), [0, 0, 0], 0, f.fine);
}

/** Deterministic 0..1 value for any number of small integers. */
export function hash(...v: readonly number[]): number {
  let h = 0x9e3779b9;
  for (const x of v) {
    h = Math.imul(h ^ (Math.round(x * 64) + 0x7f4a7c15), 0x85ebca6b);
    h ^= h >>> 13;
  }
  h = Math.imul(h, 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** One polygon with a colour per corner. */
export function paint(f: Frame, slot: MatSlot, points: readonly Point[], tints: readonly Point[]): void {
  f.emit(slot, tints[0]!, points.map((p) => f.at(...p)), tints.slice());
}

/** Upright rectangle in cells of at most `cell` metres, so that the baked light has corners to live on. */
export function sheet(f: Frame, m: Finish, x0: number, x1: number, y0: number, y1: number, z = 0, cell = f.fine ? 1.8 : 3): void {
  const nx = Math.max(1, Math.round((x1 - x0) / cell)), ny = Math.max(1, Math.round((y1 - y0) / cell));
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const a = x0 + ((x1 - x0) * i) / nx, b = x0 + ((x1 - x0) * (i + 1)) / nx, c = y0 + ((y1 - y0) * j) / ny, d = y0 + ((y1 - y0) * (j + 1)) / ny;
    f.face(m, [a, c, z], [b, c, z], [b, d, z], [a, d, z]);
  }
}
/** Level rectangle at height y, seen from above (or from below). */
export function level(f: Frame, m: Finish, x0: number, x1: number, z0: number, z1: number, y: number, cell = f.fine ? 1.3 : 2.4, down = false): void {
  const g = horizontal(f, y, down); // local y runs against z when looking down on it, with z from below
  if (down) sheetOn(g, m, x0, x1, z0, z1, cell);
  else sheetOn(g, m, x0, x1, -z1, -z0, cell);
}
const sheetOn = (g: Frame, m: Finish, x0: number, x1: number, y0: number, y1: number, cell: number): void => sheet(g, m, x0, x1, y0, y1, 0, cell);

/** The four corners of one side of an octagonal ring between the apothems r0 and r1. */
export function sector(angle: number, r0: number, r1: number): Flat[] {
  const c = Math.cos(rad(angle)), s = Math.sin(rad(angle));
  const at = (r: number, t: number): Flat => [r * c + t * s, -r * s + t * c];
  return [at(r0, -r0 * TAN), at(r0, r0 * TAN), at(r1, r1 * TAN), at(r1, -r1 * TAN)];
}

function clip(poly: readonly Flat[], inside: (p: Flat) => number): Flat[] {
  const out: Flat[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!, b = poly[(i + 1) % poly.length]!, da = inside(a), db = inside(b);
    if (da >= 0) out.push(a);
    if (da * db < 0) {
      const k = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
    }
  }
  return out;
}

/**
 * Lays a convex floor out on the world grid. Neighbouring fields share the grid, so their borders meet corner on corner.
 * `skip` drops cells nobody can see (under a shelf), `down` turns the field into a ceiling.
 */
export function pave(f: Frame, m: Finish | ((x: number, z: number) => Finish), field: readonly Flat[], y: number, cell: number, skip?: (p: Flat) => boolean, down = false): void {
  let area = 0;
  field.forEach((p, i) => { const q = field[(i + 1) % field.length]!; area += p[0] * q[1] - q[0] * p[1]; });
  const poly = area > 0 ? field : field.slice().reverse(); // x to z
  const xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
  const i0 = Math.floor(Math.min(...xs) / cell), i1 = Math.ceil(Math.max(...xs) / cell), j0 = Math.floor(Math.min(...zs) / cell), j1 = Math.ceil(Math.max(...zs) / cell);
  for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) {
    const a = i * cell, b = a + cell, c = j * cell, d = c + cell;
    let q: Flat[] = [[a, c], [b, c], [b, d], [a, d]];
    for (let k = 0; k < poly.length && q.length; k++) {
      const u = poly[k]!, v = poly[(k + 1) % poly.length]!;
      const l = Math.hypot(v[0] - u[0], v[1] - u[1]);
      q = clip(q, (p) => { const s = ((v[0] - u[0]) * (p[1] - u[1]) - (v[1] - u[1]) * (p[0] - u[0])) / l; return Math.abs(s) < 1e-6 ? 0 : s; });
    }
    // Slivers and doubled corners of the clipping.
    q = q.filter((p, k) => { const n = q[(k + 1) % q.length]!; return Math.hypot(p[0] - n[0], p[1] - n[1]) > 1e-4; });
    if (q.length < 3) continue;
    if (skip !== undefined && q.every(skip)) continue;
    let size = 0;
    q.forEach((p, k) => { const n = q[(k + 1) % q.length]!; size += p[0] * n[1] - n[0] * p[1]; });
    if (size < 0.004) continue;
    const pts = q.map(([x, z]): Point => [x, y, z]);
    f.face(typeof m === 'function' ? m((a + b) / 2, (c + d) / 2) : m, ...(down ? pts : pts.reverse()));
  }
}

/** Flat octagonal band on a floor: one plain strip per side, `r1 - r0` wide. */
export function band(f: Frame, m: Finish, angle: number, r0: number, r1: number, y: number, cuts = 1): void {
  const g = polarFrame(f, angle, 0, 0, y, 'cw'); // x outwards, z sideways
  for (let i = 0; i < cuts; i++) {
    const a = -1 + (2 * i) / cuts, b = -1 + (2 * (i + 1)) / cuts;
    g.face(m, [r0, 0, a * r0 * TAN], [r0, 0, b * r0 * TAN], [r1, 0, b * r1 * TAN], [r1, 0, a * r1 * TAN]);
  }
}

// --- openings -------------------------------------------------------------------------------------------------------------
/** Stone between a rectangular opening (half width w, up to y1) and the round arch inside it, with the reveal behind it. */
export function archHead(f: Frame, m: Finish, x: number, w: number, spring: number, y1: number, r: number, reveal: number, n = f.fine ? 8 : 5): void {
  const arc = Array.from({ length: n + 1 }, (_, i): readonly [number, number] => {
    const a = (i * Math.PI) / n;
    return [x - r * Math.cos(a), spring + r * Math.sin(a)];
  });
  for (const s of signs) {
    const half = s < 0 ? arc.slice(0, n / 2 + 1) : arc.slice(Math.floor(n / 2)).reverse();
    for (let i = 0; i + 1 < half.length; i++) {
      const [ax, ay] = half[i]!, [bx, by] = half[i + 1]!;
      const p: Point[] = [[x + s * w, y1, 0], [ax, ay, 0], [bx, by, 0]];
      f.face(m, ...(s < 0 ? p : p.reverse()));
    }
    const [cx, cy] = half[half.length - 1]!;
    if (y1 - cy > 0.01) { const p: Point[] = [[x + s * w, y1, 0], [cx, cy, 0], [x, y1, 0]]; f.face(m, ...(s < 0 ? p : p.reverse())); }
    if (w - r > 0.01) { const p: Point[] = [[x + s * w, spring, 0], [x + s * r, spring, 0], [x + s * w, y1, 0]]; f.face(m, ...(s < 0 ? p : p.reverse())); }
  }
  for (let i = 0; i < n; i++) {
    const [ax, ay] = arc[i]!, [bx, by] = arc[i + 1]!;
    f.face(m, [ax, ay, 0], [ax, ay, -reveal], [bx, by, -reveal], [bx, by, 0]);
  }
}

/** Wall field with a round window: four plain fields, four corners and the rim. */
export function roundHole(f: Frame, m: Finish, x: number, y: number, r: number, reveal: number, n = f.fine ? 16 : 12): void {
  const q = r * 1.06, at = (i: number): readonly [number, number] => [x + r * Math.cos((i * 2 * Math.PI) / n), y + r * Math.sin((i * 2 * Math.PI) / n)];
  for (let i = 0; i < n; i++) {
    const [ax, ay] = at(i), [bx, by] = at(i + 1), k = Math.floor((i * 4) / n), corner = ([[1, 1], [-1, 1], [-1, -1], [1, -1]] as const)[k]!;
    f.face(m, [ax, ay, 0], [x + corner[0] * q, y + corner[1] * q, 0], [bx, by, 0]);
    f.face(m, [ax, ay, -reveal], [ax, ay, 0], [bx, by, 0], [bx, by, -reveal]);
  }
  for (let k = 0; k < 4; k++) { // from the axis point of the circle to the sides of the square
    const [ax, ay] = at((k * n) / 4), c = ([[1, 1], [-1, 1], [-1, -1], [1, -1]] as const)[k]!, d = ([[1, -1], [1, 1], [-1, 1], [-1, -1]] as const)[k]!;
    f.face(m, [ax, ay, 0], [x + d[0] * q, y + d[1] * q, 0], [x + c[0] * q, y + c[1] * q, 0]);
  }
}

/** Upright rectangle around a square hole of half size `q` at (x, y). */
export function around(f: Frame, m: Finish, x0: number, x1: number, y0: number, y1: number, x: number, y: number, q: number, cell?: number): void {
  sheet(f, m, x0, x - q, y0, y1, 0, cell);
  sheet(f, m, x + q, x1, y0, y1, 0, cell);
  sheet(f, m, x - q, x + q, y0, y - q, 0, cell);
  sheet(f, m, x - q, x + q, y + q, y1, 0, cell);
}

// --- small carpentry ---------------------------------------------------------------------------------------------------------
/** Moulding on a wall: front and top, underside only where somebody can look up at it. */
export function ledge(f: Frame, m: Finish, x0: number, x1: number, y: number, h: number, d: number, under = y > 1.4, cell = f.fine ? 2.4 : 5): void {
  const n = Math.max(1, Math.round((x1 - x0) / cell));
  for (let i = 0; i < n; i++) {
    const a = x0 + ((x1 - x0) * i) / n, b = x0 + ((x1 - x0) * (i + 1)) / n;
    f.face(m, [a, y, d], [b, y, d], [b, y + h, d], [a, y + h, d]);
    f.face(m, [a, y + h, d], [b, y + h, d], [b, y + h, 0], [a, y + h, 0]);
    if (under) f.face(m, [a, y, 0], [b, y, 0], [b, y, d], [a, y, d]);
  }
}

/** Upright post on a wall, front and cheeks. */
export function post(f: Frame, m: Finish, x: number, y0: number, y1: number, w: number, d: number, z = 0, cell = f.fine ? 2 : 5): void {
  const l = x - w / 2, r = x + w / 2, k = z + d, n = Math.max(1, Math.round((y1 - y0) / cell));
  for (let i = 0; i < n; i++) {
    const a = y0 + ((y1 - y0) * i) / n, b = y0 + ((y1 - y0) * (i + 1)) / n;
    f.face(m, [l, a, k], [r, a, k], [r, b, k], [l, b, k]);
    f.face(m, [r, a, k], [r, a, z], [r, b, z], [r, b, k]);
    f.face(m, [l, a, z], [l, a, k], [l, b, k], [l, b, z]);
  }
}

// --- books ------------------------------------------------------------------------------------------------------------------
type Tone = readonly [number, number, number];
/** Book cloth of the four collections: two leading colours each, the rest is shared. 0 north-east, 1 south-east, 2 south-west, 3 north-west. */
const CLOTHS: readonly (readonly Tone[])[] = [
  [[1.75, 1.0, 0.34], [1.35, 0.6, 0.3], [1.9, 1.5, 0.95]],
  [[0.4, 0.92, 0.5], [0.42, 0.66, 0.42], [1.2, 1.3, 0.75]],
  [[1.45, 0.36, 0.34], [0.95, 0.32, 0.34], [1.7, 1.05, 0.8]],
  [[0.78, 0.46, 1.2], [0.42, 0.5, 1.25], [1.3, 1.1, 1.45]],
];
const COMMON: readonly Tone[] = [[1.1, 0.62, 0.4], [2.0, 1.75, 1.32], [0.44, 0.58, 1.05], [0.62, 0.44, 0.36], [0.8, 0.84, 0.86]];

/**
 * One board of books: blocks of 25-60 cm in changing height, depth and colour. The spines come from the texture of the grate
 * slot, light and shade from the corner colours; a paler block here and there carries a title band.
 */
export function books(f: Frame, id: number, x0: number, x1: number, y: number, h: number, z: number, seed: number): void {
  const unit = f.fine ? 0.42 : 1.1;
  let x = x0;
  for (let i = 0; x < x1 - 0.06; i++) {
    const q = hash(seed, i, id), w = Math.min(x1 - x, unit * (0.62 + 0.76 * q));
    const tone = hash(seed, i, id, 3) < 0.56 ? CLOTHS[id]![Math.floor(hash(seed, i, 5) * 3)]! : COMMON[Math.floor(hash(seed, i, 7) * COMMON.length)]!;
    const top = y + h * (0.64 + 0.3 * hash(seed, i, 9)), d = z - 0.05 * hash(seed, i, 11), k = 0.8 + 0.42 * hash(seed, i, 13);
    const low = tone.map((v) => Math.max(0.3, v * k * 0.72)) as Point, high = tone.map((v) => Math.min(2.5, v * k * 1.08)) as Point;
    const r = x + w - 0.012;
    paint(f, 'grate', [[x, y, d], [r, y, d], [r, top, d], [x, top, d]], [low, low, high, high]);
    if (f.fine && hash(seed, i, 15) < 0.14) f.panel('brassWork', (x + r) / 2, y + (top - y) * 0.78, d + 0.006, r - x, 0.035);
    x += w;
  }
}

/** How far the joinery stands in front of its wall or collider. Everything lies outside of the solid, or the bake would leave it black. */
export const PROUD = 0.1;
/** Bookcase on a wall: back, boards, uprights. Bottom at y0, `rows` boards up to y1. */
export function bookcase(f: Frame, id: number, x0: number, x1: number, y0: number, y1: number, rows: number, seed: number): void {
  const h = (y1 - y0) / rows, back = 0.004, front = PROUD - 0.015;
  f.face('shadow', [x0, y0, back], [x1, y0, back], [x1, y1, back], [x0, y1, back]);
  for (let j = 0; j < rows; j++) {
    const y = y0 + j * h;
    f.face('oakLight', [x0, y, front], [x1, y, front], [x1, y + 0.05, front], [x0, y + 0.05, front]);
    if (f.fine && y < 1.6) f.face('oak', [x0, y + 0.05, front], [x1, y + 0.05, front], [x1, y + 0.05, back], [x0, y + 0.05, back]);
    books(f, id, x0 + 0.02, x1 - 0.02, y + 0.05, h - 0.07, PROUD - 0.035, seed * 31 + j);
  }
  const n = Math.max(1, Math.round((x1 - x0) / 1.35));
  for (let i = 1; i < n; i++) f.panel('oak', x0 + ((x1 - x0) * i) / n, (y0 + y1) / 2, PROUD, 0.07, y1 - y0);
}

// --- signs --------------------------------------------------------------------------------------------------------------------
/** Marks of the collections: 0 charts (compass star), 1 tides (three waves), 2 creatures (nautilus), 3 heavens (moon and star). */
export function mark(f: Frame, id: number, x: number, y: number, z: number, r: number, m: Finish): void {
  const poly = (...p: Flat[]): void => f.face(m, ...p.map(([u, v]): Point => [x + u * r, y + v * r, z]));
  if (id === 0) {
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4, l = i % 2 ? 0.52 : 1, p = (d: number, t: number): Flat => [d * Math.cos(a + t), d * Math.sin(a + t)];
      poly(p(0.17, -Math.PI / 8 - 0.35), p(l, 0), p(0.17, Math.PI / 8 + 0.35));
    }
  } else if (id === 1) {
    for (const v of [-0.58, 0, 0.58]) for (let i = 0; i < 4; i++) {
      const a = -0.96 + i * 0.48, b = a + 0.48, up = i % 2 ? 0.17 : -0.17;
      poly([a, v - up - 0.12], [b, v + up - 0.12], [b, v + up + 0.12], [a, v - up + 0.12]);
    }
  } else if (id === 2) {
    const n = f.fine ? 15 : 10; // a spiral that widens towards its mouth
    const p = (i: number, k: number): Flat => { const a = (i / n) * 3.3 * Math.PI, d = 0.16 + 0.84 * (i / n) ** 1.35; return [d * k * Math.cos(a), d * k * Math.sin(a)]; };
    for (let i = 0; i < n; i++) poly(p(i, 0.66), p(i, 1), p(i + 1, 1), p(i + 1, 0.66));
  } else {
    const n = f.fine ? 8 : 5;
    for (let i = 0; i < n; i++) { // crescent open to the right
      const a = 0.85 + ((2 * Math.PI - 1.7) * i) / n, b = 0.85 + ((2 * Math.PI - 1.7) * (i + 1)) / n;
      const o = (t: number): Flat => [-0.1 + 0.9 * Math.cos(t), 0.9 * Math.sin(t)];
      const k = (t: number): Flat => { const [u, v] = o(t); const l = Math.hypot(u - 0.28, v), g = 0.72 / Math.max(l, 0.72); return [0.28 + (u - 0.28) * g, v * g]; };
      poly(o(a), o(b), k(b), k(a));
    }
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2, p = (d: number, t: number): Flat => [0.42 + d * Math.cos(a + t), d * Math.sin(a + t)];
      poly(p(0.1, -Math.PI / 4), p(0.42, 0), p(0.1, Math.PI / 4), p(0, 0));
    }
  }
}

export const CLOTH: readonly Finish[] = ['clothOchre', 'clothGreen', 'clothWine', 'clothPlum'];

/** Round brass plate with the mark of a collection. */
export function medallion(f: Frame, id: number, x: number, y: number, r: number, lit = false): void {
  const n = f.fine ? 12 : 8, k = r * 0.86;
  f.lathe('z', [x, y, 0], n, [[0, r, 'brassWork'], [0.07, r * 0.96, 'brassHot'], [0.05, k]]);
  f.face(CLOTH[id]!, ...Array.from({ length: n }, (_, i): Point => [x + k * Math.cos((i * 2 * Math.PI) / n), y + k * Math.sin((i * 2 * Math.PI) / n), 0.05]));
  mark(f, id, x, y, 0.056, r * 0.62, lit ? 'readingLamp' : 'vellum');
}

/** Cloth in the colour of a collection on a brass rod, cut to its shape at the foot. */
export function banner(f: Frame, id: number, x: number, y0: number, y1: number, w: number): void {
  const n = f.fine ? 4 : 2, l = x - w / 2, m = CLOTH[id]!;
  const drop = (u: number): number => {
    const v = Math.abs(u - x) / (w / 2);
    return y0 + w * (id === 0 ? 0.42 * v : id === 1 ? 0 : id === 2 ? 0.42 * (1 - Math.sqrt(Math.max(0, 1 - v * v))) : 0.36 * (1 - v));
  };
  for (let i = 0; i < n; i++) {
    const a = l + (w * i) / n, b = l + (w * (i + 1)) / n, za = 0.05 + (i % 2) * 0.05, zb = 0.05 + ((i + 1) % 2) * 0.05;
    f.face(m, [a, drop(a), za], [b, drop(b), zb], [b, y1, zb], [a, y1, za]);
  }
  f.box('brassWork', x, y1 + 0.02, 0.08, w + 0.26, 0.08, 0.1, false);
  mark(f, id, x, y0 + (y1 - y0) * 0.62, 0.112, w * 0.32, 'vellum');
}

// --- lamps ----------------------------------------------------------------------------------------------------------------------
/** Reading lamp on a bracket, one form per collection: 0 lantern, 1 globe, 2 shell, 3 hanging cone. `y` is the middle of the light. */
export function wallLamp(f: Frame, id: number, x: number, y: number, reach = 0.34, s = 1): void {
  const g = place(f, x, y, 0), c: Point = [0, 0, reach], n = f.fine ? 8 : 6;
  g.panel('brassHot', 0, -0.22 * s, 0.02, 0.2 * s, 0.26 * s, 0.05 * s);
  if (id === 0) {
    g.box('brassWork', 0, -0.22 * s, reach / 2, 0.045, 0.045, reach, false);
    g.lathe('y', c, 4, [[-0.19 * s, 0.16 * s, 'readingLamp'], [0.13 * s, 0.16 * s, 'brassHot'], [0.13 * s, 0.21 * s, 'brassWork'], [0.27 * s, 0]]);
    g.lathe('y', c, 4, [[-0.25 * s, 0, 'brassWork'], [-0.24 * s, 0.2 * s, 'brassHot'], [-0.19 * s, 0.2 * s]]);
  } else if (id === 1) {
    g.box('brassWork', 0, -0.22 * s, reach / 2, 0.045, 0.045, reach, false);
    g.lathe('y', c, n, [[-0.24 * s, 0.05 * s, 'brassHot'], [-0.16 * s, 0.12 * s, 'lampShade'], [-0.04 * s, 0.19 * s, 'readingLamp'], [0.1 * s, 0.15 * s, 'readingLamp'], [0.18 * s, 0]]);
  } else if (id === 2) {
    const k = f.fine ? 7 : 5; // a fan of ribs that opens upwards
    for (let i = 0; i < k; i++) {
      const a = Math.PI * (0.06 + (0.88 * i) / k), b = Math.PI * (0.06 + (0.88 * (i + 1)) / k), p = (t: number, d: number, z: number): Point => [-d * Math.cos(t), -0.18 * s + d * Math.sin(t), z];
      g.face(i % 2 ? 'readingLamp' : 'lampShade', p(b, 0.05 * s, 0.05), p(b, 0.36 * s, 0.2), p(a, 0.36 * s, 0.2), p(a, 0.05 * s, 0.05));
    }
    g.box('brassWork', 0, -0.19 * s, 0.09, 0.34 * s, 0.06, 0.18, true);
  } else {
    g.box('brassWork', 0, 0.26 * s, reach / 2, 0.04, 0.04, reach, false);
    g.lathe('y', c, n, [[0.26 * s, 0.03 * s, 'brassHot'], [0.14 * s, 0.06 * s, 'brassWork'], [-0.1 * s, 0.24 * s]]);
    g.lathe('y', c, n, [[-0.1 * s, 0.225 * s, 'readingLamp'], [-0.16 * s, 0.13 * s, 'readingLamp'], [-0.18 * s, 0]].map((r) => r as [number, number, Finish?]).reverse().map(([h, r], i, all): [number, number, Finish?] => (i < all.length - 1 ? [h, r, 'readingLamp'] : [h, r])));
  }
}

/** Lamp for a table: heavy foot, stem, wide shade that glows below. `y` is the table top. */
export function deskLamp(f: Frame, x: number, y: number, z: number): void {
  const c: Point = [x, y, z], n = f.fine ? 8 : 6;
  f.lathe('y', c, n, [[0, 0.13, 'brassWork'], [0.05, 0.1, 'brassHot'], [0.06, 0.022, 'brassHot'], [0.4, 0.022]]);
  f.lathe('y', c, n, [[0.34, 0.24, 'lampShade'], [0.52, 0.09, 'brassWork'], [0.54, 0]]);
  f.lathe('y', c, n, [[0.36, 0, 'readingLamp'], [0.34, 0.24]]);
}

// --- railings --------------------------------------------------------------------------------------------------------------------
/** Balustrade from x0 to x1, 1.1 m high, in a frame whose origin is the walking level: stone kerb, brass rail, turned rods and rings. */
export function balustrade(f: Frame, x0: number, x1: number): void {
  const w = x1 - x0;
  for (const s of signs) {
    const p = (y0: number, y1: number, d: number, m: Finish): void => {
      const q: Point[] = [[x0, y0, s * d], [x1, y0, s * d], [x1, y1, s * d], [x0, y1, s * d]];
      f.face(m, ...(s > 0 ? q : q.reverse()));
    };
    p(0, 0.16, 0.1, 'limePale');
    p(1.02, 1.1, 0.07, 'brassHot');
    if (f.fine) p(0.8, 0.83, 0.012, 'brassWork');
  }
  f.face('limePale', [x0, 0.16, 0.1], [x1, 0.16, 0.1], [x1, 0.16, -0.1], [x0, 0.16, -0.1]);
  f.face('brassHot', [x0, 1.1, 0.07], [x1, 1.1, 0.07], [x1, 1.1, -0.07], [x0, 1.1, -0.07]);
  const n = Math.max(1, Math.round(w / (f.fine ? 0.74 : 1.7)));
  for (let i = 0; i <= n; i++) {
    const end = i === 0 || i === n, x = Math.min(x1 - 0.08, Math.max(x0 + 0.08, x0 + (w * i) / n));
    if (end) {
      f.lathe('y', [x, 0, 0], 4, [[0, 0.1, 'brassWork'], [1.13, 0.1, 'brassHot'], [1.19, 0]]);
      continue;
    }
    const rod: Point[] = [[x - 0.022, 0.16, 0], [x + 0.022, 0.16, 0], [x + 0.022, 1.02, 0], [x - 0.022, 1.02, 0]];
    f.face('brassWork', ...rod);
    f.face('brassWork', ...rod.slice().reverse());
  }
}

/** Marked drop: lit sill along the edge and chevrons pointing over it. Local +Z leads into the open. */
export function dropEdge(f: Frame, w: number): void {
  const top = horizontal(f, 0);
  top.panel('ultraHot', 0, 0.07, 0.014, w - 0.2, 0.07);
  top.panel('brassHot', 0, 0.24, 0.012, w - 0.2, 0.14);
  f.panel('ultra', 0, -0.12, 0.012, w - 0.2, 0.05);
  for (let i = 0; i < (f.fine ? 2 : 1); i++) for (const s of signs) {
    const z = -0.56 - i * 0.34, p: Point[] = [[0, 0.013, z + 0.2], [s * 0.4, 0.013, z - 0.08], [s * 0.4, 0.013, z - 0.24], [0, 0.013, z + 0.04]];
    f.face(i ? 'ultraDim' : 'ultra', ...(s > 0 ? p : p.reverse()));
  }
}

/** Same shape as `addPedestal` (geometry.ts), visible faces only: 44 (Performance 34) instead of 124 triangles for each of the many items. */
export function pedestal(f: Frame): void {
  const n = f.fine ? 10 : 8, ring = (r: number, y: number): Point[] => Array.from({ length: n }, (_, i) => {
    const a = (-i * 2 * Math.PI) / n; // this way round the discs face up
    return [r * Math.cos(a), y, r * Math.sin(a)] as Point;
  });
  const low = ring(0.45, 0), rim = ring(0.45, 0.08);
  for (let i = 0; i < n; i++) f.face('brassWork', low[(i + 1) % n]!, rim[(i + 1) % n]!, rim[i]!, low[i]!);
  f.face('brassHot', ...rim);
  f.face('ultraHot', ...ring(0.4, 0.082));
  f.face('oakDeep', ...ring(0.33, 0.088));
}
