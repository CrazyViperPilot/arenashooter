// Surfaces of the LAST CARAVAN: draws the `bare` prims so that what is seen lies on what collides.
// - `surface`: flat faces on a grid that is refined where the baked sun changes. On level ground the grid is turned into the azimuth
//   of the sun, so that the long shadows of posts and hull edges run along its lines instead of across them.
// - `strata`: weathered rock, folded into facets up to 10 cm in front of a face.
// Cells that are buried in another solid are left out. Nothing here changes a collider.
import { Vector3 } from 'three';
import { SUN } from '../caravan';
import type { CollisionWorld } from '../../sim/collision/CollisionWorld';
import { createTrace } from '../../sim/collision/trace';
import type { MatSlot, Prim } from '../MapDef';
import type { Face, Point } from './steelwork';

type UV = [number, number];
export const add = (a: Point, b: Point, k = 1): Point => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Point, b: Point): Point => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: Point): Point => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const scale = (a: Point, k: number): Point => [a[0] * k, a[1] * k, a[2] * k];
export const mul = (a: Point, b: Point): Point => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
export const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));
export const smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Integer hash to 0..1, the same on every machine. */
export function hash(x: number, y = 0, z = 0): number {
  let h = Math.imul(Math.round(x) | 0, 374761393) ^ Math.imul(Math.round(y) | 0, 668265263) ^ Math.imul(Math.round(z) | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
/** Smooth value noise, 0..1. */
export function noise(x: number, y = 0, z = 0): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = (t: number): number => t * t * (3 - 2 * t);
  const u = f(x - i), v = f(y - j), w = f(z - k), l = (a: number, b: number, t: number): number => a + (b - a) * t;
  const row = (dj: number, dk: number): number => l(hash(i, j + dj, k + dk), hash(i + 1, j + dj, k + dk), u);
  return l(l(row(0, 0), row(1, 0), v), l(row(0, 1), row(1, 1), v), w);
}

/** Direction towards the sun. */
export const KEY: Point = unit(scale([...SUN] as Point, -1));
const REACH = 60;

interface Plane { u: Point; v: Point; n: Point; d: number; su: number; sv: number; levels: number; states: Map<string, number>; splits: Map<string, boolean> }

export interface SurfaceStyle {
  slot: MatSlot;
  /** Coarsest cell in metres along and across, and how often it may be halved. */
  cell: readonly [number, number];
  levels: number;
  /** Colour of a corner; `cell` is a random number that all corners of one coarse cell share. */
  tint: (p: Point, cell: number, n: Point) => Point;
  /** Part of the shared grit texture without its seams, for sand and rock. */
  grit?: boolean;
  /** Metres in front of the face. */
  lift?: number;
}

export interface PrimFace { pts: Point[]; n: Point }

/** The flat outer faces of a prim, counter-clockwise from outside. */
export function facesOf(p: Prim): PrimFace[] {
  let a: Point[], b: Point[];
  const quad = (min: readonly number[], max: readonly number[], y: number): Point[] => [[min[0]!, y, min[2]!], [max[0]!, y, min[2]!], [max[0]!, y, max[2]!], [min[0]!, y, max[2]!]];
  if (p.kind === 'prism') [a, b] = [p.a.map((v) => [...v] as Point), p.b.map((v) => [...v] as Point)];
  else if (p.kind === 'box') [a, b] = [quad(p.min, p.max, p.min[1]), quad(p.min, p.max, p.max[1])];
  else if (p.kind === 'obb') {
    const t = (p.yawDeg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t), [hx, hy, hz] = p.half;
    const at = (x: number, y: number, z: number): Point => [p.center[0] + x * c + z * s, p.center[1] + y, p.center[2] - x * s + z * c];
    [a, b] = [-hy, hy].map((y) => [at(-hx, y, -hz), at(hx, y, -hz), at(hx, y, hz), at(-hx, y, hz)]) as [Point[], Point[]];
  } else if (p.kind === 'ramp') {
    a = quad(p.min, p.max, p.min[1]);
    b = quad(p.min, p.max, p.min[1]).map((v): Point => {
      const high = p.up === '+x' ? v[0] === p.max[0] : p.up === '-x' ? v[0] === p.min[0] : p.up === '+z' ? v[2] === p.max[2] : v[2] === p.min[2];
      return [v[0], high ? p.max[1] : p.min[1], v[2]];
    });
  } else return [];
  const all = [...a, ...b], mid = scale(all.reduce((s, v) => add(s, v)), 1 / all.length);
  const out: PrimFace[] = [];
  const face = (raw: Point[]): void => {
    const pts = raw.filter((v, i) => Math.hypot(...add(v, raw[(i + 1) % raw.length]!, -1)) > 1e-4);
    if (pts.length < 3) return;
    // Newell's normal copes with corners in line.
    let n: Point = [0, 0, 0];
    pts.forEach((v, i) => { n = add(n, cross(v, pts[(i + 1) % pts.length]!)); });
    if (Math.hypot(...n) < 1e-6) return;
    n = unit(n);
    const c = scale(pts.reduce((s, v) => add(s, v)), 1 / pts.length);
    if (dot(n, add(c, mid, -1)) < 0) { pts.reverse(); n = scale(n, -1); }
    out.push({ pts, n });
  };
  face(a);
  face(b);
  a.forEach((v, i) => { const j = (i + 1) % a.length; face([v, a[j]!, b[j]!, b[i]!]); });
  return out;
}

const cut2 = (poly: UV[], a: number, b: number, c: number): UV[] => {
  // Keeps a * u + b * v <= c.
  const out: UV[] = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length]!, dp = a * p[0] + b * p[1] - c, dq = a * q[0] + b * q[1] - c;
    if (dp <= 1e-7) out.push(p);
    if ((dp < -1e-7 && dq > 1e-7) || (dp > 1e-7 && dq < -1e-7)) { const t = dp / (dp - dq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  });
  return out;
};

export class Skin {
  private readonly tr = createTrace();
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly speck = new Vector3(0.004, 0.004, 0.004);
  private readonly planes = new Map<string, Plane>();

  /**
   * `key`: direction towards the sun of the arena.
   * `cull` = false keeps the buried pieces of walls for comparison. Buried level pieces are left out in any case: they lie under steep
   * rock and tent sides. That no hole opens is tested against the colliders (`tests/maps/caravanDetails.test.ts`).
   */
  constructor(readonly emit: Face, readonly fine: boolean, readonly solid: CollisionWorld, readonly cull = true, readonly key: Point = KEY) {}

  buried(p: Point, n: Point, off = 0.025): boolean {
    return this.solid.testBox(this.a.set(p[0] + n[0] * off, p[1] + n[1] * off, p[2] + n[2] * off), this.speck);
  }

  lit(p: Point, n: Point): boolean {
    const key = this.key;
    if (dot(n, key) < 0.02) return false;
    this.a.set(p[0] + n[0] * 0.03, p[1] + n[1] * 0.03, p[2] + n[2] * 0.03);
    this.b.set(this.a.x + key[0] * REACH, this.a.y + key[1] * REACH, this.a.z + key[2] * REACH);
    this.solid.traceRay(this.a, this.b, this.tr);
    return this.tr.fraction === 1;
  }

  private plane(n: Point, d: number, style: SurfaceStyle): Plane {
    const levels = this.fine ? style.levels : Math.max(0, style.levels - 1), k = this.fine ? 1 : 1.5;
    const key = [...n, d, ...style.cell, levels].map((v) => v.toFixed(3)).join();
    let p = this.planes.get(key);
    if (p === undefined) {
      const azimuth: Point = unit([this.key[0], 0, this.key[2]]);
      const u = Math.abs(n[1]) > 0.7 ? unit(add(azimuth, n, -dot(azimuth, n))) : unit(cross([0, 1, 0], n));
      p = { u, v: cross(n, u), n, d, su: style.cell[0] * k, sv: style.cell[1] * k, levels, states: new Map(), splits: new Map() };
      this.planes.set(key, p);
    }
    return p;
  }

  /** 0 in shade, 1 in the sun, 2 inside another solid; coordinates in halves of the finest cell. */
  private state(p: Plane, i: number, j: number): number {
    const key = i + ',' + j;
    let s = p.states.get(key);
    if (s === undefined) {
      const f = 1 / (2 << p.levels), q = add(add(scale(p.n, p.d), p.u, i * f * p.su), p.v, j * f * p.sv);
      s = this.buried(q, p.n, 0.03) ? 2 : this.lit(q, p.n) ? 1 : 0;
      p.states.set(key, s);
    }
    return s;
  }

  private split(p: Plane, level: number, i: number, j: number): boolean {
    if (level >= p.levels) return false;
    const key = level + ',' + i + ',' + j;
    let s = p.splits.get(key);
    if (s === undefined) {
      const h = 1 << (p.levels - level); // half a cell
      const seen = [0, 0, 0];
      const steps = level === 0 ? 4 : 2;
      for (let a = 0; a <= steps; a++) for (let b = 0; b <= steps; b++) seen[this.state(p, (i * 2 + (2 * a) / steps) * h, (j * 2 + (2 * b) / steps) * h)]!++;
      s = (seen[0]! > 0 && seen[1]! > 0) || (seen[2]! > 0 && seen[0]! + seen[1]! > 0 && level < p.levels - 1);
      if (s && level > 0) s = this.split(p, level - 1, i >> 1, j >> 1);
      p.splits.set(key, s);
    }
    return s;
  }

  /** Corners of finer neighbours on one side of a cell, in cells of the finest level. Sides: 0 bottom, 1 right, 2 top, 3 left. */
  private between(p: Plane, level: number, i: number, j: number, side: number): UV[] {
    const ni = i + (side === 1 ? 1 : side === 3 ? -1 : 0), nj = j + (side === 2 ? 1 : side === 0 ? -1 : 0);
    const walk = (l: number, a: number, b: number): UV[] => {
      if (!this.split(p, l, a, b)) return [];
      const k = 1 << (p.levels - l);
      if (side % 2 === 0) {
        const row = side === 0 ? b * 2 + 1 : b * 2, y = side === 0 ? (b + 1) * k : b * k;
        return [...walk(l + 1, a * 2, row), [(a + 0.5) * k, y], ...walk(l + 1, a * 2 + 1, row)];
      }
      const col = side === 1 ? a * 2 : a * 2 + 1, x = side === 1 ? a * k : (a + 1) * k;
      return [...walk(l + 1, col, b * 2), [x, (b + 0.5) * k], ...walk(l + 1, col, b * 2 + 1)];
    };
    return walk(level, ni, nj);
  }

  surface(face: PrimFace, style: SurfaceStyle): void {
    const { pts, n } = face, p = this.plane(n, dot(n, pts[0]!), style), lift = style.lift ?? 0;
    const outline = pts.map((q): UV => [dot(q, p.u) / p.su, dot(q, p.v) / p.sv]);
    const at = ([u, v]: UV): Point => add(add(scale(n, p.d), p.u, u * p.su), p.v, v * p.sv);
    const one = 1 << p.levels;
    const leaf = (level: number, i: number, j: number, i0: number, j0: number): void => {
      if (this.split(p, level, i, j)) {
        for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) leaf(level + 1, i * 2 + a, j * 2 + b, i0, j0);
        return;
      }
      const k = 1 << (p.levels - level);
      const extra = [0, 1, 2, 3].map((s) => this.between(p, level, i, j, s));
      const many = extra.some((e) => e.length > 0);
      let poly: UV[] = [
        [i * k, j * k], ...extra[0]!, [(i + 1) * k, j * k], ...extra[1]!,
        [(i + 1) * k, (j + 1) * k], ...extra[2]!.reverse(), [i * k, (j + 1) * k], ...extra[3]!.reverse(),
      ];
      poly = poly.map(([a, b]) => [a / one, b / one]);
      outline.forEach((a, e) => {
        const b = outline[(e + 1) % outline.length]!, nx = b[1] - a[1], ny = a[0] - b[0];
        if (poly.length) poly = cut2(poly, nx, ny, nx * a[0] + ny * a[1]);
      });
      poly = poly.filter((a, e) => { const b = poly[(e + 1) % poly.length]!; return Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-5; });
      if (poly.length < 3) return;
      let area = 0;
      poly.forEach((a, e) => { const b = poly[(e + 1) % poly.length]!; area += a[0] * b[1] - b[0] * a[1]; });
      if (Math.abs(area) * p.su * p.sv < 1e-4) return;
      const c: UV = [poly.reduce((s, a) => s + a[0], 0) / poly.length, poly.reduce((s, a) => s + a[1], 0) / poly.length];
      if ((this.cull || n[1] > 0.5) && this.buried(at(c), n) && poly.every((a) => this.buried(at([a[0] + (c[0] - a[0]) * 0.03, a[1] + (c[1] - a[1]) * 0.03]), n))) return;
      const id = hash(i0, j0, p.d * 31 + n[0] * 7);
      const corner = (q: UV): [Point, Point, UV] => {
        const w = at(q);
        return [lift ? add(w, n, lift) : w, style.tint(w, id, n), style.grit ? grit(q[0] - i0, q[1] - j0, i0, j0) : [dot(w, p.u) / 2, dot(w, p.v) / 2]];
      };
      const send = (list: UV[]): void => {
        const all = list.map(corner);
        this.emit(style.slot, all[0]![1], all.map((q) => q[0]), all.map((q) => q[1]), all.map((q) => q[2]));
      };
      if (!many) {
        const plain = poly.filter((b, e) => {
          const a = poly[(e + poly.length - 1) % poly.length]!, d = poly[(e + 1) % poly.length]!;
          return Math.abs((b[0] - a[0]) * (d[1] - b[1]) - (b[1] - a[1]) * (d[0] - b[0])) > 1e-9;
        });
        if (plain.length >= 3) send(plain);
      } else poly.forEach((a, e) => send([c, a, poly[(e + 1) % poly.length]!]));
    };
    const us = outline.map((a) => a[0]), vs = outline.map((a) => a[1]);
    for (let i = Math.floor(Math.min(...us) + 1e-6); i < Math.max(...us) - 1e-6; i++) for (let j = Math.floor(Math.min(...vs) + 1e-6); j < Math.max(...vs) - 1e-6; j++) leaf(0, i, j, i, j);
  }

  /**
   * Weathered rock on a face with two level edges: beds of the mountain that run through at the same height everywhere, thick ones
   * standing out by up to `depth` metres, soft ones washed out between them. The skin meets the face itself along its border, or all
   * around `centre` when one is given, so that neighbouring faces close.
   */
  strata(face: PrimFace, o: { width: number; depth: number; tint: (p: Point, bed: number, out: number) => Point; centre?: readonly [number, number]; seat?: boolean }): void {
    const { pts, n } = face;
    if (pts.length !== 4) return this.surface(face, { slot: 'wall', cell: [1.2, 1.2], levels: 0, tint: (p) => o.tint(p, bedAt(p[1]), 0.5), grit: true });
    // Start with the lower edge.
    const low = [0, 1, 2, 3].reduce((m, i) => (pts[i]![1] + pts[(i + 1) % 4]![1] < pts[m]![1] + pts[(m + 1) % 4]![1] - 1e-6 ? i : m), 0);
    const [a0, a1, b1, b0] = [0, 1, 2, 3].map((i) => pts[(low + i) % 4]!) as [Point, Point, Point, Point];
    const y0 = Math.min(a0[1], a1[1]), y1 = Math.max(b0[1], b1[1]), tall = y1 - y0, len = Math.hypot(...add(a1, a0, -1));
    if (tall < 0.05 || Math.max(len, Math.hypot(...add(b1, b0, -1))) < 0.05) return;
    const at = (s: number, t: number): Point => mix(mix(a0, a1, s), mix(b0, b1, s), t);
    // Columns of uneven width; near a closed border a narrow one makes a fissure instead of a wedge.
    const width = o.width * (this.fine ? 1 : 2.2), count = Math.max(1, Math.round(len / width)), seed = Math.round((a0[0] + a1[0]) * 53 + (a0[2] + a1[2]) * 91);
    const ss = Array.from({ length: count + 1 }, (_, i) => (i === 0 || i === count ? i / count : (i + 0.7 * (hash(i, seed) - 0.5)) / count));
    const nick = (q: Point): number => (o.centre || !this.fine || hash(q[0] * 4, 77, q[2] * 4) > 0.4 ? 0 : Math.min(0.3, 0.2 / len));
    const n0 = nick(a0), n1 = nick(a1);
    const columns: (readonly [number, number])[] = ss.map((s, i) => [s, o.centre || (i > 0 && i < count) ? 1 : 0] as const);
    if (n1) columns.splice(count, 0, [1 - n1, 1]);
    if (n0) columns.splice(1, 0, [n0, 1]);
    if (!o.centre && count === 1 && !n0 && !n1) columns.splice(1, 0, [0.5, 1]);
    const rows = PROFILE.filter((r) => (this.fine || r.coarse) && r.y > y0 - 0.5 && r.y < y1 + 0.5);
    interface Corner { p: Point; out: number; y: number }
    const line = ([s, open]: readonly [number, number]): Corner[] => {
      const q = at(s, 0.5), dip = 0.5 * (noise(q[0] * 0.09 + 9, 2, q[2] * 0.09) - 0.5), cx = Math.round(q[0] * 8), cz = Math.round(q[2] * 8);
      const dir: Point = o.centre ? unit([q[0] - o.centre[0], 0, q[2] - o.centre[1]]) : n;
      const swell = 0.62 + 0.38 * hash(cx, 5, cz);
      const mark = (y: number, out: number): Corner => {
        const t = clamp((y - y0) / tall);
        return { p: add(at(s, t), dir, open * out * o.depth * swell), out, y };
      };
      return [mark(y0, o.seat ? 0 : 0.55), ...rows.map((r, k) => {
        const y = clamp(r.y + dip + 0.1 * (hash(cx, k, cz) - 0.5) * r.play, y0, y1);
        // Soft beds pinch out here and there, so that no joint runs all the way round.
        const pinch = r.bed % 2 ? 0.7 * smooth(0.5, 0.68, noise(q[0] * 0.16 + 4, r.bed * 1.7, q[2] * 0.16)) : 0;
        return mark(y, y >= y1 - 1e-6 ? 0 : clamp(r.out + pinch + 0.3 * (hash(cx, k + 40, cz) - 0.5) * r.play));
      }), mark(y1, 0)];
    };
    const lines = columns.map(line);
    const bedOf = [bedAt(y0 + 0.02), ...rows.map((r) => r.bed)];
    for (let c = 0; c + 1 < lines.length; c++) {
      const L = lines[c]!, R = lines[c + 1]!;
      for (let k = 0; k + 1 < L.length; k++) {
        const quad = [L[k]!, R[k]!, R[k + 1]!, L[k + 1]!];
        const mid = scale(quad.reduce((q, v) => add(q, v.p), [0, 0, 0] as Point), 0.25);
        const level = [[0, 1, 2], [0, 2, 3], [0, 1, 3], [1, 2, 3]].some((t) => { const [i, j, m] = t.map((e) => quad[e]!.p) as [Point, Point, Point]; return unit(cross(add(j, i, -1), add(m, i, -1)))[1] > 0.49; });
        if ((this.cull || level) && this.buried(mid, n, 0.03) && quad.every((v) => this.buried(mix(v.p, mid, 0.25), n, 0.03))) continue;
        // Every field takes its own piece of the smooth, damp patch of the grit texture and never runs over its edge.
        const along = unit(add(a1, a0, -1)), us = quad.map((q) => dot(q.p, along)), vs = quad.map((q) => q.p[1]);
        const u0 = Math.min(...us), v0 = Math.min(...vs), wide = Math.max(...us) - u0, high = Math.max(...vs) - v0, span = Math.max(1.15, wide, high);
        const du = (1 - wide / span) * hash(c, k, 3), dv = (1 - high / span) * hash(c, k, 4);
        const u = (q: Corner): UV => [(424 + 42 * (du + (dot(q.p, along) - u0) / span)) / 256, (148 + 42 * (dv + (q.p[1] - v0) / span)) / 256];
        const send = (list: Corner[]): void => {
          const [a, b, d] = [list[0]!.p, list[1]!.p, list[2]!.p];
          if (Math.hypot(...cross(add(b, a, -1), add(d, a, -1))) < 2e-3) return;
          this.emit('wall', [1, 1, 1], list.map((q) => q.p), list.map((q) => o.tint(q.p, bedOf[k]!, q.out)), list.map(u));
        };
        // Two facets per field, folded one way or the other.
        const [a, b, d, e] = quad as [Corner, Corner, Corner, Corner];
        if (hash(c, k, seed) < 0.5) { send([a, b, d]); send([a, d, e]); } else { send([a, b, e]); send([b, d, e]); }
      }
    }
  }
}

/** The mountain in section: height, how far it stands out (0..1), bed, how freely a corner may wander. */
const PROFILE: readonly { y: number; out: number; bed: number; play: number; coarse: boolean }[] = (() => {
  const out: { y: number; out: number; bed: number; play: number; coarse: boolean }[] = [];
  let y = -0.4;
  for (let bed = 0; y < 19; bed++) {
    if (bed % 2 === 0) {
      const h = 0.6 + 1.5 * hash(bed, 1, 4);
      out.push({ y, out: 0.62, bed, play: 0.4, coarse: true }, { y: y + 0.3 * h, out: 1, bed, play: 1, coarse: false }, { y: y + h - 0.12, out: 0.8, bed, play: 0.8, coarse: false });
      y += h;
    } else {
      const h = 0.14 + 0.3 * hash(bed, 1, 4);
      out.push({ y, out: 0.12, bed, play: 0.2, coarse: true });
      y += h;
      out.push({ y: y - 0.03, out: 0.1, bed, play: 0.2, coarse: false });
    }
  }
  return out;
})();
const bedAt = (y: number): number => PROFILE.reduce((b, r) => (r.y <= y ? r.bed : b), 0);

/** The one even patch of the grit texture, without seams, cracks and damp: 1 m wide, mirrored from cell to cell. */
function grit(u: number, v: number, i: number, j: number): UV {
  const fold = (t: number, cell: number): number => (cell % 2 === 0 ? clamp(t) : 1 - clamp(t));
  return [(416 + 128 * fold(u, i)) / 256, (336 + 128 * fold(v, j)) / 256];
}
