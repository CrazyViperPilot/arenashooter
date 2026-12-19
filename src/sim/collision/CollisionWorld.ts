// Brush world with a uniform XZ grid broadphase and Quake-style box/ray traces (ARCHITECTURE §4.7, §7.1).
// traceBox / traceRay / testBox perform no allocations: all state lives in preallocated fields.
import { Vector3 } from 'three';
import type { Brush } from './Brush';
import { TRACE_EPSILON, type TraceResult } from './trace';

const DDA_MIN_LENGTH = 16; // metres of horizontal travel from which rays walk the grid with a 2D DDA
const MAX_GRID_CELLS = 65536;
const ZERO = new Vector3(); // half extents for rays (never mutated)

export class CollisionWorld {
  readonly brushes: readonly Brush[];

  private readonly gx0: number;
  private readonly gz0: number;
  private readonly cell: number;
  private readonly inv: number;
  private readonly nx: number;
  private readonly nz: number;
  private readonly cellStart: Int32Array; // CSR: brushes of cell c are cellItems[cellStart[c] .. cellStart[c + 1])
  private readonly cellItems: Int32Array;
  private readonly stamps: Uint32Array;
  private stampCounter = 0;

  // Per-trace accumulator (scratch).
  private bestFrac = 1;
  private bestIdx = -1;
  private bnx = 0;
  private bny = 0;
  private bnz = 0;
  private ss = false;
  private as = false;

  // Per-trace query parameters (scratch).
  private sx = 0; private sy = 0; private sz = 0;
  private ex = 0; private ey = 0; private ez = 0;
  private hx = 0; private hy = 0; private hz = 0;
  private qMinX = 0; private qMaxX = 0; private qMinY = 0; private qMaxY = 0; private qMinZ = 0; private qMaxZ = 0;

  constructor(brushes: Brush[], cellSize = 4) {
    this.brushes = brushes;
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (const b of brushes) {
      if (b.min.x < minX) minX = b.min.x;
      if (b.min.z < minZ) minZ = b.min.z;
      if (b.max.x > maxX) maxX = b.max.x;
      if (b.max.z > maxZ) maxZ = b.max.z;
    }
    if (brushes.length === 0) { minX = minZ = 0; maxX = maxZ = 1; }
    let cell = Math.max(cellSize, 0.5);
    while (((maxX - minX) / cell + 1) * ((maxZ - minZ) / cell + 1) > MAX_GRID_CELLS) cell *= 2;
    this.cell = cell;
    this.inv = 1 / cell;
    this.gx0 = minX;
    this.gz0 = minZ;
    this.nx = Math.max(1, Math.ceil((maxX - minX) / cell));
    this.nz = Math.max(1, Math.ceil((maxZ - minZ) / cell));

    const counts = new Int32Array(this.nx * this.nz + 1);
    for (const b of brushes) {
      const x0 = this.cellX(b.min.x), x1 = this.cellX(b.max.x), z0 = this.cellZ(b.min.z), z1 = this.cellZ(b.max.z);
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) counts[x + z * this.nx + 1]!++;
    }
    for (let i = 1; i < counts.length; i++) counts[i]! += counts[i - 1]!;
    this.cellStart = counts;
    this.cellItems = new Int32Array(counts[counts.length - 1]!);
    const fill = counts.slice(0, counts.length - 1);
    for (let i = 0; i < brushes.length; i++) {
      const b = brushes[i]!;
      const x0 = this.cellX(b.min.x), x1 = this.cellX(b.max.x), z0 = this.cellZ(b.min.z), z1 = this.cellZ(b.max.z);
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.cellItems[fill[x + z * this.nx]!++] = i;
    }
    this.stamps = new Uint32Array(brushes.length);
  }

  /** start/end are box CENTRES, half = box half extents. */
  traceBox(start: Vector3, end: Vector3, half: Vector3, out: TraceResult): TraceResult {
    return this.run(start, end, half, out, false);
  }

  traceRay(start: Vector3, end: Vector3, out: TraceResult): TraceResult {
    return this.run(start, end, ZERO, out, false);
  }

  /** Brute-force reference (no broadphase); used by tests to validate the grid. */
  traceBoxBruteForce(start: Vector3, end: Vector3, half: Vector3, out: TraceResult): TraceResult {
    return this.run(start, end, half, out, true);
  }

  /** True when the box overlaps any brush (touching counts as overlap, consistent with traces). */
  testBox(center: Vector3, half: Vector3): boolean {
    const cx = center.x, cy = center.y, cz = center.z, hx = half.x, hy = half.y, hz = half.z;
    const x0 = this.cellX(cx - hx), x1 = this.cellX(cx + hx), z0 = this.cellZ(cz - hz), z1 = this.cellZ(cz + hz);
    const stamp = this.nextStamp();
    const brushes = this.brushes;
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        const c = x + z * this.nx;
        for (let k = this.cellStart[c]!, kEnd = this.cellStart[c + 1]!; k < kEnd; k++) {
          const i = this.cellItems[k]!;
          if (this.stamps[i] === stamp) continue;
          this.stamps[i] = stamp;
          const b = brushes[i]!;
          if (
            b.min.x > cx + hx || b.max.x < cx - hx || b.min.y > cy + hy || b.max.y < cy - hy ||
            b.min.z > cz + hz || b.max.z < cz - hz
          ) continue;
          const pl = b.planes;
          let inside = true;
          for (let p = 0, n = b.planeCount * 4; p < n; p += 4) {
            const nx = pl[p]!, ny = pl[p + 1]!, nz = pl[p + 2]!;
            const dist = nx * cx + ny * cy + nz * cz - (pl[p + 3]! + Math.abs(nx) * hx + Math.abs(ny) * hy + Math.abs(nz) * hz);
            if (dist > 0) { inside = false; break; }
          }
          if (inside) return true;
        }
      }
    }
    return false;
  }

  // ---------------------------------------------------------------------------------------------------------------

  private cellX(x: number): number {
    const i = Math.floor((x - this.gx0) * this.inv);
    return i < 0 ? 0 : i >= this.nx ? this.nx - 1 : i;
  }

  private cellZ(z: number): number {
    const i = Math.floor((z - this.gz0) * this.inv);
    return i < 0 ? 0 : i >= this.nz ? this.nz - 1 : i;
  }

  private nextStamp(): number {
    if (++this.stampCounter >= 0xffffffff) {
      this.stamps.fill(0);
      this.stampCounter = 1;
    }
    return this.stampCounter;
  }

  // Object arguments only: passing many doubles through a non-inlined call would box them (HeapNumber garbage).
  private run(start: Vector3, end: Vector3, half: Vector3, out: TraceResult, brute: boolean): TraceResult {
    const sx = start.x, sy = start.y, sz = start.z, ex = end.x, ey = end.y, ez = end.z;
    const hx = half.x, hy = half.y, hz = half.z;
    this.sx = sx; this.sy = sy; this.sz = sz;
    this.ex = ex; this.ey = ey; this.ez = ez;
    this.hx = hx; this.hy = hy; this.hz = hz;
    this.bestFrac = 1;
    this.bestIdx = -1;
    this.bnx = 0; this.bny = 0; this.bnz = 0;
    this.ss = false;
    this.as = false;
    this.qMinX = (sx < ex ? sx : ex) - hx;
    this.qMaxX = (sx < ex ? ex : sx) + hx;
    this.qMinY = (sy < ey ? sy : ey) - hy;
    this.qMaxY = (sy < ey ? ey : sy) + hy;
    this.qMinZ = (sz < ez ? sz : ez) - hz;
    this.qMaxZ = (sz < ez ? ez : sz) + hz;

    if (brute) {
      for (let i = 0; i < this.brushes.length; i++) this.traceBrush(i);
    } else {
      const lx = ex - sx, lz = ez - sz;
      if (hx === 0 && hz === 0 && lx * lx + lz * lz > DDA_MIN_LENGTH * DDA_MIN_LENGTH) this.walkDda();
      else this.walkBounds();
    }

    const f = this.bestFrac;
    out.fraction = f;
    out.startSolid = this.ss;
    out.allSolid = this.as;
    out.brush = this.bestIdx;
    if (f >= 1) out.endPos.set(ex, ey, ez);
    else out.endPos.set(sx + (ex - sx) * f, sy + (ey - sy) * f, sz + (ez - sz) * f);
    if (this.bestIdx >= 0) {
      out.surface = this.brushes[this.bestIdx]!.surface;
      if (this.ss) out.normal.set(0, 0, 0);
      else out.normal.set(this.bnx, this.bny, this.bnz);
    } else {
      out.surface = 'metal';
      out.normal.set(0, 0, 0);
    }
    return out;
  }

  /** Candidates: every cell overlapped by the swept AABB. */
  private walkBounds(): void {
    const x0 = this.cellX(this.qMinX), x1 = this.cellX(this.qMaxX), z0 = this.cellZ(this.qMinZ), z1 = this.cellZ(this.qMaxZ);
    const stamp = this.nextStamp();
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.visitCell(x + z * this.nx, stamp);
  }

  /** Candidates: cells crossed by the (zero-width) ray, closest first (Amanatides-Woo). Stops past the best hit. */
  private walkDda(): void {
    const { sx, sz, ex, ez } = this;
    const dx = ex - sx, dz = ez - sz;
    // Clip the ray against the grid rectangle (slab test) so the walk starts inside the grid.
    const gx1 = this.gx0 + this.nx * this.cell, gz1 = this.gz0 + this.nz * this.cell;
    let t0 = 0, t1 = 1;
    if (dx !== 0) {
      let a = (this.gx0 - sx) / dx, b = (gx1 - sx) / dx;
      if (a > b) { const t = a; a = b; b = t; }
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
    } else if (sx < this.gx0 || sx > gx1) return;
    if (dz !== 0) {
      let a = (this.gz0 - sz) / dz, b = (gz1 - sz) / dz;
      if (a > b) { const t = a; a = b; b = t; }
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
    } else if (sz < this.gz0 || sz > gz1) return;
    if (t0 > t1) return;

    const stamp = this.nextStamp();
    // Keep walking one cell beyond the best hit: a brush's hit fraction can precede its first cell by ε / travel.
    const margin = this.cell / Math.hypot(dx, dz);
    let cx = this.cellX(sx + dx * t0), cz = this.cellZ(sz + dz * t0);
    const stepX = dx > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
    const tDeltaX = dx !== 0 ? this.cell / Math.abs(dx) : Infinity;
    const tDeltaZ = dz !== 0 ? this.cell / Math.abs(dz) : Infinity;
    let tMaxX = Infinity, tMaxZ = Infinity;
    if (dx !== 0) tMaxX = (this.gx0 + (dx > 0 ? cx + 1 : cx) * this.cell - sx) / dx;
    if (dz !== 0) tMaxZ = (this.gz0 + (dz > 0 ? cz + 1 : cz) * this.cell - sz) / dz;

    for (let guard = this.nx + this.nz + 4; guard > 0; guard--) {
      this.visitCell(cx + cz * this.nx, stamp);
      let tNext: number;
      if (tMaxX < tMaxZ) {
        tNext = tMaxX;
        if (tNext > t1 || tNext > this.bestFrac + margin) return;
        cx += stepX; tMaxX += tDeltaX;
        if (cx < 0 || cx >= this.nx) return;
      } else {
        tNext = tMaxZ;
        if (tNext > t1 || tNext > this.bestFrac + margin) return;
        cz += stepZ; tMaxZ += tDeltaZ;
        if (cz < 0 || cz >= this.nz) return;
      }
    }
  }

  private visitCell(c: number, stamp: number): void {
    const brushes = this.brushes;
    for (let k = this.cellStart[c]!, kEnd = this.cellStart[c + 1]!; k < kEnd; k++) {
      const i = this.cellItems[k]!;
      if (this.stamps[i] === stamp) continue;
      this.stamps[i] = stamp;
      const b = brushes[i]!;
      if (
        b.min.x > this.qMaxX || b.max.x < this.qMinX || b.min.y > this.qMaxY || b.max.y < this.qMinY ||
        b.min.z > this.qMaxZ || b.max.z < this.qMinZ
      ) continue;
      this.traceBrush(i);
    }
  }

  private traceBrush(index: number): void {
    const b = this.brushes[index]!;
    const pl = b.planes;
    const { sx, sy, sz, ex, ey, ez, hx, hy, hz } = this;
    let enter = -1, leave = 1;
    let startOut = false, endOut = false;
    let enx = 0, eny = 0, enz = 0;
    for (let p = 0, n = b.planeCount * 4; p < n; p += 4) {
      const nx = pl[p]!, ny = pl[p + 1]!, nz = pl[p + 2]!;
      const dist = pl[p + 3]! + Math.abs(nx) * hx + Math.abs(ny) * hy + Math.abs(nz) * hz;
      const d1 = nx * sx + ny * sy + nz * sz - dist;
      const d2 = nx * ex + ny * ey + nz * ez - dist;
      if (d1 > 0) startOut = true;
      if (d2 > 0) endOut = true;
      if (d1 > 0 && d2 > 0) return;
      if (d1 <= 0 && d2 <= 0) continue;
      if (d1 > d2) {
        const f = (d1 - TRACE_EPSILON) / (d1 - d2);
        if (f > enter) { enter = f; enx = nx; eny = ny; enz = nz; }
      } else {
        const f = (d1 + TRACE_EPSILON) / (d1 - d2);
        if (f < leave) leave = f;
      }
    }
    if (!startOut) {
      this.ss = true;
      if (!endOut) this.as = true;
      if (0 < this.bestFrac || index < this.bestIdx) { // ties on fraction go to the lowest brush index
        this.bestFrac = 0;
        this.bestIdx = index;
        this.bnx = 0; this.bny = 0; this.bnz = 0;
      }
      return;
    }
    if (enter < leave && enter > -1) {
      const f = enter < 0 ? 0 : enter;
      if (f < this.bestFrac || (f === this.bestFrac && index < this.bestIdx)) {
        this.bestFrac = f;
        this.bestIdx = index;
        this.bnx = enx; this.bny = eny; this.bnz = enz;
      }
    }
  }
}
