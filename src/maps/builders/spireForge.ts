import { Frame, horizontal, radial } from './steelwork';
import { band, chevron, lip, origin, sides, signs, tooth } from './spireParts';

// The return yoke opens onto a spindle. Opposite pairs of jaws engage at
// different heights. All armour above island level stays under the deck.
function spindle(f: Frame) {
  const n = f.fine ? 24 : 12;
  f.lathe('y', origin, n, [
    [-9.92, 0, 'arc'],
    [-9.65, 0.31, 'steel'],
    [-7.6, 0.53, 'nickel'],
    [-7.38, 0.78, 'iron'],
    [-6.9, 0.78, 'arc'],
    [-6.78, 0.78, 'steel'],
    [-6.55, 0.65, 'arc'],
    [-5.8, 0.68, 'ion'],
    [-5.62, 0.69, 'arc'],
    [-1.28, 0.98, 'ion'],
    [-0.93, 1.14, 'arc'],
    [2.26, 1.17, 'slate'],
    [2.83, 1.94, 'iron'],
    [4.18, 2.29, 'edge'],
    [4.34, 2.42, 'arc'],
    [4.45, 2.42, 'iron'],
    [5, 2.48],
  ]);
  for (let i = 0; i < 8; i++) {
    const a = radial(f, (i * Math.PI) / 4);
    const lift = i % 2 ? 0.62 : 0;
    tooth(a, 1.06, [
      [0.32 + lift, 0.26, 1.41, 'nickel'],
      [0.7 + lift, 0.42, 1.59, 'steel'],
      [2.85, 0.84, 2.73, 'slate'],
      [4.44, 0.91, 2.95, 'edge'],
      [4.92, 0.96, 2.82, 'iron'],
      [4.98, 0.96, 2.82, 'iron'],
    ]);
    // Outer split blade, with a bright chamfer and recessed vertical feed.
    tooth(a, 1.94, [
      [2.46 + lift, 0.46, 2.65, 'nickel'],
      [3.04 + lift, 0.65, 3.0, 'steel'],
      [4.67, 0.65, 3.0, 'iron'],
      [4.99, 0.69, 2.98, 'iron'],
    ]);
    a.panel('carbon', 0, 4.14, 3.012, 0.68, 0.93, 0.12);
    a.panel('arc', 0, 4.19, 3.021, 0.14, 0.67);
    if (f.fine) {
      for (const s of signs) a.panel('edge', s * 0.49, 4.21, 3.013, 0.085, 0.82);
      if (i % 2 === 0) for (let j = 0; j < 4; j++) a.panel('iron', 0, 3.52 - j * 0.09, 3.019, 0.71, 0.045);
    }
    const b = radial(a, Math.PI / 8);
    tooth(b, 0.61, [
      [-7.76 + lift, 0.085, 0.83, 'edge'],
      [-5.42 + lift, 0.23, 1.1, 'iron'],
      [-3.6 + lift, 0.32, 1.36, 'steel'],
      [-2.8 + lift, 0.32, 1.36, 'nickel'],
      [-2.35 + lift, 0.19, 1.12, 'iron'],
    ]);
    if (i % 2 === 0) {
      // Four long suspended pole pieces leave windows onto the winding.
      tooth(a, 1.02, [
        [-4.56, 0.16, 1.41, 'nickel'],
        [-3.72, 0.31, 1.83, 'slate'],
        [-0.82, 0.47, 2.16, 'steel'],
        [-0.13, 0.46, 2.16, 'edge'],
        [0, 0.34, 1.49, 'iron'],
      ]);
      a.panel('arc', 0, -0.46, 2.17, 0.12, 0.49);
      a.box('iron', 0, 4.81, 3.81, 1.56, 0.38, 1.86);
      for (const s of signs) a.box('edge', s * 0.63, 4.61, 3.81, 0.12, 0.12, 1.86);
    }
  }
  for (const y of [-6.3, -1.7, 1.35]) {
    const r = y < -5 ? 1.16 : 1.48;
    f.lathe('y', [0, y, 0], n, [
      [-0.32, 0.61, 'slate'],
      [-0.23, r, 'nickel'],
      [-0.13, r, 'iron'],
      [0.11, r, 'arc'],
      [0.19, r, 'steel'],
      [0.26, 0.61],
    ]);
  }
  // Corner load paths retain the old 6 x 6 m sight mask on the
  // diagonals. Deep rebates between them reveal the staggered jaws.
  for (let i = 0; i < 4; i++) {
    const a = radial(f, (i * Math.PI) / 2);
    a.box('iron', 2.24, 3.5, 2.24, 1.52, 3, 1.52);
    for (const s of signs) {
      a.panel('slate', s * 2.24, 3.56, 3.008, 1.41, 2.79, 0.19);
      a.panel('steel', s * 2.42, 3.84, 3.014, 0.81, 2.11, 0.135);
      a.panel('edge', s * 2.42, 4.52, 3.02, 0.43, 0.14);
      a.panel('carbon', s * 2.42, 3.63, 3.019, 0.47, 1.31, 0.14);
      if (f.fine) for (let j = 0; j < 5; j++) a.panel('steel', s * 2.42, 3.32 + j * 0.16, 3.024, 0.31, 0.061);
      a.panel('iris', s * 1.77, 2.83, 3.015, 0.07, 0.89);
    }
  }
  // Transverse hoops and eight stepped flux returns, dark against
  // the bright shaft. Chamfered ends catch the reflected light.
  for (const y of [-0.46, 0.77]) {
    f.lathe('y', [0, y, 0], n, [
      [-0.18, 1.02, 'steel'],
      [-0.09, 1.32, 'iron'],
      [0.076, 1.32, 'edge'],
      [0.15, 1.02],
    ]);
  }
  for (let i = 0; i < 8; i++) {
    const a = radial(f, ((i + 0.5) * Math.PI) / 4);
    a.box('iron', 0, 0.24, 1.17, 0.115, 2.52, 0.16);
    const b = radial(f, (i * Math.PI) / 4);
    const lift = i % 2 ? 0.62 : 0;
    for (const s of signs) {
      // Stripes follow the actual gradient of the jaw, including
      // the half-step on every second pole.
      const y = 0.7 + lift;
      const strip = (t: number) => [y + t * (2.85 - y), 1.6 + t * 1.14];
      const [y0, r0] = strip(0.05),
        [y1, r1] = strip(0.86);
      const x = s * 0.25;
      b.face('iron', [x - 0.09, y0, r0], [x + 0.09, y0, r0], [x + 0.09, y1, r1], [x - 0.09, y1, r1]);
      if (f.fine)
        b.face(
          'edge',
          [x - 0.042, y0, r0 + 0.008],
          [x + 0.042, y0, r0 + 0.008],
          [x + 0.042, y1, r1 + 0.008],
          [x - 0.042, y1, r1 + 0.008],
        );
    }
  }
  if (f.fine) for (let i = 0; i < 5; i++) f.pipe('violet', 'y', [0, -4.97 + i * 0.53, 0], 0.784 + i * 0.038, 0.046, 16);
}

// Keep the opaque square beam behind the seams. Two armour leaves per
// face stop short of the axial strip, with only 20 mm of relief.
function column(f: Frame) {
  for (let i = 0; i < 4; i++) {
    const a = radial(f, (i * Math.PI) / 2, 0.977);
    // Interrupt the hot channel behind a standing opponent's torso.
    a.panel('arc', 0, 9.12, 0.004, 0.083, 1.63);
    a.panel('ion', 0, 9.11, 0.007, 0.026, 1.32);
    a.panel('iris', 0, 6.32, 0.004, 0.063, 0.43);
    for (const s of signs) {
      const plate: [number, number][] = [
        [0.08, 6.32],
        [0.61, 6.04],
        [0.98, 6.04],
        [0.98, 9.96],
        [0.61, 9.96],
        [0.08, 9.68],
        [0.08, 8.85],
        [0.21, 8.56],
        [0.21, 7.44],
        [0.08, 7.15],
      ];
      // Split the waisted inner edge into convex plates.
      const leaf = (ids: number[], m: 'slate' | 'steel') => {
        const xy = ids.map((k): [number, number] => [s * plate[k][0], plate[k][1]]);
        a.plate(m, s > 0 ? xy : xy.reverse(), 0.001, 0.015);
      };
      leaf([0, 1, 2, 9], 'steel');
      leaf([9, 2, 8], 'slate');
      leaf([8, 2, 3, 7], 'slate');
      leaf([7, 3, 6], 'slate');
      leaf([6, 3, 4, 5], 'steel');
      a.panel('edge', s * 0.87, 8, 0.02, 0.14, 3.88);
      a.panel('iron', s * 0.51, 8, 0.019, 0.4, 1.86, 0.135);
      if (f.fine) for (let j = 0; j < 8; j++) a.panel('steel', s * 0.51, 7.51 + j * 0.14, 0.022, 0.31, 0.056);
    }
    a.panel('iron', 0, 7.99, 0.009, 0.33, 1.07, 0.13);
    a.panel('arc', 0, 8.35, 0.011, 0.156, 0.49, 0.065);
    for (const s of signs) {
      a.panel('iron', s * 0.49, 6.41, 0.019, 0.49, 0.35, 0.055);
      if (s > 0) a.number('06', 0.49, 6.41, 0.023, 0.22, 'chalk');
      else for (let j = 0; j < 4; j++) a.panel('edge', -0.64 + 0.1 * j, 6.41, 0.023, 0.045, 0.18);
      for (const y of [6.82, 9.18]) a.panel('edge', s * 0.48, y, 0.019, 0.41, 0.055);
    }
  }
}

function crown(f: Frame) {
  for (const rail of [false, true]) {
    const y = rail ? 11 : 6,
      w = rail ? 5 : 10;
    const deck = new Frame(f.emit, [0, y, 0], 0, f.fine);
    sides(deck, w, w, (a, width, i) => {
      lip(a, width);
      a.panel('iris', 0, -0.71, 0.008, width - 0.24, 0.073);
      const n = rail ? 2 : 4;
      for (let j = 0; j < n; j++) {
        const x = (j - (n - 1) / 2) * 2.42;
        a.panel('steel', x, -0.46, 0.012, 2.34, 0.53, 0.105);
        a.panel('carbon', x, -0.46, 0.017, 1.55, 0.34, 0.08);
        if (f.fine) for (let k = -4; k <= 4; k++) a.panel('slate', x + k * 0.15, -0.47, 0.021, 0.072, 0.24);
      }
      for (const s of signs) {
        const x = s * (width / 2 - 0.4);
        a.panel('nickel', x, -0.58, 0.019, 0.59, 0.78, 0.09);
        a.panel('iron', x, -0.56, 0.022, 0.32, 0.52, 0.07);
        a.panel('gold', x, -0.54, 0.024, 0.109, 0.37);
      }
      a.panel('carbon', 0, -0.55, 0.019, 1.22, 0.69, 0.14);
      a.number(rail ? '11' : '06', 0, -0.53, 0.023, 0.4, 'chalk');
      if (rail) {
        const soffit = horizontal(a, -1, true);
        for (const s of signs) {
          soffit.panel('steel', s * 1.41, -0.51, 0.008, 1.5, 0.82, 0.18);
          soffit.panel('gold', s * 1.41, -0.48, 0.014, 0.98, 0.09);
        }
      } else {
        const soffit = horizontal(a, -1, true);
        for (const s of signs) {
          soffit.panel('slate', s * 2.51, -0.83, 0.006, 2.67, 1.42, 0.23);
          soffit.panel('edge', s * 2.49, -0.58, 0.011, 1.83, 0.14);
          soffit.panel('iris', s * 2.49, -0.58, 0.017, 1.55, 0.067);
        }
        if (i % 2 === 1) chevron(horizontal(a, 0), 0, 1.82, 0.65, 'gold', 0.016);
      }
    });
    if (rail) {
      const top = horizontal(deck, 0);
      for (const s of signs) {
        top.panel('slate', s * 0.67, 0, 0.005, 0.39, 2.52, 0.14);
        top.panel('edge', s * 0.67, 0, 0.009, 0.19, 2.19, 0.064);
        top.panel('gold', s * 0.67, 0, 0.014, 0.061, 1.91);
        top.panel('iron', s * 1.69, s * 1.69, 0.007, 0.76, 0.74, 0.15);
        top.number('11', s * 1.69, s * 1.69, 0.012, 0.43, 'chalk');
      }
    }
    const radius = rail ? 2.08 : 3.27;
    band(deck, 0.006, radius, 0.48, 'slate', 32);
    band(deck, 0.011, radius - 0.04, 0.066, 'nickel', 32);
    band(deck, 0.013, radius - 0.245, 0.119, 'brass', 32, 0.08);
    if (f.fine) band(deck, 0.015, radius - 0.37, 0.067, 'edge', 64, 0.23);
  }
  f.lathe('y', origin, 16, [
    [9.47, 0.99, 'iron'],
    [9.58, 1.43, 'arc'],
    [9.67, 1.43, 'nickel'],
    [9.82, 1.96, 'steel'],
    [10, 2.13],
  ]);
  for (let i = 0; i < 8; i++) {
    const a = radial(f, (i * Math.PI) / 4);
    tooth(a, 1.33, [
      [9.55, 0.19, 1.48, 'slate'],
      [9.88, 0.41, 2.31, 'edge'],
      [10, 0.41, 2.31, 'iron'],
    ]);
  }
  for (const x of signs)
    for (const z of signs) {
      const a = new Frame(f.emit, [x * 4.3, 6, z * 2.3], 0, f.fine);
      for (const y of [0.18, 1.93, 2.28]) {
        a.pipe('edge', 'y', [0, y, 0], 0.514, 0.18, 12);
        a.pipe('gold', 'y', [0, y, 0], 0.519, 0.075, 12);
      }
      for (let j = 0; j < 6; j++) {
        const b = radial(a, ((j + 0.25) * Math.PI) / 3);
        b.panel('steel', 0, 1.06, 0.489, 0.24, 1.48, 0.075);
        b.panel(j % 2 ? 'brass' : 'gold', 0, 1.09, 0.494, 0.068, 1.19);
      }
      band(a, 2.405, 0.44, 0.1, 'gold', 12);
    }
}

export function forge(f: Frame) {
  spindle(f);
  column(f);
  crown(f);
}
