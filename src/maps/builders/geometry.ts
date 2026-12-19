// MapDef -> merged BufferGeometry per MatSlot (ARCHITECTURE §9.1). Client-only: imports three (exempt from the purity scan).
// M1 greybox scope: per-prim faces with normals, world-space box-projected UVs, vertex colours = 1,
// faces subdivided to <= MAX_CELL metres, stairs as visual steps. No hidden-face culling, no bake yet.
import { BufferAttribute, BufferGeometry } from 'three';
import type { Vec3T } from '../../core/types';
import type { CylinderPrim, MapDef, MatSlot, ObbPrim, PickupSpot, Prim, RampPrim, StairsPrim } from '../MapDef';

/** Maximum face cell size in metres (vertex lighting resolution). */
export const MAX_CELL = 2;
const DEFAULT_UV_SCALE = 2;
const DEFAULT_CYL_SIDES = 16;
const EDGE_STRIP = 0.05;

type V3 = [number, number, number];

/** Growable per-slot vertex/index streams. */
class Acc {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
  get vertexCount(): number {
    return this.pos.length / 3;
  }
}

const cellsFor = (len: number): number => Math.max(1, Math.ceil(len / MAX_CELL - 1e-6));
const dist = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function pushVertex(acc: Acc, p: V3, n: V3, uvScale: number, boxUv: boolean): number {
  const i = acc.vertexCount;
  acc.pos.push(p[0], p[1], p[2]);
  acc.nor.push(n[0], n[1], n[2]);
  if (boxUv) {
    const ax = Math.abs(n[0]);
    const ay = Math.abs(n[1]);
    const az = Math.abs(n[2]);
    if (ax >= ay && ax >= az) acc.uv.push(p[2] / uvScale, p[1] / uvScale);
    else if (ay >= az) acc.uv.push(p[0] / uvScale, p[2] / uvScale);
    else acc.uv.push(p[0] / uvScale, p[1] / uvScale);
  }
  return i;
}

/**
 * Adds a planar triangle or parallelogram (p0,p1,p2,p3: p0->p1 is the u axis, p0->p3 the v axis), subdivided to <= MAX_CELL.
 * `outward` decides which side is the front face (works for non-convex prims such as stairs).
 */
function addPoly(acc: Acc, pts: V3[], outward: V3, uvScale: number): void {
  const p0 = pts[0];
  const p1 = pts[1];
  const pLast = pts.length === 4 ? pts[3] : pts[2];
  const e1: V3 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
  const e2: V3 = [pLast[0] - p0[0], pLast[1] - p0[1], pLast[2] - p0[2]];
  let n: V3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const len = Math.hypot(n[0], n[1], n[2]);
  if (len < 1e-9) return; // degenerate
  n = [n[0] / len, n[1] / len, n[2] / len];
  const flip = n[0] * outward[0] + n[1] * outward[1] + n[2] * outward[2] < 0;
  if (flip) n = [-n[0], -n[1], -n[2]];
  const tri = (a: number, b: number, c: number): void => {
    if (flip) acc.idx.push(a, c, b);
    else acc.idx.push(a, b, c);
  };

  if (pts.length === 4) {
    const nu = cellsFor(Math.hypot(e1[0], e1[1], e1[2]));
    const nv = cellsFor(Math.hypot(e2[0], e2[1], e2[2]));
    const base = acc.vertexCount;
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const s = i / nu;
        const t = j / nv;
        pushVertex(acc, [p0[0] + e1[0] * s + e2[0] * t, p0[1] + e1[1] * s + e2[1] * t, p0[2] + e1[2] * s + e2[2] * t], n, uvScale, true);
      }
    }
    const w = nu + 1;
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = base + j * w + i;
        tri(a, a + 1, a + w + 1);
        tri(a, a + w + 1, a + w);
      }
    }
  } else {
    const nn = cellsFor(Math.max(dist(p0, p1), dist(p0, pLast), dist(p1, pLast)));
    const index = new Map<number, number>();
    for (let j = 0; j <= nn; j++) {
      for (let i = 0; i + j <= nn; i++) {
        const s = i / nn;
        const t = j / nn;
        index.set(j * (nn + 1) + i, pushVertex(acc, [p0[0] + e1[0] * s + e2[0] * t, p0[1] + e1[1] * s + e2[1] * t, p0[2] + e1[2] * s + e2[2] * t], n, uvScale, true));
      }
    }
    const at = (i: number, j: number): number => index.get(j * (nn + 1) + i) as number;
    for (let j = 0; j < nn; j++) {
      for (let i = 0; i + j < nn; i++) {
        tri(at(i, j), at(i + 1, j), at(i, j + 1));
        if (i + j < nn - 1) tri(at(i + 1, j), at(i + 1, j + 1), at(i, j + 1));
      }
    }
  }
}

type Xf = (p: V3) => V3;

/** Six faces of an axis-aligned box in local space, mapped through `xf` (identity for plain boxes). */
function addBoxFaces(acc: Acc, min: Vec3T, max: Vec3T, uvScale: number, xf?: Xf): void {
  const [x0, y0, z0] = min;
  const [x1, y1, z1] = max;
  const f = (p: V3): V3 => (xf ? xf(p) : p);
  const c = f([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]);
  const quad = (a: V3, b: V3, cc: V3, d: V3): void => {
    const pts = [f(a), f(b), f(cc), f(d)];
    const fc: V3 = [(pts[0][0] + pts[2][0]) / 2, (pts[0][1] + pts[2][1]) / 2, (pts[0][2] + pts[2][2]) / 2];
    addPoly(acc, pts, [fc[0] - c[0], fc[1] - c[1], fc[2] - c[2]], uvScale);
  };
  quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]); // -x
  quad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]); // +x
  quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]); // -y
  quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]); // +y
  quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]); // -z
  quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); // +z
}

/** Thin emissive strips along the four top edges of a (possibly rotated) box. */
function addEdgeGlow(trim: Acc, min: Vec3T, max: Vec3T, uvScale: number, xf?: Xf): void {
  const e = 0.01;
  const [x0, , z0] = min;
  const [x1, y1, z1] = max;
  const ya = y1 - EDGE_STRIP;
  const yb = y1 + e;
  addBoxFaces(trim, [x0 - e, ya, z0 - e], [x1 + e, yb, z0 + EDGE_STRIP], uvScale, xf);
  addBoxFaces(trim, [x0 - e, ya, z1 - EDGE_STRIP], [x1 + e, yb, z1 + e], uvScale, xf);
  addBoxFaces(trim, [x0 - e, ya, z0 + EDGE_STRIP], [x0 + EDGE_STRIP, yb, z1 - EDGE_STRIP], uvScale, xf);
  addBoxFaces(trim, [x1 - EDGE_STRIP, ya, z0 + EDGE_STRIP], [x1 + e, yb, z1 - EDGE_STRIP], uvScale, xf);
}

/** Maps (t along the rise direction 0..1, w across 0..1, absolute y) to world space for a ramp/stairs prim. */
function wedgeMapper(p: RampPrim | StairsPrim): (t: number, w: number, y: number) => V3 {
  const [x0, , z0] = p.min;
  const [x1, , z1] = p.max;
  const dx = x1 - x0;
  const dz = z1 - z0;
  switch (p.up) {
    case '+x': return (t, w, y) => [x0 + t * dx, y, z0 + w * dz];
    case '-x': return (t, w, y) => [x1 - t * dx, y, z0 + w * dz];
    case '+z': return (t, w, y) => [x0 + w * dx, y, z0 + t * dz];
    case '-z': return (t, w, y) => [x0 + w * dx, y, z1 - t * dz];
  }
}

function sub(a: V3, b: V3): V3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function addRamp(acc: Acc, p: RampPrim, uvScale: number): void {
  const W = wedgeMapper(p);
  const y0 = p.min[1];
  const y1 = p.max[1];
  const dT = sub(W(1, 0, 0), W(0, 0, 0));
  const dW = sub(W(0, 1, 0), W(0, 0, 0));
  const neg = (v: V3): V3 => [-v[0], -v[1], -v[2]];
  addPoly(acc, [W(0, 0, y0), W(1, 0, y0), W(1, 1, y0), W(0, 1, y0)], [0, -1, 0], uvScale);
  addPoly(acc, [W(1, 0, y0), W(1, 1, y0), W(1, 1, y1), W(1, 0, y1)], dT, uvScale);
  addPoly(acc, [W(0, 0, y0), W(1, 0, y1), W(1, 1, y1), W(0, 1, y0)], [0, 1, 0], uvScale);
  addPoly(acc, [W(0, 0, y0), W(1, 0, y0), W(1, 0, y1)], neg(dW), uvScale);
  addPoly(acc, [W(0, 1, y0), W(1, 1, y0), W(1, 1, y1)], dW, uvScale);
}

function addStairs(acc: Acc, p: StairsPrim, uvScale: number): void {
  const W = wedgeMapper(p);
  const y0 = p.min[1];
  const y1 = p.max[1];
  const n = Math.max(1, Math.floor(p.steps));
  const hs = (y1 - y0) / n;
  const dT = sub(W(1, 0, 0), W(0, 0, 0));
  const dW = sub(W(0, 1, 0), W(0, 0, 0));
  const neg = (v: V3): V3 => [-v[0], -v[1], -v[2]];
  addPoly(acc, [W(0, 0, y0), W(1, 0, y0), W(1, 1, y0), W(0, 1, y0)], [0, -1, 0], uvScale);
  addPoly(acc, [W(1, 0, y0), W(1, 1, y0), W(1, 1, y1), W(1, 0, y1)], dT, uvScale);
  for (let i = 0; i < n; i++) {
    const t0 = i / n;
    const t1 = (i + 1) / n;
    const yi = y0 + (i + 1) * hs;
    addPoly(acc, [W(t0, 0, yi), W(t1, 0, yi), W(t1, 1, yi), W(t0, 1, yi)], [0, 1, 0], uvScale); // tread
    addPoly(acc, [W(t0, 0, yi - hs), W(t0, 1, yi - hs), W(t0, 1, yi), W(t0, 0, yi)], neg(dT), uvScale); // riser
    addPoly(acc, [W(t0, 0, y0), W(t1, 0, y0), W(t1, 0, yi), W(t0, 0, yi)], neg(dW), uvScale);
    addPoly(acc, [W(t0, 1, y0), W(t1, 1, y0), W(t1, 1, yi), W(t0, 1, yi)], dW, uvScale);
  }
}

function addCylinder(acc: Acc, p: CylinderPrim, uvScale: number): void {
  const sides = Math.max(3, Math.floor(p.sides ?? DEFAULT_CYL_SIDES));
  const [cx, y0, cz] = p.base;
  const r = p.radius;
  const h = p.height;
  const ny = cellsFor(h);
  const base = acc.vertexCount;
  for (let j = 0; j <= ny; j++) {
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const y = y0 + (h * j) / ny;
      acc.pos.push(cx + r * c, y, cz + r * s);
      acc.nor.push(c, 0, s);
      acc.uv.push((a * r) / uvScale, y / uvScale);
    }
  }
  const w = sides + 1;
  for (let j = 0; j < ny; j++) {
    for (let k = 0; k < sides; k++) {
      const a = base + j * w + k;
      acc.idx.push(a + 1, a, a + w);
      acc.idx.push(a + 1, a + w, a + w + 1);
    }
  }
  for (const top of [true, false]) {
    const y = top ? y0 + h : y0;
    const ny1 = top ? 1 : -1;
    const centre = acc.vertexCount;
    acc.pos.push(cx, y, cz);
    acc.nor.push(0, ny1, 0);
    acc.uv.push(cx / uvScale, cz / uvScale);
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      acc.pos.push(cx + r * Math.cos(a), y, cz + r * Math.sin(a));
      acc.nor.push(0, ny1, 0);
      acc.uv.push((cx + r * Math.cos(a)) / uvScale, (cz + r * Math.sin(a)) / uvScale);
    }
    for (let k = 0; k < sides; k++) {
      const a = centre + 1 + k;
      const b = centre + 1 + ((k + 1) % sides);
      if (top) acc.idx.push(centre, b, a);
      else acc.idx.push(centre, a, b);
    }
  }
}

function addObb(acc: Acc, trim: Acc, p: ObbPrim, uvScale: number): void {
  const th = (p.yawDeg * Math.PI) / 180;
  const c = Math.cos(th);
  const s = Math.sin(th);
  const [cx, cy, cz] = p.center;
  const xf: Xf = (q) => [cx + q[0] * c + q[2] * s, cy + q[1], cz - q[0] * s + q[2] * c];
  const min: Vec3T = [-p.half[0], -p.half[1], -p.half[2]];
  const max: Vec3T = [p.half[0], p.half[1], p.half[2]];
  addBoxFaces(acc, min, max, uvScale, xf);
  if (p.edgeGlow) addEdgeGlow(trim, min, max, uvScale, xf);
}

export function slotAcc(slots: Map<MatSlot, Acc>, slot: MatSlot): Acc {
  let a = slots.get(slot);
  if (!a) {
    a = new Acc();
    slots.set(slot, a);
  }
  return a;
}

function addPrim(slots: Map<MatSlot, Acc>, p: Prim): void {
  if (p.visible === false) return;
  const acc = slotAcc(slots, p.mat);
  const uvScale = p.uvScale ?? DEFAULT_UV_SCALE;
  switch (p.kind) {
    case 'box':
      addBoxFaces(acc, p.min, p.max, uvScale);
      if (p.edgeGlow) addEdgeGlow(slotAcc(slots, 'trim'), p.min, p.max, uvScale);
      break;
    case 'ramp': addRamp(acc, p, uvScale); break;
    case 'stairs': addStairs(acc, p, uvScale); break;
    case 'cylinder': addCylinder(acc, p, uvScale); break;
    case 'obb': addObb(acc, slotAcc(slots, 'trim'), p, uvScale); break;
  }
}

/** Pedestal under every pickup spot: 0.9 m disc, 0.08 m high, metal base + accent ring. */
function addPedestal(slots: Map<MatSlot, Acc>, spot: PickupSpot): void {
  const [x, y, z] = spot.pos;
  addCylinder(slotAcc(slots, 'metal'), { kind: 'cylinder', mat: 'metal', base: [x, y, z], radius: 0.45, height: 0.08, sides: 12 }, DEFAULT_UV_SCALE);
  addCylinder(slotAcc(slots, 'accent'), { kind: 'cylinder', mat: 'accent', base: [x, y + 0.08, z], radius: 0.36, height: 0.01, sides: 12 }, DEFAULT_UV_SCALE);
}

function toGeometry(acc: Acc): BufferGeometry {
  const g = new BufferGeometry();
  const n = acc.vertexCount;
  g.setAttribute('position', new BufferAttribute(new Float32Array(acc.pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(acc.nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(acc.uv), 2));
  g.setAttribute('color', new BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  g.setIndex(new BufferAttribute(n > 65535 ? new Uint32Array(acc.idx) : new Uint16Array(acc.idx), 1));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

function finish(slots: Map<MatSlot, Acc>): Map<MatSlot, BufferGeometry> {
  const out = new Map<MatSlot, BufferGeometry>();
  for (const [slot, acc] of slots) if (acc.idx.length > 0) out.set(slot, toGeometry(acc));
  return out;
}

/** Merged geometry of a list of prims, one BufferGeometry per MatSlot (invisible prims skipped). */
export function buildPrimGeometry(prims: readonly Prim[]): Map<MatSlot, BufferGeometry> {
  const slots = new Map<MatSlot, Acc>();
  for (const p of prims) addPrim(slots, p);
  return finish(slots);
}

/** Level geometry for a map: all visible prims plus pickup pedestals, merged per MatSlot. */
export function buildMapGeometry(map: MapDef): Map<MatSlot, BufferGeometry> {
  const slots = new Map<MatSlot, Acc>();
  for (const p of map.prims) addPrim(slots, p);
  for (const spot of map.pickups) addPedestal(slots, spot);
  return finish(slots);
}

/** Total triangle count over a geometry map. */
export function countTriangles(geos: ReadonlyMap<MatSlot, BufferGeometry>): number {
  let t = 0;
  for (const g of geos.values()) t += (g.index?.count ?? 0) / 3;
  return t;
}
