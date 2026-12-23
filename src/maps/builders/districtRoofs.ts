// Roofs, monorail, billboards and the hologram fish of the RAIN DISTRICT.
import { CAR, FACADE_TOP, ROOF_Y, SKYLIGHT, STREET } from '../district';
import { type Frame, horizontal, type Finish, type Point } from './steelwork';
import { cable, dropEdge, mark, polygon, puddle, script, STREETS, stripLight, stroke, tube, type XY } from './districtParts';
import { course, place, ring, signs } from './templeParts';

/** Everything on one roof except the railings. `pairA`: water tank, `!pairA`: lift house. */
export function roof(g: Frame, k: number): void {
  const pairA = k % 2 === 0;
  const f = place(g, 0, ROOF_Y, 0);
  const top = horizontal(f, 0); // local (x, y) = (x, -z)
  // Membrane seams and the glazing frame around the skylight.
  for (const x of [10.6, 13.6]) top.panel('asphaltDark', x, 10.5, 0.007, 0.1, 11.6);
  for (const y of [6.9, 10.6]) top.panel('asphaltDark', 10.5, y, 0.007, 11.6, 0.1);
  const s = SKYLIGHT, cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
  for (const [turn, x, z, len] of [[0, cx, s.z0, s.x1 - s.x0], [2, cx, s.z1, s.x1 - s.x0], [1, s.x0, cz, s.z1 - s.z0], [3, s.x1, cz, s.z1 - s.z0]] as const) {
    const e = horizontal(place(f, x, 0, z, turn), 0); // local y points away from the opening
    e.panel('neon', 0, 0.07, 0.014, len + 0.2, 0.07);
    e.panel('roadPaint', 0, 0.24, 0.012, len + 0.6, 0.14);
  }
  // Ventilation unit x 6.4 .. 8.4, z -8.9 .. -7.7, 1.2 m.
  const v = place(f, 7.4, 0, -8.3);
  for (const [turn, w, d] of [[0, 2, 0.6], [2, 2, 0.6], [1, 1.2, 1], [3, 1.2, 1]] as const) {
    const p = place(v, 0, 0, 0, turn);
    p.panel('zinc', 0, 0.6, d + 0.012, w - 0.08, 1.12, 0.05);
    for (let i = 0; i < (g.fine ? 5 : 2); i++) p.panel('pitch', 0, 0.3 + i * (g.fine ? 0.16 : 0.4), d + 0.02, w - 0.4, 0.07);
  }
  for (const x of [-0.5, 0.5]) v.lathe('y', [x, 1.2, 0], g.fine ? 12 : 7, [[0, 0.42, 'frame'], [0.14, 0.4, 'chrome'], [0.14, 0.33, 'pitch'], [0.03, 0]]);
  // Ducts along the parapet and an aerial.
  f.pipe('zinc', 'x', [12.6, 0.18, -15.9], 0.14, 3.4, g.fine ? 8 : 5);
  if (pairA) tank(f, k); else liftHouse(f, k);
  puddle(f, 14.4, -6, 1, 1.1, pairA ? [[0.5, 0.56, 0.03], [0.02, 0.3, 0.52]] : [[0.02, 0.3, 0.52]], k * 2 + 0.7);
  if (g.fine) puddle(f, 11.7, -15, 0.8, 0.7, [[0.03, 0.2, 0.36]], k + 3.1);
}

/** Water tank on the collider (13.1, -9.6), radius 1.25, 4.2 m high. */
function tank(f: Frame, k: number): void {
  const c: Point = [13.1, 0, -9.6], n = f.fine ? 16 : 10;
  f.lathe('y', c, n, [[0, 1.24, 'frame'], [0.35, 1.24, 'frame'], [0.4, 1.17]]);
  for (const y of [1.3, 2.5]) f.lathe('y', c, n, [[y, 1.16, 'chrome'], [y + 0.02, 1.2, 'chrome'], [y + 0.12, 1.2, 'chrome'], [y + 0.14, 1.16]]);
  f.lathe('y', c, n, [[3.75, 1.16, 'frame'], [3.8, 1.24, 'frame'], [4, 1.24, 'enamel'], [4.62, 0.25, 'chrome'], [4.75, 0.2, 'chrome'], [4.75, 0]]);
  // Neon collar and the mark of the house, both above eye level.
  f.lathe('y', c, n, [[3.3, 1.2, 'neon'], [3.38, 1.2]]);
  for (const turn of [0, 1, 2, 3]) {
    const q = place(f, 13.1, 0, -9.6, turn);
    q.panel('pitch', 0, 2.92, 1.19, 1, 0.62, 0.08);
    script(q, STREETS[k]!.tone, [k + 2, k + 5], 0, 2.92, 1.196, 0.34);
  }
}

/** Lift house over the collider x 12 .. 14.3, z -10.8 .. -8.4, 2.7 m high. */
function liftHouse(f: Frame, k: number): void {
  const c = place(f, 13.15, 0, -9.6);
  for (const [turn, w, d] of [[0, 2.3, 1.2], [2, 2.3, 1.2], [1, 2.4, 1.15], [3, 2.4, 1.15]] as const) {
    const q = place(c, turn === 1 ? d : turn === 3 ? -d : 0, 0, turn === 0 ? d : turn === 2 ? -d : 0, turn);
    course(q, 'cladDeep', -w / 2, w / 2, 0, 0.4, 0.03);
    course(q, 'cladPale', -w / 2, w / 2, 2.5, 0.2, 0.08);
    if (turn === 0 || turn === 2) {
      q.panel('frame', 0, 1.1, 0.014, 1.5, 2.1);
      for (const s of signs) q.panel('zinc', s * 0.34, 1.05, 0.022, 0.64, 1.95);
      q.panel('neonDim', 0, 2.26, 0.024, 1.2, 0.07);
    } else {
      q.panel('pitch', 0, 1.65, 0.016, 1.6, 1.1, 0.12);
      mark(q, k, 0, 1.65, 0.024, 0.5, STREETS[k]!.dim);
    }
  }
  // Sign on the roof of the lift house: outline tubes on a light scaffold, seen from the streets.
  const y = 2.7;
  for (const s of signs) {
    c.box('frame', s * 0.9, y + 0.8, 0, 0.08, 1.6, 0.08, true);
    const q = place(c, 0, y, 0, s > 0 ? 0 : 2);
    tube(q, STREETS[k]!.tone, STREETS[k]!.outline(0, 1.35, 0.95), 0.05, 0.08);
    mark(q, k, 0, 1.35, 0.052, 0.62, 'neon');
  }
}

/** Advertising frames that stand on the outer facades, above all heads. Each quarter has a wide and a tall one. */
export function billboards(g: Frame, k: number): void {
  const o = place(g, 21.72, FACADE_TOP, 0, 3); // local x = z
  const wide = place(o, 12.6, 0, 0);
  scaffold(wide, 7.2, 3.6);
  const tone = STREETS[(k + 1) % 4]!.tone;
  tube(wide, tone, [[-3.4, 1], [3.4, 1], [3.4, 3.5], [-3.4, 3.5]], 0.1, 0.07);
  if (k % 2 === 0) {
    script(wide, 'neon', [4, 1, 6, 3], 0.6, 2.25, 0.1, 1.15);
    mark(wide, k, -2.55, 2.25, 0.1, 0.72, tone);
  } else {
    // Bowl with steam / coin with rays: a picture that works without letters.
    tube(wide, 'neon', [[-1.3, 2.3], [1.3, 2.3], [0.8, 1.35], [-0.8, 1.35]], 0.1, 0.1);
    for (const x of [-0.6, 0, 0.6]) tube(wide, 'tubeWhite', [[x, 2.5], [x + 0.14, 2.72], [x - 0.06, 2.95], [x + 0.1, 3.2]], 0.1, 0.07, false);
    script(wide, tone, [k, k + 3], -2.4, 2.25, 0.1, 0.8);
    script(wide, tone, [k + 5, k + 1], 2.4, 2.25, 0.1, 0.8);
  }
  const tall = place(o, -10.4, 0, 0);
  scaffold(tall, 2.6, 5.4);
  tube(tall, STREETS[k]!.tone, [[-1.1, 0.9], [1.1, 0.9], [1.1, 5.2], [-1.1, 5.2]], 0.1, 0.06);
  script(tall, k % 2 ? 'neon' : STREETS[k]!.tone, [k + 1, k + 6, k + 4], 0, 3.05, 0.1, 0.92, true);
}

function scaffold(f: Frame, w: number, h: number): void {
  const n = Math.max(2, Math.round(w / 2.4));
  for (let i = 0; i <= n; i++) f.box('frame', -w / 2 + (w * i) / n, h / 2, -0.02, 0.09, h, 0.09, true);
  for (const y of [0.8, h - 0.05]) f.box('frame', 0, y, -0.02, w + 0.1, 0.09, 0.09, true);
  const cells = f.fine ? Math.max(2, Math.round(w / 1.3)) : 0;
  for (let i = 0; i < cells; i++) stroke(f, 'frameDark', -w / 2 + (w * i) / cells, i % 2 ? 0.8 : 0.05, -w / 2 + (w * (i + 1)) / cells, i % 2 ? 0.05 : 0.8, 0.03, 0.06);
  // Louvred backing, so that the tubes stand on something dark.
  f.panel('pitch', 0, (h + 0.8) / 2, 0.034, w - 0.1, h - 0.95);
}

/** The parked monorail car (collider ±7.2 x ±1.5, y 4.7 .. 7.5) with its arms, and the track above it. */
export function monorail(world: Frame): void {
  const { x: X, z: Z, belly } = CAR;
  for (const s of signs) {
    const f = place(world, 0, belly, s * (Z - 0.08), s > 0 ? 0 : 2); // side wall, local x along the car
    f.panel('enamel', 0, 0.42, 0.03, 2 * X - 0.5, 0.7, 0.14);
    f.panel('cladPale', 0, 2.3, 0.03, 2 * X - 0.5, 0.42, 0.1);
    f.panel('neonDim', 0, 0.86, 0.036, 2 * X - 0.7, 0.07);
    f.panel('pitch', 0, 1.46, 0.02, 2 * X - 0.3, 1.1);
    for (const x of [-5.4, -3.2, 0, 3.2, 5.4]) {
      if (x === 0) { // doors
        for (const q of signs) {
          f.panel('zinc', q * 0.52, 1.12, 0.04, 0.98, 1.95, 0.08);
          f.panel('paneDim', q * 0.52, 1.4, 0.046, 0.62, 0.95, 0.1);
        }
        continue;
      }
      f.panel(Math.abs(x) > 4 ? 'paneDim' : 'paneWarm', x, 1.46, 0.03, 1.8, 0.8, 0.12);
      f.panel('pitch', x, 1.46, 0.036, 0.06, 0.8);
      if (f.fine) f.panel('pitch', x, 1.17, 0.034, 1.76, 0.2); // seat backs
    }
    script(f, 'neon', [2, 5, 0, 3], -1.95 + 0.35, 2.3, 0.036, 0.26);
    mark(f, 0, 1.9, 2.3, 0.036, 0.18, 'neon');
    // Nose and tail.
    const e = place(world, s * X, belly, 0, s > 0 ? 1 : 3);
    e.panel('enamel', 0, 0.5, 0.012, 2.6, 0.85, 0.2);
    e.panel('paneDark', 0, 1.62, 0.014, 2.5, 1.1, 0.24);
    for (const q of signs) e.panel(s > 0 ? 'bulb' : 'tubeCoral', q * 0.92, 0.55, 0.02, 0.4, 0.16, 0.05);
    e.panel('neon', 0, 2.42, 0.016, 1.5, 0.12);
    // Fairing over the hanger arm and its claw on the rail.
    const arm = place(world, s * 3.65, 0, -s * 1.9, s > 0 ? 2 : 0);
    arm.panel('zinc', 0, 8.4, 0.012, 0.4, 5.6, 0.06);
    arm.panel('neonDim', 0, 8.4, 0.018, 0.06, 4.6);
    // Belly: vents and landing lights, seen from the street.
    const under = horizontal(world, belly, true); // local (x, y) = (x, z)
    under.panel('frame', s * 3.6, 0, 0.012, 6.4, 2.4, 0.2);
    for (const q of signs) under.panel('tubeWhite', s * 3.6, q * 0.9, 0.018, 4.4, 0.08);
    for (let i = 0; i < 4; i++) under.panel('pitch', s * (1.6 + i * 1.3), 0, 0.02, 0.8, 1.2, 0.1);
  }
  // Roof of the car: tread plates, dull; the edges that are safe to leave are marked by `drops`.
  const deck = horizontal(world, ROOF_Y);
  for (const x of [-5.4, -2.6, 2.6, 5.4]) deck.panel('zinc', x, 0, 0.01, 2.4, 2.3, 0.2);
  ring(place(world, 0, ROOF_Y, 0), 0.012, 0.95, 0.1, 'neon', world.fine ? 20 : 12);

  // Track: ribs, conductor rail and lit cable tray, running on into the haze outside the district.
  const n = world.fine ? 14 : 7;
  for (let i = 0; i <= n; i++) world.box('frame', -21.6 + (43.2 * i) / n, 11.2, 0, 0.16, 0.94, 1.04, true);
  for (const s of signs) {
    const f = place(world, 0, 10.8, s * 0.45, s > 0 ? 0 : 2);
    for (let i = 0; i < 4; i++) f.panel('chrome', -16.2 + i * 10.8, 0.16, 0.05, 10.7, 0.1);
    for (let i = 0; i < 6; i++) f.panel(i % 2 ? 'tubeCyanDim' : 'neonDim', -18 + i * 7.2, 0.56, 0.016, 5.4, 0.05);
  }
}

/** Cables from roof to roof; kept clear of the pad flights around x -1.75 and of the bridges. */
export function roofCables(g: Frame, k: number): void {
  cable(g, [4.6, 10.6, -7], [0.45, 10.9, -7], 0.3);
  cable(g, [12.6, 11.9, -9.6], [21.7, 9.4, -12], 0.9);
  if (k % 2) cable(g, [13.15, 11.5, -9.6], [-4.5, 9.6, -20], 1);
  stripLight(place(g, 0, 0, 0), 'tubeWhite', 0, ROOF_Y - 0.3, -14.7, 3.4, 0.12);
}

/** All marked drops of one quarter (gaps in the railings of `district.ts`). */
export function drops(g: Frame, k: number): void {
  const room = 4, dock = k % 2 === 0;
  dropEdge(place(g, STREET, ROOF_Y, -6.75, 3), 2.5); // roof -> balcony
  dropEdge(place(g, 10.3, ROOF_Y, -STREET, 0), 2.6); // roof -> bridge
  if (!dock) dropEdge(place(g, 5.9, ROOF_Y, -STREET, 0), 2.8); // roof -> street
  dropEdge(place(g, 7, ROOF_Y, -16.5, 2), 2.8); // roof -> alley
  dropEdge(place(g, 16.5, ROOF_Y, -13.9, 1), 2.4); // roof -> fire escape
  dropEdge(place(g, 7, room, -16.5, 2), 2.8, false); // window -> alley
  dropEdge(place(g, 0, room, -11.6, 2), 4.4); // bridge -> street
  dropEdge(place(g, 3.25, room, -4.7, 0), 2.3); // balcony -> crossing
  if (!dock) return;
  dropEdge(place(g, 0, ROOF_Y, -13.4, 0), 2.8); // roof bridge -> street
  dropEdge(place(g, -1.75, ROOF_Y, -CAR.z, 2), 9.6, false); // car -> crossing
}

/**
 * The landmark: a fish of light, nine metres long, swimming on the spot above the crossing along the diagonal (1, 0, -1).
 * Sixteen pairs of slats with gaps between them stand for the body, so it is see-through without a transparent surface.
 * It must stay above y 12.6 and within 8 m of the axis: `levelSpin` in render/materials.ts moves exactly that volume.
 */
export function fish(world: Frame): void {
  const y0 = 14.9, c = Math.SQRT1_2;
  const at = (a: number, y: number, side: number): Point => world.at((a + side) * c, y0 + y, (side - a) * c);
  // Half height and half width of the body at t = 0 (tail root) .. 1 (nose).
  const h = (t: number): number => 0.22 + 1.32 * Math.sin(Math.PI * Math.min(1, t * 0.94 + 0.04)) ** 0.85 * (0.72 + 0.28 * t);
  const w = (t: number): number => h(t) * 0.42;
  const tint = (v: number, t: number): Point => { // belly acid yellow, flank cyan, back violet
    const k = Math.max(-1, Math.min(1, v));
    const back = Math.max(0, k), belly = Math.max(0, -k);
    return [0.02 + 1 * belly + 0.05 * back, 0.8 - 0.52 * back + 0.3 * belly, 1.35 - 1.25 * belly + 0.35 * back].map((q) => q * (0.75 + 0.5 * t)) as Point;
  };
  const both = (pts: Point[], tints: Point[]): void => {
    world.emit('trim', [1, 1, 1], pts, tints);
    world.emit('trim', [1, 1, 1], pts.slice().reverse(), tints.slice().reverse());
  };
  const n = world.fine ? 16 : 11, x0 = -3.1, len = 7.3;
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 0.66) / n, a = x0 + len * t0, b = x0 + len * t1;
    for (const s of signs) {
      const rows: readonly [number, number][] = [[1, 0.12], [0.42, 0.9], [-0.42, 0.9], [-1, 0.12]];
      for (let r = 0; r < 3; r++) {
        const [v0, u0] = rows[r]!, [v1, u1] = rows[r + 1]!;
        const p = [at(a, v0 * h(t0), s * u0 * w(t0)), at(b, v0 * h(t1), s * u0 * w(t1)), at(b, v1 * h(t1), s * u1 * w(t1)), at(a, v1 * h(t0), s * u1 * w(t0))];
        const q = [tint(v0, t0), tint(v0, t1), tint(v1, t1), tint(v1, t0)];
        both(p, q);
      }
    }
  }
  // Tail and fins: fans of slats.
  const slat = (a0: number, v0: number, a1: number, v1: number, z: number, wide: number, bright: number): void => {
    const col = (k: number): Point => [0.02 * k, 0.9 * k, 1.5 * k];
    both([at(a0, v0 - wide * 0.4, 0), at(a1, v1 - wide, z), at(a1, v1 + wide, z), at(a0, v0 + wide * 0.4, 0)], [col(bright), col(bright * 0.35), col(bright * 0.35), col(bright)]);
  };
  for (let i = -4; i <= 4; i++) if (i) slat(-3.2, i * 0.05, -5.1 + Math.abs(i) * 0.08 - (Math.abs(i) > 2 ? 0.35 : 0), i * 0.42, 0, 0.12, 1);
  for (let i = 0; i < 6; i++) slat(0.9 - i * 0.55, 1.36 - i * 0.05, 0.3 - i * 0.62, 2.35 - i * 0.2, 0, 0.09, 0.8);
  for (const s of signs) for (let i = 0; i < 4; i++) slat(1.7 - i * 0.26, -0.5, 0.75 - i * 0.42, -1.25 - i * 0.12, s * (1.5 - i * 0.12), 0.09, 0.8);
  // Eyes.
  for (const s of signs) {
    const e = polygon(world.fine ? 10 : 6, 3.05, 0.3, 0.2).map(([a, v]): XY => [a, v]);
    const p = e.map(([a, v]) => at(a, v, s * 0.56));
    both(p, p.map((): Point => [0.95, 0.95, 0.3]));
  }
}

/** A few towers beyond the edge give the skyline in the sky shader some depth. Dark, with sparse window bands. */
export function neighbours(world: Frame): void {
  for (const [x, z, w, h, turn] of [[47, -21, 9, 13, 3], [52, 17, 12, 7, 3], [-49, 23, 10, 12, 1], [-54, -15, 12, 6, 1], [-19, -50, 10, 11, 0], [18, -56, 13, 6, 0], [21, 49, 10, 12, 2], [-17, 55, 13, 7, 2]] as const) {
    const f = place(world, x, -14, z, turn), H = h + 14;
    f.box('pitch', 0, H / 2, 0, w, H, w, false);
    const m: Finish = (x + z) % 2 ? 'paneDim' : 'paneCool';
    for (let i = 0; i < 6; i++) f.panel(i % 3 ? m : 'paneDark', ((i * 37) % 5) * 0.09 * w - w * 0.2, H - 1.6 - i * 2.1, w / 2 + 0.02, w * (0.3 + 0.08 * (i % 4)), 0.5);
    f.panel('tubeCoralDim', 0, H + 0.4, 0, 0.3, 0.7);
  }
}

/** Landing square of a jump pad on a deck and the dark shaft plate below its rim. */
export function pad(at: Frame, target: Frame, radius: number, yaw: number, field: number): void {
  const n = at.fine ? 20 : 12;
  at.face('pitch', ...Array.from({ length: n }, (_, i): Point => {
    const a = (i * 2 * Math.PI) / n;
    return [Math.sin(a) * (radius + 0.03), 0.012, Math.cos(a) * (radius + 0.03)];
  }));
  ring(at, 0.014, radius + 0.2, 0.14, 'roadPaint', n, 0.08);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (let i = 0; i < 2; i++) { // chevrons along the flight
    const d = -(radius + 0.42 + i * 0.3);
    for (const q of signs) {
      const pts = ([[0, d + 0.16], [q * 0.34, d - 0.06], [q * 0.34, d - 0.2], [0, d + 0.02]] as const).map(([x, z]): Point => [x * c + z * s, 0.013, z * c - x * s]);
      at.face('neon', ...(q > 0 ? pts : pts.reverse()));
    }
  }
  const top = horizontal(target, 0);
  for (const x of signs) for (const y of signs) {
    top.panel('neon', x * (field - 0.25), y * (field - 0.04), 0.013, 0.5, 0.07);
    top.panel('neon', x * (field - 0.035), y * (field - 0.29), 0.013, 0.07, 0.43);
  }
}
