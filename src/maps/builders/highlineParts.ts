// Small tools of the building site: bars between two points, lattice masts, slabs and flat paint.
import { finishOf, Frame, type Finish, type Point } from './steelwork';

/** 0..1, the same for the same pair. */
export function hashed(a: number, b: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Point, b: Point): Point => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Point): Point => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Bar with `sides` flat sides from p to q, `w` across. Without ends: they are hidden or too small to see. */
export function bar(f: Frame, m: Finish, p: Point, q: Point, w: number, sides = 4): void {
  const d = unit(sub(q, p)), u = unit(cross(Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], d)), v = cross(d, u), r = w * (sides === 4 ? 0.7071 : 0.6);
  const at = (o: Point, i: number): Point => { const a = ((i + 0.5) / sides) * Math.PI * 2, c = Math.cos(a) * r, s = Math.sin(a) * r; return [o[0] + u[0] * c + v[0] * s, o[1] + u[1] * c + v[1] * s, o[2] + u[2] * c + v[2] * s]; };
  for (let i = 0; i < sides; i++) f.face(m, at(p, i), at(p, i + 1), at(q, i + 1), at(q, i));
}

/** Square lattice mast from p to q (one axis), `half` from the middle to a chord. */
export function lattice(f: Frame, m: Finish, p: Point, q: Point, half: number, pitch: number): void {
  const axis = [0, 1, 2].find((i) => Math.abs(q[i]! - p[i]!) > 0.01)!, [a, b] = [0, 1, 2].filter((i) => i !== axis) as [number, number], len = q[axis]! - p[axis]!, n = Math.max(1, Math.round(Math.abs(len) / pitch));
  const at = (k: number, i: number): Point => { const o: Point = [...p]; o[axis] = p[axis]! + (len * k) / n; o[a]! += i === 0 || i === 3 ? -half : half; o[b]! += i < 2 ? -half : half; return o; };
  for (let i = 0; i < 4; i++) {
    bar(f, m, at(0, i), at(n, i), half * 0.2);
    for (let k = 0; k < n; k++) {
      const j = (i + 1) % 4;
      bar(f, m, at(k, k % 2 ? i : j), at(k + 1, k % 2 ? j : i), half * 0.1, 3);
      if (f.fine) bar(f, m, at(k, i), at(k, j), half * 0.1, 3);
    }
  }
}

/** The same frame on one clean spot of every texture: cloth, thin bars and painted signs carry no plate joints. */
export function plain(f: Frame): Frame {
  return new Frame((slot, tint, points, tints) => f.emit(slot, tint, points, tints, points.map((): [number, number] => [0.12, 0.12])), f.origin, f.turn, f.fine);
}

/** Uneven tone of a poured floor, the same wherever two cells meet. */
const stain = (x: number, z: number): number => 0.84 + 0.26 * hashed(Math.round(x * 4), Math.round(z * 4));

/** Flat rectangle facing up, or down. */
export function quad(f: Frame, m: Finish, x0: number, x1: number, z0: number, z1: number, y: number, down = false): void {
  const q: Point[] = [[x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0]];
  f.face(m, ...(down ? q.reverse() : q));
}

/** The same in cells of about `cell` metres, so that the baked light has corners to live in. */
export function grid(f: Frame, m: Finish, x0: number, x1: number, z0: number, z1: number, y: number, cell: number, down = false): void {
  const c = f.fine ? cell : cell * 2, nx = Math.max(1, Math.round((x1 - x0) / c)), nz = Math.max(1, Math.round((z1 - z0) / c)), [slot, tint] = finishOf(m);
  if (slot === 'floor' && !down) {
    const at = (i: number, j: number): Point => [x0 + ((x1 - x0) * i) / nx, y, z0 + ((z1 - z0) * j) / nz], tone = (p: Point): Point => { const s = stain(p[0], p[2]); return [tint[0] * s, tint[1] * s, tint[2] * s]; };
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const q = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)]; f.emit(slot, tint, q.map((p) => f.at(...p)), q.map(tone)); }
    return;
  }
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) quad(f, m, x0 + ((x1 - x0) * i) / nx, x0 + ((x1 - x0) * (i + 1)) / nx, z0 + ((z1 - z0) * j) / nz, z0 + ((z1 - z0) * (j + 1)) / nz, y, down);
}

/** Slab with its top at y: top in cells, underside and four sides. */
export function slab(f: Frame, top: Finish, side: Finish, x0: number, x1: number, z0: number, z1: number, y: number, t: number, cell: number): void {
  grid(f, top, x0, x1, z0, z1, y, cell);
  grid(f, side, x0, x1, z0, z1, y - t, cell * 2, true);
  const b = y - t;
  f.face(side, [x0, b, z1], [x1, b, z1], [x1, y, z1], [x0, y, z1]);
  f.face(side, [x1, b, z0], [x0, b, z0], [x0, y, z0], [x1, y, z0]);
  f.face(side, [x1, b, z1], [x1, b, z0], [x1, y, z0], [x1, y, z1]);
  f.face(side, [x0, b, z0], [x0, b, z1], [x0, y, z1], [x0, y, z0]);
}

/** Flat ring (or disc, a = 0) in the xy plane of the frame. */
export function ring(f: Frame, m: Finish, x: number, y: number, z: number, a: number, b: number, n: number): void {
  const at = (r: number, i: number): Point => { const t = (i / n) * Math.PI * 2; return [x + r * Math.cos(t), y + r * Math.sin(t), z]; };
  if (a === 0) {
    for (let i = 0; i < n; i++) f.face(m, [x, y, z], at(b, i), at(b, i + 1));
    return;
  }
  for (let i = 0; i < n; i++) f.face(m, at(a, i), at(b, i), at(b, i + 1), at(a, i + 1));
}
