// The great canyon around CONDOR CANYON: nothing of it can be reached. Talus rises behind the outer walls to terraced walls of the same
// beds as in the arena, many times higher; free standing temples of rock in between, and the cliff the river falls from.
import { RIVER_Y } from '../canyon';
import { FALL } from './canyonRiver';
import { grain, onSlot, stone } from './canyonRock';
import { pine } from './canyonWorks';
import { add, cross, hash, mix, noise, scale, smooth, type Skin } from './caravanSkin';
import { Frame, type Point } from './steelwork';

const lin = (r: number, g: number, b: number): Point => [r, g, b].map((v) => (v / 255) ** 2.2) as Point;
/** Section of the canyon wall: metres outwards, share of the full height, colour of what lies below the point, steep or not. */
const SECTION: readonly (readonly [number, number, Point, boolean])[] = [
  [0, 0, lin(150, 128, 92), true], [9, 0.05, lin(150, 128, 92), true], [20, 0.14, lin(134, 136, 98), true], [22, 0.2, lin(160, 108, 72), false], [30, 0.27, lin(146, 142, 104), true],
  [32, 0.46, lin(176, 82, 52), true], [38, 0.52, lin(196, 116, 78), false], [39.5, 0.6, lin(160, 72, 50), true], [44, 0.64, lin(190, 104, 72), false], [45.5, 0.71, lin(156, 70, 50), true],
  [52, 0.77, lin(178, 88, 60), true], [53.5, 0.91, lin(240, 220, 180), true], [57, 0.94, lin(208, 172, 130), false], [58, 1, lin(232, 216, 188), true], [80, 1.03, lin(150, 150, 108), true],
];

function sendQuad(skin: Skin, q: readonly Point[], c: Point, seed: number, own?: (p: Point) => Point): void {
  const tri = hash(seed, q[0]![0] * 3, q[0]![2] * 3) < 0.5 ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 3], [1, 2, 3]];
  for (const t of tri) {
    const list = t.map((i) => q[i]!), n = cross(add(list[1]!, list[0]!, -1), add(list[2]!, list[0]!, -1));
    if (Math.hypot(...n) < 1e-3) continue;
    const slot = c[1] > 0.32 ? 'floor' : 'wall', k = 0.84 + 0.32 * hash(list[0]![0], list[1]![1] * 3, list[2]![2]);
    skin.emit(slot, [1, 1, 1], list, list.map((p) => scale(onSlot(slot, own ? own(p) : c), own ? 0.93 + 0.14 * (k - 0.84) / 0.32 : k)), grain(list));
  }
}

/** Distance and height of the wall by azimuth (0 = +x, counter-clockwise from above): it opens where the river comes and goes. */
function rampart(w: number): { r: number; h: number } {
  const c = Math.cos(w), s = Math.sin(w), fold = noise(c * 3.2 + 9, 1, s * 3.2 + 9), rib = noise(c * 11 + 4, 2, s * 11 + 4), gully = noise(c * 27, 3, s * 27);
  const south = smooth(0.42, 0.1, Math.abs(Math.atan2(c, -s) - 0.1)); // the river runs out to the south
  return { r: 58 + 46 * fold + 15 * rib + 5 * gully + 62 * south, h: 27 + 17 * noise(c * 1.7 + 2, 5, s * 1.7) - 6 * south };
}

function walls(skin: Skin): void {
  const n = skin.fine ? 132 : 64, rows = skin.fine ? SECTION : SECTION.filter((r) => r[3]);
  const at = (i: number, j: number): Point => {
    const m = i % n, w = (m * 2 * Math.PI) / n, { r, h } = rampart(w), [d, y] = rows[j]!, wander = (hash(m, j, 61) - 0.5) * (j ? 2.6 : 0), k = r + d * (0.8 + 0.4 * noise(Math.cos(w) * 6 + 5, 7, Math.sin(w) * 6)) + wander;
    return [k * Math.cos(w), -3 + y * h + (j && j + 1 < rows.length ? 0.012 * h * (hash(m, j, 67) - 0.5) : 0), -k * Math.sin(w)];
  };
  for (let i = 0; i < n; i++) for (let j = 0; j + 1 < rows.length; j++) sendQuad(skin, [at(i + 1, j), at(i, j), at(i, j + 1), at(i + 1, j + 1)], rows[j + 1]![2], j);
}

/** Ground between the outer wall and the canyon walls. It dips to the river in the south. */
function floor(skin: Skin): void {
  const n = skin.fine ? 60 : 30, rings = skin.fine ? [0, 0.08, 0.2, 0.38, 0.62, 1] : [0, 0.25, 1];
  const at = (i: number, j: number): Point => {
    const w = ((i % n) * 2 * Math.PI) / n, c = Math.cos(w), s = Math.sin(w), near = 22.05 / Math.max(Math.abs(c), Math.abs(s)), k = near + (rampart(w).r + 6 - near) * rings[j]!, x = k * c, z = -k * s;
    return [x, height(x, z), z];
  };
  for (let i = 0; i < n; i++) for (let j = 0; j + 1 < rings.length; j++) {
    const q = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)], c = lin(166, 138, 94);
    sendQuad(skin, q, c, 5, soil);
  }
}
/** Sage in the hollows, red dust on the humps, wet sand along the river. */
const soil = ([x, y, z]: Point): Point => {
  const g = noise(x * 0.09, 4, z * 0.09) * 0.6 + noise(x * 0.31, 9, z * 0.31) * 0.4;
  return mix(mix(lin(142, 142, 96), lin(186, 142, 96), smooth(0.3, 0.7, g)), lin(196, 162, 118), smooth(-1, -2.8, y));
};
/** Height of the open ground: hummocks, a trough along the river south of the arena and in front of the fall. */
function height(x: number, z: number): number {
  const course = z > 21 ? Math.abs(x - (13 + 9 * smooth(28, 70, z) - 26 * smooth(62, 118, z))) : z < -20 ? Math.abs(x - FALL.x) + Math.max(0, FALL.z - z) * 2 : 99;
  return -3 + (2.6 + 4 * noise(x * 0.07, 6, z * 0.07)) * smooth(3, 11, course);
}

/** Temple of rock: a stepped tower with the same beds. */
function temple(skin: Skin, x: number, z: number, r: number, h: number): void {
  const n = skin.fine ? 13 : 8, seed = Math.round(x * 3 + z * 7);
  const rows: readonly (readonly [number, number, Point])[] = [
    [1.5, 0, lin(150, 128, 92)], [1.12, 0.22, lin(146, 138, 100)], [0.86, 0.32, lin(158, 104, 74)], [0.8, 0.55, lin(178, 80, 52)], [0.6, 0.62, lin(196, 116, 78)], [0.56, 0.76, lin(160, 72, 50)], [0.38, 0.82, lin(184, 96, 66)], [0.33, 0.97, lin(240, 220, 180)], [0, 1.0, lin(226, 208, 176)],
  ];
  const at = (i: number, j: number): Point => { const m = i % n, w = (m * 2 * Math.PI) / n, k = r * rows[j]![0] * (0.72 + 0.56 * hash(m, Math.min(j, 3), seed)); return [x + k * Math.cos(w), -3 + h * rows[j]![1], z - k * Math.sin(w)]; };
  for (let i = 0; i < n; i++) for (let j = 0; j + 1 < rows.length; j++) sendQuad(skin, [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], rows[j + 1]![2], seed);
}
export const TEMPLES: readonly (readonly [number, number, number, number])[] = [
  [52, -26, 13, 26], [-50, -34, 11, 21], [-46, 40, 13, 24], [40, 62, 12, 20], [10, -62, 14, 27], [-74, 4, 12, 28], [72, 22, 11, 22], [-8, 78, 13, 23],
];

/** The cliff behind the north wall with the notch the river falls from. */
function source(skin: Skin): void {
  const bands: readonly (readonly [number, Point])[] = [[RIVER_Y - 1, lin(84, 72, 76)], [1.2, lin(160, 108, 68)], [2.6, lin(128, 132, 98)], [4.6, lin(170, 76, 48)], [7.4, lin(158, 68, 46)], [9.6, lin(196, 116, 78)], [10.4, lin(160, 72, 50)], [12, lin(240, 220, 180)], [14.4, lin(226, 208, 176)]];
  const xs = skin.fine ? [-29, -27, -24, -21, -18.6, -16.4, -15.2, -13.8, -12, -10.8, -9.4, -7, -4.5, -2] : [-29, -21, -16.4, -15.2, -10.8, -9.4, -2];
  const at = (i: number, j: number): Point => {
    const x = xs[i]!, notch = Math.abs(x - FALL.x) < 2.4, y = j < bands.length ? bands[j]![0] : 0, crown = 0.4 + 14 * Math.min(smooth(-1, -9, x), smooth(-29.5, -20, x)), high = Math.min(notch ? FALL.top - 0.05 : crown + 1.2 * hash(i, 3, 5), y + (j + 1 === bands.length ? 1.2 * hash(i, 3, 5) : 0));
    return [x, high, FALL.z - 0.16 * Math.abs(x - FALL.x) * (x < -20 || x > -6 ? -1.2 : 0.5) - (notch ? 0.5 : 0) - 0.12 * y - (j ? 1.1 * (hash(i, j, 71) - 0.3) : 0)];
  };
  for (let i = 0; i + 1 < xs.length; i++) {
    for (let j = 0; j + 1 < bands.length; j++) sendQuad(skin, [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], bands[j + 1]![1], 3);
    const a = at(i, bands.length - 1), b = at(i + 1, bands.length - 1); // ground on top, sloping back
    sendQuad(skin, [a, b, [b[0] * 1.3, b[1] - 3, -52], [a[0] * 1.3, a[1] - 3, -52]], lin(196, 160, 118), 4, soil);
  }
}

export function vista(skin: Skin): void {
  floor(skin);
  walls(skin);
  for (const t of TEMPLES) temple(skin, ...t);
  source(skin);
  // Pines and boulders in the open, thinning out with the distance.
  const f = new Frame(skin.emit, [0, 0, 0], 0, skin.fine);
  for (let i = 0; i < (skin.fine ? 46 : 18); i++) {
    const w = 2 * Math.PI * hash(i, 2, 55), r = 27 + 30 * hash(i, 3, 55) ** 1.5, x = r * Math.cos(w) * 1.1, z = -r * Math.sin(w) * 1.1, y = height(x, z);
    if (y < -1.6 || (z < -22 && x < 2 && x > -31) || TEMPLES.some(([a, b, k]) => Math.hypot(x - a, z - b) < k * 1.6)) continue;
    if (hash(i, 4) < 0.62) pine(f, x, y - 0.1, z, 2 + 2.4 * hash(i, 5));
    else stone(skin, [x, y - 0.2, z], 0.8 + 1.4 * hash(i, 6), 0.8 + 1.5 * hash(i, 7), hash(i, 8) < 0.5 ? lin(176, 92, 60) : lin(206, 170, 124), hash(i, 8) < 0.5 ? 'wall' : 'floor', 6);
  }
}
