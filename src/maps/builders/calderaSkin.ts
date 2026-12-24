// Basalt of DEEP CALDERA: hexagonal paving for level ground and folded columns for everything that stands upright. Both stay within
// 10 cm of the face they cover, so what is seen is what collides. Nothing here changes a collider.
import { Vector3 } from 'three';
import { createTrace } from '../../sim/collision/trace';
import { add, cross, hash, mix, noise, scale, unit } from './caravanSkin';
import type { Skin } from './caravanSkin';
import type { P2 } from '../caldera';
import type { Point } from './steelwork';

type UV = [number, number];
const cut = (poly: readonly P2[], a: number, b: number, c: number): P2[] => {
  const out: P2[] = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length]!, dp = a * p[0] + b * p[1] - c, dq = a * q[0] + b * q[1] - c;
    if (dp <= 1e-7) out.push(p);
    if ((dp < -1e-7 && dq > 1e-7) || (dp > 1e-7 && dq < -1e-7)) { const t = dp / (dp - dq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  });
  return out;
};
const areaOf = (poly: readonly P2[]): number => poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]!; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
/** Common part of two convex outlines. */
export function overlap(poly: readonly P2[], by: readonly P2[]): P2[] {
  const k = Math.sign(areaOf(by));
  let out = [...poly];
  by.forEach((p, i) => { const q = by[(i + 1) % by.length]!; if (out.length) out = cut(out, k * (q[1] - p[1]), k * (p[0] - q[0]), k * ((q[1] - p[1]) * p[0] + (p[0] - q[0]) * p[1])); });
  return out;
}

/** Even patch of the shared grit texture, without its cracks. */
const grit = (a: number, b: number, seed: number): UV => [(416 + 60 * hash(seed, 3) + 60 * a) / 256, (336 + 60 * hash(seed, 7) + 60 * b) / 256];

export const TILE = 0.95; // circumradius of a paving column
/** Paving of a convex outline: heads of basalt columns, each with its own shade and a dark joint around it. */
export function paving(skin: Skin, outline: readonly P2[], y: number, shade: number, slope?: (x: number, z: number) => number): void {
  const xs = outline.map((p) => p[0]), zs = outline.map((p) => p[1]), dx = TILE * 1.5, dz = TILE * Math.sqrt(3), at = slope ?? ((): number => y);
  for (let i = Math.floor((Math.min(...xs) - TILE) / dx); i <= Math.ceil((Math.max(...xs) + TILE) / dx); i++) {
    for (let j = Math.floor((Math.min(...zs) - dz) / dz); j <= Math.ceil((Math.max(...zs) + dz) / dz); j++) {
      const cx = i * dx, cz = (j + (i & 1) / 2) * dz, seed = i * 131 + j * 17;
      const ring = (k: number): P2[] => Array.from({ length: 6 }, (_, n): P2 => [cx + TILE * k * Math.cos((n * Math.PI) / 3), cz + TILE * k * Math.sin((n * Math.PI) / 3)]);
      // Some heads are polished, most are rough; the mean stays the same.
      const tone = shade * (0.8 + 0.4 * hash(i, j, 5)) * (0.86 + 0.28 * noise(cx * 0.2 + 7, cz * 0.2)), blue = 0.96 + 0.12 * hash(i, j, 9);
      const send = (poly: P2[], k: number): void => {
        const p = overlap(poly, outline);
        if (p.length < 3 || Math.abs(areaOf(p)) < 2e-3) return;
        const list = areaOf(p) > 0 ? p.slice().reverse() : p; // counter-clockwise seen from above
        const pts = list.map(([x, z]): Point => [x, at(x, z), z]);
        const mid = scale(pts.reduce((s, q) => add(s, q)), 1 / pts.length);
        if (skin.buried(mid, [0, 1, 0]) && pts.every((q) => skin.buried(mix(q, mid, 0.04), [0, 1, 0]))) return;
        const t: Point = [k, k, k * blue];
        skin.emit('floor', t, pts, pts.map(() => t), list.map(([x, z]) => grit((x - cx) / TILE, (z - cz) / TILE, seed)));
      };
      if (!skin.fine) { send(ring(1), tone * 0.92); continue; }
      const inner = ring(0.93), outer = ring(1);
      send(inner, tone);
      for (let n = 0; n < 6; n++) send([outer[n]!, outer[(n + 1) % 6]!, inner[(n + 1) % 6]!, inner[n]!], tone * 0.42);
    }
  }
}

const tr = createTrace(), from = new Vector3(), to = new Vector3();
/** Can a body come close to a wall between two heights? Looks for a floor below, in front of the wall. */
function reached(skin: Skin, lo: Point, hi: Point): boolean {
  from.set(...hi);
  to.set(lo[0], lo[1] - 2.7, lo[2]);
  skin.solid.traceRay(from, to, tr);
  return tr.fraction < 1;
}

export interface ColumnStyle {
  /** Width of one column in metres. */
  width: number;
  /** How far the middle of a column stands out. */
  depth: number;
  /** Longest piece between two joints. */
  joint: number;
  tint: (p: Point, piece: number) => Point;
  /** Closes the small gap on top, for faces that end at a floor. */
  lid?: 'floor' | 'wall';
  slot?: 'wall' | 'floor';
  /** Own top edge per column (0..1 along the face), for broken rims; the lid then goes `back` metres into the rock. */
  top?: (s: number, column: number) => number;
  back?: number;
  /** Pieces that nobody can get close to stand out by up to this much more. */
  relief?: number;
}
/** Folded columns on the face a0-a1-b1-b0 (counter-clockwise from outside, a = lower edge). */
export function columns(skin: Skin, a0: Point, a1: Point, b1: Point, b0: Point, o: ColumnStyle): void {
  const len = Math.max(Math.hypot(...add(a1, a0, -1)), Math.hypot(...add(b1, b0, -1))), n = unit(cross(add(a1, a0, -1), add(b0, a0, -1)));
  if (len < 0.05 || Math.hypot(...add(b0, a0, -1)) < 0.03) return;
  const width = o.width * (skin.fine ? 1 : 1.45), count = Math.max(1, Math.round(len / width)), slot = o.slot ?? 'wall';
  const seed = Math.round((a0[0] * 3 + a1[0]) * 37 + (a0[2] * 3 + a1[2]) * 71 + a0[1] * 13);
  for (let c = 0; c < count; c++) {
    // Uneven widths; the edges of the whole face stay where the collider has them.
    const edge = (k: number): number => (k === 0 || k === count ? k / count : (k + 0.36 * (hash(k, seed) - 0.5)) / count);
    const s0 = edge(c), s1 = edge(c + 1), out = o.depth * (0.55 + 0.45 * hash(c, seed, 2)), w = s1 - s0;
    const folds: [number, number][] = skin.fine ? [[s0, 0], [s0 + w * 0.24, out], [s0 + w * 0.76, out], [s1, 0]] : [[s0, 0], [s0 + w * 0.5, out], [s1, 0]];
    const lift = o.top ? o.top((s0 + s1) / 2, c) : 0;
    const at = (s: number, t: number, d: number): Point => { const p = mix(mix(a0, a1, s), mix(b0, b1, s), t); return [p[0] + n[0] * d, p[1] + lift * t + n[1] * d, p[2] + n[2] * d]; };
    const tall = Math.hypot(...add(at(s0, 1, 0), at(s0, 0, 0), -1)), pieces = Math.max(1, Math.round(tall / (o.joint * (skin.fine ? 1 : 1.35))));
    const row = (k: number): number => (k === 0 || k === pieces ? k / pieces : (k + 0.5 * (hash(c, k, seed) - 0.5)) / pieces);
    // Pieces out of reach stand out from the wall like broken pillars; within reach the rock stays on its collider.
    const step = Array.from({ length: pieces }, (_, k) => {
      if (!o.relief) return 0;
      const near = [s0, (s0 + s1) / 2, s1].some((s) => reached(skin, at(s, row(k), 0.7), at(s, row(k + 1), 0.7)));
      return near ? 0 : o.relief * hash(c * 3, k, seed) * (0.4 + 0.6 * hash(c, seed, 6));
    });
    for (let k = 0; k < pieces; k++) {
      const t0 = row(k), t1 = row(k + 1), piece = hash(c + seed, k, 11), far = step[k]!;
      const line: [number, number][] = far > 0.02 ? [[s0, 0], ...folds.map(([s, d]): [number, number] => [s, d + far]), [s1, 0]] : folds;
      // The dry strip of the asphalt without trench, damp patches and sealed cracks (px 428-546, 272-468): 210 px/m across, drawn out along the column.
      const high = Math.max(0.1, (row(k + 1) - row(k)) * tall), grain = Math.min(84, 192 / high), foot = 272 + (196 - grain * high) * hash(k, c + seed, 5);
      const uvOf = (v: Point, from: Point): UV => [(428 + 10 * piece + Math.min(108, 210 * Math.hypot(v[0] - from[0], v[2] - from[2]))) / 256, (foot + Math.min(196, grain * Math.abs(v[1] - from[1]))) / 256];
      for (let f = 0; f + 1 < line.length; f++) {
        const [p, dp] = line[f]!, [q, dq] = line[f + 1]!;
        // A column that ends at a slanting edge gives triangles.
        const ends = [at(p, t0, dp), at(q, t0, dq), at(q, t1, dq), at(p, t1, dp)], quad = ends.filter((v, i, all) => Math.hypot(...add(v, all[(i + 1) % all.length]!, -1)) > 1e-3);
        if (quad.length < 3) continue;
        const mid = scale(quad.reduce((s, v) => add(s, v)), 1 / quad.length);
        if (skin.cull && skin.buried(mid, n, 0.12) && quad.every((v) => skin.buried(mix(v, mid, 0.15), n, 0.12))) continue;
        // Worn edges are light, the joints between two columns dark.
        const wear = (d: number): number => (skin.fine ? (d > far + 0.02 ? 1.14 : 0.7) : d > far + 0.02 ? 1.08 : 0.86);
        const tone = quad.map((v) => { const i = ends.indexOf(v); return scale(o.tint(v, piece), wear(i === 0 || i === 3 ? dp : dq) * (i > 1 ? 1.06 : 0.92)); });
        skin.emit(slot, [1, 1, 1], quad, tone, quad.map((v) => uvOf(v, quad[0]!)));
      }
      // Heads and feet of the pieces that stand further out than their neighbours.
      for (const [other, t, up] of [[step[k + 1] ?? far, t1, true], [k ? step[k - 1]! : far, t0, false]] as const) {
        if (far <= other + 0.02) continue;
        const list = [at(s1, t, other), at(s0, t, other), ...folds.map(([s, d]) => at(s, t, d + far))], pts = up ? list : list.reverse();
        const mid = scale(pts.reduce((s, v) => add(s, v)), 1 / pts.length);
        if (skin.cull && skin.buried(mid, n, 0.05)) continue;
        skin.emit(slot, [1, 1, 1], pts, pts.map((v) => scale(o.tint(v, piece), up ? 1.3 : 0.7)), pts.map((v) => uvOf(v, mid)));
      }
    }
    if (o.lid !== undefined || o.back) {
      const back = o.back ?? 0, list = folds.map(([s, d]) => at(s, 1, d + step[pieces - 1]!));
      if (back) list.push(at(s1, 1, -back), at(s0, 1, -back));
      const keep = list.filter((v, i, all) => Math.hypot(...add(v, all[(i + 1) % all.length]!, -1)) > 1e-3);
      const mid = scale(keep.reduce((s, v) => add(s, v)), 1 / Math.max(1, keep.length));
      if (keep.length >= 3 && !(skin.cull && skin.buried(mid, [0, 1, 0]))) {
        const t = o.tint(mid, hash(c, seed, 21));
        skin.emit(o.lid ?? 'wall', t, keep, keep.map(() => scale(t, 0.9)), keep.map((v) => grit((v[0] - mid[0]) * 0.5 + 0.5, (v[2] - mid[2]) * 0.5 + 0.5, seed + c)));
      }
    }
  }
}
