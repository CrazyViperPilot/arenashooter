// Masonry, timber and iron of FROST MERIDIAN: walls of the observatory, meridian wall with its gates, hall and terrace, stairs, bridges
// and balconies, crates, the weather hut, lamps, pads and signs.
import { ARM, BALCONY, CLEFT, COURT_Y, CRAG_Y, CRATES, DOORS, DRUM, HUT, ICE_Y, PARTS, PIERS, RAILS, RAMPART_Y, STAIRS, TERRACE, WALKWAY, WALL, type P2 } from '../meridian';
import type { MapDef, Prim } from '../MapDef';
import { plated, type PlateStyle } from './calderaParts';
import { band, cord, disc, turned } from './caravanParts';
import { add, clamp, facesOf, hash, noise, scale, smooth, type Skin } from './caravanSkin';
import { casement, landingRose, lantern, pennants, plinth, rail, rosePad } from './meridianParts';
import { cushion } from './meridianSnow';
import { Frame, horizontal, type Finish, type Point } from './steelwork';

const signs = [-1, 1] as const;
const TAN = Math.tan(Math.PI / 8);
/** Yaw of a frame whose z points out of flat `k` of the drum. */
const yawOf = (k: number): number => 90 - 45 * k;
const flatFrame = (f: Frame, k: number, r: number): Frame => { const w = (k * Math.PI) / 4; return turned(f, r * Math.cos(w), 0, r * Math.sin(w), yawOf(k)); };

/** Hoarfrost climbs from the ground and clings under the edges. */
const frosted = (foot: number) => (p: Point): Point => {
  const k = smooth(1.5, 0, p[1] - foot) * (0.4 + 0.6 * noise(p[0] * 0.9, p[1] * 0.7, p[2] * 0.9)), s = 0.9 + 0.2 * noise(p[0] * 0.4 + 3, p[1] * 0.4, p[2] * 0.4);
  return [s * (1 + 0.55 * k), s * (1 + 0.66 * k), s * (1 + 0.82 * k)];
};
const STONE: PlateStyle = { cell: [1.5, 1.35], finish: 'granite', spread: 0.1, shade: frosted(0) };
const HIGH: PlateStyle = { ...STONE, shade: frosted(RAMPART_Y) };
const PLASTER: PlateStyle = { cell: [1.6, 1.4], finish: 'nightBlue', spread: 0.05 };
const TIMBER: PlateStyle = { cell: [2.4, 0.42], finish: 'larchDeep', spread: 0.22 };
const IRON: PlateStyle = { cell: [1.4, 1.4], finish: 'ironwork', spread: 0.12 };

const dress = (skin: Skin, prims: readonly Prim[], pick: (n: Point, mid: Point) => PlateStyle | null): void => {
  for (const p of prims) for (const face of facesOf(p)) {
    const style = pick(face.n, scale(face.pts.reduce((s, q) => add(s, q)), 1 / face.pts.length));
    if (style) plated(skin, face, style);
  }
};

function drum(skin: Skin, f: Frame): void {
  for (const k of [0, 1, 2, 3]) {
    const out = flatFrame(f, k, DRUM.out), side = DRUM.out * TAN, court = (DOORS.court as readonly number[]).includes(k), high = (DOORS.gallery as readonly number[]).includes(k);
    // Buttress on the corner, cornice, string course, plinth.
    const corner = turned(f, 0, 0, 0, yawOf(k) - 22.5), edge = DRUM.out / Math.cos(Math.PI / 8);
    corner.plate('granitePale', [[-0.34, COURT_Y], [0.34, COURT_Y], [0.34, DRUM.top - 0.3], [-0.34, DRUM.top - 0.3]], edge - 0.3, edge + 0.02);
    out.box('granitePale', 0, DRUM.top - 0.16, 0.16, side * 2 + 0.24, 0.32, 0.36, true);
    out.box('graniteDeep', 0, DRUM.top - 0.42, 0.06, side * 2 + 0.06, 0.2, 0.12, true);
    if (k !== 2) out.box('granitePale', 0, RAMPART_Y - 0.42, 0.04, side * 2, 0.26, 0.09, true);
    const frame = (y: number): void => {
      for (const s of signs) out.box('granitePale', s * (DRUM.door + 0.176), y + DRUM.doorH / 2, 0.03, 0.34, DRUM.doorH, 0.1, false);
      out.box('granitePale', 0, y + DRUM.doorH + 0.206, 0.05, DRUM.door * 2 + 1, 0.4, 0.14, true);
      out.box('brassOld', 0, y + DRUM.doorH + 0.2, 0.125, 0.5, 0.26, 0.03, false);
      const inner = flatFrame(f, k + 4, -DRUM.inner);
      for (const s of signs) inner.box('granitePale', s * (DRUM.door + 0.146), y + DRUM.doorH / 2, 0.02, 0.28, DRUM.doorH, 0.08, false);
      inner.box('granitePale', 0, y + DRUM.doorH + 0.166, 0.03, DRUM.door * 2 + 0.8, 0.32, 0.1, true);
      for (const s of signs) if (y === COURT_Y || k !== 2) lantern(out, s * (DRUM.door + 0.66), y + 2.75, 0.42, 0.4);
    };
    if (court) frame(COURT_Y);
    if (high) { frame(RAMPART_Y); const w = DRUM.door, y = RAMPART_Y + 0.012; out.face('granitePale', [-w, y, 0], [w, y, 0], [w, y, DRUM.inner - DRUM.out], [-w, y, DRUM.inner - DRUM.out]); }
    if (!court && k !== 2) for (const x of [-1.5, 0, 1.5]) casement(out, x, 2.1, 0.9, x ? 1.9 : 2.3);
    if (!high) for (const x of [-1.5, 0, 1.5]) casement(out, x, 6.9, 0.82, x ? 1.2 : 1.5);
    if (k === 0) for (const s of signs) casement(out, s * 2.6, 6.9, 0.62, 1.2);
    interior(f, k, court, high);
  }
  // Floors inside: a ring of slabs in two tones with the brass line of the meridian and the circle of the horizon.
  const n = 32, at = (r: number, a: number, y: number): Point => { const w = (a * 2 * Math.PI) / n, m = ((w + Math.PI / 8) % (Math.PI / 4)) - Math.PI / 8, k = r / Math.cos(m); return [k * Math.cos(w), y, k * Math.sin(w)]; };
  const ring = (m: Finish, r0: number, r1: number, i: number, y: number): void => f.face(m, at(r0, i, y), at(r0, i + 1, y), at(r1, i + 1, y), at(r1, i, y));
  for (let i = 0; i < n / 2; i++) {
    for (const [r0, r1, y0] of [[DRUM.eye, DRUM.out - 0.01, COURT_Y], [DRUM.gallery, DRUM.inner, RAMPART_Y]] as const) {
      const rows = f.fine ? 3 : 2, y = y0 + 0.012;
      for (let j = 0; j < rows; j++) {
        const a = r0 + ((r1 - r0) * j) / rows, b = r0 + ((r1 - r0) * (j + 1)) / rows;
        if (y0) ring((i + j) % 2 ? 'larch' : 'larchDeep', a, b, i, y); else ring((i + j) % 2 ? 'graniteDeep' : 'granite', a, b, i, y);
      }
      ring('brassOld', r0 + 0.12, r0 + 0.24, i, y + 0.005);
      ring('roseDim', r0 + 0.02, r0 + 0.07, i, y + 0.005);
      if (!y0) ring('brassOld', r1 - 0.95, r1 - 0.88, i, y + 0.005);
    }
    // Edge of the gallery, seen from below, and its timber underside.
    const e = DRUM.gallery - 0.004, lo = RAMPART_Y - DRUM.deck, hi = RAMPART_Y + 0.012;
    f.face('granitePale', at(e, i, lo), at(e, i + 1, lo), at(e, i + 1, hi), at(e, i, hi));
    f.face(i % 2 ? 'larch' : 'larchDeep', at(DRUM.inner, i, lo), at(DRUM.inner, i + 1, lo), at(DRUM.gallery, i + 1, lo), at(DRUM.gallery, i, lo));
    f.face('granitePale', at(DRUM.eye - 0.004, i, COURT_Y - DRUM.deck), at(DRUM.eye - 0.004, i + 1, COURT_Y - DRUM.deck), at(DRUM.eye - 0.004, i + 1, 0.012), at(DRUM.eye - 0.004, i, 0.012));
  }
  // Consoles under the gallery.
  for (let i = 0; i < 8; i++) {
    const c = turned(f, 0, 0, 0, -22.5 * i - 11.25);
    c.beam('larch', DRUM.inner - 0.02, 3.7, DRUM.gallery + 0.9, RAMPART_Y - DRUM.deck - 0.1, 0, 0.16, 0.2);
    c.box('larch', (DRUM.inner + DRUM.gallery) / 2 + 0.1, RAMPART_Y - DRUM.deck - 0.09, 0, DRUM.inner - DRUM.gallery - 0.2, 0.18, 0.2, true);
  }
}

/** Constellations of nobody's sky: brass nails and thin lines on night-blue plaster, over panels of larch. */
function interior(f: Frame, k: number, court: boolean, high: boolean): void {
  const g = flatFrame(f, k + 4, -DRUM.inner), side = DRUM.inner * TAN;
  g.box('brassOld', 0, DRUM.top - 0.12, 0.05, side * 2, 0.16, 0.1, false);
  if (!high) {
    const star = (i: number): readonly [number, number] => [-2.4 + (4.8 * i) / 6 + 0.35 * (hash(i, k, 61) - 0.5), RAMPART_Y + 1.5 + 1.8 * hash(i, k, 67)];
    for (let i = 0; i < 7; i++) {
      const [x, y] = star(i), r = 0.05 + 0.05 * hash(i, k, 71);
      g.face('brassBright', [x - r, y, 0.03], [x, y - r * 1.6, 0.03], [x + r, y, 0.03], [x, y + r * 1.6, 0.03]);
      if (i < 6) { const [u, v] = star(i + 1); g.beam('brassOld', x, y, u, v, 0.012, 0.018, 0.02); }
    }
    g.box('larch', 0, RAMPART_Y + 0.5, 0.03, side * 2, 1, 0.06, true);
    g.box('brassOld', 0, RAMPART_Y + 1.02, 0.04, side * 2, 0.05, 0.08, true);
    lantern(g, 0, RAMPART_Y + 3.2, 0.42, 0.4);
  }
  if (!court) {
    g.box('larch', 0, 0.55, 0.03, side * 2, 1.1, 0.06, true);
    g.box('brassOld', 0, 1.12, 0.04, side * 2, 0.05, 0.08, true);
    // Star map: a disc with rings.
    disc(g, 'nightBlue', 0, 2.9, 0.03, 1.15, f.fine ? 24 : 12);
    band(g, 'brassOld', 0, 2.9, 0.05, 1.12, 1.24, f.fine ? 24 : 12);
    for (const r of [0.45, 0.8]) band(g, 'brassOld', 0, 2.9, 0.04, r, r + 0.025, f.fine ? 24 : 12);
    for (let i = 0; i < (f.fine ? 16 : 8); i++) { const a = hash(i, 3, k) * 6.28, r = 1.05 * Math.sqrt(hash(i, 5, k)), s = 0.02 + 0.03 * hash(i, 7), x = r * Math.cos(a), y = 2.9 + r * Math.sin(a); g.face('whitewash', [x - s, y, 0.045], [x, y - s, 0.045], [x + s, y, 0.045], [x, y + s, 0.045]); }
    for (const s of signs) lantern(g, s * 2.2, 2.9, 0.42, 0.4);
  }
}

/** Meridian wall, seen from the north arm. */
function arm(skin: Skin, f: Frame): void {
  const [g0, g1] = ARM.gate, mid = -(g0 + g1) / 2, house = ARM.house;
  // Brass line with a tick for every degree.
  const y = RAMPART_Y + 0.016;
  const flat = (m: Finish, x0: number, x1: number, z0: number, z1: number, h = y): void => f.face(m, [x0, h, z1], [x1, h, z1], [x1, h, z0], [x0, h, z0]);
  flat('brassBright', -0.05, 0.05, -WALL, -DRUM.out);
  for (let i = 0; i < (f.fine ? 26 : 13); i++) { const z = -DRUM.out - 0.4 - i * (f.fine ? 0.5 : 1), w = i % 5 === 0 ? 0.5 : 0.24; flat('brassOld', -w, -0.07, z - 0.03, z + 0.03); flat('brassOld', 0.07, w, z - 0.03, z + 0.03); }
  // Snow along both edges of the top.
  for (const s of signs) for (const [z0, z1, x] of [[-17.5, -house.z[1], ARM.half], [-house.z[0], -DRUM.out - 0.3, ARM.half]] as const) {
    if (z0 === -17.5 && s > 0) continue; // the walkway joins here
    for (let i = 0, n = f.fine ? 6 : 3; i < n; i++) {
      const a = z0 + ((z1 - z0) * i) / n, b = z0 + ((z1 - z0) * (i + 1)) / n, w = (q: number): number => 0.24 + 0.24 * noise(q * 1.4, s * 5), e = s * (x + 0.05);
      const top: Point[] = [[e, y + 0.05, b], [e, y + 0.05, a], [s * (x - w(a)), y - 0.01, a], [s * (x - w(b)), y - 0.01, b]], face: Point[] = [[e, y - 0.1, b], [e, y - 0.1, a], [e, y + 0.05, a], [e, y + 0.05, b]];
      f.face('snow', ...(s > 0 ? top : top.reverse()));
      f.face('snow', ...(s > 0 ? face : face.reverse()));
    }
  }
  for (const s of signs) {
    const g = turned(f, s * house.half, 0, mid, s * 90); // looks out of the gate; x along the wall
    const w = (house.z[1] - house.z[0]) / 2, half = (g1 - g0) / 2;
    // Arch: voussoirs above the opening, spandrels in its upper corners.
    const n = f.fine ? 9 : 5, rise = 1, foot = ARM.gateH - rise, arc = (t: number, k: number): P2 => [-(half + k) * Math.cos(t * Math.PI), foot + (rise + k) * Math.sin(t * Math.PI)];
    for (let i = 0; i < n; i++) {
      const a = arc(i / n, 0), b = arc((i + 1) / n, 0), c = arc((i + 1) / n, 0.42), d = arc(i / n, 0.42);
      g.plate(i % 2 ? 'granitePale' : 'graniteDeep', [d, c, b, a].map(([p, q]): [number, number] => [p, Math.max(q, foot)]).reverse(), 0, i === (n - 1) / 2 ? 0.16 : 0.08);
      const top = (p: P2): Point => [clamp(p[0], -half, half), ARM.gateH, 0.004];
      g.face('graniteDeep', [a[0], a[1], 0.004], [b[0], b[1], 0.004], top(b), top(a));
      // Barrel of the passage, half of its depth from each side.
      g.face(i % 2 ? 'granite' : 'graniteDeep', [a[0], a[1], -house.half], [b[0], b[1], -house.half], [b[0], b[1], 0], [a[0], a[1], 0]);
    }
    for (const q of signs) g.box('granitePale', q * (w - 0.2), 2.6, 0.03, 0.4, 5.2, 0.1, false);
    g.box('granitePale', 0, RAMPART_Y - 0.12, 0.07, w * 2 + 0.2, 0.28, 0.2, true);
    if (f.fine) for (let i = 0; i < 7; i++) g.box('graniteDeep', -w + 0.33 + i * ((w * 2 - 0.66) / 6), RAMPART_Y - 0.38, 0.05, 0.2, 0.24, 0.14, true);
    g.panel('brassOld', 0, 4.62, 0.09, 1.3, 0.46, 0.08);
    g.number(s > 0 ? '180' : '00', 0, 4.62, 0.096, 0.3, 'ironDeep');
    for (const q of signs) lantern(g, q * (half + 0.32), 2.9, 0.42, 0.4);
    // Parapet: snow on its crest.
    cushion(new Proxied(skin, f).skin, [[s * (house.half + 0.04), -house.z[1] - 0.04], [s * (house.half + 0.04), -house.z[0] + 0.04], [s * (house.half - 0.34), -house.z[0] + 0.04], [s * (house.half - 0.34), -house.z[1] - 0.04]], RAMPART_Y + ARM.parapet, 0.09, 0.1);
  }
  lantern(f, 0, ARM.gateH - 0.62, mid, 0);
  // Cornice of the plain stretches.
  for (const s of signs) for (const [a, b] of [[house.z[0], DRUM.out + 0.1], [house.z[1], s > 0 ? 17.6 : WALL]] as const) {
    const g = turned(f, s * ARM.half, 0, -(a + b) / 2, s * 90);
    g.box('granitePale', 0, RAMPART_Y - 0.12, 0.06, Math.abs(b - a), 0.26, 0.18, true);
    g.box('graniteDeep', 0, 0.2, 0.03, Math.abs(b - a), 0.4, 0.09, false);
  }
}
/** `cushion` writes through a skin: this one turns with the frame. */
class Proxied {
  readonly skin: Skin;
  constructor(skin: Skin, f: Frame) {
    this.skin = Object.assign(Object.create(skin) as Skin, { emit: (slot: Parameters<Skin['emit']>[0], tint: Point, p: Point[], t?: Point[], uv?: [number, number][]) => f.emit(slot, tint, p.map((q) => f.at(...q)), t, uv) });
  }
}

function terrace(f: Frame): void {
  const [x0, x1, x2] = TERRACE.x, [z0, z1, z2] = TERRACE.z, low = RAMPART_Y - TERRACE.deck;
  // Beams under the deck, on consoles.
  const beams = f.fine ? 5 : 3;
  for (let i = 0; i < beams; i++) f.box('larch', x0 + 0.9 + ((x1 - x0 - 1.6) * i) / (beams - 1), low - 0.14, (z0 + z2) / 2, 0.24, 0.28, z2 - z0 - 0.3, true);
  f.box('larch', (x1 + x2) / 2, low - 0.14, (z0 + z1) / 2, x2 - x1, 0.28, 0.24, true);
  // Arcade towards the court and the yard: flat arches between the piers, above everybody's head.
  const arch = (g: Frame, a: number, b: number): void => {
    const n = f.fine ? 8 : 4, m = (a + b) / 2, r = (b - a) / 2, h = 1.1, y = (t: number): number => low - h + h * 0.92 * Math.sqrt(Math.max(0, 1 - t * t));
    for (let i = 0; i < n; i++) {
      const t0 = -1 + (2 * i) / n, t1 = -1 + (2 * (i + 1)) / n, p0: P2 = [m + r * t0, y(t0)], p1: P2 = [m + r * t1, y(t1)];
      for (const [z, s] of [[0.3, 1], [-0.1, -1]] as const) { const q: Point[] = [[p0[0], p0[1], z], [p1[0], p1[1], z], [p1[0], low, z], [p0[0], low, z]]; g.face('granite', ...(s > 0 ? q : q.reverse())); }
      g.face('granitePale', [p0[0], p0[1], -0.1], [p1[0], p1[1], -0.1], [p1[0], p1[1], 0.3], [p0[0], p0[1], 0.3]);
    }
  };
  arch(turned(f, 0, 0, z2 - 0.35), PIERS[0]![0] + 0.45, PIERS[1]![0] - 0.45);
  arch(turned(f, x0 + 0.35, 0, 0, -90), PIERS[2]![1] + 0.45, PIERS[0]![1] - 0.45);
  for (const [x, z, h] of PIERS) for (const [y, s] of [[0.2, 0.09], [low - 1.2, 0.07]] as const) f.box('granitePale', x, y, z, (h + s) * 2, y < 1 ? 0.4 : 0.18, (h + s) * 2, true);
  // Edges of the decks: pale stone, snow hangs over.
  const lip = (g: Frame, a: number, b: number, depth: number): void => {
    g.box('granitePale', (a + b) / 2, RAMPART_Y - depth / 2 - 0.03, 0.03, b - a, depth, 0.07, false);
    const n = Math.max(1, Math.round((b - a) / (f.fine ? 0.8 : 2)));
    for (let i = 0; i < n; i++) {
      const p = a + ((b - a) * i) / n, q = a + ((b - a) * (i + 1)) / n, h = (t: number): number => RAMPART_Y - 0.05 - 0.13 * hash(t * 9, a * 3);
      g.face('snow', [p, h(p), 0.075], [q, h(q), 0.075], [q, RAMPART_Y + 0.012, 0.05], [p, RAMPART_Y + 0.012, 0.05]);
      g.face('snow', [p, RAMPART_Y + 0.012, 0.05], [q, RAMPART_Y + 0.012, 0.05], [q, RAMPART_Y + 0.012, -0.05], [p, RAMPART_Y + 0.012, -0.05]);
    }
  };
  lip(turned(f, 0, 0, z2), x0, x1, 0.44);
  lip(turned(f, x0, 0, 0, -90), WALKWAY.z[1], z2, 0.44);
  lip(turned(f, 0, 0, WALKWAY.z[1]), WALKWAY.x[0], x0, 0.34);
  for (const [x, z] of [[13.8, -13.8], [13, -19], [19.2, -18.8]] as const) lantern(f, x, 4.16, z, 0);
  lantern(f, 5.8, 4.3, -19.4, 0);
  // Poles with lamps on the terrace, against its outer wall.
  for (const [x, z] of [[20.6, -20.5], [10.3, -20.6]] as const) { cord(f, 'ironwork', [x, RAMPART_Y, z], [x, RAMPART_Y + 3, z], 0.05, f.fine ? 6 : 4); lantern(f, x, RAMPART_Y + 2.6, z + 0.4, 0.4); }
  // Stairs: steps that keep to the slope of their collider.
  const n = f.fine ? 36 : 20, run = (STAIRS.z[1] - STAIRS.z[0]) / n, rise = RAMPART_Y / n, [sx0, sx1] = STAIRS.x;
  for (let i = 0; i < n; i++) {
    const z = STAIRS.z[1] - i * run, y0 = i * rise - rise / 2, y1 = y0 + rise, m = (sx0 + sx1) / 2, w = 0.75;
    f.face('graniteDeep', [sx0, Math.max(0, y0), z], [sx1, Math.max(0, y0), z], [sx1, y1, z], [sx0, y1, z]);
    f.face('snowTrod', [m - w, y1, z], [m + w, y1, z], [m + w, y1, z - run], [m - w, y1, z - run]);
    f.face('snow', [sx0, y1, z], [m - w, y1, z], [m - w, y1, z - run], [sx0, y1, z - run]);
    f.face('snow', [m + w, y1, z], [sx1, y1, z], [sx1, y1, z - run], [m + w, y1, z - run]);
    // Cheek of the flight.
    f.face(i % 2 ? 'granite' : 'graniteDeep', [sx0 - 0.01, 0, z - run], [sx0 - 0.01, 0, z], [sx0 - 0.01, y1, z], [sx0 - 0.01, y1, z - run]);
  }
  pennants(f, [ARM.house.half, RAMPART_Y + 1.7, -12.2], [x0 + 0.1, RAMPART_Y + 1.8, -12.6], 0.5);
  for (const [x, z] of [[ARM.house.half - 0.15, -12.2], [x0 + 0.15, -12.6]] as const) cord(f, 'larchDeep', [x, RAMPART_Y, z], [x, RAMPART_Y + 2, z], 0.05, f.fine ? 5 : 3);
}

function bridges(skin: Skin, f: Frame): void {
  // Outer bridge: girders under an iron deck; balcony: consoles.
  const [x0, x1] = CLEFT.bridge, mid = (x0 + x1) / 2;
  for (const x of [x0 + 0.12, x1 - 0.12]) f.box('ironDeep', x, -0.66, 0, 0.24, 0.34, CLEFT.z * 2, true);
  for (let i = 0; i < (f.fine ? 5 : 3); i++) { const z = -3.2 + (6.4 * i) / (f.fine ? 4 : 2); f.box('ironwork', mid, -0.6, z, x1 - x0, 0.2, 0.16, true); }
  for (const s of signs) { const g = turned(f, x0 + 0.02, 0, 0, -90); g.beam('ironwork', s * 3.9, -2.4, s * 1.2, -0.72, 0, 0.18, 0.18); g.beam('ironwork', s * 3.9, -2.4, s * 1.2, -0.72, -(x1 - x0) + 0.1, 0.18, 0.18); }
  for (const z of [-1.9, 0, 1.9]) {
    const g = turned(f, BALCONY.x[0], 0, z, 0);
    g.beam('ironwork', 0, 3.9, 2.4, RAMPART_Y - 0.4, 0, 0.14, 0.14);
    g.box('ironwork', 1.65, RAMPART_Y - 0.42, 0, 3.3, 0.14, 0.14, true);
  }
  const lip = turned(f, BALCONY.x[1], 0, 0, 90);
  lip.box('brassOld', 0, RAMPART_Y - 0.17, 0.02, BALCONY.z * 2, 0.34, 0.05, false);
  lip.box('roseDim', 0, RAMPART_Y - 0.17, 0.05, BALCONY.z * 2 - 0.6, 0.06, 0.02, false);
  void skin;
}

function props(skin: Skin, f: Frame): void {
  for (const [a, b] of CRATES) {
    const w = b[0] - a[0], h = b[1] - a[1], d = b[2] - a[2], cx = (a[0] + b[0]) / 2, cz = (a[2] + b[2]) / 2;
    for (let q = 0; q < 4; q++) {
      const g = turned(f, cx, a[1], cz, q * 90), l = q % 2 ? d : w, e = (q % 2 ? w : d) / 2, n = f.fine ? 4 : 2;
      for (let i = 0; i < n; i++) g.box((i + q) % 2 ? 'crateWood' : 'larchPale', 0, (h * (i + 0.5)) / n, e, l, h / n, 0, false);
      for (const s of signs) g.box('ironwork', s * (l / 2 - 0.09), h / 2, e, 0.16, h, 0.04, false);
      if (f.fine) g.beam('larch', -l / 2 + 0.2, 0.12, l / 2 - 0.2, h - 0.12, e + 0.015, 0.12, 0.03);
    }
    horizontal(turned(f, cx, a[1], cz), h).panel('larchPale', 0, 0, 0.002, w, d);
    if (a[1] > ICE_Y + 1) cushion(new Proxied(skin, f).skin, [[a[0] + 0.02, a[2] + 0.02], [b[0] - 0.02, a[2] + 0.02], [b[0] - 0.02, b[2] - 0.02], [a[0] + 0.02, b[2] - 0.02]], b[1], 0.09, 0.18);
  }
  // Weather hut: red boards, snow on the roof, a mast with instruments, a small lamp.
  const [hx0, hx1] = HUT.x, [hz0, hz1] = HUT.z, w = hx1 - hx0, d = hz1 - hz0, cx = (hx0 + hx1) / 2, cz = (hz0 + hz1) / 2, top = CRAG_Y + HUT.h;
  for (let q = 0; q < 4; q++) {
    const g = turned(f, cx, CRAG_Y, cz, q * 90), l = q % 2 ? d : w, e = (q % 2 ? w : d) / 2, n = f.fine ? 7 : 3;
    for (let i = 0; i < n; i++) g.box(i % 2 ? 'signalRed' : 'madder', -l / 2 + (l * (i + 0.5)) / n, HUT.h / 2, e, l / n, HUT.h, 0.03, false);
    for (const s of signs) g.box('whitewash', s * (l / 2 - 0.05), HUT.h / 2, e + 0.02, 0.13, HUT.h, 0.05, false);
    g.box('whitewash', 0, HUT.h - 0.08, e + 0.02, l, 0.16, 0.05, false);
    if (q % 2 === 0) { g.box('whitewash', 0, 1.35, e + 0.03, 0.72, 0.62, 0.04, false); g.box('stormLampDim', 0, 1.35, e + 0.055, 0.56, 0.46, 0, false); g.box('whitewash', 0, 1.35, e + 0.06, 0.05, 0.5, 0.02, false); }
  }
  cushion(new Proxied(skin, f).skin, [[hx0 - 0.08, hz0 - 0.08], [hx1 + 0.08, hz0 - 0.08], [hx1 + 0.08, hz1 + 0.08], [hx0 - 0.08, hz1 + 0.08]], top, 0.095, 0.2);
  cord(f, 'ironwork', [cx, top, cz], [cx, top + 4.4, cz], 0.045, f.fine ? 6 : 3);
  for (const [y, l, a] of [[4.4, 0.55, 0.4], [3.7, 0.42, 1.7]] as const) for (let i = 0; i < 3; i++) {
    const t = a + (i * 2 * Math.PI) / 3, e: Point = [cx + l * Math.cos(t), top + y, cz + l * Math.sin(t)];
    cord(f, 'ironwork', [cx, top + y, cz], e, 0.016, 3);
    f.box('whitewash', ...e, 0.13, 0.13, 0.13);
  }
  f.box('rose', cx, top + 4.56, cz, 0.12, 0.16, 0.12);
  for (const [x, z] of [[hx0 - 1.6, cz], [WALL - 0.1, hz1 + 2], [cx, hz0 - 1.3]] as const) cord(f, 'ironDeep', [cx, top + 3.5, cz], [x, z === cz ? CRAG_Y + 0.02 : CRAG_Y + (x > 20 ? 1.2 : 0.02), z], 0.011, 3);
  lantern(f, hx0 - 0.42, CRAG_Y + 2.35, cz, 0);
}

export function masonry(skin: Skin, map: MapDef): void {
  const radial = (n: Point, mid: Point): number => (n[0] * mid[0] + n[2] * mid[2]) / Math.max(0.1, Math.hypot(mid[0], mid[2]));
  dress(skin, PARTS.drum, (n, mid) => (Math.abs(n[1]) > 0.5 || mid[1] < 0.5 ? (Math.abs(n[1]) > 0.5 && mid[1] > 2 && n[1] < 0 && Math.hypot(mid[0], mid[2]) > 7.42 ? STONE : null)
    : mid[1] > RAMPART_Y - 0.3 && Math.hypot(mid[0], mid[2]) < DRUM.inner - 0.05 && mid[1] < RAMPART_Y ? null
      : radial(n, mid) < -0.5 ? (mid[1] > RAMPART_Y ? PLASTER : STONE) : mid[1] > RAMPART_Y ? HIGH : STONE));
  dress(skin, PARTS.arms, (n, mid) => (n[1] > 0.5 ? { cell: [1.2, 1], finish: 'granitePale', spread: 0.1 } : mid[1] > RAMPART_Y ? HIGH : STONE));
  dress(skin, PARTS.terrace, (n, mid) => (Math.abs(mid[0]) > 8 && Math.abs(mid[0]) < 11.45 && Math.abs(mid[2]) < 3 ? IRON : n[1] > 0.5 ? null : n[1] < -0.5 ? TIMBER : STONE));
  dress(skin, PARTS.stair, (n) => (Math.abs(n[1]) < 0.5 && Math.abs(n[2]) > 0.5 ? STONE : null));
  dress(skin, PARTS.ground.filter((p) => p.mat === 'metal'), (n) => (n[1] > 0.5 ? { ...IRON, shade: (p) => scale([1.5, 1.7, 2] as Point, 0.5 + 1.1 * noise(p[0] * 0.8, 2, p[2] * 0.8)) } : IRON));
  for (const turn of [0, 2]) {
    const f = new Frame(skin.emit, [0, 0, 0], turn, skin.fine);
    drum(skin, f);
    arm(skin, f);
    terrace(f);
    bridges(skin, f);
    props(skin, f);
    for (const [a, b] of RAILS) rail(f, a, b);
  }
  const f = new Frame(skin.emit, [0, 0, 0], 0, skin.fine);
  for (const p of map.jumpPads) {
    const yaw = (Math.atan2(p.target[0] - p.pos[0], p.target[2] - p.pos[2]) * 180) / Math.PI;
    rosePad(turned(f, p.pos[0], p.pos[1], p.pos[2], yaw), p.radius);
    landingRose(turned(f, p.target[0], p.target[1], p.target[2], yaw));
  }
  for (const p of map.pickups) if (p.kind !== 'armorShard' || p.pos[1] === RAMPART_Y) plinth(turned(f, p.pos[0], p.pos[1], p.pos[2]));
}
