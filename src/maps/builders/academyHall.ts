// The great hall of SPELLWICK HALL: walls and arches, the dais with its fireplace, galleries, the high bridge, long tables, and the
// candles that float below the open roof. Decoration only, see academyDetails.ts.
import { BENCH_Y, BRIDGE, CROWN_Y, DAIS, GALLERY_Y, HALL_Y, HIGH_TABLE, LOFT_Z, NAVE, OPENINGS, SIDE, TABLES, TOWER_Y, WALL, WELL } from '../academy';
import { badge, banner, archHead, candle, halves, lancet, portrait, rose, shaded } from './academyParts';
import { bookcase, hash, level } from './archiveParts';
import { Frame, horizontal, type Finish, type Point } from './steelwork';
import { block, course, place, signs } from './templeParts';

const THICK = SIDE[1] - SIDE[0];

/** Runner with a gilded border on a floor at height y. */
export function carpet(f: Frame, x0: number, x1: number, z0: number, z1: number, y: number, m: Finish = 'carpetNight'): void {
  const e = 0.09, cell = f.fine ? 1.6 : 4;
  level(f, m, x0 + e, x1 - e, z0 + e, z1 - e, y + 0.01, cell);
  for (const [a, b, c, d] of [[x0, x1, z0, z0 + e], [x0, x1, z1 - e, z1], [x0, x0 + e, z0 + e, z1 - e], [x1 - e, x1, z0 + e, z1 - e]] as const) level(f, 'carpetTrim', a, b, c, d, y + 0.01, cell * 2);
}

/** Oak box from min to max, without the faces in `skip`. */
function plank(f: Frame, m: Finish, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void {
  f.box(m, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0);
}

/** Things on a table top, along z from z0 to z1: plates, goblets, open books, branched candlesticks. */
function setting(f: Frame, x: number, y: number, z0: number, z1: number, seed: number): void {
  const n = Math.round((z1 - z0) / 0.62);
  for (let i = 0; i < n; i++) {
    const z = z0 + ((z1 - z0) * (i + 0.5)) / n;
    if (i % 4 === 1) {
      f.lathe('y', [x, y, z], 5, [[0, 0.1, 'brassWork'], [0.03, 0.025, 'brassHot'], [0.3, 0.025, 'brassHot'], [0.33, 0]]);
      for (const s of f.fine ? [-1, 0, 1] : [0]) candle(f, x + s * 0.15, y + 0.3 + (s ? 0 : 0.05), z, 0.17, 0.028, false);
      if (f.fine) f.box('brassHot', x, y + 0.29, z, 0.34, 0.025, 0.03, true);
      continue;
    }
    if (!f.fine) continue;
    for (const s of signs) {
      const u = x + s * 0.48, q = hash(seed, i, s);
      if (q < 0.5) {
        f.face('brassHot', ...Array.from({ length: 6 }, (_, k): Point => [u + 0.15 * Math.cos(k * 1.0472), y + 0.012, z - 0.15 * Math.sin(k * 1.0472)]));
        f.lathe('y', [u - s * 0.24, y, z + 0.16], 5, [[0, 0.045, 'brassWork'], [0.06, 0.013, 'brassHot'], [0.09, 0.05, 'brassHot'], [0.18, 0.055]]);
      } else if (q < 0.8) { // open book
        for (const t of signs) shaded(f, 'parchment', t > 0 ? [[u, y + 0.03, z + 0.14], [u + 0.2, y + 0.045, z + 0.14], [u + 0.2, y + 0.045, z - 0.14], [u, y + 0.03, z - 0.14]] : [[u - 0.2, y + 0.045, z + 0.14], [u, y + 0.03, z + 0.14], [u, y + 0.03, z - 0.14], [u - 0.2, y + 0.045, z - 0.14]], t > 0 ? [0.6, 1, 1, 0.6] : [1, 0.6, 0.6, 1]);
      } else f.box((['housePlum', 'houseTeal', 'houseCopper', 'houseRose'] as const)[Math.floor(hash(seed, i, 3) * 4)]!, u, y + 0.05, z, 0.22, 0.1, 0.3);
    }
  }
}

function longTable(f: Frame, [a, b]: (typeof TABLES)[number], seed: number): void {
  const [x0, , z0] = a, [x1, y1, z1] = b, x = (x0 + x1) / 2;
  plank(f, 'oakLight', x0, x1, y1 - 0.16, y1, z0, z1);
  for (const z of [z0 + 0.1, (z0 + z1) / 2, z1 - 0.1]) {
    plank(f, 'oakDeep', x - 0.22, x + 0.22, HALL_Y, y1 - 0.16, z - 0.07, z + 0.07);
    plank(f, 'oak', x - 0.4, x + 0.4, HALL_Y, 0.09, z - 0.1, z + 0.1);
  }
  plank(f, 'oak', x - 0.05, x + 0.05, 0.2, 0.32, z0 + 0.5, z1 - 0.5);
  for (const s of signs) { // benches, pushed under the top
    const c = x + s * 0.57;
    plank(f, 'oak', c - 0.17, c + 0.17, BENCH_Y - 0.06, BENCH_Y, z0 + 0.06, z1 - 0.06);
    for (const z of [z0 + 0.35, (z0 + z1) / 2, z1 - 0.35]) plank(f, 'oakDeep', c - 0.12, c + 0.12, HALL_Y, BENCH_Y - 0.06, z - 0.04, z + 0.04);
  }
  setting(f, x, y1, z0 + 0.15, z1 - 0.15, seed);
}

/** Wall between the hall and a tower, seen from both sides. Local x runs with world z. */
function innerWall(f: Frame, side: 0 | 1): void {
  const w = place(f, SIDE[0], 0, 0, 3);
  for (const [z0, z1, , y1] of OPENINGS) archHead(w, (z0 + z1) / 2, (z1 - z0) / 2, y1, THICK);
  for (const [face, dir] of [[w, 1], [place(f, SIDE[1], 0, 0, 1), -1]] as const) {
    // String course, broken by the tall window that the pad of the court throws through.
    for (const [a, b] of [[-WALL, -18.75], [-14.25, WALL]] as const) course(face, 'limePale', dir > 0 ? a : -b, dir > 0 ? b : -a, 7.86, 0.2, 0.1);
    course(face, 'limePale', -WALL, dir > 0 ? BRIDGE.arm[0] : -BRIDGE.arm[1], CROWN_Y - 0.22, 0.22, 0.14);
    course(face, 'limePale', dir > 0 ? BRIDGE.arm[1] : -BRIDGE.arm[0], WALL, CROWN_Y - 0.22, 0.22, 0.14);
  }
  // Cloth of the houses above the gallery, pictures along it.
  for (const z of [-18.8, -13.6, -7.2, 0, 13.4, 18.8]) banner(w, side * 2 + (z > 3 ? 1 : 0), z, 8.5, CROWN_Y - 0.5, 1.15);
  [[-10.9, 6.3, 1.1, 1.4], [-9.4, 6.15, 0.9, 1.1], [-7.9, 6.35, 1.1, 1.5], [-6.4, 6.1, 0.9, 1.0], [6.0, 6.2, 1.1, 1.4], [7.7, 6.35, 1.0, 1.2], [9.4, 6.15, 1.2, 1.5], [-0.75, 6.1, 0.9, 1.2]].forEach(([z, y, a, b], i) => portrait(w, i + side * 3, z!, y!, a!, b!));
  bookcase(w, side * 2 + 1, 4.55, 5.25, HALL_Y, 3.3, 7, 3 + side);
  bookcase(w, side * 2 + 1, 6.15, 6.85, HALL_Y, 3.3, 7, 5 + side);
  bookcase(w, side * 2, -6.85, -6.15, HALL_Y, 3.3, 7, 7 + side);
  bookcase(w, side * 2, -5.25, -4.55, HALL_Y, 3.3, 7, 9 + side);
}

/** North end: fireplace and books behind the high table, rose window and lancets above the loft, a gable against the sky. */
function endWall(f: Frame, side: 0 | 1): void {
  const w = place(f, 0, 0, -WALL), y = DAIS.y;
  for (const s of signs) {
    block(w, 'limePale', s * 1.5, y, y + 2.3, 0.4, 0.3, 0, true);
    lancet(w, s * 3.7, 6.0, 10.2, 1.1, 11 + side * 7 + s);
    lancet(w, s * 7.7, 6.0, 10.2, 1.1, 23 + side * 5 + s);
    banner(w, side * 2 + (s > 0 ? 0 : 1), s * 10.4, 6.6, 10.6, 1.4);
    portrait(w, side + 2 + s, s * 9.4, 2.2, 1.2, 1.5);
    portrait(w, side + 4 - s, s * 11.4, 2.3, 1.0, 1.2);
  }
  bookcase(w, side * 2, 2.1, 6.3, y, 3.5, 6, 21 + side);
  bookcase(w, side * 2 + 1, -6.3, -2.1, y, 3.5, 6, 25 + side);
  // Fireplace, taller than the table in front of it: hood with a badge, black hearth that glows from below, tongues of fire over two logs.
  w.plate('limestone', [[-1.72, y + 2.2], [1.72, y + 2.2], [1.72, y + 2.5], [1.5, y + 2.78], [-1.5, y + 2.78], [-1.72, y + 2.5]], 0, 0.32);
  w.box('limePale', 0, y + 2.84, 0.18, 3.3, 0.12, 0.36);
  badge(w, side * 2, 0, y + 2.49, 0.33, 0.2, 'brassHot');
  shaded(w, 'houseCopper', [[-1.3, y, 0.02], [1.3, y, 0.02], [1.3, y + 1.1, 0.02], [-1.3, y + 1.1, 0.02]], [1, 1, 0.35, 0.35]);
  shaded(w, 'houseCopper', [[-1.3, y + 1.1, 0.02], [1.3, y + 1.1, 0.02], [1.3, y + 2.2, 0.02], [-1.3, y + 2.2, 0.02]], [0.35, 0.35, 0.15, 0.15]);
  for (let i = 0; i < 9; i++) {
    const u = -0.92 + 0.23 * i, h = (0.7 + 0.75 * hash(i, side, 4)) * (1.25 - Math.abs(u) * 0.55), r = 0.2, z = 0.1 + 0.05 * (i % 3), lean = 0.16 * (hash(i, side, 6) - 0.5);
    for (const [m, k, d] of [['blazeDeep', 1, 0], ['blaze', 0.68, 0.012], ['flameTip', 0.36, 0.024]] as const) {
      w.face(m, [u - r * 0.5 * k, y + 0.1, z + d], [u + r * 0.5 * k, y + 0.1, z + d], [u + r * k, y + 0.1 + h * k * 0.34, z + d], [u + lean * k, y + 0.1 + h * k, z + d], [u - r * k, y + 0.1 + h * k * 0.34, z + d]);
    }
  }
  for (const [u, v, d] of [[-0.25, 0.1, 0.2], [0.3, 0.22, 0.26]] as const) w.pipe('oakDeep', 'x', [u, y + v, d], 0.09, 1.7, 6);
  rose(w, 0, 8.55, 1.85, side);
  // Gable. Its foot is the top of the wall, its face lies in the plane of the wall.
  const top = 17.4, half = SIDE[1] + 0.6, n = f.fine ? 7 : 4;
  for (const s of signs) for (let i = 0; i < n; i++) {
    const a = (half * i) / n, b = (half * (i + 1)) / n, ya = top - ((top - CROWN_Y) * a) / half, yb = top - ((top - CROWN_Y) * b) / half;
    for (const z of [0, -1]) {
      const p: Point[] = [[s * a, CROWN_Y, z], [s * b, CROWN_Y, z], [s * b, yb, z], [s * a, ya, z]].filter((q, k) => k !== 2 || yb > CROWN_Y + 0.01) as Point[];
      w.face('limestone', ...(s > 0 === (z === 0) ? p : p.reverse()));
    }
    const cap: Point[] = [[s * a, ya + 0.12, 0.14], [s * b, yb + 0.12, 0.14], [s * b, yb + 0.12, -1.14], [s * a, ya + 0.12, -1.14]], lip: Point[] = [[s * a, ya - 0.16, 0.14], [s * b, yb - 0.16, 0.14], [s * b, yb + 0.12, 0.14], [s * a, ya + 0.12, 0.14]];
    w.face('limePale', ...(s > 0 ? cap : cap.reverse()));
    w.face('limePale', ...(s > 0 ? lip : lip.reverse()));
  }
  lancet(w, 0, 12.4, 15.2, 0.9, 41 + side);
}

/** Underside of the open roof at |x|: oak trusses from wall to wall. */
const TRUSS = { foot: 9.1, crown: 15.1 } as const;
const trussY = (x: number): number => { const t = 1 - Math.min(1, Math.abs(x) / SIDE[0]); return TRUSS.foot + (TRUSS.crown - TRUSS.foot) * (0.36 * t + 0.64 * (1 - (1 - t) ** 2.2)); };
export const TRUSS_Z = [3.4, 10.6, 16.9] as const;
function truss(f: Frame, z: number): void {
  const n = f.fine ? 9 : 6, d = 0.16;
  for (const s of signs) for (let i = 0; i < n; i++) {
    const a = SIDE[0] * (1 - i / n), b = SIDE[0] * (1 - (i + 1) / n), ya = trussY(a), yb = trussY(b), h = 0.42;
    const put = (m: Finish, ...p: Point[]): void => f.face(m, ...(s > 0 ? p : p.reverse()));
    put('oak', [s * a, ya, z + d], [s * a, ya + h, z + d], [s * b, yb + h, z + d], [s * b, yb, z + d]);
    put('oak', [s * a, ya, z - d], [s * b, yb, z - d], [s * b, yb + h, z - d], [s * a, ya + h, z - d]);
    put('oakLight', [s * a, ya, z - d], [s * a, ya, z + d], [s * b, yb, z + d], [s * b, yb, z - d]);
    put('oakDeep', [s * a, ya + h, z + d], [s * a, ya + h, z - d], [s * b, yb + h, z - d], [s * b, yb + h, z + d]);
  }
  for (const s of signs) {
    const c = place(f, s * SIDE[0], 0, z, s > 0 ? 3 : 1);
    c.plate('limePale', [[-0.2, 8.5], [0.2, 8.5], [0.3, 9.1], [-0.3, 9.1]], 0, 0.42);
    f.lathe('y', [s * 6.5, trussY(6.5) - 0.3, z], 6, [[0, 0, 'brassHot'], [0.14, 0.13, 'brassWork'], [0.3, 0.05]]);
  }
  f.lathe('y', [0, TRUSS.crown - 0.42, z], 6, [[0, 0, 'brassHot'], [0.2, 0.2, 'brassWork'], [0.42, 0.08]]);
}

const PAD_WAY = [[0, -12], [-4.6, -6.75]] as const;
/** Floating candles, each in the middle of a cell of the one-metre lattice that `levelSpin` (materials.ts) lets bob. */
export function floating(f: Frame, side: 0 | 1): void {
  const put = (i: number, j: number, k: number): void => {
    const q = hash(i, j, k, side), r = hash(k, i, j, 7), h = 0.2 + 0.2 * q;
    candle(f, i + 0.5 + (r - 0.5) * 0.36, j + 0.16 + 0.2 * r, k + 0.5 + (q - 0.5) * 0.36, h, 0.042 + 0.012 * r);
  };
  const dense = f.fine ? 0.9 : 0.5;
  // Way of a body from the pad in the hall to the bridge, seen from above.
  const [a, b] = PAD_WAY, flown = (x: number, z: number): boolean => {
    const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < 1.75;
  };
  for (let i = -7; i < 7; i++) for (let k = -15; k < 0; k++) for (let j = 11; j < 14; j++) {
    if (j + 1.5 > trussY(Math.abs(i + 0.5) + 0.5) || TRUSS_Z.some((z) => Math.abs(k + 0.5 + z) < 0.7)) continue;
    if (j < 13 && flown(i + 0.5, k + 0.5)) continue;
    if (hash(i, j, k, 3 + side) < 0.27 * dense) put(i, j, k);
  }
  // Lower ones over the tables, clear of the flight from the hall to the bridge.
  for (let k = -15; k < -5; k++) for (const j of [5, 6]) for (const i of [2, 3, 4, 5, 6, -7, -6]) {
    if (i < 0 && k > -12) continue;
    if (hash(i, j, k, 5 + side) < 0.36 * dense) put(i, j, k);
  }
}

export function hall(f: Frame): void {
  halves(f, (g, side) => {
    innerWall(g, side);
    endWall(g, side);
    TABLES.forEach((t, i) => longTable(g, t, 50 + i + 2 * side));
    for (const z of TRUSS_Z) truss(g, -z);
    floating(g, side);
    // High table with a cloth down to the floor.
    const [a, b] = HIGH_TABLE;
    plank(g, 'oakLight', a[0], b[0], b[1] - 0.08, b[1], a[2], b[2]);
    plank(g, 'oakDeep', a[0] + 0.07, b[0] - 0.07, a[1], b[1] - 0.08, a[2] + 0.07, b[2] - 0.07);
    const cloth = place(g, 0, 0, b[2]);
    for (const x of [-1.9, 0, 1.9]) {
      shaded(cloth, x === 0 ? 'carpetNight' : side === 0 ? 'housePlum' : 'houseCopper', [[x - 0.5, a[1] + 0.2, 0.012], [x + 0.5, a[1] + 0.2, 0.012], [x + 0.5, b[1], 0.012], [x - 0.5, b[1], 0.012]], [0.7, 0.7, 1.1, 1.1]);
      badge(cloth, side * 2, x, a[1] + 0.53, 0.018, 0.2);
    }
    for (const x of [-2.4, -0.8, 0.8, 2.4]) {
      g.lathe('y', [x, b[1], (a[2] + b[2]) / 2], 5, [[0, 0.1, 'brassWork'], [0.03, 0.025, 'brassHot'], [0.26, 0.025, 'brassHot'], [0.3, 0]]);
      candle(g, x, b[1] + 0.27, (a[2] + b[2]) / 2, 0.2, 0.034, false);
    }
    // Runners: aisle, gallery, loft, bridge.
    carpet(g, 9.7, 11.6, -20, -0.8, GALLERY_Y);
    carpet(g, 9.7, 11.6, 0.8, 20, GALLERY_Y);
    carpet(g, -6.6, 6.6, -19.4, -17.8, GALLERY_Y);
    carpet(g, 1.6, 12.8, 6.3, 7.7, TOWER_Y);
    carpet(g, 9.7, 11.6, -19.8, -11.6, HALL_Y);
    carpet(g, 9.7, 11.6, 11.6, 19.8, HALL_Y);
    // Front of loft and gallery: moulding and badges, seen from below.
    const loft = place(g, 0, 0, LOFT_Z);
    course(loft, 'limePale', -NAVE, NAVE, GALLERY_Y - 0.12, 0.12, 0.06);
    const front = place(g, NAVE, 0, 0, 3);
    course(front, 'limePale', LOFT_Z, -LOFT_Z, GALLERY_Y - 0.12, 0.12, 0.06);
    // Bridge: a moulding along both edges and arches that spring from its pillars.
    for (const [z, turn] of [[BRIDGE.arm[0], 2], [BRIDGE.arm[1], 0]] as const) {
      const e = place(g, 0, 0, z, turn), s = turn === 2 ? -1 : 1, x0 = s > 0 ? -BRIDGE.half : -SIDE[0], x1 = s > 0 ? SIDE[0] : -BRIDGE.half;
      course(e, 'limePale', x0, x1, TOWER_Y - 0.14, 0.14, 0.05);
      course(e, 'brassHot', x0, x1, TOWER_Y - 0.4, 0.05, 0.03);
    }
    const arch = place(g, 0, 0, 7.18), x0 = 0.5, x1 = 8.0;
    archHead(arch, (x0 + x1) / 2, (x1 - x0) / 2, TOWER_Y - 0.4, 0.36, 'limePale', 'limePale');
  });
  // Middle of the bridge.
  for (const s of signs) course(place(f, s * BRIDGE.half, 0, 0, s > 0 ? 1 : 3), 'limePale', -BRIDGE.arm[0], BRIDGE.arm[0], TOWER_Y - 0.14, 0.14, 0.05);
  carpet(f, -0.7, 0.7, -4.6, -0.8, TOWER_Y);
  carpet(f, -0.7, 0.7, 0.8, 4.6, TOWER_Y);
  // The well: moonlight along the open edges, a kerb of pale stone let into the floor, and the phases of the moon on it.
  const top = horizontal(f, 0.012), wx = WELL.x + 0.2, wz = WELL.z + 0.2, k = 0.55;
  const ring = (m: Finish, a: number, b: number, y: number): void => {
    const q = (d: number): Point[] => [[wx + d, wz + d, y], [-wx - d, wz + d, y], [-wx - d, -wz - d, y], [wx + d, -wz - d, y]], i = q(a), o = q(b);
    for (let n = 0; n < 4; n++) top.face(m, o[n]!, o[(n + 1) % 4]!, i[(n + 1) % 4]!, i[n]!);
  };
  ring('limePale', 0, k, 0);
  ring('brassHot', k, k + 0.05, 0.001);
  for (const [u, v, r] of [[1, 1, 0.2], [0, 1, 0.24], [-1, 1, 0.2], [-1, 0, 0.16], [-1, -1, 0.2], [0, -1, 0.24], [1, -1, 0.2], [1, 0, 0.16]] as const) {
    const cx = u * (wx + k / 2), cy = v * (wz + k / 2), p = (n: number, d: number, off = 0): Point => [cx + off + d * Math.cos((n * Math.PI) / 5), cy + d * Math.sin((n * Math.PI) / 5), 0.003 + off * 0.01];
    top.face('roofSlateDeep', ...Array.from({ length: 10 }, (_, n) => p(n, r)));
    top.face('moonDim', ...Array.from({ length: 6 }, (_, n) => p(n - 2.5, r * 0.92)), ...(u === 0 ? Array.from({ length: 4 }, (_, n) => p(n + 3.5, r * 0.92)) : []));
  }
  const strip = (x: number, z: number, w: number, d: number): void => top.box('moonbeam', x, -z, 0, w, d, 0);
  for (const s of signs) { strip(s * (WELL.x + 0.09), 0, 0.07, WELL.z * 2 + 0.25); strip(0, s * (WELL.z + 0.2), WELL.x * 2 + 0.25, 0.07); }
}
