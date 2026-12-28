// River, waterfall and condors of CONDOR CANYON. The water stands on the unlit pad slot, whose shader branch lets the foam run with the
// current (render/materials.ts); the colours of its corners carry depth, foam along the rock and the shadow of the arch. It never
// collides: a body goes under and dies at `killY`. The birds stand on the warm lamp slot, painted dark; the vertex stage circles them.
import { RIVER_Y } from '../canyon';
import { clamp, hash, mix, noise, scale, smooth, type Skin } from './caravanSkin';
import type { Point } from './steelwork';

const CELL_SAMPLES = [0.03, 0.5, 0.97];
/** Factors on the colour of the pad slot (0x64bcbc), within the range of the bake (0.3 to 2.5). */
const DEEP: Point = [0.3, 0.33, 0.4], TURQUOISE: Point = [0.3, 0.84, 0.84], FOAM: Point = [2.5, 1.5, 1.5];
const range = (c: Point): Point => c.map((v) => clamp(v, 0.3, 2.5)) as Point;
/** Where the river comes out of the cliff: middle, half width, crest, its foot behind the north wall. */
export const FALL = { x: -13, half: 2.5, top: 13.6, z: -27.8 } as const;

function water(skin: Skin): void {
  const s = skin.fine ? 1 : 1.9, up: Point = [0, 1, 0];
  const colour = (x: number, z: number): Point => {
    const inside = Math.abs(z) < 21.9 && Math.abs(x) < 21.9;
    // Rock within a step: the water breaks there.
    const near = inside ? [0.35, 0.8].findIndex((r) => [[r, 0], [-r, 0], [0, r], [0, -r]].some(([a, b]) => skin.buried([x + a!, RIVER_Y, z + b!], up, 0.05))) : -1;
    const pool = smooth(4.5, 0.6, Math.hypot(x - FALL.x, (z - FALL.z) * 0.8)), rapids = Math.abs(z) < 4 ? smooth(7, 2.5, Math.abs(x)) : 0;
    const c = mix(mix(DEEP, TURQUOISE, smooth(0.25, 0.75, noise(x * 0.35, 2, z * 0.35)) * 0.8 + 0.3 * rapids), FOAM, Math.min(0.9, (near === 0 ? 0.55 : near === 1 ? 0.18 : 0) + 0.75 * pool + 0.12 * rapids * hash(x * 3, z * 3)));
    return range(scale(c, inside && !skin.lit([x, RIVER_Y, z], up) ? 0.56 : 1));
  };
  const tile = (x0: number, z0: number, x1: number, z1: number): void => {
    // Never drawn inside the rock, like the ground under a boulder.
    if (Math.max(Math.abs(z0), Math.abs(z1)) < 22 && CELL_SAMPLES.every((a) => CELL_SAMPLES.every((b) => skin.buried([x0 + a * (x1 - x0), RIVER_Y, z0 + b * (z1 - z0)], up, 0.05)))) return;
    const pts: Point[] = [[x0, RIVER_Y, z1], [x1, RIVER_Y, z1], [x1, RIVER_Y, z0], [x0, RIVER_Y, z0]];
    skin.emit('pad', [1, 1, 1], pts, pts.map((p) => colour(p[0], p[2])));
  };
  const grid = (x0: number, z0: number, x1: number, z1: number, cell: number): void => {
    const nx = Math.max(1, Math.round((x1 - x0) / cell)), nz = Math.max(1, Math.round((z1 - z0) / cell));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) tile(x0 + ((x1 - x0) * i) / nx, z0 + ((z1 - z0) * j) / nz, x0 + ((x1 - x0) * (i + 1)) / nx, z0 + ((z1 - z0) * (j + 1)) / nz);
  };
  grid(-17, -22, 17, 22, s);
  // Behind the north wall: the pool under the fall. In the south the river runs on through the open canyon.
  grid(-19, FALL.z - 0.2, -7, -22, s * 1.4);
  for (let k = 0, z = 22; k < (skin.fine ? 9 : 5); k++) {
    const l = (skin.fine ? 1 : 1.8) * (3 + 1.6 * k), bend = (v: number): number => 13 + 9 * smooth(28, 70, v) - 26 * smooth(62, 118, v), w = (v: number): number => 3.4 + 2.6 * smooth(22, 60, v);
    for (const [a, b] of [[-1, 0], [0, 1]] as const) {
      const p: Point[] = [[bend(z + l) + a * w(z + l), RIVER_Y, z + l], [bend(z + l) + b * w(z + l), RIVER_Y, z + l], [bend(z) + b * w(z), RIVER_Y, z], [bend(z) + a * w(z), RIVER_Y, z]];
      skin.emit('pad', [1, 1, 1], p, p.map((q) => mix(TURQUOISE, FOAM, 0.25 * hash(q[0] * 3, q[2]))));
    }
    z += l;
  }
}

/** The fall leaps over two ledges and throws spray at its foot. */
function fall(skin: Skin): void {
  const rows = skin.fine ? 9 : 5, cols = skin.fine ? 6 : 3, { x, half, top, z } = FALL;
  const at = (i: number, j: number): Point => {
    const t = j / rows, k = (i / cols) * 2 - 1, y = top + (RIVER_Y - top) * t;
    return [x + k * half * (0.72 + 0.4 * t) + 0.12 * (hash(i, j, 5) - 0.5), y, z + 1.15 + 0.85 * t + 0.32 * (1 - k * k) + (t > 0.45 ? 0.5 * smooth(0.45, 0.6, t) : 0)];
  };
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const p = [at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), at(i, j)];
    skin.emit('pad', [1, 1, 1], p, p.map((_, c) => { const e = c === 0 || c === 3 ? i : i + 1, v = c < 2 ? j + 1 : j; return range(scale(mix(TURQUOISE, FOAM, 0.5 + 0.5 * (v / rows) * hash(e, v, 9)), 0.8 + 0.3 * (v / rows))); }));
  }
}

/** Condors, wing span up to 3 m, one per storey of 8 m above 24 m (`levelSpin` in materials.ts); bodies on circles of 17 m and more. */
export const CONDORS: readonly (readonly [number, number, number])[] = [[0, 26.5, 1.3], [1, 35, 1.55], [2, 43, 1.7]];
function condors(skin: Skin): void {
  const BLACK: Point = [0.3, 0.34, 0.46], WHITE: Point = [1.2, 1.7, 2.5], HEAD: Point = [1.5, 0.45, 0.4];
  for (const [storey, y, k] of CONDORS) {
    const r = 17 + 8 * storey, way = storey % 2 ? 1 : -1; // flies along +z or -z where it is built, on the x axis
    const q = (out: number, along: number, h = 0): Point => [r + out * k, y + h * k - out * k * 0.24, along * k * way];
    const both = (c: Point, ...p: Point[]): void => { skin.emit('trim', c, p); skin.emit('trim', range(scale(c, 1.25)), p.slice().reverse()); };
    both(BLACK, q(0, 0.42), q(0.13, 0.1, 0.02), q(0.1, -0.35), q(0.2, -0.72), q(-0.2, -0.72), q(-0.1, -0.35), q(-0.13, 0.1, 0.02));
    both(HEAD, q(0, 0.56), q(0.06, 0.4), q(-0.06, 0.4));
    for (const s of [1, -1]) {
      both(BLACK, q(0.1 * s, 0.22), q(0.55 * s, 0.36, 0.05), q(0.6 * s, -0.12, 0.05), q(0.1 * s, -0.24));
      both(BLACK, q(0.55 * s, 0.36, 0.05), q(1.05 * s, 0.24, 0.1), q(1.02 * s, -0.14, 0.1), q(0.6 * s, -0.12, 0.05));
      both(WHITE, q(0.16 * s, 0.2, 0.012), q(0.55 * s, 0.32, 0.062), q(0.72 * s, 0.18, 0.08), q(0.18 * s, 0.05, 0.012));
      if (skin.fine) for (let i = 0; i < 4; i++) both(BLACK, q(1.03 * s, 0.24 - i * 0.1, 0.1), q((1.42 - 0.07 * i) * s, 0.2 - i * 0.17, 0.2), q(1.02 * s, 0.15 - i * 0.1, 0.1));
      else both(BLACK, q(1.03 * s, 0.24, 0.1), q(1.42 * s, 0.06, 0.2), q(1.02 * s, -0.14, 0.1));
    }
  }
}

export function river(skin: Skin): void {
  water(skin);
  fall(skin);
  condors(skin);
}
