import { Frame, type Finish, type Point } from './steelwork';

const origin: Point = [0, 0, 0];
const signs = [-1, 1];

// Keep the fabrication tools in local metres for inclined and radial parts.
// +Z points away from the core, +X follows its circumference.
export function radial(f: Frame, angle: number, radius = 0): Frame {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  return new Frame(
    (m, t, p) =>
      f.emit(
        m,
        t,
        p.map(([x, y, z]) => f.at(x * c + (z + radius) * s, y, (z + radius) * c - x * s)),
      ),
    origin,
    0,
    f.fine,
  );
}

// Local +Z is the face normal. The same cut plates can face up or down.
export function horizontal(f: Frame, height: number, down = false): Frame {
  const k = down ? -1 : 1;
  return new Frame(
    (m, t, p) =>
      f.emit(
        m,
        t,
        p.map(([x, y, z]) => f.at(x, height + k * z, -k * y)),
      ),
    origin,
    0,
    f.fine,
  );
}

// An eight-pole magnetic cage. The angled contact shoes broaden at the
// conductors and narrow at the shoulders of each ceramic field window.
function magnet(f: Frame) {
  f.box('carbon', 0, 3, 4.27, 1.76, 6.6, 0.17, false);
  f.panel('cobalt', 0, 3, 4.36, 1.14, 5.67, 0.29);
  f.panel('blue', 0, 3, 4.367, 0.58, 4.82, 0.23);
  f.panel('cyan', 0, 3, 4.375, 0.4, 4.66, 0.16);
  f.panel('plasma', 0, 3, 4.383, 0.21, 4.6, 0.09);
  for (const s of signs) {
    const x = s * 0.55;
    f.box('iron', x, 3, 4.37, 0.49, 4.61, 0.09);
    f.box('ceramic', x, 3, 4.416, 0.36, 4.49, 0.06);
    f.panel('cyan', s * 0.77, 3, 4.419, 0.036, 3.8);
    if (f.fine) {
      f.panel('white', s * 0.135, 3, 4.385, 0.026, 4.29);
      for (const y of [1.32, 4.68]) {
        f.panel('iron', x, y, 4.456, 0.36, 0.052);
        f.panel('titanium', x, y + 0.086, 4.456, 0.26, 0.055);
        f.box('steel', s * 0.29, y, 4.398, 0.135, 0.14, 0.055);
      }
    }
    const shoulder: [number, number][] = [
      [0.38, 5.25],
      [0.8, 5.25],
      [0.93, 5.69],
      [0.61, 6.17],
      [0.05, 6.17],
      [0.05, 5.71],
    ];
    // Separate convex lobes around the central contact.
    for (const side of signs) {
      const xy = shoulder.map(([u, v]): [number, number] => [side * u, 3 + s * (v - 3)]);
      f.plate('ceramic', s * side > 0 ? xy : xy.reverse(), 4.25, 4.386);
    }
    const y = 3 + s * 2.85;
    f.box('iron', 0, y, 4.385, 0.66, 0.62, 0.12);
    f.panel('titanium', 0, y, 4.452, 0.54, 0.5, 0.09);
    f.panel('carbon', 0, y, 4.46, 0.39, 0.23, 0.05);
    f.panel('cyan', 0, y, 4.47, 0.24, 0.07);
    f.box('steel', 0, 3 + s * 3.35, 4.335, 1.24, 0.3, 0.21);
    f.panel('titanium', 0, 3 + s * 3.35, 4.45, 0.8, 0.17);
  }
}

// Alternating maintenance shutters between the brighter magnets.
function shield(f: Frame) {
  f.box('carbon', 0, 3, 4.23, 1.42, 6.48, 0.2, false);
  for (const s of signs) {
    f.panel('steel', 0, 3 + 1.49 * s, 4.336, 1.28, 2.9, 0.21);
    f.panel('iron', 0, 3 + 1.46 * s, 4.342, 1.11, 2.54, 0.16);
    f.panel('carbon', 0, 3 + 2.2 * s, 4.35, 0.84, 0.6, 0.08);
    for (let i = -1; i <= 1; i++) f.panel('steel', 0, 3 + 2.2 * s + 0.15 * i, 4.362, 0.7, 0.055);
    if (f.fine) {
      f.box('steel', s * 0.74, 3, 4.26, 0.084, 6.35, 0.11);
      f.panel('titanium', s * 0.39, 3, 4.36, 0.13, 0.37);
    }
  }
}

function vessel(f: Frame) {
  // Opposed floating collars, with a continuous opaque central liner.
  for (const s of signs) {
    const profile: [number, number, Finish?][] = [
      [-1.5, 4.49, 'iron'],
      [-1.17, 4.49, 'titanium'],
      [-1.12, 4.49, 'steel'],
      [-0.93, 4.36, 'carbon'],
      [-0.86, 4.36, 'cyan'],
      [-0.75, 4.36, 'iron'],
      [-0.68, 4.49, 'steel'],
      [-0.46, 4.49, 'iron'],
      [-0.28, 4.35, 'carbon'],
      [-0.18, 4.22],
    ];
    if (s === 1) f.lathe('y', origin, 24, profile);
    else
      f.lathe('y', origin, 24, profile.map(([y, r], i): [number, number, Finish?] => [6 - y, r, profile[i - 1]?.[2]]).reverse());
  }
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    magnet(radial(f, angle + Math.PI / 8));
    shield(radial(f, angle));
    for (const s of signs) {
      const shoe = radial(f, angle + (s * Math.PI) / 16);
      shoe.box('iron', 0, -0.87, 4.35, 0.84, 0.86, 0.19);
      shoe.panel('titanium', 0, -0.87, 4.45, 0.7, 0.69, 0.12);
      shoe.panel('carbon', 0, -0.87, 4.46, 0.52, 0.46, 0.11);
      shoe.panel('blue', 0, -0.87, 4.47, 0.32, 0.26, 0.08);
      if (f.fine) shoe.panel('cyan', 0, -0.87, 4.48, 0.18, 0.1);
    }
  }
}

function containment(f: Frame) {
  f.lathe('y', origin, 24, [
    [7.5, 4.44, 'steel'],
    [7.39, 4.7, 'iron'],
    [7.39, 5.48, 'titanium'],
    [7.49, 5.58, 'carbon'],
    [7.49, 6.02, 'steel'],
    [7.61, 6.02, 'carbon'],
    [7.67, 6.02, 'cyan'],
    [7.8, 6.02, 'iron'],
    [7.91, 6.02, 'titanium'],
    [7.99, 6.02, 'steel'],
    [8.003, 5.88],
  ]);
  // Each pair describes a flat annulus, from its outer to inner edge.
  for (const [outer, inner, finish] of [
    [5.89, 5.66, 'steel'],
    [5.64, 5.59, 'cyan'],
    [5.56, 4.85, 'edge'],
    [4.79, 4.71, 'titanium'],
    [4.67, 2.01, 'steel'],
    [1.96, 1.77, 'iron'],
    [1.72, 1.63, 'white'],
    [1.56, 1.18, 'cobalt'],
    [1.15, 1.03, 'cyan'],
    [0.96, 0.53, 'titanium'],
  ] as const)
    f.lathe('y', origin, 24, [
      [8.006, outer, finish],
      [8.006, inner],
    ]);
  for (let i = 0; i < 24; i++) {
    const a = radial(f, ((i + 0.5) * Math.PI) / 12);
    const top = horizontal(a, 8);
    a.box('iron', 0, 7.74, 5.98, 0.44, 0.47, 0.15);
    a.panel('ceramic', 0, 7.74, 6.061, 0.34, 0.37, 0.066);
    a.panel(i % 3 ? 'blue' : 'amber', 0, 7.74, 6.067, 0.17, 0.067);
    a.box('steel', 0, 7.4, 5.21, 0.33, 0.2, 1.35);
    top.face('carbon', [-0.02, -4.75, 0.01], [0.02, -4.75, 0.01], [0.02, -1.84, 0.01], [-0.02, -1.84, 0.01]);
    top.panel('iron', 0, -5.18, 0.012, 0.8, 0.46, 0.11);
    top.panel('titanium', 0, -5.18, 0.017, 0.56, 0.26, 0.05);
    top.panel(i % 3 === 1 ? 'amber' : 'carbon', 0, -5.18, 0.022, 0.32, 0.085);
    if (i % 3 === 1) {
      top.panel('ceramic', 0, -2.36, 0.014, 0.37, 0.69, 0.08);
      top.panel('carbon', 0, -2.36, 0.019, 0.18, 0.4);
      top.panel('cyan', 0, -1.39, 0.014, 0.19, 0.28);
    }
    if (f.fine) for (const s of signs) top.panel('titanium', s * 0.43, -4.49, 0.012, 0.12, 0.24);
  }
}

function accelerator(f: Frame) {
  // The underside steps up into the exposed coil track and back down at
  // the outer rim. All return faces are oriented towards the open centre.
  radial(f, Math.PI / 24).lathe('y', origin, 24, [
    [16, 5.35, 'iron'],
    [14.45, 5.35, 'cyan'],
    [14.21, 5.35, 'steel'],
    [13.95, 5.61, 'titanium'],
    [13.95, 5.94, 'carbon'],
    [13.95, 6.46, 'steel'],
    [14.56, 6.63, 'blue'],
    [14.56, 8.39, 'iron'],
    [13.93, 8.56, 'cyan'],
    [13.93, 8.72, 'carbon'],
    [13.93, 10.96, 'steel'],
    [14.16, 11.3, 'iron'],
    [14.95, 11.3, 'cyan'],
    [15.12, 11.3, 'steel'],
    [15.12, 11.82, 'iron'],
    [16, 11.82],
  ]);
  f.lathe('y', origin, 24, [
    [15.99, 0, 'carbon'],
    [15.99, 2.15, 'white'],
    [15.99, 2.3, 'iron'],
    [15.99, 2.75, 'steel'],
    [15.99, 3.12, 'iron'],
    [16, 3.12],
  ]);
  for (let i = 0; i < 24; i++) {
    const a = radial(f, ((i - 1) * Math.PI) / 12);
    const b = horizontal(a, 13.93, true);
    const main = i % 3 === 1;
    b.plate(
      main ? 'steel' : 'ceramic',
      [
        [-1.01, 8.92],
        [1.01, 8.92],
        [1.22, 10.54],
        [1.02, 10.8],
        [-1.02, 10.8],
        [-1.22, 10.54],
      ],
      -0.04,
      0.15,
    );
    b.panel('iron', 0, 9.98, 0.16, 1.24, 0.32, 0.08);
    b.panel('white', 0, 9.98, 0.17, 0.73, 0.088);
    b.panel('steel', 0, 6.16, 0, 1.25, 0.45, 0.095);
    for (const s of signs) {
      const n = f.fine ? 3 : 2;
      for (let j = 0; j < n; j++) {
        const coil = horizontal(radial(a, (s * (j + 0.5) * Math.PI) / (24 * n)), 14.56, true);
        coil.panel(j === 0 ? 'plasma' : 'cyan', 0, 7.5, 0.02, 0.57 / n, 1.36, 0.07);
      }
    }
    a.box('iron', 0, 14.48, 7.5, 0.14, 0.3, 2.1);
    if (!main) continue;
    const end = i % 6 === 1 ? 21.5 : 25.6;
    a.box('iron', 0, 15.41, (end + 10.7) / 2, 1.9, 1.16, end - 10.7);
    a.box('titanium', 0, 14.82, (end + 11.5) / 2, 0.98, 0.13, end - 11.5);
    a.box('white', 0, 14.74, 14, 0.31, 0.06, 3.82);
    a.box('iron', 0, 15.54, 4.17, 0.75, 0.88, 2.48);
    a.box('iron', 0, 13.96, 8.23, 1.12, 0.87, 6.12);
    b.panel('titanium', 0, 8.2, 0.413, 0.84, 5.52, 0.18);
    b.panel('carbon', 0, 8.2, 0.424, 0.49, 5.27, 0.16);
    b.panel('white', 0, 8.2, 0.43, 0.15, 2.89);
    if (f.fine) for (const s of signs) a.pipe('steel', 'z', [s * 1.05, 15.28, (11 + end) / 2], 0.21, end - 11);
  }
}

export function reactorCore(f: Frame) {
  vessel(f);
  containment(f);
  accelerator(f);
}
