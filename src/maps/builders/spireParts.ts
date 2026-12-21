// Fabrication shared by the forge and its remote field generators.
import { Frame, horizontal, radial, type Finish, type Point } from './steelwork';

export const signs = [-1, 1];
export const origin: Point = [0, 0, 0];

// Cross-sections from bottom to top: height, half-width, outer radius,
// finish of the following facet. A constant back makes a closed tooth.
export function tooth(f: Frame, back: number, rows: [number, number, number, Finish][]) {
  const rim = (i: number, s: number, rear = false): Point => {
    const [y, w, r] = rows[i];
    return [s * w, y, rear ? back : r];
  };
  for (let i = 0; i + 1 < rows.length; i++) {
    const j = i + 1;
    f.face(rows[i][3], rim(i, -1), rim(i, 1), rim(j, 1), rim(j, -1));
    f.face('iron', rim(i, 1, true), rim(i, -1, true), rim(j, -1, true), rim(j, 1, true));
    for (const s of signs) {
      const side = [rim(i, s), rim(i, s, true), rim(j, s, true), rim(j, s)];
      f.face('slate', ...(s > 0 ? side : side.reverse()));
    }
  }
  for (const i of [0, rows.length - 1]) {
    const end = [rim(i, -1), rim(i, 1), rim(i, 1, true), rim(i, -1, true)];
    f.face('steel', ...(i ? end : end.reverse()));
  }
}

// Annular paint, split at the cardinal axes. Never adds a collision lip.
export function band(f: Frame, y: number, r: number, width: number, m: Finish, n = 16, gap = 0) {
  const p = (a: number, d: number): Point => [Math.sin(a) * d, y, Math.cos(a) * d];
  for (let i = 0; i < n; i++) {
    const a = ((i + gap) * Math.PI * 2) / n,
      b = ((i + 1 - gap) * Math.PI * 2) / n;
    f.face(m, p(a, r), p(b, r), p(b, r - width), p(a, r - width));
  }
}

// Return the four vertical faces of a deck. Local zero is the rim at the
// walking height. Each +Z points into space.
export function sides(f: Frame, w: number, d: number, visit: (wall: Frame, width: number, index: number) => void) {
  for (let i = 0; i < 4; i++) visit(radial(f, (i * Math.PI) / 2, (i % 2 ? w : d) / 2), i % 2 ? d : w, i);
}

export function lip(wall: Frame, w: number, opening = 0) {
  const top = horizontal(wall, 0);
  const length = (w - opening) / 2;
  for (const s of signs) {
    const x = (s * (w - length)) / 2;
    top.panel('carbon', x, 0.14, 0.006, length - 0.025, 0.28);
    top.panel('nickel', x, 0.106, 0.01, length - 0.07, 0.144);
    wall.panel('edge', x, -0.096, 0.009, length - 0.04, 0.16);
    for (const u of [0.24, length - 0.24]) {
      top.panel('chalk', s * (opening / 2 + u), 0.131, 0.014, 0.23, 0.085);
      wall.panel('chalk', s * (opening / 2 + u), -0.084, 0.014, 0.23, 0.07);
    }
  }
}

export function chevron(f: Frame, x: number, y: number, w: number, m: Finish, z: number) {
  for (const s of signs) {
    const points: Point[] = [
      [x, y, z],
      [x + s * w, y - 0.45 * w, z],
      [x + s * w, y - 0.22 * w, z],
      [x, y + 0.23 * w, z],
    ];
    f.face(m, ...(s > 0 ? points : points.reverse()));
  }
}
