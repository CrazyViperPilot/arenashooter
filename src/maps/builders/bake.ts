// All illumination is baked in linear space. Keep the occlusion and the energy
// from nearby fixtures separate so sheltered corridors can still have lit pools.
import { Color, Vector3 } from 'three';
import { THEMES } from '../../render/themes';
import type { BufferGeometry } from 'three';
import type { CollisionWorld } from '../../sim/collision/CollisionWorld';
import { createTrace } from '../../sim/collision/trace';
import type { MapDef, MatSlot } from '../MapDef';
import { BakeCache } from './bakeCache';

export interface BakeOptions {
  /** AO ray length in metres (default 2.1). */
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
const NO_BAKE: ReadonlySet<MatSlot> = new Set<MatSlot>(['trim', 'pad', 'accent']);

// Preserve authored paint across repeated bakes without an extra GPU attribute.
const paint = new WeakMap<BufferGeometry, Float32Array | null>();
const SIDE_RAYS = 8;
const SIDE_ELEV = 0.55; // sin of the elevation of the ring rays above the surface plane (≈ 33°)
const _tr = createTrace();
const _a = new Vector3();
const _b = new Vector3();

const _t = new Vector3();
const _bt = new Vector3();

// Opposite pairs, midway between the major axes. Identical normals have
// identical sampling patterns across cell boundaries and material splits.
const ring = Array.from({ length: SIDE_RAYS }, (_, k) => {
  const angle = (k + 0.5) * Math.PI * 2 / SIDE_RAYS;
  const r = Math.sqrt(1 - SIDE_ELEV ** 2);
  return [r * Math.cos(angle), r * Math.sin(angle)] as const;
});

function obstruction(f: number): number {
  return (1 - f) * (1 - f * 0.45);
}

// Unity slope at the knee, asymptotically approach the channel limit.
function compress(value: number, limit: number): number {
  const knee = limit * 0.58;
  if (value <= knee) return Math.max(Math.min(limit, 0.30), value);
  return limit - (limit - knee) ** 2 / (value + limit - 2 * knee);
}

/**
 * Bakes the `color` attribute of every geometry in `geos` (as returned by `buildMapGeometry`). `world` must be
 * `buildSolidWorld(map)`. Mutates the geometries in place and returns statistics.
 */
export function bakeMapColors(map: MapDef, geos: ReadonlyMap<MatSlot, BufferGeometry>, world: CollisionWorld, opts: BakeOptions = {}): BakeStats {
  const t0 = typeof performance === 'undefined' ? Date.now() : performance.now();
  const theme = THEMES[map.theme];
  const profile = theme.bake;
  const aoRange = opts.aoRange ?? 2.1;
  const aoStrength = opts.aoStrength ?? profile?.ao ?? 0.55;
  const maxValue = opts.maxValue ?? 2.5;
  const canopyRange = opts.canopyRange ?? profile?.reach ?? 5;
  const canopyStrength = opts.canopyStrength ?? profile?.shade ?? 0.22;
  const lightGain = opts.lightGain ?? profile?.gain ?? 0.6;
  const base = profile?.base ?? [1, 1, 1];
  const cool = profile?.cool;
  const ceiling = profile?.ceiling ?? 0.72;
  const key = new Vector3(...theme.sun.dir).normalize().negate();
  const lights = map.lights.map(l => ({
    x: l.pos[0], y: l.pos[1], z: l.pos[2], ...new Color(l.color),
    i: l.intensity, range: l.range,
  }));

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

  let capacity = 0;
  for (const [slot, geo] of geos) if (!NO_BAKE.has(slot)) capacity += geo.getAttribute('position').count;
  const cache = new BakeCache(capacity);
  const light = cache.light;

  for (const [slot, geo] of geos) {
    if (NO_BAKE.has(slot)) continue;
    const pos = geo.getAttribute('position');
    const nor = geo.getAttribute('normal');
    const col = geo.getAttribute('color');
    const pa = pos.array as Float32Array;
    const na = nor.array as Float32Array;
    const ca = col.array as Float32Array;
    let tint = paint.get(geo);
    if (tint === undefined && (map.id === 'foundry' || map.id === 'reactor' || map.id === 'spire' || map.id === 'temple' || map.id === 'district' || map.id === 'archive' || map.id === 'caravan')) {
      tint = ca.some(c => c !== 1) ? ca.slice() : null;
      paint.set(geo, tint);
    }
    const n = pos.count;
    for (let v = 0; v < n; v++) {
      let entry = cache.find(pa, na, v);
      if (entry < 0) {
        entry = ~entry;
        const px = pa[v * 3] as number, py = pa[v * 3 + 1] as number, pz = pa[v * 3 + 2] as number;
        const nx = na[v * 3] as number, ny = na[v * 3 + 1] as number, nz = na[v * 3 + 2] as number;
        const sx = px + nx * 0.03, sy = py + ny * 0.03, sz = pz + nz * 0.03;

        // Tangent frame around the normal.
        if (Math.abs(ny) < 0.9) _t.set(0, 1, 0).cross(_bt.set(nx, ny, nz)).normalize();
        else _t.set(1, 0, 0).cross(_bt.set(nx, ny, nz)).normalize();
        const bx = ny * _t.z - nz * _t.y, by = nz * _t.x - nx * _t.z, bz = nx * _t.y - ny * _t.x;
        const tx = _t.x, ty = _t.y, tz = _t.z;

        let occ = obstruction(hit(sx, sy, sz, nx, ny, nz, aoRange));
        for (const [u, v] of ring) {
          const dx = tx * u + bx * v + nx * SIDE_ELEV;
          const dy = ty * u + by * v + ny * SIDE_ELEV;
          const dz = tz * u + bz * v + nz * SIDE_ELEV;
          occ += obstruction(hit(sx, sy, sz, dx, dy, dz, aoRange));
        }
        const ao = Math.max(0.3, 1 - aoStrength * occ / (SIDE_RAYS + 1));
        // A short cone toward the key. The hall roofs are diffuse sources,
        // while the open spire can cast long directional shadows.
        let shelter = 0;
        if (canopyRange > 0 && ny > -0.3 && nx * key.x + ny * key.y + nz * key.z > 0) {
          const spread = profile?.spread ?? 0.14;
          for (let k = -1; k <= 1; k++) {
            const f = hit(sx, sy, sz, key.x + k * spread, key.y, key.z - k * spread, canopyRange);
            if (f < 1) shelter += (1 - f * f) / 3;
          }
        } else if (profile?.away !== undefined) shelter = profile.away;
        // Low frequency, continuous in world space across mesh boundaries.
        // Carbon deposits collect low in the pit, ceramic stays cleaner.
        const patina = profile ? Math.sin(px * 0.57 + py * 0.74) * Math.cos(pz * 0.43 - py * 0.28) : 0;
        const wear = map.theme === 'reactor' ? 0.055 : 0.135;
        const chimney = map.id === 'foundry' && pz < -16 && py > 9
          ? 0.12 * (py - 9) * Math.max(0, 1 - Math.abs(px) / 6) : 0;
        const soot = map.theme === 'foundry' && py < 0 ? 0.08 * Math.max(-2.5, py) : 0;
        const fill = (1 - canopyStrength * shelter) * (ny < -0.5 ? ceiling : 1) * (1 + wear * patina + soot - chimney);
        if (ao < aoMin) aoMin = ao;
        if (ao > aoMax) aoMax = ao;

        // Warm reflected colour on the refractory jacket, limited to the
        // vessel and its fittings. No new fixtures or shadow rays.
        const heat = map.id === 'foundry' && pz < -15 && py > 6 && py < 11
          ? Math.max(0, 1 - Math.abs(py - 8.5) * 0.4) * Math.max(0, Math.min(1, 6 - Math.abs(px))) : 0;
        // Reflected spindle colour on nearby armour. Static, with a
        // stronger return on facets facing inward, fading before the deck.
        let violet = 0;
        if (map.id === 'spire' && py < 5) {
          const d = Math.hypot(px, pz);
          const inward = Math.max(0, -(nx * px + nz * pz) / Math.max(0.1, d));
          violet = Math.max(0, 1 - d / 4.7) * (0.28 + inward) * Math.min(1, (5 - py) / 3);
        }
        let lr = heat * 1.16 + violet * 1.62, lg = heat * 0.18, lb = violet * 1.2;
        for (let li = 0; li < lights.length; li++) {
          const L = lights[li]!;
          const dx = L.x - px, dy = L.y - py, dz = L.z - pz;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < 1e-6 || d2 >= L.range * L.range) continue;
          const d = Math.sqrt(d2);
          const ndl = (nx * dx + ny * dy + nz * dz) / d;
          if (ndl <= 0) continue;
          const q = 1 - d2 / (L.range * L.range);
          const w = (0.22 + 0.78 * ndl) * L.i * q * q * lightGain;
          if (w < 0.01) continue;
          // Trace to the actual fixture, including thin occluders near it.
          if (hit(sx, sy, sz, L.x - sx, L.y - sy, L.z - sz, 1) < 1) continue;
          lr += L.r * w;
          lg += L.g * w;
          lb += L.b * w;
        }
        const sr = cool ? 1 + (cool[0] - 1) * shelter : 1, sg = cool ? 1 + (cool[1] - 1) * shelter : 1, sb = cool ? 1 + (cool[2] - 1) * shelter : 1;
        light[entry * 3] = ao * (fill * base[0] * sr + lr);
        light[entry * 3 + 1] = ao * (fill * base[1] * sg + lg);
        light[entry * 3 + 2] = ao * (fill * base[2] * sb + lb);
      }
      const r = compress(light[entry * 3]! * (tint?.[v * 3 + 0] ?? 1), maxValue);
      const g = compress(light[entry * 3 + 1]! * (tint?.[v * 3 + 1] ?? 1), maxValue);
      const b = compress(light[entry * 3 + 2]! * (tint?.[v * 3 + 2] ?? 1), maxValue);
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
