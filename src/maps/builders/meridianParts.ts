// Small things the observatory of FROST MERIDIAN is made of: lanterns, windows, rails, pads, landing marks, pedestals, pennants.
// Everything here is decoration: no colliders, no effect on navigation.
import { RAIL_BAR, RAIL_H } from '../meridian';
import type { Vec3T } from '../../core/types';
import { add, scale } from './caravanSkin';
import { band, cord, graded, slack, turned } from './caravanParts';
import { horizontal, type Finish, type Frame, type Point } from './steelwork';

const signs = [-1, 1] as const;
const ringOf = (n: number, r: number, y: number, turn = 0): Point[] => Array.from({ length: n }, (_, i): Point => [r * Math.sin((i * 2 * Math.PI) / n + turn), y, r * Math.cos((i * 2 * Math.PI) / n + turn)]);

/** Oil lamp in an iron cage. It hangs from an arm on a wall behind it (`arm` metres) or from a ceiling (arm = 0). */
export function lantern(f: Frame, x: number, y: number, z: number, arm = 0.34): void {
  const g = turned(f, x, y, z);
  if (arm) { g.box('ironwork', 0, 0.36, -arm / 2, 0.05, 0.05, arm, false); g.beam('ironwork', 0, 0.36, 0, 0.24, 0, 0.03, 0.03); } else g.box('ironwork', 0, 0.42, 0, 0.03, 0.36, 0.03, false);
  const top = ringOf(4, 0.17, 0.17, Math.PI / 4), low = ringOf(4, 0.12, -0.14, Math.PI / 4), tip = ringOf(4, 0.05, 0.27, Math.PI / 4);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    g.face('stormLamp', low[i]!, low[j]!, scale(top[j]!, 0.86).map((v, k) => (k === 1 ? 0.17 : v)) as Point, scale(top[i]!, 0.86).map((v, k) => (k === 1 ? 0.17 : v)) as Point);
    g.face('ironDeep', top[i]!, top[j]!, tip[j]!, tip[i]!);
    if (f.fine) cord(g, 'ironDeep', [low[i]![0] * 1.04, low[i]![1], low[i]![2] * 1.04], [top[i]![0], 0.17, top[i]![2]], 0.014, 3);
  }
  g.face('ironDeep', ...ringOf(4, 0.13, -0.14, Math.PI / 4).reverse());
}

/** Tall window with a pointed head, flush on a wall at z = 0: warm panes behind iron bars in a pale frame. */
export function casement(f: Frame, x: number, y0: number, w: number, h: number): void {
  const l = x - w / 2, r = x + w / 2, y1 = y0 + h, tip = y1 + w * 0.42, d = 0.02, cols = f.fine ? 2 : 1, rows = f.fine ? 4 : 2;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const a = l + (w * i) / cols, b = l + (w * (i + 1)) / cols, c = y0 + (h * j) / rows, e = y0 + (h * (j + 1)) / rows, s = 0.72 + 0.34 * (((i * 7 + j * 5 + Math.round(x * 3 + y0)) % 4) / 3);
    graded(f, 'windowWarm', [[a, c, d], [b, c, d], [b, e, d], [a, e, d]], [s, s, s * 0.9, s * 0.9]);
  }
  graded(f, 'windowWarm', [[l, y1, d], [r, y1, d], [x, tip, d]], [0.9, 0.9, 0.6]);
  const bar = (m: Finish, a: readonly [number, number], b: readonly [number, number], k: number, depth: number): void => f.beam(m, a[0], a[1], b[0], b[1], depth / 2, k, depth);
  for (const [a, b] of [[[l, y0], [l, y1]], [[r, y1], [r, y0]], [[l, y1], [x, tip]], [[x, tip], [r, y1]]] as const) bar('granitePale', a, b, 0.16, 0.09);
  f.box('granitePale', x, y0 - 0.06, 0.045, w + 0.4, 0.14, 0.09, false);
  bar('ironDeep', [x, y0], [x, tip - 0.06], 0.05, 0.05);
  for (let j = 1; j <= (f.fine ? 4 : 2); j++) bar('ironDeep', [l, y0 + (h * j) / (f.fine ? 4 : 2)], [r, y0 + (h * j) / (f.fine ? 4 : 2)], 0.04, 0.045);
}

/** Handrail over a clip: brass bar, iron posts with a knob, a chain below it. */
export function rail(f: Frame, a: Vec3T, b: Vec3T): void {
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]), nx = (-(b[2] - a[2]) / l) * 0.05, nz = ((b[0] - a[0]) / l) * 0.05;
  const at = (p: Vec3T, s: number, y: number): Point => [p[0] + nx * s, p[1] + y, p[2] + nz * s], lo = RAIL_H - RAIL_BAR + 0.02;
  f.face('brassOld', at(a, 1, RAIL_H), at(b, 1, RAIL_H), at(b, -1, RAIL_H), at(a, -1, RAIL_H));
  f.face('brassOld', at(a, 1, lo), at(b, 1, lo), at(b, 1, RAIL_H), at(a, 1, RAIL_H));
  f.face('brassOld', at(b, -1, lo), at(a, -1, lo), at(a, -1, RAIL_H), at(b, -1, RAIL_H));
  f.face('brassOld', at(a, -1, lo), at(b, -1, lo), at(b, 1, lo), at(a, 1, lo));
  const n = Math.max(1, Math.round(l / (f.fine ? 1.7 : 3)));
  for (let i = 0; i <= n; i++) {
    const p = add(scale([...a] as Point, 1 - i / n), [...b] as Point, i / n);
    cord(f, 'ironwork', [p[0], p[1] - 0.02, p[2]], [p[0], p[1] + lo, p[2]], 0.034, f.fine ? 4 : 3);
    if (i === n) continue;
    const q = add(scale([...a] as Point, 1 - (i + 1) / n), [...b] as Point, (i + 1) / n);
    for (const y of f.fine ? [0.34, 0.6] : [0.5]) {
      const s = slack([p[0], p[1] + y, p[2]], [q[0], q[1] + y, q[2]], 0.05, f.fine ? 4 : 1);
      for (let k = 0; k + 1 < s.length; k++) cord(f, 'ironDeep', s[k]!, s[k + 1]!, 0.013, 3);
    }
  }
}

/** Pad: a compass rose. Eight rays of signal light in a brass ring; the long ray and two chevrons point along the flight (+z). */
export function rosePad(f: Frame, r: number): void {
  const n = f.fine ? 24 : 12, d = horizontal(f, 0), out = ringOf(n, r + 0.46, 0), rim = ringOf(n, r + 0.38, 0.045), low = ringOf(n, r + 0.2, 0.03);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    f.face('ironwork', out[i]!, out[j]!, rim[j]!, rim[i]!);
    f.face(i % 3 === 0 ? 'brassBright' : 'brassOld', rim[i]!, rim[j]!, low[j]!, low[i]!);
  }
  f.face('ironDeep', ...low);
  band(d, 'rose', 0, 0, 0.036, r - 0.02, r + 0.09, n);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4, long = i % 2 === 0 ? r - 0.1 : (r - 0.1) * 0.62, w = 0.3, at = (k: number, t: number): Point => [k * Math.sin(a + t), i % 2 ? 0.034 : 0.038, k * Math.cos(a + t)];
    f.face(i % 2 ? 'roseDim' : 'rose', at(0, 0), at(r * w, Math.PI / 8), at(long, 0));
    f.face(i % 2 ? 'roseDim' : 'roseHot', at(0, 0), at(long, 0), at(r * w, -Math.PI / 8));
  }
  for (let i = 0; i < 2; i++) for (const s of signs) {
    const z = r + 0.72 + i * 0.32, q: Point[] = [[0, 0.02, z + 0.2], [0, 0.02, z], [s * 0.42, 0.02, z - 0.26], [s * 0.42, 0.02, z - 0.06]];
    f.face(i ? 'roseDim' : 'rose', ...(s > 0 ? q.reverse() : q));
  }
}
/** Where a flight ends: a thin four-pointed star in a broken ring. */
export function landingRose(f: Frame): void {
  const d = horizontal(f, 0), n = 24;
  for (let i = 0; i < 4; i++) band(d, 'roseDim', 0, 0, 0.018, 1.16, 1.27, n, i * 6 + 1, i * 6 + 5);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2, at = (k: number, t: number): Point => [k * Math.sin(a + t), 0.018, k * Math.cos(a + t)];
    f.face('roseDim', at(0.62, 0), at(0.8, -0.14), at(1.04, 0), at(0.8, 0.14));
  }
}
/** Foot of a pickup: an eight-sided stone with a brass ring. */
export function plinth(f: Frame): void {
  const n = f.fine ? 8 : 6, low = ringOf(n, 0.46, 0), rim = ringOf(n, 0.4, 0.07);
  for (let i = 0; i < n; i++) f.face('graniteDeep', low[i]!, low[(i + 1) % n]!, rim[(i + 1) % n]!, rim[i]!);
  f.face('brassOld', ...rim);
  f.face('ironDeep', ...ringOf(n, 0.31, 0.074));
}

/** Rope with pennants between two points. */
export function pennants(f: Frame, a: Point, b: Point, sag: number): void {
  const n = f.fine ? 12 : 7, at = slack(a, b, sag, n);
  for (let i = 0; i < n; i++) {
    const p = at[i]!, q = at[i + 1]!, m: Finish = i % 3 === 1 ? 'whitewash' : i % 3 === 2 ? 'nightBlue' : 'signalRed';
    cord(f, 'ironDeep', p, q, 0.014, 3);
    const u = add(q, p, -1), l = Math.hypot(...u), c: Point = [(p[0] + q[0]) / 2 - (u[2] / l) * 0.1, (p[1] + q[1]) / 2 - 0.52, (p[2] + q[2]) / 2 + (u[0] / l) * 0.1];
    const t: Point[] = [add(p, u, 0.14), c, add(p, u, 0.86)];
    graded(f, m, t, [1, 0.8, 1.05]);
    graded(f, m, t.slice().reverse(), [0.85, 0.7, 0.9]);
  }
}
