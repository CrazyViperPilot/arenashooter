// The great brass globe of the SUNKEN ARCHIVE, its stand in the flooded reading room, the bridges over it and the furniture around it.
import { BALCONY, BRIDGE_Y, DECK, FLIGHT, GALLERY, GLOBE, HUB, POOL_Y, TABLE, WALL } from '../archive';
import { deskLamp, dropEdge, hash, ledge, level, mark, paint, sheet } from './archiveParts';
import { pendant } from './archiveHall';
import { type Finish, Frame, horizontal, type Point } from './steelwork';
import { place, ring, signs, spin } from './templeParts';

// --- globe ----------------------------------------------------------------------------------------------------------------
/** Lands of an invented world: centre (longitude, latitude), radii in degrees. */
const LANDS = [[20, 38, 44, 20], [58, 8, 24, 26], [-62, 30, 30, 24], [-86, -18, 20, 30], [140, 22, 36, 18], [128, -30, 26, 15], [-10, -38, 22, 16], [-150, 52, 34, 14], [178, -6, 14, 16]] as const;
/** Above 0 on land; the coast is frayed by a fixed value per corner of the grid, seamless at 180 degrees. */
function land(lon: number, lat: number): number {
  let best = -1;
  for (const [x, y, a, b] of LANDS) {
    const dx = ((((lon - x) % 360) + 540) % 360) - 180, dy = lat - y;
    best = Math.max(best, 1 - (dx / a) ** 2 - (dy / b) ** 2);
  }
  return Math.max(best, Math.abs(lat) > 78 ? 1 : -1) + 0.5 * (hash(Math.round((lon + 360) % 360), Math.round(lat)) - 0.5);
}

const ball = (lon: number, lat: number, r: number): Point => {
  const a = (lon * Math.PI) / 180, b = (lat * Math.PI) / 180;
  return [r * Math.cos(b) * Math.sin(a), GLOBE.y + r * Math.sin(b), r * Math.cos(b) * Math.cos(a)];
};

/** Flat hoop with a square section around an axis: `at` places (angle, radius, offset along the axis). */
function hoop(f: Frame, at: (a: number, r: number, h: number) => Point, r0: number, r1: number, h: number, side: Finish, rim: Finish): void {
  const n = f.fine ? 30 : 16;
  for (let i = 0; i < n; i++) {
    const a = (i * 2 * Math.PI) / n, b = ((i + 1) * 2 * Math.PI) / n;
    f.face(side, at(a, r0, h), at(a, r1, h), at(b, r1, h), at(b, r0, h));
    f.face(side, at(b, r0, -h), at(b, r1, -h), at(a, r1, -h), at(a, r0, -h));
    f.face(rim, at(a, r1, h), at(a, r1, -h), at(b, r1, -h), at(b, r1, h));
    f.face(side, at(b, r0, h), at(b, r0, -h), at(a, r0, -h), at(a, r0, h));
  }
}

export function globe(f: Frame): void {
  const { y, r } = GLOBE, u = f.fine ? 28 : 20, v = f.fine ? 14 : 10;
  for (let i = 0; i < u; i++) for (let j = 0; j < v; j++) {
    const a = -180 + (360 * i) / u, b = a + 360 / u, c = -90 + (180 * j) / v, d = c + 180 / v;
    const q = ([[a, c], [b, c], [b, d], [a, d]] as const).map(([lon, lat]) => ({ lon, lat, v: land(lon, lat) }));
    for (const s of signs) { // the part of the cell on this side of the coast
      const part: Point[] = [];
      q.forEach((p, k) => {
        const n = q[(k + 1) % 4]!;
        if (p.v * s >= 0) part.push(ball(p.lon, p.lat, r));
        if (p.v * n.v < 0) { const t = p.v / (p.v - n.v); part.push(ball(p.lon + (n.lon - p.lon) * t, p.lat + (n.lat - p.lat) * t, r)); }
      });
      const clean = part.filter((p, k) => { const n = part[(k + 1) % part.length]!; return Math.hypot(p[0] - n[0], p[1] - n[1], p[2] - n[2]) > 1e-3; });
      if (clean.length > 2) f.face(s > 0 ? 'brassHot' : 'enamelBlue', ...clean);
    }
  }
  // Graticule: thin strips of light a finger above the skin. The pulse that climbs them is part of the glow shader.
  const w = 0.55, k = r + 0.025, step = 180 / v;
  for (let i = 0; i < 12; i++) {
    const lon = -180 + i * 30;
    for (let j = 1; j < v - 1; j++) {
      const c = -90 + j * step, s0 = w / Math.cos((c * Math.PI) / 180), s1 = w / Math.cos(((c + step) * Math.PI) / 180);
      f.face('ultraHot', ball(lon - s0, c, k), ball(lon + s0, c, k), ball(lon + s1, c + step, k), ball(lon - s1, c + step, k));
    }
  }
  for (const lat of [-60, -30, 0, 30, 60]) for (let i = 0; i < u; i++) {
    const a = -180 + (360 * i) / u, b = a + 360 / u, h = lat ? w * 0.8 : w * 1.5;
    f.face('ultraHot', ball(a, lat - h, k), ball(b, lat - h, k), ball(b, lat + h, k), ball(a, lat + h, k));
  }
  // Meridian ring upright from north to south, horizon ring, and the leaning ring of the ecliptic.
  hoop(f, (a, d, h) => [h, y + d * Math.sin(a), d * Math.cos(a)], r + 0.16, r + 0.42, 0.09, 'brassHot', 'brassWork');
  hoop(f, (a, d, h) => [d * Math.sin(a), y - 0.1 + h, d * Math.cos(a)], r + 0.18, r + 0.66, 0.07, 'brassWork', 'brassHot');
  const tilt = 0.41, c = Math.cos(tilt), s = Math.sin(tilt);
  hoop(f, (a, d, h) => { const x = d * Math.sin(a), z = d * Math.cos(a); return [x * c - h * s, y + x * s + h * c, z]; }, r + 0.2, r + 0.36, 0.11, 'brassWork', 'ultra');
  // Degree marks on the horizon ring.
  const top = horizontal(place(f, 0, y - 0.03, 0), 0.006);
  for (let i = 0; i < (f.fine ? 40 : 12); i++) {
    const a = (i * 2 * Math.PI) / (f.fine ? 40 : 12), l = i % 4 ? 0.12 : 0.26;
    top.beam(i % 4 ? 'oakDeep' : 'enamelBlue', (r + 0.6) * Math.cos(a), (r + 0.6) * Math.sin(a), (r + 0.6 - l) * Math.cos(a), (r + 0.6 - l) * Math.sin(a), 0, 0.045, 0);
  }
  stand(f);
}

/** Stand: a stepped stone foot in the water, a turned stem and four arms that carry the horizon ring. */
function stand(f: Frame): void {
  const n = f.fine ? 16 : 8, y = GLOBE.y;
  f.lathe('y', [0, POOL_Y, 0], n, [[0, 1.42, 'limePale'], [0.24, 1.42, 'limePale'], [0.24, 1.32, 'limestone'], [0.5, 1.26, 'limePale'], [0.52, 0.72, 'brassWork'], [0.72, 0.62, 'brassHot'], [0.86, 0.68, 'brassWork'], [1.05, 0.6, 'brassWork'], [2.3, 0.5, 'brassHot'], [2.5, 0.68, 'brassWork'], [2.72, 0.6, 'brassWork'], [3.5, 0.56, 'brassHot'], [3.75, 1.05, 'brassWork'], [4.1, 1.0]]);
  ring(f, POOL_Y + 0.246, 1.4, 0.05, 'ultraHot', n);
  for (let k = 0; k < 4; k++) {
    const g = turn(f, k * 90 + 45), pts: readonly (readonly [number, number])[] = [[0.5, 0.35], [1.7, 0.75], [2.85, 1.9], [3.5, 3.4], [3.52, y - 0.17]];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [a, c] = pts[i]!, [b, d] = pts[i + 1]!, w = 0.17 - i * 0.02, l = Math.hypot(b - a, d - c), nx = (-(d - c) / l) * 0.1, ny = ((b - a) / l) * 0.1;
      for (const s of signs) {
        const p: Point[] = [[a - nx, c - ny, s * w], [b - nx, d - ny, s * w], [b + nx, d + ny, s * w], [a + nx, c + ny, s * w]];
        g.face('brassWork', ...(s > 0 ? p : p.reverse()));
      }
      g.face('brassHot', [a - nx, c - ny, -w], [b - nx, d - ny, -w], [b - nx, d - ny, w], [a - nx, c - ny, w]);
      g.face('brassWork', [a + nx, c + ny, w], [b + nx, d + ny, w], [b + nx, d + ny, -w], [a + nx, c + ny, -w]);
    }
  }
}
/** Frame turned about the middle by any angle; local x points outwards. */
function turn(f: Frame, deg: number): Frame {
  const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180);
  return new Frame((m, t, p, v) => f.emit(m, t, p.map(([x, y, z]) => f.at(x * c + z * s, y, -x * s + z * c)), v), [0, 0, 0], 0, f.fine);
}

// --- reading room -----------------------------------------------------------------------------------------------------------
/** Long table standing in the water, with two lamps and open books. North; turned for the south. */
export function readingTable(f: Frame): void {
  const { half, z0, z1, h } = TABLE, y = POOL_Y, c = -(z0 + z1) / 2, d = (z1 - z0) / 2, g = place(f, 0, y, c);
  level(g, 'oakLight', -half, half, -d, d, h);
  level(g, 'clothGreen', -half + 0.12, half - 0.12, -d + 0.12, d - 0.12, h + 0.008);
  for (const s of signs) {
    const e = place(g, 0, 0, s * d, s > 0 ? 0 : 2), w = place(g, s * half, 0, 0, s > 0 ? 1 : 3);
    sheet(e, 'oak', -half, half, 0, h, 0, 1.3);
    sheet(w, 'oak', -d, d, 0, h);
    for (let i = 0; i < 4; i++) e.panel('oakLight', -1.42 + i * 0.95, 0.42, 0.012, 0.74, 0.5, 0.07);
    e.panel('brassHot', 0, h - 0.05, 0.012, 2 * half, 0.05);
    e.panel('brassWork', 0, 0.05, 0.012, 2 * half, 0.08);
    w.panel('oakLight', 0, 0.42, 0.012, 0.74, 0.5, 0.07);
    deskLamp(g, s * 1.05, h, -0.05);
    for (const q of signs) { // open books
      const x = s * 0.45, p: Point[] = [[x, h + 0.03, 0.34], [x + q * 0.24, h + 0.05, 0.34], [x + q * 0.24, h + 0.05, 0.02], [x, h + 0.03, 0.02]];
      g.face('vellum', ...(q > 0 ? p : p.reverse()));
    }
  }
}

/** Drowned books and a toppled crate of scrolls in the corner behind the pad: flat, so that nobody trips over it. */
export function flotsam(f: Frame): void {
  for (let i = 0; i < 5; i++) {
    const g = turn(place(f, 6.5 + 0.5 * (hash(i, 1) - 0.5), POOL_Y, 2.6 + i * 0.36), 360 * hash(i, 2));
    g.box((['clothWine', 'clothOchre', 'clothPlum'] as const)[i % 3]!, 0, 0.05, 0, 0.36, 0.1, 0.26, false);
    horizontal(g, 0.1).panel(i % 2 ? 'vellum' : 'shadow', 0, 0, 0, 0.34, 0.25);
  }
}

// --- bridges -----------------------------------------------------------------------------------------------------------------
const Y = BRIDGE_Y;
/** Rectangular deck: flags with a dark border, beams below, brass edge. `open` lists the sides without a fascia (0 +z, 1 +x, 2 -z, 3 -x). */
function deck(f: Frame, x0: number, x1: number, z0: number, z1: number, open: readonly number[]): void {
  const along = x1 - x0 > z1 - z0, b = 0.22;
  level(f, 'flag', along ? x0 : x0 + b, along ? x1 : x1 - b, along ? z0 + b : z0, along ? z1 - b : z1, Y);
  for (const s of signs) {
    if (along) level(f, 'flagPale', x0, x1, s > 0 ? z1 - b : z0, s > 0 ? z1 : z0 + b, Y, 2.2);
    else level(f, 'flagPale', s > 0 ? x1 - b : x0, s > 0 ? x1 : x0 + b, z0, z1, Y, 2.2);
  }
  level(f, 'oak', x0, x1, z0, z1, Y - DECK, undefined, true);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2, hz = (z1 - z0) / 2;
  for (const [k, x, z, l] of [[0, cx, z1, hx], [1, x1, cz, hz], [2, cx, z0, hx], [3, x0, cz, hz]] as const) {
    if (open.includes(k)) continue;
    const g = place(f, x, Y, z, k);
    sheet(g, 'brassWork', -l, l, -DECK, 0, 0, 2.6);
    ledge(g, 'brassHot', -l, l, -0.09, 0.09, 0.035, true, 9);
    ledge(g, 'brassHot', -l, l, -DECK, 0.07, 0.035, true, 9);
    if (!f.fine) continue;
    const n = Math.max(1, Math.round((2 * l) / 0.9));
    for (let i = 0; i < n; i++) g.panel(i % 2 ? 'enamelBlue' : 'brassDim', -l + (2 * l * (i + 0.5)) / n, -0.21, 0.008, 0.5, 0.13);
  }
  // Cross beams in the soffit.
  const n = Math.max(1, Math.round((along ? x1 - x0 : z1 - z0) / (f.fine ? 1.8 : 3.4)));
  for (let i = 0; i < n; i++) {
    const g = along ? place(f, x0 + ((x1 - x0) * (i + 0.5)) / n, Y - DECK, cz, 1) : place(f, cx, Y - DECK, z0 + ((z1 - z0) * (i + 0.5)) / n);
    const l = along ? hz : hx;
    for (const s of signs) { const p: Point[] = [[-l, -0.14, s * 0.08], [l, -0.14, s * 0.08], [l, 0, s * 0.08], [-l, 0, s * 0.08]]; g.face('brassDim', ...(s > 0 ? p : p.reverse())); }
    g.face('brassWork', [-l, -0.14, -0.08], [l, -0.14, -0.08], [l, -0.14, 0.08], [-l, -0.14, 0.08]);
  }
}

export function bridges(f: Frame): void {
  const { half, x0 } = FLIGHT.upper;
  deck(f, -HUB, HUB, -HUB, HUB, []);
  for (let k = 0; k < 4; k += 2) {
    const g = spin(f, k);
    deck(g, HUB, x0, -half, half, [3, 1]);
    deck(g, -half, half, -GALLERY, -HUB, [0, 2]);
    deck(g, -BALCONY.half, BALCONY.half, -WALL, -GALLERY, [2]);
    // Marked drops.
    dropEdge(place(g, 6.5, Y, -half, 2), 2.2);
    for (const s of signs) {
      dropEdge(place(g, s * half, Y, -13.5, s > 0 ? 1 : 3), 2.2);
      dropEdge(place(g, s * BALCONY.half, Y, -19.3, s > 0 ? 1 : 3), 2.2);
    }
    // Brackets that carry the balcony, and rods from the hub to the crown of the dome.
    for (const s of signs) {
      const b = place(g, s * 3.4, 0, -WALL, 1); // local -x leads into the hall
      const pts: readonly (readonly [number, number])[] = [[0, 6.6], [-0.5, 7.7], [-1.7, 8.35], [-3.6, 8.6]];
      for (let i = 0; i + 1 < pts.length; i++) b.beam('brassWork', pts[i]![0], pts[i]![1], pts[i + 1]![0], pts[i + 1]![1], 0, 0.16, 0.14);
      rod(g, [s * 2.9, Y + 1.15, -2.9], [s * 1.25, 17.4, -1.25]);
    }
    // Lamps under the north and south bridge light the way to the reading room.
    pendant(place(g, 0, 0, -8.2), 3, Y - DECK - 0.14, 0.5, 0.9);
  }
  // Rose in the floor of the hub: brass compass around the pedestal of the Mega Health, a second one in its soffit.
  const top = horizontal(f, Y), below = horizontal(f, Y - DECK, true);
  ring(f, Y + 0.012, 2.35, 0.1, 'brassHot', f.fine ? 32 : 16);
  ring(f, Y + 0.012, 1.0, 0.08, 'ultraHot', f.fine ? 24 : 12);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4, l = i % 2 ? 1.65 : 2.2, p = (d: number, t: number): Point => [d * Math.cos(a + t), d * Math.sin(a + t), 0.011];
    for (const s of signs) { const q = [p(l, 0), p(1.08, s * 0.17), p(1.08, 0)]; top.face(s > 0 ? 'brassHot' : 'enamelBlue', ...(s > 0 ? q : q.reverse())); }
  }
  below.lathe('z', [0, 0, 0], f.fine ? 24 : 12, [[0.0, 2.6, 'brassWork'], [0.1, 2.5, 'brassHot'], [0.1, 2.2, 'ultra'], [0.08, 2.08, 'oakDeep'], [0.05, 0]]);
  mark(below, 0, 0, 0, 0.07, 1.5, 'brassHot');
}

/** Four-sided rod between two points. */
function rod(f: Frame, a: Point, b: Point, w = 0.045): void {
  const c: Point[] = [[-w, 0, -w], [w, 0, -w], [w, 0, w], [-w, 0, w]];
  for (let i = 0; i < 4; i++) {
    const p = c[i]!, q = c[(i + 1) % 4]!, at = (o: Point, d: Point): Point => [o[0] + d[0], o[1], o[2] + d[2]];
    f.face('brassHot', at(a, q), at(a, p), at(b, p), at(b, q));
  }
}

/** Sloped rails beside the flight from the gallery to the bridge. East; turned for the west. */
export function upperRails(f: Frame): void {
  const { half, x0, x1 } = FLIGHT.upper, y0 = 4.5;
  for (const s of signs) {
    const g = place(f, 0, 0, s * (half - 0.05));
    g.beam('brassHot', x0, Y + 1.03, x1, y0 + 1.03, 0, 0.1, 0.1);
    g.beam('brassWork', x0, Y + 0.12, x1, y0 + 0.12, 0, 0.16, 0.08);
    const n = f.fine ? 9 : 5;
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, y = Y + ((y0 - Y) * i) / n;
      if (i % n === 0) { g.lathe('y', [x, y, 0], 4, [[0.1, 0.1, 'brassWork'], [1.13, 0.1, 'brassHot'], [1.19, 0]]); continue; }
      const blade: Point[] = [[x - 0.022, y + 0.16, 0], [x + 0.022, y + 0.16, 0], [x + 0.022, y + 1.02, 0], [x - 0.022, y + 1.02, 0]];
      g.face('brassWork', ...blade);
      g.face('brassWork', ...blade.slice().reverse());
    }
  }
}

/** Brass edging and pale soffits below the same flight, so that it does not hang over the aisles as a plain dark box. East; turned for the west. */
export function upperSoffits(f: Frame): void {
  const { half, x0, x1 } = FLIGHT.upper, n = 4, w = (x1 - x0) / n, d = (Y - 4.5) / n, h = 0.14, e = 0.03;
  for (let i = 0; i < n; i++) {
    const b = x1 - w * i, a = b - w, y = 4.5 + d * i - e;
    f.face('oakLight', [a, y, half - 0.16], [a, y, 0.16 - half], [b, y, 0.16 - half], [b, y, half - 0.16]);
    for (const s of signs) {
      const z = s * (half + e), k = s * (half - 0.16);
      const side: Point[] = [[a, y, z], [b, y, z], [b, y + h, z], [a, y + h, z]], under: Point[] = [[a, y, z], [a, y, k], [b, y, k], [b, y, z]];
      f.face('brassWork', ...(s > 0 ? side : side.reverse()));
      f.face('brassWork', ...(s > 0 ? under : under.reverse()));
    }
    f.face('brassWork', [a - e, y, -half - e], [a - e, y, half + e], [a - e, y + h, half + e], [a - e, y + h, -half - e]);
  }
}

/** Brass sails between the columns of light: thin fans of paint on the deck where a pad lands. */
export function landingMark(f: Frame, yaw: number): void {
  const g = horizontal(turn(f, (yaw * 180) / Math.PI - 90), 0); // local x along the flight
  for (const sx of signs) for (const sy of signs) {
    g.panel('ultra', sx * 1.15, sy * 1.36, 0.013, 0.5, 0.07);
    g.panel('ultra', sx * 1.365, sy * 1.11, 0.013, 0.07, 0.43);
  }
  paint(g, 'accent', [[-0.3, -0.2, 0.013], [0.3, 0, 0.013], [-0.3, 0.2, 0.013], [-0.14, 0, 0.013]], [[0.42, 0.42, 0.42], [1, 1, 1], [0.42, 0.42, 0.42], [0.42, 0.42, 0.42]]);
}
/** Dark disc, brass ring and two chevrons around a pad; the glowing disc itself comes from `JumpPadViews`. */
export function pad(f: Frame, radius: number, yaw: number): void {
  const n = f.fine ? 20 : 12;
  f.face('oakDeep', ...Array.from({ length: n }, (_, i): Point => { const a = (i * 2 * Math.PI) / n; return [Math.sin(a) * (radius + 0.03), 0.018, Math.cos(a) * (radius + 0.03)]; }));
  ring(f, 0.02, radius + 0.2, 0.16, 'brassHot', n, 0.08);
  const g = horizontal(turn(f, (yaw * 180) / Math.PI - 90), 0);
  for (let i = 0; i < 2; i++) for (const s of signs) {
    const x = -(radius + 0.4 + i * 0.28), p: Point[] = [[x + 0.14, 0, 0.02], [x - 0.08, s * 0.34, 0.02], [x - 0.22, s * 0.34, 0.02], [x, 0, 0.02]];
    g.face('ultra', ...(s > 0 ? p : p.reverse()));
  }
}
