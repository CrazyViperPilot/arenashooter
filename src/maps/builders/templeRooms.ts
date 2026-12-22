// The four corner rooms of the GALE TEMPLE. Authored for the north-east corner and turned; the centrepieces and wall bays
// differ, so that one look at the silhouette or the colour of the cloth tells the player which room this is.
import { Frame, horizontal, radial, type Finish, type Point } from './steelwork';
import { banner, block, CLOTH, coffers, course, frieze, glyph, handrail, herald, jamb, lantern, medallion, place, signs, wallFan } from './templeParts';

/** 0 turbine: stator drum with fins, light tubes, a runner under glass and a bearing dome up to the roof. */
function turbine(f: Frame): void {
  const n = f.fine ? 16 : 10;
  f.lathe('y', [0, 0, 0], n, [
    [0, 1.5, 'gunmetal'], [0.3, 1.5, 'bronze'], [0.38, 1.38, 'gunmetal'], [2.3, 1.3, 'gilt'], [2.42, 1.42, 'bronze'], [2.62, 1.42, 'gilt'], [2.74, 1.25, 'soot'],
    [4.0, 1.25, 'gilt'], [4.12, 1.42, 'bronze'], [4.34, 1.42, 'gunmetal'], [4.5, 1.3, 'gunmetal'], [6.6, 1.3, 'gilt'], [6.75, 1.46, 'bronze'], [7.05, 1.46, 'verdigris'],
    [8.3, 1.3, 'bronze'], [8.5, 1.3, 'verdigris'], [9.6, 0.8, 'gilt'], [9.75, 0.8, 'gunmetal'], [10.6, 0.42, 'bronze'], [11.6, 0.42, 'gilt'], [11.7, 0],
  ]);
  for (let i = 0; i < 8; i++) {
    const a = radial(f, (i * Math.PI) / 4);
    // Fins on the drum, tubes behind the runner gap, ribs on the volute.
    block(a, 'bronze', 0, 0.42, 2.28, 0.09, 0.17, 1.29);
    a.panel('jade', 0, 3.37, 1.262, 0.16, 1.02);
    a.panel('gunmetal', 0.32, 3.37, 1.262, 0.12, 1.2);
    block(a, i % 2 ? 'gunmetal' : 'bronze', 0, 4.55, 6.55, 0.14, 0.2, 1.24);
    if (f.fine) a.panel('gilt', 0, 6.9, 1.45, 0.34, 0.16);
  }
  // Steam mains to the outer walls, above every head on the gallery.
  for (const [x, z, l, axis] of [[3.6, 0, 4.4, 'x'], [0, -3.4, 4.2, 'z']] as const) {
    f.pipe('verdigris', axis, [x, 7.95, z], 0.26, l, 8);
    for (const k of [-0.3, 0.42]) {
      const c: Point = [x + (axis === 'x' ? k * l : 0), 7.95, z + (axis === 'z' ? k * l : 0)];
      f.lathe(axis, c, 8, [[-0.08, 0.26, 'gilt'], [-0.08, 0.36, 'gilt'], [0.08, 0.36, 'gilt'], [0.08, 0.26]]);
    }
  }
}

/** 1 cistern: basin on the plinth, riveted tank above, one stream between them. */
function cistern(f: Frame): void {
  const n = f.fine ? 16 : 10;
  f.lathe('y', [0, 0, 0], n, [[0, 1.52, 'pale'], [0.22, 1.52, 'pale'], [0.32, 1.38, 'stone'], [0.74, 1.38, 'pale'], [0.86, 1.5, 'pale'], [1.02, 1.5, 'pale'], [1.02, 1.28, 'verdigris'], [1.01, 1.2, 'water'], [1.012, 0]]);
  for (let i = 0; i < 8; i++) glyph(radial(f, (i * Math.PI) / 4), 1, 0, 0.53, 1.392, 0.34, 'indigo');
  f.lathe('y', [0, 0, 0], n, [
    [5.0, 0.2, 'gilt'], [5.12, 0.32, 'verdigris'], [5.4, 0.42, 'verdigris'], [5.55, 1.0, 'verdigris'], [6.1, 1.32, 'gilt'], [6.18, 1.4, 'gilt'], [6.32, 1.4, 'verdigris'], [6.4, 1.34, 'verdigris'],
    [7.6, 1.34, 'gilt'], [7.68, 1.4, 'gilt'], [7.82, 1.4, 'verdigris'], [7.9, 1.32, 'verdigris'], [8.5, 1.0, 'verdigris'], [8.85, 0.36, 'gilt'], [9.0, 0.36, 'verdigris'], [11.9, 0.3],
  ]);
  f.lathe('y', [0, 0, 0], 6, [[1.0, 0.17, 'stream'], [1.5, 0.11, 'stream'], [3.4, 0.11, 'stream'], [5.02, 0.15]]);
  for (let i = 0; i < 4; i++) {
    const a = radial(f, (i * Math.PI) / 2 + Math.PI / 4);
    a.beam('bronze', 0, 7.9, 0, 11.95, 1.36, 0.1, 0.08);
    if (f.fine) a.panel('gilt', 0, 7, 1.352, 0.5, 0.5, 0.12);
    glyph(a, 1, 0, 7, 1.362, 0.34, 'ivory');
  }
  // Feed main along the roof.
  f.pipe('verdigris', 'z', [0, 11.2, 0], 0.2, 5, 8);
}

/** 2 archive: a drum of shelves under an armillary sphere. */
function archive(f: Frame): void {
  const n = 12;
  const rows = [0.5, 1.72, 2.94, 4.16, 5.38, 6.6];
  f.lathe('y', [0, 0, 0], n, [[0, 1.5, 'gunmetal'], [0.34, 1.5, 'bronze'], [0.44, 1.26]]);
  for (const y of rows) f.lathe('y', [0, 0, 0], n, y < 5 ? [[y, 1.46, 'gilt'], [y + 0.1, 1.46, 'bronze'], [y + 0.1, 1.24]] : [[y, 1.26, 'bronze'], [y, 1.46, 'gilt'], [y + 0.1, 1.46]]);
  const inks: Finish[] = ['ivory', 'ochreCloth', 'oxblood', 'ivory', 'indigo'];
  for (let i = 0; i < n; i++) {
    const a = radial(f, ((i + 0.5) * 2 * Math.PI) / n);
    for (let j = 0; j < 5; j++) {
      if ((i * 5 + j * 3) % 7 === 0) continue; // gaps keep the shelves from reading as a pattern
      const books = f.fine ? 4 : 3;
      for (let k = 0; k < books; k++) {
        const h = 0.62 + ((i * 7 + j * 5 + k * 3) % 5) * 0.075, w = 0.56 / books;
        const x = -0.28 + w * (k + 0.5), y = rows[j]! + 0.1;
        a.panel(inks[(i + j * 2 + k) % 5]!, x, y + h / 2, 1.3, w * 0.84, h);
      }
    }
    if (i % 3 === 0) a.beam('gunmetal', 0.31, 0.44, 0.31, 6.6, 1.27, 0.09, 0.3);
  }
  f.lathe('y', [0, 0, 0], n, [[6.7, 1.3, 'gunmetal'], [7.4, 1.18, 'gilt'], [7.55, 1.32, 'bronze'], [7.75, 1.32, 'verdigris'], [8.5, 0.6, 'bronze'], [9.05, 0.24, 'gilt'], [9.3, 0]]);
  // Armillary sphere: three open rings around a small sun.
  const hoop = (axis: 'x' | 'y' | 'z', r: number, m: Finish): void =>
    f.lathe(axis, [0, 10.1, 0], f.fine ? 18 : 12, [[-0.05, r, m], [0.05, r, 'gilt'], [0.05, r - 0.08, m], [-0.05, r - 0.08, 'gilt'], [-0.05, r]]);
  hoop('x', 1.32, 'verdigris');
  hoop('z', 1.2, 'bronze');
  hoop('y', 1.44, 'gilt');
  f.lathe('y', [0, 10.1, 0], 8, [[-0.34, 0, 'gilt'], [-0.2, 0.28, 'gilt'], [0.2, 0.28, 'gilt'], [0.34, 0]]);
}

/** 3 bells: the great bell on a timbered yoke over a sounding stone. */
function bells(f: Frame): void {
  const n = f.fine ? 18 : 10;
  f.lathe('y', [0, 0, 0], n, [[0, 1.52, 'pale'], [0.24, 1.52, 'pale'], [0.34, 1.37, 'stone'], [0.8, 1.37, 'pale'], [0.9, 1.46, 'gilt'], [1.01, 1.46, 'gilt'], [1.01, 1.22, 'bronze'], [1.005, 1.0, 'verdigris'], [1.012, 0]]);
  f.lathe('y', [0, 0, 0], n, [
    [6.6, 0.8, 'soot'], [5.32, 1.22, 'gilt'], [5.28, 1.4, 'gilt'], [5.5, 1.43, 'bronze'], [5.62, 1.32, 'bronze'], [6.0, 1.2, 'gilt'], [6.08, 1.22, 'gilt'], [6.2, 1.18, 'bronze'],
    [7.5, 1.02, 'gilt'], [7.58, 1.05, 'gilt'], [7.72, 1.0, 'bronze'], [8.3, 0.84, 'bronze'], [8.62, 0.5, 'gilt'], [8.72, 0],
  ]);
  f.lathe('y', [0, 0, 0], 8, [[4.95, 0, 'gunmetal'], [5.05, 0.24, 'gunmetal'], [5.35, 0.24, 'gunmetal'], [5.5, 0.09, 'gunmetal'], [6.6, 0.07]]);
  for (let i = 0; i < 6; i++) {
    const a = radial(f, (i * Math.PI) / 3);
    a.panel('gilt', 0, 6.85, 1.15, 0.46, 0.9, 0.12);
    glyph(a, 3, 0, 6.85, 1.165, 0.34, 'basalt');
  }
  // Yoke under the roof opening with four hangers.
  for (const s of signs) {
    f.box('gunmetal', 0, 11.55, s * 0.85, 5.3, 0.42, 0.34, true);
    f.box('bronze', s * 1.6, 11.2, 0, 0.36, 0.3, 2.3, true);
    for (const q of signs) f.beam('gilt', s * 0.42, 8.5, s * 0.9, 11.4, q * 0.42, 0.12, 0.12);
  }
  f.pipe('gilt', 'x', [0, 8.86, 0], 0.17, 1.5, 8);
}

const CENTRE = [turbine, cistern, archive, bells] as const;

/** Themed wall bay, 2.3 m wide, 3.3 m high, standing on the floor under a gallery. */
function bay(f: Frame, id: number, x: number): void {
  for (const s of signs) block(f, 'pale', x + s * 1.06, 0, 2.75, 0.24, 0.12, 0, true);
  block(f, 'pale', x, 2.75, 3.12, 2.5, 0.16);
  f.panel('gilt', x, 2.94, 0.17, 0.9, 0.07);
  if (id === 0) {
    f.panel('gunmetal', x, 1.42, 0.02, 1.86, 2.6, 0.12);
    for (const s of signs) f.lathe('z', [x + s * 0.45, 1.98, 0.02], 8, f.fine ? [[0, 0.33, 'bronze'], [0.09, 0.31, 'gilt'], [0.09, 0.25, 'ivory'], [0.05, 0]] : [[0, 0.33, 'bronze'], [0.08, 0.26, 'ivory'], [0.05, 0]]);
    for (const s of signs) f.beam('basalt', x + s * 0.45, 1.98, x + s * 0.45 + 0.12, 2.14, 0.085, 0.045, 0);
    for (let i = 0; i < (f.fine ? 5 : 3); i++) f.panel('soot', x - 0.35, 1.36 - i * 0.17, 0.026, 0.9, 0.09);
    f.panel('jade', x + 0.55, 1.02, 0.028, 0.1, 0.78);
    f.panel('ochreCloth', x + 0.8, 1.02, 0.028, 0.1, 0.78);
  } else if (id === 1) {
    f.panel('indigo', x, 1.55, 0.02, 1.86, 2.34, 0.12);
    glyph(f, 1, x, 2.02, 0.03, 0.95, 'ivory');
    f.lathe('z', [x, 1.32, 0.02], 6, [[0, 0.2, 'gilt'], [0.1, 0.12, 'bronze'], [0.26, 0.08, 'gilt'], [0.26, 0]]);
    block(f, 'pale', x, 0, 0.62, 1.5, 0.24, 0, true);
    f.box('water', x, 0.625, 0.13, 1.2, 0, 0.16);
    horizontal(place(f, x, 0, 0.12), 0.63).panel('water', 0, 0, 0, 1.3, 0.16);
  } else if (id === 2) {
    f.panel('umber', x, 1.42, 0.015, 1.86, 2.6);
    const inks: Finish[] = ['ivory', 'oxblood', 'ochreCloth', 'ivory', 'indigo', 'oxblood'];
    for (let j = 0; j < 4; j++) {
      const y = 0.12 + j * 0.66;
      f.box('bronze', x, y, 0.07, 1.88, 0.06, 0.1, false);
      const m = f.fine ? 6 : 4;
      for (let k = 0; k < m; k++) {
        if ((j * 3 + k) % 5 === 4) continue;
        const h = 0.38 + ((j + k * 2) % 3) * 0.06, w = 1.7 / m;
        f.panel(inks[(j * 2 + k) % 6]!, x - 0.85 + w * (k + 0.5), y + 0.03 + h / 2, 0.07, w * 0.78, h);
      }
    }
  } else {
    f.panel('oxblood', x, 1.42, 0.02, 1.86, 2.6, 0.12);
    f.box('bronze', x, 2.62, 0.07, 1.86, 0.09, 0.09, false);
    for (const [i, r] of [0.2, 0.17, 0.14].entries()) {
      const c: Point = [x - 0.55 + i * 0.57, 0.2, 0.07];
      f.lathe('y', c, 6, f.fine
        ? [[1.62 - r, r * 1.25, 'gilt'], [1.7 - r * 0.6, r, 'bronze'], [1.62 + r * 1.6, r * 0.7, 'gilt'], [1.68 + r * 2.1, 0.03]]
        : [[1.62 - r, r * 1.2, 'bronze'], [1.62 + r * 1.6, r * 0.7, 'gilt'], [1.68 + r * 2.1, 0]]);
      f.beam('gunmetal', c[0], 1.8 + r * 2, c[0], 2.6, 0.07, 0.05, 0);
    }
    f.panel('gilt', x, 0.72, 0.026, 1.5, 0.06);
    glyph(f, 3, x, 0.42, 0.028, 0.44, 'gilt');
  }
}

/** Room `id` in the north-east frame `g`: floor x and z from 9.5 to 21.5 (z negative). */
export function room(g: Frame, id: number): void {
  const north = place(g, 0, 0, -21.5, 0); // +X east
  const east = place(g, 21.5, 0, 0, 3); // +X south
  const west = place(g, 9.5, 0, 0, 1); // +X north
  const south = place(g, 0, 0, -9.5, 2); // +X west

  CENTRE[id]!(place(g, 15.7, 0, -15.9));

  wallFan(place(g, 21.5, 8.9, -19, 3));
  herald(place(g, 19, 8.75, -21.5, 0), id);

  // Cornice below the roof, frieze band above the gallery, plinth.
  course(north, 'pale', 9.5, 21.5, 11.45, 0.55, 0.26);
  course(east, 'pale', -21.5, -9.5, 11.45, 0.55, 0.26);
  course(west, 'pale', 9.5, 16.5, 11.45, 0.55, 0.26);
  course(south, 'pale', -16.5, -9.5, 11.45, 0.55, 0.26);
  course(west, 'umber', 12.1, 16.5, 0, 0.45, 0.07);
  course(north, 'umber', 9.5, 16.2, 0, 0.45, 0.07);
  course(east, 'umber', -20.2, -9.5, 0, 0.45, 0.07);
  if (g.fine) course(west, 'shade', 9.5, 16.5, 4.55, 0.3, 0.09);
  // Painted lozenges in the room colour between two lines; blind lancets beside the medallion.
  for (const [w, a, b] of [[north, 9.5, 16.9], [east, -16.5, -9.5], [south, -16.5, -9.5]] as const) {
    frieze(w, CLOTH[id]!, a, b, 6.72);
  }
  for (const x of [-10.8, -15.9]) {
    south.panel('umber', x, 9.1, 0.012, 1, 3, 0.24);
    south.panel('sunlamp', x, 9.1, 0.02, 0.12, 2.3);
    if (g.fine) for (const s of signs) jamb(south, 'pale', x + s * 0.6, 7.5, 10.7, 0.2, 0.1);
  }
  if (g.fine) for (const x of [-11.9, -14.9, -17.1]) for (const [a, b] of [[0, 4.4], [4.4, 7.9], [7.9, 11.45]] as const) jamb(south, 'pale', x, a, b, 0.5, 0.13);
  banner(west, id, 13.4, 5.9, 10.9, 2.5);
  banner(north, id, 12.6, 7.5, 11.1, 1.7);
  banner(east, id, -12.6, 7.5, 11.1, 1.7);
  medallion(south, id, -13.4, 9.1, 1.25);

  // Bays under the galleries, with lanterns at the light positions of `temple.ts`.
  lantern(g, 12.8, 4.1, -19.9);
  lantern(g, 20.1, 4.1, -14.8);
  bay(north, id, 11.4);
  bay(north, id, 14.3);
  bay(east, id, -16.7);
  bay(east, id, -12.7);

  coffers(g, 9.6, 18.3, -21.4, -18.5, 4.1, 4, 1);
  coffers(g, 18.5, 21.4, -18.3, -9.6, 4.1, 1, 4);
  if (g.fine) for (const s of signs) coffers(g, 9.6, 21.4, s > 0 ? -13.1 : -21.4, s > 0 ? -9.7 : -18.4, 12, 4, 1); // roof beside the opening

  // Chest-high block: a sarcophagus lid with the room mark.
  const chest = place(g, 17, 0, -20.2, 0);
  chest.panel('shade', 0, 0.72, 0.006, 1.38, 0.98, 0.12);
  glyph(chest, id, 0, 0.72, 0.014, 0.62, CLOTH[id]!);
  if (g.fine) for (const s of signs) {
    const side = radial(place(g, 17, 0, -20.85), (s * Math.PI) / 2, 0.8);
    side.panel('shade', 0, 0.72, 0.006, 0.98, 0.98, 0.12);
  }
  horizontal(place(g, 17, 0, -20.85), 1.5).panel('pale', 0, 0, 0.006, 1.58, 1.26, 0.1);
  if (g.fine) course(chest, 'pale', -0.8, 0.8, 0, 0.12, 0.05);

  // Stairs: carved string wall and handrail, the clip ends at the balcony.
  const string = place(g, 0, 0, -12, 2);
  string.beam('pale', -11.95, -0.02, -18.9, 4.26, 0.006, 0.3, 0.05);
  for (const [i, x] of [14.4, 15.9, 17.4].entries()) {
    const h = 0.62 * (x - 11.6) - 0.62;
    string.panel('shade', -x, h / 2 + 0.12, 0.006, 1.1, h - 0.2, 0.1);
    if (i > 0) glyph(string, id, -x, h / 2 + 0.12, 0.012, 0.62 + i * 0.12, 'umber');
  }
  handrail(place(g, 0, 0, -12.05), 11.65, 0.05, 16.4, 2.95);

  // Roof opening: bronze lattice in the stone frame.
  const eye = place(g, 15.8, 12.24, -15.75);
  for (const s of signs) {
    eye.box('gunmetal', s * 0.85, 0, 0, 0.13, 0.3, 5, true);
    eye.box('gunmetal', 0, -0.02, s * 0.85, 5, 0.26, 0.11, true);
  }
  if (g.fine) for (let i = 0; i < 4; i++) course(radial(eye, (i * Math.PI) / 2, 2.52), 'gilt', -2.5, 2.5, -0.3, 0.1, -0.1);
}
