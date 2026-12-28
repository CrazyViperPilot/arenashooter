// Snow, ice and rock of FROST MERIDIAN: snow fields that bank up against walls and thin out under roofs, folded walls of ice in the
// crevasse and the cave, crags around the summit, icicles and falling flakes. What can be touched stays within 10 cm of its collider.
import { Vector3 } from 'three';
import type { Vec3T } from '../../core/types';
import { createTrace } from '../../sim/collision/trace';
import { ABYSS_Y, BOULDERS, CLEFT, COURT_Y, DRUM, ICE_Y, OUT, PARTS, RAMPARTS, WALL, type P2 } from '../meridian';
import type { MapDef, Prim } from '../MapDef';
import { overlap } from './calderaSkin';
import { add, clamp, cross, dot, facesOf, hash, mix, noise, scale, smooth, unit, type PrimFace, type Skin } from './caravanSkin';
import { finishOf, type Finish, type Point } from './steelwork';

type UV = [number, number];
const tr = createTrace(), from = new Vector3(), to = new Vector3(), probe = new Vector3(), arm = new Vector3();
const tintOf = (m: Finish): Point => [...finishOf(m)[1]];
const SNOW = tintOf('snow'), TROD = tintOf('snowTrod'), SCREE = tintOf('scree'), ICE = tintOf('ice'), PALE = tintOf('icePale'), DEEP = tintOf('iceDeep');

/**
 * Texture coordinates inside one even piece of the shared grit texture, so that its cracks, seams and puddles never show up in the
 * snow. `ice` takes the smooth, damp piece instead. Every facet has its own: grain does not need to run on over an edge.
 */
export function grain(list: readonly Point[], ice = false): UV[] {
  const n = cross(add(list[1]!, list[0]!, -1), add(list[2]!, list[0]!, -1)), level = Math.abs(n[1]) > Math.hypot(n[0], n[2]);
  const flat = list.map((p): P2 => (level ? [p[0], p[2]] : Math.abs(n[0]) > Math.abs(n[2]) ? [p[2], p[1]] : [p[0], p[1]]));
  const x0 = Math.min(...flat.map((p) => p[0])), y0 = Math.min(...flat.map((p) => p[1])), wide = Math.max(...flat.map((p) => Math.max(p[0] - x0, p[1] - y0)));
  const [u, v, size, full] = ice ? [424, 148, 42, 512] : [416, 336, 128, 256] /* the floor slot shows the texture twice as wide */, k = Math.min(ice ? 40 : 128, size / Math.max(wide, 1e-3));
  return flat.map((p): UV => [(u + k * (p[0] - x0)) / full, (v + k * (p[1] - y0)) / full]);
}

/** Distance of a place from the octagon of the observatory, negative inside. */
const drumDistance = (x: number, z: number): number => Math.max(Math.abs(x), Math.abs(z), (Math.abs(x) + Math.abs(z)) * Math.SQRT1_2) - DRUM.out;
/** Beaten tracks between doors, gates, bridges and ramps of one half. */
const TRACKS: readonly (readonly [P2, P2])[] = [
  [[6, -6], [11, -9]], [[11, -9], [18.5, -6]], [[18.5, -6], [18.9, 5]], [[11, -9], [13.6, -14]], [[6, -6], [5, -14]], [[5, -14], [-3, -14]],
  [[9.6, -3], [9.6, 5]], [[9.6, 5], [7.4, 10.8]], [[7.4, 10.8], [3, 14]], [[7.4, 10.8], [13.3, 15.6]], [[7, 14], [8, 19.3]], [[8, 19.3], [16, 19.3]], [[18.9, 5], [17.6, 16]],
];
function trodden(x: number, z: number): number {
  let best = 9;
  for (const s of [1, -1]) for (const [a, b] of TRACKS) {
    const px = s * x - a[0], pz = s * z - a[1], dx = b[0] - a[0], dz = b[1] - a[1], t = clamp((px * dx + pz * dz) / (dx * dx + dz * dz));
    best = Math.min(best, Math.hypot(px - dx * t, pz - dz * t));
  }
  return smooth(1.5, 0.35, best + 0.7 * (noise(x * 0.9, 3, z * 0.9) - 0.5));
}

/** Level snow: `quiet` places (pads, items) stay flat. */
function field(skin: Skin, outline: readonly P2[], at: (x: number, z: number) => number, quiet: readonly P2[], flat: boolean): void {
  const s = skin.fine ? 0.84 : 1.5, xs = outline.map((p) => p[0]), zs = outline.map((p) => p[1]);
  const memo = new Map<string, { p: Point; t: Point }>();
  const corner = (x: number, z: number): { p: Point; t: Point } => {
    const key = x.toFixed(3) + ',' + z.toFixed(3);
    let c = memo.get(key);
    if (c) return c;
    const y = at(x, z);
    // Open sky above? Under a roof only blown snow lies near the edge.
    skin.solid.traceRay(from.set(x, y + 0.4, z), to.set(x + 0.6, y + 9, z - 0.4), tr);
    const roofed = tr.fraction < 1 || tr.startSolid;
    const near = flat || roofed || drumDistance(x, z) < 0.9 || quiet.some((q) => Math.hypot(q[0] - x, q[1] - z) < 1.7) ? 0
      : [0.3, 0.62, 1].find((r) => skin.solid.testBox(probe.set(x, y + 0.75, z), arm.set(r, 0.2, r))) ?? 0;
    const bank = near === 0.3 ? 0.085 : near === 0.62 ? 0.05 : near === 1 ? 0.02 : 0;
    const ripple = noise((x + 0.4 * z) * 1.5, 2, (z - 0.4 * x) * 0.4), wave = 0.8 + 0.22 * noise(x * 0.32 + 9, 1, z * 0.32) + 0.2 * smooth(0.35, 0.7, ripple), track = near === 0.3 ? 0 : trodden(x, z);
    const white = scale(mix(SNOW, TROD, track), wave), bare = scale(SCREE, 0.9 + 0.7 * noise(x * 1.3, 5, z * 1.3));
    c = { p: [x, y + bank, z], t: roofed ? mix(bare, white, 0.12 * noise(x * 0.8, 9, z * 0.8)) : white };
    memo.set(key, c);
    return c;
  };
  for (let i = Math.floor(Math.min(...xs) / s); i * s < Math.max(...xs); i++) for (let j = Math.floor(Math.min(...zs) / s); j * s < Math.max(...zs); j++) {
    const cell = overlap([[i * s, j * s], [(i + 1) * s, j * s], [(i + 1) * s, (j + 1) * s], [i * s, (j + 1) * s]], outline);
    if (cell.length < 3 || cell.every(([x, z]) => drumDistance(x, z) < -0.1)) continue;
    const area = cell.reduce((a, p, k) => { const q = cell[(k + 1) % cell.length]!; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
    if (Math.abs(area) < 1e-3) continue;
    const ring = (area > 0 ? cell.slice().reverse() : cell).map(([x, z]) => corner(x, z)); // counter-clockwise from above
    const mid = scale(ring.reduce((a, c) => add(a, c.p), [0, 0, 0] as Point), 1 / ring.length);
    if (skin.buried(mid, [0, 1, 0], 0.12) && ring.every((c) => skin.buried(mix(c.p, mid, 0.06), [0, 1, 0], 0.12))) continue;
    const send = (list: typeof ring): void => skin.emit('floor', SNOW, list.map((c) => c.p), list.map((c) => c.t), grain(list.map((c) => c.p)));
    if (ring.every((c) => Math.abs(c.p[1] - at(c.p[0], c.p[2])) < 1e-6)) send(ring);
    else for (let k = 1; k + 1 < ring.length; k++) send([ring[0]!, ring[k]!, ring[k + 1]!]);
  }
}

export type Kind = 'ice' | 'rock';
interface CliffStyle {
  /** Share of ice at a place, 0..1. */
  ice: (p: Point) => number;
  /** Width and height of a facet. */
  size: readonly [number, number];
  depth: number;
  /** Own factor on the colour. */
  tone?: (p: Point) => number;
}
/** Snow stays where a facet of rock leans back from its face. */
function frost(t: readonly Point[], n: Point, rock: Point): Point {
  const f = unit(cross(add(t[1]!, t[0]!, -1), add(t[2]!, t[0]!, -1))), lean = f[1] * (dot(f, n) < 0 ? -1 : 1);
  return mix(rock, scale(TROD, 0.8), smooth(0.035, 0.1, lean));
}
/** Folded wall on a flat, upright face: triangles that step forwards by up to `depth` metres and meet the face along its border. */
function cliff(skin: Skin, face: PrimFace, o: CliffStyle): void {
  const { pts, n } = face, k = skin.fine ? 1 : 1.7, u = unit(cross([0, 1, 0], n)), v = cross(n, u), d = dot(n, pts[0]!);
  const flat = pts.map((p): P2 => [dot(p, u), dot(p, v)]), us = flat.map((p) => p[0]), vs = flat.map((p) => p[1]);
  const u0 = Math.min(...us), v0 = Math.min(...vs), wide = Math.max(...us) - u0, tall = Math.max(...vs) - v0;
  if (wide < 0.05 || tall < 0.05) return;
  const nu = Math.max(1, Math.round(wide / (o.size[0] * k))), nv = Math.max(1, Math.round(tall / (o.size[1] * k)));
  const square = pts.length === 4 && flat.every((p) => (Math.abs(p[0] - u0) < 1e-3 || Math.abs(p[0] - u0 - wide) < 1e-3) && (Math.abs(p[1] - v0) < 1e-3 || Math.abs(p[1] - v0 - tall) < 1e-3));
  const seed = Math.round(d * 13 + n[0] * 57 + n[2] * 91);
  const at = (i: number, j: number): Point => {
    const rim = i === 0 || j === 0 || i === nu || j === nv || !square;
    const a = u0 + (wide * (i + (rim ? 0 : 0.6 * (hash(i, j, seed) - 0.5)))) / nu, b = v0 + (tall * (j + (rim ? 0 : 0.5 * (hash(i, j, seed + 7) - 0.5)))) / nv;
    return add(add(scale(n, d + (rim ? 0 : o.depth * (0.15 + 0.85 * hash(i, j, seed + 3)))), u, a), v, b);
  };
  const send = (raw: Point[]): void => {
    const mid = scale(raw.reduce((s, p) => add(s, p)), 1 / raw.length);
    if (skin.cull && skin.buried(mid, n, 0.12) && raw.every((p) => skin.buried(mix(p, mid, 0.12), n, 0.12))) return;
    const icy = o.ice(mid), pick = hash(mid[0] * 9, mid[1] * 9, mid[2] * 9), tone = o.tone?.(mid) ?? 1;
    const isIce = icy > 0.25 + 0.5 * noise(mid[0] * 0.5 + 3, mid[1] * 0.6, mid[2] * 0.5 + 8);
    // Ice: pale edges near the surface, deep blue inside; rock: dark, with frost on what leans back.
    const c = isIce ? pick > 0.965 ? scale(PALE, 1.35) : mix(DEEP, pick > 0.8 ? PALE : ICE, 0.25 + 0.75 * pick) : frost(raw, n, scale(SCREE, 0.5 + 1.1 * pick * pick + 0.35 * noise(mid[0] * 0.2, mid[1] * 1.3, mid[2] * 0.2)));
    const slot = isIce ? 'grate' : 'floor';
    const up = (p: Point): number => 0.86 + 0.28 * hash(p[0] * 7, p[1] * 7, p[2] * 7);
    skin.emit(slot, c, raw, raw.map((p) => scale(c, tone * up(p))), grain(raw, isIce));
  };
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)] as const;
    if (!square) {
      const cell = overlap(q.map((p): P2 => [dot(p, u), dot(p, v)]), flat);
      if (cell.length >= 3) send(cell.map(([a, b]): Point => add(add(scale(n, d), u, a), v, b)));
    } else if (hash(i, j, seed + 5) < 0.5) { send([q[0], q[1], q[2]]); send([q[0], q[2], q[3]]); } else { send([q[0], q[1], q[3]]); send([q[1], q[2], q[3]]); }
  }
}

/** Icicle that hangs from `p`. */
function icicle(skin: Skin, p: Point, r: number, h: number): void {
  const n = 3, a = hash(p[0] * 9, p[2] * 9) * 6, at = (i: number): Point => [p[0] + r * Math.cos(a + (i * 2 * Math.PI) / n), p[1], p[2] - r * Math.sin(a + (i * 2 * Math.PI) / n)];
  for (let i = 0; i < n; i++) { const t: Point[] = [at(i + 1), at(i), [p[0], p[1] - h, p[2]]]; skin.emit('grate', PALE, t, [PALE, PALE, ICE], grain(t, true)); }
}
function fringe(skin: Skin, a: Point, b: Point, step: number, max: number, flights: readonly Vec3T[]): void {
  const l = Math.hypot(...add(b, a, -1)), n = Math.max(1, Math.round(l / (skin.fine ? step : step * 2.4)));
  for (let i = 0; i < n; i++) {
    const q = mix(a, b, (i + 0.2 + 0.6 * hash(i, l * 10, a[0] * 3)) / n), k = hash(i, a[2] * 7, 5);
    if (k > 0.24 && !flights.some((p) => Math.hypot(p[0] - q[0], p[2] - q[2]) < 1.9)) icicle(skin, q, 0.035 + 0.05 * k, max * k * k + 0.12); // nobody jumps into them
  }
}

/** A lump of snow on something: a soft cushion over a convex outline. */
export function cushion(skin: Skin, outline: readonly P2[], y: number, h: number, inset = 0.16): void {
  const cx = outline.reduce((s, p) => s + p[0], 0) / outline.length, cz = outline.reduce((s, p) => s + p[1], 0) / outline.length;
  const area = outline.reduce((s, p, i) => { const q = outline[(i + 1) % outline.length]!; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
  const list = area > 0 ? outline.slice().reverse() : outline; // counter-clockwise from above
  const low = list.map(([x, z]): Point => [x, y - 0.02, z]), high = list.map(([x, z]): Point => { const l = Math.hypot(x - cx, z - cz) || 1, k = Math.max(0.3, 1 - inset / l); return [cx + (x - cx) * k, y + h, cz + (z - cz) * k]; });
  low.forEach((p, i) => { const j = (i + 1) % low.length, q = [p, low[j]!, high[j]!, high[i]!]; skin.emit('floor', SNOW, q, [0.9, 0.9, 1.06, 1.06].map((s) => scale(SNOW, s)), grain(q)); });
  skin.emit('floor', SNOW, high, undefined, grain(high));
}

/** Peak beside the summit: an irregular pyramid of three tiers, white above, bare rock in its flanks. */
function peak(skin: Skin, x: number, z: number, r: number, foot: number, top: number): void {
  const n = skin.fine ? 7 : 5, seed = Math.round(x * 7 + z * 13), rows = [[1, foot], [0.62, foot + (top - foot) * 0.46], [0.27, foot + (top - foot) * 0.8]] as const;
  const at = (i: number, j: number): Point => { const m = i % n, a = ((m + 0.5 * hash(m, j, seed)) * 2 * Math.PI) / n, k = r * rows[j]![0] * (0.74 + 0.52 * hash(m, j, seed + 4)); return [x + k * Math.cos(a), rows[j]![1] + 0.12 * (top - foot) * (hash(m, j, seed + 8) - 0.5), z - k * Math.sin(a)]; };
  const tip: Point = [x + 0.12 * r * (hash(seed) - 0.5), top, z];
  const send = (p: Point[], j: number): void => {
    const nn = unit(cross(add(p[1]!, p[0]!, -1), add(p[2]!, p[0]!, -1)));
    const white = nn[1] + 0.16 * j + 0.3 * (hash(p[0]![0] * 5, p[0]![1] * 5, seed) - 0.5) > 0.42;
    const c = white ? scale(SNOW, 0.86) : scale(SCREE, 1 + 0.5 * hash(p[1]![0] * 3, seed));
    skin.emit('floor', c, p, undefined, grain(p));
  };
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < 2; j++) { send([at(i, j), at(i + 1, j), at(i + 1, j + 1)], j); send([at(i, j), at(i + 1, j + 1), at(i, j + 1)], j); }
    send([at(i, 2), at(i + 1, 2), tip], 2);
  }
}

export function winter(skin: Skin, map: MapDef): void {
  const quiet: P2[] = [...map.pickups.map((p) => p.pos), ...map.jumpPads.flatMap((p) => [p.pos, p.target])].map((p): P2 => [p[0], p[2]]);
  /** Rock near the top, ice below: the snow of centuries lies in the crevasse. Towards the abyss it grows dark. */
  const cleft: CliffStyle = { size: [0.95, 0.85], depth: 0.09, ice: (p) => smooth(-0.3, -1.5, p[1]), tone: (p) => 0.34 + 0.66 * smooth(-8.4, -3.6, p[1]) };
  const crag: CliffStyle = { size: [1, 0.9], depth: 0.09, ice: () => 0 };
  const tops = (prims: readonly Prim[], flat = false): void => {
    for (const p of prims) for (const f of facesOf(p)) {
      if (f.n[1] < 0.7 || p.mat !== 'floor') continue;
      const a = f.pts[0]!, height = (x: number, z: number): number => a[1] - (f.n[0] * (x - a[0]) + f.n[2] * (z - a[2])) / f.n[1];
      field(skin, f.pts.map((q): P2 => [q[0], q[2]]), height, quiet, flat || f.n[1] < 0.999);
    }
  };
  tops(PARTS.ground);
  tops(PARTS.crag);
  tops(PARTS.ice, true);
  tops(PARTS.terrace);
  for (const p of PARTS.ground) for (const f of facesOf(p)) {
    if (p.mat !== 'floor' || f.n[1] > 0.5) continue;
    if (f.n[1] < -0.5) { if (f.pts[0]![1] > ABYSS_Y + 0.1) ceiling(skin, f); } else cliff(skin, f, cleft);
  }
  for (const p of PARTS.drum) if (p.kind === 'prism' && p.a[0]![1] < 0) for (const f of facesOf(p)) if (f.n[1] < -0.5) ceiling(skin, f); // roof of the cave
  for (const p of PARTS.crag) for (const f of facesOf(p)) if (Math.abs(f.n[1]) < 0.5) cliff(skin, f, crag);
  // Ice floor and what stands on it.
  for (const p of PARTS.ice) for (const f of facesOf(p)) {
    if (p.mat !== 'grate') continue;
    if (f.n[1] > 0.5) { if (Math.abs(f.pts[0]![1] - ICE_Y) < 0.01) lake(skin, f); } else if (f.n[1] > -0.5) cliff(skin, f, { ...cleft, ice: () => 1, size: [0.6, 0.8] });
  }
  for (const [x, z, , y, h] of BOULDERS) for (const s of [1, -1]) {
    const p = PARTS.boulders.find((b) => b.kind === 'prism' && Math.hypot(b.a.reduce((q, v) => q + v[0], 0) / b.a.length - s * x, b.a.reduce((q, v) => q + v[2], 0) / b.a.length - s * z) < 0.3)!;
    for (const f of facesOf(p)) {
      if (f.n[1] > 0.5) cushion(skin, f.pts.map((q): P2 => [q[0], q[2]]), y + h, 0.09, 0.26);
      else if (f.n[1] > -0.5) {
        // Every side folds around one point that stands out of it.
        const mid = add(scale(f.pts.reduce((v, q) => add(v, q)), 1 / f.pts.length), f.n, 0.095), k = 0.3 * (hash(mid[0] * 9, mid[2] * 9) - 0.5), hub: Point = [mid[0], mid[1] + k, mid[2]];
        f.pts.forEach((q, i) => {
          const t = [q, f.pts[(i + 1) % f.pts.length]!, hub], up = cross(add(t[1]!, t[0]!, -1), add(t[2]!, t[0]!, -1))[1] > 0.02;
          skin.emit('floor', SNOW, t, up ? [0.75, 0.75, 0.45].map((k) => scale(TROD, k)) : t.map((_, j) => scale(SCREE, 0.7 + 0.9 * hash(q[0] * 9, i, q[2] * 9 + (j === 2 ? 1 : 0)))), grain(t));
        });
      }
    }
  }
  // Outer walls: rock towards the arena, heaped snow on top.
  for (const p of PARTS.walls) if (p.visible !== false && p.kind === 'box') for (const f of facesOf(p)) {
    if (Math.abs(f.n[1]) > 0.5 || [0, 2].some((k) => f.pts.every((q) => Math.abs(q[k]!) > OUT - 0.01))) continue; // tops carry snow, backs are never seen
    // The jambs of the crevasse go down into the clouds, everything else starts at the ground.
    if (f.pts.every((q) => Math.abs(Math.abs(q[2]) - CLEFT.z) < 0.01)) cliff(skin, f, cleft);
    else cliff(skin, { ...f, pts: f.pts.map((q): Point => [q[0], Math.max(q[1], COURT_Y - 0.4), q[2]]) }, { ...crag, tone: (q) => 1 + 0.25 * smooth(2, 6, q[1]) });
  }
  for (const s of [1, -1]) for (const [x0, z0, x1, z1, h] of RAMPARTS) {
    const along = x1 - x0 > z1 - z0, a = along ? x0 : z0, b = along ? x1 : z1, n = Math.max(1, Math.round((b - a) / (skin.fine ? 1.5 : 2.8)));
    const hill = (k: number): number => h + 0.04 + (h > 6 ? 0.05 : 0.2) * hash(Math.round((a + ((b - a) * k) / n) * 4), h * 10);
    for (let k = 0; k < n; k++) {
      const q0 = a + ((b - a) * k) / n, q1 = a + ((b - a) * (k + 1)) / n, y0 = hill(k), y1 = hill(k + 1);
      const at = (q: number, d: number, y: number): Point => {
        const edge = (along ? z0 : x0) > 0 ? WALL : -WALL, w = edge + Math.sign(edge) * d, p: Point = along ? [q, y, w] : [w, y, q];
        return [s * p[0], p[1], s * p[2]];
      };
      const bank = [[at(q0, -0.06, h - 0.02), at(q1, -0.06, h - 0.02), at(q1, 0.34, y1), at(q0, 0.34, y0)], [at(q0, 0.34, y0), at(q1, 0.34, y1), at(q1, 1.6, h - 0.5), at(q0, 1.6, h - 0.5)]];
      for (const f of bank) {
        const nn = cross(add(f[1]!, f[0]!, -1), add(f[2]!, f[0]!, -1)), list = nn[1] > 0 ? f : f.slice().reverse();
        for (const t of [[0, 1, 2], [0, 2, 3]]) { const q = t.map((i) => list[i]!); skin.emit('floor', SNOW, q, undefined, grain(q)); }
      }
    }
  }
  for (const s of [1, -1]) for (const [x, z, r, top] of PEAKS) peak(skin, s * x, s * z, r, -5, top);
  paths(skin);
  const pads = map.jumpPads.map((p) => p.pos);
  // Icicles: rim of the eye, landings, bridges, trench.
  const t = Math.tan(Math.PI / 8);
  for (let k = 0; k < 8; k++) {
    const w = (k * Math.PI) / 4, r = DRUM.eye + 0.1, at = (q: number): Point => [r * Math.cos(w) - q * r * t * Math.sin(w), COURT_Y - DRUM.deck, r * Math.sin(w) + q * r * t * Math.cos(w)];
    fringe(skin, at(-1), at(1), 0.3, 1.05, pads);
  }
  for (const s of [1, -1]) {
    const L = CLEFT.landing - 0.12;
    fringe(skin, [s * L, COURT_Y - DRUM.deck, -CLEFT.z], [s * L, COURT_Y - DRUM.deck, CLEFT.z], 0.34, 1.1, pads);
    for (const x of [CLEFT.bridge[0] + 0.1, CLEFT.bridge[1] - 0.1]) fringe(skin, [s * x, COURT_Y - 0.5, -CLEFT.z], [s * x, COURT_Y - 0.5, CLEFT.z], 0.4, 1.3, pads);
  }
  flakes(skin);
}

/** Flagstones that somebody keeps free of snow, one row or two along the tracks between gates and doors. */
const PATHS: readonly (readonly [P2, P2])[] = [[[6.6, -6.6], [10.4, -10]], [[9.4, -2.2], [16.4, -2.2]], [[3.2, 14], [9.6, 15.2]], [[5.2, -13.9], [2.8, -14]], [[7.8, 5.2], [9.2, 7.4]], [[9.2, 7.4], [7.6, 9]]];
function paths(skin: Skin): void {
  const [slot, tint] = finishOf('granitePale'), step = skin.fine ? 0.92 : 1.6;
  for (const s of [1, -1]) for (const [a, b] of PATHS) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, n = Math.round(l / step);
    for (let i = 0; i < n; i++) for (const row of [-0.48, 0.48]) {
      const id = Math.round(a[0] * 10) + i * 7 + (row > 0 ? 3 : 0);
      if (hash(id, 1, 81) < 0.12) continue; // snowed over
      const m = ((i + 0.5) * l) / n + 0.12 * (hash(id, 2) - 0.5), q = row + 0.12 * (hash(id, 3) - 0.5), hw = (l / n) * 0.43, hh = 0.41, x = s * (a[0] + ux * m - uz * q), z = s * (a[1] + uz * m + ux * q);
      if (drumDistance(x, z) < 0.3 || skin.solid.testBox(probe.set(x, 0.7, z), arm.set(0.4, 0.2, 0.4))) continue;
      const cut = (k: number): number => 0.8 + 0.2 * hash(id, k, 83), corner = (p: number, r: number, k: number): Point => [x + s * (ux * p * hw - uz * r * hh) * cut(k), COURT_Y + 0.014, z + s * (uz * p * hw + ux * r * hh) * cut(k)];
      const list = [corner(-1, -1, 4), corner(-1, 1, 5), corner(1, 1, 6), corner(1, -1, 7)];
      if (!list.every((p) => skin.solid.testBox(probe.set(p[0], -0.1, p[2]), arm.set(0.05, 0.05, 0.05)))) continue; // over the crevasse
      const tone = 0.55 + 0.35 * hash(id, 9);
      skin.emit(slot, tint, list, list.map((_, k) => scale(tint as Point, tone * (0.9 + 0.3 * hash(id, k, 84)))), list.map((p): UV => [(p[0] - x) * 0.18 + 0.32, (p[2] - z) * 0.18 + 0.12]));
    }
  }
}

/** Crags around the summit, east half: middle, foot radius, top. They stand where nobody aims: behind the corners and the hall. */
const PEAKS: readonly (readonly [number, number, number, number])[] = [
  [26.5, -27, 7, 13.5], [18, -28, 6, 9.6], [28.5, -17, 6, 10.4], [9, -27, 5, 7.6], [27.5, 26.5, 7, 9.5], [27.5, 15, 5, 6.2], [17, 27.5, 6, 7], [27, -9, 4, 4.6], [5, 27, 4.6, 3.6],
];

/** Underside of a slab above the ice: frozen ground. */
function ceiling(skin: Skin, face: PrimFace): void {
  const { pts } = face, y = pts[0]![1], s = skin.fine ? 1.1 : 1.9, outline = pts.map((p): P2 => [p[0], p[2]]), xs = outline.map((p) => p[0]), zs = outline.map((p) => p[1]);
  for (let i = Math.floor(Math.min(...xs) / s); i * s < Math.max(...xs); i++) for (let j = Math.floor(Math.min(...zs) / s); j * s < Math.max(...zs); j++) {
    const cell = overlap([[i * s, j * s], [(i + 1) * s, j * s], [(i + 1) * s, (j + 1) * s], [i * s, (j + 1) * s]], outline);
    if (cell.length < 3) continue;
    const area = cell.reduce((a, p, k) => { const q = cell[(k + 1) % cell.length]!; return a + p[0] * q[1] - q[0] * p[1]; }, 0);
    if (Math.abs(area) < 2e-3) continue;
    const list = (area < 0 ? cell.slice().reverse() : cell).map(([x, z]): Point => [x, y, z]), mid = scale(list.reduce((a, p) => add(a, p)), 1 / list.length);
    if (skin.cull && skin.buried(mid, [0, -1, 0]) && list.every((p) => skin.buried(mix(p, mid, 0.1), [0, -1, 0]))) continue;
    const k = hash(i, j, 77), c = k > 0.55 ? mix(DEEP, ICE, k) : scale(SCREE, 0.8 + k);
    skin.emit(k > 0.55 ? 'grate' : 'floor', c, list, undefined, grain(list, k > 0.55));
  }
}

/** Frozen floor: smooth, dark in the middle of its plates, with pale cracks. */
function lake(skin: Skin, face: PrimFace): void {
  const { pts } = face, y = pts[0]![1], s = skin.fine ? 1.05 : 1.9, outline = pts.map((p): P2 => [p[0], p[2]]), xs = outline.map((p) => p[0]), zs = outline.map((p) => p[1]);
  const node = (i: number, j: number): P2 => [(i + 0.55 * (hash(i, j, 31) - 0.5)) * s, (j + 0.55 * (hash(i, j, 37) - 0.5)) * s];
  for (let i = Math.floor(Math.min(...xs) / s) - 1; i * s < Math.max(...xs) + s; i++) for (let j = Math.floor(Math.min(...zs) / s) - 1; j * s < Math.max(...zs) + s; j++) {
    const q = [node(i, j), node(i + 1, j), node(i + 1, j + 1), node(i, j + 1)];
    for (const t of hash(i, j, 41) < 0.5 ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 3], [1, 2, 3]]) {
      const cell = overlap(t.map((k) => q[k]!), outline);
      if (cell.length < 3) continue;
      const list = cell.map(([x, z]): Point => [x, y, z]).reverse(), nn = cross(add(list[1]!, list[0]!, -1), add(list[2]!, list[0]!, -1));
      if (nn[1] < 0) list.reverse();
      if (Math.abs(nn[1]) < 1e-3 && cell.length === 3) continue;
      const mid = scale(list.reduce((a, p) => add(a, p)), 1 / list.length);
      if (skin.buried(mid, [0, 1, 0]) && list.every((p) => skin.buried(mix(p, mid, 0.06), [0, 1, 0]))) continue;
      const k = hash(i * 3 + t[1]!, j * 3 + t[2]!, 43), c = mix(DEEP, ICE, 0.35 + 0.6 * k);
      skin.emit('grate', c, list, list.map((p) => scale(mix(c, SNOW, 0.35 * smooth(0.6, 0.8, noise(p[0] * 0.5, 4, p[2] * 0.5))), 0.92 + 0.16 * hash(p[0] * 5, p[2] * 5))), grain(list, true));
    }
    // Cracks along some borders of the plates.
    if (skin.fine && hash(i, j, 47) > 0.66) {
      const [a, b] = [q[0]!, q[1]!], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (-(b[1] - a[1]) / l) * 0.018, nz = ((b[0] - a[0]) / l) * 0.018;
      const f: Point[] = [[a[0] - nx, y + 0.006, a[1] - nz], [a[0] + nx, y + 0.006, a[1] + nz], [b[0] + nx, y + 0.006, b[1] + nz], [b[0] - nx, y + 0.006, b[1] - nz]];
      if (f.every((p) => Math.abs(p[0]) < CLEFT.ice - 0.1 && !skin.buried(p, [0, 1, 0]))) skin.emit('grate', PALE, f, undefined, grain(f, true));
    }
  }
}

/** Flakes over the open courts. They are authored on a lattice high above the arena; `levelSpin` (materials.ts) lets them fall. */
export const FLAKES_Y = [30, 41.5] as const;
function flakes(skin: Skin): void {
  const want = skin.fine ? 420 : 150, c = tintOf('flake');
  const open = (x: number, z: number): boolean => {
    // Nothing between the ground and the sky within the reach of the drift; not over the courts under roofs.
    for (const [dx, dz] of [[0, 0], [0.75, 0], [-0.75, 0], [0, 0.75], [0, -0.75]] as const) {
      skin.solid.traceRay(from.set(x + dx, 12.4, z + dz), to.set(x + dx, -5, z + dz), tr);
      if (tr.fraction < 1 && 12.4 - 17.4 * tr.fraction > 2.8) return false;
    }
    return true;
  };
  for (let i = 0, k = 0; i < want && k < want * 8; k++) {
    const x = Math.round((hash(k, 1, 90) * 2 - 1) * 40) / 2, z = Math.round((hash(k, 2, 91) * 2 - 1) * 40) / 2, y = 30 + Math.floor(hash(k, 3, 92) * 24) / 2;
    if (!open(x, z)) continue;
    i++;
    const r = 0.017 + 0.016 * hash(k, 4), a = hash(k, 5) * Math.PI, dx = Math.cos(a) * r, dz = Math.sin(a) * r;
    const t: Point[] = [[x - dx, y - r * 0.6, z - dz], [x + dx, y - r * 0.6, z + dz], [x, y + r, z]];
    skin.emit('trim', c, t);
    skin.emit('trim', c, t.slice().reverse());
  }
}
