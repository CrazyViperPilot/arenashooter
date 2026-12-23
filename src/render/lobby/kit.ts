// Fabrication kit of the lobby (docs/menu-lobby): plates, boxes, bands and lathe parts in local metres, collected into one
// geometry per level material slot. Pure and deterministic, so the room can be measured in tests without a browser.
import { BufferAttribute, BufferGeometry, ShapeUtils, Vector2 } from 'three';
import type { MatSlot } from '../../maps/MapDef';

export type P3 = [number, number, number];
export type P2 = [number, number];

/** Finishes: level material slot and paint (linear multiplier). `trim` is cyan light, `accent` white light, `pad` the arena's colour. */
export const FINISH = {
  deck: ['floor', [0.95, 0.98, 1.05]],
  deckPale: ['floor', [1.45, 1.5, 1.6]],
  deckDeep: ['floor', [0.46, 0.48, 0.54]],
  grate: ['grate', [0.7, 0.72, 0.8]],
  wall: ['wall', [1.12, 1.14, 1.2]],
  wallPale: ['wall', [1.5, 1.52, 1.6]],
  wallDeep: ['wall', [0.46, 0.48, 0.55]],
  steel: ['metal', [0.9, 0.92, 0.96]],
  steelPale: ['metal', [1.7, 1.72, 1.78]],
  steelDeep: ['metal', [0.42, 0.44, 0.5]],
  dark: ['dark', [0.8, 0.82, 0.88]],
  carbon: ['dark', [0.36, 0.37, 0.42]],
  black: ['dark', [0.14, 0.145, 0.17]],
  cyan: ['trim', [1, 1, 1]],
  cyanSoft: ['trim', [0.5, 0.52, 0.55]],
  cyanDim: ['trim', [0.2, 0.22, 0.25]],
  lamp: ['accent', [1.02, 1.1, 1.24]],
  lampSoft: ['accent', [0.46, 0.53, 0.66]],
  lampRim: ['accent', [0.13, 0.17, 0.24]],
  ink: ['accent', [1.1, 1.14, 1.2]],
  amber: ['accent', [1.5, 0.78, 0.22]],
  amberDim: ['accent', [0.5, 0.25, 0.07]],
  // Takes the colour of the chosen arena (own material on the pad slot).
  signal: ['pad', [1, 1, 1]],
  signalDim: ['pad', [0.3, 0.3, 0.3]],
} as const satisfies Record<string, readonly [MatSlot, readonly [number, number, number]]>;
export type Finish = keyof typeof FINISH;

/** Fabricated parts and cladding keep only the grain of the texture: its joints would cut across their own edges. */
const PATTERNED: ReadonlySet<Finish> = new Set<Finish>(['deck', 'deckPale', 'deckDeep', 'grate', 'dark', 'wallDeep']);
/** Joint-free area of the pattern on `metal` (panels) and on the two slots with the coated steel at half scale (wall, dark). */
const GRAIN = { metal: [0.475, 0.15, 0.026, 0.02], other: [0.8, 0.74, 0.034, 0.034] } as const;

/** Slots that shine by themselves: no normals, no baked light. */
export const GLOW_SLOTS: ReadonlySet<MatSlot> = new Set<MatSlot>(['trim', 'accent', 'pad']);

interface Store { pos: number[]; nor: number[]; uv: number[]; tint: number[]; idx: number[] }

/** Collects faces. Large faces are divided to `cell` metres, because light is stored per vertex. */
export class Workpiece {
  private readonly slots = new Map<MatSlot, Store>();
  constructor(readonly cell: number) {}

  /** Flat convex polygon, counter-clockwise seen from the front. */
  face(f: Finish, pts: readonly P3[]): void {
    const [slot, tint] = FINISH[f];
    let s = this.slots.get(slot);
    if (s === undefined) this.slots.set(slot, (s = { pos: [], nor: [], uv: [], tint: [], idx: [] }));
    const n = normal(pts);
    if (n === null) return;
    const cell = GLOW_SLOTS.has(slot) ? Infinity : this.cell, first = s.uv.length;
    if (pts.length === 4) this.quad(s, pts, n, tint, cell);
    else for (let i = 2; i < pts.length; i++) this.tri(s, pts[0]!, pts[i - 1]!, pts[i]!, n, tint, cell);
    if (PATTERNED.has(f)) return;
    const g = slot === 'metal' ? GRAIN.metal : GRAIN.other;
    for (let i = first; i < s.uv.length; i++) s.uv[i] = g[i % 2]! + s.uv[i]! * g[2 + (i % 2)]!;
  }

  private quad(s: Store, p: readonly P3[], n: P3, tint: readonly number[], cell: number): void {
    const a = steps(Math.max(dist(p[0]!, p[1]!), dist(p[3]!, p[2]!)), cell), b = steps(Math.max(dist(p[1]!, p[2]!), dist(p[0]!, p[3]!)), cell);
    const base = s.pos.length / 3;
    for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) vertex(s, mix(mix(p[0]!, p[1]!, i / a), mix(p[3]!, p[2]!, i / a), j / b), n, tint);
    for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) {
      const v = base + j * (a + 1) + i;
      s.idx.push(v, v + 1, v + a + 2, v, v + a + 2, v + a + 1);
    }
  }

  private tri(s: Store, a: P3, b: P3, c: P3, n: P3, tint: readonly number[], cell: number): void {
    const k = steps(Math.max(dist(a, b), dist(b, c), dist(c, a)), cell), base = s.pos.length / 3;
    for (let j = 0; j <= k; j++) for (let i = 0; i <= k - j; i++) {
      const u = i / k, v = j / k, w = 1 - u - v;
      vertex(s, [a[0] * w + b[0] * u + c[0] * v, a[1] * w + b[1] * u + c[1] * v, a[2] * w + b[2] * u + c[2] * v], n, tint);
    }
    const row = (j: number): number => base + j * (k + 1) - (j * (j - 1)) / 2;
    for (let j = 0; j < k; j++) for (let i = 0; i < k - j; i++) {
      s.idx.push(row(j) + i, row(j) + i + 1, row(j + 1) + i);
      if (i < k - j - 1) s.idx.push(row(j) + i + 1, row(j + 1) + i + 1, row(j + 1) + i);
    }
  }

  build(): Map<MatSlot, BufferGeometry> {
    const out = new Map<MatSlot, BufferGeometry>();
    for (const [slot, s] of this.slots) {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(s.pos), 3));
      g.setAttribute('normal', new BufferAttribute(new Float32Array(s.nor), 3));
      g.setAttribute('uv', new BufferAttribute(new Float32Array(s.uv), 2));
      g.setAttribute('color', new BufferAttribute(new Float32Array(s.tint), 3));
      g.setIndex(s.idx);
      g.computeBoundingSphere();
      out.set(slot, g);
    }
    return out;
  }
}

const steps = (length: number, cell: number): number => Math.max(1, Math.ceil(length / cell - 0.01));
const dist = (a: P3, b: P3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mix = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Newell normal: also right when the first corners lie on one line. */
function normal(p: readonly P3[]): P3 | null {
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!, b = p[(i + 1) % p.length]!;
    x += (a[1] - b[1]) * (a[2] + b[2]);
    y += (a[2] - b[2]) * (a[0] + b[0]);
    z += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const l = Math.hypot(x, y, z);
  return l < 1e-9 ? null : [x / l, y / l, z / l];
}

/** One texture repeat covers two metres; the pattern follows the face, so slanted walls are not stretched. */
function vertex(s: Store, p: P3, n: P3, tint: readonly number[]): void {
  s.pos.push(...p);
  s.nor.push(...n);
  s.tint.push(tint[0]!, tint[1]!, tint[2]!);
  const flat = Math.abs(n[1]) > 0.9, l = flat ? 1 : Math.hypot(n[0], n[2]);
  if (flat) s.uv.push(p[0] / 2, -p[2] / 2);
  else s.uv.push((p[0] * n[2] - p[2] * n[0]) / l / 2, p[1] / 2);
}

/** Local coordinate system that emits into a workpiece: x right, y up, z towards the viewer. */
export class Part {
  constructor(private readonly work: Workpiece, private readonly to: (x: number, y: number, z: number) => P3 = (x, y, z) => [x, y, z]) {}

  at(x: number, y: number, z: number): P3 {
    return this.to(x, y, z);
  }

  face(f: Finish, ...pts: P3[]): void {
    this.work.face(f, pts.map((p) => this.to(...p)));
  }

  /** Another coordinate system on the same workpiece. */
  based(to: (x: number, y: number, z: number) => P3): Part {
    return new Part(this.work, to);
  }

  /** Moved by (x, y, z), then leaned back by `tilt` and rolled by `roll` around the new origin (radians). */
  sub(x: number, y: number, z: number, tilt = 0, roll = 0): Part {
    const c = Math.cos(tilt), s = Math.sin(tilt), cr = Math.cos(roll), sr = Math.sin(roll);
    return new Part(this.work, (u, v, w) => {
      const a = u * cr - v * sr, b = u * sr + v * cr;
      return this.to(x + a, y + b * c + w * s, z - b * s + w * c);
    });
  }

  /** Extruded convex outline (counter-clockwise from the front) between z = back and z = front; `closed` adds the back. */
  plate(f: Finish, xy: readonly P2[], back: number, front: number, side: Finish = f, closed = false): void {
    this.face(f, ...xy.map(([x, y]): P3 => [x, y, front]));
    if (front === back) return;
    if (closed) this.face(side, ...xy.map(([x, y]): P3 => [x, y, back]).reverse());
    xy.forEach(([x, y], i) => {
      const [u, v] = xy[(i + 1) % xy.length]!;
      this.face(side, [x, y, back], [u, v, back], [u, v, front], [x, y, front]);
    });
  }

  box(f: Finish, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, side: Finish = f): void {
    this.plate(f, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z0, z1, side, true);
  }

  /** Frame between a convex outline and the same outline grown by `d`: front and both flanks. */
  band(f: Finish, xy: readonly P2[], d: number, back: number, front: number, inner: Finish = f): void {
    const o = inset(xy, -d);
    xy.forEach((a, i) => {
      const j = (i + 1) % xy.length, b = xy[j]!, p = o[i]!, q = o[j]!;
      this.face(f, [p[0], p[1], front], [q[0], q[1], front], [b[0], b[1], front], [a[0], a[1], front]);
      this.face(f, [p[0], p[1], back], [q[0], q[1], back], [q[0], q[1], front], [p[0], p[1], front]);
      this.face(inner, [b[0], b[1], back], [a[0], a[1], back], [a[0], a[1], front], [b[0], b[1], front]);
    });
  }

  /** Straight bar from (x0, y0) to (x1, y1) in the plane, `w` wide, between z = back and z = front. */
  bar(f: Finish, x0: number, y0: number, x1: number, y1: number, w: number, back: number, front: number, ext = 0): void {
    const l = Math.hypot(x1 - x0, y1 - y0), dx = (x1 - x0) / l, dy = (y1 - y0) / l, a = (-dy * w) / 2, b = (dx * w) / 2;
    const u0 = x0 - dx * ext, v0 = y0 - dy * ext, u1 = x1 + dx * ext, v1 = y1 + dy * ext;
    this.plate(f, [[u0 - a, v0 - b], [u1 - a, v1 - b], [u1 + a, v1 + b], [u0 + a, v0 + b]], back, front);
  }

  /** Any outline with holes as a raised relief. */
  relief(f: Finish, contour: readonly P2[], holes: readonly (readonly P2[])[], back: number, front: number, side: Finish = f): void {
    const ring = contour.map(([x, y]) => new Vector2(x, y)), inner = holes.map((h) => h.map(([x, y]) => new Vector2(x, y)));
    if (ShapeUtils.isClockWise(ring)) ring.reverse();
    for (const h of inner) if (!ShapeUtils.isClockWise(h)) h.reverse();
    const all = [ring, ...inner].flat();
    for (const t of ShapeUtils.triangulateShape(ring, inner)) this.face(f, ...t.map((i): P3 => [all[i]!.x, all[i]!.y, front]));
    if (front === back) return;
    for (const loop of [ring, ...inner]) loop.forEach((p, i) => {
      const q = loop[(i + 1) % loop.length]!;
      this.face(side, [p.x, p.y, back], [q.x, q.y, back], [q.x, q.y, front], [p.x, p.y, front]);
    });
  }

  /** Turned part around the y axis: rows of [height, radius, finish of the band up to the next row]. */
  lathe(sides: number, rows: readonly (readonly [number, number, Finish?])[], phase = 0): void {
    const pt = (r: number, h: number, i: number): P3 => {
      const a = ((i + phase) / sides) * Math.PI * 2;
      return [Math.sin(a) * r, h, Math.cos(a) * r];
    };
    for (let k = 1; k < rows.length; k++) {
      const [h0, r0, f] = rows[k - 1]!, [h1, r1] = rows[k]!;
      if (f === undefined) continue;
      for (let i = 0; i < sides; i++) {
        const q = [pt(r0, h0, i), pt(r0, h0, i + 1), pt(r1, h1, i + 1), pt(r1, h1, i)];
        this.face(f, ...(r0 === 0 ? [q[0]!, q[2]!, q[3]!] : r1 === 0 ? q.slice(0, 3) : q));
      }
    }
  }
}

/** Convex counter-clockwise outline moved inwards by `d` (outwards for negative values). */
export function inset(p: readonly P2[], d: number): P2[] {
  const n = p.length;
  return p.map((b, i) => {
    const a = p[(i + n - 1) % n]!, c = p[(i + 1) % n]!;
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const n1: P2 = [-(b[1] - a[1]) / l1, (b[0] - a[0]) / l1], n2: P2 = [-(c[1] - b[1]) / l2, (c[0] - b[0]) / l2];
    const k = d / (1 + n1[0] * n2[0] + n1[1] * n2[1]);
    return [b[0] + (n1[0] + n2[0]) * k, b[1] + (n1[1] + n2[1]) * k];
  });
}

/** The part of a convex outline between x = lo and x = hi. */
export function clipX(p: readonly P2[], lo: number, hi: number): P2[] {
  const cut = (q: readonly P2[], keep: (x: number) => boolean, at: number): P2[] => {
    const out: P2[] = [];
    q.forEach((a, i) => {
      const b = q[(i + 1) % q.length]!;
      if (keep(a[0])) out.push(a);
      if (keep(a[0]) !== keep(b[0])) out.push([at, a[1] + ((b[1] - a[1]) * (at - a[0])) / (b[0] - a[0])]);
    });
    return out;
  };
  return cut(cut(p, (x) => x >= lo, lo), (x) => x <= hi, hi);
}

/** Leaning blade with one notched corner (top right), the basic shape of the game's displays, as a counter-clockwise outline. */
export function bladePoly(x: number, y: number, w: number, h: number, lean: number, notch: number): P2[] {
  const s = lean * h;
  const out: P2[] = [[x, y], [x + w - s, y], [x + w - lean * notch, y + h - notch]];
  if (notch > 0) out.push([x + w - notch, y + h]);
  else out[2] = [x + w, y + h];
  out.push([x + s, y + h]);
  return out;
}
