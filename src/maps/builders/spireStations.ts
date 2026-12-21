import { Frame, horizontal, type Finish } from './steelwork';
import { band, lip, origin, sides, signs, tooth } from './spireParts';

// The rescue cross, capacitor bolt, shield and twin bores appear both
// on the vertical fascias and along the approaches from the bridges.
const colours: Finish[] = ['mint', 'iris', 'gold', 'chalk'];
function emblem(f: Frame, id: number, x: number, y: number, z: number, scale: number) {
  const m = colours[id];
  const stroke = (path: number[], w: number) => {
    for (let i = 2; i < path.length; i += 2) {
      f.beam(
        m,
        x + scale * path[i - 2],
        y + scale * path[i - 1],
        x + scale * path[i],
        y + scale * path[i + 1],
        z,
        w * scale,
        0,
      );
    }
  };
  if (id === 0) {
    f.panel(m, x, y, z, scale, scale * 0.32);
    for (const s of signs) f.panel(m, x, y + scale * s * 0.33, z, scale * 0.32, scale * 0.34);
  } else if (id === 1) {
    stroke([0.19, 0.5, -0.23, -0.035, 0.23, 0.035, -0.19, -0.5], 0.19);
  } else if (id === 2) {
    stroke([-0.38, 0.42, 0.38, 0.42, 0.31, -0.17, 0, -0.5, -0.31, -0.17, -0.38, 0.42], 0.14);
    f.panel(m, x, y + 0.07 * scale, z, 0.14 * scale, 0.36 * scale);
  } else {
    for (const s of signs) {
      f.panel(m, x + s * scale * 0.24, y + scale * 0.08, z, 0.31 * scale, 0.76 * scale, 0.07 * scale);
      f.panel(m, x + s * scale * 0.24, y - scale * 0.41, z, 0.38 * scale, 0.12 * scale);
    }
  }
}

function rescue(f: Frame) {
  // A central bell and a pair of white pressure vessels.
  f.lathe('y', origin, 12, [
    [-4.82, 0, 'iris'],
    [-4.68, 0.8, 'iron'],
    [-3.4, 1.31, 'slate'],
    [-1.5, 1.4],
  ]);
  for (const x of signs)
    for (const z of signs) {
      const pod: [number, number, number] = [x * 1.68, 0, z * 1.68];
      f.lathe('y', pod, f.fine ? 12 : 8, [
        [-4.26, 0, 'iron'],
        [-4.26, 0.44, 'edge'],
        [-3.87, 0.83, 'nickel'],
        [-3.13, 0.83, 'slate'],
        [-2.84, 0.83, 'nickel'],
        [-1.92, 0.83, 'steel'],
        [-1.5, 0.65],
      ]);
      f.pipe('chalk', 'y', [pod[0], -2.99, pod[2]], 0.85, 0.089, f.fine ? 12 : 8);
    }
}

function capacitor(f: Frame) {
  f.lathe('y', origin, 12, [
    [-5.37, 0, 'ion'],
    [-4.69, 0.66, 'iris'],
    [-1.5, 1.12],
  ]);
  for (let i = 0; i < 4; i++) {
    const r = 1.33 + i * 0.43;
    f.lathe('y', [0, -4.42 + i * 0.77, 0], f.fine ? 16 : 12, [
      [-0.28, 0.65, 'slate'],
      [-0.13, r, 'edge'],
      [0, r, 'iris'],
      [0.09, r, 'steel'],
      [0.22, 0.67],
    ]);
  }
}

function bastion(f: Frame) {
  f.lathe('y', origin, 8, [
    [-5.34, 0, 'iron'],
    [-3.61, 1.66, 'slate'],
    [-1.5, 2.1],
  ]);
  sides(f, 0, 0, (a) => {
    tooth(a, 0.35, [
      [-5.13, 0.19, 0.63, 'steel'],
      [-3.73, 1.48, 2.37, 'edge'],
      [-3.51, 1.63, 2.52, 'slate'],
      [-1.5, 2.18, 2.99, 'iron'],
    ]);
    for (const s of signs) {
      a.beam('brass', 0, -4.15, 1.75 * s, -2.36, 2.42, 0.32, 0.62);
      if (f.fine) a.beam('nickel', 0, -3.65, 1.75 * s, -1.86, 2.61, 0.12, 0.41);
    }
  });
}

function breech(f: Frame) {
  f.box('slate', 0, -2.06, 0, 5.83, 1.12, 3.8);
  for (const x of signs) {
    f.lathe('y', [x * 1.42, 0, 0], f.fine ? 12 : 8, [
      [-3.88, 0, 'carbon'],
      [-3.88, 0.72, 'iron'],
      [-5.92, 0.72, 'edge'],
      [-5.92, 0.98, 'steel'],
      [-5.47, 0.98, 'brass'],
      [-5.31, 0.93, 'slate'],
      [-3.41, 0.93, 'edge'],
      [-3.17, 1.18, 'iron'],
      [-2.55, 1.18],
    ]);
    if (f.fine) for (let j = 0; j < 5; j++) f.pipe('iron', 'y', [x * 1.42, -4.86 + j * 0.29, 0], 0.99, 0.12, 12);
  }
}

export function station(f: Frame, id: number) {
  [rescue, capacitor, bastion, breech][id](f);
  sides(f, 7, 7, (a, w, i) => {
    lip(a, w, i % 2 ? 3.2 : 0);
    a.panel('steel', 0, -0.86, 0.014, 6.83, 1.19, 0.22);
    a.panel('carbon', 0, -0.82, 0.021, 2.14, 1.26, 0.32);
    emblem(a, id, 0, -0.82, 0.028, 0.91);
    for (const s of signs) {
      a.panel('slate', s * 2.15, -0.84, 0.023, 1.91, 0.96, 0.14);
      for (let j = 0; j <= id; j++) a.panel(colours[id], s * (1.46 + j * 0.29), -0.84, 0.031, 0.14, 0.55);
      if (f.fine) a.number('0' + (id + 1), s * 2.78, -0.83, 0.03, 0.32, 'chalk');
    }
    const deck = horizontal(a, 0);
    if (i % 2 === 1) {
      deck.panel('slate', 0, 1.16, 0.006, 2.94, 1.88, 0.37);
      emblem(deck, id, 0, 1.16, 0.012, 1.12);
      for (const s of signs) deck.panel('brass', s * 1.26, 1.17, 0.013, 0.13, 1.36);
    } else {
      for (const s of signs) {
        deck.panel('iron', s * 2.37, 1.29, 0.006, 1.49, 1.54, 0.235);
        deck.panel('steel', s * 2.37, 1.29, 0.011, 1.33, 1.38, 0.19);
        if (f.fine) for (let j = 0; j < 5; j++) deck.panel('carbon', s * 2.37, 0.93 + j * 0.18, 0.016, 0.92, 0.086);
      }
    }
  });
  const facets = [24, 6, 8, 12][id];
  band(f, 0.007, 1.29, 0.96, 'iron', facets);
  band(f, 0.012, 1.23, 0.133, 'nickel', facets, 0.035);
  band(f, 0.015, 0.91, 0.086, 'gold', facets, 0.11);
  const deck = horizontal(f, 0);
  for (const s of signs) {
    deck.panel('slate', 0, s * 2.23, 0.007, 2.28, 1.59, 0.32);
    emblem(deck, id, 0, s * 2.23, 0.015, 1.08);
  }
}
