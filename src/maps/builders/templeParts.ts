// Masonry, balustrades, signs and wind fittings shared by the halls of the GALE TEMPLE. Everything here is decoration:
// no colliders, no effect on navigation. Heights and radii in metres; a wall frame has +Z pointing into the room.
import { Frame, horizontal, radial, type Finish, type Point } from './steelwork';

export const signs = [-1, 1] as const;

/** Exact quarter turns: (x, z) -> (-z, x), the same rotation as the collision shell in `temple.ts`. */
export function spin(f: Frame, k: number): Frame {
  const turned = ([x, y, z]: Point): Point => {
    for (let i = 0; i < k; i++) [x, z] = [-z, x];
    return [x, y, z];
  };
  return new Frame((m, t, p, v) => f.emit(m, t, p.map((q) => turned(f.at(...q))), v), [0, 0, 0], 0, f.fine);
}

/** Frame on a wall or at a point; `turn` as in `Frame` (0 faces +z, 1 +x, 2 -z, 3 -x). */
export const place = (f: Frame, x: number, y: number, z: number, turn = 0): Frame =>
  new Frame((m, t, p, v) => f.emit(m, t, p.map((q) => f.at(...q)), v), [x, y, z], turn, f.fine);

/** Moulding along a wall, split every ~2.6 m so that the baked light can follow the wall behind it. */
export function course(f: Frame, m: Finish, x0: number, x1: number, y: number, h: number, d: number, ends = false): void {
  const n = Math.max(1, Math.round((x1 - x0) / (f.fine ? 2.6 : 4.5)));
  const at = (i: number): number => x0 + ((x1 - x0) * i) / n;
  for (let i = 0; i < n; i++) {
    const a = at(i), b = at(i + 1);
    f.face(m, [a, y, d], [b, y, d], [b, y + h, d], [a, y + h, d]);
    f.face(m, [a, y + h, d], [b, y + h, d], [b, y + h, 0], [a, y + h, 0]);
    if (y > 0.6) f.face(m, [a, y, 0], [b, y, 0], [b, y, d], [a, y, d]);
  }
  if (!ends) return;
  f.face(m, [x0, y, 0], [x0, y, d], [x0, y + h, d], [x0, y + h, 0]);
  f.face(m, [x1, y, d], [x1, y, 0], [x1, y + h, 0], [x1, y + h, d]);
}

/** Upright strip on a wall: front and the two cheeks, for jambs whose ends meet other stones. */
export function jamb(f: Frame, m: Finish, x: number, y0: number, y1: number, w: number, d: number): void {
  const l = x - w / 2, r = x + w / 2;
  f.face(m, [l, y0, d], [r, y0, d], [r, y1, d], [l, y1, d]);
  f.face(m, [r, y0, d], [r, y0, 0], [r, y1, 0], [r, y1, d]);
  f.face(m, [l, y0, 0], [l, y0, d], [l, y1, d], [l, y1, 0]);
}

/** Box on a wall without its back face; `open` also drops the bottom (standing on a floor). */
export function block(f: Frame, m: Finish, x: number, y0: number, y1: number, w: number, d: number, z = 0, open = false): void {
  const l = x - w / 2, r = x + w / 2, k = z + d;
  f.face(m, [l, y0, k], [r, y0, k], [r, y1, k], [l, y1, k]);
  f.face(m, [r, y0, k], [r, y0, z], [r, y1, z], [r, y1, k]);
  f.face(m, [l, y0, z], [l, y0, k], [l, y1, k], [l, y1, z]);
  f.face(m, [l, y1, k], [r, y1, k], [r, y1, z], [l, y1, z]);
  if (!open) f.face(m, [l, y0, z], [r, y0, z], [r, y0, k], [l, y0, k]);
}

/** Wall pier with foot and capital, up to the springing of a rib. */
export function pier(f: Frame, x: number, y0: number, y1: number, w = 0.8, d = 0.11): void {
  block(f, 'pale', x, y0, y0 + 0.42, w + 0.16, d + 0.02, 0, true);
  const n = f.fine ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const a = y0 + 0.42 + ((y1 - y0 - 0.86) * i) / n, b = y0 + 0.42 + ((y1 - y0 - 0.86) * (i + 1)) / n;
    f.face('stone', [x - w / 2, a, d], [x + w / 2, a, d], [x + w / 2, b, d], [x - w / 2, b, d]);
    for (const s of signs) {
      const side: Point[] = [[x + (s * w) / 2, a, d], [x + (s * w) / 2, a, 0], [x + (s * w) / 2, b, 0], [x + (s * w) / 2, b, d]];
      f.face('stone', ...(s > 0 ? side : side.reverse()));
    }
  }
  // Capital: a splayed block under a bronze band.
  f.box('bronze', x, y1 - 0.4, d / 2 + 0.02, w + 0.05, 0.09, d + 0.04, false);
  const l = x - w / 2, r = x + w / 2, k = 0.3;
  f.face('pale', [l, y1 - 0.34, d], [r, y1 - 0.34, d], [r + 0.08, y1, d + k], [l - 0.08, y1, d + k]);
  f.face('pale', [r, y1 - 0.34, d], [r, y1 - 0.34, 0], [r + 0.08, y1, 0], [r + 0.08, y1, d + k]);
  f.face('pale', [l, y1 - 0.34, 0], [l, y1 - 0.34, d], [l - 0.08, y1, d + k], [l - 0.08, y1, 0]);
}

/** Point on a full, four-centred arch, t = 0 (spring) .. 1 (crown): wide haunches leave head room for off-centre flights. */
export function archPoint(half: number, spring: number, crown: number, t: number): readonly [number, number] {
  const a = (t * Math.PI) / 2;
  return [half * Math.max(0, Math.cos(a)) ** 0.62, spring + (crown - spring) * Math.sin(a) ** 0.62];
}

/** Stone rib across a passage: local X spans the passage, `half` wide, from `spring` to `crown` under a roof at `top`. */
export function rib(f: Frame, half: number, spring: number, crown: number, top: number, depth = 0.7): void {
  const n = f.fine ? 5 : 3;
  const pts = Array.from({ length: n + 1 }, (_, i) => archPoint(half, spring, crown, i / n));
  for (const s of signs) {
    for (const q of signs) { // both faces, as a fan from the corner between wall and roof
      const z = (q * depth) / 2;
      for (let i = 0; i <= n; i++) {
        const [ax, ay] = pts[i]!, [bx, by] = pts[i + 1] ?? [0, top];
        const tri: Point[] = [[s * half, top, z], [s * ax, ay, z], [s * bx, by, z]];
        f.face('stone', ...(s * q > 0 ? tri.reverse() : tri));
      }
    }
    for (let i = 0; i < n; i++) {
      const [ax, ay] = pts[i]!, [bx, by] = pts[i + 1]!;
      const under: Point[] = [[s * ax, ay, -depth / 2], [s * ax, ay, depth / 2], [s * bx, by, depth / 2], [s * bx, by, -depth / 2]];
      f.face('pale', ...(s > 0 ? under : under.reverse()));
    }
  }
  // Keystone with a bronze boss.
  f.box('pale', 0, crown + 0.02, 0, 0.5, 0.34, depth + 0.12, true);
  if (f.fine) for (const q of signs) radial(f, q > 0 ? 0 : Math.PI).panel('gilt', 0, crown + 0.02, depth / 2 + 0.066, 0.24, 0.24, 0.07);
}

/** Turned dressing for an eight-sided collision column of radius `r` and height `h`. */
export function column(f: Frame, x: number, z: number, r: number, h: number): void {
  const c: Point = [x, 0, z];
  f.lathe('y', c, 8, f.fine ? [[0, r + 0.15, 'pale'], [0.2, r + 0.15, 'pale'], [0.36, r + 0.02]] : [[0, r + 0.16, 'pale'], [0.4, r + 0.02]]);
  f.lathe('y', c, 8, [[h - 0.6, r + 0.012, 'pale'], [h - 0.16, r + 0.26, 'pale'], [h, r + 0.26]]);
  if (f.fine) f.lathe('y', c, 8, [[h - 0.78, r + 0.02, 'gilt'], [h - 0.6, r + 0.03]]);
}

/** One vertical face at z = side * d, visible from that side. */
function slab(f: Frame, m: Finish, x0: number, x1: number, y0: number, y1: number, d: number, side: number): void {
  const p: Point[] = [[x0, y0, side * d], [x1, y0, side * d], [x1, y1, side * d], [x0, y1, side * d]];
  f.face(m, ...(side > 0 ? p : p.reverse()));
}

/** Bronze balustrade above a stone kerb, from x0 to x1 in a frame whose origin is the walking level. 1.1 m high. */
export function balustrade(f: Frame, x0: number, x1: number): void {
  const w = x1 - x0;
  for (const s of signs) slab(f, 'pale', x0, x1, 0, 0.18, 0.1, s);
  f.face('pale', [x0, 0.18, 0.1], [x1, 0.18, 0.1], [x1, 0.18, -0.1], [x0, 0.18, -0.1]);
  for (const s of signs) slab(f, 'gilt', x0, x1, 1.01, 1.1, 0.075, s);
  f.face('gilt', [x0, 1.1, 0.075], [x1, 1.1, 0.075], [x1, 1.1, -0.075], [x0, 1.1, -0.075]);
  if (f.fine) f.face('bronze', [x0, 1.01, -0.075], [x1, 1.01, -0.075], [x1, 1.01, 0.075], [x0, 1.01, 0.075]);
  const n = Math.max(1, Math.round(w / (f.fine ? 1.15 : 2.2)));
  for (let i = 0; i <= n; i++) {
    const end = i === 0 || i === n;
    const s = end ? 0.17 : 0.07;
    const x = Math.min(x1 - s / 2, Math.max(x0 + s / 2, x0 + (w * i) / n));
    if (end) {
      f.lathe('y', [x, 0, 0], 4, [[0, 0.1, 'verdigris'], [1.16, 0.1]]);
      f.face('gilt', [x - 0.1, 1.16, 0], [x, 1.16, 0.1], [x + 0.1, 1.16, 0], [x, 1.16, -0.1]);
    } else {
      const blade: Point[] = [[x - 0.045, 0.18, 0], [x + 0.045, 0.18, 0], [x + 0.045, 1.01, 0], [x - 0.045, 1.01, 0]];
      f.face('bronze', ...blade);
      f.face('bronze', ...blade.slice().reverse());
    }
  }
  if (f.fine) for (const s of signs) slab(f, 'bronze', x0, x1, 0.57, 0.63, 0.012, s);
}

/** Sloped handrail beside a stair flight, seen from both sides. */
export function handrail(f: Frame, x0: number, y0: number, x1: number, y1: number): void {
  f.beam('bronze', x0, y0 + 1.03, x1, y1 + 1.03, 0, 0.1, 0.1);
  f.beam('verdigris', x0, y0 + 0.12, x1, y1 + 0.12, 0, 0.18, 0.09);
  const n = Math.max(2, Math.round(Math.abs(x1 - x0) / (f.fine ? 0.95 : 1.6)));
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n;
    f.box(i % n ? 'bronze' : 'verdigris', x, y + 0.56, 0, i % n ? 0.05 : 0.14, 1, i % n ? 0.05 : 0.12, true);
  }
}

/** Lantern on a ceiling at height y (visible from below and from the sides). */
export function lantern(f: Frame, x: number, y: number, z: number): void {
  const g = place(f, x, y, z);
  horizontal(g, -0.18, true).panel('sunlamp', 0, 0, 0, 0.34, 0.34);
  g.lathe('y', [0, 0, 0], 4, [[-0.19, 0.27, 'gilt'], [0, 0.36]]);
}

/** Painted frieze centred on `y`: a row of lozenges between two dark lines. */
export function frieze(f: Frame, m: Finish, x0: number, x1: number, y: number): void {
  const n = Math.round((x1 - x0) / (f.fine ? 0.62 : 1.3)), w = (x1 - x0) / n, r = w * 0.4;
  for (let i = 0; i < n; i++) {
    const x = x0 + w * (i + 0.5);
    f.face(m, [x - r, y, 0.014], [x, y - 0.24, 0.014], [x + r, y, 0.014], [x, y + 0.24, 0.014]);
  }
  if (f.fine) for (const s of signs) f.panel('umber', (x0 + x1) / 2, y + s * 0.34, 0.012, x1 - x0, 0.08);
}

/** Coffers in the stone soffit of a deck: sunk field with a raised panel, `nx` x `nz` over the rectangle. */
export function coffers(f: Frame, x0: number, x1: number, z0: number, z1: number, y: number, nx: number, nz: number): void {
  const w = (x1 - x0) / nx, d = (z1 - z0) / nz;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const g = horizontal(place(f, x0 + w * (i + 0.5), 0, z0 + d * (j + 0.5)), y, true);
    g.panel(f.fine ? 'umber' : 'shade', 0, 0, 0.006, w - 0.42, d - 0.42, f.fine ? 0.16 : 0);
    if (f.fine) g.panel('stone', 0, 0, 0.012, w - 0.66, d - 0.66, 0.12);
  }
}

// --- signs --------------------------------------------------------------------------------------------------------------
/** One mark per room: 0 turbine (three blades), 1 cistern (waves), 2 archive (stacked tablets), 3 bell. */
export function glyph(f: Frame, id: number, x: number, y: number, z: number, size: number, m: Finish): void {
  const s = size / 2;
  const quad = (...p: [number, number][]): void => f.face(m, ...p.map(([u, v]): Point => [x + u * s, y + v * s, z]));
  if (id === 0) {
    for (let i = 0; i < 3; i++) {
      const a = (i * 2 * Math.PI) / 3 + Math.PI / 2;
      const p = (r: number, t: number): [number, number] => [r * Math.cos(a + t), r * Math.sin(a + t)];
      quad(p(0.14, 0), p(0.62, -0.42), p(1, -0.12), p(0.95, 0.3));
    }
  } else if (id === 1) {
    for (const v of [-0.55, 0, 0.55]) {
      for (let i = 0; i < 4; i++) {
        const a = -0.95 + i * 0.475, b = a + 0.475, up = i % 2 ? 0.2 : -0.2;
        quad([a, v - up - 0.11], [b, v + up - 0.11], [b, v + up + 0.11], [a, v - up + 0.11]);
      }
    }
  } else if (id === 2) {
    for (const [v, w] of [[-0.68, 0.95], [-0.2, 0.7], [0.28, 0.95], [0.76, 0.5]] as const) quad([-w, v - 0.16], [w, v - 0.16], [w, v + 0.16], [-w, v + 0.16]);
  } else {
    quad([-0.9, -0.52], [0.9, -0.52], [0.62, -0.18], [-0.62, -0.18]);
    quad([-0.62, -0.18], [0.62, -0.18], [0.46, 0.62], [-0.46, 0.62]);
    quad([-0.46, 0.62], [0.46, 0.62], [0.16, 0.95], [-0.16, 0.95]);
    quad([-0.17, -0.95], [0.17, -0.95], [0.17, -0.64], [-0.17, -0.64]);
  }
}

export const CLOTH: readonly Finish[] = ['ochreCloth', 'indigo', 'oxblood', 'ivory'];
const INKS: readonly Finish[] = ['basalt', 'ivory', 'ivory', 'basalt'];

/** Woven banner in the colour of a room, with its mark; the top edge hangs from a bronze rod at y1. */
export function banner(f: Frame, id: number, x: number, y0: number, y1: number, w: number): void {
  const l = x - w / 2, m = CLOTH[id]!;
  const n = f.fine ? 3 : 2;
  for (let i = 0; i < n; i++) { // shallow folds, so the cloth does not read as a painted board
    const a = l + (w * i) / n, b = l + (w * (i + 1)) / n;
    const za = 0.05 + (i % 2) * 0.05, zb = 0.05 + ((i + 1) % 2) * 0.05;
    const drop = (u: number): number => y0 - w * 0.32 * (1 - Math.abs((u - x) / (w / 2)));
    f.face(m, [a, drop(a), za], [b, drop(b), zb], [b, y1, zb], [a, y1, za]);
  }
  f.box('bronze', x, y1, 0.09, w + 0.3, 0.09, 0.12, false);
  for (const s of signs) f.panel('gilt', x + s * (w / 2 - 0.07), (y0 + y1) / 2 + 0.1, 0.112, 0.05, y1 - y0 - 0.5);
  glyph(f, id, x, y0 + (y1 - y0) * 0.56, 0.114, w * 0.62, INKS[id]!);
  if (f.fine) f.panel('gilt', x, y0 + (y1 - y0) * 0.56 - w * 0.55, 0.113, w * 0.6, 0.05);
}

/** Round bronze plate with a room mark. */
export function medallion(f: Frame, id: number, x: number, y: number, r: number): void {
  const n = f.fine ? 12 : 8;
  f.lathe('z', [x, y, 0], n, [[0, r, 'bronze'], [0.09, r * 0.96, 'gilt'], [0.05, r * 0.8, 'soot'], [0.05, 0]]);
  glyph(f, id, x, y, 0.058, r * 1.12, 'ivory');
}

// --- wind machinery -----------------------------------------------------------------------------------------------------
/** Chevron on a floor plane, local +Y is the direction of flight. */
export function arrow(f: Frame, x: number, y: number, w: number, m: Finish, z = 0.012, t = 0.34): void {
  for (const s of signs) {
    const p: Point[] = [[x, y, z], [x + s * w, y - 0.7 * w, z], [x + s * w, y - 0.7 * w - t, z], [x, y - t, z]];
    f.face(m, ...(s > 0 ? p.reverse() : p));
  }
}

/** Flat ring segment band on a floor plane. */
export function ring(f: Frame, y: number, r: number, w: number, m: Finish, n: number, gap = 0): void {
  const p = (a: number, d: number): Point => [Math.sin(a) * d, y, Math.cos(a) * d];
  for (let i = 0; i < n; i++) {
    const a = ((i + gap) * 2 * Math.PI) / n, b = ((i + 1 - gap) * 2 * Math.PI) / n;
    f.face(m, p(a, r), p(b, r), p(b, r - w), p(a, r - w));
  }
}

/** Landing field: jade corner brackets around a 3 x 3 m square and two arcs pointing along the flight (`yaw`). */
export function landing(f: Frame, yaw: number, half = 1.5): void {
  const g = horizontal(radial(f, yaw), 0);
  for (const sx of signs) for (const sy of signs) {
    g.panel('jade', sx * (half - 0.27), sy * (half - 0.05), 0.013, 0.54, 0.09);
    g.panel('jade', sx * (half - 0.05), sy * (half - 0.32), 0.013, 0.09, 0.45);
  }
  arrow(g, 0, 0.75, 0.42, 'jadeDim', 0.013, 0.16);
  arrow(g, 0, 0.35, 0.42, 'jadeDim', 0.013, 0.16);
}

/** Wall fan in a deep bronze housing. The blades use the glow slot and turn in the vertex stage: keep them between 0.04
 *  and 0.44 m off an outer wall and within 1.84 m of the hub (`SPIN_GLSL` in render/materials.ts). */
export function wallFan(f: Frame, r = 1.8): void {
  const n = f.fine ? 14 : 10;
  f.lathe('z', [0, 0, 0], n, [[0, r + 0.52, 'pale'], [0.16, r + 0.3, 'bronze'], [0.5, r + 0.22, 'gilt'], [0.5, r + 0.05, 'gunmetal'], [0.03, r + 0.04, 'soot'], [0.03, 0]]);
  const blades = 9;
  for (let i = 0; i < blades; i++) {
    const a = (i * 2 * Math.PI) / blades;
    const p = (d: number, t: number, z: number): Point => [d * Math.cos(a + t), d * Math.sin(a + t), z];
    f.face('rotor', p(0.3, -0.35, 0.12), p(r - 0.06, -0.12, 0.1), p(r - 0.06, 0.1, 0.26), p(0.3, 0.45, 0.3));
    f.face('rotorEdge', p(0.3, 0.45, 0.3), p(r - 0.06, 0.1, 0.26), p(r - 0.06, 0.135, 0.26), p(0.3, 0.6, 0.3));
  }
  // Static hub and guard bars in front of the wheel.
  f.lathe('z', [0, 0, 0], 8, [[0.05, 0.36, 'bronze'], [0.46, 0.34, 'gilt'], [0.58, 0.2, 'verdigris'], [0.62, 0]]);
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3 + Math.PI / 6;
    f.beam('gunmetal', -r * Math.cos(a) * 1.08, -r * Math.sin(a) * 1.08, r * Math.cos(a) * 1.08, r * Math.sin(a) * 1.08, 0.485, 0.07, 0.05);
  }
}

/** Relief of the wind herald: a mask with a horn mouth and swept rays, about 3.4 m wide and 3 m high. */
export function herald(f: Frame, id: number): void {
  const plate = (m: Finish, z0: number, z1: number, ...xy: [number, number][]): void => f.plate(m, xy, z0, z1);
  plate('shade', 0, 0.06, [-1.95, -1.5], [1.95, -1.5], [1.95, 0.9], [1.2, 1.9], [-1.2, 1.9], [-1.95, 0.9]);
  for (const s of signs) for (let i = 0; i < 5; i++) {
    const a = -0.42 + i * 0.36, r = 1.72 - (i % 2) * 0.26;
    f.beam(i % 2 ? 'bronze' : 'pale', s * 0.6 * Math.cos(a), 0.1 + 0.6 * Math.sin(a), s * r * Math.cos(a), 0.1 + r * Math.sin(a), 0.13, 0.24, f.fine ? 0.13 : 0);
  }
  plate('pale', 0.06, 0.24, [-0.52, -1.12], [0.52, -1.12], [0.86, -0.2], [0.8, 0.86], [0.42, 1.36], [-0.42, 1.36], [-0.8, 0.86], [-0.86, -0.2]);
  for (const s of signs) {
    const brow: Point[] = [[s * 0.12, 0.42, 0.33], [s * 0.76, 0.66, 0.25], [s * 0.74, 0.9, 0.25], [s * 0.1, 0.72, 0.36]];
    f.face('gilt', ...(s > 0 ? brow : brow.reverse()));
    f.panel('basalt', s * 0.42, 0.38, 0.246, 0.42, 0.24, 0.07);
    f.panel('sunlamp', s * 0.42, 0.37, 0.252, 0.27, 0.1, 0.03);
    const nose: Point[] = [[s * 0.2, -0.3, 0.245], [0, -0.3, 0.46], [0, 0.66, 0.34], [s * 0.09, 0.66, 0.245]];
    f.face('stone', ...(s > 0 ? nose.reverse() : nose));
  }
  f.face('shade', [-0.2, -0.3, 0.245], [0.2, -0.3, 0.245], [0, -0.3, 0.46]);
  f.lathe('z', [0, -0.68, 0], f.fine ? 10 : 8, [[0.24, 0.2, 'bronze'], [0.4, 0.24, 'gilt'], [0.52, 0.34, 'verdigris'], [0.52, 0.27, 'soot'], [0.26, 0.1, 'basalt'], [0.26, 0]]);
  glyph(f, id, 0, 1.12, 0.246, 0.34, 'bronze');
}
