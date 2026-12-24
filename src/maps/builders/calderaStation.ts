// The abandoned research station: decks, ramps, handrails, heat shields, pumps, laboratory, crown, masts on the rim, pads and signs.
// Pale plating with scorched feet and dark iron. Its only light colours are olivine green (routes, pads) and a cool white.
import {
  BRIDGE, CROWN, crownOutline, GATE, HORN, LAB, LEVEL_Y, PARTS, PUMPS, RAIL_BAR, railHeight, RAILS, RAMPS, RIM_Y, RING5, SHIELD_SLOPE, WALL, WORKS,
} from '../caldera';
import type { Vec3T } from '../../core/types';
import type { MapDef, Prim } from '../MapDef';
import { add, clamp, facesOf, hash, scale, smooth, type Skin } from './caravanSkin';
import { board, landingMark, numeral, olivinePad, plated, sign, socket, type PlateStyle } from './calderaParts';
import { cord, rope, turned } from './caravanParts';
import { Frame, horizontal, type Finish, type Point } from './steelwork';

const [Y1, Y2, Y3, Y4, Y5, Y6] = LEVEL_Y;
const signs = [-1, 1] as const;

/** Scorched towards the heat: a face low down or looking down has turned brown and black, high up it is pale. */
const burnt = (p: Point): Point => {
  const k = smooth(10, 1, p[1]) * (0.5 + 0.5 * hash(p[0] * 2, p[1] * 2, p[2] * 2));
  return [1 - 0.42 * k, 1 - 0.5 * k, 1 - 0.56 * k];
};

const DECK: PlateStyle = { cell: [1.5, 1.5], finish: 'station', spread: 0.16 };
const TREAD: PlateStyle = { cell: [1.45, 1.4], finish: 'tread', spread: 0.1 };
const FASCIA: PlateStyle = { cell: [1.9, 1], finish: 'heatShield', spread: 0.1, shade: burnt };
const UNDER: PlateStyle = { cell: [2, 2], finish: 'stationIron', spread: 0.12 };
const SHIELD: PlateStyle = { cell: [1.5, 1.25], finish: 'shieldPale', spread: 0.12, shade: burnt };

function dress(skin: Skin, prims: readonly Prim[], top: PlateStyle, side: PlateStyle, under: PlateStyle): void {
  for (const p of prims) for (const face of facesOf(p)) plated(skin, face, face.n[1] > 0.5 ? (p.mat === 'grate' ? TREAD : top) : face.n[1] < -0.5 ? under : side);
}

/** Bar with upright sides between two points of its top edge line; open at the ends. */
function rod(f: Frame, m: Finish, a: Point, b: Point, half: number, h: number): void {
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]), n: Point = [(-(b[2] - a[2]) / l) * half, 0, ((b[0] - a[0]) / l) * half];
  const at = (p: Point, s: number, y: number): Point => [p[0] + n[0] * s, p[1] + y, p[2] + n[2] * s];
  f.face(m, at(a, 1, 0), at(b, 1, 0), at(b, -1, 0), at(a, -1, 0));
  f.face(m, at(a, 1, -h), at(b, 1, -h), at(b, 1, 0), at(a, 1, 0));
  f.face(m, at(b, -1, -h), at(a, -1, -h), at(a, -1, 0), at(b, -1, 0));
  f.face(m, at(a, -1, -h), at(b, -1, -h), at(b, 1, -h), at(a, 1, -h));
}
/** Painted stripe on a level edge from a to b; `inset` metres from the edge, w wide. The floor lies to the right of a -> b seen from above. */
function stripe(f: Frame, m: Finish, a: Point, b: Point, inset: number, w: number, lift = 0.012): void {
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]), n: Point = [-(b[2] - a[2]) / l, 0, (b[0] - a[0]) / l];
  const at = (p: Point, k: number): Point => [p[0] + n[0] * k, p[1] + lift, p[2] + n[2] * k];
  f.face(m, at(b, inset), at(a, inset), at(a, inset + w), at(b, inset + w));
}

function rails(f: Frame): void {
  for (const [a, b] of RAILS as readonly (readonly [Vec3T, Vec3T])[]) {
    const h = railHeight(a, b), up = (p: Vec3T, y: number): Point => [p[0], p[1] + y, p[2]], len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    rod(f, 'shieldPale', up(a, h), up(b, h), 0.06, RAIL_BAR);
    if (f.fine) rod(f, 'stationIron', up(a, h * 0.5), up(b, h * 0.5), 0.018, 0.036);
    const n = Math.max(1, Math.round(len / (f.fine ? 2 : 3.2)));
    for (let i = 0; i <= n; i++) {
      const p = add(scale([...a] as Point, 1 - i / n), [...b] as Point, i / n);
      cord(f, 'stationIron', [p[0], p[1] - 0.02, p[2]], [p[0], p[1] + h - RAIL_BAR, p[2]], 0.036, f.fine ? 4 : 3);
    }
    // Kick plate, so that the edge reads from below and from across the shaft.
    rod(f, 'scorched', up(a, 0.12), up(b, 0.12), 0.03, 0.12);
  }
}

/** Edge where a jump is meant: an olive line, and arrows that point outwards. `y` floor, a -> b with the floor on the right. */
function jumpEdge(f: Frame, a: Point, b: Point): void {
  stripe(f, 'olivine', a, b, 0.05, 0.09);
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]), u: Point = [(b[0] - a[0]) / l, 0, (b[2] - a[2]) / l], out: Point = [u[2], 0, -u[0]];
  const n = Math.max(1, Math.round(l / 1.5));
  for (let i = 0; i < n; i++) {
    const c = add(a, u, (l * (i + 0.5)) / n), p = (s: number, o: number): Point => add(add([c[0], c[1] + 0.013, c[2]], u, s), out, -o);
    f.face('olivineDim', p(-0.3, 0.62), p(0.3, 0.62), p(0, 0.24));
  }
  // The same line on the front, seen from below.
  const q = (p: Point, y: number): Point => add([p[0], p[1] + y, p[2]], out, 0.012);
  f.face('olivineDim', q(b, -0.13), q(a, -0.13), q(a, -0.05), q(b, -0.05));
}
/** Edge to the lava without a rail: a broken line of pale enamel. */
function warnEdge(f: Frame, a: Point, b: Point): void {
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(l / 0.9));
  const at = (t: number): Point => add(scale(a, 1 - t), b, t);
  for (let i = 0; i < n; i++) stripe(f, 'lining', at((i + 0.14) / n), at((i + 0.86) / n), 0.14, 0.11);
}

/** Girders under a deck and braces down to the wall behind it; local x along the wall, wall at z = 0, room towards +z. */
function brackets(f: Frame, x0: number, x1: number, y: number, depth: number, n: number, drop: number): void {
  for (let i = 0; i < n; i++) {
    const x = n === 1 ? (x0 + x1) / 2 : x0 + ((x1 - x0) * i) / (n - 1);
    const g = turned(f, x, 0, 0, 90); // its x runs into the wall
    g.box('stationIron', -depth / 2, y - 0.11, 0, depth, 0.22, 0.16, false);
    g.beam('stationIron', -depth * 0.82, y - 0.16, -0.05, y - drop, 0, 0.17, 0.13);
    if (f.fine) g.box('scorched', -0.09, y - drop, 0, 0.18, 0.6, 0.42, false);
  }
}

function decks(skin: Skin, f: Frame): void {
  const g = f; // half of the station, the frame turns it
  // Girders of the terraces.
  const east = turned(g, WALL, 0, 0, -90), north = turned(g, 0, 0, -WALL, 0), south = turned(g, 0, 0, WALL, 180);
  brackets(east, LAB.z[0] + 0.5, LAB.z[1] - 0.5, Y4 - 0.3, 6.5, 4, 3);
  brackets(east, LAB.shelf.z[0] + 2, LAB.shelf.z[1] - 0.5, Y4 - 0.3, 7.1, 3, 2.6);
  brackets(east, RAMPS.r3.a[2] + 2.3, RAMPS.r3.b[2] - 3.4, Y3 - 0.28, 1.1, 2, 0.9);
  brackets(north, 15.2, 19.4, Y3 - 0.3, 5.6, 2, 2.2);
  brackets(south, -14.2, 0.8, Y5 - 0.3, 2.9, f.fine ? 6 : 4, 1.7); // the frame looks north: x runs west
  // Needle platform from below: girders from the rock to every corner, a ring around them.
  for (let i = 0; i < 4; i++) for (const k of [i + 0.5]) {
    const q = turned(g, 0, 0, 0, k * 45 - 90);
    q.box('stationIron', 0, Y3 - 0.45, 4.2, 0.24, 0.3, 4.2, false);
    const side = turned(g, 0, 0, 0, k * 45);
    side.beam('stationIron', -5.6, Y3 - 0.55, -2.6, Y3 - 2.1, 0, 0.2, 0.16);
    if (i > 0) turned(g, 0, 0, 0, i * 45 - 90).box('scorched', 0, Y3 - 0.42, 5.2, 4, 0.22, 0.14, false);
  }
  // Cross girders of the bridge and of the last ramp.
  const under = (a: readonly number[], b: readonly number[], half: number, n: number, yaw: number): void => {
    for (let i = 1; i < n; i++) { const t = i / n; turned(g, a[0]! + (b[0]! - a[0]!) * t, a[1]! + (b[1]! - a[1]!) * t - 0.4, a[2]! + (b[2]! - a[2]!) * t, yaw).box('stationIron', 0, 0, 0, half * 2 + 0.16, 0.2, 0.14); }
  };
  under(BRIDGE.a, BRIDGE.b, BRIDGE.half, f.fine ? 8 : 5, -44);
  under(RAMPS.r5.a, RAMPS.r5.b, RAMPS.r5.half, f.fine ? 7 : 4, 0);
  under(RAMPS.r3.a, RAMPS.r3.b, RAMPS.r3.half - 0.1, f.fine ? 6 : 4, 0);
  under(RAMPS.r4.a, RAMPS.r4.b, RAMPS.r4.half - 0.1, f.fine ? 6 : 4, 0);
  under(RAMPS.r2.a, RAMPS.r2.b, RAMPS.r2.half - 0.1, f.fine ? 6 : 4, 90);
  // Stringers of the ramps: pale bands, so that both helices read as lines around the shaft.
  const inner = (a: readonly number[], b: readonly number[], dx: number, dz: number): void => {
    const p = (q: readonly number[]): Point => [q[0]! + dx, q[1]! + 0.02, q[2]! + dz];
    rod(g, 'shieldPale', p(a), p(b), 0.05, 0.4);
  };
  inner(RAMPS.r2.a, RAMPS.r2.b, 0, RAMPS.r2.half + 0.04);
  inner(RAMPS.r3.a, RAMPS.r3.b, -RAMPS.r3.half - 0.04, 0);
  inner(RAMPS.r4.a, RAMPS.r4.b, -RAMPS.r4.half - 0.04, 0);
  for (const s of signs) { inner(RAMPS.r5.a, RAMPS.r5.b, s * (RAMPS.r5.half + 0.04), 0); inner(BRIDGE.a, BRIDGE.b, 0.7071 * s * (BRIDGE.half + 0.04), 0.7071 * s * (BRIDGE.half + 0.04)); }
  // Route lights at the foot of every ramp: two short olive bars on the outer posts.
  const gate = (x: number, y: number, z: number, yaw: number, half: number): void => {
    const q = turned(g, x, y, z, yaw);
    for (const s of signs) { q.box('stationIron', s * (half + 0.09), 0.62, 0, 0.13, 1.24, 0.13, false); q.box('olivine', s * (half + 0.09), 0.92, 0.075, 0.07, 0.44, 0.02, false); q.box('olivine', s * (half + 0.09), 0.92, -0.075, 0.07, 0.44, 0.02); }
  };
  gate(0, Y5, 17.8, 0, 1.5);
  gate(BRIDGE.b[0] + 0.7, Y3, BRIDGE.b[2] - 0.7, -45, BRIDGE.half);
}

/** Pump works: shield over the lane, pipes that dive into the lava, pumps with olive gauges. */
function pumps(skin: Skin, f: Frame): void {
  const [x0, x1] = WORKS.house.x, roof = WORKS.house.roof, mid = (x0 + x1) / 2, side = f.fine ? 14 : 8;
  // Numeral on the slope of the shield: a frame that lies on it.
  const slope = tilted(f, mid, roof + 0.2, -17.5, SHIELD_SLOPE);
  numeral(slope, 2, -0.9, 0.95, 0.02, 2.9, 'stationDeep');
  sign(slope, 2, 1.35, 1.5, 0.02, 1.7, 'stationDeep');
  shieldTrim(f, x0, x1, roof, -17.5, -21);
  // Lamp strip under the front beam, and pipes along the wall at the height of the lintel.
  f.box('stationLamp', mid, roof - 0.03, -17.95, 3.2, 0.05, 0.12, false);
  for (const [y, r, m] of [[Y2 + 2.62, 0.17, 'heatShield'], [Y2 + 0.24, 0.1, 'scorched']] as const) {
    f.pipe(m, 'x', [(-14.2 + 1.2) / 2, y, -20.78 - (r === 0.1 ? 0.1 : 0)], r, 15.4, f.fine ? 7 : 4);
    if (f.fine) for (const x of [-13.4, -4.6, -2.6, 0.4]) f.pipe('stationIron', 'x', [x, y, -20.78 - (r === 0.1 ? 0.1 : 0)], r + 0.05, 0.16, 7);
  }
  // Wall cabinets inside the house, flush with the end walls.
  for (const s of signs) {
    const x = s < 0 ? x0 + 0.55 : x1 - 0.55;
    f.panel('station', x, Y2 + 1.15, -17.49, 0.86, 1.5, 0.08);
    f.panel('stationLampDim', x, Y2 + 1.5, -17.485, 0.56, 0.34);
    f.panel('olivineDim', x, Y2 + 0.78, -17.485, 0.56, 0.07);
    const back = turned(f, x, 0, -17.8, 180);
    back.panel('station', 0, Y2 + 1.2, 0.02, 0.9, 1.7, 0.08);
    back.panel('stationPane', 0, Y2 + 1.55, 0.03, 0.6, 0.5);
    for (const q of [0, 1, 2]) back.panel(q === 1 ? 'olivineDim' : 'stationLampDim', -0.2 + q * 0.2, Y2 + 0.95, 0.03, 0.1, 0.06);
  }
  PUMPS.forEach(([x, z, r, h], i) => {
    const k = r + 0.04;
    f.lathe('y', [x, Y2, z], side, [[0, k + 0.03, 'stationIron'], [0.22, k + 0.03, 'stationIron'], [0.26, k, 'heatShield'], [h * 0.42, k, 'stationIron'], [h * 0.42 + 0.02, k + 0.04, 'stationIron'], [h * 0.42 + 0.16, k + 0.04, 'stationIron'], [h * 0.42 + 0.18, k, 'shieldPale'], [h - 0.12, k, 'shieldPale'], [h, k * 0.86, 'station'], [h, k * 0.3, 'stationIron'], [h + 0.16, k * 0.3, 'stationIron'], [h + 0.16, 0]]);
    // Gauge: a lit sight glass.
    for (let q = 0; q < 3; q++) { const g = turned(f, x, Y2, z, q * 120 + 30 * i); g.box('stationDeep', 0, h * 0.68, k + 0.015, 0.2, h * 0.36, 0.05, false); g.box('olivineDim', 0, h * 0.64, k + 0.045, 0.08, h * 0.24, 0); }
    // Suction pipe: over the edge of the rock and down into the lava.
    const s = Math.sign(x), edge = s > 0 ? WORKS.bulge.x[1] : WORKS.bulge.x[0], rr = r * 0.34;
    f.lathe('y', [edge + s * (rr + 0.1), -1.2, z], f.fine ? 9 : 5, [[0, rr, 'scorched'], [2.2, rr, 'heatShield'], [3.7, rr, 'stationIron'], [3.72, rr + 0.06, 'stationIron'], [3.94, rr + 0.06, 'stationIron'], [3.96, rr, 'heatShield'], [Y2 + 1.02, rr, 'heatShield'], [Y2 + 1.02, 0]]);
    if (f.fine) for (const y of [0.4, 2]) f.box('stationIron', edge + s * 0.1, y, z, 0.3, 0.12, rr * 2 + 0.3, false);
  });
}

/** Frame that lies on a shield over a way: +z off the plate, +y up the slope, origin at its front edge. */
function tilted(f: Frame, x: number, y: number, z: number, slope: number): Frame {
  const l = Math.hypot(1, slope), c = 1 / l, s = slope / l;
  return new Frame((m, t, p, v, uv) => f.emit(m, t, p.map(([a, b, d]) => f.at(x + a, y + b * s + d * c, z - b * c + d * s)), v, uv), [0, 0, 0], 0, f.fine);
}
/** Ribs and a scorched lip of a shield between x0 and x1 whose front edge is at z0 and whose head leans on the wall at z1. */
function shieldTrim(f: Frame, x0: number, x1: number, y: number, z0: number, z1: number): void {
  const g = tilted(f, 0, y + 0.2, z0, SHIELD_SLOPE), long = Math.abs(z1 - z0) * Math.hypot(1, SHIELD_SLOPE), n = Math.max(2, Math.round((x1 - x0) / 3));
  for (let i = 0; i <= n; i++) {
    const x = clamp(x0 + ((x1 - x0) * i) / n, x0 + 0.09, x1 - 0.09);
    if (i > 0 && i < n && n > 1) continue; // the middle belongs to the numeral
    g.box('stationIron', x, long / 2, 0.04, 0.16, long, 0.08, false);
  }
  g.box('scorched', (x0 + x1) / 2, 0.16, 0.012, x1 - x0, 0.32, 0, false);
  g.box('olivineDim', (x0 + x1) / 2, 0.42, 0.016, (x1 - x0) * 0.7, 0.06, 0, false);
  if (f.fine) for (let i = 0; i < 6; i++) g.box('stationIron', x0 + 0.6 + ((x1 - x0 - 1.2) * i) / 5, long - 0.3, 0.05, 0.12, 0.12, 0.1, false);
}

/** Laboratory: glazed wall between way and terrace, shield above, racks of samples. */
function lab(f: Frame): void {
  const { x, z } = LAB.wall, mid = (z[0] + z[1]) / 2, w = z[1] - z[0];
  for (const s of signs) {
    const g = turned(f, s < 0 ? x : x + 0.3, Y4, mid, s < 0 ? -90 : 90), n = 3, p = (w - 0.3) / n;
    g.panel('station', 0, 0.42, 0.02, w - 0.1, 0.72, 0.06);
    for (let i = 0; i < n; i++) {
      const c = -w / 2 + 0.15 + p * (i + 0.5);
      g.box('stationIron', c, 1.62, 0.02, p - 0.04, 1.6, 0.04, false);
      g.panel(i === 1 ? 'stationLampDim' : 'stationPane', c, 1.62, 0.045, p - 0.2, 1.42, 0.1);
      if (f.fine) {
        // Cores and crystals behind the glass, drawn flat on it.
        for (let k = 0; k < 4; k++) { const h = 0.24 + 0.5 * hash(i, k, s + 5), q = c - 0.27 + k * 0.18; g.plate(k === (i + 1) % 4 ? 'olivine' : 'stationLampDim', [[q - 0.05, 1.02], [q + 0.05, 1.02], [q + 0.05, 1.02 + h], [q, 1.1 + h], [q - 0.05, 1.02 + h]], 0.052, 0.052); }
        g.panel('stationIron', c, 0.98, 0.054, p - 0.2, 0.05);
      }
    }
    g.box('olivineDim', 0, 0.86, 0.03, w - 0.3, 0.05, 0);
  }
  // The shield stands a quarter turn on: its own frame looks along -x.
  const q = turned(f, 0, 0, 0, -90), a = -z[1] - 0.3 + 0, b = -z[0] + 0.3;
  shieldTrim(q, a, b, LAB.roof, -x, -WALL);
  const slope = tilted(q, (a + b) / 2, LAB.roof + 0.2, -x, SHIELD_SLOPE);
  numeral(slope, 4, -0.62, 0.95, 0.02, 2.1, 'stationDeep');
  sign(slope, 4, 0.82, 1.3, 0.02, 1.2, 'stationDeep');
  f.box('stationLamp', x + 1.8, LAB.roof - 0.03, mid, 0.14, 0.05, 1.9, false);
  // Benches and a rack against the wall of the vent, no deeper than a hand.
  const rack = turned(f, WALL, Y4, 0, -90);
  for (const k of [-2.9, 2.6]) { rack.box('station', k, 1.1, 0.045, 1.3, 1.7, 0.09, false); rack.panel('stationPane', k, 1.45, 0.095, 1, 0.7, 0.06); rack.panel('olivineDim', k, 0.72, 0.095, 0.9, 0.07); }
}

/** Crown: a drum of plates on the head of the needle, with the light that is seen from everywhere. */
function crown(f: Frame): void {
  const flat = horizontal(f, Y6);
  // Ring around the mega, spokes, and the numeral towards both ramps.
  const n = f.fine ? 24 : 12, at = (r: number, i: number): Point => [r * Math.cos((i * 2 * Math.PI) / n), r * Math.sin((i * 2 * Math.PI) / n), 0.012];
  if (f.turn === 0) for (let i = 0; i < n; i++) flat.face(i % 2 && f.fine ? 'lining' : 'olivineDim', at(1.18, i), at(1.32, i), at(1.32, i + 1), at(1.18, i + 1));
  numeral(flat, 6, -0.55, -3.15, 0.012, 1.3, 'stationDeep');
  sign(flat, 6, 0.7, -3, 0.012, 0.9, 'stationDeep');
  // Fascia: numeral on the sides the pads look at, olive band all around.
  const e = turned(f, CROWN.x, 0, 0, 90);
  e.box('stationDeep', 0, 17.7, 0.01, 1.5, 0.52, 0.02, false);
  numeral(e, 6, 0, 17.51, 0.03, 0.38, 'olivine');
}
function crownBand(f: Frame): void {
  crownOutline.forEach((p, i) => {
    const out = (v: readonly [number, number], y: number): Point => { const l = Math.hypot(...v); return [v[0] * (1 + 0.012 / l), y, v[1] * (1 + 0.012 / l)]; };
    const r = crownOutline[(i + 1) % 8]!;
    f.face('olivine', out(r, 17.45), out(p, 17.45), out(p, 17.5), out(r, 17.5));
  });
}

/** What stands on the rim, out of reach: antenna masts, a dish, a weather station, and the cables down to the crown. */
function rim(f: Frame): void {
  const mast = (x: number, z: number, h: number): void => {
    const y0 = RIM_Y + 0.6, r = 0.42;
    for (let i = 0; i < 3; i++) {
      const a = (i * 2 * Math.PI) / 3, b = ((i + 1) * 2 * Math.PI) / 3, p = (t: number, y: number): Point => { const k = r * (1 - 0.7 * (y - y0) / h); return [x + k * Math.cos(t), y, z + k * Math.sin(t)]; };
      cord(f, 'stationPale', p(a, y0), p(a, y0 + h), 0.05);
      const m = f.fine ? 6 : 3;
      for (let j = 0; j < m; j++) cord(f, 'stationIron', p(j % 2 ? a : b, y0 + (h * j) / m), p(j % 2 ? b : a, y0 + (h * (j + 1)) / m), 0.028);
    }
    f.box('olivineHot', x, y0 + h + 0.12, z, 0.16, 0.24, 0.16);
    f.box('stationIron', x, y0 + h * 0.7, z, 1.5, 0.05, 0.05);
    f.box('stationIron', x + 0.7, y0 + h * 0.7 + 0.3, z, 0.05, 0.6, 0.05);
  };
  mast(21.7, -14.6, 7.2);
  mast(-13.2, 21.8, 5.4);
  // Dish on the northern rim, turned to the sky.
  const d = turned(f, 9.4, RIM_Y + 3.3, -21.9, 24), n = f.fine ? 14 : 8;
  d.pipe('stationIron', 'y', [0, -1.7, -0.5], 0.17, 2.4, 6);
  const g = tilted(d, 0, 0, 0, 1.6);
  g.lathe('z', [0, 0, 0], n, [[0.62, 1.75, 'shieldPale'], [0.2, 1.05, 'heatShield'], [0, 0.0]]);
  g.lathe('z', [0, 0, -0.05], n, [[0, 0.0, 'station'], [0.2, 1.05, 'station'], [0.62, 1.78]]);
  for (let i = 0; i < 3; i++) { const t = (i * 2 * Math.PI) / 3; cord(g, 'stationIron', [1.7 * Math.cos(t), 1.7 * Math.sin(t), 0.6], [0, 0, 1.7], 0.03); }
  g.box('olivine', 0, 0, 1.72, 0.14, 0.14, 0.16);
  // Cable from the rim to the head of the needle with cool lamps on it: the only thing that crosses the shaft up there.
  const line = rope(f, 'stationDeep', [20.4, RIM_Y + 0.5, -20.2], [3.4, 17.2, -2.9], 1.1, 0.035, 8);
  if (f.fine) for (const i of [2, 4, 6]) { const p = line[i]!; f.box('stationIron', p[0], p[1] - 0.13, p[2], 0.2, 0.2, 0.2, false); f.box('stationLamp', p[0], p[1] - 0.27, p[2], 0.14, 0.08, 0.14); }
}

/** Boards with the numeral of the level, where the eye looks from the opposite side; 2 and 4 stand on their shields as well. */
function boards(f: Frame): void {
  const west = turned(f, -WALL + 0.1, 0, 0, 90), north = turned(f, 0, 0, -WALL + 0.1, 0), south = turned(f, 0, 0, WALL - 0.1, 180), east = turned(f, WALL - 0.1, 0, 0, -90);
  board(west, 1, -0.4, Y1 + 1.5, 0, 2.3);
  board(north, 2, -1.6, Y2 + 1.7, 0, 2.1);
  board(north, 3, 17.2, Y3 + 1.5, 0, 2.5);
  board(east, 4, 9.2, Y4 + 2.2, 0, 2.2);
  board(south, 5, -9, Y5 + 1.35, 0, 2.2);
}

/** Dead lamps, crates, cable drums: small, in corners where nobody walks. */
function things(f: Frame): void {
  const lamp = (x: number, y: number, z: number, yaw: number): void => { const g = turned(f, x, y, z, yaw); g.box('stationIron', 0, 0, 0.08, 0.66, 0.2, 0.16, false); g.box('stationLamp', 0, -0.02, 0.165, 0.5, 0.09, 0); };
  lamp(-19.2, Y1 + 3.4, -20.92 + 0, 0);
  lamp(-3.4, Y2 + 3.1, -WALL + 0.09, 0);
  lamp(WALL - 0.09, Y3 + 2.6, -17.6, -90);
  lamp(WALL - 0.09, Y4 + 2.6, 4, -90);
  lamp(WALL - 0.09, Y4 + 2.6, -3.2, -90);
  lamp(18.4, Y5 + 1.2, WALL - 0.09, 180);
}

/** Olivine that grows out of the rock: marks the foot of every ramp and the cliffs under the pads. On a wall: +z looks into the room. */
function crystals(f: Frame, x: number, y: number, z: number, seed: number, k = 1): void {
  for (let i = 0; i < (f.fine ? 5 : 3); i++) {
    const a = -1.1 + i * 0.55 + 0.3 * hash(i, seed), l = k * (0.34 + 0.5 * hash(seed, i, 2)), r = k * (0.07 + 0.05 * hash(i, seed, 3));
    const foot: Point = [x + (i - 2) * 0.13 * k, y + 0.1 * k * hash(i, seed, 4), z], tip: Point = [foot[0] + Math.sin(a) * l, foot[1] + Math.cos(a) * l, z + 0.1 * k], mid = add(scale(foot, 0.32), tip, 0.68);
    const side: Point = [Math.cos(a) * r, -Math.sin(a) * r, 0], front: Point = [0, 0, r * 1.1];
    for (const s of signs) {
      const e = (p: Point): Point => add(p, side, s), c = (p: Point): Point => add(p, front), m = s > 0 ? 'olivineDim' : 'olivine';
      f.face(m, ...(s > 0 ? [c(foot), e(foot), e(mid), c(mid)] : [e(foot), c(foot), c(mid), e(mid)]));
      f.face(s > 0 ? 'olivine' : 'olivineHot', ...(s > 0 ? [c(mid), e(mid), tip] : [e(mid), c(mid), tip]));
    }
  }
}
function route(f: Frame): void {
  const west = turned(f, -WALL + 0.06, 0, 0, 90), north = turned(f, 0, 0, -WALL + 0.06, 0), east = turned(f, WALL - 0.06, 0, 0, -90), south = turned(f, 0, 0, WALL - 0.06, 180);
  crystals(west, 2.1, Y1 + 1.8, 0, 1, 1.2);
  crystals(north, -0.6, Y2 + 1.9, 0, 2, 1.2);
  crystals(east, -14.6, Y3 + 3.2, 0, 3, 1.2);
  crystals(east, 5.4, Y4 + 3.4, 0, 4, 1.2);
  crystals(south, -0.3, Y5 + 1.8, 0, 5, 1.2);
  // Out of reach, on the cliffs below the pads and on the needle.
  crystals(turned(f, 6.9, 0, -5.24, 32), 0, -0.95, 0.02, 6, 1);
  crystals(turned(f, 9.8, 0, 0.2, -90), 0, -0.95, 0.02, 7, 1);
  crystals(turned(f, -2.35, 0, -0.4, -100), 0, 3.6, 0.34, 8, 1.7);
}

function pads(f: Frame, map: MapDef): void {
  for (const p of map.jumpPads) olivinePad(turned(f, p.pos[0], p.pos[1], p.pos[2], (Math.atan2(p.target[0] - p.pos[0], p.target[2] - p.pos[2]) * 180) / Math.PI), p.radius);
  for (const p of map.jumpPads) landingMark(turned(f, p.target[0], p.target[1], p.target[2]));
}

export function station(skin: Skin, map: MapDef): void {
  const f = new Frame(skin.emit, [0, 0, 0], 0, skin.fine);
  const metal = (p: Prim): boolean => p.mat !== 'floor';
  dress(skin, PARTS.works.filter((p) => metal(p) && p.kind === 'prism'), SHIELD, SHIELD, { ...UNDER, finish: 'station' });
  dress(skin, PARTS.works.filter((p) => metal(p) && p.kind === 'box'), DECK, { ...FASCIA, cell: [1.1, 1.45] }, UNDER);
  const roof = (p: Prim): boolean => p.kind === 'prism' && Math.max(...p.a.map((v) => v[1])) > LAB.roof + 0.5 && Math.min(...p.a.map((v) => v[1])) === LAB.roof;
  dress(skin, PARTS.upper.filter((p) => p.kind === 'box'), DECK, { ...FASCIA, cell: [1.4, 1.4] }, UNDER);
  dress(skin, PARTS.upper.filter(roof), SHIELD, SHIELD, { ...UNDER, finish: 'station' });
  dress(skin, PARTS.upper.filter((p) => p.kind !== 'box' && !roof(p)), { ...DECK, finish: 'stationPale' }, FASCIA, UNDER);
  dress(skin, PARTS.needleDeck, DECK, FASCIA, UNDER);
  dress(skin, PARTS.ways.filter(metal), DECK, FASCIA, UNDER);
  dress(skin, PARTS.needle.filter((p) => p.mat === 'metal'), { ...DECK, finish: 'stationPale' }, { ...FASCIA, finish: 'shieldPale' }, UNDER);
  crownBand(f);
  for (const turn of [0, 2]) {
    const h = new Frame(skin.emit, [0, 0, 0], turn, skin.fine);
    rails(h);
    decks(skin, h);
    pumps(skin, h);
    lab(h);
    crown(h);
    rim(h);
    boards(h);
    things(h);
    route(h);
    // Jump edges. Level 2 and the horns onto the dam, level 3 onto the lobe, level 4 onto level 2 and the island, level 5 onto level 4.
    const { bulge } = WORKS;
    jumpEdge(h, [bulge.x[1] - 0.1, Y2, bulge.z[1]], [bulge.x[0] + 0.1, Y2, bulge.z[1]]);
    jumpEdge(h, [HORN.x[0] + 0.1, Y3, HORN.z[0]], [HORN.x[1] - 0.1, Y3, HORN.z[0]]);
    jumpEdge(h, [-0.85, Y3, -6], [1.85, Y3, -6]);
    jumpEdge(h, [LAB.shelf.x[1] - 0.1, Y4, LAB.shelf.z[1]], [LAB.shelf.x[0] + 0.1, Y4, LAB.shelf.z[1]]);
    jumpEdge(h, [LAB.x[0], Y4, LAB.z[1] - 0.2], [LAB.x[0], Y4, LAB.z[0] + 0.1]);
    jumpEdge(h, [15.9, Y5, 13.7], [17.4, Y5, 13.7]);
    jumpEdge(h, [GATE[0], Y5, RING5.lane.z[0]], [GATE[1], Y5, RING5.lane.z[0]]);
  }
  pads(f, map);
  for (const spot of map.pickups) if (!onRamp(spot.pos)) socket(turned(f, spot.pos[0], spot.pos[1], spot.pos[2]));
  shoreEdges(f);
}
const onRamp = (p: readonly [number, number, number]): boolean => !LEVEL_Y.some((y) => Math.abs(p[1] - y) < 1e-6);

/** Pale broken line along every edge of level 1 that ends at the lava, found from the outlines: an edge is open if no outline lies beyond. */
function shoreEdges(f: Frame): void {
  const outlines = PARTS.shore.map((p) => (p.kind === 'prism' ? (p.b[0]![1] > p.a[0]![1] ? p.b : p.a) : []));
  const inside = (o: readonly Vec3T[], x: number, z: number): boolean => {
    let sign = 0;
    return o.every((p, i) => { const q = o[(i + 1) % o.length]!, c = Math.sign(Math.round(((q[0] - p[0]) * (z - p[2]) - (q[2] - p[2]) * (x - p[0])) * 1e6)); if (c === 0) return true; if (sign === 0) sign = c; return c === sign; });
  };
  const land = (x: number, z: number): boolean => Math.abs(x) > 20.9 || outlines.some((o) => inside(o, x, z)) || (Math.abs(z) >= 12.6 && x * Math.sign(z) * -1 > -5.6 && x * Math.sign(z) * -1 < 4.5) || (z < -2.5 === true && x < -17.5 && z > -3.6) || (z > 2.5 && x > 17.5 && z < 3.6);
  for (const o of outlines) {
    const area = o.reduce((s, p, i) => { const q = o[(i + 1) % o.length]!; return s + p[0] * q[2] - q[0] * p[2]; }, 0), list = area > 0 ? o : [...o].reverse();
    list.forEach((p, i) => {
      const q = list[(i + 1) % list.length]!, l = Math.hypot(q[0] - p[0], q[2] - p[2]), n = Math.max(1, Math.round(l / 0.45)), out: Point = [(q[2] - p[2]) / l, 0, -(q[0] - p[0]) / l];
      let from = -1;
      for (let k = 0; k <= n; k++) {
        const t = (k + 0.5) / n, x = p[0] + (q[0] - p[0]) * t + out[0] * 0.12, z = p[2] + (q[2] - p[2]) * t + out[2] * 0.12, open = k < n && !land(x, z);
        if (open && from < 0) from = k;
        if (!open && from >= 0) { const at = (m: number): Point => [p[0] + ((q[0] - p[0]) * m) / n, Y1, p[2] + ((q[2] - p[2]) * m) / n]; warnEdge(f, at(from), at(k)); from = -1; }
      }
    });
  }
}
