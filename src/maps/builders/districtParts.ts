// Signs, windows, railings and street furniture shared by the builders of the RAIN DISTRICT. Everything here is decoration:
// no colliders, no effect on navigation. A wall frame has +Z pointing into the open.
import { horizontal, type Finish, type Frame, type Point } from './steelwork';
import { block, place, signs } from './templeParts';

export type XY = readonly [number, number];

/** Flat strip between two points of a wall plane, `w` wide: neon tube, crack, cable. */
export function stroke(f: Frame, m: Finish, x0: number, y0: number, x1: number, y1: number, z: number, w: number): void {
  const k = w / (2 * Math.hypot(x1 - x0, y1 - y0)), a = (y0 - y1) * k, b = (x1 - x0) * k;
  f.face(m, [x0 - a, y0 - b, z], [x1 - a, y1 - b, z], [x1 + a, y1 + b, z], [x0 + a, y0 + b, z]);
}

/** Closed or open run of strokes. */
export function tube(f: Frame, m: Finish, pts: readonly XY[], z: number, w: number, closed = true): void {
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    const [a, b] = pts[i]!, [c, d] = pts[(i + 1) % pts.length]!;
    stroke(f, m, a, b, c, d, z, w);
  }
}

export const polygon = (n: number, x: number, y: number, r: number, turn = 0): XY[] =>
  Array.from({ length: n }, (_, i) => {
    const a = turn + (i * 2 * Math.PI) / n;
    return [x + r * Math.cos(a), y + r * Math.sin(a)] as const;
  });


// --- signs --------------------------------------------------------------------------------------------------------------
// The script of the district is invented: every letter is built from a mast, hooks and dots on a 2 x 3 raster and stands for
// nothing. Strokes as [x0, y0, x1, y1] in a unit cell.
const LETTERS: readonly (readonly (readonly [number, number, number, number])[])[] = [
  [[-0.4, 0.5, 0.4, 0.5], [0, 0.5, 0, -0.1], [-0.4, -0.5, 0, -0.1], [0.3, -0.45, 0.42, -0.45]],
  [[-0.4, 0.5, -0.4, -0.5], [-0.4, 0, 0.4, 0.3], [0.4, 0.3, 0.4, -0.5]],
  [[-0.4, 0.2, 0.4, 0.2], [0.4, 0.2, 0.1, -0.5], [-0.3, 0.52, -0.1, 0.52], [-0.4, -0.3, -0.1, -0.3]],
  [[0, 0.5, -0.4, 0], [-0.4, 0, 0, -0.5], [0.3, 0.5, 0.3, -0.5]],
  [[-0.4, 0.5, 0.4, 0.5], [-0.4, 0.5, -0.4, 0], [-0.4, 0, 0.4, 0], [0.4, 0, 0.4, -0.5], [-0.2, -0.45, 0, -0.45]],
  [[-0.4, -0.5, 0.4, -0.5], [0.4, -0.5, 0.4, 0.1], [-0.4, 0.1, 0.1, 0.5], [-0.4, 0.1, -0.05, -0.15]],
  [[0, 0.5, 0, -0.5], [0, 0.15, 0.42, 0.4], [0, -0.15, -0.42, -0.4]],
];

/** One line of the invented script, centred on (x, y); `down` stacks the letters. */
export function script(f: Frame, m: Finish, text: readonly number[], x: number, y: number, z: number, size: number, down = false): void {
  const step = size * (down ? 1.32 : 1.12);
  text.forEach((id, i) => {
    const o = (i - (text.length - 1) / 2) * step;
    const cx = down ? x : x + o, cy = down ? y - o : y;
    for (const [a, b, c, d] of LETTERS[id % LETTERS.length]!) stroke(f, m, cx + a * size, cy + b * size, cx + c * size, cy + d * size, z, size * 0.17);
  });
}

/** What tells the four streets apart: outline of the sign, mark and second colour. 0 north, 1 east, 2 south, 3 west. */
export const STREETS: ReadonlyArray<{ outline: (x: number, y: number, r: number) => XY[]; tone: Finish; dim: Finish }> = [
  { outline: (x, y, r) => polygon(12, x, y, r), tone: 'tubeCyan', dim: 'tubeCyanDim' }, // disc, wave
  { outline: (x, y, r) => polygon(3, x, y - r * 0.18, r * 1.24, Math.PI / 2), tone: 'tubeCoral', dim: 'tubeCoralDim' }, // triangle, flame
  { outline: (x, y, r) => polygon(4, x, y, r * 1.24, Math.PI / 4), tone: 'tubeWhite', dim: 'paneCool' }, // square, gear
  { outline: (x, y, r) => polygon(6, x, y, r * 1.06, Math.PI / 6), tone: 'tubeViolet', dim: 'tubeVioletDim' }, // hexagon, key
];

/** Mark of a street, about `r` in radius. */
export function mark(f: Frame, id: number, x: number, y: number, z: number, r: number, m: Finish): void {
  const w = r * 0.2;
  const line = (closed: boolean, ...p: XY[]): void => tube(f, m, p.map(([u, v]) => [x + u * r, y + v * r] as const), z, w, closed);
  if (id === 0) {
    for (const v of [-0.34, 0.06, 0.46]) line(false, [-0.62, v - 0.1], [-0.2, v + 0.14], [0.2, v - 0.14], [0.62, v + 0.1]);
  } else if (id === 1) {
    line(true, [0, 0.62], [0.4, -0.16], [0.18, -0.5], [-0.18, -0.5], [-0.4, -0.16]);
    line(false, [0, 0.05], [0, -0.3]);
  } else if (id === 2) {
    line(true, [-0.3, -0.3], [0.3, -0.3], [0.3, 0.3], [-0.3, 0.3]);
    for (const s of signs) {
      line(false, [s * 0.38, 0], [s * 0.72, 0]);
      line(false, [0, s * 0.38], [0, s * 0.72]);
    }
  } else {
    line(true, ...polygon(6, 0, 0.3, 0.3));
    line(false, [0, 0], [0, -0.68], [0.26, -0.68]);
    line(false, [0, -0.38], [0.22, -0.38]);
  }
}

/** Street sign: dark plate in the outline of the street, neon rim, mark in acid yellow. */
export function streetSign(f: Frame, id: number, x: number, y: number, z: number, r: number, depth = 0.14): void {
  const s = STREETS[id]!;
  f.plate('pitch', s.outline(x, y, r).map(([a, b]): [number, number] => [a, b]), z, z + depth, f.fine);
  tube(f, s.tone, s.outline(x, y, r * 0.86), z + depth + 0.006, r * 0.09);
  mark(f, id, x, y, z + depth + 0.008, r * (id === 1 ? 0.56 : 0.66), 'neon');
}

/** Upright blade sign, readable from both directions of the street. Hangs from a wall frame, `y0` well above the heads. */
export function bladeSign(f: Frame, m: Finish, text: readonly number[], x: number, y0: number, y1: number, reach = 0.95): void {
  const h = y1 - y0, y = (y0 + y1) / 2;
  f.box('pitch', x, y, 0.22 + reach / 2, 0.16, h, reach, true);
  for (const v of [y0 + 0.3, y1 - 0.3]) f.box('frame', x, v, 0.11, 0.07, 0.07, 0.22, false);
  for (const s of signs) {
    const g = place(f, x + s * 0.082, 0, 0.22 + reach / 2, s > 0 ? 1 : 3);
    const a = reach / 2 - 0.07, b = h / 2 - 0.07;
    if (f.fine) tube(g, m, [[-a, y - b], [a, y - b], [a, y + b], [-a, y + b]], 0.004, 0.035);
    script(g, m, text, 0, y, 0.004, Math.min(reach * 0.62, (h * 0.8) / (text.length * 1.3)), true);
  }
}

/** Shop board on a wall: dark box, outline and one line of script. */
export function board(f: Frame, m: Finish, text: readonly number[], x: number, y: number, w: number, h: number, z = 0, rim: Finish = m): void {
  block(f, 'pitch', x, y - h / 2, y + h / 2, w, 0.12, z);
  const a = w / 2 - 0.07, b = h / 2 - 0.07;
  if (f.fine) tube(f, rim, [[x - a, y - b], [x + a, y - b], [x + a, y + b], [x - a, y + b]], z + 0.126, 0.035);
  script(f, m, text, x, y, z + 0.128, Math.min(h * 0.52, (w * 0.86) / (text.length * 1.12)));
}

// --- facades ------------------------------------------------------------------------------------------------------------
/** Window with a proud frame and sill; `pane` decides whether somebody is at home. */
export function pane(f: Frame, m: Finish, x: number, y: number, w: number, h: number, bars = 1): void {
  if (f.fine) {
    f.panel('frame', x, y, 0.012, w + 0.2, h + 0.2);
    const l = x - w / 2 - 0.17, r = l + w + 0.34, t = y - h / 2 - 0.1;
    f.face('cladPale', [l, t - 0.1, 0.12], [r, t - 0.1, 0.12], [r, t, 0.12], [l, t, 0.12]);
    f.face('cladPale', [l, t, 0.12], [r, t, 0.12], [r, t, 0], [l, t, 0]);
  }
  f.panel(m, x, y, 0.022, w, h);
  for (let i = 1; i <= bars; i++) f.panel('pitch', x - w / 2 + (w * i) / (bars + 1), y, 0.03, 0.06, h);
  if (f.fine) f.panel('pitch', x, y + h * 0.18, 0.031, w, 0.05);
}

/** Roller shutter, standing on the ground. */
export function shutter(f: Frame, x: number, y0: number, w: number, h: number): void {
  block(f, 'frame', x, y0 + h, y0 + h + 0.24, w + 0.24, 0.16);
  const n = f.fine ? 6 : 2;
  for (let i = 0; i < n; i++) {
    const a = y0 + (h * i) / n, b = y0 + (h * (i + 1)) / n;
    f.face('zinc', [x - w / 2, a, 0.075], [x + w / 2, a, 0.075], [x + w / 2, b, 0.02], [x - w / 2, b, 0.02]);
  }
  for (const s of signs) f.panel('frameDark', x + s * (w / 2 + 0.05), y0 + h / 2, 0.08, 0.12, h);
}

/** Sloped cloth awning in stripes, high enough to walk under. */
export function awning(f: Frame, a: Finish, b: Finish, x0: number, x1: number, y: number, reach: number): void {
  const n = Math.max(2, Math.round((x1 - x0) / (f.fine ? 0.5 : 1)));
  for (let i = 0; i < n; i++) {
    const l = x0 + ((x1 - x0) * i) / n, r = x0 + ((x1 - x0) * (i + 1)) / n, m = i % 2 ? a : b, d = y - reach * 0.42;
    f.face(m, [l, d, reach], [r, d, reach], [r, y, 0], [l, y, 0]);
    f.face(m, [l, d - 0.2, reach], [r, d - 0.2, reach], [r, d, reach], [l, d, reach]);
    f.face('woodDark', [l, y - 0.02, 0], [r, y - 0.02, 0], [r, d - 0.02, reach], [l, d - 0.02, reach]);
  }
}

/** Air conditioner on a wall, out of reach. */
export function aircon(f: Frame, x: number, y: number, z = 0): void {
  block(f, 'zinc', x, y - 0.32, y + 0.32, 0.95, 0.42, z);
  f.plate('pitch', polygon(f.fine ? 10 : 6, x - 0.14, y, 0.25).map(([a, b]): [number, number] => [a, b]), z + 0.424, z + 0.424);
  if (!f.fine) return;
  for (const t of [0.5, 1.55, 2.6]) stroke(f, 'frame', x - 0.14 - 0.24 * Math.cos(t), y - 0.24 * Math.sin(t), x - 0.14 + 0.24 * Math.cos(t), y + 0.24 * Math.sin(t), z + 0.43, 0.03);
  for (const s of [-0.12, 0, 0.12]) f.panel('frameDark', x + 0.32, y + s, z + 0.426, 0.17, 0.05);
}

/** Downpipe or conduit on a wall with brackets. */
export function pipeRun(f: Frame, m: Finish, x: number, y0: number, y1: number, r = 0.07): void {
  const n = f.fine ? Math.max(1, Math.round((y1 - y0) / 3.4)) : 1;
  for (let i = 0; i < n; i++) f.pipe(m, 'y', [x, y0 + ((y1 - y0) * (i + 0.5)) / n, r + 0.03], r, (y1 - y0) / n, f.fine ? 6 : 4);
  if (f.fine) for (let i = 0; i <= n; i++) f.panel('frame', x, y0 + 0.2 + ((y1 - y0 - 0.4) * i) / n, r * 2 + 0.05, r * 3.4, 0.08);
}

/** Sagging cable between two points in the frame's coordinates, seen from below. */
export function cable(f: Frame, a: Point, b: Point, sag: number, bulbs: Finish | null = null, w = 0.035): void {
  const n = f.fine ? 6 : 3;
  const at = (i: number): Point => {
    const t = i / n;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  };
  for (let i = 0; i < n; i++) {
    const p = at(i), q = at(i + 1);
    const up = (v: Point): Point => [v[0], v[1] + w, v[2]];
    f.face('pitch', p, q, up(q), up(p));
    f.face('pitch', q, p, up(p), up(q));
    if (bulbs === null) continue;
    const m: Point = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - 0.1, (p[2] + q[2]) / 2];
    f.lathe('y', m, 4, [[-0.1, 0, bulbs], [0, 0.09, bulbs], [0.1, 0.03]]);
  }
}

/** Hanging paper lantern: warm, six-sided, always above the heads. */
export function paperLantern(f: Frame, x: number, y: number, z: number, m: Finish, r = 0.24): void {
  const ends: Finish = m === 'tubeCoral' ? 'tubeCoralDim' : 'paneWarm';
  f.lathe('y', [x, y, z], f.fine ? 8 : 5, [[-r * 1.15, r * 0.55, ends], [-r * 0.55, r, m], [r * 0.55, r, ends], [r * 1.15, r * 0.55]]);
  horizontal(place(f, x, 0, z), y - r * 1.15, true).panel('bulb', 0, 0, 0, r * 0.75, r * 0.75);
  if (f.fine) f.box('pitch', x, y + r * 1.25, z, r * 0.9, r * 0.24, r * 0.9, false);
}

/** Strip light under a ceiling at height y, along local x. */
export function stripLight(f: Frame, m: Finish, x: number, y: number, z: number, l: number, w = 0.12): void {
  const g = horizontal(place(f, x, 0, z), y, true);
  g.box('frame', 0, 0, 0.03, l + 0.12, w + 0.12, 0.06, false);
  g.panel(m, 0, 0, 0.066, l, w);
}

// --- edges --------------------------------------------------------------------------------------------------------------
/** Guard rail on a deck edge, 1.1 m high, from x0 to x1 in a frame whose origin is the walking level. */
export function guard(f: Frame, x0: number, x1: number): void {
  const w = x1 - x0;
  const n = Math.max(1, Math.round(w / (f.fine ? 1.5 : 3.2)));
  const strip = (m: Finish, y0: number, y1: number, d: number): void => {
    for (const s of signs) {
      const p: Point[] = [[x0, y0, s * d], [x1, y0, s * d], [x1, y1, s * d], [x0, y1, s * d]];
      f.face(m, ...(s > 0 ? p : p.reverse()));
    }
  };
  strip('chrome', 1.03, 1.1, 0.045);
  f.face('chrome', [x0, 1.1, 0.045], [x1, 1.1, 0.045], [x1, 1.1, -0.045], [x0, 1.1, -0.045]);
  if (f.fine) f.face('frame', [x0, 1.03, -0.045], [x1, 1.03, -0.045], [x1, 1.03, 0.045], [x0, 1.03, 0.045]);
  strip('frame', 0.01, 0.16, 0.02);
  for (const y of f.fine ? [0.44, 0.74] : [0.6]) strip('zinc', y, y + 0.045, 0.012);
  for (let i = 0; i <= n; i++) upright(f, Math.min(x1 - 0.03, Math.max(x0 + 0.03, x0 + (w * i) / n)), 0.08, 1.03);
}

/** Railing post without caps: both ends disappear in the rails. */
function upright(f: Frame, x: number, y0: number, y1: number, w = 0.055): void {
  const h = w / 2;
  for (const s of signs) {
    const a: Point[] = [[x - h, y0, s * h], [x + h, y0, s * h], [x + h, y1, s * h], [x - h, y1, s * h]];
    const b: Point[] = [[x + s * h, y0, h], [x + s * h, y0, -h], [x + s * h, y1, -h], [x + s * h, y1, h]];
    f.face('frame', ...(s > 0 ? a : a.reverse()));
    f.face('frame', ...(s > 0 ? b : b.reverse()));
  }
}

/** Sloped rail beside a flight, seen from both sides. */
export function flightGuard(f: Frame, x0: number, y0: number, x1: number, y1: number): void {
  f.beam('chrome', x0, y0 + 1.05, x1, y1 + 1.05, 0, 0.08, 0.08);
  f.beam('frame', x0, y0 + 0.1, x1, y1 + 0.1, 0, 0.2, 0.06);
  if (f.fine) f.beam('zinc', x0, y0 + 0.58, x1, y1 + 0.58, 0, 0.04, 0.03);
  const n = Math.max(2, Math.round(Math.abs(x1 - x0) / (f.fine ? 1.2 : 2.2)));
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n;
    upright(f, x, y + 0.08, y + 1.05);
  }
}

/** Marked drop: lit sill along the edge, two posts and chevrons that point over it. Local +Z leads into the open. */
export function dropEdge(f: Frame, w: number, posts = true): void {
  const top = horizontal(f, 0);
  // local y of `top` runs against z
  top.panel('neon', 0, 0.07, 0.014, w - 0.24, 0.07);
  top.panel('roadPaint', 0, 0.27, 0.012, w - 0.24, 0.18);
  f.panel('neon', 0, -0.1, 0.012, w - 0.24, 0.05);
  for (const x of f.fine && w > 2 ? [-0.62, 0.62] : [0]) {
    for (let i = 0; i < (f.fine ? 2 : 1); i++) {
      const z = -0.62 - i * 0.36;
      for (const s of signs) {
        const p: Point[] = [[x, 0.013, z + 0.2], [x + s * 0.4, 0.013, z - 0.08], [x + s * 0.4, 0.013, z - 0.26], [x, 0.013, z + 0.02]];
        f.face(i ? 'neonDim' : 'neon', ...(s > 0 ? p : p.reverse()));
      }
    }
  }
  if (!posts) return;
  for (const s of signs) {
    f.box('frame', s * (w / 2 - 0.05), 0.58, -0.1, 0.1, 1.16, 0.12, true);
    for (const q of f.fine ? signs : ([-1] as const)) {
      const p: Point[] = [[s * (w / 2 - 0.05) - 0.022, 0.3, -0.1 + q * 0.064], [s * (w / 2 - 0.05) + 0.022, 0.3, -0.1 + q * 0.064], [s * (w / 2 - 0.05) + 0.022, 1.06, -0.1 + q * 0.064], [s * (w / 2 - 0.05) - 0.022, 1.06, -0.1 + q * 0.064]];
      f.face('neon', ...(q > 0 ? p : p.reverse()));
    }
  }
}

// --- wet ground ---------------------------------------------------------------------------------------------------------
/** Heights of a puddle, above every road marking (up to 0.014 m): water covers paint. */
const WATER = 0.018, STREAK = 0.021;
/**
 * Puddle with the still mirror image of the lights above it: a flat dark patch, and on it long streaks in the colours of the
 * nearest signs that fade out at both ends. Painted by vertex colours on the dim unlit slot, no reflection pass. The streaks run
 * along local z, the way a reflection stretches towards somebody walking down the street.
 */
export function puddle(f: Frame, x: number, z: number, rx: number, rz: number, lights: readonly Point[], seed: number): void {
  const n = f.fine ? 16 : 9;
  const put = (pts: Point[], tints: Point[]): void => f.emit('pad', [0.1, 0.1, 0.1], pts.map((p) => f.at(...p)), tints);
  const reach = (a: number): number => 1 + 0.13 * Math.sin(a * 2 + seed) + 0.09 * Math.sin(a * 3 + seed * 2.3);
  const at = (i: number): Point => {
    const a = (i * 2 * Math.PI) / n;
    return [x + rx * reach(a) * Math.cos(a), WATER, z + rz * reach(a) * Math.sin(a)];
  };
  const night: Point = [0.03, 0.037, 0.1], rim: Point = [0.036, 0.052, 0.14];
  for (let i = 0; i < n; i++) put([[x, WATER, z], at(i + 1), at(i)], [night, rim, rim]);
  /** Colour of the plain water at a point, so that the streaks melt into it. */
  const still = (px: number, pz: number): Point => {
    const t = Math.min(1, Math.hypot((px - x) / rx, (pz - z) / rz));
    return night.map((p, k) => p + (rim[k]! - p) * t) as Point;
  };
  lights.forEach((c, i) => {
    const u = lights.length > 1 ? (i / (lights.length - 1) - 0.5) * 1.15 : 0;
    const cx = x + rx * u, half = rz * Math.sqrt(1 - u * u) * 0.9, w = rx * 0.22;
    // Two soft halves around a wavering core; ripples make the core brighter and dimmer on its way.
    const m = f.fine ? 6 : 3;
    const row = (j: number): { v: number; c: number; q: number; tint: Point } => {
      const v = -1 + (2 * j) / m, glow = 0.6 * Math.max(0, 1 - v * v) ** 1.3 * (j % 2 ? 1 : 0.6);
      return { v: z + v * half, c: cx + w * 0.16 * Math.sin(seed * 3 + j * 1.9 + i), q: w * (0.55 + 0.6 * (1 - v * v)), tint: still(cx, z + v * half).map((p, k) => p + c[k]! * glow) as Point };
    };
    for (let j = 0; j < m; j++) {
      const A = row(j), B = row(j + 1);
      for (const s of signs) {
        const pts: Point[] = [[A.c, STREAK, A.v], [B.c, STREAK, B.v], [B.c + s * B.q, STREAK, B.v], [A.c + s * A.q, STREAK, A.v]];
        const tints = [A.tint, B.tint, still(B.c + s * B.q, B.v), still(A.c + s * A.q, A.v)];
        put(s > 0 ? pts : pts.reverse(), s > 0 ? tints : tints.reverse());
      }
    }
  });
}
