// Keeps surfaces that lie in the same plane from fighting for the depth buffer. Arena parts are placed by hand and by formula, so a
// beam may end flush with a ceiling or two trims may cross on a wall. Which one a pixel shows then depends on rounding: it flickers
// as soon as the head moves. This pass finds such faces after all builders ran and lifts the smaller surface along its normal by STEP.
//
// STEP: a 24-bit depth buffer with the near plane at 0.05 m resolves 3 mm up to 50 m, the longest view in any arena. Nothing is
// added or removed, only vertices of faces that overlap another one move, and only in the picture: collision has its own geometry.
export interface FaceStream { pos: number[]; idx: number[] }

export const STEP = 0.003;
/** Pieces this close are meant to lie in one plane; of two, the smaller is the detail on the larger. */
const SAME = 0.0002;
/** No face leaves its place by more than this, however many share the plane. */
const MAX_LIFT = 0.015;
/** Overlaps narrower than this (m) are common edges, not common area. */
const EDGE = 0.0015;

interface Flat {
  s: FaceStream;
  /** Index range of its triangles, vertex range of its corners. */
  i0: number; i1: number; v0: number; v1: number;
  nx: number; ny: number; nz: number;
  d: number; lift: number; area: number;
  /** Whole surface the face is a piece of: pieces of one slot that join in one plane. */
  part: Flat; whole: number;
  /** Extent on the two axes of the plane. */
  a0: number; a1: number; b0: number; b1: number;
}

/** Moves faces apart that would flicker. Returns how many it moved. */
export function separateCoplanar(streams: Iterable<FaceStream>): number {
  const groups = new Map<number, Flat[]>();
  for (const s of streams) collect(s, groups);
  let moved = 0;
  for (const g of groups.values()) if (g.length > 1) moved += separate(g);
  return moved;
}

/** Splits a stream into its flat faces: every builder writes a face as its own run of vertices. */
function collect(s: FaceStream, groups: Map<number, Flat[]>): void {
  const { pos, idx } = s;
  for (let i = 0; i < idx.length;) {
    const i0 = i;
    let v0 = Infinity, v1 = -1, sx = 0, sy = 0, sz = 0, flat = true;
    for (; i < idx.length; i += 3) {
      const a = idx[i]!, b = idx[i + 1]!, c = idx[i + 2]!, lo = Math.min(a, b, c), hi = Math.max(a, b, c);
      if (i > i0 && lo > v1) break;
      v0 = Math.min(v0, lo); v1 = Math.max(v1, hi);
      const ax = pos[a * 3]!, ay = pos[a * 3 + 1]!, az = pos[a * 3 + 2]!;
      const ux = pos[b * 3]! - ax, uy = pos[b * 3 + 1]! - ay, uz = pos[b * 3 + 2]! - az;
      const wx = pos[c * 3]! - ax, wy = pos[c * 3 + 1]! - ay, wz = pos[c * 3 + 2]! - az;
      const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx;
      // Round bodies share vertices between faces of different direction.
      if (flat && i > i0) { const dot = x * sx + y * sy + z * sz; if (dot * dot < 0.99999 * (x * x + y * y + z * z) * (sx * sx + sy * sy + sz * sz)) flat = false; }
      sx += x; sy += y; sz += z;
    }
    const l = Math.hypot(sx, sy, sz);
    if (!flat || l < 1e-6) continue;
    const nx = sx / l, ny = sy / l, nz = sz / l, o = idx[i0]! * 3;
    const f = { s, i0, i1: i, v0, v1, nx, ny, nz, d: nx * pos[o]! + ny * pos[o + 1]! + nz * pos[o + 2]!, lift: 0, area: l / 2, whole: l / 2, a0: Infinity, a1: -Infinity, b0: Infinity, b1: -Infinity } as Flat;
    f.part = f;
    const [p, q] = axes(f);
    for (let k = i0; k < i; k++) {
      const v = idx[k]! * 3, a = pos[v + p]!, b = pos[v + q]!;
      if (a < f.a0) f.a0 = a;
      if (a > f.a1) f.a1 = a;
      if (b < f.b0) f.b0 = b;
      if (b > f.b1) f.b1 = b;
    }
    const key = (Math.round(nx * 200) + 256) * 262144 + (Math.round(ny * 200) + 256) * 512 + Math.round(nz * 200) + 256;
    const list = groups.get(key);
    if (list === undefined) groups.set(key, [f]); else list.push(f);
  }
}

function axes(f: Flat): readonly [number, number] {
  const x = Math.abs(f.nx), y = Math.abs(f.ny), z = Math.abs(f.nz);
  return x >= y && x >= z ? [1, 2] : y >= z ? [0, 2] : [0, 1];
}

function separate(all: Flat[]): number {
  all.sort((a, b) => a.d - b.d);
  let moved = 0;
  for (let from = 0; from < all.length;) {
    // One layer: faces that a lifted neighbour could reach.
    let to = from + 1;
    while (to < all.length && all[to]!.d - all[to - 1]!.d < STEP + MAX_LIFT) to++;
    if (to - from > 1) moved += layer(all.slice(from, to));
    from = to;
  }
  return moved;
}

function layer(faces: Flat[]): number {
  // From the back to the front; in one plane the larger surface lies behind.
  let plane = faces[0]!.d, rank = 0;
  const ranks = new Map<Flat, number>();
  for (const f of faces) {
    if (f.d - plane > SAME) { plane = f.d; rank++; }
    ranks.set(f, rank);
  }
  // A deck of many pieces has to win or lose as one, or it shows through the other in splinters.
  let any = false;
  neighbours(faces, (f, o) => {
    if (any && (f.s !== o.s || root(f) === root(o))) return;
    if (touch(f, o, EDGE)) any = true;
    else if (f.s === o.s && ranks.get(f) === ranks.get(o) && touch(f, o, -EDGE)) {
      const a = root(f), b = root(o);
      if (a !== b) { b.part = a; a.whole += b.whole; }
    }
  });
  if (!any) return 0;
  const order = new Map<Flat, number>();
  for (const f of faces) if (!order.has(root(f))) order.set(root(f), order.size);
  faces.sort((a, b) => ranks.get(a)! - ranks.get(b)! || root(b).whole - root(a).whole || order.get(root(a))! - order.get(root(b))! || b.area - a.area);
  const under: Flat[][] = faces.map(() => []);
  neighbours(faces, (f, o, i) => { if (f.d - o.d < STEP + MAX_LIFT && touch(f, o, EDGE)) under[i]!.push(o); });
  let moved = 0;
  for (let from = 0, to = 0; from < faces.length; from = to) {
    // A surface rises as a whole: a step between two of its pieces would be a slit that shows what lies below.
    const whole = root(faces[from]!);
    let rise = 0;
    for (to = from; to < faces.length && root(faces[to]!) === whole; to++) {
      for (const o of under[to]!) if (root(o) !== whole) rise = Math.max(rise, over(faces[to]!, o));
    }
    for (let i = from; i < to; i++) {
      const f = faces[i]!, p = f.s.pos;
      let lift = rise;
      for (const o of under[i]!) if (root(o) === whole) lift = Math.max(lift, over(f, o));
      if (lift < 1e-5) continue; // rounding of the 3 mm themselves must not start another round
      f.lift = Math.min(lift, MAX_LIFT);
      for (let v = f.v0; v <= f.v1; v++) { p[v * 3]! += f.nx * f.lift; p[v * 3 + 1]! += f.ny * f.lift; p[v * 3 + 2]! += f.nz * f.lift; }
      moved++;
    }
  }
  return moved;
}

/** How far `f` has to rise to lie one step above `o`. */
function over(f: Flat, o: Flat): number {
  return o.d + o.lift + STEP - f.d;
}

function root(f: Flat): Flat {
  while (f.part !== f) f = f.part = f.part.part;
  return f;
}

/** Visits every face with all earlier faces near it. */
function neighbours(faces: Flat[], visit: (f: Flat, earlier: Flat, i: number) => void): void {
  const cells = new Map<number, number[]>(), stamp = new Int32Array(faces.length).fill(-1);
  for (let i = 0; i < faces.length; i++) {
    const f = faces[i]!;
    const x0 = Math.floor((f.a0 - EDGE) / 2), x1 = Math.floor((f.a1 + EDGE) / 2), y0 = Math.floor((f.b0 - EDGE) / 2), y1 = Math.floor((f.b1 + EDGE) / 2);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const key = (x + 512) * 1024 + y + 512;
      let cell = cells.get(key);
      if (cell === undefined) cells.set(key, (cell = []));
      for (const j of cell) {
        if (stamp[j] === i) continue;
        stamp[j] = i;
        visit(f, faces[j]!, i);
      }
      cell.push(i);
    }
  }
}

/** Common area of two faces, at least `min` wide. A negative `min` also accepts a common edge. */
function touch(f: Flat, o: Flat, min: number): boolean {
  if (Math.min(f.a1, o.a1) - Math.max(f.a0, o.a0) < min || Math.min(f.b1, o.b1) - Math.max(f.b0, o.b0) < min) return false;
  const [p, q] = axes(f);
  for (let i = f.i0; i < f.i1; i += 3) for (let k = o.i0; k < o.i1; k += 3) if (!apart(f.s, i, o.s, k, p, q, min) && !apart(o.s, k, f.s, i, p, q, min)) return true;
  return false;
}

/** One side of triangle `i` keeps triangle `k` out (separating axis). */
function apart(s: FaceStream, i: number, t: FaceStream, k: number, p: number, q: number, min: number): boolean {
  for (let e = 0; e < 3; e++) {
    const a = s.idx[i + e]! * 3, b = s.idx[i + (e + 1) % 3]! * 3, c = s.idx[i + (e + 2) % 3]! * 3;
    const ax = s.pos[a + p]!, ay = s.pos[a + q]!, l = Math.hypot(s.pos[b + p]! - ax, s.pos[b + q]! - ay) || 1;
    let nx = (s.pos[b + q]! - ay) / l, ny = -(s.pos[b + p]! - ax) / l;
    if ((s.pos[c + p]! - ax) * nx + (s.pos[c + q]! - ay) * ny < 0) { nx = -nx; ny = -ny; } // towards the triangle's inside
    let far = -Infinity;
    for (let m = 0; m < 3; m++) { const v = t.idx[k + m]! * 3; far = Math.max(far, (t.pos[v + p]! - ax) * nx + (t.pos[v + q]! - ay) * ny); }
    if (far < min) return true;
  }
  return false;
}
