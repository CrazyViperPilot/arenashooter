// Fittings of the lobby (docs/menu-lobby): arena display with its console, weapon rack, plan table, gate with the word mark,
// lockers and the light bar the menu stands on. Everything is built from the same leaning blades as the menus.
import type { BakeLight, Prim } from '../../maps/MapDef';
import { LEAN } from '../../ui/hud/tokens';
import { wordmarkRelief } from '../../ui/menu/brand';
import { bladePoly, inset, type P2, type P3, Part } from './kit';
import { cladding, facing, ROOM } from './room';

/** The large arena display on the front wall: outline in wall coordinates and distance of the pane from the wall. */
export const DISPLAY = { x: -1.22, y: 1.24, w: 3.98, h: 2.14, notch: 0.34, depth: 0.3 } as const;
export const displayPoly = (): P2[] => bladePoly(DISPLAY.x, DISPLAY.y, DISPLAY.w, DISPLAY.h, LEAN, DISPLAY.notch);

/** Weapon rack: direction (degrees to the right), distance, tilt; one row per weapon from the top down. */
export const RACK = { az: 47, dist: 3.45, tilt: 0.12, w: 1.74, foot: 0.42, h: 1.86, rows: [2.02, 1.7, 1.38, 1.06, 0.74] } as const;
/** Plan table with the hologram of the arena's floor plan. */
export const TABLE = { az: -50, dist: 3.05, h: 0.94, holo: 1.58, size: 1.15 } as const;

/** Where a weapon hangs in the coordinate system of the rack (`rackPart`). */
export const rackSlot = (row: number): P3 => [LEAN * (RACK.rows[row]! - 1.38), RACK.rows[row]! - RACK.foot, 0.17];
export function rackPart(root: Part): Part {
  return facing(root, RACK.az, RACK.dist).sub(0, RACK.foot, 0, RACK.tilt);
}

function display(root: Part): void {
  const w = facing(root, 0, ROOM.half), pane = displayPoly(), half = ROOM.half - ROOM.cut;
  // Wall around the housing: cladding on the left, deep plates behind the display.
  cladding(w, half, -half, -1.25, 0.42, 3.3, 2);
  w.face('wallDeep', [-1.25, 0.42, 0], [half, 0.42, 0], [half, 3.3, 0], [-1.25, 3.3, 0]);
  const rim = inset(pane, -0.03);
  w.band('black', pane, 0.03, 0, DISPLAY.depth + 0.02);
  w.band('steelDeep', rim, 0.085, 0, DISPLAY.depth + 0.09, 'carbon');
  w.band('steel', inset(rim, -0.085), 0.022, 0, DISPLAY.depth + 0.115);
  // Shear plates at both ends, as if the display had been slid into the wall.
  w.plate('steelPale', bladePoly(2.98, 0.62, 0.22, 0.52, LEAN, 0), 0, 0.12, 'steelDeep');
  // Lines in the arena's colour on the lower edge of the housing.
  for (const [x, l] of [[-1.1, 0.9], [-0.14, 0.3], [1.66, 0.62]] as const) w.plate('signal', bladePoly(x, DISPLAY.y - 0.088, l, 0.032, LEAN, 0), DISPLAY.depth + 0.09, DISPLAY.depth + 0.094);
  // Emblem side: three narrow blades instead of a second picture.
  for (let i = 0; i < 3; i++) w.plate(i === 0 ? 'signal' : 'signalDim', bladePoly(-2.75 + i * 0.2, 1.35, 0.4, 1.5, LEAN, 0), 0.055, 0.06);
  desk(w);
}

/** Desk below the display: sloped top with keys and three small panes. */
function desk(w: Part): void {
  const x0 = -0.95, x1 = 2.75, back = 0.12, front = 0.98, low = 0.72, high = 1.0;
  w.face('steel', [x0, low, front], [x1, low, front], [x1, high, back], [x0, high, back]);
  w.face('steelDeep', [x0, low - 0.14, front - 0.03], [x1, low - 0.14, front - 0.03], [x1, low, front], [x0, low, front]);
  w.face('cyanSoft', [x0 + 0.05, low - 0.05, front - 0.005], [x1 - 0.05, low - 0.05, front - 0.005], [x1 - 0.05, low - 0.035, front], [x0 + 0.05, low - 0.035, front]);
  w.face('carbon', [x0, low - 0.14, back], [x1, low - 0.14, back], [x1, low - 0.14, front - 0.03], [x0, low - 0.14, front - 0.03]);
  for (const [x, s] of [[x0, -1], [x1, 1]] as const) {
    const side: P3[] = [[x, low - 0.14, back], [x, low - 0.14, front - 0.03], [x, low, front], [x, high, back]];
    w.face('steelDeep', ...(s < 0 ? side : side.reverse()));
  }
  for (const x of [-0.6, 0.9, 2.3]) {
    const leg = w.sub(x, 0, 0);
    leg.plate('steelDeep', [[-0.11, ROOM.gap], [0.11, ROOM.gap], [0.07, low - 0.14], [-0.07, low - 0.14]], 0.24, 0.62, 'carbon');
  }
  // Coordinates on the slope: x along the desk, y up the slope.
  const top = w.sub(0, low, front, Math.atan2(front - back, high - low));
  for (const [x, f] of [[-0.55, 'cyanDim'], [0.66, 'cyanDim'], [1.88, 'cyanDim']] as const) {
    const p = bladePoly(x, 0.42, 0.72, 0.36, LEAN, 0.05);
    top.band('carbon', p, 0.025, 0, 0.02);
    top.plate(f, p, 0, 0.004);
    top.bar('cyanSoft', x + 0.1, 0.5, x + 0.5, 0.5, 0.016, 0.004, 0.008);
    top.bar('cyanSoft', x + 0.12, 0.57, x + 0.38, 0.57, 0.016, 0.004, 0.008);
    top.bar('ink', x + 0.14, 0.66, x + 0.3, 0.66, 0.026, 0.004, 0.008);
  }
  for (let r = 0; r < 2; r++) for (let i = 0; i < 17; i++) {
    const x = x0 + 0.22 + i * 0.2 + r * 0.03, lit = (i * 5 + r * 3) % 11 === 0;
    top.plate(lit ? 'amber' : (i * 7 + r) % 9 === 0 ? 'cyanSoft' : 'steelPale', bladePoly(x, 0.12 + r * 0.12, 0.13, 0.075, LEAN, 0), 0, 0.022, 'carbon');
  }
}

function rack(root: Part): void {
  const base = facing(root, RACK.az, RACK.dist), r = rackPart(root), w = RACK.w, h = RACK.h;
  // Foot on the deck.
  base.plate('steelDeep', [[-w / 2 - 0.06, 0], [w / 2 + 0.06, 0], [w / 2 - 0.02, 0.2], [-w / 2 + 0.02, 0.2]], -0.42, 0.24, 'carbon');
  base.plate('steel', [[-w / 2 + 0.16, 0.2], [w / 2 - 0.16, 0.2], [w / 2 - 0.3, RACK.foot + 0.05], [-w / 2 + 0.3, RACK.foot + 0.05]], -0.3, 0.08, 'steelDeep');
  base.face('cyanSoft', [-w / 2 + 0.05, 0.1, 0.243], [w / 2 - 0.05, 0.1, 0.243], [w / 2 - 0.05, 0.115, 0.243], [-w / 2 + 0.05, 0.115, 0.243]);
  // Back plate, leaning edges.
  const s = LEAN * h, plate = bladePoly(-w / 2 - s / 2, 0, w + s, h, LEAN, 0.16);
  r.plate('carbon', plate, -0.05, 0, 'steelDeep', true);
  r.band('steel', plate, 0.035, -0.07, 0.03, 'steelDeep');
  RACK.rows.forEach((y, i) => {
    const [x, v] = rackSlot(i), a = x - w / 2 + 0.1, b = x + w / 2 - 0.1;
    // Shelf line with light, number blade, two brackets.
    r.plate('dark', bladePoly(a, v - 0.135, b - a, 0.255, LEAN, 0.05), 0, 0.014, 'steelDeep');
    r.plate('lampSoft', bladePoly(a + 0.2, v - 0.15, b - a - 0.24, 0.014, LEAN, 0), 0, 0.03);
    digit(r.sub(a + 0.11, v - 0.05, 0.016), i + 1, 0.1);
    for (const k of [-0.22, 0.2]) r.box('steelPale', x + k - 0.012, v - 0.05, 0.014, x + k + 0.012, v + 0.0, 0.15, 'steelDeep');
  });
}

/** Stencil digit 1..5 (or 6) with the slope of the typeface; `h` = height. */
function digit(p: Part, n: number, h: number): void {
  const segments = [0x24, 0x5d, 0x6d, 0x2e, 0x6b, 0x7b][n - 1]!, w = h * 0.52, t = h * 0.15;
  const pt = (x: number, y: number): P2 => [(x * w) + LEAN * y * h, y * h];
  for (let j = 0; j < 7; j++) {
    if ((segments & (1 << j)) === 0) continue;
    // Bit order: top, top left, top right, middle, bottom left, bottom right, bottom.
    const [a, b] = ([[[0, 1], [1, 1]], [[0, 0.5], [0, 1]], [[1, 0.5], [1, 1]], [[0, 0.5], [1, 0.5]], [[0, 0], [0, 0.5]], [[1, 0], [1, 0.5]], [[0, 0], [1, 0]]] as const)[j]!;
    const u = pt(...(a as readonly [number, number] as P2)), v = pt(...(b as readonly [number, number] as P2));
    p.bar('ink', u[0], u[1], v[0], v[1], t, 0, 0, t / 2);
  }
}

function table(root: Part): void {
  const d = facing(root, TABLE.az, TABLE.dist), h = TABLE.h, p = 0.5;
  d.lathe(8, [[0, 0.62, 'steelDeep'], [0.1, 0.62, 'steelPale'], [0.14, 0.5, 'carbon'], [0.4, 0.34, 'carbon'], [h - 0.22, 0.4, 'steel'], [h - 0.16, 0.74, 'steelDeep'], [h - 0.06, 0.8, 'steelPale'], [h, 0.76, 'steel'], [h, 0.6, 'black'], [h - 0.05, 0.56, 'black'], [h - 0.05, 0]], p);
  d.lathe(8, [[h - 0.13, 0.775, 'cyan'], [h - 0.105, 0.785]], p);
  d.lathe(8, [[h - 0.049, 0.54, 'cyan'], [h - 0.049, 0.5]], p);
  d.lathe(8, [[h - 0.049, 0.3, 'cyanSoft'], [h - 0.049, 0.27]], p);
  for (let i = 0; i < 4; i++) {
    const a = ((i * 90 + 45) * Math.PI) / 180, fin = d.based((x, y, z) => d.at(Math.cos(a) * x + Math.sin(a) * z, y, -Math.sin(a) * x + Math.cos(a) * z));
    fin.plate('steel', [[-0.05, 0.1], [0.05, 0.1], [0.05, h - 0.2], [-0.05, h - 0.2]], 0.3, 0.5, 'steelDeep');
  }
}

/** Gate behind the player, with the word mark above it. */
function gate(root: Part): void {
  const w = facing(root, 180, ROOM.half), half = ROOM.half - ROOM.cut, o = 1.45, h = 2.75, s = LEAN * h;
  cladding(w, half, -half, -o - 0.35, 0.42, 3.3, 1);
  cladding(w, half, o + 0.35, half, 0.42, 3.3, 1);
  w.face('wallDeep', [-o - 0.35, h + 0.2, 0], [o + 0.35, h + 0.2, 0], [o + 0.35, 3.3, 0], [-o - 0.35, 3.3, 0]);
  const opening: P2[] = [[-o, 0], [o, 0], [o, h - 0.3], [o - 0.3, h], [-o + 0.3, h], [-o, h - 0.3]];
  w.band('steelDeep', opening, 0.24, 0, 0.34, 'carbon');
  w.band('steel', inset(opening, -0.24), 0.09, 0, 0.28);
  // Two leaves meeting in a leaning joint.
  const left: P2[] = [[-o, 0], [-s / 2 - 0.012, 0], [s / 2 - 0.012, h], [-o + 0.3, h], [-o, h - 0.3]];
  const right: P2[] = [[-s / 2 + 0.012, 0], [o, 0], [o, h - 0.3], [o - 0.3, h], [s / 2 + 0.012, h]];
  w.face('black', [-o, 0, 0.04], [o, 0, 0.04], [o, h, 0.04], [-o, h, 0.04]);
  for (const leaf of [left, right]) {
    w.plate('dark', leaf, 0.05, 0.1, 'steelDeep');
    w.plate('steelDeep', inset(leaf, 0.13), 0.1, 0.13, 'carbon');
  }
  for (const [x, y, l] of [[-1.1, 0.62, 0.75], [-1.02, 1.9, 0.95], [0.32, 0.62, 0.8], [0.6, 1.9, 0.5]] as const) w.plate('carbon', bladePoly(x, y, l, 0.2, LEAN, 0.05), 0.13, 0.145);
  // Lock with a signal light: closed until a match starts.
  const lock = w.sub(0, 1.3, 0.13);
  lock.plate('steel', bladePoly(-0.34, -0.2, 0.68, 0.4, LEAN, 0.08), 0, 0.06, 'steelDeep');
  lock.plate('amber', bladePoly(-0.17, -0.03, 0.34, 0.06, LEAN, 0), 0.06, 0.066);
  // Threshold over the gap.
  w.face('carbon', [-o, 0.0, 1.62], [o, 0.0, 1.62], [o, 0.0, 0.05], [-o, 0.0, 0.05]);
  for (const x of [-1, 1]) w.plate('steel', x < 0 ? [[-o - 0.08, -0.12], [-o, -0.12], [-o, 0.06], [-o - 0.08, 0.06]] : [[o, -0.12], [o + 0.08, -0.12], [o + 0.08, 0.06], [o, 0.06]], 0.05, 1.62, 'steelDeep');
  // Word mark on the frieze.
  const m = wordmarkRelief(), k = 0.36, x0 = (-m.width * k) / 2 - 0.03, sign = w.sub(x0, 3.555, 0.03);
  const on = sign.based((x, y, z) => sign.at(x * k, y * k, z));
  for (const [outline, ...holes] of m.letters) on.relief('ink', outline!, holes, 0, 0.05, 'steelDeep');
  for (const line of m.lines) for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    on.bar('cyan', a[0], a[1], b[0], b[1], m.stroke, 0, 0.05, i > 1 && i < line.length - 1 ? m.stroke * 0.2 : m.stroke * 0.1);
  }
}

/** Fighters' lockers on the two rear diagonals. */
function lockers(root: Part): void {
  for (const az of [135, 225]) {
    const w = facing(root, az, (2 * ROOM.half - ROOM.cut) / Math.SQRT2);
    for (let i = 0; i < 3; i++) {
      const x = -1.14 + i * 0.77, door = w.sub(x, 0.02, 0.05), n = az === 135 ? i + 1 : i + 4;
      door.box('steelDeep', 0, 0, 0, 0.74, 2.42, 0.4, 'carbon');
      door.plate('steel', bladePoly(0.05, 0.08, 0.64, 2.26, 0, 0.12), 0.4, 0.43, 'steelDeep');
      door.plate('carbon', bladePoly(0.14, 1.72, 0.42, 0.38, LEAN, 0.05), 0.43, 0.44);
      if (n <= 6) digit(door.sub(0.28, 1.81, 0.442), n, 0.2);
      for (let k = 0; k < 4; k++) door.plate('black', bladePoly(0.18, 0.34 + k * 0.08, 0.38, 0.03, LEAN, 0), 0.43, 0.432);
      door.plate((i + az) % 2 === 0 ? 'cyanSoft' : 'amberDim', [[0.6, 0.95], [0.625, 0.95], [0.625, 1.3], [0.6, 1.3]], 0.43, 0.445);
    }
  }
}

/** Light bar in the deck: the menu stands in the air above it. */
function projector(root: Part): void {
  root.plate('steelDeep', [[-0.95, 0], [0.95, 0], [0.89, 0.05], [-0.89, 0.05]], -1.99, -1.81, 'steel', true);
  root.face('steel', [-0.89, 0.05, -1.81], [0.89, 0.05, -1.81], [0.89, 0.05, -1.99], [-0.89, 0.05, -1.99]);
  root.face('cyan', [-0.8, 0.052, -1.89], [0.8, 0.052, -1.89], [0.8, 0.052, -1.91], [-0.8, 0.052, -1.91]);
}

export function fittings(root: Part): void {
  display(root);
  rack(root);
  table(root);
  gate(root);
  lockers(root);
  projector(root);
}

const polar = (az: number, d: number, y: number): [number, number, number] => [Math.sin((az * Math.PI) / 180) * d, y, -Math.cos((az * Math.PI) / 180) * d];

export function fittingPrims(): Prim[] {
  const obb = (az: number, d: number, y0: number, y1: number, half: number, depth: number): Prim => (
    { kind: 'obb', mat: 'metal', center: polar(az, d, (y0 + y1) / 2), half: [half, (y1 - y0) / 2, depth], yawDeg: -az });
  const wide = (2 * ROOM.half - ROOM.cut) / Math.SQRT2;
  return [
    { kind: 'box', mat: 'metal', min: [-0.95, 0.6, -ROOM.half + 0.1], max: [2.75, 0.85, -ROOM.half + 0.9] },
    obb(RACK.az, RACK.dist + 0.16, 0.1, 2.2, RACK.w / 2, 0.03),
    { kind: 'cylinder', mat: 'metal', base: polar(TABLE.az, TABLE.dist, 0), radius: 0.4, height: TABLE.h - 0.2, sides: 8 },
    { kind: 'cylinder', mat: 'metal', base: polar(TABLE.az, TABLE.dist, TABLE.h - 0.18), radius: 0.72, height: 0.1, sides: 8 },
    obb(135, wide - 0.25, 0, 2.4, 1.13, 0.17), obb(225, wide - 0.25, 0, 2.4, 1.13, 0.17),
  ];
}

export function fittingLights(): BakeLight[] {
  const front = -ROOM.half;
  return [
    // The display lights desk and deck.
    { pos: [0.1, 2.0, front + 0.75], color: 0xbfd4ff, intensity: 1.1, range: 2.9 },
    { pos: [2.0, 2.0, front + 0.75], color: 0xbfd4ff, intensity: 1.1, range: 2.9 },
    // Rack: a lamp above and in front of it.
    { pos: polar(RACK.az, RACK.dist - 0.75, 2.75), color: 0xeef4ff, intensity: 1.5, range: 3.0 },
    { pos: polar(RACK.az, RACK.dist - 0.7, 0.9), color: 0xdfeaff, intensity: 0.5, range: 1.8 },
    // Hologram.
    { pos: polar(TABLE.az, TABLE.dist, TABLE.holo), color: 0x35d6ff, intensity: 1.3, range: 2.4 },
    // Warm light at the gate, so the way out differs from the front.
    { pos: [-0.9, 2.5, -front - 0.85], color: 0xffb066, intensity: 0.7, range: 2.8 },
    { pos: [0.9, 2.5, -front - 0.85], color: 0xffb066, intensity: 0.7, range: 2.8 },
  ];
}
