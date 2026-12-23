// The four rooms of the RAIN DISTRICT on the upper floors: noodle bar (NE), laundry (SE), workshop (SW), arcade (NW).
// Interior x 4.9 .. 16.1, z -16.1 .. -4.9, y 4 .. 7 in the frame of the quarter.
import { ROOM_Y, SKYLIGHT, WELL } from '../district';
import { horizontal, type Finish, type Frame, type Point } from './steelwork';
import { board, mark, paperLantern, polygon, script, stripLight, stroke, tube } from './districtParts';
import { block, course, jamb, place, signs } from './templeParts';

const H = 3; // clear height
const L = 4.9, R = 16.1, N = -16.1, S = -4.9;

interface Walls { south: Frame; north: Frame; west: Frame; east: Frame; floor: Frame; ceiling: Frame; room: Frame }

/** Frames on the inner wall faces with y = 0 on the floor. South wall faces -z, and so on. */
function walls(g: Frame): Walls {
  const room = place(g, 0, ROOM_Y, 0);
  return {
    south: place(room, 0, 0, S, 2), // local x = -x
    north: place(room, 0, 0, N, 0), // local x = x
    west: place(room, L, 0, 0, 1), // local x = -z
    east: place(room, R, 0, 0, 3), // local x = z
    floor: horizontal(room, 0), // local (x, y) = (x, -z)
    ceiling: horizontal(room, H, true), // local (x, y) = (x, z)
    room,
  };
}

/** Wainscot, skirting and inner frames of the openings: the same bones for every room, in its own colours. */
function shell(w: Walls, low: Finish, line: Finish, trim: Finish): void {
  const run = (f: Frame, a: number, b: number): void => {
    course(f, low, a, b, 0, 0.95, 0.025);
    course(f, line, a, b, 0.95, 0.07, 0.05);
    course(f, 'frame', a, b, 2.78, 0.22, 0.08);
  };
  // Stretches between the openings of `district.ts`.
  run(w.south, -13.7, -11.6); run(w.south, -9, -5.0);
  run(w.west, 11.6, 16.1); run(w.west, 8.3, 9);
  run(w.north, 8.4, 16.1);
  run(w.east, -12.4, -11.1); run(w.east, -16.1, -15);
  const frame = (f: Frame, a: number, b: number, y0: number): void => {
    for (const x of [a, b]) jamb(f, trim, x, y0, 2.68, 0.14, 0.06);
    block(f, trim, (a + b) / 2, 2.6, 2.74, b - a + 0.14, 0.06);
  };
  frame(w.south, -8.2, -5.5, 1); frame(w.south, -11.6, -9, 0);
  frame(w.west, 5.3, 8.3, 0); frame(w.west, 9, 11.6, 0);
  frame(w.north, 5.6, 8.4, 0); frame(w.east, -15, -12.4, 0);
  // Curb of the stairwell: hazard line on the floor.
  for (const [x, y, a, b] of [[WELL.x0 - 0.32, 7.8, 0.12, 6.4], [(WELL.x0 + WELL.x1) / 2, 11.35, 2.3, 0.12]] as const) w.floor.panel('roadPaint', x, y, 0.01, a, b);
}

/**
 * Floor of a room as a covering on the slab: `nx` x `ny` tiles over the free floor beside the stairwell, each with its own
 * corners, so that the baked light still falls off across it.
 */
function covering(w: Walls, nx: number, ny: number, gap: number, pick: (i: number, j: number) => Finish): void {
  const field = (x0: number, x1: number, y0: number, y1: number, a: number, b: number, o: number): void => {
    for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) {
      w.floor.panel(pick(i + o, j), x0 + ((x1 - x0) * (i + 0.5)) / a, y0 + ((y1 - y0) * (j + 0.5)) / b, 0.005, (x1 - x0) / a - gap, (y1 - y0) / b - 0.03);
    }
  };
  const k = w.room.fine ? 1 : 0.6, up = (v: number): number => Math.max(1, Math.round(v * k));
  field(L, WELL.x0 - 0.4, -S, 11.5, up(nx), up(ny * 0.59), 0);
  field(L, R, 11.5, -N, up(nx * 1.34), up(ny * 0.41), 1);
}

/** Ceiling fields and beams, leaving the skylight open. */
function ceiling(w: Walls, m: Finish, beam: Finish): void {
  const s = SKYLIGHT;
  for (const x of [6, 11.4]) w.room.box(beam, x, H - 0.09, (N + S) / 2, 0.24, 0.18, S - N, false);
  for (const z of [s.z0 - 0.12, s.z1 + 0.12]) w.room.box(beam, (L + R) / 2, H - 0.07, z, R - L, 0.14, 0.2, false);
  for (const [x, z, a, b] of [[8.7, -8.2, 4.8, 5.6], [13.7, -7.8, 4.1, 5.2], [13.7, -13.4, 4.1, 4.4]] as const) w.ceiling.panel(m, x, z, 0.012, a, b, 0.2);
}

const stool = (f: Frame, x: number, z: number, m: Finish): void => {
  f.lathe('y', [x, 0, z], f.fine ? 8 : 5, [[0, 0.17, 'pitch'], [0.04, 0.05, 'chrome'], [0.6, 0.05, m], [0.62, 0.19, m], [0.7, 0.18, m], [0.7, 0]]);
};

/** NE: counter with stools, steaming pots, extractor hood, lanterns and a menu nobody can read. */
function noodleBar(w: Walls): void {
  const g = w.room;
  shell(w, 'woodDark', 'wood', 'wood');
  covering(w, 3, 18, 0, (i, j) => ((i * 2 + j * 3) % 5 % 2 ? 'plank' : 'plankPale'));
  ceiling(w, 'cladDeep', 'woodDark');
  // Counter x 7.4 .. 11.4, z -9.4 .. -8.6, 1.1 m.
  for (const [turn, x, z, len] of [[0, 9.4, -8.6, 4], [2, 9.4, -9.4, 4], [1, 11.4, -9, 0.8], [3, 7.4, -9, 0.8]] as const) {
    const f = place(g, x, 0, z, turn), n = Math.round(len / (g.fine ? 0.4 : 0.8));
    f.panel('woodDark', 0, 0.55, 0.01, len, 1.1);
    for (let i = 0; i < n; i++) f.panel('wood', -len / 2 + (len * (i + 0.5)) / n, 0.52, 0.02, len / n - 0.05, 0.86);
    f.box('cladPale', 0, 1.08, 0.04, len + 0.16, 0.07, 0.1, false);
    if (turn === 0) f.panel('paneDim', 0, 0.99, 0.03, len - 0.2, 0.05);
  }
  horizontal(g, 1.1).panel('cladPale', 9.4, 9, 0.012, 4, 0.8);
  for (const x of [7.9, 8.6, 10.2, 10.9]) stool(g, x, -8.18, 'clothCoral');
  for (const x of [8.1, 9.2, 10.6]) { // bowls, one pot
    g.lathe('y', [x, 1.11, -8.85], g.fine ? 8 : 5, [[0, 0.07, 'clothCream'], [0.1, 0.16, 'clothCoral'], [0.12, 0.16, 'wood'], [0.08, 0]]);
  }
  g.lathe('y', [9.9, 1.11, -9.15], g.fine ? 10 : 6, [[0, 0.24, 'chrome'], [0.3, 0.25, 'chrome'], [0.32, 0.2, 'wood'], [0.24, 0]]);
  // Hood over the stoves at the north wall, x 10.9 .. 13.1.
  const n = place(g, 12, 0, -15.2, 0);
  n.panel('chrome', 0, 0.5, 0.014, 2.2, 1);
  for (const x of [-0.7, 0, 0.7]) n.panel('pitch', x, 0.5, 0.022, 0.6, 0.75, 0.05);
  for (const x of [-0.7, 0, 0.7]) n.panel('tubeCoralDim', x, 0.28, 0.028, 0.4, 0.05);
  n.panel('cladPale', 0, 1.5, 0.012, 2.2, 0.9);
  n.face('copper', [-1.1, 2.05, 0.3], [1.1, 2.05, 0.3], [0.8, 2.7, 0.02], [-0.8, 2.7, 0.02]);
  n.face('pitch', [-1.1, 2.05, 0], [1.1, 2.05, 0], [1.1, 2.05, 0.3], [-1.1, 2.05, 0.3]);
  for (const s of signs) {
    const p: Point[] = [[s * 1.1, 2.05, 0], [s * 1.1, 2.05, 0.3], [s * 0.8, 2.7, 0.02]];
    n.face('copper', ...(s < 0 ? p : p.reverse()));
  }
  // Menu boards above the hood line and on the west wall.
  board(w.west, 'neon', [3, 0, 5], 13.8, 2.1, 2.6, 0.7, 0.02, 'tubeCoral');
  for (let i = 0; i < 4; i++) {
    w.north.panel('clothCream', 8.95 + i * 0.44, 1.95, 0.014, 0.34, 1.1);
    script(w.north, 'rubber', [i, i + 3, i + 1], 8.95 + i * 0.44, 1.98, 0.02, 0.2, true);
  }
  for (const x of [7.6, 9.4, 11.2]) paperLantern(g, x, 2.42, -7.1, 'bulb', 0.22);
  for (const x of [13, 14.8]) paperLantern(g, x, 2.42, -13.6, 'tubeCoral', 0.22);
  stripLight(g, 'paneWarm', 9.4, H, -9.9, 3.4, 0.14);
}

/** SE: two rows of machines back to back (boxes x 7 .. 7.8 and 10.6 .. 11.4), cool tiles, a folding table on the wall. */
function laundry(w: Walls): void {
  const g = w.room;
  shell(w, 'cladTeal', 'cladPale', 'chrome');
  covering(w, 8, 11, 0.03, (i, j) => ((i + j) % 2 ? 'tileTeal' : 'tilePale'));
  ceiling(w, 'cladPale', 'frame');
  machines(g, 7, 7.8, -10.4, -6.8, 4, (f, x, i) => {
    f.panel('cladPale', x, 0.95, 0.014, 0.84, 1.84, 0.06);
    f.lathe('z', [x, 0.72, 0.014], f.fine ? 10 : 6, [[0, 0.33, 'chrome'], [0.05, 0.29, 'chrome'], [0.05, 0.23, i % 2 ? 'paneCool' : 'paneDark'], [0.02, 0]]);
    f.panel('frameDark', x, 1.55, 0.02, 0.7, 0.32, 0.04);
    f.panel(i % 3 ? 'tubeCyanDim' : 'neonDim', x + 0.18, 1.6, 0.026, 0.22, 0.09);
    f.lathe('z', [x - 0.18, 1.56, 0.02], 6, [[0, 0.07, 'chrome'], [0.04, 0.06, 'chrome'], [0.04, 0]]);
  });
  machines(g, 10.6, 11.4, -11.8, -7.8, 4, (f, x, i) => {
    f.panel(i % 2 ? 'cladPale' : 'cladTeal', x, 0.95, 0.014, 0.94, 1.84, 0.06);
    f.lathe('z', [x, 1.02, 0.014], f.fine ? 10 : 6, [[0, 0.4, 'chrome'], [0.05, 0.35, 'chrome'], [0.05, 0.28, i % 3 ? 'paneDark' : 'paneDim'], [0.02, 0]]);
    f.panel('frameDark', x, 0.3, 0.02, 0.76, 0.3, 0.04);
  });
  board(w.west, 'tubeCyan', [1, 6, 3, 2], 13.8, 2.05, 3, 0.8, 0.02, 'tubeWhite');
  bubbles(w.north, 12.2, 1.9);
  block(w.north, 'chrome', 10.2, 0.82, 0.9, 2.2, 0.26);
  for (const x of [9.4, 10, 10.6]) w.north.box(x === 10 ? 'clothCoral' : 'clothCream', x, 0.99, 0.13, 0.4, 0.18, 0.2, true);
  for (const z of [-6.2, -9]) stripLight(place(g, 0, 0, 0), 'tubeWhite', 9.2, H, z, 2.4, 0.2);
  stripLight(g, 'tubeCyan', 13.6, H, -13.4, 2, 0.16);
}

function bubbles(f: Frame, x: number, y: number): void {
  for (const [u, v, r, m] of [[0, 0, 0.52, 'tubeCyan'], [0.72, 0.28, 0.3, 'tubeWhite'], [-0.66, 0.3, 0.24, 'tubeCyanDim'], [0.6, -0.42, 0.2, 'tubeCyanDim']] as const) {
    tube(f, m, polygon(f.fine ? 14 : 8, x + u, y + v, r), 0.016, 0.045);
  }
}

/** Two rows of `n` units on the long sides of a box, ends and top closed. */
function machines(g: Frame, x0: number, x1: number, z0: number, z1: number, n: number, unit: (f: Frame, x: number, i: number) => void): void {
  const h = 1.9, zc = (z0 + z1) / 2, len = z1 - z0;
  for (const [turn, x] of [[1, x1], [3, x0]] as const) {
    const f = place(g, x, 0, zc, turn);
    for (let i = 0; i < n; i++) unit(f, -len / 2 + (len * (i + 0.5)) / n, i + (turn > 1 ? 2 : 0));
  }
  for (const [turn, z] of [[0, z1], [2, z0]] as const) place(g, (x0 + x1) / 2, 0, z, turn).panel('frame', 0, h / 2, 0.012, x1 - x0 - 0.06, h - 0.06, 0.06);
  horizontal(place(g, (x0 + x1) / 2, 0, zc), h).panel('frame', 0, 0, 0.012, x1 - x0, len);
}

/** SW: bench with a vice, tool wall, a scooter on the hoist, pegboard and floor markings. */
function workshop(w: Walls): void {
  const g = w.room;
  shell(w, 'cladDeep', 'roadPaint', 'frame');
  ceiling(w, 'frameDark', 'zinc');
  for (const [turn, x, z, len] of [[0, 9.4, -8.6, 4], [2, 9.4, -9.4, 4], [1, 11.4, -9, 0.8], [3, 7.4, -9, 0.8]] as const) {
    const f = place(g, x, 0, z, turn), n = Math.max(1, Math.round(len));
    for (let i = 0; i < n; i++) {
      const c = -len / 2 + (len * (i + 0.5)) / n;
      f.panel('clothCoral', c, 0.52, 0.014, len / n - 0.06, 0.94, 0.04);
      for (const y of [0.3, 0.55, 0.8]) f.panel('pitch', c, y, 0.02, len / n - 0.3, 0.04);
    }
    f.box('zinc', 0, 1.05, 0.03, len + 0.1, 0.1, 0.1, false);
  }
  horizontal(g, 1.1).panel('zinc', 9.4, 9, 0.012, 4, 0.8);
  // Vice, engine block and a lamp on the bench.
  g.box('enamel', 8, 1.24, -8.9, 0.26, 0.26, 0.34, false);
  g.box('chrome', 8, 1.32, -8.66, 0.3, 0.12, 0.1, false);
  g.box('frame', 10.2, 1.3, -9, 0.7, 0.38, 0.44, false);
  for (const x of [10, 10.2, 10.4]) g.pipe('copper', 'y', [x, 1.56, -9], 0.07, 0.16, g.fine ? 8 : 5);
  // Tool wall in front of the box x 10.9 .. 13.1.
  const t = place(g, 12, 0, -15.2, 0);
  t.panel('cladDeep', 0, 1.7, 0.012, 2.1, 1.5);
  for (const [u, v, a] of [[-0.8, 1.75, 0.1], [-0.55, 1.75, -0.1], [-0.3, 1.75, 0.06], [0.1, 1.8, 0], [0.4, 1.8, 0]] as const) {
    stroke(t, 'chrome', u, v - 0.3, u + a, v + 0.24, 0.022, 0.06);
    t.face('zinc', ...polygon(6, u + a * 1.2, v + 0.3, 0.09).map(([p, q]): Point => [p, q, 0.026]));
  }
  tube(t, 'chrome', polygon(t.fine ? 12 : 8, 0.78, 1.75, 0.2), 0.022, 0.05);
  for (let i = 0; i < 3; i++) t.box(i % 2 ? 'clothTeal' : 'clothCoral', 0, 0.2 + i * 0.3, 0.02, 2, 0.26, 0.04, false);
  // Scooter silhouette on the hoist: sheet-metal sign, well above the heads.
  const s = place(g, 9.4, 2.5, -7, 0);
  for (const q of signs) {
    const f = place(s, 0, 0, 0, q > 0 ? 0 : 2);
    for (const x of [-0.55, 0.55]) tube(f, 'chrome', polygon(f.fine ? 10 : 7, x, 0, 0.19), 0.03, 0.06);
    stroke(f, 'clothCoral', -0.5, 0.05, 0.42, 0.08, 0.034, 0.14);
    stroke(f, 'clothCoral', q * 0.5, 0.05, q * 0.36, 0.4, 0.034, 0.07);
    stroke(f, 'rubber', q * -0.5, 0.24, q * -0.05, 0.22, 0.034, 0.1);
  }
  // Tyres against the west wall, pegboard sign, marked bay.
  for (const [z, y] of [[13, 0.36], [13.75, 0.36], [13.4, 0.98]] as const) w.west.lathe('z', [z, y, 0.02], w.west.fine ? 12 : 8, [[0, 0.36, 'rubber'], [0.2, 0.34, 'rubber'], [0.2, 0.2, 'zinc'], [0.06, 0]]);
  board(w.west, 'tubeWhite', [6, 2, 0], 13.8, 2.15, 2.6, 0.7, 0.02, 'neon');
  // Spare parts on the north wall, a painted band around the bay.
  w.north.panel('clothCoral', 9.6, 1.3, 0.012, 2.3, 0.5);
  mark(w.north, 2, 9.6, 2.1, 0.014, 0.5, 'roadPaint');
  for (const y of [1.05, 1.62]) block(w.north, 'zinc', 9.6, y, y + 0.05, 2.3, 0.14);
  for (let i = 0; i < 6; i++) w.north.box((['clothTeal', 'roadPaint', 'clothCream'] as const)[i % 3]!, 8.7 + i * 0.36, 1.1 + 0.11 + 0.04 * (i % 2), 0.08, 0.26, 0.22 + 0.08 * (i % 2), 0.1, false);
  w.south.panel('clothCoral', -6.85, 0.5, 0.03, 2.3, 0.5);
  for (const x of [6.4, 11]) w.floor.panel('roadPaint', x, 7, 0.009, 0.1, 2.4);
  w.floor.panel('roadPaint', 8.7, 5.85, 0.009, 4.5, 0.1);
  for (const x of [8, 10.8]) stripLight(place(g, 0, 0, 0), 'tubeWhite', x, H, -7.8, 1.6, 0.2);
  stripLight(g, 'bulb', 13.6, H, -13.4, 1.8, 0.16);
}

/** NW: cabinets back to back in the boxes of the laundry, zigzag carpet, violet and cyan tubes along the ceiling. */
function arcade(w: Walls): void {
  const g = w.room;
  shell(w, 'cladPlum', 'tubeVioletDim', 'pitch');
  covering(w, 6, 8, 0, (i, j) => ((i * 3 + j * 2) % 5 ? 'carpet' : 'carpetPale'));
  ceiling(w, 'pitch', 'pitch');
  const cabinet = (tones: readonly Finish[]) => (f: Frame, x: number, i: number): void => {
    const m = tones[i % tones.length]!;
    f.panel(i % 2 ? 'clothViolet' : 'clothTeal', x, 0.95, 0.012, 0.8, 1.86, 0.05);
    f.panel('pitch', x, 1.22, 0.02, 0.62, 0.5, 0.04);
    f.panel(m, x, 1.22, 0.026, 0.5, 0.38, 0.03); // small, dim picture: it stands at chest height
    if (f.fine) {
      f.panel('pitch', x - 0.08 + 0.12 * (i % 3), 1.16, 0.03, 0.1, 0.14);
      f.panel('pitch', x + 0.12 - 0.1 * (i % 2), 1.3, 0.03, 0.16, 0.05);
    }
    f.box('frame', x, 0.88, 0.05, 0.64, 0.08, 0.1, false);
    f.panel('tubeViolet', x, 1.72, 0.024, 0.56, 0.12, 0.02);
    f.panel('frameDark', x, 0.4, 0.02, 0.5, 0.5, 0.04);
  };
  machines(g, 7, 7.8, -10.4, -6.8, 4, cabinet(['tubeCyanDim', 'tubeCoralDim', 'neonDim']));
  machines(g, 10.6, 11.4, -11.8, -7.8, 4, cabinet(['tubeVioletDim', 'tubeCyanDim', 'paneDim', 'neonDim']));
  // Carpet: comets and zigzags in dull colours.
  for (let i = 0; i < (g.fine ? 18 : 6); i++) {
    const x = 5.6 + ((i * 3.7) % 7.2), y = 5.7 + ((i * 2.9) % 9.6);
    const m: Finish = (['clothViolet', 'clothTeal', 'clothCoral'] as const)[i % 3]!;
    stroke(w.floor, m, x, y, x + 0.4, y + 0.26, 0.009, 0.09);
    stroke(w.floor, m, x + 0.4, y + 0.26, x + 0.5, y - 0.1, 0.009, 0.09);
  }
  board(w.west, 'tubeViolet', [5, 3, 1, 4], 13.8, 2.05, 3, 0.8, 0.02, 'tubeCyan');
  // Prize wall in the north: a grid of lit boxes.
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
    const x = 9.2 + i * 0.75, y = 1.62 + j * 0.62;
    w.north.panel('pitch', x, y, 0.012, 0.66, 0.54);
    w.north.panel((['tubeVioletDim', 'tubeCyanDim', 'tubeCoralDim'] as const)[(i + j) % 3]!, x, y, 0.018, 0.54, 0.42);
    w.north.face('pitch', ...polygon(5, x, y - 0.05, 0.13, i + j).map(([a, b]): Point => [a, b, 0.024]));
  }
  for (const [z, m] of [[-6, 'tubeViolet'], [-9.4, 'tubeCyan']] as const) stripLight(place(g, 0, 0, 0), m, 9.2, H, z, 2.6, 0.1);
  stripLight(g, 'tubeCoral', 13.6, H, -13.4, 2, 0.1);
}

/** Stairwell from the street: treads with lit noses and way marks on both walls. */
function stairwell(g: Frame, k: number): void {
  const run = WELL.z1 - WELL.z0, rise = ROOM_Y / run;
  for (const [x, turn] of [[WELL.x0, 1], [WELL.x1, 3]] as const) {
    const f = place(g, x, 0, 0, turn), c = turn === 1 ? -1 : 1; // local x = c * z
    const at = (z: number): number => (WELL.z1 - z) * rise;
    for (const [m, up, h, d] of [['cladTeal', 0.75, 0.5, 0.012], ['chrome', 1.02, 0.07, 0.07]] as const) {
      const a: Point = [c * WELL.z1, at(WELL.z1) + up, d], b: Point = [c * WELL.z0, at(WELL.z0) + up, d];
      const p: Point[] = [a, b, [b[0], b[1] + h, d], [a[0], a[1] + h, d]];
      f.face(m, ...(c < 0 ? p : p.reverse()));
    }
    for (const z of [-6, -7.4, -8.8]) mark(f, k, c * z, at(z) + 1.75, 0.014, 0.3, 'neonDim');
  }
}

/** Skylight shaft: lit reveal in acid yellow, the sign for "you may fall through here". */
function shaft(g: Frame): void {
  const s = SKYLIGHT, x = (s.x0 + s.x1) / 2, z = (s.z0 + s.z1) / 2;
  for (const [turn, px, pz, len] of [[0, x, s.z0, s.x1 - s.x0], [2, x, s.z1, s.x1 - s.x0], [1, s.x0, z, s.z1 - s.z0], [3, s.x1, z, s.z1 - s.z0]] as const) {
    const f = place(g, px, 7, pz, turn);
    f.panel('frame', 0, 0.25, 0.01, len, 0.48);
    f.panel('neonDim', 0, 0.06, 0.016, len - 0.2, 0.05);
  }
}

export function room(g: Frame, k: number): void {
  const w = walls(g);
  [noodleBar, laundry, workshop, arcade][k]!(w);
  stairwell(g, k);
  shaft(g);
}
