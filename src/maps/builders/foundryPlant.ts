// The production line is staged above the catwalk. Flush doors below
// the armor canopies preserve the full width of the two pickup bays.
import { Frame, type Finish, type Point } from './steelwork';

const signs = [-1, 1];
export function furnace(f: Frame): void {
  // A half vessel disappears into the wall. The existing solid canopy
  // is the sill of the refractory jacket. Two bands bind the taper.
  const n = f.fine ? 16 : 10;
  f.lathe(
    'y',
    [0, 0, 0],
    n,
    [
      [7.095, 0, 'carbon'],
      [7.095, 3.8, 'iron'],
      [7.45, 3.8, 'steel'],
      [7.6, 3.6, 'oxide'],
      [8.1, 3.5, 'heat'],
      [8.17, 3.49, 'cast'],
      [9.9, 3.08, 'carbon'],
      [10.2, 3.02, 'iron'],
      [11.65, 2.4, 'carbon'],
      [12, 2.4],
    ],
    true,
  );
  for (const [y, r] of [
    [7.56, 3.92],
    [9.94, 3.36],
    [11.58, 2.68],
  ]) {
    f.lathe(
      'y',
      [0, 0, 0],
      n,
      [
        [y - 0.18, r - 0.42, 'iron'],
        [y - 0.13, r, 'steel'],
        [y + 0.12, r, 'edge'],
        [y + 0.2, r - 0.43],
      ],
      true,
    );
  }
  for (let i = 1; i < n; i++) {
    const a = (i * Math.PI) / n,
      u = Math.cos(a),
      v = Math.sin(a);
    // Inclined ports in the heat shield, flanked by staggered cooling ribs.
    const rib = (m: Finish, width: number, r: number, y: number, t: number, h: number) => {
      const p = (k: number, j: number, w: number): Point => [k * u + w * v, j, k * v - w * u];
      f.face(m, p(r, y, -width), p(r, y, width), p(t, h, width), p(t, h, -width));
    };
    rib('carbon', 0.22, 3.64, 7.77, 3.18, 9.79);
    rib(i % 2 ? 'fire' : 'heat', i % 2 ? 0.12 : 0.074, 3.59, 8.21, 3.255, 9.58);
    rib('steel', 0.075, 3.08, 10.12, 2.53, 11.44);
    if (f.fine) rib('ember', 0.11, 2.94, 10.47, 2.88, 10.59);
  }
  // Outer lip and a low inspection rail carried on the upper band.
  if (f.fine) {
    f.lathe(
      'y',
      [0, 0, 0],
      n,
      [
        [9.98, 3.35, 'iron'],
        [9.98, 3.74, 'steel'],
        [10.06, 3.74, 'ochre'],
        [10.06, 3.24],
      ],
      true,
    );
    f.lathe(
      'y',
      [0, 0, 0],
      n,
      [
        [10.59, 3.64, 'ochre'],
        [10.59, 3.72, 'ochre'],
        [10.66, 3.72, 'steel'],
        [10.66, 3.64],
      ],
      true,
    );
    for (let i = 0; i <= n; i += 2) {
      const a = (i * Math.PI) / n;
      f.box('steel', 3.68 * Math.cos(a), 10.32, 3.68 * Math.sin(a), 0.073, 0.64, 0.073);
    }
  }
  // Heat-sealed leaves with clipped shoulders, return frames and lock pins.
  f.panel('carbon', 0, 5.1, 0.012, 8, 3.2);
  for (const s of signs) {
    f.panel('oxide', s * 1.35, 5.06, 0.03, 2.65, 2.94, 0.3);
    f.panel('iron', s * 1.29, 5.04, 0.04, 2.45, 2.72, 0.26);
    for (const y of [4.1, 5.95]) f.box('steel', s * 1.29, y, 0.06, 2.39, 0.17, 0.036, false);
    f.panel('heat', s * 0.045, 5.07, 0.055, 0.045, 2.32);
    f.panel('steel', s * 0.22, 5.1, 0.089, 0.29, 1, 0.09);
    for (const [x, w, m, z] of [
      [2.72, 0.28, 'steel', 0.08],
      [2.94, 0.09, 'fire', 0.09],
      [3.18, 0.33, 'cast', 0.1],
    ] as const) {
      f.box(m, x * s, 4.7, z / 2, w, 2.4, z, false);
      f.beam(m, x * s, 5.82, (x - 0.83) * s, 6.65, z / 2, w, z);
    }
    for (const y of [4.15, 5.7]) {
      f.box('iron', s * 3.48, y, 0.07, 1.05, 0.42, 0.12, false);
      f.lathe('z', [s * 3.48, y, 0], 8, [
        [0.13, 0.19, 'steel'],
        [0.17, 0.17, 'carbon'],
        [0.17, 0],
      ]);
    }
    f.box('ochre', s * 3.68, 4.95, 0.088, 0.32, 1.02, 0.12);
    f.box('edge', s * 3.68, 5.48, 0.103, 0.16, 0.35, 0.085);
    f.box('iron', s * 4.58, 9.3, 0.49, 1.22, 5.4, 0.98, false);
    f.pipe('oxide', 'y', [s * 4.54, 9.35, 1.21], 0.44, 5.3, 10);
    f.pipe('steel', 'y', [s * 5.45, 9.55, 0.54], 0.23, 4.9);
    for (const y of [7.04, 8.68, 11.15]) {
      f.pipe('steel', 'y', [s * 4.54, y, 1.21], 0.5, 0.21, 10);
      f.box('cast', s * 5.29, y, 0.43, 0.89, 0.16, 0.86);
    }
    f.box('iron', s * 5, 6.73, 0.81, 2.46, 0.45, 1.62);
    f.box('stripe', s * 5, 6.75, 1.64, 1.82, 0.26, 0.05);
    f.box('steel', s * 6.95, 9.38, 0.96, 0.87, 5.24, 1.92, false);
    f.pipe('oxide', 'x', [s * 4.74, 9.36, 1.47], 0.39, 4.84, 10);
    for (const x of [3.8, 6.6]) f.pipe('iron', 'x', [x * s, 9.36, 1.47], 0.46, 0.22, 10);
  }
  f.box('iron', 0, 6.91, 2.84, 8.1, 0.47, 0.13);
  f.box('oxide', 0, 6.91, 2.93, 6.9, 0.32, 0.068);
  for (let i = -3; i <= 3; i++) f.panel('fire', i * 0.94, 6.91, 2.97, 0.65, 0.089);
  f.box('steel', 0, 11.78, 2.56, 14.4, 0.44, 0.45);
}

function fan(f: Frame, x: number, y: number): void {
  const centre: Point = [x, y, 0];
  const n = f.fine ? 16 : 12;
  f.lathe('z', centre, n, [
    [0.02, 2.42, 'cast'],
    [0.48, 2.42, 'edge'],
    [0.62, 2.31, 'iron'],
    [0.62, 2.14, 'steel'],
    [0.65, 2.08, 'carbon'],
    [0.07, 1.95, 'carbon'],
    [0.07, 0],
  ]);
  f.lathe('z', centre, n, [
    [0.095, 1.96, 'signal'],
    [0.095, 1.88],
  ]);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const p = (r: number, angle: number, z: number): Point => [x + r * Math.cos(a + angle), y + r * Math.sin(a + angle), z];
    // Two facets give each swept blade a pitched leading edge.
    f.face('steel', p(0.4, 0, 0.23), p(1.91, 0.21, 0.25), p(1.91, 0.62, 0.33), p(0.4, 0.64, 0.31));
    f.face('edge', p(0.4, 0.64, 0.31), p(1.91, 0.62, 0.33), p(1.85, 0.71, 0.26), p(0.4, 0.72, 0.25));
    if (i % 2 === 0) {
      const tip = p(2.2, 0.39, 0);
      f.beam('iron', x, y, tip[0], tip[1], 0.52, 0.12, 0.13);
    }
    if (f.fine) f.panel('edge', x + 2.18 * Math.cos(a), y + 2.18 * Math.sin(a), 0.66, 0.11, 0.11);
  }
  f.lathe('z', centre, 12, [
    [0.11, 0.55, 'iron'],
    [0.61, 0.55, 'ochre'],
    [0.7, 0.43, 'steel'],
    [0.7, 0.27, 'carbon'],
    [0.75, 0.23, 'iron'],
    [0.75, 0],
  ]);
}

export function exhaust(f: Frame): void {
  for (const s of signs) {
    const x = s * 5.95;
    f.box('iron', x, 9.45, 0.022, 4.48, 5.1, 0.044, false);
    for (const y of [10.86, 11.58]) f.box('steel', x, y, 0.22, 4.65, 0.19, 0.44);
    fan(f, x, 8.38);
    f.box('iron', s * 3.16, 8.74, 0.44, 0.65, 3.28, 0.88);
    f.beam('cast', s * 3.16, 10.24, s * 1.72, 11.88, 0.44, 0.65, 0.88);
    for (let i = 0; i < 5; i++) f.box('steel', s * 2.08, 7.45 + i * 0.49, 0.21, 1.25, 0.14, 0.42);
    f.panel('signal', s * 2.08, 7.19, 0.1, 1, 0.08);
    f.panel('cast', s * 2.3, 5.05, 0.05, 2.72, 2.68, 0.26);
    for (let i = 0; i < 5; i++) f.panel('carbon', s * 2.3, 4.63 + i * 0.23, 0.065, 1.94, 0.125);
    f.box('steel', s * 2.4, 6.88, 2.84, 3.16, 0.32, 0.12);
  }
  f.box('carbon', 0, 9.12, 0.24, 2.6, 4.03, 0.48, false);
  f.number('02', 0, 9.05, 0.49, 1.42);
  f.box('signal', 0, 6.89, 2.86, 1.58, 0.11, 0.15);
}

export function cooling(f: Frame): void {
  // Paired plenums cross-feed four pressure accumulators over the walkway.
  for (const y of [7.2, 10.86]) {
    f.pipe('cold', 'x', [0, y, 0.6], 0.35, 26, 10);
    for (const x of [-13, -8, 0, 8, 13]) f.pipe('steel', 'x', [x, y, 0.6], 0.42, 0.19);
  }
  for (const s of signs) {
    f.box('iron', s * 13, 9.22, 0.6, 1.1, 5.56, 1.2, false);
    for (const x of [3.52 * s, 6.17 * s]) {
      f.lathe('y', [x, 0, 0.91], f.fine ? 12 : 8, [
        [6.68, 0.62, 'iron'],
        [7.37, 0.77, 'steel'],
        [7.7, 1.09, 'cold'],
        [10.08, 1.09, 'steel'],
        [10.47, 0.84, 'iron'],
        [10.67, 0.43, 'steel'],
        [11.18, 0.43, 'iron'],
        [11.18, 0],
      ]);
      f.box('iron', x, 6.54, 0.94, 2.36, 0.3, 1.88);
      for (const y of [7.83, 9.94]) f.pipe('iron', 'y', [x, y, 0.91], 1.145, 0.19, f.fine ? 12 : 8);
      f.box('iron', x, 8.9, 2, 0.41, 1.74, 0.14);
      f.panel('signal', x, 9.17, 2.08, 0.12, 0.94);
      f.lathe('z', [x, 7.18, 0], 8, [
        [1.42, 0.17, 'steel'],
        [1.99, 0.17, 'iron'],
        [1.99, 0],
      ]);
      f.lathe('z', [x, 7.18, 0], 8, [
        [1.88, 0.36, 'oxide'],
        [2, 0.36, 'ochre'],
        [2, 0.27, 'iron'],
        [1.88, 0.27],
      ]);
      f.box('oxide', x, 7.18, 1.94, 0.64, 0.082, 0.076);
      if (f.fine) f.box('oxide', x, 7.18, 1.94, 0.085, 0.62, 0.086);
    }
    for (const x of f.fine ? [8.3, 8.87, 11.13, 11.7] : [8.87, 11.13]) {
      f.pipe('steel', 'y', [x * s, 9.03, 0.66], 0.14, 3.68);
      for (const y of [7.8, 10.15]) f.pipe('iron', 'y', [x * s, y, 0.66], 0.19, 0.14);
    }
    f.box('iron', s * 10, 8.97, 0.56, 1.47, 3.32, 1.12, false);
    for (let i = 0; i < 9; i++) f.box('cold', s * 10, 7.62 + i * 0.33, 1.19, 1.3, 0.145, 0.19);
  }
  f.box('carbon', 0, 8.84, 0.39, 4.28, 4.22, 0.78, false);
  for (let i = 0; i < 10; i++) f.beam('steel', -1.83, 7.24 + i * 0.35, 1.83, 7.24 + i * 0.35, 0.9, 0.15, 0.34);
  station(f, '03', 'signal');
}

function station(f: Frame, id: string, light: Finish): void {
  f.panel('iron', -10, 5.04, 0.027, 3.5, 3.05, 0.29);
  f.panel('cast', -10, 5.04, 0.045, 3.13, 2.75, 0.23);
  f.number(id, -10, 5.23, 0.054, 0.92);
  for (const s of signs) f.box(light, -10 + s * 1.31, 5.14, 0.069, 0.09, 1.85, 0.061);
  f.box('iron', -10, 6.62, 0.57, 3.85, 0.28, 1.14);
  f.box(light, -10, 6.46, 0.86, 2.98, 0.06, 0.27);
}

export function cargo(f: Frame): void {
  f.box('carbon', 0, 7.18, 0.014, 15.1, 7.36, 0.028, false);
  for (let i = 0; i < 9; i++) {
    const y = 3.92 + i * 0.79;
    f.box(i % 2 ? 'cast' : 'steel', 0, y, 0.051, 13.4, 0.705, 0.083, false);
    f.panel('iron', 0, y - 0.22, 0.098, 13.28, 0.057);
  }
  for (const s of signs) {
    f.box('iron', 7.03 * s, 7.18, 0.09, 0.85, 7.36, 0.18, false);
    f.box('ochre', 7.04 * s, 7.18, 0.17, 0.36, 7.36, 0.06);
    for (const y of [4.22, 6.44, 9.78]) {
      f.box('carbon', s * 6.87, y, 0.113, 1.62, 0.61, 0.19);
      f.panel('stripe', s * 6.87, y, 0.215, 1.39, 0.36);
    }
    f.box('iron', s * 0.49, 7.04, 0.109, 0.88, 7, 0.082);
    f.box('oxide', s * 0.51, 7.04, 0.155, 0.42, 7, 0.054);
    f.box('iron', s * 3.54, 7.46, 0.34, 6.12, 0.66, 0.68);
    f.pipe('edge', 'x', [s * 3.52, 7.48, 0.79], 0.14, 5.96);
    f.lathe('x', [s * 4.74, 7.48, 0.79], 8, [
      [-1.57, 0, 'iron'],
      [-1.57, 0.26, 'ochre'],
      [1.57, 0.26, 'iron'],
      [1.57, 0],
    ]);
    f.box('iron', s * 6.48, 7.48, 0.56, 0.45, 0.75, 1.12);
    f.panel('heat', s * 6.04, 5.68, 0.11, 0.51, 0.14);
    f.box('iron', s * 7, 11.45, 0.6, 1.35, 1.1, 1.2, false);
  }
  f.lathe('z', [0, 7.46, 0], 8, [
    [0.18, 1.12, 'iron'],
    [0.92, 1.12, 'ochre'],
    [1.06, 0.96, 'carbon'],
    [1.06, 0.66, 'steel'],
    [1.16, 0.54, 'iron'],
    [1.16, 0],
  ]);
  f.box('stripe', 0, 7.46, 1.17, 0.82, 0.29, 0.04);
  f.box('iron', 0, 10.89, 0.57, 16.58, 0.68, 1.14);
  f.box('ochre', 0, 10.88, 1.15, 12.86, 0.27, 0.08);
  f.number('04', -3.68, 9.1, 0.123, 1.88);
  f.number('128', 3.96, 9.12, 0.123, 0.9);
  station(f, '04', 'fire');
}
