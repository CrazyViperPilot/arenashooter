// Small things the wreck and the trading post of the LAST CARAVAN are made of: ropes, cloth, plates with a graded colour, signs,
// engine pads and pedestals. Everything here is decoration: no colliders, no effect on navigation.
import { add, cross, mul, unit } from './caravanSkin';
import { finishOf, Frame, type Finish, type Point } from './steelwork';

export const signs = [-1, 1] as const;

/** Frame turned by any yaw, the same way round as `obb`: x along the long side. */
export function turned(f: Frame, x: number, y: number, z: number, yawDeg = 0): Frame {
  const c = Math.cos((yawDeg * Math.PI) / 180), s = Math.sin((yawDeg * Math.PI) / 180);
  return new Frame((m, t, p, v, uv) => f.emit(m, t, p.map(([a, b, d]) => f.at(x + a * c + d * s, y + b, z - a * s + d * c)), v, uv), [0, 0, 0], 0, f.fine);
}

/** A face with its own shade at every corner. */
export function graded(f: Frame, m: Finish, pts: Point[], shades: readonly (number | Point)[]): void {
  const [slot, tint] = finishOf(m);
  const low = slot === 'trim' || slot === 'accent' ? 0.3 : 0; // lamps are not baked, nothing else keeps them in the range of the bake
  f.emit(slot, tint, pts.map((p) => f.at(...p)), shades.map((k) => mul(tint, typeof k === 'number' ? [k, k, k] : k).map((c) => Math.max(low, c)) as Point));
}
/** Cloth, a torn plate or a leaf of paint: seen from both sides. */
export function sheet(f: Frame, m: Finish, pts: Point[], shades?: readonly number[]): void {
  const s = shades ?? pts.map(() => 1);
  graded(f, m, pts, s);
  graded(f, m, pts.slice().reverse(), s.slice().reverse().map((k) => k * 0.86));
}

/** Thin bar between any two points, open at the ends. */
export function cord(f: Frame, m: Finish, a: Point, b: Point, r: number, sides = 3): void {
  const d = unit(add(b, a, -1)), u = unit(cross(Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], d)), v = cross(d, u);
  const at = (p: Point, i: number): Point => { const t = (i / sides) * 2 * Math.PI + 0.5; return add(add(p, u, r * Math.cos(t)), v, r * Math.sin(t)); };
  for (let i = 0; i < sides; i++) f.face(m, at(a, i), at(a, i + 1), at(b, i + 1), at(b, i));
}
/** Points of a slack rope. */
export const slack = (a: Point, b: Point, sag: number, n: number): Point[] =>
  Array.from({ length: n + 1 }, (_, i): Point => { const t = i / n; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t), a[2] + (b[2] - a[2]) * t]; });
export function rope(f: Frame, m: Finish, a: Point, b: Point, sag: number, r: number, n: number, sides = 3): Point[] {
  const at = slack(a, b, sag, f.fine ? n : Math.max(1, Math.ceil(n / 2)));
  for (let i = 0; i + 1 < at.length; i++) cord(f, m, at[i]!, at[i + 1]!, r, sides);
  return at;
}

/** Upright box on the ground or a deck, without its bottom. */
export function crate(f: Frame, m: Finish, x: number, y0: number, z: number, w: number, h: number, d: number): void {
  const l = x - w / 2, r = x + w / 2, a = z - d / 2, b = z + d / 2, y1 = y0 + h;
  f.face(m, [l, y0, b], [r, y0, b], [r, y1, b], [l, y1, b]);
  f.face(m, [r, y0, a], [l, y0, a], [l, y1, a], [r, y1, a]);
  f.face(m, [r, y0, b], [r, y0, a], [r, y1, a], [r, y1, b]);
  f.face(m, [l, y0, a], [l, y0, b], [l, y1, b], [l, y1, a]);
  f.face(m, [l, y1, b], [r, y1, b], [r, y1, a], [l, y1, a]);
}

/** Disc that faces +z of the frame. */
export const disc = (f: Frame, m: Finish, x: number, y: number, z: number, r: number, n: number): void =>
  f.face(m, ...Array.from({ length: n }, (_, i): Point => [x + r * Math.cos((i * 2 * Math.PI) / n), y + r * Math.sin((i * 2 * Math.PI) / n), z]));
/** Flat ring that faces +z. */
export function band(f: Frame, m: Finish, x: number, y: number, z: number, r0: number, r1: number, n: number, from = 0, to = n): void {
  for (let i = from; i < to; i++) {
    const a = (i * 2 * Math.PI) / n, b = ((i + 1) * 2 * Math.PI) / n;
    const p = (r: number, t: number): Point => [x + r * Math.cos(t), y + r * Math.sin(t), z];
    f.face(m, p(r0, a), p(r1, a), p(r1, b), p(r0, b));
  }
}

export type Sign = 'bow' | 'stern' | 'market' | 'water';
const CLOTH: Record<Sign, readonly [Finish, Finish]> = { bow: ['petrol', 'bone'], stern: ['tar', 'bone'], market: ['madder', 'saffron'], water: ['canvas', 'petrol'] };
/** Emblem about 1.2 m high, in the plane z: chevrons, engine ring, scales, drop. */
export function emblem(f: Frame, sign: Sign, x: number, y: number, z: number, k: number, m: Finish): void {
  const n = f.fine ? 12 : 8, q = (...p: [number, number][]): void => f.face(m, ...p.map(([a, b]): Point => [x + a * k, y + b * k, z]));
  if (sign === 'bow') for (const o of [-0.34, 0.06]) {
    q([-0.5, o - 0.06], [0, o + 0.36], [0, o + 0.6], [-0.5, o + 0.18]);
    q([0, o + 0.36], [0.5, o - 0.06], [0.5, o + 0.18], [0, o + 0.6]);
  } else if (sign === 'stern') {
    band(f, m, x, y, z, 0.36 * k, 0.54 * k, n);
    disc(f, m, x, y, z, 0.17 * k, 6);
  } else if (sign === 'market') {
    q([-0.05, -0.55], [0.05, -0.55], [0.05, 0.55], [-0.05, 0.55]);
    q([-0.55, 0.3], [0.55, 0.3], [0.55, 0.4], [-0.55, 0.4]);
    q([-0.25, -0.62], [0.25, -0.62], [0.12, -0.5], [-0.12, -0.5]);
    for (const s of signs) q([s * 0.42 - 0.26, -0.08], [s * 0.42 - 0.12, -0.24], [s * 0.42 + 0.12, -0.24], [s * 0.42 + 0.26, -0.08], [s * 0.42, 0.3]);
  } else {
    const p = Array.from({ length: n }, (_, i): [number, number] => { const t = Math.PI * (0.86 + (1.28 * i) / (n - 1)); return [0.4 * Math.cos(t), -0.2 + 0.4 * Math.sin(t)]; });
    q(...p, [0, 0.62]);
  }
}
/** Long cloth on a wall: +z looks into the arena, hung from a pole at `y1`. `w` wide, folds of 5 cm. */
export function banner(f: Frame, sign: Sign, w: number, y0: number, y1: number, d = 0.05): void {
  const [cloth, paint] = CLOTH[sign], n = f.fine ? 4 : 2, rows = f.fine ? 3 : 2;
  const z = (i: number, j: number): number => d + (i % 2 ? 0.035 : 0) * (0.3 + 0.7 * (1 - j / rows));
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
    const x = (k: number): number => -w / 2 + (w * k) / n, y = (k: number, c: number): number => y0 + ((y1 - y0) * k) / rows - (k === 0 && c % 2 ? 0.22 : 0);
    const s = i % 2 ? 0.86 : 1.06;
    graded(f, cloth, [[x(i), y(j, i), z(i, j)], [x(i + 1), y(j, i + 1), z(i + 1, j)], [x(i + 1), y(j + 1, i + 1), z(i + 1, j + 1)], [x(i), y(j + 1, i), z(i, j + 1)]], [s, s, s, s]);
  }
  for (const s of signs) f.box(paint, s * (w / 2 - 0.09), (y0 + y1) / 2 + 0.1, d + 0.042, 0.07, y1 - y0 - 0.5, 0, false);
  emblem(f, sign, 0, y0 + (y1 - y0) * 0.56, d + 0.045, Math.min(w * 0.62, 1.5), paint);
  cord(f, 'driftwoodDeep', [-w / 2 - 0.15, y1 + 0.02, d + 0.02], [w / 2 + 0.15, y1 + 0.02, d + 0.02], 0.045, f.fine ? 5 : 3);
}

/** Wrecked hover engine: bent shroud, rotor blades under a cage, scorched ground. Flat where a body takes off (2.4 cm), a bent rim around it. */
export function enginePad(f: Frame, r: number, yaw: number): void {
  const n = f.fine ? 16 : 10, g = turned(f, 0, 0, 0, (yaw * 180) / Math.PI);
  const p = (a: number, k: number, y: number): Point => [k * Math.sin(a), y, k * Math.cos(a)];
  const t = (i: number): number => (i * 2 * Math.PI) / n;
  g.face('graphiteDeep', ...Array.from({ length: n }, (_, i) => p(t(i), r + 0.02, 0.016)));
  for (let i = 0; i < n; i++) {
    const a = t(i), b = t(i + 1), torn = i === 3 || i === n - 4;
    const m: Finish = torn ? 'rust' : i % 4 === 0 ? 'petrolPale' : 'hullPale';
    const rim = torn ? 0.03 : 0.07;
    g.face(m, p(a, r + 0.4, 0.022), p(b, r + 0.4, 0.022), p(b, r + 0.02, 0.022), p(a, r + 0.02, 0.022));
    g.face('graphitePale', p(a, r + 0.46, rim), p(b, r + 0.46, rim), p(b, r + 0.4, 0.022), p(a, r + 0.4, 0.022));
    g.face('graphite', p(a, r + 0.54, 0), p(b, r + 0.54, 0), p(b, r + 0.46, rim), p(a, r + 0.46, rim));
    if (f.fine && i % 2 === 0) g.face('graphitePale', p(a, 0.25, 0.022), p(a, r - 0.04, 0.022), p(a + 0.2, r - 0.04, 0.022), p(a + 0.34, 0.25, 0.022));
  }
  // Direction of the thrust: two chevrons in front of the shroud.
  for (let i = 0; i < 2; i++) for (const s of signs) {
    const z = r + 0.78 + i * 0.3, q: Point[] = [[0, 0.02, z + 0.16], [0, 0.02, z], [s * 0.34, 0.02, z - 0.22], [s * 0.34, 0.02, z - 0.06]];
    g.face('ionGlow', ...(s > 0 ? q.reverse() : q));
  }
  // Two panels of the housing lie beside it.
  if (f.fine) for (const s of signs) {
    const q: Point[] = [[s * (r + 0.56), 0.02, -0.5], [s * (r + 0.6), 0.02, 0.1], [s * (r + 0.92), 0.02, 0.06], [s * (r + 1), 0.02, -0.66]];
    g.face('hullSmoke', ...(s > 0 ? q : q.reverse()));
  }
}
/** Where a flight ends: four painted corners. */
export function landing(f: Frame, yaw: number): void {
  const g = turned(f, 0, 0, 0, (yaw * 180) / Math.PI);
  for (const s of signs) for (const q of signs) {
    const flat = (x: number, z: number, w: number, d: number): void => g.face('petrolPale', [x - w / 2, 0.016, z + d / 2], [x + w / 2, 0.016, z + d / 2], [x + w / 2, 0.016, z - d / 2], [x - w / 2, 0.016, z - d / 2]);
    flat(s * 0.95, q * 1.16, 0.46, 0.08);
    flat(s * 1.14, q * 0.93, 0.08, 0.38);
  }
}
/** Foot of a pickup: a freight coupling, eight-sided, pale rim around a dark plate. */
export function pedestal(f: Frame): void {
  const n = f.fine ? 8 : 6, ring = (r: number, y: number): Point[] => Array.from({ length: n }, (_, i): Point => [r * Math.sin((i * 2 * Math.PI) / n), y, r * Math.cos((i * 2 * Math.PI) / n)]);
  const low = ring(0.46, 0), rim = ring(0.4, 0.07);
  for (let i = 0; i < n; i++) f.face('graphitePale', low[i]!, low[(i + 1) % n]!, rim[(i + 1) % n]!, rim[i]!);
  f.face('hullPale', ...rim);
  f.face('graphiteDeep', ...ring(0.3, 0.074));
}
