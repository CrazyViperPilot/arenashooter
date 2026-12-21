import { Frame, type Finish } from './steelwork';
import type { BoxPrim, MapDef } from '../MapDef';

const signs = [-1, 1];

// The long girders ride the four columns at (±9, ±9). Keep the
// centre bay open up to the roof for both full-height pad trajectories.
function gantry(f: Frame): void {
  const railZ = 12.85;
  for (const s of signs) {
    for (const z of [9 * s, 16 * s]) {
      f.box('iron', 0, 11.84, z, 39.96, 0.32, 0.53);
      f.box('steel', 0, 10.82, z, 39.96, 0.18, 0.48);
      const count = f.fine ? 10 : 6;
      for (let i = -count; i < count; i++) {
        const y = i % 2 ? 10.83 : 11.81;
        f.beam('cast', (i * 20) / count, y, ((i + 1) * 20) / count, 22.64 - y, z, 0.17, 0.23);
      }
    }
    f.box('iron', s * 9, 11.39, 0, 0.46, 1.22, 39.98);
    f.box('steel', s * 9, 10.87, 0, 0.91, 0.18, 39.98);
    f.box('ochre', s * 9, 10.76, 0, 0.33, 0.069, 39.98);
    f.box('cast', s * 15, 11.75, 0, 0.34, 0.5, 39.9);
    for (const x of [13, 13.63]) f.pipe(x === 13 ? 'oxide' : 'iron', 'z', [s * x, 11.6, 0], 0.25, 39.9);
    for (const z of [-14, -6, 0, 6, 14]) {
      if (f.fine) f.box('steel', s * 13.32, 11.64, z, 1.46, 0.72, 0.18);
      f.box('iron', s * 14.57, 11.83, z, 10.83, 0.32, 0.31);
    }
    // End trucks on the parallel rails.
    f.box('carbon', s * 9, 10.48, railZ, 1.34, 0.56, 3.52);
    f.box('stripe', s * 9, 10.4, railZ + 1.79, 1.18, 0.22, 0.09);
    f.box('ochre', 0, 10.06, railZ + s * 0.68, 19.86, 0.85, 0.46);
    for (const y of [9.6, 10.47]) f.box('iron', 0, y, railZ + s * 0.68, 19.92, 0.12, 0.71);
    for (let i = -4; i <= 4; i++) f.box('oxide', i * 2.15, 10.03, railZ + s * 0.92, 0.15, 0.76, 0.11);
    for (const x of [-7, -2, 2, 7]) f.box('lamp', x, 9.515, railZ + s * 0.68, 1.2, 0.056, 0.17);
  }
  // Parked east of the centre line. The cheek plates carry a raised hook.
  for (const s of signs) {
    f.box('iron', 5, 9.87, railZ + s * 1.14, 2.52, 1.34, 0.32);
    f.box('ochre', 5, 9.89, railZ + s * 1.32, 2.29, 1.12, 0.16);
    f.box('stripe', 5, 9.57, railZ + s * 1.42, 2.18, 0.24, 0.06);
    f.pipe('carbon', 'y', [5 + s * 0.32, 8.69, railZ], 0.054, 1.17, 6);
  }
  f.box('iron', 5, 9.34, railZ, 2.53, 0.31, 2.28);
  f.box('ochre', 5, 8.01, railZ, 0.91, 0.42, 0.49);
  f.box('stripe', 5, 8.02, railZ, 0.83, 0.27, 0.52);
  f.beam('steel', 5, 7.87, 5.23, 7.5, railZ, 0.15, 0.18);
  f.beam('steel', 5.23, 7.54, 5.02, 7.25, railZ, 0.15, 0.18);
  f.beam('steel', 5.08, 7.26, 4.73, 7.35, railZ, 0.14, 0.18);
  f.beam('steel', 4.76, 7.32, 4.68, 7.57, railZ, 0.11, 0.18);
}

function columns(f: Frame, map: MapDef): void {
  for (const p of map.prims) {
    if (p.kind !== 'cylinder' || p.collide === false) continue;
    const [x, , z] = p.base;
    if (p.height < 4) {
      f.lathe('y', p.base, 8, [
        [0, 0.39, 'steel'],
        [0.26, 0.39, 'iron'],
        [0.33, 0.35],
      ]);
      f.lathe('y', p.base, 8, [
        [2.71, 0.35, 'steel'],
        [2.86, 0.45, 'iron'],
        [3.1, 0.45],
      ]);
      continue;
    }
    f.lathe('y', p.base, 10, [
      [0, 0.86, 'iron'],
      [0.25, 0.86, 'edge'],
      [0.31, 0.827, 'cast'],
      [1.15, 0.827, 'ochre'],
      [1.32, 0.837, 'iron'],
      [1.41, 0.8],
    ]);
    for (const y of [3.3, 6.83, 9.12]) {
      f.lathe('y', p.base, 10, [
        [y - 0.18, 0.8, 'steel'],
        [y - 0.12, 0.864, 'cast'],
        [y + 0.12, 0.864, 'edge'],
        [y + 0.18, 0.8],
      ]);
    }
    for (const s of signs) {
      f.box('steel', x + s * 0.79, 5.25, z, 0.076, 7.7, 0.16);
      f.box('cast', x, 5.25, z + s * 0.76, 0.35, 7.7, 0.081);
      f.box('carbon', x, 5.32, z + s * 0.81, 0.16, 7.72, 0.05);
      f.box('heat', x, 0.73, z + s * 0.807, 0.089, 0.53, 0.043);
      f.beam('iron', x + s * 0.54, 8.76, x + s * 1.39, 10.16, z, 0.46, 0.73);
      f.beam('iron', x + s * 1.25, 10.05, x + s * 3.13, 10.93, z, 0.42, 0.73);
      if (f.fine)
        for (const side of signs) {
          f.beam('ochre', x + s * 0.61, 8.83, x + s * 1.36, 10.12, z + side * 0.37, 0.14, 0.038);
          f.beam('ochre', x + s * 1.32, 10.1, x + s * 3.12, 10.97, z + side * 0.37, 0.14, 0.038);
        }
    }
    f.box('cast', x, 9.26, z, 1.88, 0.55, 1.81);
    f.box('iron', x, 10.58, z, 2.08, 0.41, 1.97);
  }
}

// One uninterrupted handrail per clip span. Flat spans come from the
// clips themselves, so movement openings cannot drift as posts are added.
function railing(f: Frame, p: BoxPrim): void {
  const [x, y, z] = p.min,
    [u, , v] = p.max;
  const alongX = u - x > v - z;
  const a = alongX ? x : z,
    b = alongX ? u : v;
  const n = Math.max(1, Math.ceil((b - a) / 3.18));
  function part(m: Finish, t: number, h: number, w: number, height: number, d: number): void {
    f.box(m, alongX ? t : (x + u) / 2, y + h, alongX ? (z + v) / 2 : t, alongX ? w : d, height, alongX ? d : w);
  }
  part('iron', (a + b) / 2, 1.03, b - a, 0.104, 0.103);
  part('steel', (a + b) / 2, 0.51, b - a, 0.05, 0.053);
  for (let i = 0; i <= n; i++) {
    const t = a + 0.09 + ((b - a - 0.18) * i) / n;
    part('cast', t, 0.5, 0.083, 1, 0.088);
    part('steel', t, 0.104, 0.173, 0.208, 0.183);
    if (i === 0 || i === n) {
      part('ochre', t, 0.84, 0.11, 0.23, 0.112);
      part('fire', t, 1.034, 0.165, 0.12, 0.123);
    }
  }
}

function bridge(f: Frame): void {
  for (const s of signs) {
    // The full dark web remains opaque between the flanges and braces.
    for (const y of [6.097, 6.9]) f.box('steel', 0, y, s * 1.53, 20, 0.163, 0.09);
    for (let i = -8; i < 8; i++) {
      const y = i % 2 === 0 ? 6.14 : 6.86;
      f.beam('cast', i * 1.25, y, (i + 1) * 1.25, 13 - y, s * 1.53, 0.13, 0.078);
      if (i % 2 === 0) f.box('iron', i * 1.25, 6.5, s * 1.55, 0.16, 0.91, 0.096);
    }
    if (f.fine) f.pipe('oxide', 'x', [0, 6.04, s * 1.22], 0.076, 20.18, 6);
    f.box('iron', 0, 5.964, s * 0.68, 20, 0.083, 0.22);
    for (const x of [-7.5, -2.5, 2.5, 7.5]) f.box('lamp', x, 5.91, s * 0.68, 2.12, 0.034, 0.145);
    for (const side of signs) {
      const z = 1.55 * side;
      f.box('cast', s * 10.5, 1.74, side * 1.508, 0.79, 3.2, 0.059);
      f.box('steel', s * 10.5, 0.17, side * 1.52, 1.067, 0.34, 0.082);
      f.box('heat', s * 10.5, 1.63, side * 1.548, 0.088, 0.94, 0.043);
      f.box('steel', 16.04 * s, 4.53, side * 1.602, 0.22, 0.115, 0.206);
      f.beam('steel', 16 * s, 3.5, 10 * s, 7, z, 0.21, 0.087);
      f.beam('cast', 16 * s, 3.53, 10 * s, 3.53, z, 0.16, 0.082);
      f.beam('cast', 13.5 * s, 3.54, 10.1 * s, 6.65, z, 0.17, 0.081);
      f.beam('cast', 10.1 * s, 3.62, 10.1 * s, 6.94, z, 0.17, 0.082);
      f.box('steel', 10.11 * s, 6.5, z, 0.56, 0.82, 0.106);
      f.box('stripe', 10.11 * s, 6.5, z, 0.41, 0.57, 0.12);
      for (const h of [0.51, 1.03])
        f.beam(h > 1 ? 'iron' : 'steel', 16 * s, 3.5 + h, 10 * s, 7 + h, z, h > 1 ? 0.098 : 0.05, 0.079);
      for (let i = 0; i <= 4; i++) {
        const x = s * (16 - 1.5 * i),
          y = 3.5 + (3.5 * i) / 4;
        f.box('iron', x, y + 0.49, z, 0.094, 1.035, 0.086);
        if (i === 0 || i === 4) {
          f.box('steel', x, y + 1.03, side * 1.48, 0.17, 0.121, 0.215);
          f.box('heat', x, y + 0.86, z, 0.108, 0.16, 0.093);
        }
      }
      f.beam('cast', s * 2.5, -2.48, s * 7.45, -0.01, side * 1.968, 0.139, 0.091);
    }
    f.box('iron', s * 10.47, 3.47, 0, 1.16, 0.27, 3.07);
    // Sloping channels on the two access ramps. No rails at the shortcuts.
    const ramp = new Frame(f.emit, [14 * s, 0, 12.5 * s], s === 1 ? 3 : 1, f.fine);
    for (const side of signs) {
      ramp.beam('iron', -3.4, 0.025, 3.5, 3.45, side * 2.013, 0.146, 0.067);
      ramp.beam('cast', 0.18, 1.72, 3.32, 0.11, side * 2.019, 0.13, 0.062);
      ramp.box('steel', 3.31, 1.65, side * 2.031, 0.26, 3.18, 0.074);
    }
    f.box('cast', 10.5 * s, 1.77, 0, 1.057, 3.19, 2.52);
    f.box('iron', 10.5 * s, 0.23, 0, 1.081, 0.46, 3.05);
  }
  for (let i = -4; i <= 4; i++) f.box('cast', i * 2.4, 5.958, 0, 0.167, 0.123, 3.12);
}

export function structure(f: Frame, map: MapDef): void {
  gantry(f);
  columns(f, map);
  bridge(f);
  for (const p of map.prims) {
    if (p.kind === 'box' && p.visible === false && Math.abs(p.max[1] - p.min[1] - 1.1) < 1e-6) railing(f, p);
  }
}
