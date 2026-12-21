import { sectors } from './reactorSectors';
import { Frame, horizontal, radial, type Face, type Finish, type Point } from './steelwork';
import { reactorCore } from './reactorCore';

const signs = [-1, 1];

// The bridge remains a sealed wedge. The recessed dark web is the actual
// solid. Fit the secondary spars to the gradient, including the low end.
function bridge(f: Frame) {
  const deck = horizontal(f, 4);
  const incline = new Frame(
    (m, t, p) =>
      deck.emit(
        m,
        t,
        p.map(([x, y, z]) => [x, y, z + ((16.5 - y) * 4) / 11]),
      ),
    [0, 0, 0],
    0,
    f.fine,
  );
  for (const s of signs) {
    const wall = new Frame(f.emit, f.at(s * 1.75, 4, -16.5), (f.turn + (s === 1 ? 1 : 3)) % 4, f.fine);
    const x = (t: number) => -s * t;
    const strip = (m: Finish, start: number, end: number, drop: number, w: number, z: number) => {
      wall.beam(m, x(start), (start * 4) / 11 - drop, x(end), (end * 4) / 11 - drop, z, w, 0.046);
    };
    strip('titanium', 0.39, 10.96, 0.098, 0.146, 0.025);
    strip('iron', 1.22, 10.95, 0.342, 0.28, 0.026);
    strip('cyan', 1.29, 10.89, 0.332, 0.076, 0.052);
    wall.box('steel', x(5.83), 0.105, 0.028, 10.32, 0.21, 0.064);
    wall.box('iron', x(10.49), 1.81, 0.047, 0.93, 3.54, 0.096);
    wall.panel('ceramic', x(10.49), 1.86, 0.103, 0.68, 3.05, 0.24);
    wall.panel('carbon', x(10.49), 1.87, 0.112, 0.33, 2.23, 0.12);
    wall.panel('amber', x(10.49), 1.94, 0.12, 0.093, 1.07);
    for (let i = 0; i < 5; i++) {
      const u = 2.28 + i * 1.54,
        v = u + 1.49;
      const shape: [number, number][] = [
        [x(u), 0.26],
        [x(v - 0.45), 0.26],
        [x(v), 0.58],
        [x(v), (v * 4) / 11 - 0.49],
        [x(u), (u * 4) / 11 - 0.49],
      ];
      wall.plate(i % 2 ? 'frost' : 'ceramic', s > 0 ? shape.reverse() : shape, 0.005, 0.052);
      if (i > 1) {
        const h = (u * 4) / 11 - 0.94;
        wall.panel('iron', x(u + 0.78), 0.5 + h / 2, 0.061, 0.95, h, 0.15);
        wall.panel('steel', x(u + 0.78), 0.54 + h / 2, 0.068, 0.72, h * 0.68, 0.1);
        if (f.fine) for (const d of signs) wall.panel('carbon', x(u + 0.78 + 0.16 * d), 0.54 + h / 2, 0.077, 0.07, h * 0.47);
      }
    }
    incline.panel('edge', s * 1.47, 11.3, 0.009, 0.42, 10.37);
    incline.panel('cyan', s * 1.47, 11.3, 0.016, 0.093, 10.37);
    f.box('steel', s * 1.2, 3.957, -11, 0.28, 0.095, 10.96);
    for (let i = 0; i < 5; i++) {
      incline.panel('amber', s * 1.46, 7.18 + 2.18 * i, 0.024, 0.39, 0.135);
      f.box('white', s * 1.2, 3.899, -7.2 - 2 * i, 0.12, 0.035, 0.87);
    }
  }
  for (let i = 0; i < 8; i++) {
    incline.panel('steel', 0, 6.73 + i * 1.297, 0.008, 2.45, 1.25, 0.15);
    if (f.fine) incline.panel('iron', 0, 6.29 + i * 1.297, 0.014, 1.83, 0.059);
    f.box('iron', 0, 3.968, -6.1 - i * 1.38, 3.56, 0.078, 0.15);
  }
  f.box('iron', 0, 5.63, -5.47, 3.48, 3.24, 0.07);
  for (const x of [-1, 0, 1]) {
    f.panel('steel', x, 5.65, -5.424, 0.87, 2.84, 0.27);
    f.panel('blue', x, 5.65, -5.416, 0.18, 2.01);
  }
}

function trench(f: Frame) {
  const rim = horizontal(f, 0),
    floor = horizontal(f, -1.5);
  rim.panel('iron', 0, 9.17, 0.008, 18, 0.34);
  f.panel('iron', 0, -0.75, -8.985, 18, 1.47);
  f.panel('steel', 0, -0.74, -8.97, 18, 0.42);
  f.panel('cyan', 0, -0.74, -8.964, 18, 0.09);
  for (let i = -4; i <= 4; i++) {
    const x = 2 * i;
    rim.panel(i % 2 ? 'cyan' : 'titanium', x, 9.17, 0.015, 1.87, 0.13);
    for (const s of signs) {
      f.panel('edge', x, -0.75 + s * 0.48, -8.95, 1.86, 0.43, 0.11);
      if (f.fine) f.panel('carbon', x, -0.75 + s * 0.48, -8.943, 1.36, 0.092);
    }
    f.box('carbon', x + 0.85, -0.75, -8.948, 0.24, 1.36, 0.077);
    f.panel('titanium', x + 0.85, -0.75, -8.902, 0.116, 0.7);
  }
  // Flat grilles over a pair of conduits. Keep the four item sockets,
  // the two angled exits and both pad footprints clear of the inlays.
  for (const s of signs) {
    const x = s * 1.79;
    floor.panel('iron', x, 6.52, 0.005, 0.86, 4.96);
    floor.panel('steel', x, 6.52, 0.011, 0.68, 4.96);
    floor.panel('blue', x, 6.52, 0.016, 0.42, 4.96);
    floor.panel('cyan', x, 6.52, 0.02, 0.12, 4.96);
    for (let i = 0; i < 14; i += f.fine ? 1 : 2) floor.panel('iron', x, 4.18 + i * 0.35, 0.023, 0.57, 0.14);
    floor.panel('carbon', s * 3.88, 8.48, 0.006, 2.63, 0.78, 0.19);
    for (let i = 0; i < 5; i++) floor.panel('steel', s * 3.88, 8.21 + 0.135 * i, 0.014, 2.3, 0.071);
    f.panel('ceramic', x, -0.78, -8.89, 0.79, 1.31, 0.22);
    f.panel('carbon', x, -0.78, -8.88, 0.51, 0.94, 0.14);
    f.panel('blue', x, -0.78, -8.87, 0.25, 0.78);
  }
}

function gallery(f: Frame) {
  // Flush service hatches on the outer strip. Leave the ramp mouth and
  // the pickup lane clear. A dark reveal inside the lip suggests depth.
  const floor = horizontal(f, 4);
  for (const x of [-5, 5]) {
    const y = -0.83;
    floor.panel('iron', x, y, 0.004, 1.94, 1.3, 0.18);
    floor.panel('titanium', x, y, 0.008, 1.86, 1.22, 0.16);
    floor.panel('carbon', x, y, 0.012, 1.77, 1.13, 0.14);
    floor.panel('steel', x, y, 0.016, 1.69, 1.05, 0.12);
    for (const s of signs) {
      floor.panel('carbon', x + s * 0.648, y, 0.02, 0.12, 0.4);
      floor.panel('edge', x + s * 0.648, y, 0.024, 0.05, 0.31);
    }
    for (const u of [-1, 0, 1]) floor.panel('iron', x, y + u * 0.15, 0.02, 0.71, 0.062);
  }

  // Gallery edge corresponds to the original clip along local x=-14..-2.5
  // on the east wall when viewed from the centre.
  f.box('iron', 0, 3.73, 5.024, 32.96, 0.45, 0.06);
  for (let i = -5; i <= 5; i++) {
    f.panel('edge', 3 * i, 3.74, 5.063, 2.91, 0.34, 0.067);
    f.panel('carbon', 3 * i, 3.74, 5.073, 2.43, 0.19);
    f.panel('cyan', 3 * i, 3.74, 5.084, 1.9, 0.076);
  }
  // Collar and foot follow the original four columns under each deck.
  if (f.fine)
    for (const x of [-13, -6.5, 0, 6.5]) {
      for (const y of [0.2, 3.3])
        // The floor hides the foot and the slab hides the crown.
        f.lathe('y', [x, y, 5.4], 8, y < 1
          ? [[-0.2, 0.46, 'titanium'], [0.12, 0.46, 'steel'], [0.2, 0.4]]
          : [[-0.2, 0.4, 'steel'], [-0.12, 0.46, 'titanium'], [0.2, 0.46]]);
    }
  for (let i = 0; i <= 5; i++) {
    const x = -13.92 + 2.27 * i;
    f.box('steel', x, 4.55, 4.89, 0.115, 1.1, 0.2);
    f.box('ceramic', x, 4.32, 4.9, 0.19, 0.48, 0.2);
  }
  f.box('iron', -8.25, 5.074, 4.89, 11.5, 0.048, 0.18);
  for (const s of signs) {
    const x = s * 11.87;
    // Access leaves are flush with the gallery. Deep fixtures start above
    // a 2 m tracked eye plus a normal jump from the balcony or cover.
    f.panel('iron', x, 5.89, 0.019, 4.41, 3.71, 0.53);
    f.panel('steel', x, 5.83, 0.029, 3.79, 3.42, 0.49);
    f.panel('carbon', x, 5.81, 0.037, 0.083, 3.3);
    f.panel('white', x, 7.24, 0.044, 1.73, 0.105);
    f.panel('blue', x, 5.97, 0.046, 1.59, 0.19);
    f.box('iron', x, 11.78, 0.51, 4.43, 7.12, 1.02);
    f.box('titanium', x, 11.74, 0.97, 3.89, 6.58, 0.45);
    f.panel('carbon', x, 11.76, 1.207, 3.42, 6.25, 0.65);
    for (const side of signs) f.panel('ceramic', x + side * 1.14, 11.74, 1.219, 0.79, 5.62, 0.31);
    f.panel('cyan', x, 11.7, 1.22, 0.21, 4.92);
    f.panel('white', x, 11.7, 1.23, 0.08, 4.49);
    f.box('steel', x, 8.31, 0.79, 4.43, 0.32, 1.58);
    for (const u of [3.3, 9.8]) {
      f.panel('steel', s * u, 1.61, 0.019, 5.7, 3.03, 0.34);
      f.panel('iron', s * u, 1.38, 0.032, 4.49, 2.32, 0.28);
      f.panel('titanium', s * u, 1.26, 0.042, 4.05, 2.01, 0.19);
      f.panel('carbon', s * u, 1.27, 0.052, 0.083, 1.98);
      f.box('white', s * u, 3.39, 1.87, 2.67, 0.13, 0.36);
    }
  }
  f.box('iron', 0, 15.46, 0.68, 29.24, 1.05, 1.36, false);
  if (f.turn === 2) return; // Let the southern lock reach the gallery sill.
  f.panel('iron', 0, 5.73, 0.012, 18.86, 3.41, 0.43);
  for (let i = -2; i <= 2; i++) {
    f.panel('edge', i * 3.72, 5.57, 0.024, 3.61, 2.91, 0.26);
    f.panel('steel', i * 3.72, 5.6, 0.035, 3.22, 2.24, 0.19);
    f.panel('cyan', i * 3.72, 6.53, 0.042, 1.35, 0.067);
  }
}

function shaft(f: Frame, index: number) {
  f.panel('iron', 0, 9.97, 0.023, 7.72, 11.91);
  f.panel('steel', 0, 6.04, 0.036, 6.74, 3.92, 0.36);
  f.panel('carbon', 0, 6.42, 0.048, 3.84, 2.38, 0.28);
  f.number('1' + index, 0, 6.49, 0.064, 0.81, 'cyan');
  for (const s of signs) {
    f.panel('steel', s * 1.24, 6.49, 0.062, 0.54, 1.63);
    for (let i = 0; i < 4; i++) f.panel('iron', s * 1.24, 6.01 + i * 0.32, 0.07, 0.46, 0.14);
  }
  f.box('iron', 0, 11.89, 0.58, 6.32, 7.77, 1.16);
  for (const s of signs) {
    f.box('ceramic', s * 2.7, 11.36, 1.12, 0.7, 6.65, 0.66);
    f.pipe('steel', 'y', [s * 1.84, 11.8, 1.44], 0.31, 7.55);
    f.panel('blue', s * 1.31, 11.84, 1.18, 0.14, 6.37);
  }
  for (let i = 0; i < 10; i += f.fine ? 1 : 2) f.box('steel', 0, 8.89 + i * 0.55, 1.26, 2.1, 0.23, 0.36);
  f.box('steel', 0, 8, 0.93, 6.58, 0.45, 1.87);
  f.box('iron', 0, 15.17, 1.08, 6.58, 1.26, 2.16);
}

// Fade frost into the existing wall coating at both cold seams. Adjacent
// facets share the same heights and endpoint colours, including the wrap.
function frostedJacket(f: Frame, x: number, z: number) {
  const ice: Point = [3.15, 3.42, 3.7];
  const shell: Point = [1.12, 1.69, 2.28];
  const edge = (i: number) => {
    const a = i * Math.PI / 8;
    const at = (h: number): Point => [x - 1.01 * Math.cos(a), h, z + 1.01 * Math.sin(a)];
    return [at(0.46), at(0.61 + 0.065 * Math.cos(5 * a)), at(2.04 + 0.092 * Math.sin(7 * a)), at(2.28)];
  };
  let left = edge(0);
  for (let i = 1; i <= 16; i++) {
    const right = edge(i);
    f.emit('wall', shell, [left[0], right[0], right[1], left[1]], [ice, ice, shell, shell]);
    f.emit('wall', shell, [left[1], right[1], right[2], left[2]]);
    f.emit('wall', shell, [left[2], right[2], right[3], left[3]], [shell, shell, ice, ice]);
    left = right;
  }
}

function bufferTank(f: Frame, x: number, z: number) {
  f.lathe('y', [x, 0, z], 16, [
    [0, 1.03, 'iron'],
    [0.29, 1.03, 'steel'],
    [0.35, 1.01, 'iron'],
    [0.46, 1.01],
  ]);
  frostedJacket(f, x, z);
  f.lathe('y', [x, 0, z], 16, [
    [2.28, 1.01, 'steel'],
    [2.34, 1.031, 'carbon'],
    [2.44, 1.031, 'cyan'],
    [2.53, 1.031, 'iron'],
    [2.72, 1.031, 'titanium'],
    [2.81, 1.016, 'steel'],
    [3.005, 1.016, 'iron'],
    [3.005, 0.53, 'carbon'],
    [3.005, 0],
  ]);
  // Readable from the centre and the neighbouring jump pad. Each digit
  // follows one flat of the vessel, so there is no floating sign at grazing angles.
  const tank = new Frame(f.emit, [x, 0, z]);
  const serial = x > 0 ? (z < 0 ? '01' : '02') : (z > 0 ? '03' : '04');
  for (const angle of [-Math.sign(x) * Math.PI / 2, z > 0 ? Math.PI : 0]) {
    for (const s of signs) {
      const facet = radial(tank, angle + s * Math.PI / 16);
      facet.panel('iron', 0, 1.052, 0.999, 0.387, 0.776);
      facet.panel('carbon', 0, 1.03, 1.004, 0.356, 0.605);
      facet.number(serial[s < 0 ? 0 : 1], 0, 1.03, 1.009, 0.42, 'white');
      facet.panel('blue', 0, 1.377, 1.006, 0.354, 0.044);
    }
    const a = radial(tank, angle + Math.PI);
    a.panel('iron', 0, 1.44, 1.021, 0.43, 1.58, 0.16);
    a.panel('blue', 0, 1.44, 1.03, 0.13, 1.25);
    a.panel('cyan', 0, 1.61, 1.037, 0.069, 0.87);
  }
}

export function reactorDetails(emit: Face, fine: boolean) {
  const hall = new Frame(emit, [0, 0, 0], 0, fine);
  reactorCore(hall);
  sectors.forEach((build, i) => {
    const side = new Frame(emit, [0, 0, 0], i, fine);
    const wall = new Frame(emit, side.at(0, 0, -21.5), i, fine);
    gallery(wall);
    build(wall);
    trench(side);
    if (i % 2 === 0) bridge(side);
    // The inside face of the bevel is 0.25 m in front of its centreline.
    shaft(radial(hall, Math.PI / 4 + (i * Math.PI) / 2, 0.25 - 18.25 * Math.SQRT2), i + 1);
  });
  for (const x of signs) for (const z of signs) bufferTank(hall, x * 13.5, z * 5.5);
}
