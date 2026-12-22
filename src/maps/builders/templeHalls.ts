// Ring corridors, short halls and the central hall of the GALE TEMPLE. Ribs and piers give the tall passages their
// rhythm; ribs that a flight passes under carry a jade arch, so the route can be read before the launch.
import { Frame, horizontal, radial, type Finish, type Point } from './steelwork';
import { archPoint, arrow, banner, block, coffers, course, glyph, handrail, jamb, lantern, medallion, pier, place, rib, ring, signs } from './templeParts';

/** Painted room marks on the corridor walls: the colour and sign of the room that lies ahead. */
const INK: readonly Finish[] = ['ochreCloth', 'indigo', 'oxblood', 'umber'];

/** Jade line along both faces of a rib: the gate of a flight route. */
function gate(f: Frame, half: number, spring: number, crown: number, z: number, faces: readonly number[] = signs): void {
  const n = f.fine ? 5 : 3;
  for (const q of faces) {
    const p = (i: number, s: number, out: number): Point => {
      const [x, y] = archPoint(half - 0.06 + out, spring, crown + 0.05 + out, i / n);
      return [s * x, y, q * z];
    };
    for (const s of signs) for (let i = 0; i < n; i++) {
      const quad = [p(i, s, 0), p(i, s, 0.1), p(i + 1, s, 0.1), p(i + 1, s, 0)];
      f.face('jade', ...(s * q > 0 ? quad : quad.reverse()));
    }
  }
}

/** East corridor between room `id` (north) and room `next` (south): x 16.5..21.5, z -9.5..9.5. */
export function corridor(g: Frame, id: number, next: number): void {
  const outer = place(g, 21.5, 0, 0, 3); // +X south
  const inner = place(g, 16.5, 0, 0, 1); // +X north
  for (const z of [-7.7, -3.5, 3.5, 7.7]) {
    const f = place(g, 19, 0, z);
    rib(f, 2.5, 8.2, 10.2, 10.5);
    if (z < 0) gate(f, 2.5, 8.2, 10.2, 0.356, [-1]);
    pier(outer, z, 0, 8.2);
    pier(inner, -z, 0, 8.2);
  }
  // Slits: deep jambs, a sill that catches the light and a bronze fin.
  for (const z of [-6.6, -2.2, 2.2, 6.6]) {
    for (const s of signs) jamb(outer, 'pale', z + s * 0.38, 6.62, 9.6, 0.24, 0.1);
    if (g.fine) block(outer, 'pale', z, 9.5, 9.82, 1.2, 0.15);
    block(outer, 'pale', z, 6.42, 6.7, 1.2, 0.17);
    if (g.fine) outer.box('bronze', z, 8.1, -0.2, 0.05, 2.8, 0.18, true);
  }
  course(outer, 'umber', -9.5, 9.5, 0, 0.42, 0.06);
  if (g.fine) course(outer, 'shade', -9.5, 9.5, 5.92, 0.24, 0.08);
  for (const s of signs) {
    const [a, b] = s > 0 ? [3, 9.5] : [-9.5, -3];
    course(inner, 'umber', a, b, 0, 0.42, 0.06);
    if (g.fine) course(inner, 'shade', a, b, 4.9, 0.24, 0.08);
  }
  // Cloth of the nearer room on the inner wall, seen from the catwalk, the floor and in flight.
  banner(inner, id, 5.6, 6.1, 9.7, 1.8);
  banner(inner, next, -5.6, 6.1, 9.7, 1.8);

  // Steam main under the catwalk with brackets, relief panels between the piers.
  if (g.fine) for (const [z, l] of [[-6.6, 5.6], [-0.9, 5.6], [4.8, 5.6]] as const) {
    g.pipe('verdigris', 'z', [21.33, 3.55, z], 0.13, l, 6);
    outer.box('gilt', z + l / 2, 3.55, 0.17, 0.16, 0.42, 0.34, false);
  }
  for (const z of g.fine ? [-5.6, -1.2, 1.2, 5.6] : [-5.6, 5.6]) {
    outer.panel('shade', z, 1.9, 0.012, 1.7, 2.3, 0.2);
    if (g.fine) outer.panel('stone', z, 1.9, 0.018, 1.48, 2.08, 0.16);
    if (g.fine) glyph(outer, z < 0 ? id : next, z, 1.95, 0.026, 0.95, INK[z < 0 ? id : next]!);
  }
  for (const s of signs) { // the same field on the inner wall, larger
    inner.panel('shade', s * 5.6, 2.35, 0.012, 2.5, 3.2, 0.24);
    if (g.fine) inner.panel('stone', s * 5.6, 2.35, 0.018, 2.24, 2.94, 0.2);
    glyph(inner, s > 0 ? id : next, s * 5.6, 2.4, 0.026, 1.5, INK[s > 0 ? id : next]!);
  }

  // Paving: a darker runner with bronze seams.
  const floor = horizontal(place(g, 17.75, 0, 0), 0);
  for (let i = 0; i < 7; i++) {
    const y = -7.2 + i * 2.4;
    if (Math.abs(y + 5.7) < 1.2) continue; // the pier under the stele bay stands here
    floor.panel('pave', 0, y, 0.006, 1.5, 2.1, 0.12);
    floor.panel('bronze', 0, y + 1.2, 0.008, 1.5, 0.06);
  }

  // Door cheeks with the mark of the room behind them.
  const north = place(g, 17.75, 0, -8.5, 0);
  medallion(north, id, 0, 3.1, 0.78);
  block(north, 'pale', 0, 5.72, 6.06, 2.5, 0.08);
  north.panel('shade', 0, 1.1, 0.012, 1.7, 1.2, 0.14);
  const back = place(g, 17.75, 0, -9.5, 2);
  back.panel('gunmetal', 0, 5.3, 0.012, 1.5, 0.9, 0.16);
  glyph(back, next, 0, 5.3, 0.02, 0.62, 'ivory');
  const south = place(g, 20.25, 0, 8.5, 2);
  medallion(south, next, 0, 2.6, 0.72);
  const leave = place(g, 20.25, 0, 9.5, 0);
  leave.panel('gunmetal', 0, 2.6, 0.012, 1.4, 1.1, 0.16);
  glyph(leave, id, 0, 2.6, 0.02, 0.76, 'ivory');

  // Stele on the catwalk: jade arrow round the bay, mark of the next room. Pier below it.
  for (const [z, turn, mark] of [[5.5, 2, next], [6.2, 0, id]] as const) {
    const f = place(g, 20.25, 4.5, z, turn);
    f.panel('shade', 0, 1.25, 0.01, 2.1, 1.9, 0.18);
    f.panel('gunmetal', 0, 1.25, 0.018, 1.86, 1.66, 0.14);
    glyph(f, mark, turn === 2 ? -0.35 : 0.35, 1.3, 0.026, 0.92, 'ivory');
    const s = turn === 2 ? 1 : -1;
    const head: Point[] = [[s * 0.42, 1.0, 0.027], [s * 0.82, 1.3, 0.027], [s * 0.42, 1.6, 0.027]];
    f.face('jade', ...(s > 0 ? head : head.reverse()));
    block(f, 'pale', 0, 2.2, 2.42, 2.5, 0.07);
  }
  for (const [z, turn] of [[5.2, 2], [6.2, 0]] as const) {
    const f = place(g, 17.6, 0, z, turn);
    f.panel('shade', 0, 1.95, 0.01, 1.7, 2.5, 0.2);
    glyph(f, turn === 2 ? next : id, 0, 2.05, 0.02, 1.1, INK[turn === 2 ? next : id]!);
  }
  // Catwalk fascia and lanterns.
  const edge = place(g, 18.9, 0, 0, 3);
  course(edge, 'bronze', -0.4, 2.8, 4.12, 0.34, 0.05);
  course(place(g, 0, 0, 2.8, 2), 'bronze', -18.9, -16.5, 4.12, 0.34, 0.05);
  // Wall over the ground door at the end of the bay.
  const over = place(g, 17.7, 4.5, 8.5, 2);
  over.panel('gunmetal', 0, 1.35, 0.012, 1.7, 1.7, 0.2);
  glyph(over, next, 0, 1.35, 0.02, 1.1, 'ivory');
  block(over, 'pale', 0, 2.36, 2.6, 2.4, 0.08);
  course(place(g, 17.9, 0, 0, 3), 'bronze', -4.2, -3, 4.12, 0.34, 0.05);
  course(place(g, 0, 0, -4.2, 2), 'jade', -21.4, -18, 4.2, 0.09, 0.03); // near edge of the landing bay
  for (const [x, z] of [[20.3, -2.2], [20.3, 6.6], [17.6, 3.6]] as const) lantern(g, x, 4.1, z);
}

/** East hall: open ground lane under the stairs from the corridor bridge (4.5) to the platform (9). x 7.5..16.5, |z| < 3. */
export function stairHall(g: Frame): void {
  const f = place(g, 12.5, 0, 0, 3); // +X south
  rib(f, 3, 8.6, 11.5, 12, 0.8);
  const south = place(g, 0, 0, 3, 2); // +X west
  const north = place(g, 0, 0, -3, 0); // +X east
  pier(south, -12.5, 0, 8.6, 0.9);
  pier(north, 12.5, 0, 8.6, 0.9);
  for (const w of [place(g, 0, 0, 3, 2), north]) {
    const s = w === north ? 1 : -1;
    const [a, b] = s > 0 ? [7.6, 16.5] : [-16.5, -7.6];
    course(w, 'umber', a, b, 0, 0.42, 0.06);
    course(w, 'shade', a, b, 4.2, 0.26, 0.09);
    for (const x of [10.1, 14.8]) {
      w.panel('shade', s * x, 2.2, 0.012, 2.3, 3.1, 0.22);
      if (g.fine) w.panel('stone', s * x, 2.2, 0.018, 2.04, 2.84, 0.18);
      if (g.fine) for (let i = 0; i < 4; i++) w.beam('umber', s * x - 0.7, 1.2 + i * 0.5, s * x + 0.7, 1.5 + i * 0.5, 0.024, 0.09, 0);
    }
  }
  course(south, 'pale', -16.5, -7.6, 8.7, 0.3, 0.12);
  for (const x of [10.1, 14.8]) { // blind lancets above the lane
    south.panel('umber', -x, 6.4, 0.012, 1.5, 3.2, 0.3);
    for (const s of signs) jamb(south, 'pale', -x + s * 0.86, 4.7, 8.1, 0.22, 0.1);
    for (const s of signs) south.beam('gunmetal', -x + s * 0.3, 4.9, -x + s * 0.3, 7.9, 0.03, 0.08, 0);
    south.panel('sunlamp', -x, 6.4, 0.02, 0.12, 2.5);
  }
  handrail(place(g, 0, 0, -0.35), 9.2, 9, 16.5, 4.5);
  const string = place(g, 0, 0, -0.4, 0);
  string.beam('bronze', 9.3, 8.62, 16.5, 4.18, 0.03, 0.3, 0.06);
  for (const x of [10.4, 13.6]) lantern(g, x, 9 - ((x + 0.35 - 9.2) * 4.5) / 7.3 - 0.45, -1.7);
}

/** North hall: catwalk on the west side, flight lane on the east side. |x| < 3, z -16.5..-7.5. */
export function flightHall(g: Frame): void {
  for (const z of [-15.85, -12.5, -9.15]) {
    const f = place(g, 0, 0, z);
    rib(f, 3, 7.7, 10, 10.5, z === -12.5 ? 0.8 : 0.6);
    gate(f, 3, 7.7, 10, z === -12.5 ? 0.406 : 0.306, [-1]);
  }
  const west = place(g, -3, 0, 0, 1); // +X north
  const east = place(g, 3, 0, 0, 3); // +X south
  pier(west, 12.5, 0, 7.7, 0.9);
  pier(east, -12.5, 0, 7.7, 0.9);
  for (const [w, s] of [[west, 1], [east, -1]] as const) {
    const [a, b] = s > 0 ? [7.6, 16.5] : [-16.5, -7.6];
    course(w, 'umber', a, b, 0, 0.42, 0.06);
    course(w, 'shade', a, b, 7.2, 0.26, 0.09);
    for (const z of [10.9, 14.6]) {
      w.panel('umber', s * z, 8.35, 0.012, 1.3, 1.5, 0.24);
      w.panel('sunlamp', s * z, 8.35, 0.02, 0.1, 1.1);
    }
  }
  // Jade dashes on the lane wall trace the arc of the flight.
  const y = (z: number): number => { // chest height along the pad's parabola (launch 15.3 m/s up, 7.95 m/s along)
    const t = (z + 17.1) / 7.95;
    return 1.1 + 15.3 * t - 9 * t * t;
  };
  for (let i = 0; i < 9; i++) {
    const a = 16 - i, b = a - 0.5;
    if (Math.abs(a - 12.6) < 0.75 || y(-b) > 7.1 || y(-a) > 7.1) continue;
    east.beam('jade', -a, y(-a), -b, y(-b), 0.022, 0.12, 0);
  }
  // Offset screens on the ground: two carved faces each.
  for (const [x, z, w] of [[-1.6, -13.3, 2.8], [1.6, -10, 2.8]] as const) {
    for (const [dz, turn] of [[0, 2], [0.6, 0]] as const) {
      const f = place(g, x, 0, z + dz, turn);
      f.panel('shade', 0, 2.05, 0.01, w - 0.4, 3.3, 0.26);
      if (g.fine) f.panel('stone', 0, 2.05, 0.016, w - 0.7, 3, 0.2);
      for (const y of g.fine ? [1.15, 2.05, 2.95] : [2.05]) f.face('umber', [-0.34, y, 0.024], [0, y - 0.4, 0.024], [0.34, y, 0.024], [0, y + 0.4, 0.024]); // no room mark: this way leads to the hall
    }
  }
  const lintel = place(g, 0, 0, -10, 2);
  course(lintel, 'pale', -3, 0.4, 4.12, 0.36, 0.05);
  course(place(g, -0.4, 0, 0, 1), 'bronze', 10, 16.5, 4.12, 0.34, 0.05);
  lantern(g, -1.7, 4.1, -11.4);
  for (const s of signs) lantern(g, s * 4.5, 4.1, -6.1);
}

const rotorBlade = (f: Frame): void => {
  const rows = [[0.7, 0.42, 0.34], [2.2, 0.62, 0.26], [4.1, 0.52, 0.16], [5.75, 0.3, 0.07]] as const; // radius, half chord, half pitch
  for (let i = 0; i + 1 < rows.length; i++) {
    const [r0, c0, h0] = rows[i]!, [r1, c1, h1] = rows[i + 1]!;
    f.face('rotorLight', [-c0, -h0, r0], [-c1, -h1, r1], [-c1 * 0.2, -h1 * 0.7, r1], [-c0 * 0.2, -h0 * 0.7, r0]);
    f.face('rotor', [-c0 * 0.2, -h0 * 0.7, r0], [-c1 * 0.2, -h1 * 0.7, r1], [c1, h1, r1], [c0, h0, r0]);
    f.face('rotorEdge', [-c0, -h0, r0], [-c0 - 0.03, -h0 + 0.12, r0], [-c1 - 0.03, -h1 + 0.12, r1], [-c1, -h1, r1]);
    f.face('rotor', [c0, h0 + 0.01, r0], [c1, h1 + 0.01, r1], [-c1, -h1 + 0.01, r1], [-c0, -h0 + 0.01, r0]);
  }
};

/** Central hall, both halves at once: |x|, |z| < 7.5, 16 m high, with the great rotor under the roof eye. */
export function hall(g: Frame): void {
  // Rotor (13.05..14.55 is reserved for it, see SPIN_GLSL) and its fixed bearing.
  const wheel = place(g, 0, 13.8, 0);
  for (let i = 0; i < 6; i++) {
    const a = radial(wheel, (i * Math.PI) / 3);
    rotorBlade(a);
    // Jade tips draw the circle the blades run in.
    a.face('jade', [-0.3, -0.12, 5.75], [-0.3, -0.12, 6], [0.3, 0.06, 6], [0.3, 0.06, 5.75]);
  }
  g.lathe('y', [0, 0, 0], g.fine ? 16 : 12, [[12.95, 0, 'gilt'], [13.0, 0.34, 'bronze'], [13.3, 0.72, 'gilt'], [13.42, 0.86, 'verdigris'], [14.6, 0.86, 'gilt'], [14.75, 1.05, 'bronze'], [15.1, 1.05, 'gunmetal'], [15.9, 0.82]]);
  for (let i = 0; i < 4; i++) {
    const a = radial(g, (i * Math.PI) / 2);
    a.box('gunmetal', 0, 15.55, 4.1, 0.34, 0.5, 6.4, true);
    a.beam('bronze', -4.9, 16.2, 4.9, 16.2, 4.95, 0.34, 0.16);
    const d = radial(g, (i * Math.PI) / 2 + Math.PI / 4);
    // Squinch ribs from the corners to the eye.
    d.plate('stone', [[-0.3, 12.2], [0.3, 12.2], [0.3, 15.9], [-0.3, 15.9]], 9.3, 9.42);
    d.face('pale', [-0.26, 12.3, 10.3], [0.26, 12.3, 10.3], [0.26, 15.95, 7.2], [-0.26, 15.95, 7.2]);
  }

  for (let k = 0; k < 4; k++) {
    // k 0: north wall (stub 6 m wide, 10.5 high), 1: west, 2: south, 3: east (12 high). +X runs right to left of the hall.
    const w = radial(g, (k * Math.PI) / 2 + Math.PI, -7.5);
    const top = k % 2 ? 12 : 10.5;
    for (const s of signs) {
      pier(w, s * 6.95, 0, 12.1, 0.9);
      pier(w, s * 3.42, 0, top - 0.1, 0.62);
      course(w, 'shade', s > 0 ? 3.75 : -6.5, s > 0 ? 6.5 : -3.75, 7.6, 0.26, 0.09);
      w.panel('umber', s * 5.2, 10, 0.012, 1.7, 3.3, 0.3);
      for (const q of signs) jamb(w, 'pale', s * 5.2 + q * 0.95, 8.2, 11.8, 0.2, 0.1);
      w.panel('sunlamp', s * 5.2, 10, 0.02, 0.14, 2.6);
      for (const q of signs) w.beam('gunmetal', s * 5.2 + q * 0.42, 8.5, s * 5.2 + q * 0.42, 11.5, 0.03, 0.09, 0);
    }
    course(w, 'pale', -7.5, 7.5, 12.1, 0.4, 0.3);
    course(w, 'pale', -7.5, 7.5, 15.5, 0.5, 0.36);
    if (k % 2 === 0) block(w, 'pale', 0, 10.42, 10.9, 6.4, 0.14);
    // Wind frieze: swept lines from the centre, one bronze boss.
    for (const s of signs) for (let i = 0; i < 3; i++) {
      w.beam(i === 1 ? 'bronze' : 'pale', s * 1.1, 13.3 + i * 0.6, s * (4.4 + i * 0.7), 13.1 + i * 0.75, 0.03, 0.2, 0);
      if (g.fine) w.beam(i === 1 ? 'bronze' : 'pale', s * (4.4 + i * 0.7), 13.1 + i * 0.75, s * (5.3 + i * 0.6), 13.5 + i * 0.75, 0.03, 0.2, 0);
    }
    w.lathe('z', [0, 13.95, 0], 12, [[0, 0.95, 'pale'], [0.14, 0.95, 'gilt'], [0.14, 0.76, 'gunmetal'], [0.08, 0]]);
    glyph(w, 0, 0, 13.95, 0.09, 1.2, 'gilt');
    // Angled passages: lintel, jambs and the mark of the room at the far end.
    const id = [3, 2, 1, 0][k]!;
    block(w, 'pale', -6.2, 3.4, 3.72, 2.6, 0.12);
    medallion(w, (id + 1) % 4, -6.2, 5.3 + (k % 2 ? 0 : 0.85), 0.55);
  }

  for (const s of signs) coffers(g, -7.4, 7.4, s > 0 ? 4.8 : -7.4, s > 0 ? 7.4 : -4.8, 4.1, 5, 1);

  // Column: turbine shaft with jade windows, brackets under the platform.
  const n = g.fine ? 16 : 10;
  g.lathe('y', [0, 0, 0], n, [
    [0, 1.42, 'pale'], [0.3, 1.42, 'gilt'], [0.4, 1.16, 'gunmetal'], [1.9, 1.08, 'gilt'], [2, 1.18, 'bronze'], [2.3, 1.18, 'gilt'], [2.4, 1.04, 'soot'], [4.2, 1.04, 'gilt'],
    [4.3, 1.18, 'bronze'], [4.6, 1.18, 'gilt'], [4.7, 1.06, 'gunmetal'], [6.8, 1.06, 'gilt'], [6.9, 1.24, 'verdigris'], [8.1, 1.7, 'gilt'], [8.2, 1.7],
  ]);
  for (let i = 0; i < 8; i++) {
    const a = radial(g, (i * Math.PI) / 4);
    a.panel('jade', 0, 3.3, 1.05, 0.17, 1.5);
    a.panel('bronze', 0.4, 3.3, 1.05, 0.1, 1.7);
    block(a, 'bronze', 0, 4.75, 6.75, 0.1, 0.12, 1.02);
    if (i % 2) { // diagonal struts carry the corners of the platform
      const p: Point[] = [[-0.12, 6.6, 1.1], [0.12, 6.6, 1.1], [0.12, 8.45, 3.6], [-0.12, 8.45, 3.6]];
      a.face('bronze', ...p);
      for (const s of signs) {
        const q: Point[] = [[s * 0.12, 6.6, 1.1], [s * 0.12, 7.2, 1.1], [s * 0.12, 8.5, 3], [s * 0.12, 8.5, 3.6]];
        a.face('gunmetal', ...(s > 0 ? q.reverse() : q));
      }
    }
  }
  for (let i = 0; i < 4; i++) { // platform rim
    const a = radial(g, (i * Math.PI) / 2, 2.85);
    course(a, 'gilt', -2.85, 2.85, 8.84, 0.12, 0.02);
    course(a, 'bronze', -2.85, 2.85, 8.52, 0.2, 0.012);
    for (const s of signs) glyph(a, 0, s * 1.9, 8.74, 0.055, 0.2, 'gilt');
  }

  // Floor: a wind rose; its long points show the angled passages to the rooms.
  const rose = place(g, 0, 0, 0);
  ring(rose, 0.007, 3.05, 0.2, 'bronze', g.fine ? 32 : 20);
  ring(rose, 0.007, 5.5, 0.12, 'bronze', g.fine ? 32 : 20);
  for (let i = 0; i < 8; i++) {
    const a = radial(g, (i * Math.PI) / 4), long = i % 2 === 1;
    const r = long ? 5.3 : 2.8, m = long ? 0.62 : 0.5;
    a.face(long ? 'paveLight' : 'pave', [-m, 0.009, 1.75], [0, 0.009, 1.45], [0, 0.009, r]);
    a.face(long ? 'pave' : 'paveLight', [0, 0.009, 1.45], [m, 0.009, 1.75], [0, 0.009, r]);
  }
  for (const [i, id] of [1, 0, 3, 2].entries()) {
    const a = horizontal(radial(g, (i * Math.PI) / 2 + Math.PI / 4), 0);
    glyph(a, id, 0, -6.15, 0.012, 0.95, 'bronze');
  }
  // Top deck: compass around the mega.
  const deck = place(g, 0, 9, 0);
  ring(deck, 0.008, 1.15, 0.16, 'gilt', g.fine ? 24 : 16);
  for (let i = 0; i < 4; i++) arrow(horizontal(radial(deck, (i * Math.PI) / 2), 0), 0, 2.65, 0.4, 'bronze', 0.011, 0.14);
}

/** Bronze lattice on the wind screen in the hall gallery: x -3..-0.4, y 4.5..7.1, z -5..-4.7. */
export function windScreen(g: Frame): void {
  for (const [z, turn] of [[-4.7, 0], [-5, 2]] as const) {
    const f = place(g, -1.7, 4.5, z, turn);
    f.panel('gunmetal', 0, 1.3, 0.01, 2.4, 2.4, 0.2);
    for (let i = 0; i < 5; i++) f.beam('gilt', -1, 0.3 + i * 0.44, 1, 0.55 + i * 0.44, 0.03, 0.12, 0);
    for (const s of signs) f.box('verdigris', s * 1.2, 1.3, 0.04, 0.16, 2.56, 0.08, false);
    glyph(f, 0, 0, 1.4, 0.062, 1.1, 'jadeDim');
  }
}
