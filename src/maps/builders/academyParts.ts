// Gothic masonry, glass, candles, cloth and pictures shared by the rooms of SPELLWICK HALL. Everything here is decoration: no colliders,
// no effect on navigation. A wall frame has +Z pointing into the room; heights and radii are metres.
import type { Vec3T } from '../../core/types';
import { RAIL_BAR, RAIL_H, SCONCE_OUT } from '../academy';
import { hash, paint } from './archiveParts';
import { Frame, horizontal, type Finish, finishOf, type Point } from './steelwork';
import { block, place, signs } from './templeParts';

type XY = readonly [number, number];
/** Draws the half that `academy.ts` describes, then the other one, turned by 180 degrees. `side` tells them apart for their dressing. */
export function halves(f: Frame, draw: (g: Frame, side: 0 | 1) => void): void {
  draw(f, 0);
  draw(place(f, 0, 0, 0, 2), 1);
}
const tone = (m: Finish, k: number): Point => finishOf(m)[1].map((v) => Math.min(2.5, v * k)) as Point;
/** One polygon of a finish with a brightness per corner. */
export function shaded(f: Frame, m: Finish, pts: readonly Point[], k: readonly number[]): void {
  paint(f, finishOf(m)[0], pts, k.map((v) => tone(m, v)));
}

// --- pointed arches ---------------------------------------------------------------------------------------------------------
/** Pointed arch of two circles over (-half..half): t = 0 at the springing on the left, 1 at the crown. Needs rise >= half. */
export function pointed(half: number, rise: number, t: number): XY {
  const c = (rise * rise - half * half) / (2 * half), r = c + half, a = Math.atan2(rise, c) * t;
  return [c - r * Math.cos(a), r * Math.sin(a)];
}

/** Fills the head of a rectangular opening (middle x, half width, head at `top`) down to a pointed arch, through a wall `depth` thick. */
export function archHead(f: Frame, x: number, half: number, top: number, depth: number, m: Finish = 'limestone', trim: Finish = 'limePale'): void {
  const n = f.fine ? 4 : 3, crown = top - 0.12, rise = Math.min(half * 1.15, 1.35), k = Math.max(1, half / (rise * 0.8));
  // Wide openings get a flatter arch: the circles are drawn for `rise`, then stretched sideways.
  const at = (i: number): XY => { const [u, v] = pointed(half / k, rise, i / n); return [u * k, crown - rise + v]; };
  for (const s of signs) {
    const p = (i: number, z: number): Point => { const [u, v] = at(i); return [x + s * u, v, z]; };
    const put = (g: Finish, flip: boolean, ...q: Point[]): void => f.face(g, ...((s > 0) === flip ? q : q.reverse()));
    for (const [z, back] of [[0, false], [-depth, true]] as const) {
      for (let i = 0; i < n; i++) put(m, back, [x - s * half, top, z], p(i, z), p(i + 1, z));
      put(m, back, [x - s * half, top, z], p(n, z), [x, top, z]);
      // Moulding along the arch.
      const d = back ? z - 0.05 : z + 0.05;
      if (f.fine) for (let i = 0; i < n; i++) {
        const [au, av] = at(i), [bu, bv] = at(i + 1), o = 0.17;
        put(trim, back, [x + s * (au - o * 0.8), av + o * 0.45, d], [x + s * au, av, d], [x + s * bu, bv, d], [x + s * (bu - o * 0.7), bv + o * 0.8, d]);
      }
    }
    for (let i = 0; i < n; i++) put(trim, true, p(i, 0), p(i, -depth), p(i + 1, -depth), p(i + 1, 0));
  }
}

/** Dressing of an eight-sided pillar: foot, capital that spreads under the deck, a gilded ring. */
export function pillar(f: Frame, x: number, z: number, r: number, y0: number, y1: number): void {
  const c: Point = [x, y0, z], h = y1 - y0;
  f.lathe('y', c, 8, f.fine ? [[0, r + 0.12, 'limePale'], [0.09, r + 0.12, 'limePale'], [0.34, r + 0.012]] : [[0, r + 0.12, 'limePale'], [0.3, r + 0.012]]);
  f.lathe('y', c, 8, [[h - 0.62, r + 0.012, 'limePale'], [h - 0.12, r + 0.34, 'limePale'], [h, r + 0.34]]);
  if (f.fine) f.lathe('y', c, 8, [[h - 0.76, r + 0.03, 'brassHot'], [h - 0.66, r + 0.03]]);
}

// --- glass ---------------------------------------------------------------------------------------------------------------------
const PANES: readonly Finish[] = ['glassBlue', 'glassViolet', 'glassAmber', 'glassRose', 'glassGreen', 'glassPale'];
/** Tall window with a pointed head on a wall: stone surround, leaded lozenges. It glows, but only faintly. */
export function lancet(f: Frame, x: number, y0: number, y1: number, w: number, seed: number): void {
  const half = w / 2, rise = w * 0.95, spring = y1 - rise, n = f.fine ? 5 : 3, z = 0.03;
  const arc = Array.from({ length: n + 1 }, (_, i) => pointed(half, rise, i / n));
  const right = arc.map(([u, v]): XY => [-u, spring + v]), left = arc.map(([u, v]): XY => [u, spring + v]).reverse();
  f.face('oakDeep', ...([[-half, y0], [half, y0], ...right, ...left.slice(1)] as XY[]).map(([u, v]): Point => [x + u, v, z - 0.015]));
  const rows = Math.max(2, Math.round((spring - y0) / (w * 0.62))), dy = (spring - y0) / rows, g = 0.03;
  for (let j = 0; j < rows; j++) {
    const a = y0 + j * dy, b = a + dy, m = (a + b) / 2, main = PANES[Math.floor(hash(seed, j) * 5)]!, rim = PANES[Math.floor(hash(seed, 9) * 5)]!;
    f.face(j % 2 ? main : 'glassPale', [x, a + g * 2, z], [x + half * 0.62, m, z], [x, b - g * 2, z], [x - half * 0.62, m, z]);
    if (f.fine) for (const s of signs) for (const [v, e] of [[a, 1], [b, -1]] as const) {
      const p: Point[] = [[x + s * (half - g), v + e * g, z], [x + s * (half - g), m - e * g, z], [x + s * (half * 0.62 + g), m - e * g, z], [x + s * g * 2, v + e * g, z]];
      f.face(e > 0 ? rim : main, ...(s * e > 0 ? p : p.reverse()));
    }
  }
  f.face(PANES[Math.floor(hash(seed, 5) * 5)]!, ...([...right.map(([u, v]): XY => [u * 0.86, v + 0.02]), ...left.slice(1).map(([u, v]): XY => [u * 0.86, v + 0.02])]).map(([u, v]): Point => [x + u, v, z]));
  for (const s of signs) block(f, 'limePale', x + s * (half + 0.08), y0, spring, 0.16, 0.1);
  block(f, 'limePale', x, y0 - 0.16, y0, w + 0.5, 0.16);
  for (const s of signs) for (let i = 0; i < n; i++) {
    const [au, av] = arc[i]!, [bu, bv] = arc[i + 1]!, k = 1 + 0.16 / half;
    const p: Point[] = [[x + s * au * k, spring + av * k, 0.1], [x + s * au, spring + av, 0.1], [x + s * bu, spring + bv, 0.1], [x + s * bu * k, spring + bv * k, 0.1]];
    f.face('limePale', ...(s > 0 ? p : p.reverse()));
  }
}

/** Rose window: a star of moonlit glass, two wreaths of petals and a ring of stone. */
export function rose(f: Frame, x: number, y: number, r: number, seed: number): void {
  const n = 12, z = 0.03, p = (a: number, d: number, h = z): Point => [x + d * Math.cos(a), y + d * Math.sin(a), h];
  f.face('oakDeep', ...Array.from({ length: 2 * n }, (_, i) => p((i * Math.PI) / n, r, z - 0.015)));
  for (let i = 0; i < n; i++) {
    const a = (i * 2 * Math.PI) / n, h = Math.PI / n;
    f.face('glassPale', p(a - h * 0.8, r * 0.1), p(a, r * 0.3), p(a + h * 0.8, r * 0.1), p(a, r * 0.03));
    f.face(PANES[(i + seed) % 2 ? 0 : 1]!, p(a - h * 0.86, r * 0.36), p(a, r * 0.62), p(a + h * 0.86, r * 0.36), p(a, r * 0.3));
    f.face(PANES[2 + ((i + seed) % 3)]!, p(a - h * 0.84, r * 0.9), p(a - h * 0.84, r * 0.67), p(a, r * 0.64), p(a + h * 0.84, r * 0.67), p(a + h * 0.84, r * 0.9), p(a, r * 0.95));
    if (f.fine) f.face('glassAmber', p(a + h * 0.55, r * 0.56), p(a + h, r * 0.45), p(a + h * 1.45, r * 0.56), p(a + h, r * 0.65));
  }
  f.lathe('z', [x, y, 0], f.fine ? 24 : 12, [[0, r + 0.26, 'limestone'], [0.14, r + 0.2, 'limePale'], [0.14, r + 0.02, 'limePale'], [0.02, r]]);
}

// --- candles --------------------------------------------------------------------------------------------------------------------
/** Flame: a slim double cone of three sides, `h` high. */
export function flame(f: Frame, x: number, y: number, z: number, h: number): void {
  const r = h * 0.2, ring = [0, 1, 2].map((i): Point => [x + r * Math.cos(i * 2.0944), y + h * 0.3, z + r * Math.sin(i * 2.0944)]);
  for (let i = 0; i < 3; i++) {
    const a = ring[i]!, b = ring[(i + 1) % 3]!;
    f.face('flameTip', a, [x, y + h, z], b);
    f.face('flame', b, [x, y, z], a);
  }
}

/** Wax candle of three sides with its foot at (x, y, z); the wax glows below the flame. `caps`: draw foot (seen from below) and top. */
export function candle(f: Frame, x: number, y: number, z: number, h: number, r: number, caps = true): void {
  const p = (i: number, v: number): Point => [x + r * Math.cos(i * 2.0944 + 0.5), y + v, z + r * Math.sin(i * 2.0944 + 0.5)];
  const [slot, dim] = finishOf('wax'), lit = finishOf('waxLit')[1];
  for (let i = 0; i < 3; i++) paint(f, slot, [p(i + 1, 0), p(i, 0), p(i, h), p(i + 1, h)], [dim, dim, lit, lit]);
  if (caps) { f.face('wax', p(0, 0), p(1, 0), p(2, 0)); f.face('waxLit', p(2, h), p(1, h), p(0, h)); }
  flame(f, x, y + h + 0.015, z, 0.15 + r * 0.9);
}

/** Candle bracket on a wall: `y` is the middle of the flames, which stand SCONCE_OUT from the wall. */
export function sconce(f: Frame, x: number, y: number): void {
  const d = SCONCE_OUT, k = f.fine ? 0.25 : 0.09;
  f.face('brassHot', [x, y - 0.66, 0.03], [x + 0.11, y - 0.42, 0.03], [x + 0.08, y - 0.1, 0.03], [x, y + 0.06, 0.03], [x - 0.08, y - 0.1, 0.03], [x - 0.11, y - 0.42, 0.03]);
  // Arm: a bracket of two cheeks that carries the tray.
  for (const s of signs) {
    const p: Point[] = [[x + s * 0.02, y - 0.6, 0.03], [x + s * 0.02, y - 0.4, d], [x + s * 0.02, y - 0.36, d], [x + s * 0.02, y - 0.36, 0.03]];
    f.face('brassWork', ...(s > 0 ? p.reverse() : p));
  }
  f.box('brassWork', x, y - 0.35, d, k * 2, 0.045, 0.12);
  for (const s of f.fine ? [-1, 0, 1] : [0]) candle(f, x + s * 0.18, y - 0.33, d, s === 0 ? 0.24 : 0.16, 0.036, false);
}

// --- railings --------------------------------------------------------------------------------------------------------------------
/** Handrail on the collision bar from a to b: gilded bar, iron posts with a pointed finial, thin rods. */
export function rail(f: Frame, a: Vec3T, b: Vec3T): void {
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]), ux = (b[0] - a[0]) / l, uz = (b[2] - a[2]) / l;
  const at = (d: number, y: number, w: number): Point => [a[0] + ux * d - uz * w, a[1] + y, a[2] + uz * d + ux * w];
  const side = (m: Finish, d0: number, d1: number, y0: number, y1: number, w: number): void => { // both long sides of an upright strip
    f.face(m, at(d0, y0, w), at(d1, y0, w), at(d1, y1, w), at(d0, y1, w));
    f.face(m, at(d1, y0, -w), at(d0, y0, -w), at(d0, y1, -w), at(d1, y1, -w));
  };
  const w = 0.07, low = RAIL_H - RAIL_BAR;
  side('oakLight', 0, l, low, RAIL_H, w);
  f.face('oakLight', at(0, RAIL_H, w), at(l, RAIL_H, w), at(l, RAIL_H, -w), at(0, RAIL_H, -w));
  if (f.fine) {
    f.face('oak', at(0, low, -w), at(l, low, -w), at(l, low, w), at(0, low, w));
    side('brassWork', 0, l, 0.1, 0.13, 0.012);
  }
  const n = Math.max(1, Math.round(l / (f.fine ? 1.7 : 3)));
  for (let i = 0; i <= n; i++) {
    const d = Math.min(l - 0.05, Math.max(0.05, (l * i) / n)), [x, y, z] = at(d, 0, 0);
    f.lathe('y', [x, y, z], 4, [[0, 0.055, 'brassWork'], [low, 0.05]]);
    f.lathe('y', [x, y, z], 4, [[RAIL_H, 0.07, 'brassHot'], [RAIL_H + 0.18, 0]]);
  }
  if (!f.fine) return;
  const rods = Math.max(2, Math.round(l / 0.7));
  for (let i = 1; i < rods; i++) side('brassWork', (l * i) / rods - 0.011, (l * i) / rods + 0.011, 0, low, 0.002);
}

// --- cloth and signs --------------------------------------------------------------------------------------------------------------
/** The four houses of the school, all of them our own: 0 moth, 1 key, 2 comet, 3 toadstool. */
export const HOUSES: readonly Finish[] = ['housePlum', 'houseTeal', 'houseCopper', 'houseRose'];

/** Badge of a house, about 2r high. */
export function badge(f: Frame, id: number, x: number, y: number, z: number, r: number, m: Finish = 'parchment'): void {
  const poly = (...p: XY[]): void => f.face(m, ...p.map(([u, v]): Point => [x + u * r, y + v * r, z]));
  const both = (...p: XY[]): void => { poly(...p); poly(...p.map(([u, v]): XY => [-u, v]).reverse()); };
  const disc = (u: number, v: number, d: number, n = 8): void => poly(...Array.from({ length: n }, (_, i): XY => [u + d * Math.cos((i * 2 * Math.PI) / n), v + d * Math.sin((i * 2 * Math.PI) / n)]));
  if (id === 0) {
    poly([0, -0.62], [0.11, -0.2], [0.09, 0.42], [-0.09, 0.42], [-0.11, -0.2]);
    both([0.15, -0.02], [0.96, 0.36], [0.82, 0.74], [0.15, 0.34]);
    both([0.15, -0.1], [0.2, -0.62], [0.56, -0.56], [0.74, 0.16]);
    both([0.04, 0.46], [0.09, 0.45], [0.36, 0.92], [0.3, 0.94]);
  } else if (id === 1) {
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5, b = a + Math.PI / 5, p = (t: number, d: number): XY => [d * Math.cos(t), 0.5 + d * Math.sin(t)];
      poly(p(a, 0.24), p(a, 0.46), p(b, 0.46), p(b, 0.24));
    }
    poly([-0.09, -0.95], [0.09, -0.95], [0.09, 0.05], [-0.09, 0.05]);
    poly([0.09, -0.95], [0.46, -0.95], [0.46, -0.76], [0.09, -0.76]);
    poly([0.09, -0.6], [0.34, -0.6], [0.34, -0.42], [0.09, -0.42]);
  } else if (id === 2) {
    disc(0.34, 0.42, 0.34);
    poly([0.1, 0.66], [-0.86, -0.3], [0.02, 0.36]);
    poly([0.04, 0.3], [-0.84, -0.84], [0.22, 0.14]);
    poly([0.26, 0.1], [-0.3, -0.92], [0.5, 0.1]);
  } else {
    poly([-0.92, 0.02], [0.92, 0.02], [0.72, 0.46], [0.34, 0.76], [-0.34, 0.76], [-0.72, 0.46]);
    poly([-0.2, -0.08], [-0.3, -0.86], [0.3, -0.86], [0.2, -0.08]);
  }
}

/** Long cloth of a house on a brass rod, swallow-tailed, with a gilded hem. */
export function banner(f: Frame, id: number, x: number, y0: number, y1: number, w: number): void {
  const n = f.fine ? 4 : 2, l = x - w / 2, m = HOUSES[id]!, foot = (u: number): number => y0 + w * 0.42 * (1 - Math.abs(u - x) / (w / 2));
  for (let i = 0; i < n; i++) {
    const a = l + (w * i) / n, b = l + (w * (i + 1)) / n, za = 0.05 + (i % 2) * 0.05, zb = 0.05 + ((i + 1) % 2) * 0.05;
    shaded(f, m, [[a, foot(a), za], [b, foot(b), zb], [b, y1, zb], [a, y1, za]], [0.72, 0.72, 1.12, 1.12]);
    f.face('carpetTrim', [a, foot(a), za + 0.006], [b, foot(b), zb + 0.006], [b, foot(b) + 0.09, zb + 0.006], [a, foot(a) + 0.09, za + 0.006]);
  }
  f.box('brassHot', x, y1 + 0.02, 0.08, w + 0.24, 0.07, 0.09, false);
  badge(f, id, x, y0 + (y1 - y0) * 0.6, 0.112, w * 0.34);
}

type Shape = readonly [tone: Point, ...outline: XY[]];
const NIGHT: Point = [0.3, 0.34, 0.9], DUSK: Point = [1.7, 0.8, 0.6], MEADOW: Point = [0.4, 0.7, 0.36], IVORY: Point = [2.2, 2, 1.6], INK: Point = [0.3, 0.26, 0.34], EMBER: Point = [2.3, 1.2, 0.35], ROSE: Point = [1.6, 0.55, 0.6];
/** Painted motifs in a field of -1..1 x -1..1: moon over hills, owl, pointed hat, sailing ship, cat before a moon, bottle and book. */
const PICTURES: readonly { sky: readonly [Point, Point]; shapes: readonly Shape[] }[] = [
  { sky: [DUSK, NIGHT], shapes: [[IVORY, [0.2, 0.62], [0.36, 0.36], [0.62, 0.36], [0.76, 0.62], [0.62, 0.86], [0.36, 0.86]], [[0.34, 0.4, 0.62], [-1, -0.2], [-1, -1], [1, -1], [1, 0.1], [0.3, -0.3], [-0.4, 0.24]], [MEADOW, [-1, -0.62], [-1, -1], [1, -1], [1, -0.4], [0, -0.7]]] },
  { sky: [[0.5, 0.42, 0.34], [0.9, 0.7, 0.44]], shapes: [[[0.9, 0.62, 0.42], [-0.46, -0.6], [0.46, -0.6], [0.6, 0.2], [0.5, 0.78], [0.2, 0.6], [-0.2, 0.6], [-0.5, 0.78], [-0.6, 0.2]], [IVORY, [-0.4, 0.34], [-0.22, 0.14], [-0.04, 0.34], [-0.22, 0.54]], [IVORY, [0.04, 0.34], [0.22, 0.14], [0.4, 0.34], [0.22, 0.54]], [EMBER, [0, 0.02], [0.1, 0.22], [-0.1, 0.22]], [INK, [-0.8, -0.66], [0.8, -0.74], [0.8, -0.6], [-0.8, -0.54]]] },
  { sky: [[0.34, 0.5, 0.5], [0.6, 0.86, 0.8]], shapes: [[INK, [-0.86, -0.56], [0.86, -0.56], [0.6, -0.36], [-0.6, -0.36]], [[0.36, 0.3, 0.66], [-0.5, -0.36], [0.5, -0.36], [0.2, 0.3], [0.44, 0.84], [-0.16, 0.42]], [EMBER, [-0.49, -0.36], [0.49, -0.36], [0.42, -0.2], [-0.42, -0.2]]] },
  { sky: [[0.8, 0.9, 1.1], [1.6, 1.3, 1.1]], shapes: [[[0.3, 0.5, 0.8], [-1, -1], [1, -1], [1, -0.5], [-1, -0.5]], [[0.7, 0.42, 0.3], [-0.6, -0.36], [-0.44, -0.66], [0.44, -0.66], [0.66, -0.36]], [IVORY, [0.04, -0.28], [0.6, -0.28], [0.04, 0.72]], [ROSE, [-0.04, -0.28], [-0.04, 0.56], [-0.5, -0.28]]] },
  { sky: [NIGHT, [0.5, 0.42, 1.2]], shapes: [[IVORY, ...Array.from({ length: 10 }, (_, i): XY => [0.62 * Math.cos(i * 0.6283), 0.14 + 0.62 * Math.sin(i * 0.6283)])], [INK, [-0.36, -0.8], [0.36, -0.8], [0.3, -0.2], [0.24, 0.16], [0.26, 0.46], [0.1, 0.32], [-0.1, 0.32], [-0.26, 0.46], [-0.24, 0.16], [-0.3, -0.2]], [INK, [0.3, -0.8], [0.8, -0.7], [0.74, -0.2], [0.62, -0.2], [0.64, -0.58], [0.3, -0.66]]] },
  { sky: [[0.62, 0.36, 0.4], [1.1, 0.72, 0.62]], shapes: [[[0.6, 0.36, 0.26], [-1, -1], [1, -1], [1, -0.56], [-1, -0.56]], [[0.36, 1.6, 0.8], [-0.62, -0.56], [0, -0.56], [0.06, -0.1], [-0.2, 0.2], [-0.2, 0.56], [-0.42, 0.56], [-0.42, 0.2], [-0.68, -0.1]], [IVORY, [0.16, -0.56], [0.84, -0.56], [0.84, -0.36], [0.16, -0.36]], [ROSE, [0.2, -0.36], [0.78, -0.36], [0.78, -0.16], [0.2, -0.16]]] },
];
/** Painting in a gilded frame, w x h with its middle at (x, y). */
export function portrait(f: Frame, id: number, x: number, y: number, w: number, h: number): void {
  const { sky, shapes } = PICTURES[id % PICTURES.length]!, e = 0.08, z = 0.03;
  const at = ([u, v]: XY, d: number): Point => [x + (u * w) / 2, y + (v * h) / 2, d];
  paint(f, 'hazard', [at([-1, -1], z), at([1, -1], z), at([1, 1], z), at([-1, 1], z)], [sky[0], sky[0], sky[1], sky[1]]);
  shapes.forEach(([t, ...o], i) => {
    // Any winding will do in the lists above; here it is made to face the room. Hollow outlines are cut into a fan around their middle.
    let area = 0;
    o.forEach((p, k) => { const q = o[(k + 1) % o.length]!; area += p[0] * q[1] - q[0] * p[1]; });
    const ring = area > 0 ? o : o.slice().reverse(), mid: XY = [ring.reduce((a, p) => a + p[0], 0) / ring.length, ring.reduce((a, p) => a + p[1], 0) / ring.length], d = z + 0.004 + i * 0.004;
    ring.forEach((p, k) => paint(f, 'hazard', [at(p, d), at(ring[(k + 1) % ring.length]!, d), at(mid, d)], [t, t, t]));
  });
  for (const s of signs) {
    // Bevelled frame: a sloping face inwards and the outer edge.
    const u = (v: number, d: number): Point[] => [[x + s * (w / 2), y - h / 2, 0.034], [x + s * (w / 2 + v), y - h / 2 - v, d], [x + s * (w / 2 + v), y + h / 2 + v, d], [x + s * (w / 2), y + h / 2, 0.034]];
    const q = u(e, 0.075), o: Point[] = [q[1]!, [q[1]![0], q[1]![1], 0], [q[2]![0], q[2]![1], 0], q[2]!];
    f.face('brassHot', ...(s > 0 ? q : q.reverse()));
    f.face('brassWork', ...(s > 0 ? o : o.reverse()));
    const b: Point[] = [[x - w / 2, y + s * (h / 2), 0.034], [x + w / 2, y + s * (h / 2), 0.034], [x + w / 2 + e, y + s * (h / 2 + e), 0.075], [x - w / 2 - e, y + s * (h / 2 + e), 0.075]];
    f.face('brassHot', ...(s > 0 ? b : b.reverse()));
  }
}

// --- floor signs -------------------------------------------------------------------------------------------------------------------
/** Same shape as `addPedestal` (geometry.ts), visible faces only. */
export function pedestal(f: Frame): void {
  const n = 8, ring = (r: number, y: number): Point[] => Array.from({ length: n }, (_, i) => {
    const a = (-i * 2 * Math.PI) / n;
    return [r * Math.cos(a), y, r * Math.sin(a)] as Point;
  });
  const low = ring(0.45, 0), rim = ring(0.45, 0.08);
  for (let i = 0; i < n; i++) f.face('brassWork', low[(i + 1) % n]!, rim[(i + 1) % n]!, rim[i]!, low[i]!);
  f.face('limePale', ...rim);
  f.face('brassHot', ...ring(0.4, 0.082));
  f.face('oakDeep', ...ring(0.33, 0.088));
}

/** Low ring of stone around a pad with the eight phases of the moon; `yaw` shows which way it throws (0 = -z). */
export function moonDial(f: Frame, r: number, yaw: number): void {
  const n = f.fine ? 24 : 12, top = horizontal(f, 0);
  f.lathe('y', [0, 0, 0], n, [[0, r + 0.32, 'limePale'], [0.05, r + 0.28, 'limePale'], [0.05, r + 0.03, 'limePale'], [0.012, r]]);
  for (let i = 0; i < 8; i++) {
    const a = Math.PI / 2 + yaw + (i * Math.PI) / 4, c = r + 0.155, s = 0.085 + 0.025 * Math.cos(i * 0.785);
    top.face(i === 0 ? 'moonbeam' : 'moonDim', ...Array.from({ length: 6 }, (_, k): Point => [c * Math.cos(a) + s * Math.cos(k * 1.0472), c * Math.sin(a) + s * Math.sin(k * 1.0472), 0.056]));
  }
}

/** Iron rim of a sunken cauldron with brew that turns slowly (`levelAnim` in materials.ts). */
export function cauldron(f: Frame, r: number): void {
  const n = f.fine ? 20 : 12;
  f.lathe('y', [0, 0, 0], n, [[0, r + 0.34, 'castIron'], [0.07, r + 0.26, 'castIron'], [0.085, r + 0.14, 'brassWork'], [0.085, r + 0.05, 'castIron'], [0.02, r]]);
  const top = horizontal(f, 0.024);
  top.face('brew', ...Array.from({ length: n }, (_, i): Point => [r * Math.cos((i * 2 * Math.PI) / n), r * Math.sin((i * 2 * Math.PI) / n), 0]));
}

/** Crescent on the floor where a pad drops you. */
export function landing(f: Frame, yaw: number): void {
  const g = horizontal(f, 0.013), n = f.fine ? 8 : 5, r = 0.62;
  for (let i = 0; i < n; i++) {
    const p = (k: number, inner: boolean): Point => {
      const a = yaw - 0.9 + ((Math.PI + 1.8) * k) / n, d = inner ? r - 0.16 * Math.sin((Math.PI * k) / n) - 0.005 : r;
      return [d * Math.cos(a), d * Math.sin(a), 0];
    };
    g.face('moonDim', p(i, true), p(i, false), p(i + 1, false), p(i + 1, true));
  }
}
