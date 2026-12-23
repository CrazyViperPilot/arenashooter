// Rays of the light bake. Nine short ones start at every vertex, so the solids around a cubic metre are gathered
// once and reused. A lamp hidden from one vertex is mostly hidden from the next by the same solid, so that one is
// tried first. Lamps and the solids towards the key light are sorted into blocks of two metres. The slab test and its result are those of `CollisionWorld.traceRay`.
import { Vector3 } from 'three';
import type { CollisionWorld } from '../../sim/collision/CollisionWorld';
import { createTrace, TRACE_EPSILON } from '../../sim/collision/trace';

export interface Lamp { x: number; y: number; z: number; range: number }

/** What a block of `BLOCK` metres can see: lamps in range, and per key ray the solids along it. */
interface Block { lamps: Int32Array; ahead: Int32Array[] }
const BLOCK = 2;

export class BakeRays {
  /** Solids in reach of each cubic metre. */
  private readonly near = new Map<number, Int32Array>();
  private readonly bounds: Float64Array; // min xyz, max xyz per solid
  /** Planes of solid i: 4 numbers each, first[i] to first[i + 1]. */
  private readonly planes: Float64Array;
  private readonly first: Int32Array;
  private readonly blocker: Int32Array; // per lamp, the solid that hid it last
  private readonly start = new Vector3();
  private readonly end = new Vector3();
  private readonly hit = createTrace();
  private readonly blocks = new Map<number, Block>();
  private block: Block = { lamps: new Int32Array(0), ahead: [] };
  private list: Int32Array = new Int32Array(0);
  private sx = 0; private sy = 0; private sz = 0;

  constructor(private readonly world: CollisionWorld, private readonly range: number, private readonly lamps: readonly Lamp[], private readonly rays: readonly Vector3[]) {
    this.bounds = new Float64Array(world.brushes.length * 6);
    world.brushes.forEach(({ min, max }, i) => this.bounds.set([min.x, min.y, min.z, max.x, max.y, max.z], i * 6));
    this.first = new Int32Array(world.brushes.length + 1);
    world.brushes.forEach((b, i) => { this.first[i + 1] = this.first[i]! + b.planeCount * 4; });
    this.planes = new Float64Array(this.first[world.brushes.length]!);
    world.brushes.forEach((b, i) => this.planes.set(b.planes.subarray(0, b.planeCount * 4), this.first[i]!));
    this.blocker = new Int32Array(lamps.length).fill(-1);
  }

  /** Start of the following rays. */
  from(x: number, y: number, z: number): void {
    this.sx = x; this.sy = y; this.sz = z;
    const cx = Math.floor(x), cy = Math.floor(y), cz = Math.floor(z);
    const key = ((cx + 1024) * 2048 + cy + 1024) * 2048 + cz + 1024;
    let list = this.near.get(key);
    if (list === undefined) this.near.set(key, (list = this.gather(cx, cy, cz)));
    this.list = list;
    const bx = Math.floor(x / BLOCK), by = Math.floor(y / BLOCK), bz = Math.floor(z / BLOCK), at = ((bx + 1024) * 2048 + by + 1024) * 2048 + bz + 1024;
    let block = this.blocks.get(at);
    if (block === undefined) this.blocks.set(at, (block = this.survey((bx + 0.5) * BLOCK, (by + 0.5) * BLOCK, (bz + 0.5) * BLOCK)));
    this.block = block;
  }

  /** Lamps that can reach the origin, in their own order. */
  get inRange(): Int32Array {
    return this.block.lamps;
  }

  /** Free share of key ray `k` from the origin. */
  key(k: number): number {
    const ray = this.rays[k]!, list = this.block.ahead[k]!;
    this.end.set(this.sx + ray.x, this.sy + ray.y, this.sz + ray.z);
    let best = 1;
    for (let i = 0; i < list.length && best > 0; i++) best = Math.min(best, this.solid(list[i]!));
    return best;
  }

  /** Free share of a short ray along the unit direction, 1 when nothing is in the way. */
  trace(dx: number, dy: number, dz: number): number {
    const { sx, sy, sz, range, list, bounds } = this;
    const ex = sx + dx * range, ey = sy + dy * range, ez = sz + dz * range;
    const x0 = sx < ex ? sx : ex, x1 = sx < ex ? ex : sx, y0 = sy < ey ? sy : ey, y1 = sy < ey ? ey : sy, z0 = sz < ez ? sz : ez, z1 = sz < ez ? ez : sz;
    this.end.set(ex, ey, ez);
    let best = 1;
    for (let i = 0; i < list.length; i++) {
      const o = list[i]! * 6;
      if (bounds[o]! > x1 || bounds[o + 3]! < x0 || bounds[o + 1]! > y1 || bounds[o + 4]! < y0 || bounds[o + 2]! > z1 || bounds[o + 5]! < z0) continue;
      const f = this.solid(list[i]!);
      if (f < best) best = f;
      if (f === 0) break;
    }
    return best;
  }

  /** Something stands between the origin and lamp `n` at (x, y, z). */
  hidden(n: number, x: number, y: number, z: number): boolean {
    this.end.set(x, y, z);
    const last = this.blocker[n]!;
    if (last >= 0 && this.solid(last) < 1) return true;
    this.world.traceRay(this.start.set(this.sx, this.sy, this.sz), this.end, this.hit);
    if (this.hit.fraction >= 1) return false;
    this.blocker[n] = this.hit.brush;
    return true;
  }

  /** Free share of the ray from the origin to `end` in front of one solid. */
  private solid(index: number): number {
    const { sx, sy, sz, planes } = this, ex = this.end.x, ey = this.end.y, ez = this.end.z;
    let enter = -1, leave = 1, out = false;
    for (let p = this.first[index]!, n = this.first[index + 1]!; p < n; p += 4) {
      const nx = planes[p]!, ny = planes[p + 1]!, nz = planes[p + 2]!, d = planes[p + 3]!;
      const d1 = nx * sx + ny * sy + nz * sz - d, d2 = nx * ex + ny * ey + nz * ez - d;
      if (d1 > 0) {
        if (d2 > 0) return 1;
        out = true;
      } else if (d2 <= 0) continue;
      if (d1 > d2) {
        const f = (d1 - TRACE_EPSILON) / (d1 - d2);
        if (f > enter) enter = f;
      } else {
        const f = (d1 + TRACE_EPSILON) / (d1 - d2);
        if (f < leave) leave = f;
      }
    }
    if (!out) return 0; // starts inside
    return enter < leave && enter > -1 ? Math.max(0, enter) : 1;
  }

  private survey(x: number, y: number, z: number): Block {
    const half = BLOCK / 2 + 0.05, b = this.bounds, lamps: number[] = []; // the origin floats 3 cm off its vertex
    this.lamps.forEach((l, i) => {
      const dx = Math.max(0, Math.abs(l.x - x) - half), dy = Math.max(0, Math.abs(l.y - y) - half), dz = Math.max(0, Math.abs(l.z - z) - half);
      if (dx * dx + dy * dy + dz * dz <= l.range * l.range) lamps.push(i);
    });
    const ahead = this.rays.map((ray) => {
      const found: number[] = [];
      for (let i = 0, o = 0; o < b.length; i++, o += 6) {
        let t0 = 0, t1 = 1;
        for (let a = 0; a < 3; a++) {
          const s = a === 0 ? x : a === 1 ? y : z, d = a === 0 ? ray.x : a === 1 ? ray.y : ray.z;
          const lo = b[o + a]! - half - s, hi = b[o + a + 3]! + half - s;
          if (Math.abs(d) < 1e-9) { if (lo > 0 || hi < 0) t1 = -1; continue; }
          t0 = Math.max(t0, Math.min(lo / d, hi / d));
          t1 = Math.min(t1, Math.max(lo / d, hi / d));
        }
        if (t0 <= t1) found.push(i);
      }
      return Int32Array.from(found);
    });
    return { lamps: Int32Array.from(lamps), ahead };
  }

  private gather(cx: number, cy: number, cz: number): Int32Array {
    const b = this.bounds, r = this.range + 0.01, found: number[] = [];
    for (let i = 0, o = 0; o < b.length; i++, o += 6) {
      if (b[o]! <= cx + 1 + r && b[o + 3]! >= cx - r && b[o + 1]! <= cy + 1 + r && b[o + 4]! >= cy - r && b[o + 2]! <= cz + 1 + r && b[o + 5]! >= cz - r) found.push(i);
    }
    return Int32Array.from(found);
  }
}
