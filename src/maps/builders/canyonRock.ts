// Rock of CONDOR CANYON. The beds run through the whole arena at the same height, so their colour tells how high one stands: dark schist
// at the river, brown sandstone, green shale up to the shelf, the red wall, banded red beds and the pale rim. Hard beds stand out by up
// to 10 cm in front of the collider, soft ones lie flat on it. Beyond the walls the same beds return, many times higher.
import type { Vec3T } from '../../core/types';
import { BANK_Y, BOULDERS, HEIGHTS, OUT, PARTS, RAMPARTS, SHELF_Y, WALL, type P2 } from '../canyon';
import type { MapDef, Prim } from '../MapDef';
import { add, clamp, cross, dot, facesOf, hash, mix, noise, scale, smooth, unit, type PrimFace, type Skin } from './caravanSkin';
import type { Point } from './steelwork';

type UV = [number, number];
const linear = (hex: number): Point => [16, 8, 0].map((s) => { const v = ((hex >> s) & 255) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as Point;
/** Colours of the two rock slots in render/themes.ts; what is painted here is divided by them. */
export const SLOT_COLOR = { floor: 0xd8c4a4, wall: 0x94705c } as const;
const BASE = { floor: linear(SLOT_COLOR.floor), wall: linear(SLOT_COLOR.wall) };
type RockSlot = keyof typeof BASE;
export const onSlot = (slot: RockSlot, c: Point): Point => [c[0] / BASE[slot][0], c[1] / BASE[slot][1], c[2] / BASE[slot][2]];

interface Bed { y: number; color: Point; slot: RockSlot; /** How far it stands out, 0..1. */ out: number; coarse: boolean }
const bed = (y: number, hex: number, out: number, coarse = true, slot: RockSlot = 'wall'): Bed => ({ y, color: linear(hex), slot, out, coarse });
/** From the river upwards: height of the lower edge, colour, relief. */
const BEDS: readonly Bed[] = [
  bed(-9, 0x786a5f, 0.8), bed(-0.62, 0x8a7f78, 0.5, false), bed(-0.45, 0x86756a, 0.9), bed(0.32, 0x9a7460, 0.4, false), bed(0.46, 0x7b6b60, 0.7),
  bed(0.95, 0xa06c43, 1), bed(1.42, 0xbb8a5a, 0.5, false), bed(1.55, 0x98633e, 0.95),
  bed(1.95, 0x8d9269, 0.15), bed(2.3, 0x93906c, 0.45, false), bed(2.42, 0x7f8c69, 0.1), bed(2.86, 0x86685e, 0.4, false), bed(2.98, 0x949b72, 0.12), bed(3.32, 0xa39a72, 0.5),
  bed(3.6, 0xa84a2e, 0.95), bed(4.5, 0xc0623c, 0.7, false), bed(4.62, 0x9f4329, 1), bed(5.4, 0xd08a5c, 0.35),
  bed(5.56, 0x9c4430, 0.7), bed(5.86, 0xc97a52, 0.3, false), bed(5.98, 0x8e3a2a, 0.65), bed(6.34, 0xb9583a, 0.15),
  bed(6.62, 0xf2dcb4, 0.95, true, 'floor'), bed(7.2, 0xcfa87e, 0.2, true, 'floor'), bed(7.38, 0xeadbc0, 0.85, true, 'floor'), bed(7.96, 0xd6b994, 0.3, false, 'floor'), bed(8.1, 0xefe2c8, 0.9, true, 'floor'), bed(8.55, 0xd9c09c, 0.4, true, 'floor'),
];
const bedAt = (y: number): Bed => BEDS.reduce((b, r) => (r.y <= y ? r : b), BEDS[0]!);

/** One even piece of the shared grit texture per facet, without its cracks, seams and puddles. */
export function grain(list: readonly Point[]): UV[] {
  const n = cross(add(list[1]!, list[0]!, -1), add(list[2]!, list[0]!, -1)), level = Math.abs(n[1]) > Math.hypot(n[0], n[2]);
  const flat = list.map((p): P2 => (level ? [p[0], p[2]] : Math.abs(n[0]) > Math.abs(n[2]) ? [p[2], p[1]] : [p[0], p[1]]));
  const x0 = Math.min(...flat.map((p) => p[0])), y0 = Math.min(...flat.map((p) => p[1])), wide = Math.max(...flat.map((p) => Math.max(p[0] - x0, p[1] - y0)));
  const k = Math.min(110, 128 / Math.max(wide, 1e-3)), du = Math.max(0, 128 - k * wide) * hash(x0 * 9, y0 * 9), dv = Math.max(0, 128 - k * wide) * hash(y0 * 9, x0 * 9);
  return flat.map((p): UV => [(416 + du + k * (p[0] - x0)) / 256, (336 + dv + k * (p[1] - y0)) / 256]);
}

/** Colour of a bed at a place: dark streaks of varnish run down the walls, broad patches fade. */
function rockTone(b: Bed, p: Point, pick: number): Point {
  const streak = smooth(0.56, 0.76, noise((p[0] + p[2]) * 1.5 + 7, p[1] * 0.16, (p[0] - p[2]) * 1.5)), patch = 0.86 + 0.3 * noise(p[0] * 0.35 + 3, p[1] * 0.7, p[2] * 0.35);
  const varnish = b.slot === 'wall' && p[1] > 0.4 ? 1 - 0.34 * streak : 1 - 0.14 * streak;
  return scale(b.color, varnish * patch * (0.86 + 0.28 * pick));
}

export interface CliffStyle {
  /** Metres that hard beds stand out. */
  depth: number;
  width?: number;
  /** Own factor on the colour. */
  tone?: (p: Point) => number;
  /** Lowest height that is drawn. */
  from?: number;
  /** Spots [x, z] where bodies lean on the rock: it stays flat within 1.6 m of them. */
  flat?: readonly P2[];
}
/** An upright face with the beds of the mountain on it: columns of uneven width, a row per bed. Any convex outline. */
export function cliff(skin: Skin, face: PrimFace, o: CliffStyle): void {
  const { pts, n } = face, u = unit(cross([0, 1, 0], n)), flat = pts.map((p): P2 => [dot(p, u), p[1]]);
  const us = flat.map((p) => p[0]), u0 = Math.min(...us), u1 = Math.max(...us), wide = u1 - u0;
  if (wide < 0.04) return;
  /** Lower and upper edge of the outline at `s`, and the face there (it may lean). */
  const span = (s: number): [Point, Point] => {
    const cut: Point[] = [];
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length]!, a = flat[i]![0], b = flat[(i + 1) % pts.length]![0];
      if (Math.abs(a - s) < 1e-6) cut.push(p);
      if ((a - s) * (b - s) < -1e-12) cut.push(mix(p, q, (s - a) / (b - a)));
    });
    cut.sort((a, b) => a[1] - b[1]);
    return [cut[0]!, cut[cut.length - 1]!];
  };
  const width = (o.width ?? 1) * (skin.fine ? 1 : 1.9), seed = Math.round(dot(n, pts[0]!) * 13 + n[0] * 57 + n[2] * 91);
  // Columns meet every corner of the outline.
  const stops = [...new Set(us.map((v) => Math.round(v * 1e4) / 1e4))].sort((a, b) => a - b), cols: { s: number; open: number }[] = [];
  stops.forEach((a, i) => {
    cols.push({ s: a, open: i === 0 || i === stops.length - 1 ? 0 : 0.5 });
    const b = stops[i + 1];
    if (b === undefined || b - a < 0.02) return;
    const m = Math.max(1, Math.round((b - a) / width));
    for (let k = 1; k < m; k++) cols.push({ s: a + ((b - a) * (k + 0.5 * (hash(k, seed, i) - 0.5))) / m, open: 1 });
  });
  const beds = BEDS.filter((b) => skin.fine || b.coarse);
  /** Section of a column: from bed to bed the rock steps in or out on a short slope, so the skin stays closed. */
  const rows: { y: number; bed: Bed; out: number }[] = [];
  beds.forEach((b, k) => {
    const under = beds[k - 1], step = skin.fine && under && Math.abs(under.out - b.out) > 0.3;
    if (step) { const hard = under.out > b.out; rows.push({ y: b.y, bed: hard ? under : b, out: under.out }, { y: b.y + 0.045, bed: b, out: b.out }); }
    else rows.push({ y: b.y, bed: b, out: under ? Math.max(b.out, under.out) : b.out });
  });
  const lines = cols.map(({ s, open }, i): { lo: number; hi: number; at: (k: number) => Point } => {
    const [lo, hi] = span(Math.min(u1, Math.max(u0, s))), bottom = Math.max(lo[1], o.from ?? -Infinity), own = o.flat?.some(([x, z]) => Math.hypot(lo[0] - x, lo[2] - z) < 1.6) ? 0 : 0.4 + 0.6 * hash(i, seed, 3);
    return { lo: bottom, hi: hi[1], at: (k) => {
      const r = rows[k], v = clamp(r?.y ?? 99, bottom, Math.max(bottom, hi[1])), t = hi[1] - lo[1] < 1e-6 ? 0 : (v - lo[1]) / (hi[1] - lo[1]);
      const shut = !r || v >= hi[1] - 1e-6 || (lo[1] > -1 && v <= lo[1] + 1e-6) ? 0 : open; // meets the top and an underside without a gap
      return add(mix(lo, hi, t), n, own && shut * o.depth * clamp((r?.out ?? 0) * own + 0.24 * (hash(i, k, seed) - 0.5)));
    } };
  });
  for (let i = 0; i + 1 < lines.length; i++) {
    const L = lines[i]!, R = lines[i + 1]!, top = Math.max(L.hi, R.hi), foot = Math.min(L.lo, R.lo);
    for (let k = 0; k < rows.length; k++) {
      const { y: y0, bed: b } = rows[k]!, y1 = rows[k + 1]?.y ?? 99;
      if (y1 <= foot + 1e-6 || y0 >= top - 1e-6) continue;
      const raw = [L.at(k), R.at(k), R.at(k + 1), L.at(k + 1)];
      const quad = raw.filter((p, j) => Math.hypot(...add(p, raw[(j + 1) % 4]!, -1)) > 1e-3);
      if (quad.length < 3) continue;
      const mid = scale(quad.reduce((s, p) => add(s, p)), 1 / quad.length);
      if ((skin.cull || y1 - y0 < 0.05) && skin.buried(mid, n, 0.12) && quad.every((p) => skin.buried(mix(p, mid, 0.12), n, 0.12))) continue;
      const send = (list: Point[], pick: number): void => {
        if (Math.hypot(...cross(add(list[1]!, list[0]!, -1), add(list[2]!, list[0]!, -1))) < 1e-4) return;
        const t = o.tone ?? ((): number => 1);
        skin.emit(b.slot, [1, 1, 1], list, list.map((p) => scale(onSlot(b.slot, rockTone(b, p, pick)), t(p) * (0.92 + 0.16 * hash(p[0] * 7, p[1] * 7, p[2] * 7)))), grain(list));
      };
      const a = hash(i, k, seed + 5), c = hash(i, k, seed + 9);
      if (y1 - y0 < 0.05) send(quad, 0.9); // the ledge catches the light
      else if (quad.length === 3) send(quad, a);
      else if (a < 0.5) { send([quad[0]!, quad[1]!, quad[2]!], a); send([quad[0]!, quad[2]!, quad[3]!], c); }
      else { send([quad[0]!, quad[1]!, quad[3]!], a); send([quad[1]!, quad[2]!, quad[3]!], c); }
    }
  }
}

// --- level ground -----------------------------------------------------------------------------------------------------------
const SAND = linear(0xc99a70), WET = linear(0x8d6a50), SOIL = linear(0xa89b6c), GREEN = linear(0x7f8456), CLAY = linear(0xb06c48), CREAM = linear(0xd6b88c), CHALK = linear(0xe4cfaa), RUST = linear(0xb97a50);
/** Colour of the ground by height: wet and dry sand, the green shelf, ramps of red clay, the pale rim. */
export function soilTone(p: Point, cell: number): Point {
  const [x, y, z] = p, broad = noise(x * 0.24 + 5, 3, z * 0.24), fine = noise(x * 0.9, 7, z * 0.9);
  const bank = mix(SAND, WET, 0.55 * smooth(0.4, 0.75, broad)), shelf = mix(SOIL, GREEN, smooth(0.35, 0.7, 0.6 * broad + 0.4 * fine)), rim = mix(mix(CREAM, CHALK, smooth(0.35, 0.7, broad)), RUST, 0.6 * smooth(0.6, 0.85, fine));
  const c = y < SHELF_Y ? mix(mix(bank, CLAY, smooth(0.2, 1.6, y)), shelf, smooth(1.8, 3.5, y)) : mix(mix(shelf, CLAY, smooth(3.8, 5.2, y)), rim, smooth(5.8, 7.7, y));
  return scale(c, (0.9 + 0.2 * cell) * (0.92 + 0.16 * fine));
}
function ground(skin: Skin, face: PrimFace): void {
  skin.surface(face, { slot: 'floor', cell: [1.6, 1.6], levels: 2, tint: (p, cell) => onSlot('floor', soilTone(p, cell)), grit: true });
}

const TAU = 2 * Math.PI;
/** Boulder on its collider: split sides with a belly, and a broken cap on the flat top. */
function boulder(skin: Skin, p: Prim, y: number): void {
  if (p.kind !== 'prism') return;
  const pale = y > 7, green = y > 3, c0 = linear(pale ? 0xe2c79c : green ? 0xb05a3c : 0x9a7566), c1 = linear(pale ? 0xb98e62 : green ? 0x86402c : 0x665254), slot: RockSlot = pale ? 'floor' : 'wall';
  const send = (list: Point[], k: number): void => skin.emit(slot, [1, 1, 1], list, list.map((q) => onSlot(slot, mix(c1, c0, clamp(k + 0.4 * (hash(q[0] * 9, q[1] * 9, q[2] * 9) - 0.5))))), grain(list));
  const [low, top] = (p.a[0]![1] < p.b[0]![1] ? [p.a, p.b] : [p.b, p.a]).map((r) => r.map((q) => [...q] as Point)) as [Point[], Point[]];
  const c = scale(top.reduce((s, q) => add(s, q)), 1 / top.length), n = top.length, h = top[0]![1] - low[0]![1], ccw = (low[1]![0] - low[0]![0]) * (c[2] - low[0]![2]) - (low[1]![2] - low[0]![2]) * (c[0] - low[0]![0]) < 0;
  const face = (list: Point[], k: number): void => send(ccw ? list : list.slice().reverse(), k);
  const out = (q: Point, i: number, t: number): Point => { const w = unit([q[0] - c[0], 0, q[2] - c[2]]); return add(add(q, w, 0.085 * hash(i, t * 10, y)), [0, h, 0], 0.12 * (hash(i, t * 7, 3) - 0.5)); };
  // Two rings between foot and shoulder, then the cap: a smaller ring and a crest off the middle.
  const rings = [low, low.map((q, i) => out(mix(q, top[i]!, 0.32), i, 0.3)), low.map((q, i) => out(mix(q, top[i]!, 0.72), i, 0.7)), top.map((q, i) => add(mix(q, c, 0.1), [0, 1, 0], -0.05 + 0.1 * hash(i, 5, y))), top.map((q, i) => add(mix(q, c, 0.42 + 0.2 * hash(i, 9)), [0, 1, 0], 0.13 * h * (0.7 + 0.8 * hash(i, 11, y))))];
  const use = skin.fine ? rings : [rings[0]!, rings[2]!, rings[4]!];
  for (let r = 0; r + 1 < use.length; r++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = use[r]!, b = use[r + 1]!, k = 0.2 + 0.14 * r;
    if (hash(i, r, 21) < 0.5) { face([a[i]!, a[j]!, b[j]!], k + 0.3 * hash(i, r, 1)); face([a[i]!, b[j]!, b[i]!], k + 0.3 * hash(i, r, 2)); }
    else { face([a[i]!, a[j]!, b[i]!], k + 0.3 * hash(i, r, 1)); face([a[j]!, b[j]!, b[i]!], k + 0.3 * hash(i, r, 2)); }
  }
  const last = use[use.length - 1]!, hub = add(add(scale(last.reduce((s, q) => add(s, q)), 1 / n), [0, 1, 0], 0.05 * h), [0.1, 0, -0.08]);
  last.forEach((q, i) => face([q, last[(i + 1) % n]!, hub], 0.75 + 0.2 * hash(i, 31)));
}

/** Loose stone without a collider, for places nobody reaches and for the crest of the outer walls. */
export function stone(skin: Skin, at: Vec3T, r: number, h: number, color: Point, slot: RockSlot, sides = 5): void {
  const [x, y, z] = at, seed = Math.round(x * 31 + z * 17), ring = (k: number, up: number): Point[] => Array.from({ length: sides }, (_, i) => { const w = (i * TAU) / sides + hash(seed) * 6, q = r * k * (0.75 + 0.5 * hash(i, seed, k * 10)); return [x + q * Math.cos(w), y + up * (0.85 + 0.3 * hash(i, seed, 5)), z - q * Math.sin(w)]; });
  const low = ring(1, 0).map((p): Point => [p[0], y - 0.05, p[2]]), high = ring(0.66, h);
  const send = (list: Point[], k: number): void => skin.emit(slot, [1, 1, 1], list, list.map(() => scale(onSlot(slot, color), k)), grain(list));
  low.forEach((p, i) => { const j = (i + 1) % sides; send([p, low[j]!, high[j]!, high[i]!], 0.8 + 0.3 * hash(i, seed, 7)); });
  send(high, 1.05);
}

/** Dry grass and sage: a few blades that lean apart. */
export function tuft(skin: Skin, [x, y, z]: Vec3T, h: number): void {
  const n = skin.fine ? 6 : 3, seed = Math.round(x * 41 + z * 23), sage = hash(seed, 4) < 0.4;
  for (let i = 0; i < n; i++) {
    const w = (i * TAU) / n + hash(seed, i), c = Math.cos(w), s = Math.sin(w), k = h * (0.7 + 0.6 * hash(i, seed)), b = 0.16 * h, tint: Point = sage ? [0.62, 0.8, 0.55] : [1.5, 1.2, 0.62];
    const tip: Point = [x + c * k * 0.75, y + k, z - s * k * 0.75], l: Point = [x + c * 0.1 * h - s * b, y - 0.01, z - s * 0.1 * h - c * b], r: Point = [x + c * 0.1 * h + s * b, y - 0.01, z - s * 0.1 * h + c * b];
    for (const [t, q] of [[[l, r, tip], 1], [[r, l, tip], 0.85]] as const) skin.emit('hazard', tint, [...t], t.map((p) => scale(tint, q * (p === tip ? 1.25 : 0.6))));
  }
}
/** Pebbles and flat slabs lie about on level ground: at most 7 cm high, so nobody stumbles; and dry grass in the corners. */
function litter(skin: Skin, map: MapDef): void {
  const quiet = [...map.pickups.map((p) => p.pos), ...map.jumpPads.flatMap((p) => [p.pos, p.target])], n = skin.fine ? 700 : 220;
  for (let i = 0; i < n; i++) {
    const x = (hash(i, 1, 88) * 2 - 1) * 20.4, z = (hash(i, 2, 88) * 2 - 1) * 20.4, y = HEIGHTS.find((h) => skin.buried([x, h, z], [0, 1, 0], -0.02) && !skin.buried([x, h, z], [0, 1, 0], 0.03));
    const steel = PARTS.steel.some((p) => facesOf(p).some((f) => f.n[1] > 0.5 && Math.abs(f.pts[0]![1] - (y ?? 99)) < 0.1 && f.pts.every((q, k) => { const e = f.pts[(k + 1) % f.pts.length]!; return (e[2] - q[2]) * (x - q[0]) - (e[0] - q[0]) * (z - q[2]) > -0.3; })));
    if (y === undefined || steel || quiet.some((q) => Math.abs(q[1] - y) < 1 && Math.hypot(q[0] - x, q[2] - z) < 1.5)) continue;
    const r = 0.07 + 0.3 * hash(i, 3, 88) ** 3;
    if ([[r, 0], [-r, 0], [0, r], [0, -r]].some(([a, b]) => !skin.buried([x + 1.3 * a!, y, z + 1.3 * b!], [0, 1, 0], -0.02) || skin.buried([x + 1.6 * a!, y, z + 1.6 * b!], [0, 1, 0], 0.1))) continue;
    // Grass grows at the foot of the rock, where nobody walks.
    if (y > 0.5 && [[0.26, 0], [-0.26, 0], [0, 0.26], [0, -0.26]].some(([a, b]) => skin.buried([x + a!, y + 0.45, z + b!], [0, 1, 0], 0))) { tuft(skin, [x, y, z], 0.16 + 0.16 * hash(i, 6, 88)); continue; }
    if (i % 3) continue;
    stone(skin, [x, y, z], r, 0.03 + 0.035 * hash(i, 4, 88), scale(soilTone([x, y, z], 0.5), 0.62 + 0.5 * hash(i, 5, 88)), y > 3 ? 'floor' : 'wall');
  }
}

export function rock(skin: Skin, map: MapDef): void {
  litter(skin, map);
  const flat = map.jumpPads.map((p): P2 => [p.pos[0], Math.sign(p.pos[2]) * WALL]);
  const wall: CliffStyle = { depth: 0.09, flat, from: -1.15, tone: (p) => 0.62 + 0.38 * smooth(-0.9, -0.1, p[1]) };
  const faces = (prims: readonly Prim[], use: (p: Prim, f: PrimFace) => void): void => { for (const p of prims) if (p.visible !== false) for (const f of facesOf(p)) use(p, f); };
  const block = (_: Prim, f: PrimFace): void => {
    if (f.n[1] > 0.5) { if (f.pts.some((p) => p[1] > BANK_Y - 0.01)) ground(skin, f); return; }
    if (f.n[1] < -0.35) { if (f.pts.every((p) => p[1] > 0.5)) soffit(skin, f); return; }
    if ([0, 2].some((k) => f.pts.every((q) => Math.abs(q[k]!) > WALL - 0.01))) return; // behind the outer walls
    cliff(skin, f, wall);
  };
  for (const key of ['rim', 'neck', 'bank', 'shelf', 'ramps'] as const) faces(PARTS[key], block);
  faces(PARTS.arch, (p, f) => (f.n[1] > 0.5 ? ground(skin, f) : f.n[1] < -0.2 ? soffit(skin, f) : cliff(skin, f, { ...wall, width: 0.8 })));
  BOULDERS.forEach(([, , , y], i) => { for (const k of [i, i + BOULDERS.length]) boulder(skin, PARTS.boulders[k]!, y); });

  // Outer walls: the inner faces, and a broken crest on top.
  faces(PARTS.walls, (_, f) => {
    if (Math.abs(f.n[1]) > 0.5 || [0, 2].some((k) => f.pts.every((q) => Math.abs(q[k]!) > OUT - 0.01))) return;
    cliff(skin, f, wall);
  });
  for (const s of [1, -1]) for (const [x0, z0, x1, z1, h] of RAMPARTS) crest(skin, s, x0, z0, x1, z1, h);
}

/** Underside of the arch and of the cave roofs. */
function soffit(skin: Skin, f: PrimFace): void {
  skin.surface(f, { slot: 'wall', cell: [1.1, 1.1], levels: 0, tint: (p, cell) => onSlot('wall', scale(rockTone(bedAt(p[1] + 0.05), p, cell), 1.05)), grit: true });
}

/** Low blocks along the top of an outer wall; the lower the wall, the calmer. */
function crest(skin: Skin, s: number, x0: number, z0: number, x1: number, z1: number, h: number): void {
  const along = x1 - x0 > z1 - z0, a = along ? x0 : z0, b = along ? x1 : z1, n = Math.max(1, Math.round((b - a) / (skin.fine ? 1.3 : 2.6))), face = bedAt(h - 0.05), top = bedAt(h + 0.2);
  const at = (q: number, d: number, y: number): Point => { const e = (along ? z0 : x0) > 0 ? WALL : -WALL, w = e + Math.sign(e) * d, p: Point = along ? [q, y, w] : [w, y, q]; return [s * p[0], p[1], s * p[2]]; };
  const send = (list: Point[], bedOf: Bed, up: boolean): void => {
    const nn = cross(add(list[1]!, list[0]!, -1), add(list[2]!, list[0]!, -1)), mid = scale(list.reduce((v, p) => add(v, p)), 1 / list.length);
    const out = up ? nn[1] > 0 : dot(nn, [-mid[0], 0, -mid[2]]) > 0, l = out ? list : list.slice().reverse();
    skin.emit(bedOf.slot, [1, 1, 1], l, l.map((p) => onSlot(bedOf.slot, rockTone(bedOf, p, hash(p[0] * 5, p[1] * 5, p[2] * 5)))), grain(l));
  };
  for (let i = 0; i < n; i++) {
    const q0 = a + ((b - a) * i) / n, q1 = a + ((b - a) * (i + 1)) / n, up = 0.1 + 0.45 * hash(i, h * 10, a) ** 2;
    send([at(q0, 0, h), at(q1, 0, h), at(q1, 1.01, h), at(q0, 1.01, h)], face, true); // the ledge that collides
    send([at(q0, 1.01, h), at(q1, 1.01, h), at(q1, 1.08, h + up), at(q0, 1.08, h + up)], top, false);
    send([at(q0, 1.08, h + up), at(q1, 1.08, h + up), at(q1, 2.6, h - 0.9), at(q0, 2.6, h - 0.9)], top, true);
    for (const [q, e] of [[q0, 1], [q1, -1]] as const) { const t = [at(q, 1.01, h), at(q, 1.08, h + up), at(q, 1.7, h - 0.2)]; skin.emit(top.slot, [1, 1, 1], (e > 0) === (along ? s * ((z0 > 0 ? 1 : -1)) > 0 : s < 0 === x0 > 0) ? t : t.slice().reverse(), t.map((p) => onSlot(top.slot, rockTone(top, p, 0.4))), grain(t)); }
  }
}
