// What makes HIGHLINE a place somebody works and lives in: scaffolds with nets and a painted banner on the tower, machines and stacks on
// the terrace, gardens, a pool, solar panels and signs on the roofs, strings of lamps. Visible faces only; everything a climber can touch
// has its box in PROPS (../highline.ts), the rest hangs out of reach.
import { CHECKPOINTS, CORE, JIB_Y, PROPS, ROOFS, TERRACE, type Prop } from '../highline';
import { bar, hashed, lattice, plain, quad, ring, slab } from './highlineParts';
import { finishOf, Frame, horizontal, type Finish, type Point } from './steelwork';

type Tint = readonly [number, number, number];

/** Flat polygon with a colour of its own at every corner. */
export function shaded(f: Frame, m: Finish, points: Point[], tints: readonly Tint[]): void {
  const [slot, base] = finishOf(m);
  f.emit(slot, base, points.map((p) => f.at(...p)), tints.map((t): Point => [base[0] * t[0], base[1] * t[1], base[2] * t[2]]));
}

const rect = (x0: number, x1: number, y0: number, y1: number, z: number): Point[] => [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]];

export function highlineDressing(f: Frame): void {
  scaffolds(f);
  banner(plain(new Frame(f.emit, [1.9, 8.6, CORE + 1.35], 0, f.fine)));
  terrace(f);
  roofB(f);
  roofC(f);
  roofE(f);
  lamps(f);
  // Where a fall ends: a thin ring on the floor of every checkpoint.
  for (const c of CHECKPOINTS.slice(1, -1)) ring(horizontal(f, c.spawn.pos[1]), 'routeDim', c.spawn.pos[0], -c.spawn.pos[2], 0.024, 0.52, 0.58, f.fine ? 20 : 12);
}

// ---- tower -------------------------------------------------------------------------------------------------------------

/** Scaffold before a wall: the frame stands on the wall, +z outwards. Lifts of two metres; `nets` is the share of the bays behind a net. */
function scaffold(raw: Frame, x0: number, x1: number, y0: number, y1: number, nets: number, seed: number): void {
  const f = plain(raw), n = Math.max(1, Math.round((x1 - x0) / (f.fine ? 2.4 : 3.4))), lifts = Math.round((y1 - y0) / 2), a = 0.28, b = 1.15, w = (x1 - x0) / n, sides = f.fine ? 4 : 3;
  for (let i = 0; i <= n; i++) {
    const x = x0 + i * w;
    bar(f, 'siteIron', [x, y0 - 0.4, b], [x, y1 + 0.9, b], 0.07, sides);
    if (f.fine) bar(f, 'siteIron', [x, y0 - 0.4, a], [x, y1 + 0.2, a], 0.06, 3);
    bar(f, 'siteYellow', [x, y0 - 1.3, 0], [x, y0 - 0.1, b], 0.09, sides); // cantilever: nothing stands on the ground
  }
  for (let j = 0; j <= lifts; j++) {
    const y = y0 + j * 2;
    bar(f, 'siteIron', [x0, y - 0.1, b], [x1, y - 0.1, b], 0.06, 3);
    if (j < lifts || f.fine) bar(f, j % 2 ? 'siteYellow' : 'siteWhite', [x0, y + 0.95, b], [x1, y + 0.95, b], 0.045, 3);
    if (f.fine || j % 2 === 0) slab(raw, hashed(j, seed) < 0.5 ? 'board' : 'boardPale', 'boardDeep', x0, x1, a, b - 0.05, y, 0.06, 9);
    if (f.fine) bar(f, 'boardPale', [x0, y + 0.09, b - 0.03], [x1, y + 0.09, b - 0.03], 0.12, 3);
    if (j === lifts) break;
    for (let i = 0; i < n; i++) {
      const h = hashed(i + seed * 3, j + seed), u = x0 + i * w, v = u + w;
      if (h < nets) { // a net that sags a little between its ropes
        const m: Finish = hashed(j >> 1, seed + i) < 0.55 ? 'netBlue' : 'netGreen', z = b + 0.05, belly = z + 0.1;
        shaded(f, m, [[u, y - 0.1, z], [v, y - 0.1, z], [v, y + 0.9, belly], [u, y + 0.9, belly]], [[0.7, 0.7, 0.75], [0.7, 0.7, 0.75], [1, 1, 1], [1, 1, 1]]);
        shaded(f, m, [[u, y + 0.9, belly], [v, y + 0.9, belly], [v, y + 1.9, z], [u, y + 1.9, z]], [[1, 1, 1], [1, 1, 1], [1.2, 1.2, 1.15], [1.2, 1.2, 1.15]]);
      } else if (h > 0.72) bar(f, 'siteIron', [i % 2 ? u : v, y, b], [i % 2 ? v : u, y + 2, b], 0.05, 3);
    }
  }
}

function scaffolds(f: Frame): void {
  const at = (turn: number): Frame => { const o = [[0, 1], [1, 0], [0, -1], [-1, 0]][turn]!; return new Frame(f.emit, [o[0]! * CORE, 0, o[1]! * CORE], turn, f.fine); };
  scaffold(at(0), -5.8, -2.4, 6, 22, 0.35, 1); // beside the banner
  scaffold(at(0), -5.8, 5.8, 35.4, 41.4, 0.6, 2);
  scaffold(at(1), -5.8, 5.8, 10.4, 28.4, 0.42, 3);
  scaffold(at(2), -5.8, 5.8, 10, 18, 0.3, 4);
  scaffold(at(2), -5.8, 5.8, 24, 34, 0.5, 5);
  scaffold(at(3), -5.8, 5.8, 10, 18, 0.4, 6);
}

/** Tarpaulin sixteen metres high on the south face: a walker on a beam before the rising sun. It greets whoever starts. */
function banner(f: Frame): void {
  const w = 3.9, h = 16;
  const sky = (y0: number, y1: number, a: Tint, b: Tint): void => shaded(f, 'cloth', rect(-w, w, y0, y1, 0), [a, a, b, b]);
  sky(0, 5, [2, 0.86, 0.3], [1.9, 0.6, 0.32]);
  sky(5, 10, [1.9, 0.6, 0.32], [0.95, 0.42, 0.62]);
  sky(10, h, [0.95, 0.42, 0.62], [0.2, 0.42, 0.85]);
  f.face('clothBack', ...rect(-w, w, 0, h, -0.03).reverse());
  const n = f.fine ? 28 : 16;
  ring(f, 'clothSun', 1.1, 7.1, 0.03, 0, 2.15, n);
  for (const [r0, r1] of [[2.35, 2.5], [2.8, 2.9]] as const) ring(f, 'clothSun', 1.1, 7.1, 0.03, r0, r1, n);
  // Skyline along the hem, in two rows.
  for (let i = 0; i < 9; i++) { const x = -w + 0.867 * i, t = 1.6 + 3 * hashed(i, 7); f.panel('clothRose', x + 0.433, t / 2, 0.045, 0.867, t); }
  for (let i = 0; i < 7; i++) {
    const c = 1.114, x = -w + c * i, t = 0.8 + 2.2 * hashed(i, 3);
    f.panel('clothNight', x + c / 2, t / 2, 0.065, c, t);
    if (f.fine) for (let k = 0; k < 3; k++) if (hashed(i, k + 20) < 0.7) f.panel('clothSun', x + 0.3 + 0.26 * k, t - 0.4 - 0.3 * (k % 2), 0.08, 0.13, 0.17);
  }
  // The beam and the walker with their arms out.
  const N = 'clothNight', up = (x: number): number => 7.4 + 0.12 * x;
  f.beam(N, -w, up(-w), w, up(w), 0.065, 0.42, 0);
  const x = 0.55, y = up(x) + 0.2;
  f.beam(N, x - 0.28, y, x, y + 1.05, 0.08, 0.2, 0);
  f.beam(N, x + 0.34, y + 0.04, x, y + 1.05, 0.08, 0.2, 0);
  f.face(N, [x - 0.17, y + 0.95, 0.08], [x + 0.17, y + 0.95, 0.08], [x + 0.26, y + 1.85, 0.08], [x - 0.24, y + 1.85, 0.08]);
  f.beam(N, x, y + 1.74, x - 1.12, y + 1.96, 0.08, 0.14, 0);
  f.beam(N, x, y + 1.74, x + 1.12, y + 1.6, 0.08, 0.14, 0);
  ring(f, N, x, y + 2.16, 0.08, 0, 0.21, 10);
  // Three arrows upwards in the colour of the way.
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) f.beam('clothRoute', -2.1 + s * 0.75, 11.6 + i * 1.05, -2.1, 12.3 + i * 1.05, 0.05, 0.3, 0);
  // Hem, eyelets and the poles that hold it.
  for (const s of [-1, 1]) f.panel('siteWhite', s * (w - 0.07), h / 2, 0.055, 0.14, h);
  for (const t of [0.07, h - 0.07]) f.panel('siteWhite', 0, t, 0.056, w * 2, 0.14);
  for (const t of [-0.12, h + 0.12]) bar(f, 'siteIron', [-w - 0.3, t, 0], [w + 0.3, t, 0], 0.11);
  for (let i = 0; i <= 4; i++) for (const t of [-0.12, h + 0.12]) bar(f, 'siteIronDeep', [-w + (w / 2) * i, t, 0], [-w + (w / 2) * i, t + 0.3, -1.35], 0.06, 3);
}

// ---- things ------------------------------------------------------------------------------------------------------------

const middle = (p: Prop): readonly [number, number, number, number] => [(p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2, p.x1 - p.x0, p.z1 - p.z0];

/** Site container, one storey high: ribbed walls, window strip and door towards `side` (1 = east, 0 = south). */
export function container(f: Frame, p: { x0: number; x1: number; z0: number; z1: number }, y: number, h: number, m: Finish, deep: Finish, side: number, warm: boolean): void {
  const cx = (p.x0 + p.x1) / 2, cz = (p.z0 + p.z1) / 2, w = p.x1 - p.x0, d = p.z1 - p.z0;
  quad(f, 'siteWhite', p.x0 - 0.03, p.x1 + 0.03, p.z0 - 0.03, p.z1 + 0.03, y + h);
  for (const [ox, oz, turn, len] of [[cx, p.z1, 0, w], [p.x1, cz, 1, d], [cx, p.z0, 2, w], [p.x0, cz, 3, d]] as const) {
    const g = new Frame(f.emit, [ox, y, oz], turn, f.fine), n = Math.round(len / (f.fine ? 0.3 : 0.7));
    g.box('siteWhite', 0, h - 0.09, 0.02, len + 0.06, 0.18, 0.05, false);
    g.box('siteIronDeep', 0, 0.07, 0.02, len, 0.14, 0.05, false);
    for (const s of [-1, 1]) g.box('siteWhite', s * (len / 2 - 0.06), h / 2, 0.02, 0.12, h - 0.3, 0.05, false);
    // One wall behind, every other rib before it: no slit to look through from the side.
    g.panel(deep, 0, h / 2, -0.03, len, h - 0.3);
    for (let i = 0; i < n; i += 2) g.panel(m, (i + 0.5 - n / 2) * (len / n), h / 2, 0, len / n, h - 0.3);
    if (turn === side) {
      g.box('siteWhite', 1, 1.5, 0.03, 2.3, 0.95, 0.08, false);
      for (const k of [-0.52, 0.52]) {
        const pane = rect(1 + k - 0.47, 1 + k + 0.47, 1.12, 1.88, 0.074);
        if (warm) shaded(g, 'paneWarm', pane, [[1.1, 1.1, 1.1], [1.1, 1.1, 1.1], [1.9, 1.9, 1.7], [1.9, 1.9, 1.7]]);
        else shaded(g, 'paneSky', pane, [[1.6, 1.1, 0.8], [1.6, 1.1, 0.8], [0.9, 0.95, 1.1], [0.9, 0.95, 1.1]]);
        if (f.fine) { g.panel('paneDark', 1 + k - 0.2, 1.27, 0.078, 0.3, 0.3); g.panel('paneDark', 1 + k + 0.22, 1.2, 0.078, 0.34, 0.16); }
      }
      g.box('siteWhite', -1.7, 1.1, 0.03, 0.95, 2, 0.06, false);
      g.box('siteIronDeep', -1.38, 1.08, 0.08, 0.06, 0.2, 0.05, false);
      g.box('siteLamp', -1.7, 2.24, 0.07, 0.5, 0.09, 0.1, false);
    }
  }
}

/** Leaves as a faceted ball, a little different every time. */
function shrub(raw: Frame, x: number, y: number, z: number, r: number, m: Finish): void {
  const f = plain(raw), n = f.fine ? 7 : 5, k = hashed(x, z), at = (j: number, i: number): Point => {
    const [h, s] = [[0, 0.62], [0.75, 1], [1.45, 0.62]][j]!, a = ((i + k + j * 0.5) / n) * Math.PI * 2, q = r * s! * (0.72 + 0.56 * hashed(i + j * 9, x + z));
    return [x + Math.cos(a) * q, y + r * h! * (0.85 + 0.3 * hashed(i + j, z)), z - Math.sin(a) * q];
  };
  const tone = (j: number, i: number): Tint => { const t = 0.6 + 0.3 * j + 0.25 * hashed(i, j + x); return [t, t, t]; };
  for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) {
    shaded(f, m, [at(j, i), at(j, i + 1), at(j + 1, i)], [tone(j, i), tone(j, i + 1), tone(j + 1, i)]);
    shaded(f, m, [at(j, i + 1), at(j + 1, i + 1), at(j + 1, i)], [tone(j, i + 1), tone(j + 1, i + 1), tone(j + 1, i)]);
  }
  for (let i = 0; i < n; i++) shaded(f, m, [at(2, i), at(2, i + 1), [x, y + r * 1.8, z]], [tone(2, i), tone(2, i + 1), [1.4, 1.4, 1.2]]);
}

/** Raised bed: boards around, earth, shrubs and a few flowers. */
function bed(f: Frame, p: Prop, tall: number): void {
  const [cx, cz, w, d] = middle(p), long = Math.max(w, d), n = Math.max(2, Math.round(long / (f.fine ? 0.75 : 1.3))), y = p.y + p.h;
  slab(f, 'soil', 'boardDeep', p.x0, p.x1, p.z0, p.z1, y - 0.06, p.h - 0.06, 9);
  for (const s of [-1, 1]) {
    new Frame(f.emit, [cx, p.y + p.h / 2, cz + s * (d / 2 - 0.04)], 0, f.fine).box('board', 0, 0, 0, w, p.h, 0.08);
    new Frame(f.emit, [cx + s * (w / 2 - 0.04), p.y + p.h / 2, cz], 0, f.fine).box('boardPale', 0, 0, 0, 0.08, p.h, d);
  }
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n - 0.5, x = cx + (w > d ? t * w : 0.1 * (hashed(i, cx) - 0.5)), z = cz + (w > d ? 0 : t * d), h = hashed(i, cz);
    shrub(f, x, y - 0.12, z, tall * (0.75 + 0.5 * h), h < 0.35 ? 'leafPale' : 'leaf');
    if (f.fine && h > 0.5) for (let k = 0; k < 4; k++) { const a = k * 1.7 + h * 9, r = tall * 0.75; new Frame(f.emit, [x + Math.cos(a) * r, y + tall * (0.9 + 0.3 * hashed(k, i)), z + Math.sin(a) * r], 0, true).box(h > 0.75 ? 'saffron' : 'clothRose', 0, 0, 0, 0.09, 0.09, 0.09); }
  }
}

/** String of lamps that sags between two points. */
function festoon(f: Frame, p: Point, q: Point, sag: number): void {
  const len = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), n = Math.max(3, Math.round(len / (f.fine ? 0.95 : 2.2))), at = (t: number): Point => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t - sag * 4 * t * (1 - t), p[2] + (q[2] - p[2]) * t];
  const m = f.fine ? 6 : 3;
  for (let i = 0; i < m; i++) bar(f, 'siteBlack', at(i / m), at((i + 1) / m), 0.03, 3);
  for (let i = 1; i < n; i++) {
    const [x, y, z] = at(i / n), r = f.fine ? 0.075 : 0.095, c: Point[] = [[x + r, y - 0.12, z], [x, y - 0.12, z - r], [x - r, y - 0.12, z], [x, y - 0.12, z + r]];
    for (let k = 0; k < 4; k++) { const a = c[k]!, b = c[(k + 1) % 4]!; f.face('festoon', a, b, [x, y - 0.02, z]); f.face('festoon', b, a, [x, y - 0.24, z]); }
  }
}

function terrace(f: Frame): void {
  const { x0, x1, z0, z1 } = TERRACE;
  // A second container on the office, lit: somebody has started early. Flag and aerial on top.
  container(f, { x0: -9.7, x1: -7.2, z0: 14, z1: 19 }, 2.6, 2.6, 'primer', 'primerDeep', 1, true);
  bar(f, 'siteIron', [-9.3, 5.2, 14.4], [-9.3, 9.6, 14.4], 0.07);
  for (let i = 0; i < 4; i++) for (const s of [1, -1]) {
    const a = -9.3 + i * 0.5, b = a + 0.5, wave = (k: number): number => 14.4 + 0.12 * Math.sin(k * 1.6), q: Point[] = [[a, 8.5, wave(i)], [b, 8.5, wave(i + 1)], [b, 9.5, wave(i + 1)], [a, 9.5, wave(i)]];
    f.face(i % 2 ? 'siteWhite' : 'clothRoute', ...(s > 0 ? q : q.reverse()));
  }
  for (const p of PROPS) if (p.kind === 'bricks') {
    const [cx, cz, w, d] = middle(p), rows = f.fine ? 6 : 2;
    new Frame(f.emit, [cx, 0.07, cz], 0, f.fine).box('board', 0, 0, 0, w, 0.14, d);
    for (let i = 0; i < rows; i++) { const h = (p.h - 0.14) / rows, k = 0.04 * (hashed(i, cz) - 0.5); new Frame(f.emit, [cx + k, 0.14 + (i + 0.5) * h, cz - k], 0, f.fine).box(i % 2 ? 'brickPale' : 'brick', 0, 0, 0, w - 0.1, h - 0.02, d - 0.1); }
  } else if (p.kind === 'cabin') {
    const [cx, cz, w, d] = middle(p);
    new Frame(f.emit, [cx, 1.1, cz], 0, f.fine).box('clothTealDeep', 0, 0, 0, w, 2.2, d);
    new Frame(f.emit, [cx, 2.24, cz], 0, f.fine).box('siteWhite', 0, 0, 0, w + 0.08, 0.12, d + 0.08);
    const g = new Frame(f.emit, [p.x1, 0, cz], 1, f.fine);
    g.box('siteWhite', 0, 1.1, 0.02, w - 0.35, 1.9, 0.05, false);
    g.panel('clothTealDeep', 0, 1.1, 0.05, w - 0.5, 1.75);
    for (let i = 0; i < 3; i++) g.panel('siteWhite', 0, 1.6 + i * 0.1, 0.06, 0.4, 0.05);
    g.panel('primer', 0.28, 1.05, 0.06, 0.09, 0.09);
  } else if (p.kind === 'generator') {
    const [cx, cz, w, d] = middle(p);
    new Frame(f.emit, [cx, p.h / 2, cz], 0, f.fine).box('siteYellow', 0, 0, 0, w, p.h, d);
    const g = new Frame(f.emit, [p.x1, 0, cz], 1, f.fine);
    for (let i = 0; i < 5; i++) g.box('siteBlack', -0.55, 0.4 + i * 0.16, 0.01, 0.9, 0.07, 0.04, false);
    g.box('siteIronDeep', 0.55, 0.85, 0.02, 0.8, 0.5, 0.05, false);
    g.panel('festoon', 0.35, 0.95, 0.05, 0.08, 0.08);
    g.panel('route', 0.55, 0.95, 0.05, 0.08, 0.08);
    bar(f, 'siteIronDeep', [cx - 0.3, p.h, cz + 0.7], [cx - 0.3, p.h + 0.7, cz + 0.7], 0.12);
  } else if (p.kind === 'skip') { // rubble in a steel tub
    const [cx, cz, w, d] = middle(p), t = p.h, q = 0.35;
    const lo: Point[] = [[p.x0 + 0.1, 0.015, p.z0 + q], [p.x0 + 0.1, 0.015, p.z1 - q], [p.x1 - 0.1, 0.015, p.z1 - q], [p.x1 - 0.1, 0.015, p.z0 + q]], hi: Point[] = [[p.x0, t, p.z0], [p.x0, t, p.z1], [p.x1, t, p.z1], [p.x1, t, p.z0]];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; f.face('petrol', lo[i]!, lo[j]!, hi[j]!, hi[i]!); bar(f, 'petrolPale', hi[i]!, hi[j]!, 0.1); }
    quad(f, 'soil', p.x0 + 0.04, p.x1 - 0.04, p.z0 + 0.04, p.z1 - 0.04, t - 0.28);
    for (let i = 0; i < (f.fine ? 14 : 6); i++) { const a = hashed(i, 1), b = hashed(i, 2), s = 0.22 + 0.3 * hashed(i, 3); new Frame(f.emit, [cx + (a - 0.5) * (w - 0.7), t - 0.25 + 0.2 * hashed(i, 4), cz + (b - 0.5) * (d - 0.8)], 0, f.fine).box(i % 3 ? 'concretePale' : 'brick', 0, 0, 0, s, s * 0.7, s * 1.3); }
  } else if (p.kind === 'drum') { // cable drum on its rims
    const [cx, cz, w] = middle(p), r = p.h / 2, n = f.fine ? 16 : 9;
    for (const s of [-1, 1]) f.lathe('x', [cx + s * (w / 2 - 0.08), r, cz], n, s < 0 ? [[-0.05, 0, 'boardPale'], [-0.05, r, 'board'], [0.05, r, 'board'], [0.05, 0]] : [[-0.05, 0, 'board'], [-0.05, r, 'board'], [0.05, r, 'boardPale'], [0.05, 0]]);
    f.lathe('x', [cx, r, cz], n, [[-w / 2 + 0.13, r * 0.72, 'primer'], [w / 2 - 0.13, r * 0.72]]);
  } else if (p.kind === 'mixer') {
    const [cx, cz] = middle(p);
    for (const s of [-1, 1]) { bar(f, 'siteYellow', [cx + s * 0.5, 0, cz - 0.5], [cx + s * 0.5, 0.95, cz], 0.08); bar(f, 'siteYellow', [cx + s * 0.5, 0, cz + 0.5], [cx + s * 0.5, 0.95, cz], 0.08); }
    f.lathe('y', [cx, 0.55, cz], f.fine ? 12 : 8, [[0, 0.2, 'primer'], [0.25, 0.52, 'primer'], [0.62, 0.55, 'siteWhite'], [0.72, 0.55, 'primer'], [1.05, 0.3, 'siteIronDeep'], [1.02, 0.24, 'siteIronDeep'], [0.7, 0]]);
  } else if (p.kind === 'bed' && p.y === 0) bed(f, p, 0.42);
  // Painted lane from the cushion to the stairs, border of the landing field, puddle of cement.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++) quad(f, i % 2 ? 'paintDark' : 'paintYellow', s * 6.9 - 0.09, s * 6.9 + 0.09, 17 + i * 1.8, 18.8 + i * 1.8, 0.012);
    for (let i = 0; i < 8; i++) quad(f, i % 2 ? 'paintDark' : 'paintYellow', -6.99 + i * 1.7475, -5.2425 + i * 1.7475, (s < 0 ? 17 : 33.2) - 0.09, (s < 0 ? 17 : 33.2) + 0.09, 0.012);
  }
  horizontal(f, 0.013).number('01', -4.6, -19.2, 0, 1.9, 'paintWhite');
  // Parapet under the railing, tyres along it.
  for (const [a, b, c, d] of [[x0, x0 + 0.18, z0, z1], [x1 - 0.18, x1, z0, z1], [x0, x1, z1 - 0.18, z1]] as const) slab(f, 'concretePale', 'concrete', a, b, c, d, 0.16, 0.16, 6);
}

/** Lamps on poles around the terrace and the lines between them; two lines lead along the crane. */
function lamps(f: Frame): void {
  const { x0, x1, z0, z1 } = TERRACE, H = 3.3;
  const post = (x: number, z: number, y = 0): void => bar(f, 'siteIronDeep', [x, y, z], [x, y + H + 0.1, z], 0.08);
  for (const x of [x0 - 0.12, x1 + 0.12]) {
    const zs = [z0 + 0.4, 13, 20, 27, z1 + 0.1];
    zs.forEach((z, i) => { post(x, z); if (i > 0) festoon(f, [x, H, zs[i - 1]!], [x, H, z], 0.55); });
  }
  festoon(f, [x0 - 0.12, H, z1 + 0.1], [0, H, z1 + 0.1], 0.7);
  festoon(f, [0, H, z1 + 0.1], [x1 + 0.12, H, z1 + 0.1], 0.7);
  post(0, z1 + 0.1);
  for (const x of [-0.85, 0.85]) festoon(f, [x * 0.6, JIB_Y + 5.4, 1], [x, JIB_Y + 2.7, 18.8], 0.5);
  // Two floodlights on masts behind the terrace, turned to the tower.
  for (const s of [-1, 1]) {
    const x = s * 10.6, z = z1 + 0.8;
    lattice(f, 'siteYellow', [x, -2, z], [x, 9, z], 0.28, f.fine ? 1.1 : 2.8);
    for (let i = 0; i < 4; i++) { const g = new Frame(f.emit, [x + (i % 2 ? 0.45 : -0.45), 9.3 + (i >> 1) * 0.7, z], 2, f.fine); g.box('siteIronDeep', 0, 0, 0, 0.78, 0.6, 0.3); g.panel('siteLampHot', 0, 0, 0.16, 0.66, 0.48); }
  }
  // Galleries of the tower: a lamp in a cage beside every landing.
  for (const [x, y, z, turn] of [[8, 8.4, -6, 2], [-8, 8.4, -6, 2], [-CORE, 8.6, 3.6, 3], [0, 22.7, -CORE, 2], [-CORE, 40.4, 0.6, 3], [2.6, 40.5, -CORE, 2], [-3, 40.5, -CORE, 2]] as const) {
    if (Math.abs(x) > CORE) continue; // nothing to hang it on
    const g = new Frame(f.emit, [x, y, z], turn, f.fine);
    g.box('siteIronDeep', 0, 0.16, 0.1, 0.34, 0.1, 0.24, false);
    g.box('siteLamp', 0, 0, 0.14, 0.2, 0.26, 0.18);
  }
}

// ---- roofs -------------------------------------------------------------------------------------------------------------

/** Neon line in the plane of the frame. */
function tube(f: Frame, m: Finish, x: number, y: number, u: number, v: number, w = 0.16): void {
  f.beam(m, x, y, u, v, 0.12, w, 0.1);
}

function arc(f: Frame, m: Finish, x: number, y: number, r: number, from: number, to: number, w: number, n: number): void {
  for (let i = 0; i < n; i++) {
    const a = from + ((to - from) * i) / n, b = from + ((to - from) * (i + 1)) / n;
    f.face(m, [x + Math.cos(a) * (r - w), y + Math.sin(a) * (r - w), 0.14], [x + Math.cos(a) * r, y + Math.sin(a) * r, 0.14], [x + Math.cos(b) * r, y + Math.sin(b) * r, 0.14], [x + Math.cos(b) * (r - w), y + Math.sin(b) * (r - w), 0.14]);
  }
}

function roofB(f: Frame): void {
  const { b } = ROOFS;
  for (const p of PROPS) if (p.kind === 'tank') { // wooden tank on legs
    const [cx, cz, w] = middle(p), r = w / 2, n = f.fine ? 14 : 8, y = p.y;
    for (const s of [-1, 1]) for (const t of [-1, 1]) {
      bar(f, 'siteIronDeep', [cx + s * (r - 0.25), y, cz + t * (r - 0.25)], [cx + s * (r - 0.4), y + 1.8, cz + t * (r - 0.4)], 0.13);
      if (f.fine) bar(f, 'siteIronDeep', [cx + s * (r - 0.25), y + 0.2, cz + t * (r - 0.25)], [cx - s * (r - 0.4), y + 1.7, cz + t * (r - 0.4)], 0.05, 3);
    }
    f.lathe('y', [cx, y + 1.8, cz], n, [[0, 0, 'boardDeep'], [0, r, 'board'], [0.9, r * 1.02, 'board'], [2.6, r * 0.97, 'soil'], [2.62, r * 1.1, 'boardPale'], [3.8, 0]]);
    for (const h of [0.35, 1.3, 2.2]) f.lathe('y', [cx, y + 1.8 + h, cz], n, [[-0.05, r * 1.035, 'siteIronDeep'], [0.05, r * 1.035]]);
  } else if (p.kind === 'bed' && p.y === b.y) bed(f, p, 0.5);
  // Great sign behind the west edge, seen from the beam and from every gallery: sun, waves and the way up.
  const g = new Frame(f.emit, [b.x0 - 0.7, 12.4, 0.6], 1, f.fine), w = 6.6, h = 7.4, n = f.fine ? 18 : 10;
  for (const x of [-5.6, -1.9, 1.9, 5.6]) { bar(g, 'siteIronDeep', [x, -7, -0.35], [x, h, -0.35], 0.2); bar(g, 'siteIronDeep', [x, -6.4, -1.8], [x, h * 0.7, -0.35], 0.12, 3); }
  g.box('signDark', 0, h / 2, -0.1, w * 2, h, 0.24);
  for (const s of [-1, 1]) { tube(g, 'signAmber', s * (w - 0.25), 0.25, s * (w - 0.25), h - 0.25); tube(g, 'signAmber', -w + 0.25, s < 0 ? 0.25 : h - 0.25, w - 0.25, s < 0 ? 0.25 : h - 0.25); }
  arc(g, 'signCoral', -2.4, 2.9, 2.6, 0, Math.PI, 0.3, n);
  arc(g, 'signCoral', -2.4, 2.9, 1.95, 0, Math.PI, 0.22, n);
  arc(g, 'signAmber', -2.4, 2.9, 1.35, 0, Math.PI, 1.35, n);
  for (let i = 0; i < 3; i++) for (let k = 0; k < 4; k++) { const x = -5.4 + k * 1.5 + i * 0.3, y = 2.3 - i * 0.62; tube(g, 'signCyan', x, y, x + 0.75, y + 0.26, 0.14); tube(g, 'signCyan', x + 0.75, y + 0.26, x + 1.5, y, 0.14); }
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) tube(g, i % 2 ? 'signViolet' : 'signCyan', 3.6 + s * 1.5, 1 + i * 1.3, 3.6, 2.2 + i * 1.3, 0.3);
}

function roofC(f: Frame): void {
  for (const p of PROPS) if (p.kind === 'solar') {
    const [cx, , w, d] = middle(p), rows = 3;
    for (let i = 0; i < rows; i++) {
      const z = p.z0 + 0.2 + (i * d) / rows, l = d / rows - 0.35, y = p.y, a: Point[] = [[p.x0, y + 0.95, z], [p.x0, y + 0.25, z + l], [p.x1, y + 0.25, z + l], [p.x1, y + 0.95, z]];
      f.face('siteWhite', ...a);
      const n = f.fine ? 6 : 3;
      for (let k = 0; k < n; k++) for (let j = 0; j < 2; j++) {
        const u = (t: number): number => p.x0 + 0.06 + (w - 0.12) * t, v = (t: number): [number, number] => [y + 0.965 - 0.7 * t, z + l * t], [y0, z0] = v(j / 2 + 0.03), [y1, z1] = v(j / 2 + 0.47), g = 0.012;
        shaded(f, 'solar', [[u(k / n + g), y0, z0], [u(k / n + g), y1, z1], [u((k + 1) / n - g), y1, z1], [u((k + 1) / n - g), y0, z0]], [[1.5, 1.2, 1.1], [0.8, 0.9, 1], [0.7, 0.8, 1], [1.2, 1, 1.05]]);
      }
      f.face('siteIronDeep', [p.x1, y, z], [p.x0, y, z], [p.x0, y + 0.95, z], [p.x1, y + 0.95, z]);
      for (const x of [p.x0, cx, p.x1]) bar(f, 'siteIronDeep', [x, y, z + 0.05], [x, y + 0.92, z + 0.05], 0.07, 3);
    }
  } else if (p.kind === 'aerial') {
    const [cx, cz] = middle(p), y = p.y;
    lattice(f, 'primer', [cx, y, cz], [cx, y + 14, cz], 0.42, f.fine ? 1.75 : 3.5);
    lattice(f, 'siteWhite', [cx, y + 14, cz], [cx, y + 19, cz], 0.24, f.fine ? 1.6 : 2.5);
    bar(f, 'siteIron', [cx, y + 19, cz], [cx, y + 23, cz], 0.09);
    for (const [h, r, s] of [[7, 0.9, 1], [10.5, 0.7, 1], [12.6, 0.6, -1]] as const) { // dishes, open to the south or north
      const c: Point = [cx + (s > 0 ? 0.5 : -0.4), y + h, cz + s * 0.75];
      f.lathe('z', c, f.fine ? 12 : 8, s > 0 ? [[0.22, r, 'siteWhite'], [0, r * 0.45, 'siteWhite'], [-0.04, 0]] : [[0.04, 0, 'galvanised'], [0, r * 0.45, 'galvanised'], [-0.22, r]]);
      f.lathe('z', c, f.fine ? 12 : 8, s > 0 ? [[-0.09, 0, 'galvanised'], [-0.05, r * 0.45, 'galvanised'], [0.22, r]] : [[-0.22, r, 'siteWhite'], [0.05, r * 0.45, 'siteWhite'], [0.09, 0]]);
      bar(f, 'siteIronDeep', [cx, y + h, cz + s * 0.35], [c[0], c[1], c[2]], 0.1, 3);
    }
    for (const h of [14.2, 23]) new Frame(f.emit, [cx, y + h, cz], 0, f.fine).box('signRed', 0, 0, 0, 0.3, 0.34, 0.3);
  } else if (p.kind === 'bed' && p.y === ROOFS.c.y) bed(f, p, 0.42);
}

function roofE(f: Frame): void {
  const { e } = ROOFS;
  for (const p of PROPS) if (p.kind === 'pool') {
    const [cx, cz, w, d] = middle(p), t = p.y + p.h, k = 0.34;
    for (const [a, b, c, g] of [[p.x0, p.x1, p.z0, p.z0 + k], [p.x0, p.x1, p.z1 - k, p.z1], [p.x0, p.x0 + k, p.z0 + k, p.z1 - k], [p.x1 - k, p.x1, p.z0 + k, p.z1 - k]] as const) slab(f, 'boardPale', 'board', a, b, c, g, t, p.h, 2);
    // Water, lit from below; brighter lines are the light on its floor.
    const nx = f.fine ? 6 : 3, nz = f.fine ? 4 : 2, W = w - 2 * k, D = d - 2 * k;
    const glow = (i: number, j: number): Tint => { const h = 0.7 + 0.75 * hashed(i + 3, j + 8); return [h, h, h]; };
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = (n: number): number => p.x0 + k + (W * n) / nx, z = (n: number): number => p.z0 + k + (D * n) / nz;
      shaded(f, 'poolWater', [[x(i), t - 0.16, z(j)], [x(i), t - 0.16, z(j + 1)], [x(i + 1), t - 0.16, z(j + 1)], [x(i + 1), t - 0.16, z(j)]], [glow(i, j), glow(i, j + 1), glow(i + 1, j + 1), glow(i + 1, j)]);
    }
    // A striped ring floats in it, a parasol stands on the rim.
    f.lathe('y', [cx - 0.9, t - 0.1, cz], f.fine ? 12 : 8, [[-0.08, 0.3, 'siteWhite'], [0.08, 0.36, 'primer'], [0.08, 0.5, 'primer'], [-0.08, 0.56]]);
    const sx = p.x1 - 0.17, sz = p.z1 - 0.17, n = 8, R = 1.7;
    bar(f, 'siteWhite', [sx, t, sz], [sx, t + 2.5, sz], 0.07);
    for (let i = 0; i < n; i++) {
      const at = (j: number): Point => [sx + Math.cos((j / n) * Math.PI * 2) * R, t + 2.1, sz - Math.sin((j / n) * Math.PI * 2) * R], m: Finish = i % 2 ? 'siteWhite' : 'saffron';
      f.face(m, at(i), at(i + 1), [sx, t + 2.65, sz]);
      f.face(m, at(i + 1), at(i), [sx, t + 2.6, sz]);
    }
  } else if (p.kind === 'bed' && p.y >= e.y) bed(f, p, 0.4);
  // Lamps over the roof garden, on four poles at the edges.
  const y = e.y, posts: Point[] = [[e.x0 - 0.1, y + 3.4, 21.1], [e.x1 + 0.1, y + 3.4, 21.1], [e.x1 + 0.1, y + 4.6, 12.9], [e.x0 - 0.1, y + 4.6, 12.9]];
  posts.forEach((q, i) => { bar(f, 'siteIronDeep', [q[0], y - 1, q[2]], q, 0.08); if (i !== 1) festoon(f, q, posts[(i + 1) % 4]!, 0.6); });
  // Blade sign down the corner that looks at the tower.
  const g = new Frame(f.emit, [e.x1, 24, 20.2], 0, f.fine);
  g.box('signDark', 0.95, 7, 0, 1.7, 14.4, 0.4);
  for (const s of [1, -1]) {
    const q = s > 0 ? g : new Frame(f.emit, [e.x1 + 1.9, 24, 20.2], 2, f.fine), z = 0.1;
    const h = plain(q);
    ring(h, 'signAmber', 0.95, 12.9, 0.35, 0, 0.42, 12);
    ring(h, 'signCoral', 0.95, 12.9, 0.35, 0.55, 0.68, 12);
    for (let i = 0; i < 8; i++) {
      const c = 1.2 + i * 1.32, m = (['signViolet', 'signViolet', 'signCyan', 'signCyan', 'signCyan', 'signAmber', 'signAmber', 'signCoral'] as const)[i]!;
      const line = (x: number, a: number, u: number, b: number): void => h.beam(m, 0.95 + x, c + a, 0.95 + u, c + b, 0.2 + z, 0.17, 0.08);
      line(-0.55, -0.3, 0, 0.3);
      line(0, 0.3, 0.55, -0.3);
    }
  }
}
