// Streets, alleys, facades, crossing and underpass of the RAIN DISTRICT. `g` is the frame of one quarter: house `k` stands
// north-east of the crossing, street `k` runs along its west front, street `k + 1` along its south front.
import { DEEP_Y, FACADE_TOP, ROOM_Y, TUNNEL } from '../district';
import { Frame, horizontal, type Finish, type Point } from './steelwork';
import {
  aircon, awning, bladeSign, board, cable, mark, paperLantern, pane, pipeRun, polygon, puddle, script, shutter, STREETS, streetSign, stripLight, stroke, tube,
} from './districtParts';
import { block, course, jamb, place, signs } from './templeParts';

/** Repeatable pick 0..1 for windows and wear. */
const pick = (a: number, b: number): number => {
  const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return v - Math.floor(v);
};
const TRADE: readonly Finish[] = ['clothCoral', 'clothTeal', 'clothCream', 'clothViolet'];
const NEON: readonly Finish[] = ['tubeCoral', 'tubeCyan', 'neon', 'tubeViolet'];

/** Trim around an opening in an upper wall: `l`..`r`, `y0`..`y1`; `door` leaves the threshold free. */
function opening(f: Frame, l: number, r: number, y0: number, y1: number, door: boolean, light: Finish): void {
  for (const x of [l, r]) jamb(f, 'frame', x, door ? y0 : y0 - 0.12, y1 + 0.16, 0.16, 0.07);
  block(f, 'frame', (l + r) / 2, y1, y1 + 0.16, r - l + 0.16, 0.12);
  f.panel(light, (l + r) / 2, y1 + 0.08, 0.124, r - l - 0.3, 0.05);
  if (!door) block(f, 'cladPale', (l + r) / 2, y0 - 0.14, y0, r - l + 0.36, 0.16);
}

/** Light and shade of a shop window by trade: warm kitchen, cold neon tubes, work light, arcade. */
const SHOP: ReadonlyArray<readonly [Point, Point]> = [
  [[0.1, 0.045, 0.022], [0.66, 0.36, 0.14]], [[0.02, 0.055, 0.09], [0.2, 0.5, 0.68]],
  [[0.07, 0.05, 0.026], [0.56, 0.42, 0.22]], [[0.05, 0.02, 0.1], [0.4, 0.16, 0.74]],
];

/** Shop window: the light stands high behind dark mullions, so that nobody in front of it drowns in it. */
function shopFront(f: Frame, x: number, w: number, k: number, top: number): void {
  block(f, 'cladDeep', x, 0, 0.55, w + 0.3, 0.1, 0, true);
  f.panel('frame', x, 1.6, 0.014, w + 0.24, 2.1);
  const [low, high] = SHOP[k]!, n = f.fine ? 4 : 2;
  const glass = (u0: number, u1: number, v0: number, v1: number, z: number, a: Point, b: Point): void =>
    f.emit('trim', [1, 1, 1], ([[u0, v0], [u1, v0], [u1, v1], [u0, v1]] as const).map(([u, v]) => f.at(u, v, z)), [a, a, b, b]);
  for (let i = 0; i < n; i++) {
    const a = x - w / 2 + (w * i) / n + 0.05, b = a + w / n - 0.1;
    glass(a, b, 0.62, 1.72, 0.02, low, low.map((q, j) => (q + high[j]!) / 2.6) as Point);
    glass(a, b, 1.72, 2.58, 0.02, low.map((q, j) => (q + high[j]!) / 2.6) as Point, high);
  }
  if (f.fine) { // shelf with bottles and boxes, a counter below
    f.panel('pitch', x, 1.62, 0.026, w - 0.1, 0.05);
    for (let i = 0; i < 9; i++) {
      const c = x - w / 2 + 0.26 + ((w - 0.52) * i) / 8, h = 0.14 + 0.3 * pick(i, k);
      f.panel('pitch', c, 1.64 + h / 2, 0.024, 0.09 + 0.16 * pick(k, i), h);
    }
    f.panel('pitch', x, 0.78, 0.024, w - 0.1, 0.34);
  }
  board(f, NEON[k]!, [k, k + 2, k + 5, k + 3], x, top - 0.27, w * 0.86, 0.5);
}

/** Fronts of house `k` towards its two streets. */
export function fronts(g: Frame, k: number): void {
  const next = (k + 1) % 4;
  // West front, local x = world z of the authored quarter (-16.5 .. -4.5).
  const w = place(g, 4.5, 0, 0, 3);
  shopFront(w, -7.1, 3.6, k, 3.55);
  shutter(w, -14.5, 0, 2.5, 2.5);
  board(w, STREETS[k]!.tone, [k + 1, k + 4, k], -14.5, 3.25, 2.4, 0.6);
  f_door(w, -11, k);
  aircon(w, -12.4, 3.05);
  opening(w, -8.3, -5.3, ROOM_Y, 6.6, true, 'neonDim');
  opening(w, -11.6, -9, ROOM_Y, 6.6, true, STREETS[k]!.dim);
  pane(w, pick(k, 3) > 0.4 ? 'paneWarm' : 'paneCool', -14.2, 5.7, 1.7, 1.3);
  bladeSign(w, NEON[(k + 2) % 4]!, [k + 2, k, k + 5], -12.55, 4.85, 7.1);
  streetSign(w, k, -15.75, 5.7, 0, 0.56);
  // South front, local x = world x (4.5 .. 16.5).
  const s = place(g, 0, 0, -4.5, 0);
  shopFront(s, 6.75, 3, next, 3.75);
  awning(s, TRADE[k]!, 'clothCream', 5.1, 8.4, 3.05, 0.95);
  shutter(s, 10.3, 0, 2.2, 2.5);
  aircon(s, 12.2, 3);
  opening(s, 5.5, 8.2, 5, 6.6, false, 'paneDim');
  opening(s, 9, 11.6, ROOM_Y, 6.6, true, STREETS[next]!.dim);
  bladeSign(s, NEON[(k + 3) % 4]!, [k + 6, k + 1, k + 3], 12.35, 4.85, 7.1);
  streetSign(s, next, 13.7, 5.75, 0, 0.62);
  pane(s, pick(k, 9) > 0.5 ? 'paneWarm' : 'paneDim', 15.4, 5.7, 1.3, 1.3);
  // Way up: lit portal with chevrons over the stairs.
  for (const x of [13.7, 16.1]) jamb(s, 'frame', x, 0, 3.15, 0.18, 0.1);
  block(s, 'pitch', 14.9, 3.02, 3.66, 2.6, 0.16);
  for (const x of [14.3, 14.9, 15.5]) for (const q of signs) stroke(s, 'neon', x, 3.5, x + q * 0.19, 3.24, 0.168, 0.075);
  // Cornice and roof line of both fronts; the tube on the edge is dim: it is at eye level for the roofs.
  for (const [f, a, b, id] of [[w, -16.5, -4.5, k], [s, 4.5, 16.5, next]] as const) {
    course(f, 'frame', a, b, 7.02, 0.12, 0.1);
    course(f, 'cladPale', a, b, 7.36, 0.14, 0.12);
    f.panel(STREETS[id]!.dim, (a + b) / 2, 7.25, 0.012, b - a - 0.5, 0.05);
    course(f, 'cladDeep', a, a === 4.5 ? 13.5 : b, 0, 0.28, 0.05);
    course(f, 'frameDark', a, b, 3.72, 0.2, 0.06);
  }
  for (const [f, x] of [[w, -16.2], [s, 16.32], [w, -4.75], [s, 4.78]] as const) pipeRun(f, 'enamel', x, 0.1, 7, 0.06);
}

function f_door(f: Frame, x: number, k: number): void {
  f.panel('frame', x, 1.18, 0.014, 1.3, 2.36);
  f.panel('cladPlum', x, 1.12, 0.022, 1.06, 2.2, 0.05);
  f.panel('paneDim', x, 1.72, 0.028, 0.6, 0.55, 0.05);
  f.panel('chrome', x + 0.4, 1.05, 0.03, 0.06, 0.3);
  block(f, 'pitch', x, 2.45, 2.75, 1.2, 0.1);
  if (f.fine) script(f, NEON[(k + 1) % 4]!, [k + 3, k + 5], x, 2.6, 0.108, 0.2);
  else f.panel(NEON[(k + 1) % 4]!, x, 2.6, 0.108, 0.7, 0.06);
}

/** Rear walls of the house and the outer facades around the alleys. */
export function alleys(g: Frame, k: number): void {
  const e = place(g, 16.5, 0, 0, 1); // local x = -z: 4.5 .. 16.5
  const n = place(g, 0, 0, -16.5, 2); // local x = -x: -16.5 .. -4.5
  for (const f of [e, n]) {
    const a = f === e ? 4.5 : -16.5;
    course(f, 'cladDeep', a, a + 12, 0, 0.5, 0.05);
    course(f, 'frame', a, a + 12, 7.3, 0.2, 0.1);
  }
  // East: under the fire escape a mural, pipes and a service door.
  f_door(e, 6.1, k);
  for (const x of e.fine ? [7.5, 7.75] : [7.5]) pipeRun(e, x > 7.6 ? 'copper' : 'enamel', x, 0.1, 3.9, 0.07);
  mural(e, k, 10.4, 1.62);
  aircon(e, 13.4, 3);
  shutter(e, 14.8, 0, 2, 2.2);
  opening(e, 12, 15, ROOM_Y, 6.6, true, 'neonDim');
  // North: the open window above, crates of light below it, a row of small panes.
  opening(n, -8.4, -5.6, ROOM_Y, 6.6, true, 'neonDim');
  pane(n, 'paneCool', -13.4, 5.6, 2.2, 1.2, 2);
  pane(n, 'paneDim', -14.6, 1.9, 1.6, 1.1, 2);
  pipeRun(n, 'copper', -11.6, 0.1, 7.2, 0.08);
  if (n.fine) pipeRun(n, 'enamel', -11.9, 0.1, 7.2, 0.05);
  board(n, NEON[k]!, [k + 4, k + 1, k + 6], -7, 3.2, 2.4, 0.56);
  aircon(n, -9.6, 5.3);
  mark(n, k, -7, 1.5, 0.012, 0.75, 'roadPaint');

  // Outer facades: a dense block of flats, lit here and there.
  const o = place(g, 21.5, 0, 0, 3); // local x = z
  for (const side of signs) {
    const a = side < 0 ? -21.5 : 4.5, b = a + 17;
    course(o, 'cladDeep', a, b, 0, 0.6, 0.07);
    course(o, 'frame', a, b, 3.35, 0.16, 0.12);
    course(o, 'cladPale', a, b, FACADE_TOP - 0.34, 0.34, 0.16);
    for (const i of [0, 2, 3, 5]) jamb(o, i % 5 ? 'clad' : 'frame', a + 0.2 + (i * 16.6) / 5, 0.6, FACADE_TOP - 0.34, 0.34, 0.12);
    for (let i = 0; i < 5; i++) {
      const x = a + 0.2 + 16.6 * ((i + 0.5) / 5);
      const flight = side < 0 && x > -15.4 && x < -5.8; // fire escape in front
      for (const [row, y] of [[0, 1.9], [1, 4.75], [2, 7.2]] as const) {
        const v = pick(i + side * 3 + k * 7, row * 5 + 1);
        if (row === 0 && (!g.fine || flight || v > 0.62)) continue;
        pane(o, v < 0.2 ? 'paneWarm' : v < 0.4 ? 'paneDim' : v < 0.6 ? 'paneCool' : 'paneDark', x, y, row ? 1.9 : 1.5, row === 1 ? 1.25 : 1.1);
        if (row === 1 && v > 0.72) aircon(o, x + 1.2, y - 0.5);
      }
    }
    // Posters at eye level, pasted over each other.
    if (o.fine) for (const [i, u, v] of [[0, 2.3, 1.75], [1, 3.1, 1.6], [2, 14.4, 1.7]] as const) {
      o.panel(TRADE[(i + k) % 4]!, a + u, v, 0.014 + i * 0.002, 0.72, 1.05);
      script(o, 'rubber', [k + i, i + 2 + (side + 1) / 2], a + u, v, 0.02 + i * 0.002, 0.3, true);
    }
    pipeRun(o, 'enamel', a + (side < 0 ? 0.55 : 16.4), 0.1, FACADE_TOP - 0.4, 0.09);
  }
  if (g.fine) for (const [x, m] of [[17.2, 'clothCoral'], [18.1, 'clothCream'], [19, 'clothTeal']] as const) washing(g, x, k % 2 ? 'clothViolet' : m);
}

/** Laundry on a line across the alley, high above the heads. */
function washing(g: Frame, x: number, m: Finish): void {
  for (const s of signs) {
    const p: Point[] = [[x, 4.7, 9.4 + s * 0.012], [x + 0.62, 4.75, 9.4 + s * 0.012], [x + 0.6, 5.6, 9.4 + s * 0.012], [x + 0.02, 5.62, 9.4 + s * 0.012]];
    g.face(m, ...(s > 0 ? p : p.reverse()));
  }
}

/** Painted fish, waves and a sun: one motif per alley, all from the same strokes. */
function mural(f: Frame, k: number, x: number, y: number): void {
  const a = TRADE[k]!, b = TRADE[(k + 1) % 4]!;
  f.panel('cladDeep', x, y, 0.012, 4.2, 2.5, 0.3);
  const poly = (m: Finish, pts: readonly (readonly [number, number])[], z = 0.018): void => f.face(m, ...pts.map(([u, v]): Point => [x + u, y + v, z]));
  poly(b, polygon(f.fine ? 14 : 8, 0.95, 0.35, 0.72));
  poly(a, [[-1.7, -0.1], [-0.6, -0.62], [0.5, -0.42], [1.2, 0], [0.5, 0.34], [-0.6, 0.42]], 0.022);
  poly(a, [[1.05, 0], [1.75, -0.5], [1.55, 0], [1.75, 0.5]], 0.022);
  poly('linePaint', polygon(6, -1.1, 0.02, 0.11), 0.027);
  for (let i = 0; i < 3; i++) stroke(f, 'linePaint', -0.5 + i * 0.42 + x, y - 0.36 + i * 0.03, -0.38 + i * 0.42 + x, y + 0.28 - i * 0.03, 0.027, 0.05);
  for (let i = 0; i < 6; i++) stroke(f, b, x - 1.8 + i * 0.6, y - 0.98 + (i % 2) * 0.16, x - 1.2 + i * 0.6, y - 0.98 + ((i + 1) % 2) * 0.16, 0.02, 0.1);
}

/** Road surface and fittings of the street that leaves the crossing to the north of the quarter frame (street `k`). */
export function road(g: Frame, k: number): void {
  const top = horizontal(g, 0); // local (x, y) = (x, -z)
  for (const s of signs) { // paved strip in front of the houses, with a kerb line
    const n = g.fine ? 5 : 3;
    for (let i = 0; i < n; i++) top.panel('kerb', s * 3.98, 4.5 + (12 / n) * (i + 0.5), 0.008, 1.04, 12 / n - 0.04);
    top.panel('linePaint', s * 3.36, 10.5, 0.01, 0.08, 12);
  }
  for (let i = k % 2; i < 4; i++) top.panel('linePaint', 0, 9.4 + i * 3.1, 0.009, 0.12, 1.3);
  if (k % 2 === 0) for (let i = 0; i < 6; i++) top.panel('linePaint', -2.75 + i * 1.1, 6, 0.01, 0.56, 1.5);
  tube(top, 'roadPaint', STREETS[k]!.outline(0, 17.6, 1.5), 0.011, 0.14);
  mark(top, k, 0, 17.6, 0.011, 1, 'roadPaint');
  manhole(top, 1.9, k % 2 ? 13.4 : 8.2);
  manhole(top, -2.2, 19.4);

  // Mouth of the street: barrier, gantry and the sign that is seen from the crossing. Beyond it only the sky.
  const m = place(g, 0, 0, -21.5, 0);
  for (let i = 0; i < 4; i++) {
    const x = -3.3 + i * 2.2;
    m.box('cladDeep', x, 0.4, -0.25, 2.1, 0.8, 0.4, true);
    m.panel(i % 2 ? 'roadPaint' : 'linePaint', x, 0.52, -0.045, 1.7, 0.16);
  }
  for (const s of signs) {
    m.box('frame', s * 4.3, 3.6, -0.25, 0.34, 7.2, 0.4, true);
    m.panel(STREETS[k]!.dim, s * 4.3, 4.6, -0.045, 0.08, 4.4);
  }
  m.box('frame', 0, 6.1, -0.25, 8.6, 0.26, 0.36, true);
  m.box('frame', 0, 7.1, -0.25, 8.6, 0.16, 0.3, true);
  if (g.fine) for (let i = 0; i < 6; i++) m.beam('frameDark', -3.6 + i * 1.2 + (i > 2 ? 1.2 : 0), i % 2 ? 6.2 : 7.05, -2.4 + i * 1.2 + (i > 2 ? 1.2 : 0) - 0.2, i % 2 ? 7.05 : 6.2, -0.25, 0.08, 0.1);
  streetSign(m, k, 0, 6.9, -0.12, 1.45);
}

function manhole(top: Frame, x: number, y: number): void {
  top.face('zinc', ...polygon(top.fine ? 12 : 8, x, y, 0.42).map(([a, b]): Point => [a, b, 0.009]));
  if (top.fine) for (const d of [-0.18, 0, 0.18]) top.panel('pitch', x, y + d, 0.013, 0.5, 0.06);
}

/** Delivery van: body panels over the collision box x 2.3..4.4, z -16.6..-12, nose to the south. */
export function van(g: Frame, k: number): void {
  const m: Finish = k ? 'clothTeal' : 'clothCream';
  const l = place(g, 2.42, 0, 0, 3), r = place(g, 4.28, 0, 0, 1); // local x = z and -z
  for (const [f, s] of [[l, 1], [r, -1]] as const) {
    f.panel(m, s * -14.75, 1.28, 0.05, 3.3, 1.7, 0.1);
    f.panel(m, s * -12.62, 0.95, 0.05, 0.85, 1.02, 0.06);
    f.panel('paneDark', s * -12.66, 1.82, 0.05, 0.86, 0.6, 0.12);
    f.panel('frameDark', s * -14.3, 0.36, 0.045, 4.4, 0.14);
    for (const z of [-15.6, -12.95]) {
      f.lathe('z', [s * z, 0.36, 0.03], f.fine ? 12 : 8, [[0, 0.37, 'rubber'], [0.08, 0.35, 'rubber'], [0.08, 0.2, 'chrome'], [0.05, 0]]);
    }
    mark(f, k, s * -14.9, 1.35, 0.056, 0.62, 'rubber');
    f.panel('roadPaint', s * -14.75, 0.62, 0.056, 3.1, 0.1);
  }
  const front = place(g, 3.35, 0, -12.12, 0), back = place(g, 3.35, 0, -16.48, 2);
  front.panel('paneDark', 0, 1.72, 0.04, 1.6, 0.78, 0.12);
  front.panel(m, 0, 0.92, 0.04, 1.8, 0.7, 0.08);
  front.box('frame', 0, 0.45, 0.04, 1.84, 0.2, 0.08, false);
  for (const s of signs) {
    front.panel('bulb', s * 0.66, 0.84, 0.05, 0.3, 0.2, 0.05);
    back.panel('tubeCoralDim', s * 0.8, 1.05, 0.05, 0.14, 0.4);
    back.panel(m, s * 0.44, 1.35, 0.04, 0.84, 1.55, 0.06);
  }
  back.panel('chrome', 0, 1.2, 0.05, 0.06, 0.5);
  const roof = horizontal(place(g, 3.35, 0, -14.3), 2.3);
  roof.panel(m, 0, 0, 0.012, 1.84, 4.2, 0.12);
  if (g.fine) for (const x of [-0.55, 0.55]) roof.box('frame', x, -0.4, 0.06, 0.06, 2.9, 0.08, false);
}

/** Market stall around a counter box. Posts stand on the counter, the cloth is higher than any head. */
export function stall(g: Frame, x0: number, x1: number, z0: number, z1: number, k: number): void {
  const x = (x0 + x1) / 2, z = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
  const m = TRADE[k]!;
  for (const [turn, len, off] of [[0, w, d / 2], [2, w, d / 2], [1, d, w / 2], [3, d, w / 2]] as const) {
    const f = place(g, x, 0, z, turn);
    f.panel('woodDark', 0, 0.5, off + 0.012, len, 1);
    const n = Math.max(1, Math.round(len / (g.fine ? 0.4 : 1)));
    for (let i = 0; i < n; i++) f.panel('wood', -len / 2 + (len * (i + 0.5)) / n, 0.48, off + 0.02, len / n - 0.05, 0.8);
    f.panel(m, 0, 0.93, off + 0.03, len + 0.06, 0.2);
  }
  const top = horizontal(place(g, x, 0, z), 1.05);
  top.panel('wood', 0, 0, 0.01, w, d);
  for (const sx of signs) for (const sz of signs) g.box('frame', x + sx * (w / 2 - 0.06), 1.72, z + sz * (d / 2 - 0.06), 0.06, 1.36, 0.06, true);
  // Trays with fruit: shallow boxes with a coloured heap.
  const n = Math.max(2, Math.round(w / 0.75));
  for (let i = 0; i < n; i++) {
    const c = x0 + (w * (i + 0.5)) / n;
    g.box('woodDark', c, 1.12, z, w / n - 0.12, 0.13, d - 0.3, false);
    const heap = TRADE[(i + k) % 4]!;
    g.lathe('y', [c, 1.18, z], 5, [[0, 0.26, heap], [0.13, 0.17, heap], [0.18, 0]]);
  }
  // Tent roof.
  const h = 2.42, r = 2.95;
  for (const s of signs) {
    const f = place(g, x, 0, z, s > 0 ? 0 : 2);
    awning(f, m, 'clothCream', -w / 2 - 0.2, w / 2 + 0.2, r, d / 2 + 0.35);
  }
  for (const s of signs) {
    const p: Point[] = [[x + s * (w / 2 + 0.2), r, z], [x + s * (w / 2 + 0.2), h, z - d / 2 - 0.35], [x + s * (w / 2 + 0.2), h, z + d / 2 + 0.35]];
    g.face(m, ...(s > 0 ? p.reverse() : p));
  }
  paperLantern(g, x, 2.42, z, 'bulb', 0.13);
}

/** Bins and the transformer box in the alley. */
export function alleyProps(g: Frame, k: number): void {
  for (const x of [14.7, 15.7]) {
    const f = place(g, x, 0, -20.4, 0);
    f.panel(k % 2 ? 'cladTeal' : 'enamel', 0, 0.58, 0.02, 0.9, 1.04, 0.06);
    f.panel('pitch', 0, 0.99, 0.03, 0.86, 0.08);
    mark(f, k, 0, 0.55, 0.026, 0.26, 'linePaint');
    horizontal(place(g, x, 0, -20.95), 1.2).panel('pitch', 0, 0, 0.012, 0.92, 1, 0.08);
  }
  const t = place(g, 10.3, 0, -18.9, 2);
  t.panel('frame', 0, 1.4, 0.014, 1.3, 2.6, 0.08);
  for (let i = 0; i < (g.fine ? 6 : 3); i++) t.panel('pitch', 0, 0.6 + i * 0.16, 0.02, 0.95, 0.08);
  t.panel('roadPaint', 0, 2.1, 0.02, 0.5, 0.44);
  stroke(t, 'pitch', 0.06, 2.26, -0.06, 2.1, 0.026, 0.05);
  stroke(t, 'pitch', -0.06, 2.1, 0.06, 2.08, 0.026, 0.05);
  stroke(t, 'pitch', 0.06, 2.08, -0.04, 1.93, 0.026, 0.05);
  for (const [turn, x] of [[1, 11], [3, 9.6]] as const) {
    const f = place(g, x, 0, -17.7, turn);
    f.panel('frame', 0, 1.4, 0.014, 2.1, 2.5, 0.08);
    for (let i = 0; i < 2; i++) f.panel('zinc', -0.5 + i, 1.3, 0.022, 0.85, 2);
    f.panel('tubeCyanDim', 0, 2.48, 0.024, 1.6, 0.06);
  }
}

/** Lamps, lantern strings and puddles. Only over streets `k` = 0 and 2 the strings leave the flight of the jump pads free. */
export function streetLights(g: Frame, k: number): void {
  const tone: Finish = k % 2 ? 'tubeCoral' : 'bulb';
  const strings = k % 2 ? [-8.3, -12.5] : [-12.5];
  for (const z of strings) {
    cable(g, [-4.5, 6.75, z], [4.5, 6.75, z], 0.45);
    for (const [x, y] of g.fine ? ([[-3, 6.18], [-1, 5.96], [1, 5.96], [3, 6.18]] as const) : ([[-2, 6.05], [2, 6.05]] as const)) if (z < -9 || x < 1.5) paperLantern(g, x, y, z, x * x > 2 ? 'tubeCoral' : tone, 0.23);
  }
  for (const s of signs) stripLight(place(g, 0, 0, 0, 1), 'tubeWhite', 7.2, 3.7, s * 3.2, 1.2, 0.14);
  // Alley lamp at the corner of the block.
  const n = place(g, 21.5, 0, -16.2, 3);
  n.box('frame', 0, 3.02, 0.4, 0.1, 0.08, 0.8, false);
  horizontal(place(n, 0, 0, 0.75), 2.96, true).panel('tubeWhite', 0, 0, 0, 0.5, 0.24);
  n.box('frame', 0, 3.02, 0.75, 0.62, 0.12, 0.36, true);

  const yellow: Point = [0.5, 0.56, 0.03], cyan: Point = [0.02, 0.3, 0.52], coral: Point = [0.6, 0.12, 0.09], violet: Point = [0.24, 0.1, 0.6], pale: Point = [0.3, 0.36, 0.44];
  const own = [cyan, coral, pale, violet][k]!, next = [coral, pale, violet, cyan][k]!;
  puddle(g, -2.5, -11.3, 1, 1.9, [own, yellow], k + 1);
  puddle(g, 1, -15.4, 1.35, 1.9, [coral, yellow, own], k + 2.4);
  if (k % 2 === 0) puddle(g, 2.7, -8.7, 0.8, 1.5, [own], k + 4);
  puddle(g, 18.6, -17.6, 1.1, 1.3, [pale, next], k + 5.2);
  if (g.fine) puddle(g, 17.4, 1.8, 0.8, 1.5, [own], k + 6.1);
}

/** Underpass below the crossing, east half: tiles, strip lights, way signs. */
export function underpass(g: Frame): void {
  const { half, hallX, hallZ, mouth, end } = TUNNEL;
  for (const s of signs) {
    const f = place(g, 0, DEEP_Y, s * half, s < 0 ? 0 : 2), c = s < 0 ? 1 : -1; // wall of the passage, facing its axis
    const span = (a: number, b: number): [number, number] => (c > 0 ? [a, b] : [-b, -a]);
    const [a, b] = span(hallX + 0.4, end);
    course(f, 'cladPale', a, b, 1.05, 0.16, 0.03);
    course(f, 'cladTeal', a, b, 1.75, 0.5, 0.015);
    f.panel('tubeCyanDim', c * 4.2, 2.45, 0.02, 1.5, 0.08);
    const h = place(g, 0, DEEP_Y, s * hallZ, s < 0 ? 0 : 2);
    const [p, q] = span(0, hallX);
    course(h, 'cladTeal', p, q, 1.6, 0.6, 0.02);
    course(h, 'frame', p, q, 0, 0.2, 0.05);
    h.panel('neonDim', c * 1.5, 2.36, 0.02, 2.5, 0.06);
    if (s < 0) board(h, 'neon', [2, 4, 0, 5], c * 1.5, 1.9, 2, 0.5, 0.02, 'tubeCyanDim');
    else pane(h, 'paneCool', c * 1.5, 1.3, 1.3, 0.9, 1);
    // End wall of the hall beside the passage.
    const e = place(g, hallX, DEEP_Y, s * (half + hallZ) / 2, 3);
    e.panel('cladTeal', 0, 1.9, 0.014, 1.7, 0.6);
    for (const u of [-0.45, 0, 0.45]) for (const v of signs) stroke(e, 'neon', u + 0.13 * -s, 1.9, u - 0.13 * -s, 1.9 + v * 0.2, 0.02, 0.07);
  }
  // Ceiling lights and the lit lintel over the ramp.
  const lid = place(g, 0, 0, 0);
  stripLight(lid, 'tubeWhite', 1.6, -0.4, 0, 1.3, 0.2);
  stripLight(lid, 'tubeWhite', 4, -0.4, 0, 1.2, 0.2);
  const lintel = place(g, mouth, 0, 0, 1);
  lintel.panel('pitch', 0, -0.2, 0.012, 2 * half, 0.38);
  for (let i = 0; i < 7; i++) lintel.panel(i % 2 ? 'roadPaint' : 'pitch', -1.35 + i * 0.45, -0.2, 0.018, 0.4, 0.2);
  // Ramp: grip strips and a lit handline.
  const slope = -DEEP_Y / (end - mouth);
  for (let i = 0; i < (g.fine ? 7 : 3); i++) {
    const x = mouth + 0.6 + (i * (end - mouth - 1)) / (g.fine ? 6 : 2), y = DEEP_Y + (x - mouth) * slope;
    g.face('roadPaint', [x, y + 0.012, half - 0.25], [x + 0.12, y + 0.012 + 0.12 * slope, half - 0.25], [x + 0.12, y + 0.012 + 0.12 * slope, -half + 0.25], [x, y + 0.012, -half + 0.25]);
  }
}
