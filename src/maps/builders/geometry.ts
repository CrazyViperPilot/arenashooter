// MapDef -> merged BufferGeometry per MatSlot (ARCHITECTURE §9.1). Client-only: imports three (exempt from the purity scan).
// Per-prim faces with normals, world-space box-projected UVs, vertex colours = 1 unless glow is authored (bake.ts fills lit slots),
// faces subdivided to <= `cell` metres (2 m greybox, 1 m when baking), stairs as visual steps, edge-glow strips, pickup pedestals.
// `buildMapGeometry(map, { cull: true })` drops face cells that are buried inside another solid prim (hidden-face culling)
// and compacts the vertex buffers.
import { foundryDetails } from './foundryDetails';
import { spireDetails } from './spireDetails';
import { templeDetails } from './templeDetails';
import { academyDetails } from './academyDetails';
import { archiveDetails } from './archiveDetails';
import { calderaDetails } from './calderaDetails';
import { canyonDetails } from './canyonDetails';
import { caravanDetails } from './caravanDetails';
import { districtDetails } from './districtDetails';
import { highlineDetails } from './highlineDetails';
import { meridianDetails } from './meridianDetails';
import { reactorDetails } from './reactorDetails';
import { separateCoplanar } from './separate';
import type { Face } from './steelwork';
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import type { Vec3T } from '../../core/types';
import { brushFromBox, brushFromCylinder, brushFromObb, brushFromPrism, brushFromRamp, type Brush } from '../../sim/collision/Brush';
import { CollisionWorld } from '../../sim/collision/CollisionWorld';
import { slopeAt } from '../slope';
import type { BoxPrim, CylinderPrim, MapDef, MatSlot, ObbPrim, PickupSpot, Prim, PrismPrim, RampPrim, StairsPrim } from '../MapDef';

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
  glow: number[] = [];
  tint: V3[] = [];
  get vertexCount(): number {
    return this.pos.length / 3;
  }
}

// Build context (module-level because the builders are synchronous and single-threaded; reset in `withContext`).
let cellSize = MAX_CELL;
let solidWorld: CollisionWorld | null = null;
const CULL_OFFSET = 0.02; // metres along the face normal before testing "inside another solid"
const _c = new Vector3();
const _h = new Vector3(0.002, 0.002, 0.002);

const cellsFor = (len: number): number => Math.max(1, Math.ceil(len / cellSize - 1e-6));

/** True when the point `p` pushed out of its face by CULL_OFFSET lies inside a solid brush (so the face is buried). */
function buried(p: V3, n: V3): boolean {
  if (solidWorld === null) return false;
  _c.set(p[0] + n[0] * CULL_OFFSET, p[1] + n[1] * CULL_OFFSET, p[2] + n[2] * CULL_OFFSET);
  return solidWorld.testBox(_c, _h);
}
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
function addPoly(acc: Acc, pts: V3[], outward: V3, uvScale: number, coarse = false): void {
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

  const at3 = (s: number, t: number): V3 => [p0[0] + e1[0] * s + e2[0] * t, p0[1] + e1[1] * s + e2[1] * t, p0[2] + e1[2] * s + e2[2] * t];
  if (pts.length === 4) {
    const nu = coarse ? 1 : cellsFor(Math.hypot(e1[0], e1[1], e1[2]));
    const nv = coarse ? 1 : cellsFor(Math.hypot(e2[0], e2[1], e2[2]));
    const base = acc.vertexCount;
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) pushVertex(acc, at3(i / nu, j / nv), n, uvScale, true);
    }
    const w = nu + 1;
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        if (solidWorld !== null) {
          // A cell is dropped only when its centre and four inner points are all buried (partial cells stay).
          const s0 = (i + 0.2) / nu, s1 = (i + 0.8) / nu, sc = (i + 0.5) / nu;
          const t0 = (j + 0.2) / nv, t1 = (j + 0.8) / nv, tc = (j + 0.5) / nv;
          if (buried(at3(sc, tc), n) && buried(at3(s0, t0), n) && buried(at3(s1, t0), n) && buried(at3(s0, t1), n) && buried(at3(s1, t1), n)) continue;
        }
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
        index.set(j * (nn + 1) + i, pushVertex(acc, at3(i / nn, j / nn), n, uvScale, true));
      }
    }
    const at = (i: number, j: number): number => index.get(j * (nn + 1) + i) as number;
    const triBuried = (ia: number, ja: number, ib: number, jb: number, ic: number, jc: number): boolean => {
      if (solidWorld === null) return false;
      const gx = (ia + ib + ic) / 3, gy = (ja + jb + jc) / 3;
      const pt = (i: number, j: number): V3 => at3((gx + (i - gx) * 0.6) / nn, (gy + (j - gy) * 0.6) / nn);
      return buried(at3(gx / nn, gy / nn), n) && buried(pt(ia, ja), n) && buried(pt(ib, jb), n) && buried(pt(ic, jc), n);
    };
    for (let j = 0; j < nn; j++) {
      for (let i = 0; i + j < nn; i++) {
        if (!triBuried(i, j, i + 1, j, i, j + 1)) tri(at(i, j), at(i + 1, j), at(i, j + 1));
        if (i + j < nn - 1 && !triBuried(i + 1, j, i + 1, j + 1, i, j + 1)) tri(at(i + 1, j), at(i + 1, j + 1), at(i, j + 1));
      }
    }
  }
}

type Xf = (p: V3) => V3;

/** Six faces of an axis-aligned box in local space, mapped through `xf` (identity for plain boxes). */
function addBoxFaces(acc: Acc, min: Vec3T, max: Vec3T, uvScale: number, xf?: Xf, skirt = acc, roomFace?: Prim['roomFace']): void {
  const [x0, y0, z0] = min;
  const [x1, y1, z1] = max;
  const f = (p: V3): V3 => (xf ? xf(p) : p);
  const c = f([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]);
  const quad = (side: string, a: V3, b: V3, cc: V3, d: V3): void => {
    // A solid shell also needs closed exterior faces for top-down views.
    // Only the room side needs the full light grid.
    const coarse = roomFace !== undefined && side !== roomFace;
    const pts = [f(a), f(b), f(cc), f(d)];
    const fc: V3 = [(pts[0][0] + pts[2][0]) / 2, (pts[0][1] + pts[2][1]) / 2, (pts[0][2] + pts[2][2]) / 2];
    addPoly(side === '+y' ? acc : skirt, pts, [fc[0] - c[0], fc[1] - c[1], fc[2] - c[2]], uvScale, coarse);
  };
  quad('-x', [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]); // -x
  quad('+x', [x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]); // +x
  quad('-y', [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]); // -y
  quad('+y', [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]); // +y
  quad('-z', [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]); // -z
  quad('+z', [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); // +z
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

function addStairs(skirt: Acc, p: StairsPrim, uvScale: number, acc = skirt): void {
  const W = wedgeMapper(p);
  const y0 = p.min[1];
  const y1 = p.max[1];
  const n = Math.max(1, Math.floor(p.steps));
  const hs = (y1 - y0) / n;
  const dT = sub(W(1, 0, 0), W(0, 0, 0));
  const dW = sub(W(0, 1, 0), W(0, 0, 0));
  const neg = (v: V3): V3 => [-v[0], -v[1], -v[2]];
  addPoly(skirt, [W(0, 0, y0), W(1, 0, y0), W(1, 1, y0), W(0, 1, y0)], [0, -1, 0], uvScale);
  addPoly(skirt, [W(1, 0, y0), W(1, 1, y0), W(1, 1, y1), W(1, 0, y1)], dT, uvScale);
  for (let i = 0; i < n; i++) {
    const t0 = i / n;
    const t1 = (i + 1) / n;
    const yi = y0 + (i + 1) * hs;
    addPoly(acc, [W(t0, 0, yi), W(t1, 0, yi), W(t1, 1, yi), W(t0, 1, yi)], [0, 1, 0], uvScale); // tread
    addPoly(skirt, [W(t0, 0, yi - hs), W(t0, 1, yi - hs), W(t0, 1, yi), W(t0, 0, yi)], neg(dT), uvScale); // riser
    addPoly(skirt, [W(t0, 0, y0), W(t1, 0, y0), W(t1, 0, yi), W(t0, 0, yi)], neg(dW), uvScale);
    addPoly(skirt, [W(t0, 1, y0), W(t1, 1, y0), W(t1, 1, yi), W(t0, 1, yi)], dW, uvScale);
  }
}

function addCylinder(acc: Acc, p: CylinderPrim, uvScale: number): void {
  const sides = Math.max(3, Math.floor(p.sides ?? DEFAULT_CYL_SIDES));
  const [cx, y0, cz] = p.base;
  // Reserve space for an opaque mechanical skin inside the collision radius.
  const r = p.radius - (p.skinInset ?? 0);
  const h = p.height;
  const ny = cellsFor(h);
  // Close the seam even with the half-rate UV transform on wide materials.
  const period = p.mat === 'wall' || p.mat === 'floor' || p.mat === 'dark' ? 2 : 1;
  const repeats = period * Math.max(1, Math.round(2 * Math.PI * r / (uvScale * period)));
  const base = acc.vertexCount;
  for (let j = 0; j <= ny; j++) {
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const y = y0 + (h * j) / ny;
      acc.pos.push(cx + r * c, y, cz + r * s);
      acc.nor.push(c, 0, s);
      acc.uv.push((k / sides) * repeats, y / uvScale);
    }
  }
  const w = sides + 1;
  for (let j = 0; j < ny; j++) {
    for (let k = 0; k < sides; k++) {
      if (solidWorld !== null) {
        const am = ((k + 0.5) / sides) * Math.PI * 2;
        const nx = Math.cos(am), nz = Math.sin(am);
        const rm = r * Math.cos(Math.PI / sides);
        const ym = y0 + (h * (j + 0.5)) / ny;
        if (buried([cx + rm * nx, ym, cz + rm * nz], [nx, 0, nz])) continue;
      }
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
      if (solidWorld !== null) {
        // Cap fan triangle: test its centroid and the point halfway to the rim.
        const am = ((k + 0.5) / sides) * Math.PI * 2;
        const rr = (r * 0.6) * Math.cos(Math.PI / sides);
        const n: V3 = [0, ny1, 0];
        if (buried([cx + rr * Math.cos(am), y, cz + rr * Math.sin(am)], n) && buried([cx + rr * 1.3 * Math.cos(am), y, cz + rr * 1.3 * Math.sin(am)], n) && buried([cx, y, cz], n)) continue;
      }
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

/** Both outlines and the side faces of a prism, as fans of flat polygons. */
function addPrism(acc: Acc, p: PrismPrim, uvScale: number): void {
  const all = [...p.a, ...p.b], mid = [0, 1, 2].map((k) => all.reduce((s, v) => s + v[k]!, 0) / all.length) as V3;
  const face = (pts: readonly Vec3T[]): void => {
    const c = [0, 1, 2].map((k) => pts.reduce((s, v) => s + v[k]!, 0) / pts.length) as V3;
    for (let i = 2; i < pts.length; i++) addPoly(acc, [[...pts[0]!], [...pts[i - 1]!], [...pts[i]!]], sub(c, mid), uvScale);
  };
  face(p.a);
  face(p.b);
  p.a.forEach((v, i) => face([v, p.a[(i + 1) % p.a.length]!, p.b[(i + 1) % p.a.length]!, p.b[i]!]));
}

export function slotAcc(slots: Map<MatSlot, Acc>, slot: MatSlot): Acc {
  let a = slots.get(slot);
  if (!a) {
    a = new Acc();
    slots.set(slot, a);
  }
  return a;
}

// Keep culling and AO consistent with recessed liners. Gameplay always
// uses the original extent through buildColliders.
function liner(p: BoxPrim): Pick<BoxPrim, 'min' | 'max'> {
  if (!p.skinXZ) return p;
  const [x, z] = p.skinXZ;
  return {
    min: [p.min[0] + x, p.min[1], p.min[2] + z],
    max: [p.max[0] - x, p.max[1], p.max[2] - z],
  };
}

function addPrim(slots: Map<MatSlot, Acc>, p: Prim): void {
  if (p.visible === false || p.bare) return;
  const acc = slotAcc(slots, p.mat);
  const skirt = p.skirt ? slotAcc(slots, p.skirt) : acc;
  const first = acc.vertexCount;
  const uvScale = p.uvScale ?? DEFAULT_UV_SCALE;
  const grid = cellSize;
  cellSize = grid * (p.cell ?? 1);
  switch (p.kind) {
    case 'box': {
      const { min, max } = liner(p);
      addBoxFaces(acc, min, max, uvScale, undefined, skirt, p.roomFace);
      if (p.edgeGlow) addEdgeGlow(slotAcc(slots, 'trim'), min, max, uvScale);
      break;
    }
    case 'ramp': addRamp(acc, p, uvScale); break;
    case 'stairs': addStairs(skirt, p, uvScale, acc); break;
    case 'cylinder': addCylinder(acc, p, uvScale); break;
    case 'obb': addObb(acc, slotAcc(slots, 'trim'), p, uvScale); break;
    case 'prism': addPrism(acc, p, uvScale); break;
  }
  cellSize = grid;
  if (p.glow !== undefined) {
    for (let i = first; i < acc.vertexCount; i++) acc.glow[i] = p.glow;
  }
}

/**
 * Pedestal under every pickup spot: 0.9 m disc, 0.08 m high (metal), a glowing rim ring (trim, accent colour) and a dark
 * inner disc, so the item spot reads as a lit ring on the floor. T4.2 adds the respawn ring on top. None on ramps and stairs.
 */
function addPedestal(slots: Map<MatSlot, Acc>, spot: PickupSpot): void {
  const [x, y, z] = spot.pos;
  addCylinder(slotAcc(slots, 'metal'), { kind: 'cylinder', mat: 'metal', base: [x, y, z], radius: 0.45, height: 0.08, sides: 12 }, DEFAULT_UV_SCALE);
  addPrim(slots, { kind: 'cylinder', mat: 'trim', glow: 2, base: [x, y + 0.07, z], radius: 0.41, height: 0.012, sides: 12 });
  addCylinder(slotAcc(slots, 'dark'), { kind: 'cylinder', mat: 'dark', base: [x, y + 0.08, z], radius: 0.33, height: 0.008, sides: 12 }, DEFAULT_UV_SCALE);
}

function toGeometry(acc: Acc): BufferGeometry {
  // Compact: culling can leave vertices that no triangle references (they would cost bake time and vertex fetches).
  const total = acc.vertexCount;
  const remap = new Int32Array(total).fill(-1);
  let used = 0;
  for (const i of acc.idx) if (remap[i] === -1) remap[i] = used++;
  const pos = new Float32Array(used * 3);
  const nor = new Float32Array(used * 3);
  const uv = new Float32Array(used * 2);
  const colors = new Float32Array(used * 3).fill(1);
  for (let i = 0; i < total; i++) {
    const m = remap[i] as number;
    if (m < 0) continue;
    if (acc.tint[i]) colors.set(acc.tint[i], m * 3);
    if (acc.glow[i] !== undefined) colors.fill(acc.glow[i]!, m * 3, m * 3 + 3);
    pos[m * 3] = acc.pos[i * 3] as number; pos[m * 3 + 1] = acc.pos[i * 3 + 1] as number; pos[m * 3 + 2] = acc.pos[i * 3 + 2] as number;
    nor[m * 3] = acc.nor[i * 3] as number; nor[m * 3 + 1] = acc.nor[i * 3 + 1] as number; nor[m * 3 + 2] = acc.nor[i * 3 + 2] as number;
    uv[m * 2] = acc.uv[i * 2] as number; uv[m * 2 + 1] = acc.uv[i * 2 + 1] as number;
  }
  const idx = used > 65535 ? new Uint32Array(acc.idx.length) : new Uint16Array(acc.idx.length);
  for (let i = 0; i < acc.idx.length; i++) idx[i] = remap[acc.idx[i] as number] as number;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nor, 3));
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setAttribute('color', new BufferAttribute(colors, 3));
  g.setIndex(new BufferAttribute(idx, 1));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

function finish(slots: Map<MatSlot, Acc>): Map<MatSlot, BufferGeometry> {
  const out = new Map<MatSlot, BufferGeometry>();
  for (const [slot, acc] of slots) if (acc.idx.length > 0) out.set(slot, toGeometry(acc));
  return out;
}

/** Merged geometry of a list of prims, one BufferGeometry per MatSlot (invisible prims skipped). No culling. */
export function buildPrimGeometry(prims: readonly Prim[]): Map<MatSlot, BufferGeometry> {
  const slots = new Map<MatSlot, Acc>();
  cellSize = MAX_CELL;
  solidWorld = null;
  for (const p of prims) addPrim(slots, p);
  return finish(slots);
}

/**
 * Solid brushes used for hidden-face culling and by the bake: every prim that is visible AND collides (invisible clip brushes
 * and non-colliding decoration neither hide faces nor block light). Cylinders use their render polygon, stairs their ramp wedge.
 */
export function buildSolidWorld(map: MapDef): CollisionWorld {
  const brushes: Brush[] = [];
  for (const p of map.prims) {
    if (p.collide === false || p.visible === false) continue;
    switch (p.kind) {
      case 'box': {
        const { min, max } = liner(p);
        brushes.push(brushFromBox(min, max, 'metal'));
        break;
      }
      case 'ramp':
      case 'stairs': brushes.push(brushFromRamp(p.min, p.max, p.up, 'metal')); break;
      case 'cylinder': {
        const sides = Math.max(3, Math.floor(p.sides ?? DEFAULT_CYL_SIDES));
        // The brush polygon has its flats centred on the render polygon's vertices, so shrink it until its corners
        // (at the render face centres) lie inside the render polygon: apothem = r * cos².
        const c = Math.cos(Math.PI / sides);
        brushes.push(brushFromCylinder(p.base, (p.radius - (p.skinInset ?? 0)) * c * c, p.height, sides, 'metal'));
        break;
      }
      case 'obb': brushes.push(brushFromObb(p.center, p.half, p.yawDeg, 'metal')); break;
      case 'prism': brushes.push(brushFromPrism(p.a, p.b, 'metal')); break;
    }
  }
  return new CollisionWorld(brushes, 4);
}

// Fabricated details are already tessellated by part. Keep their face
// boundaries sharp and their cost independent of the light grid.
function detailWriter(slots: Map<MatSlot, Acc>): Face {
  return (slot, tint, points, vertexTints, uv) => {
    const acc = slotAcc(slots, slot);
    const base = acc.vertexCount;
    const a = sub(points[1], points[0]), b = sub(points[2], points[0]);
    const n: V3 = [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
    const length = Math.hypot(...n);
    if (length < 1e-9) return;
    n[0] /= length; n[1] /= length; n[2] /= length;
    for (let i = 0; i < points.length; i++) acc.tint[pushVertex(acc, points[i], n, 2, true)] = vertexTints?.[i] ?? tint;
    if (uv) for (let i = 0; i < points.length; i++) { acc.uv[(base + i) * 2] = uv[i][0]; acc.uv[(base + i) * 2 + 1] = uv[i][1]; }
    for (let i=2; i<points.length; i++) acc.idx.push(base,base+i-1,base+i);
  };
}

export interface GeometryOptions {
  /** Maximum face cell size in metres (default `MAX_CELL` = 2; the bake path uses 1). */
  cell?: number;
  /** Drop face cells buried inside other solid prims (default false). Pass `world` to reuse `buildSolidWorld(map)`. */
  cull?: boolean;
  world?: CollisionWorld;
}

/** Level geometry for a map: all visible prims plus pickup pedestals, merged per MatSlot. */
export function buildMapGeometry(map: MapDef, opts: GeometryOptions = {}): Map<MatSlot, BufferGeometry> {
  const slots = new Map<MatSlot, Acc>();
  cellSize = Math.max(0.25, opts.cell ?? MAX_CELL);
  solidWorld = opts.cull === true ? (opts.world ?? buildSolidWorld(map)) : null;
  try {
    for (const p of map.prims) addPrim(slots, p);
    if (map.id === 'foundry') foundryDetails(map, detailWriter(slots), cellSize < 2);
    if (map.id === 'spire') spireDetails(map, detailWriter(slots), cellSize < 2);
    if (map.id === 'reactor') reactorDetails(detailWriter(slots), cellSize < 2);
    if (map.id === 'temple') templeDetails(map, detailWriter(slots), cellSize < 2);
    if (map.id === 'district') districtDetails(map, detailWriter(slots), cellSize < 2);
    if (map.id === 'archive') archiveDetails(map, detailWriter(slots), cellSize < 2);
    if (map.id === 'caravan') caravanDetails(map, detailWriter(slots), cellSize < 2, solidWorld ?? buildSolidWorld(map), solidWorld !== null);
    if (map.id === 'caldera') calderaDetails(map, detailWriter(slots), cellSize < 2, solidWorld ?? buildSolidWorld(map), solidWorld !== null);
    if (map.id === 'meridian') meridianDetails(map, detailWriter(slots), cellSize < 2, solidWorld ?? buildSolidWorld(map), solidWorld !== null);
    if (map.id === 'canyon') canyonDetails(map, detailWriter(slots), cellSize < 2, solidWorld ?? buildSolidWorld(map), solidWorld !== null);
    if (map.id === 'academy') academyDetails(map, detailWriter(slots), cellSize < 2);
    if (map.id === 'highline') highlineDetails(detailWriter(slots), cellSize < 2);
    // District, archive, caravan, caldera, meridian, canyon and academy bring their own pedestals: the same three discs without their hidden faces.
    if (map.id !== 'district' && map.id !== 'archive' && map.id !== 'caravan' && map.id !== 'caldera' && map.id !== 'meridian' && map.id !== 'canyon' && map.id !== 'academy') for (const spot of map.pickups) if (slopeAt(map, spot.pos) === null) addPedestal(slots, spot);
  } finally {
    cellSize = MAX_CELL;
    solidWorld = null;
  }
  separateCoplanar(slots.values()); // flush parts must not flicker
  return finish(slots);
}

/** Loose parts that move (hoist, balloons): what `draw` emits, one geometry per slot, without the bake. */
export function buildDetailGeometry(draw: (emit: Face) => void): Map<MatSlot, BufferGeometry> {
  const slots = new Map<MatSlot, Acc>();
  draw(detailWriter(slots));
  return finish(slots);
}

/** Total triangle count over a geometry map. */
export function countTriangles(geos: ReadonlyMap<MatSlot, BufferGeometry>): number {
  let t = 0;
  for (const g of geos.values()) t += (g.index?.count ?? 0) / 3;
  return t;
}
