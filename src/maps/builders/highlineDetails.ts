// Everything that is seen of HIGHLINE: the surfaces of the `bare` prims and the building site around them. Visible faces only: colliders
// and the course come from `highline.ts` alone. What lies deeper than SEAM below a roof belongs to the city (render/SkylineView.ts).
import { CORE, CORE_TOP, CUSHION, CUSHION_RADIUS, DECKS, FLIGHTS, highline, JIB_Y, RAIL_HEIGHT, RAILS, ROOFS, SHAFT, SHAFT_FLOOR, SEAM, STORES, TERRACE, type Deck } from '../highline';
import { container, highlineDressing, shaded } from './highlineDressing';
import { bar, grid, hashed, lattice, plain, quad, ring, slab } from './highlineParts';
import { Frame, horizontal, type Face, type Finish, type Point } from './steelwork';

const STOREY = 4;

export function highlineDetails(emit: Face, fine: boolean): void {
  const f = new Frame(emit, [0, 0, 0], 0, fine);
  tower(f);
  terrace(f);
  stores(f);
  roofs(f);
  for (const d of DECKS) deck(f, d);
  for (const s of FLIGHTS) flight(f, s);
  for (const r of RAILS) railing(f, r);
  crane(f);
  hanging(f);
  hoistMast(f);
  signs(f);
  highlineDressing(f);
  highline.jumpPads.forEach((p) => {
    const g = new Frame(emit, [...p.pos] as Point, 0, fine), d = horizontal(g, 0);
    const go = Math.atan2(p.target[0] - p.pos[0], p.target[2] - p.pos[2]);
    ring(d, 'siteIron', 0, 0, 0.03, p.radius + 0.06, p.radius + 0.34, fine ? 20 : 12);
    for (let i = 0; i < 2; i++) chevron(g, 'route', 0, 0.03, 0, go, p.radius + 0.42 + i * 0.32, 0.3);
  });
}

/** Arrow head flat on the floor, `ahead` metres from the point, looking along `yaw` (0 = +z). */
function chevron(f: Frame, m: Finish, x: number, y: number, z: number, yaw: number, ahead: number, size: number): void {
  const s = Math.sin(yaw), c = Math.cos(yaw), at = (a: number, b: number): Point => [x + a * c + b * s, y, z - a * s + b * c];
  for (const k of [-1, 1]) {
    const q = [at(0, ahead), at(k * size, ahead - size * 0.7), at(k * size, ahead - size * 0.35), at(0, ahead + size * 0.35)];
    f.face(m, ...(k > 0 ? q : q.reverse()));
  }
}

// ---- tower -------------------------------------------------------------------------------------------------------------

/** One bay of the shell, front towards +z: concrete frame with a recess that is empty, bricked up, glazed or behind a net. */
function bay(f: Frame, x: number, y: number, w: number, h: number, kind: number, lit: number, sunny: boolean): void {
  const hw = w / 2 - 0.34, y0 = y + 0.16, y1 = y + h - 0.42, d = 0.62;
  f.panel('concrete', x - w / 2 + 0.17, y + h / 2, 0, 0.34, h);
  f.panel('concrete', x + w / 2 - 0.17, y + h / 2, 0, 0.34, h);
  f.panel('concretePale', x, y + h - 0.21, 0, w - 0.68, 0.42);
  f.panel('concretePale', x, y + 0.08, 0, w - 0.68, 0.16);
  const P = (a: number, b: number, c: number): Point => [x + a, b, c];
  if (kind === 3) { // net, taut in front of the opening
    for (let i = 0; i < 3; i++) f.panel(i % 2 ? 'netBlue' : 'netGreen', x + (i - 1) * hw * 0.667, (y0 + y1) / 2, -0.03 - 0.03 * (i % 2), hw * 0.667, y1 - y0);
    return;
  }
  f.face('concreteDeep', P(-hw, y0, -d), P(-hw, y0, 0), P(hw, y0, 0), P(hw, y0, -d));
  f.face('concreteDeep', P(-hw, y1, 0), P(-hw, y1, -d), P(hw, y1, -d), P(hw, y1, 0));
  f.face('concrete', P(-hw, y0, 0), P(-hw, y0, -d), P(-hw, y1, -d), P(-hw, y1, 0));
  f.face('concrete', P(hw, y0, -d), P(hw, y0, 0), P(hw, y1, 0), P(hw, y1, -d));
  if (kind === 1) { // glazed, still with its frame
    pane(f, x, y0, y1, hw, -d + 0.1, lit, sunny);
    for (const k of [-0.33, 0.33]) f.box('siteIronDeep', x + k * hw * 2, (y0 + y1) / 2, -d + 0.14, 0.07, y1 - y0, 0.08, false);
    f.box('siteIronDeep', x, y0 + (y1 - y0) * 0.36, -d + 0.14, hw * 2, 0.07, 0.08, false);
  } else if (kind === 2) f.panel('brick', x, (y0 + y1) / 2, -d + 0.05, hw * 2, y1 - y0);
  else {
    f.panel('concreteDark', x, (y0 + y1) / 2, -d, hw * 2, y1 - y0);
    if (f.fine) for (const k of [-0.5, 0.4]) f.box('board', x + k * hw * 2 * 0.6, (y0 + y1) / 2, -d + 0.25, 0.09, y1 - y0, 0.09, false); // props
  }
}

/** Pane of a finished storey: it mirrors the morning, or somebody inside has the light on. */
function pane(f: Frame, x: number, y0: number, y1: number, hw: number, z: number, lit: number, sunny: boolean): void {
  const q = (a: number, b: number, c: number, d: number, dz: number): Point[] => [[x + a, c, z + dz], [x + b, c, z + dz], [x + b, d, z + dz], [x + a, d, z + dz]];
  if (lit < 0.4) {
    shaded(f, 'paneWarm', q(-hw, hw, y0, y1, 0), [[0.5, 0.42, 0.36], [0.62, 0.52, 0.46], [1.5, 1.4, 1.2], [1.1, 1, 0.85]]);
    f.panel('siteLampHot', x - 0.3, y1 - 0.24, z + 0.012, 1.1, 0.07);
    // Inside: a table with a lamp, a ladder, a plant.
    f.panel('paneDark', x + 0.75, y0 + 0.42, z + 0.012, 1.3, 0.84);
    f.panel('paneDark', x - 0.95, y0 + 0.75, z + 0.012, 0.42, 1.5);
    if (f.fine) { f.beam('paneDark', x - 0.2, y0, x + 0.12, y1 - 0.5, z + 0.012, 0.06, 0); f.beam('paneDark', x + 0.38, y0, x + 0.12, y1 - 0.5, z + 0.012, 0.06, 0); f.panel('paneDark', x + 0.6, y0 + 1.05, z + 0.012, 0.34, 0.42); }
    return;
  }
  const low = sunny ? [3.2, 1.35, 0.62] as const : [1.3, 0.82, 0.8] as const, high = sunny ? [1.05, 0.8, 0.8] as const : [0.42, 0.55, 0.82] as const;
  shaded(f, 'paneSky', q(-hw, hw, y0, y1, 0), [low, low, high, high]);
  for (const [a, w] of [[-0.9, 0.5], [-0.15, 0.2]] as const) shaded(f, 'paneSky', [[x + a, y0, z + 0.012], [x + a + w, y0, z + 0.012], [x + a + w + 0.9, y1, z + 0.012], [x + a + 0.9, y1, z + 0.012]], sunny ? [[3.6, 1.7, 0.9], [3.6, 1.7, 0.9], [1.6, 1.15, 1], [1.6, 1.15, 1]] : [[1.6, 1.05, 1], [1.6, 1.05, 1], [0.62, 0.78, 1.05], [0.62, 0.78, 1.05]]);
}

function tower(f: Frame): void {
  for (let side = 0; side < 4; side++) {
    const out = [[0, 1], [1, 0], [0, -1], [-1, 0]][side]!, g = new Frame(f.emit, [out[0]! * CORE, 0, out[1]! * CORE], side, f.fine);
    // The terrace covers the foot of the south side, so its shell begins there; elsewhere it goes on below as the city's.
    g.panel('concrete', 0, -SEAM / 2, 0, CORE * 2, SEAM);
    for (let s = 0; s < CORE_TOP / STOREY; s++) for (let b = 0; b < 3; b++) {
      const h = hashed(side * 31 + b, s), top = s >= 9; // the youngest storeys are only frame and nets
      bay(g, (b - 1) * 4, s * STOREY, 4, STOREY, top ? (h < 0.55 ? 3 : 0) : h < 0.5 ? 1 : h < 0.64 ? 2 : h < 0.72 ? 3 : 0, hashed(s + side * 5, b + 40), side < 2);
    }
    // Inside of the shaft: formwork panels with a light at every other storey.
    const i = new Frame(f.emit, [-out[0]! * SHAFT, 0, -out[1]! * SHAFT], side, f.fine);
    for (let s = SHAFT_FLOOR / STOREY; s < CORE_TOP / STOREY; s++) {
      for (let b = 0; b < 3; b++) i.panel(hashed(b + side * 7, s) < 0.4 ? 'concreteDeep' : 'concrete', (b - 1) * 3.2, s * STOREY + 2.1, 0, 3.2, 3.8);
      i.box('siteIronDeep', 0, s * STOREY + 0.1, 0.03, SHAFT * 2, 0.2, 0.06, false);
      if ((s + side) % 2 === 0) { i.box('siteIronDeep', 0, s * STOREY + 2.4, 0.06, 0.8, 0.2, 0.12, false); i.panel('siteLamp', 0, s * STOREY + 2.4, 0.125, 0.7, 0.12); }
    }
  }
  grid(f, 'concreteDeep', -SHAFT, SHAFT, -SHAFT, SHAFT, SHAFT_FLOOR, 3.2);
  // Crown of the wall: the way around the shaft, with a painted inner edge.
  for (const s of [-1, 1]) {
    grid(f, 'screedPale', Math.min(s * CORE, s * SHAFT), Math.max(s * CORE, s * SHAFT), -CORE, CORE, CORE_TOP, 2);
    grid(f, 'screedPale', -SHAFT, SHAFT, Math.min(s * CORE, s * SHAFT), Math.max(s * CORE, s * SHAFT), CORE_TOP, 2);
    quad(f, 'siteYellow', Math.min(s * SHAFT, s * (SHAFT + 0.12)), Math.max(s * SHAFT, s * (SHAFT + 0.12)), -SHAFT, SHAFT, CORE_TOP + 0.006);
    quad(f, 'siteYellow', -SHAFT, SHAFT, Math.min(s * SHAFT, s * (SHAFT + 0.12)), Math.max(s * SHAFT, s * (SHAFT + 0.12)), CORE_TOP + 0.006);
    // Starter bars for the next storey, in bundles at the corners.
    for (const c of [-1, 1]) for (let k = 0; k < (f.fine ? 4 : 2); k++) bar(f, 'primerDeep', [s * (CORE - 0.14), CORE_TOP, c * (CORE - 0.14 - k * 0.2)], [s * (CORE - 0.14), CORE_TOP + 1.1 + 0.3 * hashed(k, c + s), c * (CORE - 0.14 - k * 0.2)], 0.035, 3);
  }
}

// ---- roofs -------------------------------------------------------------------------------------------------------------

function block(f: Frame, r: { x0: number; x1: number; z0: number; z1: number }, y: number, h: number, wall: Finish, top: Finish): void {
  const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, w = r.x1 - r.x0, d = r.z1 - r.z0;
  grid(f, top, r.x0, r.x1, r.z0, r.z1, y, 2);
  for (const [ox, oz, turn, len] of [[cx, r.z1, 0, w], [r.x1, cz, 1, d], [cx, r.z0, 2, w], [r.x0, cz, 3, d]] as const) {
    const g = new Frame(f.emit, [ox, y, oz], turn, f.fine), n = Math.max(1, Math.round(len / 3));
    for (let i = 0; i < n; i++) g.panel(wall, (i + 0.5 - n / 2) * (len / n), -h / 2 - 0.16, 0, len / n, h - 0.32);
    g.box('siteWhite', 0, -0.16, 0.03, len + 0.06, 0.32, 0.06, false); // coping
    g.face('siteWhite', [-len / 2, 0.008, 0.06], [len / 2, 0.008, 0.06], [len / 2, 0.008, -0.16], [-len / 2, 0.008, -0.16]);
  }
}

/** Loose things on the terrace: they give the flat roof a scale and the start some colour. */
function stores(f: Frame): void {
  const { office: o, planks: p, beams: b } = STORES;
  container(f, o, 0, o.y, 'netBlue', 'netBlueDeep', 1, false);
  // Planks in layers on two bearers, a few of them pushed out of line.
  const rows = 5, t = (p.y - 0.12) / rows;
  for (const z of [p.z0 + 0.6, p.z1 - 0.6]) new Frame(f.emit, [(p.x0 + p.x1) / 2, 0.06, z], 0, f.fine).box('board', 0, 0, 0, p.x1 - p.x0, 0.12, 0.14);
  for (let i = 0; i < rows; i++) {
    const k = 0.05 * (hashed(i, 3) - 0.5), y = 0.12 + (i + 0.5) * t;
    new Frame(f.emit, [(p.x0 + p.x1) / 2, y, (p.z0 + p.z1) / 2 + k * 2], 0, f.fine).box(i % 2 ? 'board' : 'boardPale', 0, 0, 0, p.x1 - p.x0 - 0.04 + k, t - 0.025, p.z1 - p.z0 - 0.1);
  }
  // Red beams, the same that lead over the abyss higher up.
  for (let i = 0; i < 5; i++) {
    const x = b.x0 + 0.16 + i * 0.32, low = i % 2 === 0, y = low ? 0.16 : 0.46;
    for (const dy of [-0.13, 0.13]) new Frame(f.emit, [x, y + dy, (b.z0 + b.z1) / 2], 0, f.fine).box('primer', 0, 0, 0, 0.26, 0.04, b.z1 - b.z0);
    new Frame(f.emit, [x, y, (b.z0 + b.z1) / 2], 0, f.fine).box('primerDeep', 0, 0, 0, 0.05, 0.24, b.z1 - b.z0 - 0.04);
  }
}

/** Cooling unit on a roof: louvred sides, two fans on top. */
function unit(f: Frame, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number): void {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0, h = y1 - y0;
  for (const [ox, oz, turn, len] of [[cx, z1, 0, w], [x1, cz, 1, d], [cx, z0, 2, w], [x0, cz, 3, d]] as const) {
    const g = new Frame(f.emit, [ox, y0, oz], turn, f.fine);
    g.panel('siteIronDeep', 0, h / 2, 0, len, h);
    g.panel('siteWhite', 0, h - 0.16, 0.01, len, 0.32);
    g.panel('siteWhite', 0, 0.1, 0.01, len, 0.2);
    for (let i = 0; i < (f.fine ? 6 : 3); i++) g.box('galvanised', 0, 0.35 + ((h - 0.8) * (i + 0.5)) / (f.fine ? 6 : 3), 0.02, len - 0.2, 0.09, 0.04, false);
  }
  quad(f, 'galvanised', x0, x1, z0, z1, y1);
  const long = d > w ? d : w, r = Math.min(w, d) * 0.36;
  for (const k of [-0.25, 0.25]) ring(horizontal(f, y1), 'siteIronDeep', cx + (d > w ? 0 : k * long), -(cz + (d > w ? k * long : 0)), 0.01, 0, r, 12);
}

function roofs(f: Frame): void {
  const { b, c, e } = ROOFS;
  block(f, b, b.y, SEAM, 'brick', 'gravel');
  block(f, { x0: -36, x1: -29, z0: -8, z1: 0 }, 9, 3, 'concretePale', 'gravel');
  block(f, c, c.y, SEAM, 'concretePale', 'gravel');
  block(f, e, e.y, SEAM, 'concrete', 'gravel');
  block(f, { x0: -36, x1: -26, z0: 7, z1: 13 }, 44, 2, 'concretePale', 'gravel');
  unit(f, -29.4, -26.2, 1.2, 6.4, 6, 7.9);
  unit(f, -32.6, -29.8, -36.6, -33.4, 11, 12.6);
  unit(f, -30.4, -27.6, 17, 19.8, 42, 43.7);
  // Walkway plates across the gravel lead from edge to edge.
  for (const [x0, x1, z0, z1, y] of [[-29, -22, 3, 5, 6], [-28.4, -22, -8, -6.2, 6], [-35.4, -33.4, -8, -0.2, 9], [-34.4, -32.4, -34, -28.2, 11], [-34.4, -28.8, -31, -29, 11]] as const) grid(f, 'screedPale', x0, x1, z0, z1, y + 0.012, 1);
}

function terrace(f: Frame): void {
  const T = TERRACE;
  block(f, T, 0, SEAM, 'concretePale', 'screed');
  // Air cushion for the leap: rings that are seen from fifty metres up.
  const d = plain(horizontal(f, 0)), n = f.fine ? 32 : 18, R = CUSHION_RADIUS;
  ([['primer', 0, 0.7], ['siteWhite', 0.7, 1.5], ['primer', 1.5, 2.4], ['siteWhite', 2.4, 3.3], ['route', 3.3, R]] as const).forEach(([m, a, b]) => ring(d, m, CUSHION[0], -CUSHION[2], 0.014, a, b, n));
  for (let i = 0; i < 4; i++) chevron(f, 'route', 7.2, 0.016, 13.5 - i * 1.6, Math.PI, 0, 0.5);
}

// ---- the way -----------------------------------------------------------------------------------------------------------

function deck(f: Frame, d: Deck): void {
  const { x0, x1, z0, z1, y, t } = d, w = x1 - x0, l = z1 - z0, alongX = w > l, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  if (d.kind === 'slab') {
    slab(f, 'screedPale', 'concrete', x0, x1, z0, z1, y, t, 2);
    edge(f, x0, x1, z0, z1, y);
  } else if (d.kind === 'hung') {
    slab(f, 'screedPale', 'concretePale', x0, x1, z0, z1, y, t, 1.7);
    edge(f, x0, x1, z0, z1, y);
  } else if (d.kind === 'plank') {
    const n = Math.max(2, Math.round((alongX ? l : w) / 0.3)), cut = Math.max(1, Math.round((alongX ? w : l) / 3));
    for (let i = 0; i < n; i++) for (let k = 0; k < cut; k++) {
      const a = (alongX ? z0 : x0) + ((alongX ? l : w) * i) / n, b = a + (alongX ? l : w) / n - 0.025, p = (alongX ? x0 : z0) + ((alongX ? w : l) * k) / cut, q = p + (alongX ? w : l) / cut;
      slab(f, hashed(i, k + cx) < 0.5 ? 'board' : 'boardPale', 'board', alongX ? p : a, alongX ? q : b, alongX ? a : p, alongX ? b : q, y - 0.02 * hashed(k, i + cz) + 0.01, 0.06, 9);
    }
    for (let k = 0; k <= cut; k++) { // brackets at the wall
      const p = (alongX ? x0 : z0) + 0.2 + (((alongX ? w : l) - 0.4) * k) / cut, s = alongX ? Math.sign(cz) : Math.sign(cx), foot = alongX ? [p, y - 0.95, s * CORE] : [s * CORE, y - 0.95, p];
      bar(f, 'siteYellow', alongX ? [p, y - 0.09, s * CORE] : [s * CORE, y - 0.09, p], alongX ? [p, y - 0.09, s > 0 ? z1 : z0] : [s > 0 ? x1 : x0, y - 0.09, p], 0.08);
      bar(f, 'siteYellow', foot as Point, alongX ? [p, y - 0.12, s > 0 ? z1 : z0] : [s > 0 ? x1 : x0, y - 0.12, p], 0.06);
    }
  } else if (d.kind === 'beam') {
    // Rolled girder: broad top flange, web, lower flange; glowing tips show where the edge is.
    slab(f, 'primer', 'primerDeep', x0, x1, z0, z1, y, 0.05, 2);
    slab(f, 'primerDeep', 'primerDeep', x0, x1, z0, z1, y - 0.31, 0.05, 6);
    if (alongX) slab(f, 'primer', 'primer', x0, x1, cz - 0.04, cz + 0.04, y - 0.05, 0.26, 9);
    else slab(f, 'primer', 'primer', cx - 0.04, cx + 0.04, z0, z1, y - 0.05, 0.26, 9);
    for (const s of [0, 1]) quad(f, 'route', alongX ? x0 : s ? x1 - 0.05 : x0, alongX ? x1 : s ? x1 : x0 + 0.05, alongX ? (s ? z1 - 0.05 : z0) : z0, alongX ? (s ? z1 : z0 + 0.05) : z1, y + 0.006);
    // Rivets and stiffeners, seen from beside and below.
    if (f.fine) for (let i = 1, n = Math.round((alongX ? w : l) / 1.5); i < n; i++) { const p = (alongX ? x0 : z0) + ((alongX ? w : l) * i) / n; new Frame(f.emit, alongX ? [p, y - 0.18, cz] : [cx, y - 0.18, p], 0, true).box('primerDeep', 0, 0, 0, alongX ? 0.04 : w - 0.04, 0.26, alongX ? l - 0.04 : 0.04, false); }
  } else if (d.kind === 'glass') {
    // Panes are drawn by CourseView; here the frame that carries them.
    for (let i = 0; i <= 2; i++) { const x = x0 + 0.05 + ((w - 0.1) * i) / 2; slab(f, 'siteWhite', 'galvanised', x - 0.05, x + 0.05, z0, z1, y + 0.004, 0.14, 9); }
    for (const z of [z0 + 0.05, z1 - 0.05]) slab(f, 'siteWhite', 'galvanised', x0, x1, z - 0.05, z + 0.05, y + 0.004, 0.14, 9);
  } else {
    const mesh = plain(f);
    // Open grating: real bars with air between them, so the street shows through.
    const n = Math.round((alongX ? w : l) / (f.fine ? 0.15 : 0.24)), pitch = (alongX ? w : l) / n, bw = pitch * 0.4;
    for (let i = 0; i < n; i++) {
      const a = (alongX ? x0 : z0) + (i + 0.5) * pitch;
      const q = alongX ? [a - bw / 2, a + bw / 2, z0 + 0.06, z1 - 0.06] as const : [x0 + 0.06, x1 - 0.06, a - bw / 2, a + bw / 2] as const;
      quad(mesh, 'grating', ...q, y);
      quad(f, 'galvanisedDeep', ...q, y - 0.03, true);
    }
    for (const s of [0, 0.5, 1]) {
      const c = alongX ? z0 + 0.04 + (l - 0.08) * s : x0 + 0.04 + (w - 0.08) * s;
      slab(mesh, s === 0.5 ? 'grating' : 'siteYellow', 'galvanisedDeep', alongX ? x0 : c - 0.04, alongX ? x1 : c + 0.04, alongX ? c - 0.04 : z0, alongX ? c + 0.04 : z1, y + 0.005, s === 0.5 ? 0.05 : 0.16, 9);
    }
  }
}

/** Painted line around an open slab. */
function edge(f: Frame, x0: number, x1: number, z0: number, z1: number, y: number): void {
  const k = 0.12, h = y + 0.007;
  quad(f, 'siteYellow', x0, x1, z0, z0 + k, h);
  quad(f, 'siteYellow', x0, x1, z1 - k, z1, h);
  quad(f, 'siteYellow', x0, x0 + k, z0 + k, z1 - k, h);
  quad(f, 'siteYellow', x1 - k, x1, z0 + k, z1 - k, h);
}

function flight(f: Frame, s: (typeof FLIGHTS)[number]): void {
  const n = Math.round((s.y1 - s.y0) / 0.2), alongX = s.up[1] === 'x', back = s.up[0] === '-', a0 = alongX ? s.x0 : s.z0, a1 = alongX ? s.x1 : s.z1, run = (a1 - a0) / n;
  const [c0, c1] = alongX ? [s.z0, s.z1] : [s.x0, s.x1], at = (a: number, y: number, c: number): Point => (alongX ? [a, y, c] : [c, y, a]);
  for (let i = 0; i < n; i++) {
    const p = back ? a1 - (i + 1) * run : a0 + i * run, y = s.y0 + ((s.y1 - s.y0) * (i + 1)) / n;
    const [x0, x1, z0, z1] = alongX ? [p, p + run, c0 + 0.08, c1 - 0.08] : [c0 + 0.08, c1 - 0.08, p, p + run];
    slab(plain(f), 'grating', 'galvanisedDeep', x0, x1, z0, z1, y, 0.05, 9);
    const nose = back ? p + run : p; // light nosing
    quad(f, 'siteYellow', alongX ? Math.min(nose, nose + (back ? -0.05 : 0.05)) : x0, alongX ? Math.max(nose, nose + (back ? -0.05 : 0.05)) : x1, alongX ? z0 : Math.min(nose, nose + (back ? -0.05 : 0.05)), alongX ? z1 : Math.max(nose, nose + (back ? -0.05 : 0.05)), y + 0.005);
  }
  const foot = back ? a1 : a0, head = back ? a0 : a1;
  for (const c of [c0 + 0.05, c1 - 0.05]) for (const k of [0, 0.16]) bar(f, 'siteYellowDeep', at(foot, s.y0 - k, c), at(head, s.y1 - k, c), 0.09);
}

function railing(f: Frame, r: (typeof RAILS)[number]): void {
  const len = Math.hypot(r.x1 - r.x0, r.z1 - r.z0), n = Math.max(1, Math.round(len / (f.fine ? 1.8 : 3))), at = (t: number, h: number): Point => [r.x0 + (r.x1 - r.x0) * t, r.y0 + (r.y1 - r.y0) * t + h, r.z0 + (r.z1 - r.z0) * t];
  for (let i = 0; i <= n; i++) bar(f, 'siteYellow', at(i / n, 0), at(i / n, RAIL_HEIGHT), 0.05);
  bar(f, 'siteYellow', at(0, RAIL_HEIGHT - 0.02), at(1, RAIL_HEIGHT - 0.02), 0.06);
  bar(f, 'siteWhite', at(0, 0.58), at(1, 0.58), 0.04);
  bar(f, 'boardPale', at(0, 0.09), at(1, 0.09), 0.035);
}

// ---- machines ----------------------------------------------------------------------------------------------------------

function crane(f: Frame): void {
  lattice(f, 'siteYellow', [0, SHAFT_FLOOR, 0], [0, 58, 0], 0.8, f.fine ? 2.4 : 4.8);
  const y = JIB_Y;
  // Jib: the walkway is its lower chord, two rods and a ridge hang it to the head of the mast.
  for (const x of [-0.7, 0.7]) bar(f, 'siteYellow', [x, y - 0.12, 2.5], [x, y - 0.12, 19], 0.14);
  bar(f, 'siteYellow', [0, y - 1.3, 2.5], [0, y - 1.3, 19], 0.14);
  const n = f.fine ? 12 : 7;
  for (let i = 0; i < n; i++) {
    const a = 2.5 + (16.5 * i) / n, b = 2.5 + (16.5 * (i + 1)) / n, m = (a + b) / 2;
    for (const x of [-0.7, 0.7]) { bar(f, 'siteYellow', [x, y - 0.12, a], [0, y - 1.3, m], 0.07); bar(f, 'siteYellow', [0, y - 1.3, m], [x, y - 0.12, b], 0.07); }
  }
  for (const x of [-1.6, 1.6]) bar(f, 'siteYellow', [x, y - 0.1, 19], [x, y - 0.1, 22], 0.1);
  for (const x of [-0.9, 0.9]) for (const z of [10.5, 19]) bar(f, 'siteIronDeep', [x, y, z], [x * 0.3, 58, 0.5], 0.05, 3);
  // Counter jib with its weights, clear of the pad that throws up beside the mast.
  for (const x of [-1.7, 1.7]) { bar(f, 'siteYellow', [x, y + 4.4, -0.6], [x, y + 4.4, -13], 0.16); bar(f, 'siteIronDeep', [x * 0.5, 58, 0], [x, y + 4.4, -12], 0.05, 3); }
  for (let i = 0; i < 6; i++) bar(f, 'siteYellow', [i % 2 ? 1.7 : -1.7, y + 4.4, -1 - i * 2], [i % 2 ? -1.7 : 1.7, y + 4.4, -3 - i * 2], 0.09);
  for (let i = 0; i < 4; i++) new Frame(f.emit, [0, y + 3.6, -10.4 - i * 0.72], 0, f.fine).box('concretePale', 0, 0, 0, 3.1, 2.4, 0.62);
  // Head with a lamp, and the cab beside the mast.
  new Frame(f.emit, [0, 58.2, 0], 0, f.fine).box('siteYellow', 0, 0, 0, 1.7, 0.4, 1.7);
  new Frame(f.emit, [0, 58.6, 0], 0, f.fine).box('siteLamp', 0, 0, 0, 0.3, 0.4, 0.3);
  const cab = new Frame(f.emit, [-1.75, y + 4.2, 0.9], 0, f.fine);
  cab.box('siteWhite', 0, 0, 0, 1.4, 1.9, 1.8);
  cab.panel('paneSky', 0, 0.2, 0.91, 1.15, 1.2);
  // Tip: a painted frame says where the leap begins.
  for (let i = 0; i < 3; i++) chevron(f, 'route', 0, y + 0.02, 20 + i * 0.55, 0, 0, 0.42);
  quad(f, 'route', -1.6, 1.6, 21.86, 21.96, y + 0.014);
}

/** The hanging slabs: four ropes each to a hook, and a second jib above that carries them. */
function hanging(f: Frame): void {
  const top = 27;
  for (const d of DECKS) if (d.kind === 'hung') {
    const cx = (d.x0 + d.x1) / 2, cz = (d.z0 + d.z1) / 2, hook: Point = [cx, d.y + 6.5, cz];
    for (const x of [d.x0 + 0.3, d.x1 - 0.3]) for (const z of [d.z0 + 0.3, d.z1 - 0.3]) bar(f, 'siteIronDeep', [x, d.y, z], hook, 0.045, 3);
    new Frame(f.emit, [cx, d.y + 6.7, cz], 0, f.fine).box('siteYellow', 0, 0, 0, 0.5, 0.6, 0.3);
    bar(f, 'siteIronDeep', [cx, d.y + 7, cz], [cx, top, cz], 0.06, 3);
    new Frame(f.emit, [cx, top, cz], 0, f.fine).box('siteIron', 0, 0, 0, 1, 0.3, 0.8);
  }
  lattice(f, 'primer', [-34, top + 0.8, -4], [-34, top + 0.8, -31], 0.75, f.fine ? 2.2 : 4.5);
  lattice(f, 'primer', [-34, 9, -2.2], [-34, top + 5, -2.2], 0.6, f.fine ? 2 : 4);
  for (const z of [-14, -28]) bar(f, 'siteIronDeep', [-34, top + 5, -2.2], [-34, top + 1.4, z], 0.06, 3);
}

function hoistMast(f: Frame): void {
  // Beside the deck, so the platform has air on three sides.
  lattice(f, 'primer', [9.75, 8, -14], [9.75, 45, -14], 0.4, f.fine ? 1.8 : 3.6);
  for (const y of [20.4, 38.4]) bar(f, 'siteIron', [9.4, y - 0.7, -13.6], [CORE, y - 0.7, -9], 0.12);
  bar(f, 'siteIron', [9.75, 8, -14], [CORE, 4.5, -6], 0.16);
}

/** Heights as large numbers on the walls, in metres above the terrace. */
function signs(f: Frame): void {
  const put = (x: number, y: number, z: number, turn: number, value: string): void => {
    const g = new Frame(f.emit, [x, y, z], turn, f.fine);
    g.box('siteWhite', 0, 0, 0.03, 0.6 * value.length + 0.5, 1.3, 0.06, false);
    g.number(value, 0, 0, 0.066, 0.8);
  };
  put(4, 8.3, -CORE, 2, '6');
  put(-4, 22.3, -CORE, 2, '20');
  put(4, 40.3, -CORE, 2, '38');
  put(-CORE, 40.3, 4, 3, '38');
}
