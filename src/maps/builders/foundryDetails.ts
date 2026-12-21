import { structure } from './foundryStructure';
import type { BoxPrim, MapDef } from '../MapDef';
import { Frame, type Face, type Finish, type Point } from './steelwork';
import { cargo, cooling, exhaust, furnace } from './foundryPlant';

const signs = [-1, 1];

// Walls are oriented as seen from the centre. Deep equipment starts
// above ordinary jump height. The corner pad approaches stay shallow.
function serviceWall(f: Frame): void {
  for (const s of signs) {
    const x = s * 15.52;
    f.box('carbon', x, 9.33, 0.06, 5.6, 3.8, 0.12, false);
    for (const i of f.fine ? [-1, 0, 1] : [0]) {
      f.pipe(i ? 'iron' : 'steel', 'y', [x + i * 1.38, 9.3, 0.31], i ? 0.31 : 0.43, 3.55);
      f.pipe('oxide', 'y', [x + i * 1.38, 9.6, 0.31], i ? 0.35 : 0.48, 0.24);
    }
    for (const y of [7.6, 11.06]) f.box('steel', x, y, 0.51, 6, 0.35, 1.02);
    for (let i = -3; i <= 3; i += f.fine ? 1 : 2) f.box('iron', x + 0.83 * i, 9.3, 0.85, 0.106, 3.24, 0.15);
    f.box('lamp', x, 10.82, 0.73, 2.52, 0.085, 0.29);
    for (const u of [8.52, 12.41, 18.75]) {
      f.box('iron', s * u, 6, 0.055, 0.54, 12, 0.11, false);
      f.box('steel', s * u, 9.88, 0.59, 0.76, 4.24, 1.18, false);
      f.beam('iron', s * u, 9.93, s * (u - 1.85), 11.78, 1.05, 0.27, 0.38);
    }
    f.box('iron', x, 5.19, 0.046, 4.1, 2.85, 0.092, false);
    f.panel('cast', x, 5.19, 0.104, 3.83, 2.52, 0.21);
    f.panel('carbon', x, 5.62, 0.112, 2.88, 0.72);
    for (const y of [5.4, 5.61, 5.82]) f.panel('steel', x, y, 0.126, 2.73, 0.095);
    f.panel('ember', x, 4.53, 0.114, 0.77, 0.08);
    // Under-deck service cabinets and return lines.
    for (const u of [4, 12]) {
      f.panel('iron', u * s, 1.41, 0.022, 3.84, 2.5, 0.27);
      f.panel('cast', u * s, 1.41, 0.035, 3.51, 2.25, 0.24);
      f.panel('carbon', u * s, 1.4, 0.048, 0.06, 2.23);
      f.panel('heat', u * s, 2.32, 0.053, 0.63, 0.064);
      f.box('iron', s * u, 2.86, 1.99, 0.39, 0.48, 4);
      f.box('steel', s * u, 2.66, 1.99, 0.63, 0.08, 4);
      f.box('lamp', s * u, 2.58, 2, 0.18, 0.083, 1.72);
    }
  }
  for (const z of f.fine ? [0.51, 0.92] : [0.51]) f.pipe(z < 0.7 ? 'oxide' : 'steel', 'x', [0, 2.81, z], 0.13, 39.6, 6);
  f.box('iron', 0, 3.3, 4.022, 32, 0.32, 0.082);
  f.box('steel', 0, 3.17, 4.08, 32, 0.093, 0.072);
  for (let i = -3; i <= 3; i++) {
    f.box('cast', 4 * i, 3.29, 4.087, 0.33, 0.37, 0.083);
    f.panel('ochre', 4 * i, 3.31, 4.14, 0.226, 0.18);
  }
  f.box('iron', 0, 11.67, 0.53, 40, 0.66, 1.06, false);
}

export function foundryDetails(map: MapDef, emit: Face, fine: boolean): void {
  const hall = new Frame(emit, [0, 0, 0], 0, fine);
  structure(hall, map);
  for (const p of map.prims) {
    if (p.kind === 'box' && p.collide !== false && p.visible !== false && Math.abs(p.max[1] - p.min[1] - 1.4) < 1e-6)
      container(hall, p);
  }
  trough(new Frame(emit, [0, 0, -6], 0, fine));
  trough(new Frame(emit, [0, 0, 6], 2, fine));
  const anchors: Point[] = [
    [0, 0, -20],
    [-20, 0, 0],
    [0, 0, 20],
    [20, 0, 0],
  ];
  [furnace, cargo, exhaust, cooling].forEach((build, i) => {
    const wall = new Frame(emit, anchors[i], i, fine);
    serviceWall(wall);
    build(wall);
  });
}

// Low-profile skins on the original rectangular cover solids. The taller
// corner guards are 22 mm proud of each face and stop at the box top.
function container(f: Frame, p: BoxPrim): void {
  const [a, y, b] = p.min,
    [u, , v] = p.max;
  const w = u - a,
    d = v - b,
    x = (a + u) / 2,
    z = (b + v) / 2;
  const cabinet = p.mat === 'dark' || y < 0;
  const cooler = !cabinet && (w > 2 || d > w || Math.abs(z) > 16);
  const paint: Finish = cabinet ? 'ochre' : cooler ? 'cold' : 'oxide';
  for (const i of signs)
    for (const j of signs) {
      f.box('iron', x + i * (w / 2 - 0.053), y + 0.698, z + j * (d / 2 - 0.053), 0.15, 1.396, 0.15);
    }
  for (let turn = 0; turn < 4; turn++) {
    const face = new Frame(f.emit, [x, y, z], turn, f.fine);
    const span = (turn % 2 ? d : w) - 0.25,
      depth = (turn % 2 ? w : d) / 2;
    face.panel('carbon', 0, 0.68, depth + 0.006, span, 1.08, 0.085);
    face.panel(paint, 0, 1.305, depth + 0.009, span, 0.15);
    if (span < 0.6 || (!f.fine && turn % 2)) continue;
    if (cooler) {
      for (let j = 0; j < 5; j++) face.panel('steel', 0, 0.4 + j * 0.14, depth + 0.016, span * 0.84, 0.055);
    } else {
      face.panel(cabinet ? 'cast' : 'oxide', 0, 0.69, depth + 0.013, span - 0.11, 0.92, 0.105);
      face.panel('carbon', 0, 0.98, depth + 0.022, span * 0.44, 0.13);
      if (cabinet && f.fine) face.number('17', 0, 0.61, depth + 0.024, 0.27);
      else face.panel('iron', 0, 0.54, depth + 0.021, span - 0.18, 0.13);
    }
    if (f.fine)
      for (const s of signs) {
        face.box('steel', s * span * 0.36, 1.21, depth + 0.017, 0.108, 0.26, 0.042, false);
      }
    face.panel(cooler ? 'signal' : 'heat', 0, 1.31, depth + 0.023, 0.24, 0.053);
  }
  for (const s of signs) f.box('iron', x + s * (w / 2 - 0.132), y + 1.4, z, 0.12, 0.036, d);
  f.box(paint, x, y + 1.404, z, w - 0.44, 0.026, 0.116);
}

function trough(f: Frame): void {
  f.box('iron', 0, -0.17, 0.048, 14, 0.23, 0.11);
  f.box('carbon', 0, -2.31, 0.078, 14, 0.38, 0.155);
  f.box('steel', 0, -2.459, 0.88, 13.43, 0.081, 0.158);
  f.box('iron', 0, -2.471, 1.023, 13.39, 0.058, 0.117);
  for (const s of signs) {
    f.box('iron', s * 6.79, -2.456, 0.51, 0.17, 0.086, 0.98);
    f.panel('iron', s * 3.39, -1.16, 0.024, 3.54, 1.73, 0.23);
    f.panel('cast', s * 3.39, -1.16, 0.036, 3.28, 1.52, 0.19);
    f.panel('carbon', s * 3.39, -1.05, 0.054, 1.8, 0.58, 0.12);
    for (let i = 0; i < 4; i++) f.panel('steel', s * 3.39, -1.24 + 0.129 * i, 0.064, 1.55, 0.047);
    f.panel('stripe', s * 3.39, -1.69, 0.058, 1.13, 0.12);
    for (const x of [1.32, 5.37, 6.83]) f.box('iron', s * x, -1.21, 0.063, 0.16, 2.4, 0.13);
  }
  for (const x of [-6.05, 0, 6.05]) {
    f.pipe('oxide', 'y', [x, -0.91, 0.027], 0.139, 1.52);
    for (const y of [-0.46, -1.47]) f.pipe('steel', 'y', [x, y, 0.023], 0.164, 0.154);
    f.box('iron', x, -1.86, 0.14, 1.1, 0.64, 0.27);
    f.panel('heat', x, -1.93, 0.281, 0.82, 0.35);
    // Inclined refractory spills finish on the molten surface. Only
    // the last few centimetres extend past the wall's base course.
    f.face('fire', [x - 0.41, -2.451, 0.47], [x + 0.41, -2.451, 0.47], [x + 0.41, -2.1, 0.28], [x - 0.41, -2.1, 0.28]);
    for (let i = -2; i <= 2; i++) f.box('carbon', x + i * 0.204, -1.93, 0.287, 0.054, 0.385, 0.057);
  }
  for (const s of signs) {
    const wall = new Frame(f.emit, f.at(7 * s, 0, 2.03), (f.turn + (s === 1 ? 3 : 1)) % 4, f.fine);
    wall.panel('iron', 0, -1.17, 0.03, 3.77, 2.15, 0.16);
    wall.panel('cast', 0, -1.16, 0.046, 3.26, 1.78, 0.2);
    wall.panel('carbon', 0, -1.14, 0.057, 2.91, 0.32);
    wall.panel('ember', 0, -1.14, 0.067, 1.4, 0.093);
    for (const j of signs) wall.box('steel', j * 1.48, -1.22, 0.072, 0.12, 2.28, 0.093);
  }
}
