import { Frame, type Finish, type Point } from './steelwork';

const signs = [-1, 1];

// Plotter lettering on a 4 x 6 grid. Each stroke is one quad in the
// existing lamp stream. No font, atlas, canvas or transparent decal.
const strokes: Record<string, string> = {
  A: '000516364540 0343',
  C: '461605011040',
  E: '46060040 0333',
  G: '461605011030414323',
  I: '0646 2620 0040',
  L: '060040',
  M: '0006234640',
  N: '00064046',
  O: '163645413010010516',
  P: '00063645443303',
  R: '00063645443303 2340',
  S: '46060504133342414000',
  T: '0646 2620',
  W: '0600234046',
  Y: '062346 2320',
};

function sign(f: Frame, word: string, id: string, light: Finish, y: number, z: number) {
  const size = 0.124;
  const w = (word.length * 6 + 26) * size;
  f.box('carbon', 0, y, z, w, 1.43, 0.18);
  f.panel(light, -w / 2 + 0.34, y, z + 0.1, 0.1, 0.82);
  f.number(id, w / 2 - 1.26, y, z + 0.1, 0.83, light);
  for (let i = 0; i < word.length; i++) {
    if (word[i] === ' ') continue;
    for (const path of strokes[word[i]].split(' ')) {
      const point = (j: number) => [Number(path[j]) + 6 * i, Number(path[j + 1])];
      for (let j = 2; j < path.length; j += 2) {
        const [x, b] = point(j - 2),
          [u, v] = point(j);
        const dx = u - x,
          dy = v - b,
          s = 0.44 / Math.hypot(dx, dy);
        const p = (a: number, h: number, k: number): Point => [
          -w / 2 + 0.86 + (a + k * dy * s) * size,
          y + (h - 3 - k * dx * s) * size,
          z + 0.104,
        ];
        f.face('white', p(x, b, 1), p(u, v, 1), p(u, v, -1), p(x, b, -1));
      }
    }
  }
}

function control(f: Frame) {
  for (const [w, h, cut, z, m] of [
    [19.9, 6.4, 1.8, 0.14, 'iron'],
    [19.3, 5.94, 1.65, 0.21, 'titanium'],
    [18.8, 5.35, 1.53, 0.26, 'carbon'],
    [18, 4.85, 1.52, 0.28, 'cobalt'],
    [17.7, 4.56, 1.43, 0.31, 'carbon'],
  ] as const)
    f.panel(m, 0, 10.6, z, w, h, cut);
  f.box('iron', 0, 8.05, 0.55, 15.2, 0.61, 1.1);
  f.box('ceramic', 0, 7.63, 0.49, 15.68, 0.23, 1);
  f.box('steel', 0, 13.16, 0.57, 15.24, 0.63, 1.12);
  for (let i = -2; i <= 2; i++) {
    const x = i * 3;
    f.panel('iron', x, 10.65, 0.32, 2.77, 3.98, 0.37);
    f.panel('white', x, 12.32, 0.34, 2.27, 0.11);
    f.panel('cobalt', x, 10.69, 0.35, 2.48, 1.18, 0.13);
    f.panel('carbon', x, 10.69, 0.36, 2.33, 1.04);
    // Instrument traces, a bank of meters and a projecting console.
    for (let k = -4; k <= 4; k++) {
      const h = 0.17 + 0.59 * Math.abs(Math.cos(i + k * 0.52));
      f.panel(k % 3 ? 'blue' : 'cyan', x + 0.23 * k, 10.28 + h / 2, 0.371, 0.132, h);
    }
    f.box('steel', x, 9.12, 0.52, 2.85, 0.55, 0.46);
    f.panel('carbon', x, 9.18, 0.76, 2.5, 0.29);
    f.panel('cyan', x, 9.18, 0.77, 1.63, 0.073);
    if (f.fine) for (const s of signs) f.panel('plasma', x + s * 1.03, 9.18, 0.77, 0.12, 0.13);
  }
  for (const s of signs) {
    for (const x of [1.5, 4.5, 7.5]) f.beam('steel', s * x, 8.31, s * (x - 0.28), 12.96, 0.73, 0.22, 0.92);
    f.beam('ceramic', s * 7.31, 7.78, s * 9.62, 9.92, 0.61, 0.52, 1.21);
    f.beam('ceramic', s * 9.62, 11.31, s * 7.31, 13.42, 0.61, 0.52, 1.21);
    f.box('ceramic', s * 9.61, 10.61, 0.61, 0.54, 1.55, 1.22);
    f.panel('cyan', s * 9.61, 10.61, 1.23, 0.16, 0.82);
    f.box('white', s * 5.79, 13.15, 1.15, 2.62, 0.11, 0.06);
  }
  sign(f, 'CONTROL', '01', 'cyan', 13.37, 1.21);
}

function lock(f: Frame) {
  const c: Point = [0, 9.19, 0];
  // Rotate the octagon half a sector for level door sills and lintels.
  const transform = (angle: number) =>
    new Frame(
      (m, t, p) =>
        f.emit(
          m,
          t,
          p.map(([x, y, d]) =>
            f.at(x * Math.cos(angle) - y * Math.sin(angle), c[1] + x * Math.sin(angle) + y * Math.cos(angle), d),
          ),
        ),
      [0, 0, 0],
      0,
      f.fine,
    );
  transform(Math.PI / 8).lathe('z', [0, 0, 0], 8, [
    [0, 5.47, 'iron'],
    [0.06, 5.47, 'titanium'],
    [0.09, 5.13, 'iron'],
    [0.1, 4.89, 'ceramic'],
    [0.12, 4.55, 'carbon'],
    [0.07, 4.4, 'steel'],
    [0.064, 4.04, 'carbon'],
    [0.059, 3.91, 'steel'],
    [0.049, 3.5, 'iron'],
    [0.048, 0],
  ]);
  for (let i = 0; i < 8; i++) {
    const a = transform((i * Math.PI) / 4);
    a.panel('steel', 0, 2.25, 0.055, 1.18, 1.97, 0.24);
    a.panel('carbon', 0, 3.7, 0.077, 0.87, 1.44, 0.12);
    a.panel('titanium', 0, 3.7, 0.091, 0.54, 1.23, 0.12);
    a.panel('iron', 0, 4.35, 0.127, 1.43, 0.72, 0.14);
    a.panel('amber', 0, 4.35, 0.14, 0.9, 0.13);
    if (f.fine) for (const s of signs) a.panel('amber', s * 1.06, 3.82, 0.078, 0.46, 0.096);
  }
  f.panel('carbon', 0, c[1], 0.081, 0.092, 6.64);
  transform(Math.PI / 8).lathe('z', [0, 0, 0], 8, [
    [0.05, 1.49, 'steel'],
    [0.19, 1.38, 'carbon'],
    [0.22, 1.18, 'amber'],
    [0.23, 1.1, 'iron'],
    [0.24, 0],
  ]);
  f.number('02', 0, c[1], 0.25, 0.87, 'white');
  for (const s of signs) {
    f.panel('iron', s * 7.26, 9.5, 0.047, 4, 9.63, 0.98);
    f.panel('titanium', s * 7.26, 9.5, 0.055, 3.55, 9.07, 0.79);
    f.panel('carbon', s * 7.26, 9.5, 0.067, 2.83, 7.94, 0.63);
    for (const y of [8.14, 10.37, 12.6]) {
      f.box('iron', s * 6.99, y, 0.55, 4.2, 1.08, 1.09);
      f.panel('ceramic', s * 7.44, y, 1.11, 2.8, 0.82, 0.18);
      f.panel('amber', s * 5.64, y, 1.11, 0.27, 0.51);
    }
    f.panel('amber', s * 7.26, 6.12, 0.08, 1.54, 0.14);
    f.lathe('z', [s * 7.26, 6.84, 0], 12, [
      [0.07, 0.46, 'titanium'],
      [0.096, 0.44, 'iron'],
      [0.098, 0.33, 'cyan'],
      [0.099, 0.3, 'carbon'],
      [0.1, 0],
    ]);
    f.beam('white', s * 7.26, 6.84, s * 7.26 + 0.15, 7.05, 0.112, 0.048, 0.01);
  }
  sign(f, 'CONTAINMENT', '02', 'amber', 13.92, 0.26);
}

// A continuous faceted tube with mitered bends in the wall plane.
function conduit(f: Frame, m: Finish, z: number, r: number, path: [number, number][]) {
  const n = f.fine ? 8 : 5;
  let previous: Point[] = [];
  path.forEach(([x, y], i) => {
    const angle = (j: number) => Math.atan2(path[j + 1][1] - path[j][1], path[j + 1][0] - path[j][0]);
    const a = angle(Math.max(0, i - 1)),
      b = angle(Math.min(i, path.length - 2));
    const dx = Math.cos(a) + Math.cos(b),
      dy = Math.sin(a) + Math.sin(b);
    const scale = r / (1 + Math.cos(b - a));
    const ring = Array.from({ length: n }, (_, j): Point => {
      const t = (2 * Math.PI * j) / n,
        d = scale * Math.cos(t);
      return [x - dy * d, y + dx * d, z + r * Math.sin(t)];
    });
    if (i)
      for (let k = 0; k < n; k++) {
        const l = (k + 1) % n;
        f.face(m, previous[k], previous[l], ring[l], ring[k]);
      }
    previous = ring;
  });
}

function cooling(f: Frame) {
  f.box('iron', 0, 10.93, 0.16, 18.2, 7.83, 0.32, false);
  f.box('steel', 0, 7.34, 1.07, 18.2, 0.63, 2.14);
  for (const x of [-6.4, 0, 6.4]) {
    f.lathe(
      'y',
      [x, 0, 0.35],
      f.fine ? 12 : 8,
      [
        [7.6, 1.46, 'steel'],
        [8.11, 1.99, 'frost'],
        [8.42, 2.01, 'ceramic'],
        [10.31, 2.01, 'steel'],
        [10.45, 2.07, 'carbon'],
        [10.87, 2.07, 'titanium'],
        [11, 2.05, 'ceramic'],
        [13.38, 2.05, 'frost'],
        [13.71, 2, 'steel'],
        [13.98, 1.89, 'iron'],
        [14.36, 1.21, 'steel'],
        [15.98, 1.21],
      ],
      true,
    );
    f.lathe(
      'y',
      [x, 0, 0.35],
      f.fine ? 12 : 8,
      [
        [10.59, 2.09, 'cyan'],
        [10.75, 2.09],
      ],
      true,
    );
    // Frosted lower seam, service band and opaque shoulders on each dewar.
    if (f.fine)
      for (const y of [8.52, 12.88]) {
        f.lathe(
          'y',
          [x, 0, 0.35],
          12,
          [
            [y, 2.067, 'titanium'],
            [y + 0.094, 2.067, 'frost'],
            [y + 0.18, 2.067],
          ],
          true,
        );
      }
    f.box('iron', x, 8.97, 2.29, 1.15, 2.46, 0.49);
    f.panel('frost', x, 9.04, 2.55, 0.94, 2.12, 0.21);
    f.panel('cobalt', x, 9.04, 2.56, 0.67, 1.74, 0.14);
    for (let j = -2; j <= 2; j++) f.panel(j === 2 ? 'white' : 'cyan', x, 9.03 + j * 0.29, 2.57, 0.46, 0.113);
    for (const s of signs) {
      const u = x + s * 2.61;
      if (f.fine || s === 1)
        conduit(f, 'frost', 1.2, 0.23, [
          [x + s, 12.92],
          [u - s * 0.48, 12.92],
          [u, 12.44],
          [u, 9.33],
          [u - s * 0.48, 8.85],
          [x + s, 8.85],
        ]);
      f.box('steel', u, 10.6, 1.18, 0.72, 0.79, 0.83);
      f.lathe('z', [u, 10.6, 0], 8, [
        [1.56, 0.37, 'titanium'],
        [1.76, 0.32, 'blue'],
        [1.76, 0.21, 'iron'],
        [1.76, 0],
      ]);
      if (f.fine) for (let j = 0; j < 7; j++) f.panel('titanium', x + s * 2.56, 7.98 + j * 0.13, 0.44, 1.03, 0.06);
    }
  }
  sign(f, 'CRYOGENICS', '03', 'cyan', 13.87, 2.44);
}

function power(f: Frame) {
  f.box('iron', 0, 11.36, 0.23, 18.2, 8.88, 0.46, false);
  f.box('steel', 0, 7.32, 1.09, 18.2, 0.8, 2.18);
  f.box('iron', 0, 14.74, 0.88, 19.94, 1, 1.76);
  for (let i = -2; i <= 2; i++) {
    const x = i * 3.71;
    f.panel('cobalt', x, 11.21, 0.47, 3.28, 7.51, 0.44);
    f.panel('carbon', x, 11.21, 0.48, 3.01, 7.26, 0.48);
    const centre: Point = [x, 0, 1.46];
    const sides = f.fine ? 10 : 8;
    f.pipe('violet', 'y', [x, 10.41, 1.46], 0.61, 5.7, sides);
    for (let j = 0; j < 6; j++) {
      const y = 8.22 + j * 0.88;
      f.lathe('y', centre, sides, [
        [y - 0.28, 0.59, 'steel'],
        [y - 0.14, 1.17, 'carbon'],
        [y + 0.16, 1.17, 'iron'],
        [y + 0.26, 0.59],
      ]);
    }
    f.box('iron', x, 7.94, 1.47, 2.52, 0.55, 2.15);
    f.box('steel', x, 13.29, 1.37, 2.54, 0.78, 2.17);
    f.panel('carbon', x, 13.3, 2.47, 2.12, 0.61, 0.12);
    f.panel('violet', x, 13.3, 2.48, 1.67, 0.13);
    for (const s of signs) {
      conduit(f, 'iron', 1.4, 0.195, [
        [x + s * 0.67, 13.61],
        [x + s * 0.67, 14.02],
        [x + s * 1.33, 14.65],
      ]);
      f.box('titanium', x + s * 1.39, 10.58, 1.21, 0.18, 6.13, 0.29);
      if (f.fine) f.panel('blue', x + s * 1.39, 10.58, 1.37, 0.078, 4.91);
    }
  }
  sign(f, 'POWER ARRAY', '04', 'violet', 13.85, 2.52);
}

export const sectors = [control, power, lock, cooling];
