// The freighter of the LAST CARAVAN: scorched white plating over graphite frames, holds and decks, the spine over the break, the torn
// main engine in the eastern wall and the cockpit on the western rim. Lengths in bow coordinates; the stern is turned by 180 degrees.
import { BACK_Y, DECK_Y, ENGINE, HUB, HULL, PARTS, RIP, SPINE } from '../caravan';
import { add, facesOf, hash, mix, mul, noise, scale, smooth, type PrimFace, type Skin, type SurfaceStyle } from './caravanSkin';
import { band, cord, disc, graded, rope, sheet, signs, turned } from './caravanParts';
import { Frame, type Finish, type Point } from './steelwork';
import { spin } from './templeParts';

const H = HULL;
const DUST: Point = [1.02, 0.62, 0.4];
const SOOT: Point = [0.27, 0.25, 0.26];
/** Bow coordinates of a place on either half. */
const bow = (p: Point): Point => (p[0] > 0 ? [-p[0], p[1], -p[2]] : p);
/** 0 at the nose, 1 at the torn end. */
const burnt = (q: Point): number => smooth(-8.6, -3.4, q[0] + 3.2 * (noise(q[0] * 0.5, q[1] * 0.5, q[2] * 0.5) - 0.4));

function skinTint(p: Point, cell: number): Point {
  const q = bow(p), stern = p[0] > 0;
  let c: Point = cell < 0.1 ? [0.5, 0.49, 0.5] : cell > 0.93 ? [0.34, 0.62, 0.68] : scale([1.06, 1.04, 0.99], 0.86 + 0.22 * cell);
  if (stern && cell > 0.55 && cell < 0.75) c = [0.56, 0.54, 0.54];
  // Rain of rust and soot below the openings, sand blown against the foot.
  c = mix(c, [0.62, 0.36, 0.25], 0.55 * smooth(0.6, 0.8, noise(p[0] * 1.1, p[1] * 0.25, p[2] * 1.1)));
  c = mix(c, SOOT, 0.86 * burnt(q));
  return mix(c, DUST, 0.75 * smooth(1.5, 0.1, p[1]));
}
function innerTint(p: Point, cell: number): Point {
  const q = bow(p), k = 0.9 + 0.35 * cell;
  const c: Point = p[0] > 0 ? [1.02 * k, 0.98 * k, 1.12 * k] : [1.24 * k, 1.12 * k, 1 * k];
  return mix(mix(c, scale(SOOT, 1.6), 0.6 * burnt(q)), [1.5, 0.95, 0.66], 0.6 * smooth(0.7, 0, p[1]));
}
function deckTint(p: Point, cell: number): Point {
  const sand = smooth(0.52, 0.78, noise(p[0] * 0.5, 3, p[2] * 0.5));
  return mix(scale([1.35, 1.28, 1.22], 0.8 + 0.4 * cell), [2.3, 1.42, 0.92], 0.55 * sand);
}
function backTint(p: Point, cell: number): Point {
  const q = bow(p), sand = smooth(0.42, 0.72, noise(p[0] * 0.42, 7, p[2] * 0.42));
  const c: Point = cell < 0.14 ? [0.6, 0.58, 0.58] : scale([1.02, 0.99, 0.93], 0.86 + 0.2 * cell);
  return mix(mix(c, SOOT, 0.55 * burnt(q)), [1.02, 0.68, 0.44], 0.7 * sand);
}
const SKIN: SurfaceStyle = { slot: 'metal', cell: [1.3, 1.3], levels: 1, tint: skinTint };
const INNER: SurfaceStyle = { slot: 'dark', cell: [1.4, 1.4], levels: 1, tint: innerTint };
const DECK: SurfaceStyle = { slot: 'dark', cell: [1.4, 1.4], levels: 1, tint: deckTint };
const BACK: SurfaceStyle = { slot: 'metal', cell: [1.4, 1.4], levels: 1, tint: backTint };
const EDGE: SurfaceStyle = { slot: 'dark', cell: [2, 2], levels: 0, tint: (p) => mix([1.5, 1.4, 1.35], SOOT, 0.5 * burnt(bow(p))) };
const HOLD: SurfaceStyle = { slot: 'dark', cell: [1.2, 1.2], levels: 2, tint: deckTint, lift: 0.02 };

const middle = (f: PrimFace): Point => scale(f.pts.reduce((a, b) => add(a, b)), 1 / f.pts.length);

export function wreck(s: Skin): void {
  for (const p of PARTS.hull) for (const f of facesOf(p)) {
    const c = bow(middle(f)), n = middle(f)[0] > 0 ? ([-f.n[0], f.n[1], -f.n[2]] as Point) : f.n;
    const xs = f.pts.map((q) => bow(q)[0]), zs = f.pts.map((q) => q[2]), ys = f.pts.map((q) => q[1]);
    const long = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)), tall = Math.max(...ys) - Math.min(...ys);
    if (Math.max(...ys) < 0.02) continue;
    if (p.mat === 'dark') s.surface(f, f.n[1] > 0.5 ? DECK : f.n[1] < -0.5 ? INNER : Math.min(long, tall) < 0.5 ? EDGE : INNER);
    else if (n[1] > 0.8) s.surface(f, BACK);
    else if (Math.min(long, tall) < 0.45 || (Math.abs(n[0]) > 0.5 && c[0] > -14)) s.surface(f, EDGE);
    else if (n[1] < -0.3 || Math.abs(n[0]) > 0.5) s.surface(f, INNER);
    else s.surface(f, n[2] * (c[2] + 3.2) > 0 ? SKIN : INNER);
  }
  for (const p of PARTS.spine) for (const f of facesOf(p)) s.surface(f, f.n[1] > 0.7 ? { ...DECK, cell: [1.1, 1.1], tint: (q, c) => mul(backTint(q, c), [1.7, 1.6, 1.5]) } : p.mat === 'metal' ? { ...SKIN, levels: 0, tint: (q) => scale([0.7, 0.66, 0.64], 0.6 + 0.5 * noise(q[0] * 2, q[1] * 2, q[2] * 2)) } : EDGE);
  const w = new Frame(s.emit, [0, 0, 0], 0, s.fine);
  for (const k of [0, 2]) {
    const f = spin(w, k), stern = k === 2, sgn = stern ? -1 : 1;
    // Plates on the sand inside.
    const hold: Point[] = [[H.x0, 0, H.z0 + H.wall], [H.x0, 0, H.z1 - H.wall], [-4.1, 0, H.z1 - H.wall], [-3.3, 0, -1.9], [-4.4, 0, -3.3], [-3.5, 0, -5.4], [-4.3, 0, H.z0 + H.wall]];
    // Convex pieces: split at the notch.
    for (const part of [[0, 1, 2, 4], [2, 3, 4], [0, 4, 5, 6]]) s.surface({ n: [0, 1, 0], pts: part.map((i): Point => { const q = hold[i]!; return [q[0] * sgn, 0, q[2] * sgn]; }) }, HOLD);
    frames(f, stern);
    rips(f);
    inside(f, stern);
    nose(f, stern);
    markings(f, stern);
  }
  spineParts(w);
  engine(w);
  cockpit(spin(w, 2));
}

/** Rib on the outside or inside of a side wall: `out` +1 looks away from the hull. Height from y0 to y1. */
function strip(f: Frame, m: Finish, x: number, z: number, dir: number, y0: number, y1: number, w: number, d: number): void {
  const l = x - w / 2, r = x + w / 2, k = z + dir * d, turn = (p: Point[]): Point[] => (dir > 0 ? p : p.reverse());
  f.face(m, ...turn([[l, y0, k], [r, y0, k], [r, y1, k], [l, y1, k]]));
  f.face(m, ...turn([[r, y0, k], [r, y0, z], [r, y1, z], [r, y1, k]]));
  f.face(m, ...turn([[l, y0, z], [l, y0, k], [l, y1, k], [l, y1, z]]));
}
/** Bow of a frame from the shoulder to the back, `t` thick, on the outside of the sloping plates or free where they are gone. */
function haunch(f: Frame, m: Finish, x: number, side: number, w: number, lift: number, free: boolean): void {
  const [za, zb] = side > 0 ? [H.z1, H.r1] : [H.z0, H.r0], l = x - w / 2, r = x + w / 2;
  const ny = Math.abs(za - zb), nz = (BACK_Y - H.shoulder) * side, len = Math.hypot(ny, nz), a = (lift * ny) / len, b = (lift * nz) / len;
  const turn = (p: Point[]): Point[] => (side > 0 ? p : p.reverse());
  const lo = (x1: number, up: boolean): Point => [x1, H.shoulder + (up ? a : free ? -0.16 : 0), za + (up ? b : free ? -0.16 * side : 0)];
  const hi = (x1: number, up: boolean): Point => [x1, BACK_Y + (up ? 0.012 : free ? -0.36 : 0), zb];
  f.face(m, ...turn([lo(l, true), lo(r, true), hi(r, true), hi(l, true)]));
  f.face(m, ...turn([lo(r, true), lo(r, false), hi(r, false), hi(r, true)]));
  f.face(m, ...turn([lo(l, false), lo(l, true), hi(l, true), hi(l, false)]));
  if (free) f.face(m, ...turn([lo(r, false), lo(l, false), hi(l, false), hi(r, false)]));
}

const RIBS_S = [-11.45, -8.9, -6.4, -4.05] as const;
const RIBS_N = [-14.4, -9.2, -5.95, -4.05] as const;
function frames(f: Frame, stern: boolean): void {
  const m: Finish = stern ? 'graphite' : 'graphitePale';
  for (const x of RIBS_S) {
    strip(f, m, x, H.z1, 1, 0, H.shoulder, 0.24, 0.08);
    haunch(f, m, x, 1, 0.24, 0.07, false);
  }
  for (const x of RIBS_N) {
    strip(f, m, x, H.z0, -1, 0, H.shoulder, 0.24, 0.08);
    if (x > -9.3) haunch(f, m, x, -1, 0.24, 0.07, false);
  }
  // Where the plating is gone the bare frames arch on to the back.
  for (const x of [-14.35, -12.05]) haunch(f, 'graphite', x, -1, 0.2, 0.05, true);
  haunch(f, 'graphite', -14.35, 1, 0.2, 0.05, true);
  // Keels along the shoulder and the foot, broken at the openings.
  for (const [x0, x1] of [[-11.6, -3.6]] as const) {
    for (const [a, b] of [[x0, (x0 + x1) / 2], [(x0 + x1) / 2, x1]] as const) {
      f.face('graphite', [a, H.shoulder - 0.1, H.z1 + 0.05], [b, H.shoulder - 0.1, H.z1 + 0.05], [b, H.shoulder + 0.08, H.z1 + 0.05], [a, H.shoulder + 0.08, H.z1 + 0.05]);
      f.face('graphite', [b, H.shoulder - 0.1, H.z0 - 0.05], [a, H.shoulder - 0.1, H.z0 - 0.05], [a, H.shoulder + 0.08, H.z0 - 0.05], [b, H.shoulder + 0.08, H.z0 - 0.05]);
    }
  }
  if (!f.fine) return;
  // Portholes high in the hull; some still have light.
  for (const [i, x] of [-10.6, -9.75, -8.05, -7.25, -5.6].entries()) for (const s of signs) {
    if (s < 0 && x < -8.9) continue;
    const z = s > 0 ? H.z1 + 0.02 : H.z0 - 0.02;
    const ring = (r: number, d: number, m2: Finish): void => {
      const p = Array.from({ length: 6 }, (_, j): Point => [x + r * 1.25 * Math.cos((j * Math.PI) / 3), 4.62 + r * Math.sin((j * Math.PI) / 3), z + s * d]);
      f.face(m2, ...(s > 0 ? p : p.reverse()));
    };
    ring(0.27, 0, 'graphitePale');
    ring(0.2, 0.008, hash(i, s, stern ? 1 : 2) > 0.62 ? 'lanternDim' : 'tar');
  }
}

/** Torn metal along an edge: plates bent outwards. `out` is the direction they lean, `size` their length. */
function petals(f: Frame, a: Point, b: Point, grow: Point, out: Point, size: number, seed: number): void {
  const len = Math.hypot(...add(b, a, -1)), n = Math.max(1, Math.round(len / (f.fine ? 0.42 : 0.9)));
  for (let i = 0; i < n; i++) {
    const h = hash(i, seed), g = hash(i, seed, 2), p = mix(a, b, i / n), q = mix(a, b, (i + 1) / n);
    const tip = add(add(mix(p, q, 0.25 + 0.5 * g), grow, size * (0.35 + 0.65 * h)), out, size * (0.3 + 0.7 * g) * 0.8);
    const m: Finish = h > 0.7 ? 'hullWhite' : h > 0.3 ? 'hullSmoke' : 'rust';
    sheet(f, m, [p, q, tip], [0.9, 0.9, 1.3]);
  }
}
function rips(f: Frame): void {
  const N = H.z0, S = H.z1;
  petals(f, [RIP.n.x0 + 0.5, RIP.n.h, N], [RIP.n.x1 - 0.3, RIP.n.h, N], [0, 1, 0], [0, 0, -1], 0.42, 3);
  petals(f, [RIP.n.x0, 0.2, N], [RIP.n.x0 + 0.5, RIP.n.h, N], [-1, 0, 0], [0, 0, -0.1], 0.4, 5);
  petals(f, [RIP.n.x1 - 0.3, RIP.n.h, N], [RIP.n.x1, 0.2, N], [1, 0, 0], [0, 0, -0.1], 0.4, 7);
  petals(f, [RIP.s.x1, RIP.s.h, S], [RIP.s.x0, RIP.s.h, S], [0, 1, 0], [0, 0, 1], 0.42, 9);
  petals(f, [RIP.s.x1, 0.2, S], [RIP.s.x1, 3, S], [1, 0, 0], [0, 0, 0.1], 0.4, 11);
  petals(f, [RIP.s.x0, 3, S], [RIP.s.x0, 0.2, S], [-1, 0, 0], [0, 0, 0.1], 0.4, 13);
  petals(f, [H.x0, H.shoulder, S - 0.1], [RIP.s.x0, H.shoulder, S - 0.1], [0, 1, 0], [0, 0, 1], 0.5, 15);
  petals(f, [H.x0, H.shoulder, N + 0.1], [RIP.hatch.x0, H.shoulder, N + 0.1], [0, 1, 0], [0, 0, -1], 0.6, 17);
  // The break itself: long tongues of the hull reach over it, high above the heads.
  const x = H.x1 - 0.3;
  petals(f, [x - 0.1, H.shoulder + 0.3, N + 0.25], [x - 0.1, BACK_Y - 0.1, H.r0 - 0.05], [1, 0.1, 0], [0, 0.4, -0.5], 1.2, 19);
  petals(f, [x + 0.1, BACK_Y - 0.1, H.r1 + 0.05], [x + 0.1, H.shoulder + 0.3, S - 0.25], [1, 0.1, 0], [0, 0.4, 0.5], 1.2, 21);
  petals(f, [H.x1 + 0.1, DECK_Y - 0.16, H.z0 + 0.5], [H.x1 - 0.6, DECK_Y - 0.16, -4.4], [1, -0.1, 0], [0, -0.7, 0], 0.5, 23);
  petals(f, [H.x1 - 0.6, DECK_Y - 0.16, -4.4], [H.x1, DECK_Y - 0.16, H.well], [1, -0.1, 0], [0, -0.7, 0], 0.5, 25);
}

/** Holds and decks: frames, beams, cables, lamps; freight in the bow, the coils of the drive in the stern. */
function inside(f: Frame, stern: boolean): void {
  const N = H.z0 + H.wall, S = H.z1 - H.wall, m: Finish = stern ? 'graphitePale' : 'rust';
  for (const x of [-11.2, -9.15, -5.9, -4.6]) {
    strip(f, m, x, N, 1, 0.02, 3.7, 0.2, 0.09);
    if (x !== -11.2) strip(f, m, x, N, 1, DECK_Y, H.shoulder, 0.2, 0.09);
  }
  for (const x of [-11.35, -8.6, -6]) strip(f, m, x, S, -1, DECK_Y, H.shoulder, 0.2, 0.09);
  // Beams under the deck, and lamps between them.
  for (const x of [-10.9, -9.15, -7.4, -5.9, -4.6]) f.box(m, x, 3.62, (N + H.well) / 2, 0.2, 0.16, H.well - N, false);
  for (const x of [-10.9, -9.15, -7.4, -5.9, -4.6]) f.face(m, [x - 0.1, 3.54, N], [x + 0.1, 3.54, N], [x + 0.1, 3.54, H.well], [x - 0.1, 3.54, H.well]);
  for (const x of [-10, -5.25]) f.face('lantern', [x - 0.09, 3.68, -5.6], [x + 0.09, 3.68, -5.6], [x + 0.09, 3.68, -3.4], [x - 0.09, 3.68, -3.4]);
  // Cables along the ceiling.
  if (f.fine) for (const [z, r] of [[-6.3, 0.035], [-6.1, 0.025], [-2.5, 0.03]] as const) {
    for (const [a, b] of [[-14.2, -10.9], [-10.9, -7.4], [-7.4, -4.6]] as const) rope(f, 'tar', [a, 3.55, z], [b, 3.55, z], 0.12, r, 4);
  }
  // Edge of the well: a painted kerb on the deck, stripes for the way down.
  const n = f.fine ? 8 : 4;
  for (let i = 0; i < n; i++) {
    const a = H.bay + ((H.x1 - 0.4 - H.bay) * i) / n, b = H.bay + ((H.x1 - 0.4 - H.bay) * (i + 1)) / n;
    f.face(i % 2 ? 'saffron' : 'tar', [a, DECK_Y + 0.012, H.well], [b, DECK_Y + 0.012, H.well], [b, DECK_Y + 0.012, H.well - 0.16], [a, DECK_Y + 0.012, H.well - 0.16]);
  }
  // Under the back: frames that carry it, with a lamp each.
  for (const x of [-10.9, -8.2, -5.5]) {
    for (const s of signs) {
      const [za, zb] = s > 0 ? [S, H.r1] : [N, H.r0];
      if (s < 0 && x < -9) continue;
      const p: Point[] = [[x - 0.1, H.shoulder, za - s * 0.02], [x + 0.1, H.shoulder, za - s * 0.02], [x + 0.1, BACK_Y - 0.5, zb - s * 0.02], [x - 0.1, BACK_Y - 0.5, zb - s * 0.02]];
      f.face(m, ...(s > 0 ? p.reverse() : p));
    }
    f.box(m, x, BACK_Y - 0.43, (H.r0 + H.r1) / 2, 0.2, 0.16, H.r1 - H.r0, true);
    f.box('lantern', x, BACK_Y - 0.53, (H.r0 + H.r1) / 2, 0.12, 0.05, 1.5, true);
  }
  turned(f, -11.2, 0, -6.17, 90).box(stern ? 'graphitePale' : 'clay', 0, 0.75, 0.015, 1.1, 1.48, 0.03, false);
  if (stern) {
    // Drive block with violet cells, and coils on the wall.
    const g = turned(f, -12.3, 0, -5.6);
    g.box('graphitePale', 0, 0.75, 0.02, 2.24, 1.5, 0.04, false);
    for (const x of [-0.75, 0, 0.75]) { g.box('graphiteDeep', x, 0.78, 0.05, 0.54, 1.08, 0.02, false); g.box('ionGlow', x, 0.78, 0.065, 0.2, 0.86, 0.02, false); }
    f.face('hullSmoke', [-13.42, 1.51, -5.58], [-11.18, 1.51, -5.58], [-11.18, 1.51, -6.75], [-13.42, 1.51, -6.75]);
    for (const x of [-10.15, -5.25]) {
      const k = f.fine ? 14 : 8, at = (z: number): Frame => turned(f, 0, 0, z);
      band(at(N), 'graphitePale', x, 1.9, 0.05, 0.5, 0.86, k);
      band(at(N), 'ionGlow', x, 1.9, 0.056, 0.62, 0.7, k);
      disc(at(N), 'graphiteDeep', x, 1.9, 0.04, 0.5, k);
      disc(at(N), 'ionDim', x, 1.9, 0.05, 0.2, 6);
    }
    crateSkin(f, 'graphitePale', 'saffron');
  } else {
    // Freight: straps and lids on the stack, boxes on the deck wall.
    const g = turned(f, -12.3, 0, -5.6);
    for (const x of [-0.56, 0.56]) {
      g.box(x < 0 ? 'petrol' : 'clay', x, 0.75, 0.015, 1.04, 1.4, 0.03, false);
      for (const y of [0.35, 1.1]) g.box('hemp', x, y, 0.035, 1.05, 0.06, 0.02, false);
      f.face(x < 0 ? 'petrol' : 'clay', [-12.3 + x - 0.52, 1.51, -5.62], [-12.3 + x + 0.52, 1.51, -5.62], [-12.3 + x + 0.52, 1.51, -6.73], [-12.3 + x - 0.52, 1.51, -6.73]);
    }
    crateSkin(f, 'driftwood', 'hemp');
    // Cloth over the way out: a trader sleeps on the deck.
    for (const [i, x] of [-7.6, -6.9].entries()) sheet(f, i ? 'madder' : 'saffron', [[x, 3.66, N + 0.12], [x + 0.62, 3.66, N + 0.12], [x + 0.58, 2.3, N + 0.09], [x + 0.03, 2.42, N + 0.09]]);
  }
}
/** The crate beside the foot of the ramp. */
function crateSkin(f: Frame, m: Finish, strap: Finish): void {
  const x = -6.325, z = H.well - 0.475, g = turned(f, x, 0, z);
  for (const s of signs) {
    const h = turned(g, 0, 0, 0, s > 0 ? 0 : 180);
    h.box(m, 0, 0.55, 0.485, 2.15, 1.1, 0.02, false);
    for (const a of [-0.7, 0.7]) h.box(strap, a, 0.55, 0.5, 0.09, 1.1, 0.01, false);
  }
  for (const a of [90, 270]) turned(g, 0, 0, 0, a).box(m, 0, 0.55, 1.075, 0.97, 1.1, 0.02, false);
  g.face(m, [-1.08, 1.11, 0.48], [1.08, 1.11, 0.48], [1.08, 1.11, -0.48], [-1.08, 1.11, -0.48]);
  for (const a of [-0.7, 0.7]) g.face(strap, [a - 0.045, 1.115, 0.48], [a + 0.045, 1.115, 0.48], [a + 0.045, 1.115, -0.48], [a - 0.045, 1.115, -0.48]);
}

/** Nose: skirts below the slope, frames down to the bulkhead, runners that show the way up. */
function nose(f: Frame, stern: boolean): void {
  const y = (x: number): number => 4.5 + ((x - H.nose) * (BACK_Y - 4.5)) / (H.flat - H.nose);
  for (const s of signs) {
    const z = s > 0 ? H.r1 : H.r0, xs = f.fine ? [-16.9, -15.7, -14.5, -13.2, H.flat] : [-16.9, -14.5, H.flat];
    for (let i = 0; i + 1 < xs.length; i++) {
      const a = xs[i]!, b = xs[i + 1]!, k = 0.72 + 0.4 * hash(i, s, stern ? 4 : 5), da = i === 0 ? 0.42 : 0.42 + 0.5 * hash(i, s), db = 0.42 + 0.5 * hash(i + 1, s);
      const p: Point[] = [[a, y(a) - da, z + s * 0.16], [b, y(b) - db, z + s * 0.16], [b, y(b), z + s * 0.012], [a, y(a), z + s * 0.012]];
      sheet(f, i % 3 === 1 ? 'hullSmoke' : 'hullWhite', s > 0 ? p : p.reverse(), [k * 0.8, k * 0.8, k, k]);
    }
    // Runners along the edge of the slope.
    const e = z - s * 0.12, p: Point[] = [[H.nose + 0.1, y(H.nose + 0.1) + 0.014, e + 0.05], [H.flat, BACK_Y + 0.014, e + 0.05], [H.flat, BACK_Y + 0.014, e - 0.05], [H.nose + 0.1, y(H.nose + 0.1) + 0.014, e - 0.05]];
    f.face(stern ? 'saffron' : 'petrolPale', ...p);
  }
  // Treads.
  const n = f.fine ? 11 : 5;
  for (let i = 0; i < n; i++) {
    const a = H.nose + 0.45 + (i * (H.flat - H.nose - 0.6)) / n, b = a + 0.13;
    f.face('graphitePale', [a, y(a) + 0.016, H.r1 - 0.4], [b, y(b) + 0.016, H.r1 - 0.4], [b, y(b) + 0.016, H.r0 + 0.4], [a, y(a) + 0.016, H.r0 + 0.4]);
  }
}

/** Livery, serial numbers and stencils. */
function markings(f: Frame, stern: boolean): void {
  const S = turned(f, 0, 0, H.z1), N = turned(f, 0, 0, H.z0, 180), band1: Finish = stern ? 'madder' : 'petrol';
  // A stripe along the hull that burns out towards the break.
  for (const [g, x0, x1] of [[S, -11.3, -6.6], [N, 6.2, 5.0]] as const) {
    if (x1 < x0) continue;
    const n = f.fine ? 4 : 2;
    for (let i = 0; i < n; i++) {
      const a = x0 + ((x1 - x0) * i) / n, b = x0 + ((x1 - x0) * (i + 1)) / n, k = (x: number): number => 1 - 0.7 * smooth(-8.6, -6.2, x);
      graded(g, band1, [[a, 3.3, 0.012], [b, 3.3, 0.012], [b, 3.72, 0.012], [a, 3.72, 0.012]], [k(a), k(b), k(b), k(a)]);
      graded(g, 'bone', [[a, 3.16, 0.012], [b, 3.16, 0.012], [b, 3.23, 0.012], [a, 3.23, 0.012]], [k(a), k(b), k(b), k(a)]);
    }
  }
  // Number of the hull on a painted field, burnt at one corner.
  for (const [g, x, y] of [[S, -10.2, 1.95], [N, 11.7, 1.75]] as const) {
    graded(g, band1, [[x - 0.95, y - 0.95, 0.01], [x + 0.6, y - 0.95, 0.01], [x + 0.95, y - 0.6, 0.01], [x + 0.95, y + 0.95, 0.01], [x - 0.95, y + 0.95, 0.01]], [0.6, 0.6, 0.6, 1, 1]);
    g.number(stern ? '52' : '07', x, y, 0.016, 1.3, 'bone');
  }
  if (f.fine) S.number('4417', -7.65, 3.5, 0.016, 0.3, 'bone');
}

function spineParts(f: Frame): void {
  const g = turned(f, 0, BACK_Y, 0, SPINE.yaw), n = f.fine ? 16 : 8;
  // Rings under the hub: the broken docking collar.
  f.lathe('y', [0, BACK_Y - 0.9, 0], n, [[0, HUB - 0.5, 'graphite'], [0.2, HUB - 0.2, 'graphitePale'], [0.54, HUB - 0.2]]);
  f.lathe('y', [0, BACK_Y - 0.9, 0], n, [[0.02, HUB - 0.7, 'ionDim'], [0, HUB - 0.5]]);
  // Painted ring around the prize, and edges that show where the way ends.
  const flat = (r0: number, r1: number, m: Finish, y: number): void => {
    for (let i = 0; i < n; i++) {
      const a = (i * 2 * Math.PI) / n, b = ((i + 1) * 2 * Math.PI) / n;
      f.face(m, [r1 * Math.sin(a), y, r1 * Math.cos(a)], [r1 * Math.sin(b), y, r1 * Math.cos(b)], [r0 * Math.sin(b), y, r0 * Math.cos(b)], [r0 * Math.sin(a), y, r0 * Math.cos(a)]);
    }
  };
  flat(1.05, 1.18, 'saffron', BACK_Y + 0.013);
  for (const s of signs) for (const t of signs) {
    const x0 = 2, x1 = SPINE.half[0] - 0.4, z = s * (SPINE.half[1] - 0.08);
    g.face('saffron', [Math.min(t * x0, t * x1), 0.013, z + 0.04], [Math.max(t * x0, t * x1), 0.013, z + 0.04], [Math.max(t * x0, t * x1), 0.013, z - 0.04], [Math.min(t * x0, t * x1), 0.013, z - 0.04]);
  }
  for (const t of signs) {
    // Longerons, broken cross bars, cables down into the break.
    for (const s of signs) cord(g, 'graphitePale', [t * 1.6, -0.62, s * 1.1], [t * 4.9, -0.62, s * 1.1], 0.09, 4);
    for (const x of f.fine ? [2.1, 2.9, 3.7, 4.5] : [2.5, 4]) cord(g, 'graphite', [t * x, -0.62, -1.15], [t * (x - 0.35), -0.62, 1.15], 0.05, 3);
    for (const [x, z, l] of [[2.4, -1.2, 1.5], [3.4, 1.25, 1.9], [1.2, 1.3, 1.1]] as const) rope(g, 'tar', [t * x, -0.4, z], [t * (x + 0.3), -0.4 - l, z * 1.05], 0.05, 0.028, 2);
  }
}

/** The torn main engine: bell with split petals, turbine vanes, pulsing core. It hangs over the ledge and looks west. */
function engine(w: Frame): void {
  const { x, y, z, r } = ENGINE, n = w.fine ? 24 : 12, X = x + 0.35, D = 0.9;
  // Profile along x, from the throat over the lip and back outside; the mouth faces -x. The rock starts behind the throat.
  w.lathe('x', [X, y, z], n, [[D, r - 1.3, 'graphite'], [0.62, r - 1.1, 'graphitePale'], [0.16, r - 0.4, 'graphite'], [0, r - 0.12, 'graphitePale'], [0.2, r, 'hullWhite'], [0.9, r - 0.15, 'hullSmoke'], [2.6, r - 0.25]]);
  // Core: hot centre, violet plasma, dark ring.
  const g = new Frame((m, t, p, v, uv) => w.emit(m, t, p.map(([a, b, c]) => w.at(X + D - c, y + b, z + a)), v, uv), [0, 0, 0], 0, w.fine);
  const N = w.fine ? 24 : 12;
  for (let i = 0; i < N; i++) {
    const a = (i * 2 * Math.PI) / N, b = ((i + 1) * 2 * Math.PI) / N, p = (k: number, t: number, c = 0): Point => [k * Math.cos(t), k * Math.sin(t), c];
    graded(g, 'ionGlow', [p(0, a, 0.35), p(0.9, a, 0.2), p(0.9, b, 0.2)], [[2.3, 2.2, 1.6], [1.6, 1.5, 1.25], [1.6, 1.5, 1.25]]);
    graded(g, 'ionGlow', [p(0.9, a, 0.2), p(1.7, a, 0.05), p(1.7, b, 0.05), p(0.9, b, 0.2)], [[1.6, 1.5, 1.25], [0.75, 0.7, 0.9], [0.75, 0.7, 0.9], [1.6, 1.5, 1.25]]);
    graded(g, 'ionGlow', [p(1.7, a, 0.05), p(2.42, a), p(2.42, b), p(1.7, b, 0.05)], [0.8, 0.3, 0.3, 0.8]);
  }
  const vanes = w.fine ? 11 : 6;
  for (let i = 0; i < vanes; i++) {
    if (i === 2 || i === 7) continue; // burnt away
    const a = (i * 2 * Math.PI) / vanes + 0.2, p = (k: number, t: number, c: number): Point => [k * Math.cos(t), k * Math.sin(t), c];
    sheet(g, 'graphite', [p(0.75, a, 0.42), p(2.5, a + 0.1, 0.42), p(2.5, a + 0.24, 0.62), p(0.75, a + 0.34, 0.62)], [0.7, 1.2, 1.2, 0.7]);
  }
  for (const t of [0.7, 2.3]) band(g, 'graphitePale', 0, 0, 0.66, t, t + 0.12, N);
  // Petals of the shroud: split lengthways, bent open, two of them missing.
  const count = 9;
  for (let i = 0; i < count; i++) {
    if (i === 4 || i === 6) continue;
    const a = ((i + 0.08) * 2 * Math.PI) / count, b = ((i + 0.9) * 2 * Math.PI) / count, open = 0.25 + 0.75 * hash(i, 31), l = 0.7 + 0.8 * hash(i, 37);
    const p = (t: number, k: number, c: number): Point => [k * Math.cos(t), k * Math.sin(t), c];
    const m: Finish = i % 3 === 0 ? 'hullSmoke' : 'hullWhite', c0 = D;
    sheet(g, m, [p(a, r + 0.02, c0 - 0.2), p(b, r + 0.02, c0 - 0.2), p(b, r + open * 0.5, c0 + l * 0.55), p(a, r + open * 0.4, c0 + l * 0.6)]);
    sheet(g, m, [p(a, r + open * 0.4, c0 + l * 0.6), p(b, r + open * 0.5, c0 + l * 0.55), p(b - 0.12, r + open, c0 + l), p(a + 0.2, r + open * 0.8, c0 + l * 0.9)], [0.7, 0.7, 0.4, 0.4]);
  }
  // The crater: slabs of the cliff, pushed up and outwards by the impact.
  const slabs = w.fine ? 15 : 8;
  for (let i = 0; i < slabs; i++) {
    const a = ((i + 0.5 * hash(i, 41)) * 2 * Math.PI) / slabs, wide = 0.2 + 0.14 * hash(i, 42), out = 1.7 + 1.2 * hash(i, 43), up = 0.5 + 0.7 * hash(i, 44);
    if (y + (r + out) * Math.sin(a) < 7.6) continue; // above the heads on the ledge
    const p = (t: number, k: number, c: number): Point => [k * Math.cos(t), k * Math.sin(t), c], back = -1.5;
    const A = p(a - wide * 0.8, r - 0.05, up), B = p(a + wide * 0.7, r - 0.05, up * 0.8), C = p(a + wide * 0.5, r + out, back), E = p(a - wide * 0.6, r + out * 0.9, back);
    const lit: Point = [0.86, 1.05, 1.25], dark: Point = [0.42, 0.46, 0.55];
    g.emit('wall', dark, [E, C, B, A], [dark, dark, lit, lit]);
    for (const [q, s] of [[E, A], [B, C]] as const) g.emit('wall', dark, [q, s, [s[0], s[1], back], [q[0], q[1], back]], [lit, dark, dark, dark]);
    g.emit('wall', dark, [A, B, [B[0], B[1], back], [A[0], A[1], back]], [lit, lit, dark, dark]);
  }
  // Struts into the rock, feed lines.
  for (const [a, k] of [[0.9, 1], [2.2, 1.1], [4, 0.9], [5.4, 1]] as const) cord(g, 'graphitePale', [(r - 0.1) * Math.cos(a), (r - 0.1) * Math.sin(a), 0.6], [(r + 1.7 * k) * Math.cos(a), (r + 1.7 * k) * Math.sin(a), -0.9], 0.16, w.fine ? 6 : 4);
}

/** Cockpit of the bow, thrown onto the western rim: a faceted wedge with a split canopy, the outline against the sun. */
function cockpit(f: Frame): void {
  // Local frame of the turned half: +x points west (out of the canyon), the cabin leans back and to one side.
  const g = turned(f, 24.7, -1.2, 3.4, 14), at = (x: number, y: number, z: number): Point => [x + (y - 9) * 0.22, y + x * 0.12, z];
  const A = [at(-2.3, 7.2, -2.2), at(-2.3, 7.2, 2.2), at(2.8, 7.0, 2.6), at(2.8, 7.0, -2.6)];
  const B = [at(-2.6, 9.4, -2.5), at(-2.6, 9.4, 2.5), at(2.8, 9.8, 2.9), at(2.8, 9.8, -2.9)];
  const C = [at(-1.3, 12, -1.3), at(-1.3, 12, 1.3), at(2.8, 12.7, 1.7), at(2.8, 12.7, -1.7)];
  const quad = (m: Finish, a: Point, b: Point, c: Point, d: Point, k: number): void => graded(g, m, [a, b, c, d], [k * 0.8, k * 0.8, k, k]);
  for (const [i, m, k] of [[0, 'hullSmoke', 1], [1, 'hullWhite', 0.8], [3, 'hullWhite', 0.8]] as const) quad(m, A[i]!, A[(i + 1) % 4]!, B[(i + 1) % 4]!, B[i]!, k);
  for (const [i, m, k] of [[0, 'graphite', 1], [1, 'hullWhite', 1], [3, 'hullWhite', 1]] as const) quad(m, B[i]!, B[(i + 1) % 4]!, C[(i + 1) % 4]!, C[i]!, k);
  g.face('hullPale', C[0]!, C[1]!, C[2]!, C[3]!);
  // Canopy: three panes that catch the last light, dark frames between them.
  const pane = (u0: number, u1: number, v0: number, v1: number, m: Finish): void => {
    const p = (u: number, v: number): Point => add(mix(mix(B[0]!, B[1]!, u), mix(C[0]!, C[1]!, u), v), [-0.03, 0.01, 0]);
    g.face(m, p(u0, v0), p(u1, v0), p(u1, v1), p(u0, v1));
  };
  pane(0.05, 0.33, 0.12, 0.86, 'lanternDim');
  pane(0.37, 0.63, 0.12, 0.86, 'lantern');
  pane(0.67, 0.95, 0.12, 0.5, 'lanternDim');
  // Antennas and a broken wing.
  cord(g, 'graphitePale', at(0.4, 12.2, -0.9), at(0.1, 15.6, -1.2), 0.06, 4);
  cord(g, 'graphitePale', at(0.9, 12.2, 0.9), at(1.4, 14.6, 1.3), 0.05, 4);
  sheet(g, 'hullWhite', [at(0, 8.6, 2.6), at(2.6, 8.6, 2.8), at(2.9, 10.4, 6.6), at(1.7, 10.4, 6.8)]);
  sheet(g, 'hullSmoke', [at(0, 8.6, -2.6), at(1.9, 9.6, -4.4), at(2.5, 9.2, -4.6), at(2.6, 8.6, -2.8)]);
}
