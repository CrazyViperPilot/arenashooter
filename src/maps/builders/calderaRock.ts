// The volcano: folded walls of the vent with their broken rim, islands, dams and terraces of basalt, column groups, and the needle.
import { breakAt, CHAMFER, COLUMNS, hexagon, LAVA_Y, LEVEL_Y, NEEDLE, PIPES, RAMPS, RIM_Y, SHORE, SPOUT, WALL, WORKS, type P2 } from '../caldera';
import { add, hash, noise, scale, smooth, type Skin } from './caravanSkin';
import { columns, paving, type ColumnStyle } from './calderaSkin';
import type { Point } from './steelwork';

const [Y1, Y2] = LEVEL_Y;
const S = Math.SQRT1_2;
const turnXZ = (p: P2, k: number): P2 => (k ? [-p[0], -p[1]] : p);

/** Obsidian blue on the polished faces, brown where the heat has burnt it, light ash on some pieces. */
const basalt = (shade: number) => (p: Point, piece: number): Point => {
  const soot = 0.8 + 0.4 * noise(p[0] * 0.23 + 3, p[1] * 0.31, p[2] * 0.23), k = shade * (0.66 + 0.62 * piece) * soot, glass = piece > 0.86 ? 1.5 : 1;
  return [k * glass, k * glass, k * glass * (1 + 0.06 * smooth(4, 18, p[1]))];
};

/** Upright sides of an outline from y0 up to y1; `open` picks the sides that are seen. Points run clockwise or not, both work. */
function sides(skin: Skin, outline: readonly P2[], y0: number, y1: number, style: ColumnStyle): void {
  const area = outline.reduce((s, p, i) => { const q = outline[(i + 1) % outline.length]!; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
  const list = area > 0 ? outline : outline.slice().reverse();
  list.forEach((q, i) => { // with x to the right and z down, a positive outline runs clockwise on the map: outside is to its left
    const p = list[(i + 1) % list.length]!;
    columns(skin, [p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], style);
  });
}

function vent(skin: Skin): void {
  // Along the wall in one run: four sides and the two chamfered corners.
  const run: P2[] = [[-WALL, WALL], [-WALL, -WALL + CHAMFER], [-WALL + CHAMFER, -WALL], [WALL - CHAMFER, -WALL], [WALL, -WALL + CHAMFER], [WALL, WALL - CHAMFER], [WALL - CHAMFER, WALL], [-WALL + CHAMFER, WALL], [-WALL, WALL - CHAMFER]];
  run[0] = [-WALL, WALL - CHAMFER];
  run.pop();
  run.forEach((a, i) => {
    const b = run[(i + 1) % run.length]!;
    // Broken rim: high shoulders above the corners, low gaps through which the sky comes down.
    const top = (s: number, c: number): number => {
      const x = a[0] + (b[0] - a[0]) * s, z = a[1] + (b[1] - a[1]) * s;
      return 0.35 + 3.6 * noise(x * 0.13 + 11, z * 0.13 + 5) * noise(x * 0.31, 4, z * 0.31) * 1.7 + 0.8 * hash(c, i, 3);
    };
    columns(skin, [a[0], LAVA_Y, a[1]], [b[0], LAVA_Y, b[1]], [b[0], RIM_Y, b[1]], [a[0], RIM_Y, a[1]], { width: 1.15, depth: 0.1, joint: 2.4, tint: basalt(1), top, back: 1.1, relief: 0.24 });
    // Second row behind the first, higher and darker.
    const n = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = ((b[1] - a[1]) / n) * 1.1, nz = (-(b[0] - a[0]) / n) * 1.1;
    const back = (s: number, c: number): number => top(s, c) * 0.6 + 1.6 + 3.4 * noise(s * 7 + i * 3, 9) + 0.9 * hash(c, i, 8);
    columns(skin, [a[0] + nx, RIM_Y, a[1] + nz], [b[0] + nx, RIM_Y, b[1] + nz], [b[0] + nx, RIM_Y + 0.5, b[1] + nz], [a[0] + nx, RIM_Y + 0.5, a[1] + nz], { width: 1.5, depth: 0.2, joint: 4, tint: basalt(0.62), top: back, back: 1.2 });
  });
}

export function rock(skin: Skin): void {
  vent(skin);
  const cliff: ColumnStyle = { width: 0.92, depth: 0.09, joint: 1.3, tint: basalt(0.95), lid: 'floor' };
  for (const k of [0, 1]) {
    const turn = (o: readonly P2[]): P2[] => o.map((p) => turnXZ(p, k));
    for (const o of Object.values(SHORE)) { paving(skin, turn(o), Y1, 1.24); sides(skin, turn(o), LAVA_Y, Y1, cliff); }
    // Level 2 and the rock ramp that leads up to it.
    const box = (x0: number, z0: number, x1: number, z1: number): P2[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    const { lane, bulge } = WORKS;
    for (const o of [box(-21, -21, -14.6, -14.5), box(lane.x[0], lane.z[0], lane.x[1], lane.z[1]), box(bulge.x[0], bulge.z[0], bulge.x[1], bulge.z[1])]) {
      paving(skin, turn(o), Y2, 1.18);
      sides(skin, turn(o), LAVA_Y, Y2, { ...cliff, joint: 1.6 });
    }
    const { x, z } = RAMPS.r1, up = (v: number): number => Y1 + ((z[1] - v) / (z[1] - z[0])) * (Y2 - Y1);
    paving(skin, turn(box(x[0], z[0], x[1], z[1])), 0, 1, (_, v) => up(k ? -v : v));
    const p = (a: number, y: number, b: number): Point => (k ? [-a, y, -b] : [a, y, b]);
    columns(skin, p(x[1], LAVA_Y, z[1]), p(x[1], LAVA_Y, z[0]), p(x[1], Y2, z[0]), p(x[1], Y1, z[1]), cliff);
    columns(skin, p(x[0], LAVA_Y, z[1]), p(x[1], LAVA_Y, z[1]), p(x[1], Y1, z[1]), p(x[0], Y1, z[1]), cliff);
    // Column groups: cover on the shore, broken pipes of basalt along the wall.
    for (const [cx, cz, r, h] of COLUMNS) bundle(skin, turnXZ([cx, cz], k), r, Y1, h);
    for (const p of PIPES) post(skin, turnXZ([p[0], p[1]], k), p[2], LAVA_Y, p[3], 0.95, ([x, z]) => (k ? breakAt(p, -x, -z) : breakAt(p, x, z)));
  }
  needle(skin);
}

/** Cover on the shore: a hexagonal column whose sides are folded like the walls. */
function bundle(skin: Skin, [x, z]: P2, r: number, y0: number, y1: number): void {
  if (!skin.fine) return post(skin, [x, z], r, y0, y1, 1.35);
  sides(skin, hexagon(x, z, r), y0, y1, { width: 0.31, depth: 0.075, joint: 0.75, tint: basalt(1.5), lid: 'wall' });
  head(skin, x, z, r, y1, scale(basalt(1.5)([x, y1, z], hash(x * 10, z * 10)), 1.1));
}
function head(skin: Skin, x: number, z: number, r: number, y: number, t: Point, top = (_: P2): number => y): void {
  const pts = hexagon(x, z, r).reverse().map((p): Point => [p[0], top(p), p[1]]), uv = (p: Point): [number, number] => [1.7 + (p[0] - x) * 0.15, 1.4 + (p[2] - z) * 0.15];
  if (!skin.fine) return skin.emit('wall', t, pts, undefined, pts.map(uv));
  const inner = pts.map((p): Point => [x + (p[0] - x) * 0.86, y + (p[1] - y) * 0.86, z + (p[2] - z) * 0.86]), rim = scale(t, 1.35);
  skin.emit('wall', t, inner, undefined, inner.map(uv));
  pts.forEach((p, i) => { const j = (i + 1) % 6, q = [p, pts[j]!, inner[j]!, inner[i]!]; skin.emit('wall', rim, q, undefined, q.map(uv)); });
}
/** One hexagonal column with a flat head, or one that follows `top`. */
function post(skin: Skin, [x, z]: P2, r: number, y0: number, y1: number, shade: number, top = (_: P2): number => y1): void {
  const o = hexagon(x, z, r), tint = basalt(shade), piece = hash(x * 10, z * 10), rows = skin.fine ? Math.max(1, Math.round((y1 - y0) / 1.3)) : 1;
  o.forEach((a, i) => {
    const b = o[(i + 5) % 6]!; // counter-clockwise from outside
    for (let k = 0; k < rows; k++) {
      const q = (p: P2, t: number): Point => [p[0], y0 + ((top(p) - y0) * t) / rows, p[1]], pts = [q(a, k), q(b, k), q(b, k + 1), q(a, k + 1)];
      const face = 0.95 + 0.4 * hash(i, x * 9, z * 9) * (0.8 + 0.4 * hash(k, i, x * 7));
      if (skin.cull && skin.buried(scale(pts.reduce((s, v) => add(s, v)), 0.25), [(a[0] + b[0]) / 2 - x, 0, (a[1] + b[1]) / 2 - z], 0.05)) continue;
      const send = (s0: number, s1: number, k0: number, k1: number): void => {
        const at = (s: number, e: Point, g: Point): Point => add(scale(e, 1 - s), g, s), [A, B, C, D] = pts as [Point, Point, Point, Point];
        const list = [at(s0, A, B), at(s1, A, B), at(s1, D, C), at(s0, D, C)];
        skin.emit('wall', [1, 1, 1], list, list.map((v, n) => scale(tint(v, piece), face * (n === 0 || n === 3 ? k0 : k1) * (n < 2 ? 0.86 : 1.08))), list.map((v, n): [number, number] => [1.7 + (n === 0 || n === 3 ? 0 : 0.2), 1.35 + ((v[1] - y0) % 1) * 0.2]));
      };
      // Worn edges catch the light, the faces between them are hollow and darker.
      if (skin.fine) { send(0, 0.14, 1.9, 1.05); send(0.14, 0.86, 1.05, 1.05); send(0.86, 1, 1.05, 1.9); } else send(0, 1, 1.2, 1.2);
    }
  });
  head(skin, x, z, r, y1, scale(tint([x, y1, z], piece), 1.25), top);
}

/** The needle: columns that bundle at its waist and spread under the crown, with the channel of the lava on one shoulder. */
function needle(skin: Skin): void {
  const ring = (r: number): P2[] => Array.from({ length: 8 }, (_, i): P2 => [r * Math.cos(((i + 0.5) * Math.PI) / 4), r * Math.sin(((i + 0.5) * Math.PI) / 4)]);
  for (let s = 0; s + 1 < NEEDLE.length; s++) {
    const [y0, r0] = NEEDLE[s]!, [y1, r1] = NEEDLE[s + 1]!, a = ring(r0), b = ring(r1);
    for (let i = 0; i < 8; i++) {
      const j = (i + 7) % 8;
      columns(skin, [a[i]![0], y0, a[i]![1]], [a[j]![0], y0, a[j]![1]], [b[j]![0], y1, b[j]![1]], [b[i]![0], y1, b[i]![1]], { width: 0.72, depth: 0.09, joint: 2.1, tint: basalt(1.15) });
    }
  }
  // Shoulders with the channels: south-east full of lava (calderaLava.ts), north-west dry.
  const [p0, p1] = SPOUT.r, [y0, y1] = SPOUT.y, h = SPOUT.half;
  for (const k of [1, -1]) {
    const at = (p: number, y: number, q: number): Point => [k * (p - q) * S, y, k * (p + q) * S];
    const w = (p: number): number => h * (1 - (0.2 * (p - p0)) / (p1 - p0));
    const tint = basalt(1.1), face = (seed: number, ...pts: Point[]): void => skin.emit('wall', [1, 1, 1], pts, pts.map((q) => tint(q, hash(seed, k))), pts.map((_, i): [number, number] => [1.7 + (i % 3 ? 0.2 : 0), 1.4 + (i > 1 ? 0.2 : 0)]));
    const lip = 0.2;
    for (const g of [1, -1]) {
      const order = (...pts: Point[]): Point[] => (g > 0 ? pts : pts.reverse());
      face(1 + g, ...order(at(p1, y0, g * w(p1)), at(p0, y0, g * w(p0)), at(p0, y1, g * w(p0)), at(p1, y1, g * w(p1))));
      face(4 + g, ...order(at(p1, y1, g * w(p1)), at(p0, y1, g * w(p0)), at(p0, y1, g * (w(p0) - lip)), at(p1, y1, g * (w(p1) - lip))));
      face(7 + g, ...order(at(p1, y1, g * (w(p1) - lip)), at(p0, y1, g * (w(p0) - lip)), at(p0, y0 + 0.35, g * (w(p0) - lip)), at(p1, y0 + 0.35, g * (w(p1) - lip))));
    }
    face(11, at(p0, y0, w(p0)), at(p1, y0, w(p1)), at(p1, y0, -w(p1)), at(p0, y0, -w(p0)));
    face(12, at(p1, y0, w(p1)), at(p1, y0 + 0.35, w(p1)), at(p1, y0 + 0.35, -w(p1)), at(p1, y0, -w(p1)));
    for (const g of [1, -1]) { const q = [at(p1, y0 + 0.35, g * w(p1)), at(p1, y1, g * w(p1)), at(p1, y1, g * (w(p1) - lip)), at(p1, y0 + 0.35, g * (w(p1) - lip))]; face(14 + g, ...(g > 0 ? q : q.reverse())); }
    if (k < 0) face(13, at(p0, y0 + 0.35, -w(p0)), at(p1, y0 + 0.35, -w(p1)), at(p1, y0 + 0.35, w(p1)), at(p0, y0 + 0.35, w(p0)));
  }
}
