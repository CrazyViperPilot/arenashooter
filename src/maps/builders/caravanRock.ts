// Canyon of the LAST CARAVAN: sand with long shadows, ledges, walls, free-standing rocks, and the crown of the cliffs out of reach.
import { ENGINE, OUT, PARTS, WALL_E, WALL_N } from '../caravan';
import { add, clamp, cross, facesOf, hash, mix, mul, noise, scale, smooth, unit, type PrimFace, type Skin, type SurfaceStyle } from './caravanSkin';
import type { Point } from './steelwork';

/** Hard beds of the mountain from the canyon floor upwards; the same colour runs around the whole arena. */
const BEDS: readonly Point[] = [[0.92, 0.86, 0.84], [1.2, 1.22, 1.14], [0.84, 0.74, 0.72], [1.44, 1.62, 1.5], [1.02, 0.96, 0.92], [0.78, 0.68, 0.68], [1.26, 1.34, 1.26]];
const SOFT: Point = [0.56, 0.48, 0.5];
const SAND: Point = [1.32, 1.86, 2.0]; // brings the rock colour close to the sand

/** Colour of rock at a place: bed, how far it stands out, slow stains, and sand that settles at the foot. */
export function rockTint(p: Point, bed: number, out: number): Point {
  // Large stains, and dark varnish that has run down the face in streaks.
  const stain = 0.7 + 0.5 * noise(p[0] * 0.14, p[1] * 0.1, p[2] * 0.14) - 0.34 * smooth(0.6, 0.85, noise(p[0] * 0.75, p[1] * 0.12, p[2] * 0.75));
  const hard = BEDS[(bed >> 1) % BEDS.length]!;
  const base = bed % 2 ? mix(SOFT, scale(hard, 0.9), smooth(0.35, 0.8, out)) : scale(hard, 0.72 + 0.34 * out);
  // The damp patch of the texture is darker than the dry one.
  const dust = smooth(1.5, 0, p[1]) * 0.7;
  const tint = scale(mix(scale(base, stain), scale(SAND, 0.8), dust), 1.42);
  if (p[0] < 20 || p[1] < 7) return tint;
  // Ash and scorched rock around the engine, in ragged rays; the pale shroud stands out against it.
  const y = p[1] - ENGINE.y, z = p[2] - ENGINE.z, ray = 2.2 * noise(Math.atan2(y, z) * 2.4 + 9, 4, 7);
  return mix(tint, [0.34, 0.5, 0.8], 0.88 * smooth(ENGINE.r + 3 + ray, ENGINE.r + 0.6 + ray, Math.hypot(y, z)));
}
const topTint = (p: Point, cell: number): Point => {
  const n = noise(p[0] * 0.45, 3, p[2] * 0.45), fine = noise(p[0] * 1.3, 8, p[2] * 1.3);
  return scale(mix([0.98, 1.02, 1.0], [1.28, 1.68, 1.76], smooth(0.35, 0.75, n)), 0.86 + 0.2 * fine + 0.08 * (cell - 0.5));
};
export const ROCK_TOP: SurfaceStyle = { slot: 'wall', cell: [1.2, 1.2], levels: 1, tint: topTint, grit: true };

const sandTint = (p: Point, cell: number): Point => {
  // Wind has combed the sand along the canyon; darker, damp-looking hollows and paler crests.
  const n = noise(p[0] * 0.22, 1, p[2] * 0.22), comb = noise(p[0] * 0.35 + p[2] * 1.1, 5, p[2] * 0.3 - p[0] * 0.12);
  const trail = smooth(3.4, 1.2, Math.abs(Math.abs(p[2] - 0.55 * p[0]) - 9.5)) * 0.12;
  return scale(mix([0.82, 0.76, 0.72], [1.16, 1.2, 1.2], clamp(0.6 * n + 0.5 * comb)), 0.97 + 0.05 * cell - trail);
};
const FLOOR: SurfaceStyle = { slot: 'floor', cell: [1.2, 1.2], levels: 2, tint: sandTint, grit: true };

const isTop = (f: PrimFace): boolean => f.n[1] > 0.7;
const isUnder = (f: PrimFace): boolean => f.n[1] < -0.7;

export function canyon(s: Skin): void {
  const edge = 20.9;
  s.surface({ n: [0, 1, 0], pts: [[-edge, 0, edge], [edge, 0, edge], [edge, 0, -edge], [-edge, 0, -edge]] }, FLOOR);
  for (const p of PARTS.ledges) for (const f of facesOf(p)) {
    if (isTop(f)) s.surface(f, ROCK_TOP);
    else if (!isUnder(f) && inside(f)) s.strata(f, { width: 1.5, depth: 0.095, tint: rockTint });
  }
  for (const p of PARTS.ramps) for (const f of facesOf(p)) {
    if (f.n[1] > 0.7) s.surface(f, { ...ROCK_TOP, tint: (q, c) => mul(topTint(q, c), [1.04, 1.12, 1.12]) });
    else if (!isUnder(f) && Math.abs(f.n[1]) < 0.1) s.strata(f, { width: 1.5, depth: 0.09, tint: rockTint });
  }
  for (const p of PARTS.walls) {
    if (p.visible === false) continue;
    for (const f of facesOf(p)) {
      const y = f.pts.reduce((m, q) => Math.max(m, q[1]), 0);
      if (isTop(f)) s.surface(f, { ...ROCK_TOP, levels: 0 });
      else if (!isUnder(f) && inside(f)) s.strata(f, { width: 1.9, depth: y > 8 ? 0.42 : 0.095, tint: rockTint });
    }
  }
  for (const p of PARTS.rocks) {
    if (p.kind !== 'prism') continue;
    const centre = [0, 2].map((k) => p.a.reduce((m, v) => m + v[k]!, 0) / p.a.length) as [number, number];
    for (const f of facesOf(p)) {
      if (isTop(f) || (isUnder(f) && f.pts[0]![1] > 0.5)) s.surface(f, { ...ROCK_TOP, levels: 0 }); // the upper layer is turned: it overhangs a little
      else if (!isUnder(f)) s.strata(f, { width: 0.85, depth: 0.09, tint: rockTint, centre, seat: f.pts.every((q) => q[1] > 0.5) });
    }
  }
  crown(s);
  grass(s);
}

/** Dry tufts at the feet of rocks and ledges, never more than a hand's breadth away from them. */
function grass(s: Skin): void {
  if (!s.fine) return;
  const feet: { a: Point; b: Point }[] = [];
  for (const p of [...PARTS.rocks, ...PARTS.ledges]) for (const f of facesOf(p)) {
    if (Math.abs(f.n[1]) > 0.7 || !inside(f)) continue;
    const low = f.pts.filter((q) => q[1] < 0.01), high = f.pts.filter((q) => q[1] >= 0.01);
    if (low.length !== 2 || high.length !== 2) continue;
    // Where the face meets the sand, a little in front of the skin of the rock.
    const out = unit([f.n[0], 0, f.n[2]]);
    const [a, b] = low.map((q): Point => {
      const up = high.reduce((m, h) => (Math.hypot(h[0] - q[0], h[2] - q[2]) < Math.hypot(m[0] - q[0], m[2] - q[2]) ? h : m));
      return add(mix(q, up, -q[1] / (up[1] - q[1])), out, 0.1);
    }) as [Point, Point];
    feet.push({ a, b });
  }
  feet.forEach(({ a, b }, i) => {
    const len = Math.hypot(...add(b, a, -1)), n = Math.floor(len / 1.5 + hash(i, 61));
    for (let k = 0; k < n; k++) {
      const c = mix(a, b, (k + 0.2 + 0.6 * hash(i, k, 62)) / n), h = 0.2 + 0.24 * hash(i, k, 63);
      if (s.buried([c[0], 0, c[2]], [0, 1, 0], 0.3)) continue;
      for (let j = 0; j < 4; j++) {
        const t = hash(i, k, 64 + j) * 2 * Math.PI, u: Point = [Math.cos(t) * 0.05, 0, Math.sin(t) * 0.05], tip: Point = [c[0] + Math.sin(t) * h * 0.4, h * (0.7 + 0.3 * hash(j, k, i)), c[2] - Math.cos(t) * h * 0.4];
        const l = [add([c[0], 0, c[2]], u, -1), add([c[0], 0, c[2]], u), tip], low: Point = [0.62, 0.46, 0.34], high: Point = [1.7, 1.24, 0.6];
        s.emit('hazard', low, l, [low, low, high]);
        s.emit('hazard', low, l.slice().reverse(), [high, low, low]);
      }
    }
  });
}

/** Faces towards the border are never seen. */
function inside(f: PrimFace): boolean {
  const c = scale(f.pts.reduce((a, b) => add(a, b)), 1 / f.pts.length);
  return Math.max(Math.abs(c[0]), Math.abs(c[2])) < OUT - 0.05 && !(Math.abs(c[0]) > 21.6 && f.n[0] * c[0] > 0) && !(Math.abs(c[2]) > 21.6 && f.n[2] * c[2] > 0);
}

/** Tables of the cliffs above the reach of everybody: end of each in metres along the run, height. */
const TABLES: readonly (readonly [number, number])[] = [
  [7.5, 14.6], [11.5, 12.9], [19.8, 16.6], [23, 13.6], [31.5, 15.2], [36, 12.8], [43.4, 16.9], // north, from the west
  [51, 15.8], [56.5, 13.4], [64.6, 14.4], [73.6, 17.6], [79, 14.2], [87.4, 16.2], // east, the engine hangs under the tallest
  [94, 14.9], [99, 12.9], [106.9, 13.9], // south, as far as the canyon is high there
];
/** Cliffs north, east and south-east up to 17 m: tables with leaning flanks that stand on the reachable wall. */
function crown(s: Skin): void {
  // The foot stands on the top of the reachable wall, a hand's breadth behind its edge.
  const from = 11.38, edge = (k: typeof WALL_N, a: number): number => {
    const i = Math.max(1, k.findIndex((q) => q[0] >= a - 1e-6)), p = k[i - 1]!, q = k[i]!;
    return p[1] + ((q[1] - p[1]) * (a - p[0])) / (q[0] - p[0]) + 0.6;
  };
  const back = (t: number): number => (t < 44 ? edge(WALL_N, t - 22) : t < 88 ? edge(WALL_E, t - 66) : edge(WALL_N, t - 110));
  // One run from the north-west corner around the east to the end of the high south wall.
  const place = (t: number, y: number, out: number): Point => {
    if (t < 44) return [-22 + t, y, -back(t) - out];
    if (t < 88) return [back(t) + out, y, -22 + t - 44];
    return [22 - (t - 88), y, back(t) + out];
  };
  let t0 = 0.6;
  TABLES.forEach(([t1, h], i) => {
    if (Math.abs(t0 - 43.4) < 0.1 || Math.abs(t0 - 87.4) < 0.1) t0 += 1.2; // corners
    const n = Math.max(1, Math.round((t1 - t0) / 4)), foot = (k: number): number => t0 + ((t1 - t0) * k) / n;
    const flank = 0.16 * (h - from), mid = (t0 + t1) / 2, head = (k: number): number => mid + (foot(k) - mid) * (1 - (2 * flank) / (t1 - t0));
    for (let k = 0; k < n; k++) {
      const lean = 0.5 + 0.5 * hash(i, k), pts = [place(foot(k + 1), from, 0), place(foot(k), from, 0), place(head(k), h, lean), place(head(k + 1), h, lean)];
      const [a, b, , d] = pts as [Point, Point, Point, Point];
      let normal = unit(cross(add(b, a, -1), add(d, a, -1)));
      const inwards = normal[0] * a[0] + normal[2] * a[2] < 0;
      if (!inwards) normal = scale(normal, -1);
      s.strata({ n: normal, pts: inwards ? pts : pts.reverse() }, { width: 1.9, depth: 0.5, tint: rockTint, seat: true });
    }
    t0 = t1;
  });
}
