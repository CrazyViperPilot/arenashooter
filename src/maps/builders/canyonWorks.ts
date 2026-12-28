// What people brought to CONDOR CANYON: glass skywalks, two hanging bridges, an old ruin, crates, an upturned dory, lamps, pads and
// pedestals - and the plants, which came on their own. Decoration and the faces of the `bare` prims; no colliders.
import type { Vec3T } from '../../core/types';
import {
  BANK_Y, BENDS, BRIDGE, CAVE_LAMPS, CRATES, DORY, onBend, PARTS, RAIL_BAR, RAIL_H, RAILS, RAMP, RIM_Y, RUIN, SHELF_Y, SKYWALK,
} from '../canyon';
import type { MapDef } from '../MapDef';
import { plated } from './calderaParts';
import { grain } from './canyonRock';
import { band, cord, graded, slack, turned } from './caravanParts';
import { add, facesOf, hash, scale, Skin } from './caravanSkin';
import { Frame, horizontal, type Finish, type Point } from './steelwork';

const signs = [-1, 1] as const, DEG = 180 / Math.PI;
const ringOf = (n: number, r: number, y: number, turn = 0): Point[] => Array.from({ length: n }, (_, i): Point => [r * Math.sin((i * 2 * Math.PI) / n + turn), y, r * Math.cos((i * 2 * Math.PI) / n + turn)]);
/** Both copies of the arena: the frame as built and turned by 180 degrees. */
const copies = (skin: Skin): Frame[] => [new Frame(skin.emit, [0, 0, 0], 0, skin.fine), new Frame(skin.emit, [0, 0, 0], 2, skin.fine)];

/** Handrail over a clip: pale bar on iron posts, two wires below. */
function rail(f: Frame, a: Vec3T, b: Vec3T, bar: Finish, step: number): void {
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]), nx = (-(b[2] - a[2]) / l) * 0.05, nz = ((b[0] - a[0]) / l) * 0.05, lo = RAIL_H - RAIL_BAR + 0.02;
  const at = (p: Vec3T, s: number, y: number): Point => [p[0] + nx * s, p[1] + y, p[2] + nz * s];
  f.face(bar, at(a, 1, RAIL_H), at(b, 1, RAIL_H), at(b, -1, RAIL_H), at(a, -1, RAIL_H));
  f.face(bar, at(a, 1, lo), at(b, 1, lo), at(b, 1, RAIL_H), at(a, 1, RAIL_H));
  f.face(bar, at(b, -1, lo), at(a, -1, lo), at(a, -1, RAIL_H), at(b, -1, RAIL_H));
  if (f.fine) f.face(bar, at(a, -1, lo), at(b, -1, lo), at(b, 1, lo), at(a, 1, lo));
  const n = Math.max(1, Math.round(l / (f.fine ? step : step * 1.8)));
  for (let i = 0; i <= n; i++) {
    const p = add(scale([...a] as Point, 1 - i / n), [...b] as Point, i / n);
    cord(f, 'skyIron', [p[0], p[1] - 0.04, p[2]], [p[0], p[1] + lo, p[2]], 0.03, f.fine ? 4 : 3);
  }
  for (const y of f.fine ? [0.3, 0.56] : [0.45]) cord(f, 'skySteelDeep', at(a, 0, y), at(b, 0, y), 0.011, 3);
}

/** Horseshoe of glass: panes between two steel beams, cross ribs, struts down to the cliff. */
function skywalk(f: Frame): void {
  const S = SKYWALK, y = RIM_Y, low = RIM_Y - S.deck, legs = f.fine ? 3 : 1;
  // Stations along the walk: a point for every radius.
  const at: ((r: number) => Point)[] = [];
  for (let i = 0; i <= legs; i++) at.push((r) => [S.foot + ((S.x - S.foot) * i) / legs, 0, S.z - r]);
  for (let i = 1; i <= BENDS; i++) at.push((r) => { const [x, z] = onBend(r, i / BENDS); return [x, 0, z]; });
  for (let i = 1; i <= legs; i++) at.push((r) => [S.x + ((S.foot - S.x) * i) / legs, 0, S.z + r]);
  const q = (i: number, r: number, h: number): Point => { const p = at[i]!(r); return [p[0], h, p[2]]; };
  const beam = 0.24, a = S.inner, b = S.outer;
  for (let i = 0; i + 1 < at.length; i++) {
    const j = i + 1, top = (m: Finish, r0: number, r1: number, shade: readonly number[]): void => graded(f, m, [q(j, r1, y), q(j, r0, y), q(i, r0, y), q(i, r1, y)], shade);
    top('skySteelPale', a, a + beam, [1, 1, 1, 1]);
    top('skySteelPale', b - beam, b, [1, 1, 1, 1]);
    // The pane: a frame of a hand's breadth across, then glass that reflects the sky unevenly.
    const rib = (i0: number, t: number, r: number): Point => { const u = q(i0, r, y), v = q(i0 + 1, r, y); return add(u, add(v, u, -1), t); };
    const m = (a + b) / 2, k = 0.9 + 0.25 * hash(i, 7), l = 0.9 + 0.25 * hash(i, 9);
    graded(f, 'skyGlass', [rib(i, 1, m), rib(i, 1, a + beam), rib(i, 0.07, a + beam), rib(i, 0.07, m)], [k, k * 1.35, k, k * 0.8]);
    graded(f, 'skyGlass', [rib(i, 1, b - beam), rib(i, 1, m), rib(i, 0.07, m), rib(i, 0.07, b - beam)], [l * 1.35, l, l * 0.8, l]);
    f.face('skySteel', rib(i, 0.07, b - beam), rib(i, 0.07, a + beam), rib(i, 0, a + beam), rib(i, 0, b - beam));
    // Beams seen from the side and from below.
    for (const [r, s] of [[a, -1], [b, 1]] as const) {
      const side = [q(i, r, low), q(j, r, low), q(j, r, y), q(i, r, y)];
      f.face('skySteel', ...(s > 0 ? side : side.reverse()));
    }
    f.face('skySteelDeep', q(j, a, low), q(j, b, low), q(i, b, low), q(i, a, low));
  }
  // Curved girder under the middle of the walk and struts to the rock.
  for (let i = 0; i + 1 < at.length; i++) cord(f, 'skyIron', q(i, 2.4, low - 0.16), q(i + 1, 2.4, low - 0.16), 0.17, f.fine ? 5 : 4);
  for (const s of signs) {
    const foot: Point = [S.foot + 0.05, 4.4, S.z + s * 2.4];
    cord(f, 'skyIron', foot, [S.x - 0.4, low - 0.2, S.z + s * 2.4], 0.12, f.fine ? 5 : 4);
    if (f.fine) cord(f, 'skySteelDeep', [S.foot + 0.05, 5.7, S.z + s * 2.4], [S.x + 1, low - 0.2, S.z + s * 2.4], 0.07, 4);
  }
}

/** Steel landing between the south leg of the walk and the rim. */
function platform(skin: Skin, f: Frame): void {
  const { x, z } = SKYWALK.platform, y = RIM_Y, low = y - SKYWALK.deck;
  const n = skin.fine ? 4 : 2;
  for (let i = 0; i < n; i++) {
    const a = x[0] + ((x[1] - x[0]) * i) / n, b = x[0] + ((x[1] - x[0]) * (i + 1)) / n;
    f.face('skyGrate', [a, y, z[1] - 0.14], [b, y, z[1] - 0.14], [b, y, z[0] + 0.14], [a, y, z[0] + 0.14]);
    f.face('skyIronDeep', [a, low, z[0]], [b, low, z[0]], [b, low, z[1]], [a, low, z[1]]);
    if (i) for (const w of [a - 0.05, a + 0.05]) f.box('skyIron', w, low - 0.1, (z[0] + z[1]) / 2, 0.04, 0.2, z[1] - z[0], true);
  }
  for (const v of [z[0], z[1] - 0.14]) f.face('skySteelPale', [x[0], y, v + 0.14], [x[1], y, v + 0.14], [x[1], y, v], [x[0], y, v]);
  f.face('skySteel', [x[0], low, z[1]], [x[1], low, z[1]], [x[1], y, z[1]], [x[0], y, z[1]]);
  f.face('skySteel', [x[0], low, z[0]], [x[0], low, z[1]], [x[0], y, z[1]], [x[0], y, z[0]]);
  f.face('skySteel', [x[1], low, z[1]], [x[1], low, z[0]], [x[1], y, z[0]], [x[1], y, z[1]]);
  for (const u of [-9.2, -6]) cord(f, 'skyIron', [u, 5.3, -14.25], [u, low - 0.05, -12.4], 0.09, f.fine ? 5 : 4);
}

/** Hanging bridge: planks across, a tarred beam on either side, ropes from four posts. */
function bridge(f: Frame): void {
  const { x, z, deck } = BRIDGE, y = SHELF_Y, low = y - deck, n = f.fine ? 17 : 8, w = (x[1] - x[0]) / n;
  for (let i = 0; i < n; i++) {
    const a = x[0] + i * w, b = a + w, m: Finish = hash(i, 4) < 0.25 ? 'timberPale' : hash(i, 5) < 0.2 ? 'timberDeep' : 'timber', k = 0.86 + 0.28 * hash(i, 6);
    graded(f, m, [[a + 0.02, y, z[1]], [b - 0.02, y, z[1]], [b - 0.02, y, z[0]], [a + 0.02, y, z[0]]], [k, k, k * 1.08, k * 1.08]);
    f.face('timberDeep', [a - 0.02, y - 0.005, z[1]], [a + 0.02, y - 0.005, z[1]], [a + 0.02, y - 0.005, z[0]], [a - 0.02, y - 0.005, z[0]]);
  }
  f.face('timberDeep', [x[0], low, z[1]], [x[1], low, z[1]], [x[1], y, z[1]], [x[0], y, z[1]]);
  f.face('timberDeep', [x[1], low, z[0]], [x[0], low, z[0]], [x[0], y, z[0]], [x[1], y, z[0]]);
  f.face('viga', [x[0], low, z[0]], [x[1], low, z[0]], [x[1], low, z[1]], [x[0], low, z[1]]);
  for (const s of signs) {
    const v = s < 0 ? z[0] - 0.09 : z[1] + 0.09, ends = [x[0] + 0.1, x[1] - 0.1] as const;
    for (const u of ends) { cord(f, 'viga', [u, low - 0.4, v], [u, y + 2.3, v], 0.065, f.fine ? 5 : 4); if (f.fine) cord(f, 'hempRope', [u, y + 2.02, v], [u, y + 2.18, v], 0.08, 5); }
    const line = slack([ends[0], y + 2.1, v], [ends[1], y + 2.1, v], 1.12, f.fine ? 8 : 4);
    for (let i = 0; i + 1 < line.length; i++) cord(f, 'hempRope', line[i]!, line[i + 1]!, 0.028, f.fine ? 4 : 3);
    if (f.fine) for (let i = 1; i + 1 < line.length; i++) cord(f, 'hempRope', [line[i]![0], y - 0.1, v], line[i]!, 0.014, 3);
  }
}

/** Walls of the ruin: courses of flat stones, a ragged crown, stumps of the roof beams. */
function ruin(skin: Skin, f: Frame): void {
  // The shared grit without its cracks and puddles, one even piece per stone.
  const stones = new Skin((slot, tint, pts, tints) => skin.emit(slot, tint, pts, tints, grain(pts)), skin.fine, skin.solid, skin.cull, skin.key);
  PARTS.cover.slice(0, RUIN.length).concat(PARTS.cover.slice(PARTS.cover.length / 2, PARTS.cover.length / 2 + RUIN.length)).forEach((p) => {
    for (const face of facesOf(p)) {
      if (face.n[1] < -0.5) continue;
      plated(stones, face, { cell: [0.6, 0.29], finish: 'masonrySand', spread: 0.42, shade: (q) => { const k = 0.92 + 0.16 * hash(q[0] * 11, q[1] * 11, q[2] * 11); return [k, k * 0.98, k * 0.94]; } });
    }
  });
  for (const g of [f, new Frame(skin.emit, [0, 0, 0], 2, skin.fine)]) {
    for (const [a, b] of RUIN) {
      const along = b[0] - a[0] > b[2] - a[2], l = along ? b[0] - a[0] : b[2] - a[2], n = Math.max(2, Math.round(l / (skin.fine ? 0.55 : 1.1)));
      for (let i = 0; i < n; i++) {
        const h = 0.05 + 0.2 * hash(i, a[0] * 10, a[2] * 10), t = ((i + 0.5) / n) * l, w = (l / n) * (0.75 + 0.2 * hash(i, 3)), m: Finish = hash(i, 8) < 0.4 ? 'masonryPale' : 'masonrySand';
        g.box(m, along ? a[0] + t : (a[0] + b[0]) / 2, b[1] + h / 2 - 0.01, along ? (a[2] + b[2]) / 2 : a[2] + t, along ? w : 0.42, h, along ? 0.42 : w, true);
      }
    }
    const [a, b] = RUIN[0]!;
    for (let i = 0; i < 4; i++) cord(g, 'viga', [a[0] + 0.5 + i * 0.75, SHELF_Y + 1.95, a[2] - 0.22], [a[0] + 0.5 + i * 0.75, SHELF_Y + 1.95, b[2] + 0.2], 0.075, skin.fine ? 6 : 4);
    // A door that was walled up long ago, and the sign of the condor beside it.
    g.face('masonryDeep', [a[0] + 0.55, SHELF_Y + 0.02, b[2] + 0.012], [a[0] + 1.15, SHELF_Y + 0.02, b[2] + 0.012], [a[0] + 1.25, SHELF_Y + 1.35, b[2] + 0.012], [a[0] + 0.45, SHELF_Y + 1.35, b[2] + 0.012]);
    condorSign(turned(g, a[0] + 2.2, SHELF_Y + 1.15, b[2] + 0.014), 0.55);
  }
}
/** Rock drawing of a bird with spread wings, in the plane z = 0; half span `k`. */
function condorSign(f: Frame, k: number): void {
  const q = (...p: [number, number][]): void => f.face('petroglyph', ...p.map(([a, b]): Point => [a * k, b * k, 0]));
  q([-0.13, -0.42], [0.13, -0.42], [0.17, 0.26], [-0.17, 0.26]);
  q([-0.07, 0.26], [0.07, 0.26], [0.07, 0.5], [-0.07, 0.5]);
  q([-0.26, -0.72], [0.26, -0.72], [0.1, -0.42], [-0.1, -0.42]);
  for (const s of signs) {
    const w = (...p: [number, number][]): void => q(...(s > 0 ? p : p.slice().reverse()).map(([a, b]): [number, number] => [a * s, b]));
    w([0.17, 0.02], [0.92, 0.12], [1, 0.34], [0.17, 0.24]);
    for (const x of [0.34, 0.56, 0.78]) w([x, -0.32 + x * 0.12], [x + 0.11, -0.3 + x * 0.12], [x + 0.11, 0.09], [x, 0.06]);
  }
}

/** Timber crates with corner boards and rope handles. */
function crates(f: Frame): void {
  CRATES.forEach(([a, b], i) => {
    const w = b[0] - a[0], h = b[1] - a[1], d = b[2] - a[2], g = turned(f, (a[0] + b[0]) / 2, a[1], (a[2] + b[2]) / 2), main: Finish = i === 1 ? 'doryTeal' : 'timber';
    for (let s = 0; s < 4; s++) {
      const t = new Frame((m, k, p, v, uv) => g.emit(m, k, p.map((q) => g.at(...q)), v, uv), [0, 0, 0], s, f.fine), half = (s % 2 ? d : w) / 2, out = (s % 2 ? w : d) / 2;
      const rows = f.fine ? 4 : 1;
      for (let r = 0; r < rows; r++) { const k = 0.85 + 0.3 * hash(i, s, r); graded(t, main, [[-half, (h * r) / rows, out - 0.03], [half, (h * r) / rows, out - 0.03], [half, (h * (r + 1)) / rows - 0.012, out - 0.03], [-half, (h * (r + 1)) / rows - 0.012, out - 0.03]], [k * 0.8, k * 0.8, k, k]); }
      for (const e of signs) t.box('timberPale', e * (half - 0.06), h / 2, out - 0.015, 0.12, h, 0.03, false);
      for (const y of [0.07, h - 0.07]) t.box('timberPale', 0, y, out - 0.015, w > 0 ? 2 * half - 0.24 : 0, 0.12, 0.03, false);
      if (f.fine) t.beam('timberPale', -half + 0.16, 0.14, half - 0.16, h - 0.14, out - 0.018, 0.09, 0.024);
    }
    const n = f.fine ? 4 : 1;
    for (let k = 0; k < n; k++) { const x0 = -w / 2 + (w * k) / n, x1 = -w / 2 + (w * (k + 1)) / n, c = 0.9 + 0.25 * hash(i, k, 9); graded(g, 'timberPale', [[x0 + 0.006, h, d / 2], [x1 - 0.006, h, d / 2], [x1 - 0.006, h, -d / 2], [x0 + 0.006, h, -d / 2]], [c, c, c, c]); }
  });
}

/** Flat river boat, turned over to dry: orange hull, white stripe, two runners on its bottom. */
function dory(f: Frame): void {
  const [hx, hy, hz] = DORY.half, g = turned(f, DORY.at[0], BANK_Y, DORY.at[1], DORY.yaw), H = hy * 2, cut = 0.07;
  const ring = (y: number): Point[] => { const t = y / H, a = hx - cut * t, b = hz - cut * t, c = 0.09; return [[-a + c, y, b], [a - c, y, b], [a, y, b - c], [a, y, -b + c], [a - c, y, -b], [-a + c, y, -b], [-a, y, -b + c], [-a, y, b - c]]; };
  const levels: readonly (readonly [number, number, Finish])[] = [[0, 0.1, 'timberDeep'], [0.1, 0.52, 'doryOrange'], [0.52, 0.66, 'doryWhite'], [0.66, H, 'doryOrange']];
  for (const [y0, y1, m] of levels) { const a = ring(y0), b = ring(y1); a.forEach((p, i) => { const j = (i + 1) % 8, k = 0.88 + 0.2 * hash(i, y0 * 10); graded(g, m, [p, a[j]!, b[j]!, b[i]!], [k * 0.86, k * 0.86, k, k]); }); }
  graded(g, 'doryOrange', ring(H), [1, 1.05, 1, 0.94, 0.98, 1.02, 1, 0.95]);
  for (const s of signs) g.box('timberPale', 0, H + 0.02, s * 0.3, hx * 2 - 0.5, 0.05, 0.07, true);
}

/** Pad: a dark disc let into the rock, a steel rim and three nested arrow heads of orchid light that point along the flight (+z). */
function blossomPad(f: Frame, r: number): void {
  const n = f.fine ? 24 : 12, d = horizontal(f, 0), out = ringOf(n, r + 0.5, 0), rim = ringOf(n, r + 0.4, 0.045), low = ringOf(n, r + 0.2, 0.028);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    f.face('skyIron', out[i]!, out[j]!, rim[j]!, rim[i]!);
    f.face(i % 6 === 0 ? 'skySteelPale' : 'skyIronDeep', rim[i]!, rim[j]!, low[j]!, low[i]!);
  }
  f.face('skyIronDeep', ...low);
  band(d, 'blossom', 0, 0, 0.036, r + 0.02, r + 0.13, n);
  for (let i = 0; i < 3; i++) for (const s of signs) {
    const z = -0.42 + i * 0.36, w = 0.5 - i * 0.09, q: Point[] = [[0, 0.036, z + 0.34], [0, 0.036, z + 0.13], [s * w, 0.036, z - 0.2], [s * w, 0.036, z + 0.01]];
    f.face((['blossomDim', 'blossom', 'blossomHot'] as const)[i]!, ...(s > 0 ? q.reverse() : q));
  }
  for (let i = 0; i < 2; i++) for (const s of signs) { // and two more in front of the rim
    const z = r + 0.78 + i * 0.32, q: Point[] = [[0, 0.02, z + 0.2], [0, 0.02, z], [s * 0.42, 0.02, z - 0.26], [s * 0.42, 0.02, z - 0.06]];
    f.face(i ? 'blossomDim' : 'blossom', ...(s > 0 ? q.reverse() : q));
  }
}
/** Where a flight ends: two thin wings around a broken ring. */
function landingMark(f: Frame): void {
  const d = horizontal(f, 0), n = 24;
  for (let i = 0; i < 3; i++) band(d, 'viga', 0, 0, 0.018, 1.0, 1.08, n, i * 8 + 1, i * 8 + 7);
  for (const s of signs) { const q: Point[] = [[0, 0.018, 0.26], [0, 0.018, 0.08], [s * 0.46, 0.018, -0.22], [s * 0.46, 0.018, -0.08]]; f.face('blossomDim', ...(s > 0 ? q.reverse() : q)); }
}
/** Foot of a pickup: a round grindstone with an iron tyre. */
function socket(f: Frame, k = 1): void {
  const n = f.fine ? 10 : 6, low = ringOf(n, 0.47 * k, 0), rim = ringOf(n, 0.41 * k, 0.07);
  for (let i = 0; i < n; i++) f.face('skyIron', low[i]!, low[(i + 1) % n]!, rim[(i + 1) % n]!, rim[i]!);
  f.face('skySteelPale', ...rim);
  f.face('skyIronDeep', ...ringOf(n, 0.33 * k, 0.074));
}

/** Oil lamp under the roof of the cave. */
function lamp(f: Frame, roof: number): void {
  const top = ringOf(4, 0.17, 0.16, Math.PI / 4), foot = ringOf(4, 0.12, -0.14, Math.PI / 4), tip = ringOf(4, 0.04, 0.28, Math.PI / 4), pane = ringOf(4, 0.145, 0.16, Math.PI / 4);
  cord(f, 'skyIronDeep', [0, 0.26, 0], [0, roof, 0], 0.02, 3);
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; f.face('caveLamp', foot[i]!, foot[j]!, pane[j]!, pane[i]!); f.face('skyIronDeep', top[i]!, top[j]!, tip[j]!, tip[i]!); }
  f.face('skyIronDeep', ...foot.slice().reverse());
}
/** Pit props at the mouths of the cave. */
function props(f: Frame): void {
  for (const s of signs) {
    const x = s * 2.72;
    for (const z of [-9.66, -12.34]) f.box('viga', x, 1.55, z, 0.2, 3.1, 0.13, true);
    f.box('timberDeep', x, 3.13, -11, 0.24, 0.16, 2.7, true);
  }
}

// --- plants -----------------------------------------------------------------------------------------------------------------
/** Pine or juniper: a crooked trunk and ragged crowns, long and short boughs in turn. */
export function pine(f: Frame, x: number, y: number, z: number, h: number): void {
  const n = f.fine ? 8 : 5, seed = Math.round(x * 13 + z * 29), tiers = f.fine ? 4 : 2, lean = 0.12 * h * (hash(seed, 5) - 0.5);
  cord(f, 'viga', [x, y - 0.3, z], [x + lean * 0.5, y + h * 0.5, z], 0.032 * h, 3);
  for (let t = 0; t < tiers; t++) {
    const k0 = t / tiers, y0 = y + h * (0.16 + 0.62 * k0), y1 = y + h * (0.42 + 0.58 * ((t + 1) / tiers)), r = h * (0.3 - 0.2 * k0), cx = x + lean * k0, tip: Point = [x + lean * (k0 + 0.3), y1, z];
    const ring = Array.from({ length: n }, (_, i): Point => { const w = (i * 2 * Math.PI) / n + t * 0.7, k = r * (i % 2 ? 0.62 : 1) * (0.75 + 0.45 * hash(i, seed, t)); return [cx + k * Math.cos(w), y0 + (i % 2 ? 0.07 : -0.02) * h * (0.5 + hash(i, t, seed)), z - k * Math.sin(w)]; });
    ring.forEach((p, i) => graded(f, hash(i, t, seed + 3) < 0.35 ? 'pinePale' : 'pine', [p, ring[(i + 1) % n]!, tip], [0.75, 0.9, 1.5]));
    if (t === 0) f.face('pine', ...ring.slice().reverse());
  }
}
/** Agave: a rosette of stiff leaves. */
function agave(f: Frame, x: number, y: number, z: number, r: number): void {
  const n = f.fine ? 9 : 5, seed = Math.round(x * 17 + z * 7);
  for (let i = 0; i < n; i++) {
    const w = (i * 2 * Math.PI) / n + hash(seed), k = r * (0.75 + 0.4 * hash(i, seed)), up = r * (0.45 + 0.6 * hash(seed, i)), c = Math.cos(w), s = Math.sin(w);
    const tip: Point = [x + c * k, y + up, z - s * k], a: Point = [x + s * 0.13 * r, y, z + c * 0.13 * r], b: Point = [x - s * 0.13 * r, y, z - c * 0.13 * r], m: Point = [x + c * k * 0.45, y + up * 0.36, z - s * k * 0.45];
    graded(f, i % 3 ? 'agave' : 'agavePale', [a, m, tip], [0.6, 0.9, 1.3]);
    graded(f, i % 3 ? 'agave' : 'agavePale', [m, b, tip], [0.9, 0.6, 1.3]);
    graded(f, 'agave', [b, a, tip], [0.5, 0.5, 0.9]);
  }
}
/** Places out of the way: on boulders, in corners, on ledges and on the outer walls. x, foot, z, size. */
const PINES: readonly (readonly [number, number, number, number])[] = [
  [-3.2, 8.7, -21.6, 2.3], [3.2, 8.7, -21.7, 2.8], [8.8, 8.7, -21.6, 1.9], [14.6, 8.9, -21.6, 2.6], [21.7, 6.1, -17.4, 2.4], [21.6, 6.1, -12, 1.8], [21.7, 4.7, -4.4, 2.2], [21.7, 4.7, 5.8, 2.6], [21.7, 4.3, 12.4, 1.9], [21.6, 4.3, 19, 2.4], [17.6, 4.3, 21.7, 1.8],
];
const AGAVES: readonly (readonly [number, number, number, number])[] = [
  [20.72, SHELF_Y, -20.72, 0.42], [-9.62, RIM_Y, -20.7, 0.45], [3.4, RIM_Y + 1.42, -18.6, 0.5], [-9.6, BANK_Y, -14.2, 0.5], [9.1, BANK_Y, -14.3, 0.55], [20.7, BANK_Y, 20.7, 0.55], [12.78, SHELF_Y, -13.8, 0.42], [20.1, SHELF_Y + 1.32, -1.2, 0.42],
];

export function works(skin: Skin, map: MapDef): void {
  for (const f of copies(skin)) {
    skywalk(f);
    platform(skin, f);
    bridge(f);
    crates(f);
    dory(f);
    props(f);
    RAILS.forEach(([a, b], i) => { const wood = i >= RAILS.length - 2; rail(f, a, b, wood ? 'timberPale' : 'skySteelPale', wood ? 1.4 : 1.9); });
    for (const [x, y, z, h] of PINES) pine(f, x, y, z, h);
    for (const [x, y, z, r] of AGAVES) agave(f, x, y, z, r);
  }
  const f = new Frame(skin.emit, [0, 0, 0], 0, skin.fine);
  ruin(skin, f);
  for (const [x, y, z] of CAVE_LAMPS) lamp(turned(f, x, y, z), 3.2 - y);
  for (const p of map.jumpPads) {
    const yaw = Math.atan2(p.target[0] - p.pos[0], p.target[2] - p.pos[2]) * DEG;
    blossomPad(turned(f, ...p.pos, yaw), p.radius);
    landingMark(turned(f, ...p.target, yaw));
  }
  const onRamp = ([x, , z]: Vec3T): boolean => signs.some((s) => s * x > RAMP.rim.x[0] && s * x < RAMP.rim.x[1] && s * z > RAMP.rim.z[0] && s * z < RAMP.rim.z[1]);
  for (const p of map.pickups) if (!onRamp(p.pos)) socket(turned(f, ...p.pos), p.kind === 'armorShard' ? 0.55 : p.kind.startsWith('ammo') ? 0.8 : 1);
}
