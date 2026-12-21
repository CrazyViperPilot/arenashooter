import type { MapDef } from '../MapDef';
import { Frame, horizontal, radial, type Face, type Finish } from './steelwork';
import { band, chevron, lip, origin, sides, signs, tooth } from './spireParts';
import { station } from './spireStations';
import { forge } from './spireForge';

// A narrow strip of the original grating is visible between the treads.
function bridge(f: Frame) {
  const deck = horizontal(f, 0);
  for (const s of signs) {
    const a = radial(f, (s * Math.PI) / 2, 1.6);
    a.box('steel', 0, -0.93, -0.21, 6, 0.27, 0.42);
    a.panel('edge', 0, -0.153, 0.009, 6, 0.19);
    a.panel('edge', 0, -0.753, 0.009, 6, 0.084);
    deck.panel('nickel', s * 1.49, 0, 0.009, 0.205, 6);
    deck.panel('carbon', s * 1.32, 0, 0.011, 0.11, 6);
    for (let i = 0; i < 6; i++) {
      const t = i - 2.5;
      deck.panel(i % 2 ? 'steel' : 'edge', s * 0.72, t, 0.009, 1.06, 0.964, 0.095);
      deck.panel('chalk', s * 1.49, t, 0.015, 0.089, 0.43);
      a.panel('chalk', t, -0.15, 0.015, 0.43, 0.083);
      const d = i % 2 ? 0.23 : -0.23;
      a.beam('steel', t - 0.48, -0.49 + d, t + 0.48, -0.49 - d, 0.007, 0.1, 0.024);
      if (f.fine) {
        deck.panel('iron', s * 1.09, t, 0.014, 0.09, 0.53);
        for (const k of signs) deck.panel('carbon', s * 0.35, t + k * 0.33, 0.014, 0.076, 0.076);
      }
    }
  }
}

// Four stencils in a common one-metre square. The same geometry is
// printed on the ramp, the field generator and the upright cover plates.
function stencil(f: Frame, id: number, y: number, z: number, size: number, m: Finish = 'chalk') {
  if (id === 2) {
    for (const s of signs) f.beam(m, -size * 0.38, y - s * size * 0.4, size * 0.38, y + s * size * 0.4, z, 0.19 * size, 0);
    return;
  }
  const n = [3, 4, 0, 6][id];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n,
      b = (2 * Math.PI * (i + 1)) / n,
      r = size * 0.52;
    f.beam(m, r * Math.sin(a), y + r * Math.cos(a), r * Math.sin(b), y + r * Math.cos(b), z, 0.15 * size, 0);
  }
}

function generator(f: Frame, id: number) {
  const n = f.fine ? 16 : 12;
  f.lathe('y', origin, n, [
    [-9.76, 0, 'arc'],
    [-9.57, 0.82, 'iron'],
    [-8.23, 1.33, 'edge'],
    [-7.87, 1.57, 'slate'],
    [-6.53, 1.74, 'steel'],
    [-5.92, 2.56, 'iron'],
    [-2, 2.71],
  ]);
  for (let i = 0; i < 3; i++) {
    const r = 2.98 + i * 0.31;
    f.lathe('y', [0, -5.88 + 1.04 * i, 0], n, [
      [-0.38, 1.91, 'slate'],
      [-0.21, r, 'edge'],
      [-0.05, r, 'iris'],
      [0.11, r, 'steel'],
      [0.29, 2.1],
    ]);
  }
  for (let j = 0; j < 12; j++) {
    const a = radial(f, (j * Math.PI) / 6);
    tooth(a, 1.04, [
      [-9.25, 0.09, 1.34, 'edge'],
      [-7.26, 0.26, 2.37, 'slate'],
      [-6.37, 0.26, 2.58, 'nickel'],
      [-5.87, 0.23, 2.55, 'iron'],
    ]);
    if (j % 3 === 0) a.panel('arc', 0, -6.84, 2.59, 0.094, 0.62);
  }
  sides(f, 14, 14, (a, w, i) => {
    const worldSide = (i + f.turn) % 4;
    const joinsBridge =
      worldSide === 0
        ? f.origin[2] < 0
        : worldSide === 1
          ? f.origin[0] < 0
          : worldSide === 2
            ? f.origin[2] > 0
            : f.origin[0] > 0;
    lip(a, w, joinsBridge ? 3.2 : 0);
    a.panel('slate', 0, -1.07, 0.011, 13.87, 1.65, 0.24);
    for (const s of signs) {
      a.panel('steel', s * 3.86, -1.09, 0.017, 4.24, 1.48, 0.21);
      a.panel('iron', s * 3.86, -1.09, 0.022, 3.03, 1.08, 0.13);
      if (f.fine) for (let j = 0; j < 10; j++) a.panel('slate', s * (2.61 + 0.27 * j), -1.11, 0.029, 0.14, 0.86);
      a.beam('slate', s * 5.96, -2.1, s * 2.56, -5.1, -3.72, 0.66, 0.79);
      a.beam('edge', s * 5.96, -2.1, s * 2.56, -5.1, -3.29, 0.14, 0.09);
      a.box('iron', s * 5.54, -2.19, -3.71, 1.53, 0.38, 1.42);
      a.panel('nickel', s * 6.49, -1.01, 0.022, 0.63, 1.72, 0.12);
    }
    if (!joinsBridge) stencil(a, id, -1.08, 0.02, 1.18);
    a.plate(
      'steel',
      [
        [-0.6, -4.77],
        [0.6, -4.77],
        [1.68, -2],
        [-1.68, -2],
      ],
      -2.83,
      -1.82,
      true,
    );
    a.panel('carbon', 0, -3.16, -1.806, 1.88, 1.86, 0.32);
    stencil(a, id, -3.16, -1.79, 1.2);
  });
  // Flush docking plates at each bridge entry.
  for (const i of [f.origin[0] > 0 ? 3 : 1, f.origin[2] > 0 ? 2 : 0]) {
    const top = horizontal(radial(f, (i * Math.PI) / 2, 7), 0);
    for (const s of signs) {
      top.panel('iron', s * 1.39, 0.74, 0.005, 0.39, 1.46, 0.07);
      top.panel('edge', s * 1.39, 0.71, 0.009, 0.23, 1.29);
      if (f.fine) for (let k = 0; k < 4; k++) top.panel('slate', s * 1.39, 0.39 + k * 0.22, 0.013, 0.16, 0.08);
    }
  }
  // Colliding pillar, with the original 12 facets and four marked sides.
  for (const y of [0.19, 2.73, 3.09]) f.pipe('edge', 'y', [0, y, 0], 1.018, 0.18, 12);
  f.pipe('iris', 'y', [0, 2.91, 0], 1.009, 0.089, 12);
  for (let i = 0; i < 12; i++) {
    const a = radial(f, ((i + 0.5) * Math.PI) / 6);
    a.panel(i % 3 ? 'slate' : 'steel', 0, 1.46, 0.972, 0.47, 2.25, 0.083);
    if (i % 3 === 0) {
      a.panel('iron', 0, 1.47, 0.979, 0.38, 1.57, 0.074);
      a.panel('iris', 0, 1.92, 0.984, 0.068, 0.52);
    }
  }
  // Segmented collar at the foot of the generator, clipped inside
  // the cover footprint above the paint plane.
  band(f, 0.007, 1.76, 0.79, 'iron', 12);
  band(f, 0.012, 1.69, 0.52, 'slate', 12, 0.033);
  band(f, 0.016, 1.62, 0.08, 'edge', 12, 0.16);
  if (f.fine) band(f, 0.018, 1.34, 0.12, 'nickel', 24, 0.34);
  band(f, 3.206, 0.93, 0.16, 'edge', 12);
  stencil(horizontal(f, 3.2), id, 0, 0.009, 1.01);
}

function cover(f: Frame, id: number) {
  for (const s of signs) {
    const a = radial(f, s === 1 ? 0 : Math.PI, 0.279);
    a.panel('slate', 0, 1.09, 0.006, 3.42, 2.08, 0.18);
    a.panel('steel', 0, 1.17, 0.011, 2.91, 1.63, 0.21);
    a.panel('iron', 0, 1.21, 0.015, 1.39, 1.39, 0.18);
    stencil(a, id, 1.21, 0.021, 0.91);
    for (const k of signs) {
      // Full-depth end returns keep grazing views blocked right up
      // to the original edge. No plate protrudes over the ammo socket.
      a.box('iron', k * 1.71, 1.1, 0.0105, 0.08, 2.2, 0.021, false);
      a.panel('nickel', k * 1.57, 1.08, 0.015, 0.16, 1.82);
      if (f.fine) for (let j = 0; j < 5; j++) a.panel('slate', k * 1.08, 0.64 + j * 0.105, 0.018, 0.44, 0.049);
    }
  }
  horizontal(f, 2.2).panel('edge', 0, 0, 0.009, 3.41, 0.55, 0.073);
}

function incline(f: Frame, id: number) {
  // Local +Y along the slope toward the tower, +Z above the walking plane.
  const deck = horizontal(f, 0);
  const a = new Frame(
    (m, t, p) =>
      deck.emit(
        m,
        t,
        p.map(([x, y, z]) => [x, y, z + 0.5 * y]),
      ),
    origin,
    0,
    f.fine,
  );
  for (const s of signs) {
    a.panel('iron', s * 1.26, 3, 0.006, 0.45, 5.97);
    a.panel('brass', s * 1.26, 3, 0.012, 0.22, 5.91);
    if (f.fine) for (let j = 0; j < 10; j++) a.panel('nickel', s * 1.26, 0.3 + j * 0.6, 0.017, 0.22, 0.085);
    const side = radial(f, (s * Math.PI) / 2, 1.5);
    side.beam('edge', s * 0.49, 0.118, s * 5.91, 2.828, 0.006, 0.142, 0.014);
    side.beam('slate', s * 1.12, 0.15, s * 5.83, 0.15, 0.006, 0.22, 0.015);
    for (let j = 0; j < 3; j++) {
      const u = 2.41 + j * 1.32;
      side.beam('slate', s * (u - 0.46), 0.24, s * u, u / 2 - 0.29, 0.008, 0.215, 0.016);
    }
  }
  a.panel('slate', 0, 2.89, 0.007, 1.78, 2.03, 0.31);
  stencil(a, id, 2.89, 0.015, 1.25);
  for (const y of [0.72, 1.28, 4.6, 5.16]) chevron(a, 0, y, 0.74, 'gold', 0.016);
}

function mid(f: Frame, id: number, sx: number, sz: number) {
  sides(f, 6, 8.5, (a, w, i) => {
    if (i !== (sx === 1 ? 1 : 3)) lip(a, w);
    a.panel('steel', 0, -0.57, 0.009, w - 0.17, 0.71, 0.11);
    a.panel('iron', 0, -0.56, 0.015, w * 0.63, 0.44, 0.064);
    for (const s of signs) a.panel('gold', s * (w / 2 - 0.51), -0.53, 0.014, 0.31, 0.32);
    if (f.fine) for (let j = -4; j <= 4; j++) a.panel('slate', 0.26 * j, -0.56, 0.021, 0.138, 0.34);
  });
  // Keep the solid visual web under the deck. Its offset is important
  // for low sightlines between opposite islands (5..8.5 by 7..12.5).
  const web = new Frame(f.emit, f.at(sx * 0.25, 0, 0), 0, f.fine);
  web.box('iron', 0, -2.25, 0, 3.5, 2.5, 5.5);
  sides(web, 3.5, 5.5, (a, w) => {
    a.panel('steel', 0, -2.25, 0.006, w - 0.18, 2.37, 0.31);
    a.panel('carbon', 0, -2.23, 0.011, 1.77, 1.77, 0.22);
    stencil(a, id, -2.23, 0.016, 1.08);
    for (const s of signs) {
      a.panel('edge', s * (w / 2 - 0.39), -2.25, 0.012, 0.15, 1.89);
      if (w > 4 && f.fine) for (let j = 0; j < 7; j++) a.panel('iron', s * 1.52, -2.94 + j * 0.23, 0.014, 0.84, 0.12);
    }
  });
  web.lathe('y', origin, 12, [
    [-5.9, 0, 'iron'],
    [-5.61, 0.58, 'iris'],
    [-5.48, 0.58, 'steel'],
    [-3.5, 1.32],
  ]);
  for (let i = 0; i < 4; i++) {
    const a = radial(web, (i * Math.PI) / 2);
    tooth(a, 0.55, [
      [-5.18, 0.27, 0.92, 'edge'],
      [-4.59, 0.52, 1.34, 'slate'],
      [-3.5, 0.77, 1.61, 'iron'],
    ]);
  }
  const top = horizontal(f, 0);
  // The ramp meets the platform at (9.5,12.5) in the SE quadrant.
  // Leave the armour socket at (6.5,11.5) clear on the inside turn.
  const path = new Frame(f.emit, f.at(sx * 1.83, 0, sz * 2.72), 0, f.fine);
  const direction = horizontal(radial(path, Math.atan2(sx * 2.33, sz * 3.97)), 0);
  for (const t of [0.17, 0.84, 1.51, 2.18, 2.85]) chevron(direction, 0, t, 0.45, 'gold', 0.014);
  for (const s of signs) {
    top.panel('iron', s * 1.68, sz * 3.64, 0.008, 1.56, 0.41, 0.072);
    top.panel('steel', s * 1.68, sz * 3.64, 0.012, 1.45, 0.26);
  }
  top.panel('edge', sx * 2.87, -sz * 1.4, 0.009, 0.18, 5.39);
}

export function spireDetails(map: MapDef, emit: Face, fine: boolean) {
  forge(new Frame(emit, origin, 0, fine));
  const quadrants = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ];
  for (const [i, [sx, sz]] of quadrants.entries()) {
    const frame = (x: number, y: number, z: number, turn = 0) => new Frame(emit, [x * sx, y, z * sz], turn, fine);
    generator(frame(16.5, 0, 16.5), i);
    cover(frame(19.8, 0, 19.25, 1), i);
    cover(frame(14.75, 0, 20), i);
    bridge(frame(6.5, 0, 16.5, 1));
    bridge(frame(16.5, 0, 6.5));
    incline(frame(15.5, 0, 12.5, sx === 1 ? 1 : 3), i);
    mid(frame(6.5, 3, 9.75), i, sx, sz);
    const axis = new Frame(emit, origin, i, fine);
    station(new Frame(emit, axis.at(0, 0, 16.5), i, fine), i);
  }
  for (const pad of map.jumpPads) {
    const f = new Frame(emit, [...pad.pos], 0, fine);
    if (pad.radius > 1) {
      band(f, 0.005, 1.72, 0.58, 'iron', 16);
      band(f, 0.011, 1.64, 0.31, 'edge', 16, 0.044);
      band(f, 0.015, 1.53, 0.11, 'brass', 16, 0.21);
    }
    band(f, 0.016, pad.radius, 0.27, 'iron', 24);
    band(f, 0.021, pad.radius - 0.025, 0.13, 'gold', 24, 0.075);
  }
}
