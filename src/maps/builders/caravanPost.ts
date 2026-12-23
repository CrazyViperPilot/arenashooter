// The trading post in the wreck of the LAST CARAVAN: rope bridges, containers, tents, stalls, the lantern tower of the market, the
// water tower with its wind wheel, banners, and what the traders left lying about.
import { BRIDGES, CONTAINERS, LEDGE_Y, PARTS, STALLS, TENTS, TOWER } from '../caravan';
import type { MapDef } from '../MapDef';
import { add, facesOf, hash, mix, scale, type Skin, type SurfaceStyle } from './caravanSkin';
import { banner, cord, crate, disc, emblem, enginePad, graded, landing, pedestal, sheet, signs, slack, turned } from './caravanParts';
import { Frame, type Finish, type Point } from './steelwork';
import { spin } from './templeParts';

const T = TOWER;

export function tradingPost(s: Skin, map: MapDef): void {
  const w = new Frame(s.emit, [0, 0, 0], 0, s.fine);
  bridges(s, w);
  for (const k of [0, 2]) {
    const f = spin(w, k), market = k === 0;
    CONTAINERS.forEach(([x, z, yaw], i) => container(turned(f, x, 0, z, yaw), i + (market ? 0 : 3)));
    TENTS.forEach(([x, z, yaw]) => tent(turned(f, x, 0, z, yaw), market ? ['madder', 'canvas'] : ['petrol', 'canvas']));
    STALLS.forEach(([x, z, yaw], i) => stall(turned(f, x, 0, z, yaw), i + (market ? 0 : 2)));
    if (market) lanternTower(f); else waterTower(f);
    walls(f, market);
    litter(f, market);
  }
  for (const { kind, pos } of map.pickups) if (kind !== 'armorShard') pedestal(turned(w, ...pos)); // shards lie on slopes
  for (const p of map.jumpPads) {
    const [x, y, z] = p.pos, [tx, ty, tz] = p.target, yaw = Math.atan2(tx - x, tz - z);
    enginePad(turned(w, x, y, z), p.radius, yaw);
    landing(turned(w, tx, ty, tz), yaw);
  }
}

// --- rope bridges -----------------------------------------------------------------------------------------------------------
const plankTint = (p: Point, cell: number): Point => scale([1.25, 1.16, 1.05], 0.62 + 0.62 * cell + 0.05 * Math.sin(p[0] * 9 + p[2] * 7));
function bridges(s: Skin, w: Frame): void {
  for (const p of PARTS.bridges) {
    if (p.visible === false) continue;
    // Boards across the way: cells as narrow as a board, one tone each.
    const [a, b] = [p.kind === 'prism' ? p.a : [], p.kind === 'prism' ? p.b : []], along = Math.abs((a[0]?.[0] ?? 0) - (b[0]?.[0] ?? 0)) > 1 ? 'z' : 'x';
    for (const f of facesOf(p)) {
      const top = f.n[1] > 0.7, under = f.n[1] < -0.7;
      if (top) planks(s, f.pts, along);
      else s.surface(f, { slot: 'grate', cell: [2.8, 2.8], levels: 0, tint: (q, c) => scale(plankTint(q, c), under ? 0.5 : 0.7) } satisfies SurfaceStyle);
    }
  }
  for (const k of [0, 2]) {
    const f = spin(w, k);
    for (const b of Object.values(BRIDGES)) {
      const at = (run: number, y: number, side: number): Point => (b.axis === 'x' ? [run, y, b.c + side] : [b.c + side, y, run]);
      const first = b.at[0]!, last = b.at.at(-1)!, deck = (run: number): number => {
        const i = Math.max(0, b.at.findIndex((q, n) => n > 0 && run <= q[0] + 1e-6) - 1), p = b.at[i]!, q = b.at[i + 1]!;
        return p[1] + ((q[1] - p[1]) * (run - p[0])) / (q[0] - p[0]);
      };
      const n = f.fine ? Math.round((last[0] - first[0]) / 1.05) : Math.round((last[0] - first[0]) / 2.1);
      for (const side of signs) {
        const c = side * (b.half - 0.05);
        const hand = Array.from({ length: n + 1 }, (_, i): Point => { const r = first[0] + ((last[0] - first[0]) * i) / n, t = i / n; return at(r, deck(r) + 1.12 - 0.34 * 4 * t * (1 - t) * 0.6, c); });
        for (let i = 0; i < n; i++) {
          cord(f, 'hemp', hand[i]!, hand[i + 1]!, 0.034, f.fine ? 4 : 3);
          if (i > 0) { const r = first[0] + ((last[0] - first[0]) * i) / n; cord(f, 'hemp', at(r, deck(r) - 0.06, c), hand[i]!, 0.017, 3); }
          if (f.fine) { const r = first[0] + ((last[0] - first[0]) * i) / n, r1 = first[0] + ((last[0] - first[0]) * (i + 1)) / n; cord(f, 'hemp', at(r, deck(r) + 0.42, c), at(r1, deck(r1) + 0.42, c), 0.014, 3); }
        }
        for (const [r, y] of [first, last]) {
          if (b === BRIDGES.wreck && r === last[0]) continue; // tied to the frames of the hatch
          const post = at(r, y, c + side * 0.02);
          cord(f, 'driftwoodDeep', add(post, [0, -0.1, 0]), add(post, [0, 1.34, 0]), 0.075, f.fine ? 6 : 4);
          if (f.fine) cord(f, 'hemp', add(post, [0, 1.02, 0]), add(post, [0, 1.17, 0]), 0.095, 6);
        }
      }
    }
  }
}
/** Uneven boards on a sloping quad. */
function planks(s: Skin, pts: Point[], along: 'x' | 'z'): void {
  const k = along === 'x' ? 0 : 2, lo = pts.reduce((m, p) => Math.min(m, p[k]!), 99), hi = pts.reduce((m, p) => Math.max(m, p[k]!), -99);
  const a = pts.filter((p) => p[k]! < lo + 0.01), b = pts.filter((p) => p[k]! > hi - 0.01), n = Math.max(1, Math.round((hi - lo) / (s.fine ? 0.4 : 1.2)));
  a.sort((p, q) => p[2 - k]! - q[2 - k]!);
  b.sort((p, q) => p[2 - k]! - q[2 - k]!);
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n - (s.fine ? 0.03 / (hi - lo) : 0), q: Point[] = [mix(a[0]!, b[0]!, t0), mix(a[1]!, b[1]!, t0), mix(a[1]!, b[1]!, t1), mix(a[0]!, b[0]!, t1)];
    const c = plankTint(q[0]!, hash(i, lo * 7, q[0]![k === 0 ? 2 : 0]! * 3)), list = along === 'x' ? q : q.slice().reverse();
    s.emit('grate', c, list);
  }
  if (s.fine) { const q = [a[0]!, a[1]!, b[1]!, b[0]!].map((p): Point => add(p, [0, -0.02, 0])); s.emit('grate', [0.2, 0.18, 0.17], along === 'x' ? q : q.reverse()); }
}

// --- freight ------------------------------------------------------------------------------------------------------------------
const COATS: readonly (readonly [Finish, Finish])[] = [['petrol', 'bone'], ['clay', 'bone'], ['saffron', 'tar'], ['madder', 'bone'], ['petrol', 'saffron'], ['canvasDeep', 'tar']];
/** Container 3.1 x 2.2 x 1.5 m: ribbed sides between corner posts, doors with bars at one end. */
function container(f: Frame, i: number): void {
  const [coat, mark] = COATS[i % COATS.length]!, X = 1.55, Z = 0.75, Y = 2.2;
  for (const s of signs) {
    const g = turned(f, 0, 0, 0, s > 0 ? 0 : 180), n = f.fine ? 7 : 1;
    // Trapezoid ribs, 5 cm in front of the collider: nothing may lie inside it, the bake would turn it black.
    for (let j = 0; j < n; j++) {
      const a = -X + 0.14 + ((2 * X - 0.28) * j) / n, w = (2 * X - 0.28) / n, z = Z + 0.055, d = Z + 0.004, x = [a, a + w * 0.18, a + w * 0.5, a + w * 0.68, a + w];
      const wall = (x0: number, z0: number, x1: number, z1: number, k: number): void => graded(g, coat, [[x0, 0.16, z0], [x1, 0.16, z1], [x1, Y - 0.12, z1], [x0, Y - 0.12, z0]], [0.7 * k, 0.7 * k, k, k]);
      if (n === 1) { wall(-X + 0.14, z, X - 0.14, z, 1); continue; }
      wall(x[0]!, d, x[1]!, z, 0.86); wall(x[1]!, z, x[2]!, z, 1.06); wall(x[2]!, z, x[3]!, d, 0.8); wall(x[3]!, d, x[4]!, d, 0.92);
    }
    g.box('graphite', 0, 0.08, Z + 0.03, 2 * X - 0.24, 0.16, 0.08, false);
    g.box('graphite', 0, Y - 0.06, Z + 0.03, 2 * X - 0.24, 0.12, 0.08, false);
    for (const t of signs) g.box('graphitePale', t * (X - 0.03), Y / 2, Z + 0.005, 0.16, Y, 0.14, false);
    // Ends.
    const e = turned(f, 0, 0, 0, s > 0 ? 90 : 270);
    graded(e, coat, [[-Z + 0.13, 0, X + 0.005], [Z - 0.13, 0, X + 0.005], [Z - 0.13, Y, X + 0.005], [-Z + 0.13, Y, X + 0.005]], [0.66, 0.66, 1, 1]);
    e.box('graphite', 0, 0.07, X + 0.02, 2 * Z - 0.28, 0.14, 0.05, false);
    e.box('graphite', 0, Y - 0.06, X + 0.02, 2 * Z - 0.28, 0.12, 0.05, false);
    for (const t of signs) e.box('graphitePale', t * (Z - 0.07), Y / 2, X + 0.02, 0.13, Y, 0.06, false);
    if (f.fine && s > 0) for (const x of [-0.42, -0.14, 0.14, 0.42]) e.box('hullPale', x, Y / 2, X + 0.03, 0.035, Y - 0.24, 0.03, false);
    g.box(mark === 'tar' ? 'bone' : 'tar', 0.55, 1.62, Z + 0.06, 1.06, 0.42, 0.012, false);
    g.number(String(1204 + i * 377), 0.55, 1.62, Z + 0.068, 0.3, mark);
  }
  f.face('graphite', [-X, Y, Z], [X, Y, Z], [X, Y, -Z], [-X, Y, -Z]);
  // A tarpaulin over one end, flat enough to be no step.
  sheet(f, 'canvas', [[-X - 0.02, Y + 0.02, Z + 0.03], [-0.1, Y + 0.02, Z + 0.03], [0.15, Y + 0.02, -Z - 0.03], [-X - 0.02, Y + 0.02, -Z - 0.03]]);
  sheet(f, 'canvas', [[-X - 0.02, Y - 0.5, Z + 0.05], [-0.8, Y - 0.66, Z + 0.05], [-0.1, Y + 0.02, Z + 0.03], [-X - 0.02, Y + 0.02, Z + 0.03]], [0.7, 0.7, 1, 1]);
}

/** Ridge tent on the collision prism: striped cloth, seams, open flap. */
function tent(f: Frame, [a, b]: readonly [Finish, Finish]): void {
  const n = f.fine ? 7 : 3, X = 1.4;
  for (const s of signs) {
    const g = turned(f, 0, 0, 0, s > 0 ? 0 : 180);
    for (let i = 0; i < n; i++) {
      const x0 = -X + (2 * X * i) / n, x1 = -X + (2 * X * (i + 1)) / n, belly = f.fine ? 0.04 : 0;
      const p = (x: number, t: number): Point => [x, 2.15 * t, 1.27 + (0.24 - 1.27) * t + belly * 4 * t * (1 - t) + 0.01];
      for (const [t0, t1] of f.fine ? [[0, 0.5], [0.5, 1]] as const : [[0, 1]] as const)
        graded(g, i % 2 ? b : a, [p(x0, t0), p(x1, t0), p(x1, t1), p(x0, t1)], [0.72 + 0.35 * t0, 0.72 + 0.35 * t0, 0.72 + 0.35 * t1, 0.72 + 0.35 * t1]);
    }
    // Gable with a flap; the dark inside is painted, nobody can enter.
    const e = turned(f, 0, 0, 0, s > 0 ? 90 : 270);
    e.face(b, [-1.25, 0, X + 0.005], [1.25, 0, X + 0.005], [0.22, 2.15, X + 0.005], [-0.22, 2.15, X + 0.005]);
    e.face('tar', [-0.5, 0, X + 0.02], [0.34, 0, X + 0.02], [0.08, 1.7, X + 0.02], [-0.02, 1.7, X + 0.02]);
    graded(e, a, [[0.34, 0, X + 0.03], [0.74, 0.04, X + 0.09], [0.3, 1.3, X + 0.05], [0.08, 1.7, X + 0.03]], [0.8, 0.9, 1.1, 1]);
    cord(e, 'driftwood', [0, 2.05, X], [0, 2.5, X + 0.02], 0.035, 4);
    if (f.fine) for (const t of signs) cord(g, 'hemp', [t * (X - 0.05), 1.95, 0.3], [t * (X + 0.28), 0.02, 1.55], 0.012, 3);
  }
  f.face(a, [-X, 2.165, 0.24], [X, 2.165, 0.24], [X, 2.165, -0.24], [-X, 2.165, -0.24]);
}

const AWNINGS: readonly (readonly [Finish, Finish])[] = [['saffron', 'canvas'], ['madder', 'bone'], ['petrol', 'canvas'], ['canvas', 'clay']];
/** Stall: counter 2.2 x 0.8 m, awning at 2.7 m on four thin poles, goods and a lamp. */
function stall(f: Frame, i: number): void {
  const [a, b] = AWNINGS[i % AWNINGS.length]!, n = f.fine ? 6 : 3;
  crate(f, 'driftwoodDeep', 0, 0, 0, 2.2, 0.9, 0.8);
  f.box('driftwood', 0, 0.93, 0, 2.26, 0.06, 0.88, true);
  for (const s of signs) {
    const g = turned(f, 0, 0, 0, s > 0 ? 0 : 180);
    // Cloth over the counter, scalloped awning.
    graded(g, s > 0 ? a : b, [[-0.8, 0.2, 0.42], [0.5, 0.26, 0.42], [0.55, 0.965, 0.45], [-0.85, 0.965, 0.45]], [0.7, 0.7, 1.05, 1.05]);
    for (let k = 0; k < n; k++) {
      const x0 = -1.37 + (2.74 * k) / n, x1 = -1.37 + (2.74 * (k + 1)) / n, m = k % 2 ? b : a;
      sheet(g, m, [[x0, 2.68, 1.02], [x1, 2.68, 1.02], [x1, 2.745, 0], [x0, 2.745, 0]], [0.94, 0.94, 1.1, 1.1]);
      sheet(g, m, [[x0, 2.54, 1.05], [(x0 + x1) / 2, 2.44, 1.06], [x1, 2.54, 1.05], [x1, 2.68, 1.02], [x0, 2.68, 1.02]], [0.75, 0.7, 0.75, 0.95, 0.95]);
    }
    for (const t of signs) cord(g, 'driftwoodPale', [t * 1.12, 0, 0.42], [t * 1.3, 2.7, 0.94], 0.035, 4);
  }
  // Goods: jars, a crate of fruit, a roll of cloth.
  const top = 0.96;
  for (const [x, z, r, h, m] of [[-0.85, 0.1, 0.13, 0.34, 'clay'], [-0.55, -0.14, 0.1, 0.24, 'petrol'], [0.85, -0.12, 0.12, 0.3, 'bone']] as const)
    f.lathe('y', [x, top, z], f.fine ? 7 : 5, [[0, r * 0.7, m], [h * 0.55, r, m], [h, r * 0.5, 'tar'], [h, 0]]);
  crate(f, 'driftwoodPale', 0.1, top, 0.08, 0.6, 0.16, 0.42);
  f.face(i % 2 ? 'saffron' : 'madder', [-0.16, top + 0.165, 0.26], [0.36, top + 0.165, 0.26], [0.36, top + 0.165, -0.1], [-0.16, top + 0.165, -0.1]);
  lamp(f, 0.62, 2.54, 0, 0.12);
}
/** Hanging lamp: cap, glass, `l` metres of wire above it. */
function lamp(f: Frame, x: number, y: number, z: number, l = 0.3, k = 1): void {
  const n = f.fine ? 6 : 4;
  cord(f, 'tar', [x, y, z], [x, y + l, z], 0.012, 3);
  f.lathe('y', [x, y, z], n, [[-0.3 * k, 0.05 * k, 'lantern'], [-0.2 * k, 0.12 * k, 'lantern'], [-0.05 * k, 0.09 * k, 'graphite'], [0, 0.13 * k, 'graphite'], [0.05 * k, 0]]);
}

// --- towers -------------------------------------------------------------------------------------------------------------------
/** Four legs on the collision cylinders with braces above head height. */
function legs(f: Frame, m: Finish, brace: Finish): void {
  const n = f.fine ? 7 : 5;
  for (const i of signs) for (const k of signs) f.lathe('y', [i * T.leg, 0, k * T.leg], n, [[0, T.r + 0.08, m], [0.16, T.r + 0.08, m], [0.24, T.r, m], [T.y0, T.r]]);
  for (let t = 0; t < 4; t++) {
    const g = turned(f, 0, 0, 0, t * 90);
    cord(g, brace, [-T.leg, 2.5, T.leg], [T.leg, 3.95, T.leg], 0.045, 4);
    cord(g, brace, [T.leg, 2.5, T.leg], [-T.leg, 3.95, T.leg], 0.045, 4);
    cord(g, m, [-T.leg, 2.42, T.leg], [T.leg, 2.42, T.leg], 0.06, 4);
  }
}
/** Rings of the eight-sided drum, `r` as a share of the collision outline. Corners at the half eighths, like the prism. */
function drum(f: Frame, rows: readonly (readonly [y: number, r: number, m: Finish, k: number])[], staves = false): void {
  const p = (i: number, r: number, y: number): Point => { const a = ((i + 0.5) * Math.PI) / 4; return [r * Math.sin(a), y, r * Math.cos(a)]; };
  for (let j = 0; j + 1 < rows.length; j++) {
    const [y0, r0, m, k0] = rows[j]!, [y1, r1, , k1] = rows[j + 1]!;
    for (let i = 0; i < 8; i++) {
      const n = staves && f.fine && y1 - y0 > 0.3 ? 3 : 1;
      for (let s = 0; s < n; s++) {
        const a = mix(p(i, r0, y0), p(i + 1, r0, y0), s / n), b = mix(p(i, r0, y0), p(i + 1, r0, y0), (s + 1) / n), c = mix(p(i, r1, y1), p(i + 1, r1, y1), (s + 1) / n), d = mix(p(i, r1, y1), p(i + 1, r1, y1), s / n);
        const t = staves ? 0.78 + 0.4 * hash(i * 3 + s, j) : 1, list = [a, b, c, d].filter((q, e, all) => Math.hypot(...add(q, all[(e + 1) % 4]!, -1)) > 1e-4);
        graded(f, m, list, list.map((q) => (q[1] === y0 ? k0 : k1) * t));
      }
    }
  }
}
/** Market: a drum of lamps under a striped canopy, the scales on all four sides. */
function lanternTower(w: Frame): void {
  const f = turned(w, T.x, 0, T.z);
  legs(f, 'driftwood', 'hemp');
  drum(f, [[T.y0, 0, 'tar', 1], [T.y0, T.drum + 0.05, 'graphite', 0.9], [T.y0 + 0.28, T.drum + 0.05, 'graphite', 1]]);
  drum(f, [[T.y0 + 0.28, T.drum + 0.005, 'canvasDeep', 0.7], [T.y1 - 0.2, T.drum + 0.005, 'canvasDeep', 1]]);
  drum(f, [[T.y1 - 0.2, T.drum + 0.05, 'graphite', 1], [T.y1, T.drum + 0.12, 'graphite', 1.1]]);
  for (let i = 0; i < 8; i++) {
    const g = turned(f, 0, 0, 0, i * 45), a = T.drum * Math.cos(Math.PI / 8) + 0.025, h = (T.y0 + T.y1) / 2 + 0.04;
    if (i % 2 === 0) { g.box('madder', 0, h, a, 1.24, 1.3, 0.03, false); emblem(g, 'market', 0, h, a + 0.02, 0.82, 'lantern'); } else for (const y of [-0.36, 0.06, 0.48]) g.box('lantern', 0, h + y - 0.06, a, 0.9, 0.22, 0.03, false);
    // Canopy on the cone, every eighth its own cloth; the hem hangs over the lamps.
    const t = Math.tan(Math.PI / 8), r = T.drum * Math.cos(Math.PI / 8) + 0.2, m: Finish = i % 2 ? 'canvas' : 'saffron';
    sheet(g, m, [[-r * t, T.y1 - 0.02, r], [r * t, T.y1 - 0.02, r], [0.36 * t, T.y2 + 0.06, 0.36], [-0.36 * t, T.y2 + 0.06, 0.36]], [0.86, 0.86, 1.1, 1.1]);
    sheet(g, m, [[-r * t, T.y1 - 0.24, r + 0.02], [0, T.y1 - 0.36, r + 0.03], [r * t, T.y1 - 0.24, r + 0.02], [r * t, T.y1 - 0.02, r], [-r * t, T.y1 - 0.02, r]], [0.7, 0.6, 0.7, 0.9, 0.9]);
  }
  f.lathe('y', [0, T.y2 + 0.04, 0], 8, [[0, 0.44, 'saffron'], [0.34, 0.05, 'saffron'], [0.34, 0]]);
  cord(f, 'driftwoodDeep', [0, T.y2, 0], [0, 8.6, 0], 0.06, 4);
  sheet(f, 'madder', [[0.04, 8.5, 0], [0.04, 7.8, 0], [1.5, 8.0, 0.2], [1.1, 8.18, 0.12], [1.56, 8.4, 0.2]]);
  // Strings of pennants to the needle rock and to the ledge.
  for (const [to, sag] of [[[2.9 - T.x, 5.5, -11.4 - T.z], 0.5], [[14 - T.x, 6.6, -17.4 - T.z], 0.4]] as const) {
    const from: Point = [0, T.y2 + 0.1, 0], n = f.fine ? 10 : 5, at = slack(from, [...to] as Point, sag, n), m: Finish[] = ['madder', 'saffron', 'petrol', 'bone'];
    for (let i = 0; i < n; i++) {
      const a = at[i]!, b = at[i + 1]!;
      cord(f, 'hemp', a, b, 0.012, 3);
      if (i > 2) sheet(f, m[i % 4]!, [mix(a, b, 0.2), add(mix(a, b, 0.5), [0, -0.42, 0]), mix(a, b, 0.8)]);
    }
  }
  for (const i of signs) for (const k of signs) lamp(f, i * 1.05, 3.72, k * 1.05, 0.36, 1.3);
}
/** Water: a stave tank with iron hoops and a drop on every side, a wind wheel on its mast. */
function waterTower(w: Frame): void {
  const f = turned(w, T.x, 0, T.z);
  legs(f, 'graphitePale', 'rust');
  drum(f, [[T.y0, 0, 'driftwoodDeep', 0.6], [T.y0, T.drum + 0.01, 'driftwoodDeep', 0.8]]);
  drum(f, [[T.y0, T.drum + 0.01, 'driftwood', 0.8], [T.y1, T.drum + 0.01, 'driftwood', 1.15]], true);
  drum(f, [[T.y1, T.drum + 0.12, 'rust', 1.1], [T.y2 + 0.04, 0.2 * T.drum, 'rust', 1.6]], true);
  for (const y of [T.y0 + 0.14, T.y0 + 0.86, T.y1 - 0.24]) drum(f, [[y, T.drum + 0.01, 'graphite', 1], [y, T.drum + 0.05, 'graphite', 1], [y + 0.13, T.drum + 0.05, 'graphitePale', 0.8], [y + 0.13, T.drum + 0.01, 'graphite', 1]]);
  for (let i = 0; i < 4; i++) {
    const g = turned(f, 0, 0, 0, i * 90), a = T.drum * Math.cos(Math.PI / 8);
    disc(g, 'bone', 0, (T.y0 + T.y1) / 2 - 0.02, a + 0.06, 0.72, f.fine ? 12 : 8);
    emblem(g, 'water', 0, (T.y0 + T.y1) / 2 - 0.04, a + 0.07, 0.9, 'petrol');
  }
  // Pipe down one leg, tap, wet sand.
  cord(f, 'rust', [T.leg - 0.05, 0.9, T.leg - 0.24], [T.leg - 0.05, T.y0, T.leg - 0.24], 0.05, 5);
  // Mast and wheel; the wheel turns in the shader, so its hub is the axis given there.
  const hub = 9.3;
  for (const s of signs) cord(f, 'graphitePale', [s * 0.42, T.y2 - 0.1, 0], [s * 0.06, hub - 0.05, 0], 0.05, 4);
  for (const s of signs) cord(f, 'graphitePale', [0, T.y2 - 0.1, s * 0.42], [0, hub - 0.05, s * 0.06], 0.05, 4);
  f.box('graphite', 0, hub, 0, 0.2, 0.22, 0.5, true);
  // Tail towards the hull, wheel towards the open sand (after the half turn of the tower).
  sheet(f, 'canvas', [[0, hub - 0.2, 0.3], [0, hub - 0.1, 1.5], [0, hub + 0.75, 1.75], [0, hub + 0.3, 0.3]]);
  const n = f.fine ? 14 : 8;
  for (let i = 0; i < n; i++) {
    const a = (i * 2 * Math.PI) / n, d = (0.62 * 2 * Math.PI) / n, z = -0.5, p = (r: number, t: number, q: number): Point => [r * Math.cos(t), hub + r * Math.sin(t), z + q];
    sheet(f, i % 7 === 0 ? 'sailEdge' : 'sail', [p(0.42, a, 0), p(1.55, a, 0), p(1.55, a + d, 0.2), p(0.42, a + d, 0.1)], [0.8, 1.15, 1, 0.7]);
  }
  f.lathe('z', [0, hub, -0.5], f.fine ? 8 : 5, [[-0.1, 0, 'sailEdge'], [-0.1, 0.16, 'sailEdge'], [0.24, 0.16]]);
}

// --- walls and ground -----------------------------------------------------------------------------------------------------------
/** Banners with the signs of the four quarters, lamps along the ways, ropes over the ledges. */
function walls(f: Frame, market: boolean): void {
  // North wall over the ledge: the quarter's own sign. On the hull: bow or stern, towards the open sand.
  const own = market ? 'market' : 'water', ship = market ? 'stern' : 'bow';
  for (const x of [5.9, 15.9]) banner(turned(f, x, LEDGE_Y, x === 5.9 ? -20.72 : -20.66), own, 1.7, 1, 4.6, 0.05);
  banner(turned(f, 20.72, LEDGE_Y, -16.2, 270), own, 1.7, 1, 4.6, 0.05);
  banner(turned(f, 20.75, LEDGE_Y, 9.2, 270), ship, 1.9, 1, 4.9, 0.05);
  // Lamp posts at the heads of the ramps and at the platforms.
  for (const [x, z, y] of [[12.1, -20.2, LEDGE_Y], [20.3, 7.2, LEDGE_Y], [17.95, -13.6, LEDGE_Y]] as const) {
    cord(f, 'driftwoodDeep', [x, y, z], [x, y + 2.7, z], 0.06, f.fine ? 5 : 3);
    cord(f, 'driftwoodDeep', [x, y + 2.62, z], [x - 0.5, y + 2.78, z + 0.1], 0.035, 3);
    lamp(f, x - 0.45, y + 2.5, z + 0.09, 0.24, 1.3);
  }
}
/** Boxes, jars and scrap at the foot of rocks and walls, never higher than a step and never in a lane. */
function litter(f: Frame, market: boolean): void {
  // Beside the container and at the back of the stall: small goods against solid things.
  const heap = (x: number, z: number, yaw: number, seed: number): void => {
    const g = turned(f, x, 0, z, yaw), m: Finish[] = market ? ['driftwood', 'clay', 'saffron'] : ['graphitePale', 'petrol', 'driftwood'];
    for (let i = 0; i < (f.fine ? 3 : 1); i++) {
      const h = 0.22 + 0.2 * hash(seed, i);
      crate(turned(g, (i - 1) * 0.5, 0, 0.1 * hash(seed, i, 2), 20 * hash(seed, i, 3)), m[i % 3]!, 0, 0, 0, 0.4, h, 0.34);
    }
  };
  heap(17.3, -12.2, -60, 1);
  heap(16.9, 7.2, 90, 2);
  heap(1.4, -17.5, 0, 3);
  // Rugs in front of the stalls and on the corner platforms.
  const rug = (x: number, y: number, z: number, yaw: number, w: number, d: number, a: Finish, b: Finish): void => {
    const g = turned(f, x, y, z, yaw), flat = (m: Finish, u0: number, u1: number, v: number, h: number): void => g.face(m, [u0, h, v], [u1, h, v], [u1, h, -v], [u0, h, -v]);
    flat(a, -w / 2, w / 2, d / 2, 0.012);
    if (!f.fine) return;
    for (const s of signs) flat(b, s * w * 0.42 - 0.05, s * w * 0.42 + 0.05, d / 2, 0.016);
    for (const u of [-0.24, 0, 0.24]) g.face(b, [u * w - 0.17, 0.016, 0], [u * w, 0.016, d * 0.32], [u * w + 0.17, 0.016, 0], [u * w, 0.016, -d * 0.32]);
  };
  rug(12.4, 0, -7.3, 80, 2.4, 1.2, 'madder', 'canvas');
  rug(-4.1, 0, -10.6, 8, 2.2, 1.1, 'petrol', 'canvas');
  rug(19.2, LEDGE_Y, -19.4, 45, 2.6, 1.5, market ? 'madder' : 'petrol', 'saffron');
  rug(19.1, LEDGE_Y, 19.2, -45, 2.4, 1.4, market ? 'petrol' : 'clay', 'canvas');
  // Sand drifts and hull scrap that lies flat.
  if (f.fine) for (const [x, z, r] of [[-1.3, -7.6, 0.5], [1.2, -14.2, 0.42], [16, -2.6, 0.46], [10.2, -15.8, 0.36], [3.1, -7, 0.4]] as const) {
    const n = 5, p = Array.from({ length: n }, (_, i): Point => { const a = (i * 2 * Math.PI) / n, k = r * (0.6 + 0.6 * hash(i, x * 9, z * 9)); return [x + k * Math.sin(a), 0.02 + 0.05 * hash(i, 5, x), z + k * Math.cos(a)]; });
    f.face(hash(x * 5, z * 5) > 0.5 ? 'hullWhite' : 'hullSmoke', ...p);
  }
}
