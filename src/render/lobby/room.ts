// Shell of the lobby (docs/menu-lobby): deck with emblem, light gap, eight walls, ribs and a ceiling with light segments around
// an open skylight. A square ready room with cut corners; the player stands in the middle and can only turn.
import type { BakeLight, Prim } from '../../maps/MapDef';
import { EMBLEM_BLADES, EMBLEM_RING, EMBLEM_SHOT } from '../../ui/menu/brand';
import { LEAN } from '../../ui/hud/tokens';
import { bladePoly, clipX, inset, Part, type Finish, type P2, type P3 } from './kit';

/** Half depth of the room, length its corners are cut by, height of the ceiling and depth of the gap around the deck (metres). */
export const ROOM = { half: 5.2, cut: 2.1, height: 4.15, gap: -0.3 } as const;
/** Half size and corner cut of the deck the player stands on; its surface is y = 0. */
export const DECK = { half: 3.95, cut: 1.65 } as const;
/** Openings of the two side walls to the stars. */
export const WINDOW = { half: 2.55, low: 0.95, high: 3.2 } as const;

const DIAGONAL = (2 * ROOM.half - ROOM.cut) / Math.SQRT2;
export const WALLS: readonly { az: number; dist: number; half: number }[] = Array.from({ length: 8 }, (_, i) => (i % 2 === 0
  ? { az: i * 45, dist: ROOM.half, half: ROOM.half - ROOM.cut }
  : { az: i * 45, dist: DIAGONAL, half: ROOM.cut / Math.SQRT2 }));

/** Part whose z axis points back to the player from `dist` metres away in direction `az` (degrees to the right of straight ahead). */
export function facing(root: Part, az: number, dist: number): Part {
  const a = (az * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a);
  const from = (x: number, y: number, z: number): P3 => root.at(s * dist + c * x - s * z, y, -c * dist + s * x + c * z);
  return root.based(from);
}

/** Corners of a square with cut corners, seen from above, starting left of straight ahead and going right. */
function octagon(half: number, cut: number): P2[] {
  const k = half - cut;
  return [[-k, -half], [k, -half], [half, -k], [half, k], [k, half], [-k, half], [-half, k], [-half, -k]];
}

/** The outline in counter-clockwise order of its two coordinates. */
function ccw(p: readonly P2[]): P2[] {
  let area = 0;
  p.forEach(([x, y], i) => { area += x * p[(i + 1) % p.length]![1] - y * p[(i + 1) % p.length]![0]; });
  return area < 0 ? [...p].reverse() : [...p];
}

/** Horizontal plate from an outline in (x, z), visible from above, or from below with `up` false. */
export function slab(p: Part, f: Finish, xz: readonly P2[], y: number, up = true): void {
  const pts = ccw(xz).map(([x, z]): P3 => [x, y, z]);
  p.face(f, ...(up ? pts.reverse() : pts));
}

function deck(p: Part): void {
  const outer = octagon(DECK.half, DECK.cut), mid = octagon(1.5, 0.62), rim = octagon(DECK.half - 0.16, DECK.cut - 0.065);
  // Dark bed below the plates: it shows as the joints between them.
  slab(p, 'black', outer, -0.02);
  const plate = (f: Finish, xz: readonly P2[], y = 0): void => {
    slab(p, f, inset(ccw(xz), 0.018), y);
  };
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8, a = mid[i]!, b = mid[j]!, c = rim[j]!, d = rim[i]!;
    const at = (t: number, u: P2, v: P2): P2 => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t];
    // Every sector: an inner plate, a strip of grating and an outer plate.
    const s0 = 0.62, s1 = 0.76, wide = i % 2 === 0;
    if (i === 0) plate('deck', [a, b, c, d]); // carries the emblem
    else {
      plate(wide ? 'deck' : 'deckDeep', [a, b, at(s0, b, c), at(s0, a, d)]);
      plate('grate', [at(s0, a, d), at(s0, b, c), at(s1, b, c), at(s1, a, d)], -0.008);
      plate(wide ? 'deckPale' : 'deck', [at(s1, a, d), at(s1, b, c), c, d]);
    }
    // Raised kerb with a light line below its lip.
    const o = outer[i]!, q = outer[j]!;
    p.face('steelPale', [d[0], 0.015, d[1]], [c[0], 0.015, c[1]], [q[0], 0.015, q[1]], [o[0], 0.015, o[1]]);
    p.face('steel', [d[0], -0.02, d[1]], [c[0], -0.02, c[1]], [c[0], 0.015, c[1]], [d[0], 0.015, d[1]]);
    p.face('steel', [q[0], -0.05, q[1]], [o[0], -0.05, o[1]], [o[0], 0.015, o[1]], [q[0], 0.015, q[1]]);
    p.face('cyan', [q[0], -0.1, q[1]], [o[0], -0.1, o[1]], [o[0], -0.05, o[1]], [q[0], -0.05, q[1]]);
    p.face('carbon', [q[0], ROOM.gap, q[1]], [o[0], ROOM.gap, o[1]], [o[0], -0.1, o[1]], [q[0], -0.1, q[1]]);
  }
  // Where the player stands: pale plate with a thin ring of light.
  plate('deckPale', mid);
  const ring = octagon(1.12, 0.46), hole = octagon(1.08, 0.445);
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    slab(p, 'cyanSoft', [ring[i]!, ring[j]!, hole[j]!, hole[i]!], 0.004);
  }
}

/** The emblem as an inlay, readable for the player: its foot points to them. */
function emblem(p: Part, x: number, z: number, size: number): void {
  const flat = p.based((u, v, w) => p.at(x + (u - 0.5) * size, w, z - (v - 0.5) * size));
  const pts = (q: readonly number[]): P2[] => Array.from({ length: q.length / 2 }, (_, i): P2 => [q[i * 2]! / 100, 1 - q[i * 2 + 1]! / 100]);
  for (const q of [...EMBLEM_RING, ...EMBLEM_BLADES]) flat.relief('steelPale', dedupe(pts(q)), [], 0.004, 0.004);
  flat.relief('cyanSoft', pts(EMBLEM_SHOT), [], 0.005, 0.005);
}
const dedupe = (p: readonly P2[]): P2[] => p.filter(([x, y], i) => {
  const q = p[(i + 1) % p.length]!;
  return Math.hypot(q[0] - x, q[1] - y) > 1e-6;
});

/** Gap between deck and wall: gratings over a dark floor. */
function gap(p: Part): void {
  const inner = octagon(DECK.half, DECK.cut), outer = octagon(ROOM.half, ROOM.cut);
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    slab(p, 'grate', [inner[i]!, inner[j]!, outer[j]!, outer[i]!], ROOM.gap);
  }
}

/** Wall cladding: plinth, a course of leaning plates between `low` and `high`, cornice with a hidden light slot, frieze. */
export function cladding(w: Part, half: number, from: number, to: number, low = 0.42, high = 3.3, plates = Math.max(1, Math.round((to - from) / 0.95))): void {
  if (to - from > 0.05) {
    const h = high - low, s = LEAN * h, step = (to - from) / plates;
    w.face('black', [from, low, 0], [to, low, 0], [to, high, 0], [from, high, 0]);
    for (let i = -1; i <= plates; i++) {
      const poly = bladePoly(from + i * step - s / 2, low + 0.03, step + s - 0.035, h - 0.06, LEAN, 0.14), q = clipX(poly, from + 0.01, to - 0.01);
      if (q.length < 3) continue;
      const xs = q.map(([x]) => x);
      if (Math.max(...xs) - Math.min(...xs) < 0.06) continue;
      w.plate(((i + plates) & 1) === 0 ? 'wall' : 'wallDeep', q, 0, 0.05, 'steel');
    }
  }
  // Plinth and frieze run through.
  w.face('dark', [-half, ROOM.gap, 0.22], [half, ROOM.gap, 0.22], [half, 0.3, 0.22], [-half, 0.3, 0.22]);
  w.face('steelPale', [-half, 0.3, 0.22], [half, 0.3, 0.22], [half, 0.42, 0.06], [-half, 0.42, 0.06]);
  // Cornice: the lamp lies in a trough, only its light on the frieze is seen.
  const y = 3.3;
  w.face('steelDeep', [-half, y, 0.02], [half, y, 0.02], [half, y + 0.02, 0.26], [-half, y + 0.02, 0.26]);
  w.face('steel', [-half, y + 0.02, 0.26], [half, y + 0.02, 0.26], [half, y + 0.17, 0.3], [-half, y + 0.17, 0.3]);
  w.face('steelPale', [-half, y + 0.17, 0.3], [half, y + 0.17, 0.3], [half, y + 0.17, 0.24], [-half, y + 0.17, 0.24]);
  w.face('wall', [-half, y + 0.12, 0.02], [half, y + 0.12, 0.02], [half, ROOM.height, 0.02], [-half, ROOM.height, 0.02]);
}

/** Window wall: sill, lintel and leaning mullions; the stars show through. */
function windowWall(w: Part, half: number): void {
  const { half: o, low, high } = WINDOW;
  cladding(w, half, -half, half, 0.42, low, 5);
  for (const s of [-1, 1]) {
    const a = s < 0 ? -half : o, b = s < 0 ? -o : half;
    w.face('wall', [a, low, 0.05], [b, low, 0.05], [b, 3.3, 0.05], [a, 3.3, 0.05]);
  }
  const frame: P2[] = [[-o, low], [o, low], [o, high], [-o, high]];
  w.band('steel', inset(frame, 0.07), 0.07, -0.3, 0.12, 'steelDeep');
  w.face('wallDeep', [-half, high, 0.05], [half, high, 0.05], [half, 3.3, 0.05], [-half, 3.3, 0.05]);
  const h = high - low, s = LEAN * h;
  for (const x of [-1.45, 0, 1.45]) w.bar('steelDeep', x - s / 2, low + 0.05, x + s / 2, high - 0.05, 0.11, -0.2, 0.04);
  w.face('cyanDim', [-o + 0.1, low + 0.075, 0.1], [o - 0.1, low + 0.075, 0.1], [o - 0.1, low + 0.095, 0.1], [-o + 0.1, low + 0.095, 0.1]);
}

/** Corner posts with a notch of light, carried on as ceiling ribs to the skylight. */
function ribs(root: Part): void {
  const corners = octagon(ROOM.half, ROOM.cut), eye = octagon(EYE + 0.16, (EYE + 0.16) * 0.55);
  corners.forEach(([x, z], i) => {
    const az = (Math.atan2(x, -z) * 180) / Math.PI, d = Math.hypot(x, z), post = facing(root, az, d);
    const foot: P2[] = [[-0.24, ROOM.gap], [0.24, ROOM.gap], [0.17, 1.1], [0.17, 2.9], [0.24, ROOM.height], [-0.24, ROOM.height], [-0.17, 2.9], [-0.17, 1.1]];
    for (const q of [[0, 1, 2, 7], [7, 2, 3, 6], [6, 3, 4, 5]]) post.plate('steel', q.map((k) => foot[k]!), 0, 0.44, 'steelDeep');
    post.plate('carbon', bladePoly(-0.09, 1.2, 0.18, 1.6, 0.03, 0.06), 0.44, 0.455);
    post.plate('cyanSoft', [[-0.012, 1.35], [0.012, 1.35], [0.012, 2.65], [-0.012, 2.65]], 0.46, 0.46);
    // Rib: a box beam from the post to the ring of the skylight.
    const [ex, ez] = eye[i]!, run = d - Math.hypot(ex, ez), y0 = ROOM.height - 0.3, y1 = ROOM.height;
    const near = 0.3, w0 = 0.17, w1 = 0.09;
    post.face('steel', [-w0, y0, near], [w0, y0, near], [w1, y0 + 0.08, run], [-w1, y0 + 0.08, run]);
    post.face('steelDeep', [w1, y0 + 0.08, run], [w0, y0, near], [w0, y1, near], [w1, y1, run]);
    post.face('steelDeep', [-w0, y0, near], [-w1, y0 + 0.08, run], [-w1, y1, run], [-w0, y1, near]);
  });
}

/** Radius of the skylight. */
const EYE = 1.55;
/** Louvre fins per ceiling lamp. */
const FINS = 9;

function ceiling(root: Part): void {
  const y = ROOM.height, outer = octagon(ROOM.half, ROOM.cut), eye = octagon(EYE, EYE * 0.55), lip = octagon(EYE + 0.16, (EYE + 0.16) * 0.55);
  const at = (t: number, u: P2, v: P2): P2 => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t];
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8, a = lip[i]!, b = lip[j]!, c = outer[j]!, d = outer[i]!, wide = i % 2 === 0;
    slab(root, 'wallDeep', [a, b, c, d], y, false);
    // Light segments: one long pane per sector between two ribs, framed and set below the ceiling.
    const t0 = 0.3, t1 = 0.8, k = wide ? 0.2 : 0.24;
    const pane = ccw([at(k, at(t0, a, d), at(t0, b, c)), at(1 - k, at(t0, a, d), at(t0, b, c)), at(1 - k, at(t1, a, d), at(t1, b, c)), at(k, at(t1, a, d), at(t1, b, c))]);
    const around = inset(pane, -0.09);
    const joint = pane.map((p, n) => [p, around[n]!] as const);
    for (let n = 0; n < 4; n++) {
      const [p0, q0] = joint[n]!, [p1, q1] = joint[(n + 1) % 4]!;
      root.face('steel', [q0[0], y - 0.1, q0[1]], [q1[0], y - 0.1, q1[1]], [p1[0], y - 0.1, p1[1]], [p0[0], y - 0.1, p0[1]]);
      root.face('steelDeep', [q1[0], y - 0.1, q1[1]], [q0[0], y - 0.1, q0[1]], [q0[0], y, q0[1]], [q1[0], y, q1[1]]);
    }
    const mid = (n: number, m: number, t: number): P2 => at(t, pane[n]!, pane[m]!);
    slab(root, 'black', pane, y - 0.06, false);
    // Two tubes behind a louvre: dim rim, bright core, and fins that hide most of the light from the side.
    for (const u of [0.27, 0.73]) for (const [f, r, d] of [['lampRim', 0.1, 0.065], ['lampSoft', 0.055, 0.068], ['lamp', 0.022, 0.071]] as const) {
      slab(root, f, [mid(0, 3, u - r), mid(1, 2, u - r), mid(1, 2, u + r), mid(0, 3, u + r)], y - d, false);
    }
    for (let n = 1; n <= FINS; n++) {
      const p = mid(0, 1, n / (FINS + 1)), q = mid(3, 2, n / (FINS + 1)), l = Math.hypot(q[0] - p[0], q[1] - p[1]), ox = (-(q[1] - p[1]) / l) * 0.014, oz = ((q[0] - p[0]) / l) * 0.014;
      slab(root, 'steelDeep', ccw([[p[0] + ox, p[1] + oz], [p[0] - ox, p[1] - oz], [q[0] - ox, q[1] - oz], [q[0] + ox, q[1] + oz]]), y - 0.16, false);
      root.face('dark', [p[0] + ox, y - 0.16, p[1] + oz], [q[0] + ox, y - 0.16, q[1] + oz], [q[0] + ox, y - 0.07, q[1] + oz], [p[0] + ox, y - 0.07, p[1] + oz]);
      root.face('dark', [q[0] - ox, y - 0.16, q[1] - oz], [p[0] - ox, y - 0.16, p[1] - oz], [p[0] - ox, y - 0.07, p[1] - oz], [q[0] - ox, y - 0.07, q[1] - oz]);
    }
    // Collar of the skylight.
    const e = eye[i]!, g = eye[j]!;
    slab(root, 'steelPale', [e, g, b, a], y - 0.22, false);
    root.face('steel', [b[0], y - 0.22, b[1]], [a[0], y - 0.22, a[1]], [a[0], y, a[1]], [b[0], y, b[1]]);
    root.face('steelDeep', [e[0], y - 0.22, e[1]], [g[0], y - 0.22, g[1]], [g[0], y + 0.5, g[1]], [e[0], y + 0.5, e[1]]);
    root.face('cyanSoft', [e[0] * 0.995, y - 0.12, e[1] * 0.995], [g[0] * 0.995, y - 0.12, g[1] * 0.995], [g[0] * 0.995, y - 0.09, g[1] * 0.995], [e[0] * 0.995, y - 0.09, e[1] * 0.995]);
  }
}

export function room(root: Part): void {
  deck(root);
  emblem(root, 0, -2.72, 1.5);
  gap(root);
  WALLS.forEach((w, i) => {
    const p = facing(root, w.az, w.dist);
    if (i === 2 || i === 6) windowWall(p, w.half);
    else if (i === 0 || i === 4) { // display and gate stand here
      p.face('black', [-w.half, 0.3, -0.01], [w.half, 0.3, -0.01], [w.half, 3.4, -0.01], [-w.half, 3.4, -0.01]);
      cladding(p, w.half, 0, 0);
    }
    else cladding(p, w.half, -w.half, w.half);
  });
  ribs(root);
  ceiling(root);
}

/** What blocks light: the same room in plain boxes. */
export function shellPrims(): Prim[] {
  const { half: h, height, gap: g } = ROOM, t = 0.3, out: Prim[] = [
    { kind: 'box', mat: 'floor', min: [-h, g - t, -h], max: [h, g - 0.01, h] },
    { kind: 'box', mat: 'floor', min: [-DECK.half, g, -DECK.half + DECK.cut], max: [DECK.half, -0.03, DECK.half - DECK.cut] },
    { kind: 'box', mat: 'floor', min: [-DECK.half + DECK.cut, g, -DECK.half], max: [DECK.half - DECK.cut, -0.03, DECK.half] },
  ];
  for (const [x0, z0, x1, z1] of [[-h, -h, h, -EYE], [-h, EYE, h, h], [-h, -EYE, -EYE, EYE], [EYE, -EYE, h, EYE]] as const) {
    out.push({ kind: 'box', mat: 'wall', min: [x0, height + 0.01, z0], max: [x1, height + t, z1] });
  }
  WALLS.forEach((w, i) => {
    const wall = (y0: number, y1: number): void => {
      const a = (w.az * Math.PI) / 180, d = w.dist + t / 2 + 0.01;
      out.push({ kind: 'obb', mat: 'wall', center: [Math.sin(a) * d, (y0 + y1) / 2, -Math.cos(a) * d], half: [w.half, (y1 - y0) / 2, t / 2], yawDeg: -w.az });
    };
    if (i === 2 || i === 6) {
      wall(g, WINDOW.low);
      wall(WINDOW.high, height);
    } else wall(g, height);
  });
  return out;
}

/** Baked fixtures: ceiling segments, cornice troughs and the light line around the deck. */
export function roomLights(): BakeLight[] {
  const out: BakeLight[] = [];
  WALLS.forEach((w, i) => {
    const a = (w.az * Math.PI) / 180, s = Math.sin(a), c = -Math.cos(a), at = (d: number, y: number, x = 0): [number, number, number] => [s * d - c * x, y, c * d + s * x];
    out.push({ pos: at(3.5, 3.75), color: 0xdfeaff, intensity: i % 2 === 0 ? 1.15 : 0.85, range: 6.2 });
    for (const x of i % 2 === 0 ? [-1.7, 0, 1.7] : [-0.8, 0.8]) {
      out.push({ pos: at(w.dist - 0.3, 3.62, x), color: 0xc9ddff, intensity: 1.0, range: 1.7 });
      out.push({ pos: at(w.dist - 1.05, -0.12, x), color: 0x35d6ff, intensity: 0.85, range: 1.9 });
    }
  });
  return out;
}
