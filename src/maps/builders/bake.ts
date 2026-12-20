// Vertex-colour bake (ARCHITECTURE §9.1): colour = AO × (1 + Σ local lights), clamped to 2.5 per channel.
// - AO: 6 short rays (1.5 m) over the hemisphere around the vertex normal, deterministically rotated per vertex, plus one
//   long "canopy" ray straight up (5 m) that darkens floors under decks; `ao = 1 − 0.55·occlusion`, occlusion in 0..1.
// - Local light: max(0, n·l) · intensity · (1 − (d/range)²)², tinted, with one shadow ray per light.
// All rays go through `CollisionWorld.traceRay` against the *solid visible* prims (see `buildSolidWorld`).
// Deterministic: no randomness, hash-dithered by quantised position. Client/Node only (exempt from the purity scan).
import { Vector3 } from 'three';
import type { BufferGeometry } from 'three';
import type { CollisionWorld } from '../../sim/collision/CollisionWorld';
import { createTrace } from '../../sim/collision/trace';
import type { MapDef, MatSlot } from '../MapDef';

export interface BakeOptions {
  /** AO ray length in metres (default 1.5). */
  aoRange?: number;
  /** Maximum occlusion (default 0.55 → darkest AO factor 0.45). */
  aoStrength?: number;
  /** Per-channel clamp of the final colour (default 2.5). */
  maxValue?: number;
  /** Length of the canopy ray (default 5); 0 disables it. */
  canopyRange?: number;
  /** Strength of the canopy darkening (default 0.22). */
  canopyStrength?: number;
  /** Global multiplier on all local light contributions (default 0.6). */
  lightGain?: number;
}
export interface BakeStats {
  /** Wall-clock milliseconds spent baking (Node / browser). */
  ms: number;
  vertices: number;
  rays: number;
  aoMin: number;
  aoMax: number;
  /** Largest colour channel written. */
  colorMax: number;
}

/** Slots that stay unlit-bright (glow). */
const NO_BAKE: ReadonlySet<MatSlot> = new Set<MatSlot>(['trim', 'pad']);

const SIDE_RAYS = 5;
const SIDE_ELEV = 0.55; // sin of the elevation of the ring rays above the surface plane (≈ 33°)
const _tr = createTrace();
const _a = new Vector3();
const _b = new Vector3();

const _t = new Vector3();
const _bt = new Vector3();

/** Deterministic hash of a quantised position → [0, 1). */
function hash3(x: number, y: number, z: number): number {
  let h = (Math.round(x * 32) * 73856093) ^ (Math.round(y * 32) * 19349663) ^ (Math.round(z * 32) * 83492791);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * Bakes the `color` attribute of every geometry in `geos` (as returned by `buildMapGeometry`). `world` must be
 * `buildSolidWorld(map)`. Mutates the geometries in place and returns statistics.
 */
export function bakeMapColors(map: MapDef, geos: ReadonlyMap<MatSlot, BufferGeometry>, world: CollisionWorld, opts: BakeOptions = {}): BakeStats {
  const t0 = typeof performance === 'undefined' ? Date.now() : performance.now();
  const aoRange = opts.aoRange ?? 1.5;
  const aoStrength = opts.aoStrength ?? 0.55;
  const maxValue = opts.maxValue ?? 2.5;
  const canopyRange = opts.canopyRange ?? 5;
  const canopyStrength = opts.canopyStrength ?? 0.22;
  const lightGain = opts.lightGain ?? 0.6;
  const lights = map.lights.map((l) => ({
    x: l.pos[0], y: l.pos[1], z: l.pos[2], r: ((l.color >> 16) & 255) / 255, g: ((l.color >> 8) & 255) / 255, b: (l.color & 255) / 255,
    i: l.intensity, range: l.range,
  }));
  // Light colours are sRGB hex; convert the tint to linear so the vertex multiplier behaves like three's Color.
  for (const l of lights) { l.r = Math.pow(l.r, 2.2); l.g = Math.pow(l.g, 2.2); l.b = Math.pow(l.b, 2.2); }

  let rays = 0;
  let vertices = 0;
  let aoMin = 1;
  let aoMax = 0;
  let colorMax = 0;
  const hit = (sx: number, sy: number, sz: number, dx: number, dy: number, dz: number, len: number): number => {
    _a.set(sx, sy, sz);
    _b.set(sx + dx * len, sy + dy * len, sz + dz * len);
    rays++;
    world.traceRay(_a, _b, _tr);
    return _tr.fraction;
  };

  for (const [slot, geo] of geos) {
    if (NO_BAKE.has(slot)) continue;
    const pos = geo.getAttribute('position');
    const nor = geo.getAttribute('normal');
    const col = geo.getAttribute('color');
    const pa = pos.array as Float32Array;
    const na = nor.array as Float32Array;
    const ca = col.array as Float32Array;
    const n = pos.count;
    for (let v = 0; v < n; v++) {
      const px = pa[v * 3] as number, py = pa[v * 3 + 1] as number, pz = pa[v * 3 + 2] as number;
      const nx = na[v * 3] as number, ny = na[v * 3 + 1] as number, nz = na[v * 3 + 2] as number;
      const sx = px + nx * 0.03, sy = py + ny * 0.03, sz = pz + nz * 0.03;

      // Tangent frame around the normal.
      if (Math.abs(ny) < 0.9) _t.set(0, 1, 0).cross(_bt.set(nx, ny, nz)).normalize();
      else _t.set(1, 0, 0).cross(_bt.set(nx, ny, nz)).normalize();
      const bx = ny * _t.z - nz * _t.y, by = nz * _t.x - nx * _t.z, bz = nx * _t.y - ny * _t.x;
      const tx = _t.x, ty = _t.y, tz = _t.z;

      // AO: 1 ray along the normal + SIDE_RAYS around it, ring rotated by a position hash.
      let occ = 0;
      const f0 = hit(sx, sy, sz, nx, ny, nz, aoRange);
      if (f0 < 1) occ += 1 - 0.35 * f0;
      const rot = hash3(px, py, pz) * Math.PI * 2;
      const cosE = Math.sqrt(1 - SIDE_ELEV * SIDE_ELEV);
      for (let k = 0; k < SIDE_RAYS; k++) {
        const a = rot + (k / SIDE_RAYS) * Math.PI * 2;
        const ca1 = Math.cos(a) * cosE, sa1 = Math.sin(a) * cosE;
        const dx = tx * ca1 + bx * sa1 + nx * SIDE_ELEV;
        const dy = ty * ca1 + by * sa1 + ny * SIDE_ELEV;
        const dz = tz * ca1 + bz * sa1 + nz * SIDE_ELEV;
        const f = hit(sx, sy, sz, dx, dy, dz, aoRange);
        if (f < 1) occ += 1 - 0.35 * f;
      }
      let ao = 1 - aoStrength * (occ / (SIDE_RAYS + 1));
      if (canopyRange > 0 && ny > -0.3 && hit(sx, sy, sz, 0, 1, 0, canopyRange) < 1) ao *= 1 - canopyStrength;
      if (ao < aoMin) aoMin = ao;
      if (ao > aoMax) aoMax = ao;

      // Local lights.
      let lr = 0, lg = 0, lb = 0;
      for (let li = 0; li < lights.length; li++) {
        const L = lights[li]!;
        const dx = L.x - px, dy = L.y - py, dz = L.z - pz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= L.range * L.range) continue;
        const d = Math.sqrt(d2);
        const ndl = (nx * dx + ny * dy + nz * dz) / d;
        if (ndl <= 0) continue;
        const q = 1 - d2 / (L.range * L.range);
        const w = ndl * L.i * q * q * lightGain;
        if (w < 0.01) continue;
        // Shadow ray from the surface to the light (skip the last 0.1 m).
        if (hit(sx, sy, sz, dx / d, dy / d, dz / d, Math.max(0, d - 0.1)) < 1) continue;
        lr += L.r * w;
        lg += L.g * w;
        lb += L.b * w;
      }
      const r = Math.min(maxValue, ao * (1 + lr));
      const g = Math.min(maxValue, ao * (1 + lg));
      const b = Math.min(maxValue, ao * (1 + lb));
      ca[v * 3] = r;
      ca[v * 3 + 1] = g;
      ca[v * 3 + 2] = b;
      if (r > colorMax) colorMax = r;
      if (g > colorMax) colorMax = g;
      if (b > colorMax) colorMax = b;
      vertices++;
    }
    col.needsUpdate = true;
  }
  const t1 = typeof performance === 'undefined' ? Date.now() : performance.now();
  return { ms: t1 - t0, vertices, rays, aoMin: vertices > 0 ? aoMin : 1, aoMax: vertices > 0 ? aoMax : 1, colorMax };
}
