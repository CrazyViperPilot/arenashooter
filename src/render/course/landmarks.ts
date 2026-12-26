// What stands and moves in the city below HIGHLINE besides plain houses: crowns, masts and neon on the roofs, three tall landmarks, the
// suspension bridge, the great wheel, an airship and birds. Pure geometry with the data the shader of SkylineView.ts paints from.
import { STREET } from '../../maps/highline';

type V = readonly [number, number, number];
/** Convex face, outline counter-clockwise from outside. `kind`: 1 windows, 3 roof, 4 steel, 5 light, 6 airship, 7 bird, 8 wheel. */
export type Put = (points: readonly V[], normal: V, kind: number, seed: number, top: number) => void;
interface Block { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number; seed: number }

/** Axle of the great wheel, on a pier in the river. */
export const WHEEL: V = [32, STREET + 27, 124];
const LIGHT = { cyan: 0, coral: 0.125, amber: 0.25, violet: 0.375, white: 0.5, red: 0.625 } as const;
const NEON = [LIGHT.cyan, LIGHT.coral, LIGHT.amber, LIGHT.violet, LIGHT.white] as const;
const PAINT = { red: 0.1, white: 0.3, petrol: 0.5, orange: 0.7, dark: 0.9 } as const;

const normalOf = (a: V, b: V, c: V): V => {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]] as const, l = Math.hypot(...n) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
};

export function landmarks(put: Put, houses: readonly Block[]): void {
  const face = (kind: number, seed: number, top: number, ...p: V[]): void => put(p, normalOf(p[0]!, p[1]!, p[2]!), kind, seed, top);
  const box = (kind: number, seed: number, top: number, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void => {
    face(kind, seed, top, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
    face(kind, seed, top, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    face(kind, seed, top, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
    face(kind, seed, top, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    face(kind, seed, top, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
  };
  /** Stick of three sides between two points. */
  const stick = (kind: number, seed: number, p: V, q: V, w: number): void => {
    const flat = Math.abs(q[1] - p[1]) < Math.hypot(q[0] - p[0], q[2] - p[2]), d = [q[0] - p[0], q[2] - p[2]] as const, l = Math.hypot(...d) || 1;
    const at = (o: V, i: number): V => { const a = (i / 3) * Math.PI * 2, c = Math.cos(a) * w, s = Math.sin(a) * w; return flat ? [o[0] - (d[1] / l) * c, o[1] + s, o[2] + (d[0] / l) * c] : [o[0] + c, o[1], o[2] - s]; };
    for (let i = 0; i < 3; i++) face(kind, seed, 0, at(p, i), at(p, i + 1), at(q, i + 1), at(q, i));
  };
  /** Tower of rings: each a regular outline with its height, radius and turn. */
  const spire = (x: number, z: number, n: number, seed: number, rings: readonly (readonly [number, number, number, number?])[]): void => {
    const at = ([y, r, turn]: readonly [number, number, number, number?], i: number): V => { const a = turn + (i / n) * Math.PI * 2; return [x + Math.cos(a) * r, STREET + y, z - Math.sin(a) * r]; };
    for (let j = 1; j < rings.length; j++) {
      const a = rings[j - 1]!, b = rings[j]!, kind = a[3] ?? 1;
      for (let i = 0; i < n; i++) face(kind, kind === 5 ? LIGHT.amber : kind === 4 ? PAINT.white : seed, kind === 1 ? STREET + b[0] : 0, at(a, i), at(a, i + 1), at(b, i + 1), ...(b[1] > 0.01 ? [at(b, i)] : []));
    }
  };

  // ---- roofs: a pointed crown, a mast with its red lamp, a tank, or a sign
  houses.forEach((h, i) => {
    if (houses[i + 1]?.seed === h.seed) return; // carries a narrower part already
    const cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2, w = h.x1 - h.x0, d = h.z1 - h.z0, k = (h.seed * 41 + i * 0.37) % 1, far = Math.hypot(cx + 12, cz);
    if (h.y1 > STREET + 38 && k < 0.75) {
      if (k < 0.3) { // pyramid
        const t = h.y1 + Math.min(w, d) * 0.9;
        for (const [a, b] of [[[h.x0, h.z1], [h.x1, h.z1]], [[h.x1, h.z1], [h.x1, h.z0]], [[h.x1, h.z0], [h.x0, h.z0]], [[h.x0, h.z0], [h.x0, h.z1]]] as const) face(4, k < 0.15 ? PAINT.petrol : PAINT.dark, 0, [a[0], h.y1, a[1]], [b[0], h.y1, b[1]], [cx, t, cz]);
        if (far < 220) box(5, LIGHT.red, 1 + i, cx - 0.35, cx + 0.35, t - 0.2, t + 0.5, cz - 0.35, cz + 0.35);
      } else { // mast
        const t = h.y1 + 7 + 12 * k;
        stick(4, PAINT.white, [cx, h.y1, cz], [cx, t, cz], 0.32);
        if (far < 300) box(5, LIGHT.red, 1 + i, cx - 0.4, cx + 0.4, t, t + 0.8, cz - 0.4, cz + 0.4);
      }
    } else if (k > 0.72 && far < 230) { // blade sign at a corner, facing along the street
      const s = i % 2 ? 1 : -1, x = s > 0 ? h.x1 : h.x0, top = h.y1 - 1.5, len = Math.min(13, (h.y1 - STREET) * 0.45);
      box(5, NEON[i % NEON.length]!, 0, Math.min(x, x + s * 2.1), Math.max(x, x + s * 2.1), top - len, top, cz - 0.25, cz + 0.25);
    } else if (k < 0.16 && far < 200) { // sign on the roof
      box(4, PAINT.dark, 0, cx - w * 0.36, cx + w * 0.36, h.y1, h.y1 + 1, cz - 0.3, cz + 0.3);
      box(5, NEON[(i * 3) % NEON.length]!, 0, cx - w * 0.36, cx + w * 0.36, h.y1 + 1, h.y1 + 3.6, cz - 0.3, cz + 0.3);
    } else if (k < 0.42 && far < 150) { // water tank
      const x = h.x0 + w * 0.3, z = h.z0 + d * 0.3, at = (r: number, y: number, j: number): V => [x + Math.cos((j / 8) * Math.PI * 2) * r, h.y1 + y, z - Math.sin((j / 8) * Math.PI * 2) * r];
      for (let j = 0; j < 8; j++) { face(4, PAINT.orange, 0, at(1.5, 1.4, j), at(1.5, 1.4, j + 1), at(1.5, 4.2, j + 1), at(1.5, 4.2, j)); face(4, PAINT.dark, 0, at(1.7, 4.2, j), at(1.7, 4.2, j + 1), [x, h.y1 + 5.4, z]); }
    }
  });

  // ---- three towers that give the four directions a face
  // North-east: a screw that narrows towards a bright crown.
  spire(74, -128, 6, 0.62, [...Array.from({ length: 11 }, (_, i): [number, number, number] => [i * 13, 15 - i * 0.72, i * 0.13]), [143, 8.6, 1.43, 5], [146, 8.6, 1.43, 4], [168, 0, 1.43]]);
  // North-west: a needle that carries a disc.
  spire(-112, -118, 8, 0.2, [[0, 7, 0, 4], [92, 2.6, 0, 4], [94, 13, 0, 5], [96.5, 14, 0, 4], [101, 9, 0, 4], [104, 2, 0, 4], [150, 0, 0]]);
  box(5, LIGHT.red, 3, -112.5, -111.5, STREET + 149, STREET + 150.5, -118.5, -117.5);
  // South-east, against the sun: two slabs with a gate of light between them.
  for (const s of [-1, 1]) {
    const x = 128 + s * 13;
    for (const [n, p] of [[0, [[x - 7, 1], [x + 7, 1]]], [1, [[x + 7, 1], [x + 7, -1]]], [2, [[x + 7, -1], [x - 7, -1]]], [3, [[x - 7, -1], [x - 7, 1]]]] as const) {
      void n;
      const [a, b] = p, top = STREET + 118;
      face(1, 0.71, top, [a[0], STREET, 60 + a[1] * 10], [b[0], STREET, 60 + b[1] * 10], [b[0], top, 60 + b[1] * 10], [a[0], top, 60 + a[1] * 10]);
    }
  }
  box(4, PAINT.white, 0, 115, 141, STREET + 118, STREET + 125, 50, 70);
  box(5, LIGHT.amber, 0, 122, 134, STREET + 116.6, STREET + 118, 51, 69);

  // ---- suspension bridge: the street at x = -16 crosses the river between z 106 and 170
  const deck = STREET + 0.6, high = STREET + 40, half = 6.6;
  for (const s of [-1, 1]) {
    const x = -16 + s * half;
    box(4, PAINT.red, 0, x - 0.4, x + 0.4, deck - 0.6, deck + 1.1, 100, 176);
    for (const z of [116, 160]) box(4, PAINT.red, 0, x - 1.1, x + 1.1, STREET, high, z - 1.3, z + 1.3);
    const line = (z: number): number => (z < 116 ? high - ((116 - z) / 24) * (high - deck - 1) : z > 160 ? high - ((z - 160) / 24) * (high - deck - 1) : deck + 4 + (high - deck - 4) * ((z - 138) / 22) ** 2);
    const zs = [92, 104, 116, 121.5, 127, 132.5, 138, 143.5, 149, 154.5, 160, 172, 184];
    zs.forEach((z, i) => {
      if (i > 0) stick(4, PAINT.red, [x, line(zs[i - 1]!), zs[i - 1]!], [x, line(z), z], 0.34);
      if (z > 92 && z < 184 && z !== 116 && z !== 160) stick(4, PAINT.white, [x, deck, z], [x, line(z), z], 0.12);
      if (i % 2 === 0) box(5, LIGHT.white, 0, x - 0.25, x + 0.25, line(z) + 0.2, line(z) + 0.7, z - 0.25, z + 0.25);
    });
  }
  for (const z of [116, 160]) for (const y of [STREET + 14, high - 7, high - 1.6]) box(4, PAINT.red, 0, -16 - half, -16 + half, y, y + 1.6, z - 0.9, z + 0.9);

  // ---- great wheel: rim, spokes, cabins; it turns in the vertex shader. Seeds above 0.5 are its lamps.
  const R = 23, N = 20, rim = (r: number, i: number, z: number): V => [Math.cos((i / N) * Math.PI * 2) * r, Math.sin((i / N) * Math.PI * 2) * r, z];
  for (let i = 0; i < N; i++) {
    for (const z of [-1.4, 1.4]) {
      face(8, 1 + (i % 2 ? LIGHT.coral : LIGHT.amber), 0, ...(z > 0 ? [rim(R - 0.5, i, z), rim(R + 0.5, i, z), rim(R + 0.5, i + 1, z), rim(R - 0.5, i + 1, z)] : [rim(R - 0.5, i + 1, z), rim(R + 0.5, i + 1, z), rim(R + 0.5, i, z), rim(R - 0.5, i, z)]) as V[]);
      if (i % 2 === 0) { const a = rim(1, i, z), b = rim(R, i, z), n = rim(0.16, i + N / 4, 0); face(8, 0.3, 0, ...([[a[0] - n[0], a[1] - n[1], z], [b[0] - n[0], b[1] - n[1], z], [b[0] + n[0], b[1] + n[1], z], [a[0] + n[0], a[1] + n[1], z]] as V[])); face(8, 0.3, 0, ...([[a[0] + n[0], a[1] + n[1], z], [b[0] + n[0], b[1] + n[1], z], [b[0] - n[0], b[1] - n[1], z], [a[0] - n[0], a[1] - n[1], z]] as V[])); }
    }
    const c = rim(R + 1.6, i + 0.5, 0);
    if (i % 2) box(8, i % 4 === 1 ? 0.1 : 0.3, 0, c[0] - 1.1, c[0] + 1.1, c[1] - 1.2, c[1] + 1.2, -1.2, 1.2);
  }
  for (const s of [-1, 1]) for (const z of [-3, 3]) stick(4, PAINT.white, [WHEEL[0] + s * 13, STREET, WHEEL[2] + z], [WHEEL[0], WHEEL[1], WHEEL[2] + z * 0.7], 0.7);
  box(4, PAINT.dark, 0, WHEEL[0] - 17, WHEEL[0] + 17, STREET, STREET + 1.6, WHEEL[2] - 7, WHEEL[2] + 7);

  // ---- airship, nose towards +x, about its own middle
  const hull = [[-15, 0.4], [-12, 2.4], [-7, 4], [0, 4.7], [7, 4.2], [12, 2.6], [14.6, 0.4]] as const, M = 12;
  const at = (j: number, i: number): V => { const [x, r] = hull[j]!, a = (i / M) * Math.PI * 2; return [x, Math.cos(a) * r, Math.sin(a) * r]; };
  for (let j = 1; j < hull.length; j++) for (let i = 0; i < M; i++) face(6, i % 4 === 1 ? 0.7 : 0.3, 0, at(j - 1, i), at(j - 1, i + 1), at(j, i + 1), at(j, i));
  for (const [y, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const fin = [[-14.4, 1], [-9, 3], [-10.4, 6], [-14.8, 6]].map(([x, r]): V => [x!, y * r!, z * r!]);
    face(6, 0.1, 0, ...fin);
    face(6, 0.1, 0, ...fin.reverse());
  }
  box(6, 0.9, 0, -3.5, 4, -6.4, -4.4, -1.1, 1.1);

  // ---- birds: two wings each, tips at y 1 of their own space (the shader scales the beat)
  for (let k = 0; k < 3; k++) for (let i = 0; i < 9; i++) {
    const row = Math.ceil(i / 2), seed = k + Math.min(0.98, 0.04 + row * 0.032), off = (i % 2 ? 1 : -1) * row * 1.25;
    for (const s of [-1, 1]) {
      const wing: V[] = [[0, 0, 0.24], [0, 0, -0.22], [s * 0.66, 0.55, -0.26], [s * 0.6, 0.55, -0.04]];
      put(wing, [0, 1, 0], 7, seed, off);
      put([...wing].reverse(), [0, -1, 0], 7, seed, off);
    }
  }
}
