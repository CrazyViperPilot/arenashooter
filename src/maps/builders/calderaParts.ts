// Small things the station of DEEP CALDERA is made of: numerals, signs of the levels, pads, landing marks, pedestals, plated faces.
// Everything here is decoration: no colliders, no effect on navigation.
import { add, cross, dot, hash, scale, type PrimFace, type Skin, unit } from './caravanSkin';
import { overlap } from './calderaSkin';
import { band, disc } from './caravanParts';
import type { P2 } from '../caldera';
import { finishOf, horizontal, type Finish, type Frame, type Point } from './steelwork';

export interface PlateStyle {
  cell: readonly [number, number];
  finish: Finish;
  /** Spread of the shade from plate to plate. */
  spread?: number;
  /** Own colour factor of a corner, for soot and scorched feet. */
  shade?: (p: Point) => Point | number;
}
/** Plates a flat face with a grid that runs along x and z on level ground and along the face elsewhere. */
export function plated(skin: Skin, face: PrimFace, style: PlateStyle): void {
  const { pts, n } = face, k = skin.fine ? 1 : 1.7, [su, sv] = [style.cell[0] * k, style.cell[1] * k], [slot, tint] = finishOf(style.finish);
  let u: Point = [1, 0, 0];
  if (Math.abs(n[1]) < 0.9999) { u = unit(cross([0, 1, 0], n)); if (u[0] + u[2] * 0.5 < 0) u = scale(u, -1); }
  else {
    // Along the longest edge, so that skew bridges are plated straight.
    let best = 0;
    pts.forEach((p, i) => { const d = add(pts[(i + 1) % pts.length]!, p, -1), l = Math.hypot(...d); if (l > best + 0.01) { best = l; u = scale(d, 1 / l); } });
    if (u[0] + u[2] * 0.5 < 0) u = scale(u, -1);
  }
  const v = cross(n, u), d = dot(n, pts[0]!), flat = pts.map((p): P2 => [dot(p, u), dot(p, v)]);
  const us = flat.map((p) => p[0]), vs = flat.map((p) => p[1]), u0 = Math.min(...us), v0 = Math.min(...vs), wide = Math.max(...us) - u0, tall = Math.max(...vs) - v0;
  const nu = Math.max(1, Math.round(wide / su)), nv = Math.max(1, Math.round(tall / sv));
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = u0 + (wide * i) / nu, b = u0 + (wide * (i + 1)) / nu, c = v0 + (tall * j) / nv, e = v0 + (tall * (j + 1)) / nv;
    const cell = overlap([[a, c], [b, c], [b, e], [a, e]], flat);
    if (cell.length < 3) continue;
    const world = cell.map(([x, y]): Point => add(add(scale(n, d), u, x), v, y)), mid = scale(world.reduce((s, p) => add(s, p)), 1 / world.length);
    if (skin.cull && skin.buried(mid, n) && world.every((p) => skin.buried(add(p, add(mid, p, -1), 0.06), n))) continue;
    const s = 1 + (style.spread ?? 0) * (2 * hash(i * 7 + mid[0] * 5, j * 3 + mid[2] * 5, mid[1] * 5) - 1);
    skin.emit(slot, tint, world, world.map((p) => { const q = style.shade?.(p) ?? 1, t = typeof q === 'number' ? [q, q, q] : q; return [tint[0] * s * t[0]!, tint[1] * s * t[1]!, tint[2] * s * t[2]!]; }), cell.map(([x, y]) => [x / 2, y / 2]));
  }
}

type Shape = readonly (readonly [number, number])[];
/** Stencilled numerals on a field of 4 x 6, cut from convex plates with slanted corners. */
const TOP: Shape = [[0, 5], [4, 5], [4, 5.4], [3.4, 6], [0.6, 6], [0, 5.4]], FOOT: Shape = [[0.6, 0], [3.4, 0], [4, 0.6], [4, 1], [0, 1], [0, 0.6]];
const NUMERALS: readonly (readonly Shape[])[] = [
  [[[1.5, 0], [2.7, 0], [2.7, 6], [1.9, 6], [1.5, 5.6]], [[0.4, 4], [1.5, 4.6], [1.5, 5.6], [0.4, 5]], [[0.5, 0], [1.5, 0], [1.5, 0.9], [0.5, 0.9]], [[2.7, 0], [3.7, 0], [3.7, 0.9], [2.7, 0.9]]],
  [TOP, [[2.9, 3.6], [4, 3.6], [4, 5], [2.9, 5]], [[0, 1], [1.5, 1], [4, 3.6], [2.6, 3.6]], [[0, 0], [4, 0], [4, 1], [0, 1]]],
  [TOP, [[2.9, 3.4], [3.6, 3.1], [4, 3.6], [4, 5], [2.9, 5]], [[1.2, 2.6], [2.9, 2.6], [3.6, 3.1], [2.9, 3.4], [2.9, 3.5], [1.2, 3.5]], [[2.9, 1], [4, 1], [4, 2.6], [3.6, 3.1], [2.9, 2.6]], FOOT],
  [[[2.4, 0], [3.5, 0], [3.5, 6], [2.4, 6]], [[0, 1.3], [2.4, 1.3], [2.4, 2.3], [0, 2.3]], [[3.5, 1.3], [4.2, 1.3], [4.2, 2.3], [3.5, 2.3]], [[0, 2.3], [1.1, 2.3], [2.4, 4.6], [2.4, 6], [2.1, 6]]],
  [[[0, 5], [4, 5], [4, 6], [0, 6]], [[0, 2.7], [1.1, 2.7], [1.1, 5], [0, 5]], [[1.1, 2.7], [4, 2.7], [4, 3.1], [3.4, 3.7], [1.1, 3.7]], [[2.9, 1], [4, 1], [4, 2.7], [2.9, 2.7]], FOOT],
  [TOP, [[0, 1], [1.1, 1], [1.1, 5], [0, 5]], [[1.1, 2.7], [4, 2.7], [4, 3.1], [3.4, 3.7], [1.1, 3.7]], [[2.9, 1], [4, 1], [4, 2.7], [2.9, 2.7]], FOOT],
];
/** Signs on a field of 4 x 4: waves, pump wheel, needle, flask, ring, crown. */
const wave = (y: number): Shape[] => [0, 1, 2, 3].map((i): Shape => { const a = i % 2 ? 0.7 : 0, b = i % 2 ? 0 : 0.7; return [[i, y + a], [i + 1, y + b], [i + 1, y + b + 0.6], [i, y + a + 0.6]]; });
const SIGNS: readonly (readonly Shape[])[] = [
  [...wave(0.2), ...wave(1.4), ...wave(2.6)],
  [0, 1, 2].map((i): Shape => { const t = (i * 2 * Math.PI) / 3 + 0.5, at = (r: number, a: number): [number, number] => [2 + r * Math.cos(t + a), 2 + r * Math.sin(t + a)]; return [at(0.45, 0), at(2, -0.15), at(2.05, 0.55), at(1.1, 0.95), at(0.45, 1.5)]; }),
  [[[1.5, 0], [2.5, 0], [2.2, 4], [1.8, 4]], [[0.1, 1.5], [1.38, 1.5], [1.42, 2], [0.1, 2]], [[2.62, 1.5], [3.9, 1.5], [3.9, 2], [2.58, 2]]],
  [[[1.3, 3.5], [2.7, 3.5], [2.7, 4], [1.3, 4]], [[1.5, 2.4], [2.5, 2.4], [2.5, 3.5], [1.5, 3.5]], [[0.1, 0.4], [0.5, 0], [3.5, 0], [3.9, 0.4], [2.5, 2.4], [1.5, 2.4]]],
  Array.from({ length: 6 }, (_, i): Shape => { const at = (r: number, a: number): [number, number] => [2 + r * Math.cos((a * Math.PI) / 3), 2 + r * Math.sin((a * Math.PI) / 3)]; return [at(1.25, i + 0.08), at(2, i + 0.05), at(2, i + 0.95), at(1.25, i + 0.92)]; }),
  [[[0, 0], [4, 0], [4, 0.9], [0, 0.9]], [[0, 1.1], [1.3, 1.1], [0, 3.4]], [[1, 1.1], [3, 1.1], [2, 4]], [[2.7, 1.1], [4, 1.1], [4, 3.4]]],
];
const shapes = (f: Frame, m: Finish, list: readonly Shape[], x: number, y: number, z: number, k: number): void => {
  for (const s of list) f.face(m, ...s.map(([a, b]): Point => [x + (a - 2) * k, y + b * k, z]));
};
/** Numeral of a level 1 to 6 with its foot at `y`, `h` metres high. */
export const numeral = (f: Frame, level: number, x: number, y: number, z: number, h: number, m: Finish): void => shapes(f, m, NUMERALS[level - 1]!, x, y, z, h / 6);
export const sign = (f: Frame, level: number, x: number, y: number, z: number, h: number, m: Finish): void => shapes(f, m, SIGNS[level - 1]!, x, y, z, h / 4);

/** Enamelled board: numeral, sign and an olive foot. Faces +z, foot at y. */
export function board(f: Frame, level: number, x: number, y: number, z: number, h: number): void {
  const w = h * 1.36;
  f.box('stationDeep', x, y + h / 2, z + 0.02, w + 0.14, h + 0.14, 0.04, false);
  f.panel('shieldPale', x, y + h / 2, z + 0.045, w, h, h * 0.08);
  numeral(f, level, x - w * 0.23, y + h * 0.18, z + 0.052, h * 0.66, 'stationDeep');
  sign(f, level, x + w * 0.24, y + h * 0.36, z + 0.052, h * 0.4, 'stationDeep');
  f.box('olivineDim', x + w * 0.24, y + h * 0.2, z + 0.052, h * 0.4, h * 0.05, 0);
}

const ringOf = (n: number, r: number, y: number, turn = 0): Point[] => Array.from({ length: n }, (_, i): Point => [r * Math.sin((i * 2 * Math.PI) / n + turn), y, r * Math.cos((i * 2 * Math.PI) / n + turn)]);
/** Pad: a hexagonal plate with a cut olivine in the middle, two bright rings, and three chevrons in the direction of the flight (+z of the frame). */
export function olivinePad(f: Frame, r: number): void {
  const n = f.fine ? 18 : 12, d = horizontal(f, 0), hex = (k: number, y: number): Point[] => ringOf(6, k, y);
  const out = hex(r + 0.62, 0), rim = hex(r + 0.5, 0.045), low = hex(r + 0.34, 0.03);
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6;
    f.face('stationIron', out[i]!, out[j]!, rim[j]!, rim[i]!);
    f.face('shieldPale', rim[i]!, rim[j]!, low[j]!, low[i]!);
  }
  f.face('stationDeep', ...low);
  band(d, 'olivine', 0, 0, 0.036, r - 0.07, r + 0.04, n);
  band(d, 'olivineDim', 0, 0, 0.036, r * 0.55, r - 0.12, n);
  // Cut stone: six facets around a table, flat enough to walk over.
  const foot = hex(r * 0.46, 0.034), table = hex(r * 0.26, 0.085);
  for (let i = 0; i < 6; i++) { const j = (i + 1) % 6; f.face(i % 2 ? 'olivine' : 'olivineHot', foot[i]!, foot[j]!, table[j]!, table[i]!); }
  f.face('olivineHot', ...table);
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
    const z = r + 0.86 + i * 0.32, q: Point[] = [[0, 0.02, z + 0.2], [0, 0.02, z], [s * 0.42, 0.02, z - 0.26], [s * 0.42, 0.02, z - 0.06]];
    f.face(i === 1 ? 'olivine' : 'olivineDim', ...(s > 0 ? q.reverse() : q));
  }
}
/** Where a flight ends: the outline of the pad's hexagon in three pieces. */
export function landingMark(f: Frame): void {
  const at = (r: number, t: number): Point => { const a = (t * Math.PI) / 3; return [r * Math.sin(a), 0.014, r * Math.cos(a)]; };
  for (let i = 0; i < 6; i++) {
    const p = (r: number, k: number): Point => add(scale(at(r, i), 1 - k), at(r, i + 1), k);
    f.face('olivineDim', p(1.32, 0.12), p(1.32, 0.88), p(1.2, 0.88), p(1.2, 0.12));
  }
  disc(horizontal(f, 0), 'olivineDim', 0, 0, 0.014, 0.16, 6);
}
/** Foot of a pickup: a drill core of basalt in a pale collar. */
export function socket(f: Frame): void {
  const low = ringOf(6, 0.46, 0), rim = ringOf(6, 0.4, 0.07);
  for (let i = 0; i < 6; i++) f.face('station', low[i]!, low[(i + 1) % 6]!, rim[(i + 1) % 6]!, rim[i]!);
  f.face('heatShield', ...rim);
  f.face('stationDeep', ...ringOf(6, 0.31, 0.074));
}
