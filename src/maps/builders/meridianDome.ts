// Dome of the observatory: copper with patina over eight ribs, open along the meridian, and the great telescope on its axle.
import { DOME, DRUM, onFlat, onTube, TELESCOPE } from '../meridian';
import { add, hash, scale, unit, type Skin } from './caravanSkin';
import { cord, disc, graded, turned } from './caravanParts';
import { finishOf, Frame, type Finish, type Point } from './steelwork';

const TAN = Math.tan(Math.PI / 8);
/** Half width of the slit. */
export const SLIT = 1.3;
/** Tiers of the visible dome; the first two are solid. */
const TIERS: readonly (readonly [number, number])[] = [...DOME, [SLIT / TAN + 0.02, 15.1]];

function shell(skin: Skin, f: Frame): void {
  const at = (k: number, r: number, t: number, y: number): Point => { const [x, z] = onFlat(k, r, t); return [x, y, z]; };
  for (const k of [6.5, 7, 0, 1, 1.5]) {
    // Eastern half: the flats north and south are cut by the slit, only their eastern pieces belong to it.
    const flat = k === 6.5 ? 6 : k === 1.5 ? 2 : k, cutN = k === 6.5, cutS = k === 1.5;
    for (let i = 0; i + 1 < TIERS.length; i++) {
      const [r0, y0] = TIERS[i]!, [r1, y1] = TIERS[i + 1]!, n = cutN || cutS ? 1 : skin.fine ? 3 : 1;
      const lo = (r: number): number => (cutN ? SLIT : -r * TAN), hi = (r: number): number => (cutS ? -SLIT : r * TAN);
      for (let j = 0; j < n; j++) {
        const t = (r: number, q: number): number => lo(r) + (hi(r) - lo(r)) * q, a = j / n, b = (j + 1) / n;
        const q: Point[] = [at(flat, r0, t(r0, b), y0), at(flat, r0, t(r0, a), y0), at(flat, r1, t(r1, a), y1), at(flat, r1, t(r1, b), y1)];
        const tone = 0.78 + 0.44 * hash(flat, i * 5 + j, 3), m: Finish = hash(flat, i, j + 9) > 0.6 ? 'patinaPale' : 'patina';
        const [slot, tint] = finishOf(m);
        // Rain has drawn dark streaks; the top still carries snow.
        if (i === 2) f.emit('floor', [0.95, 0.95, 0.95], q.map((p) => f.at(...p)), undefined, q.map((p) => [p[0] / 5, p[2] / 5]));
        else f.emit(slot, tint, q.map((p) => f.at(...p)), q.map((_, c) => scale(tint as Point, tone * (c < 2 ? 0.8 : 1.12))));
        const inner = q.map((p): Point => { const l = Math.hypot(p[0], p[2]) || 1; return [p[0] * (1 - 0.3 / l), p[1] - 0.04, p[2] * (1 - 0.3 / l)]; }).reverse();
        graded(f, 'nightBlue', inner, [0.8, 0.8, 1.1, 1.1]);
        // Stars of brass and lamp oil on the painted heaven.
        for (let s = 0; s < (skin.fine ? 4 : 1); s++) {
          const u = 0.12 + 0.76 * hash(flat, i * 7 + j, s + 20), v = 0.12 + 0.76 * hash(flat, i * 7 + j, s + 40), mix2 = (a: Point, b: Point, k: number): Point => add(scale(a, 1 - k), b, k);
          const c = mix2(mix2(inner[0]!, inner[1]!, u), mix2(inner[3]!, inner[2]!, u), v), h = unit(add(inner[1]!, inner[0]!, -1)), w = unit(add(inner[3]!, inner[0]!, -1)), z = 0.035 + 0.06 * hash(flat, i, s * 9 + j) ** 2, l = Math.hypot(c[0], c[2]), o: Point = [c[0] * (1 - 0.03 / l), c[1] - 0.02, c[2] * (1 - 0.03 / l)];
          f.face(s % 3 ? 'stormLampDim' : 'stormLamp', add(o, h, -z), add(o, w, -z), add(o, h, z), add(o, w, z));
        }
      }
      // Ribs outside and inside.
      if (!cutS) {
        const c0 = at(flat, r0 + 0.03, r0 * TAN, y0), c1 = at(flat, r1 + 0.03, r1 * TAN, y1), shrink = (p: Point): Point => { const l = Math.hypot(p[0], p[2]); return [p[0] * (1 - 0.36 / l), p[1] - 0.06, p[2] * (1 - 0.36 / l)]; };
        cord(f, 'brassOld', c0, c1, 0.08, skin.fine ? 5 : 3);
        cord(f, 'brassOld', shrink(c0), shrink(c1), 0.07, skin.fine ? 5 : 3);
      }
    }
  }
  // Top: two flat halves; the slit runs through between them.
  const [r, y] = TIERS[TIERS.length - 1]!, cap = [at(1, r, r * TAN, y), at(1, r, -r * TAN, y), at(7, r, r * TAN, y), at(7, r, -r * TAN, y)];
  f.emit('floor', [0.95, 0.95, 0.95], cap.map((p) => f.at(...p)));
  graded(f, 'nightBlue', cap.map((p): Point => [p[0], p[1] - 0.04, p[2]]).reverse(), [1, 1, 1, 1]);
  // Cheeks of the slit: iron girders from the wall over the top to the other wall, with a rail for the shutters.
  const line: Point[] = [...TIERS.map(([a, b]): Point => [SLIT, b, a]), ...TIERS.slice().reverse().map(([a, b]): Point => [SLIT, b, -a])];
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]!, b = line[i + 1]!, up = (p: Point): Point => { const l = Math.hypot(p[2], p[1] - 8), s = 0.34 / l; return [p[0], p[1] + (p[1] - 8) * s, p[2] * (1 + s)]; };
    const A = up(a), B = up(b), a1 = add(a, [0, -0.36, 0]), b1 = add(b, [0, -0.36, 0]);
    f.face('ironwork', B, A, a1, b1);
    f.face('ironwork', add(a1, [0.26, 0, 0]), add(A, [0.26, 0, 0]), add(B, [0.26, 0, 0]), add(b1, [0.26, 0, 0]));
    f.face('brassOld', A, B, add(B, [0.26, 0, 0]), add(A, [0.26, 0, 0]));
    f.face('ironDeep', b1, a1, add(a1, [0.26, 0, 0]), add(b1, [0.26, 0, 0]));
  }
  // Ring on which the dome turns, seen from inside.
  for (const k of [7, 0, 1]) { const g = turned(f, 0, 0, 0, 90 - 45 * k); g.box('ironwork', 0, DRUM.top + 0.12, DRUM.inner + 0.05, DRUM.inner * TAN * 2 + 0.1, 0.24, 0.3, true); }
}

function telescope(skin: Skin): void {
  const c = Math.cos(TELESCOPE.tilt), s = Math.sin(TELESCOPE.tilt), n = skin.fine ? 16 : 8, r = TELESCOPE.radius - 0.03;
  // x to the west, y up from the tube, z along it towards the sky.
  const f = new Frame((slot, tint, p, t, uv) => skin.emit(slot, tint, p.map(([x, y, z]): Point => { const q = onTube(z); return [-x, q[1] + y * c, q[2] + y * s]; }), t, uv), [0, 0, 0], 0, skin.fine);
  const { down, up } = TELESCOPE;
  f.lathe('z', [0, 0, 0], n, [
    [-down - 0.9, 0, 'ironDeep'], [-down - 0.9, 0.13, 'brassOld'], [-down - 0.35, 0.13, 'brassBright'], [-down - 0.35, 0.3, 'brassOld'], [-down, 0.34, 'brassOld'], [-down, r, 'brassBright'],
    [-down + 0.22, r + 0.05, 'brassOld'], [-down + 0.4, r + 0.05, 'whitewash'], [-down + 0.4, r, 'whitewash'], [-0.7, r, 'brassOld'], [-0.7, r + 0.07, 'brassBright'], [0.7, r + 0.07, 'brassOld'], [0.7, r, 'whitewash'],
    [3, r, 'brassOld'], [3, r + 0.06, 'brassBright'], [3.2, r + 0.06, 'brassOld'], [3.2, r, 'whitewash'], [up - 0.7, r, 'brassOld'], [up - 0.7, r + 0.07, 'brassBright'], [up, r + 0.07, 'brassOld'], [up, r - 0.1, 'ironDeep'], [up - 0.5, r - 0.1],
  ]);
  disc(f, 'nightBlue', 0, 0, up - 0.5, r - 0.1, n);
  f.pipe('brassOld', 'z', [0.62, 0.86, 0.6], 0.11, 3.2, skin.fine ? 8 : 4); // finder
  for (const z of [-0.6, 1.8]) f.box('ironwork', 0.55, 0.78, z, 0.12, 0.34, 0.12);
  // Axle with the graduated circles and bearings in the wall of the drum.
  const g = new Frame(skin.emit, [0, 0, 0], 0, skin.fine), y = TELESCOPE.axle;
  for (const e of [-1, 1]) {
    const from = e > 0 ? r : -7.45, to = e > 0 ? 7.45 : -r;
    g.lathe('x', [0, y, 0], skin.fine ? 10 : 6, [[from, 0.3, 'ironwork'], [to, 0.3]]);
    g.box('brassOld', e * 7.1, y, 0, 0.6, 1.1, 1.1);
    g.beam('ironwork', e * 7.35, y - 1.6, e * 5.2, y - 0.2, 0, 0.2, 0.3);
    // The circle: rim, spokes, ticks.
    const x = e * 1.42, m = skin.fine ? 28 : 14, R = 1.08;
    g.lathe('x', [x, y, 0], m, [[-0.05, R, 'brassOld'], [0.05, R, 'brassBright'], [0.05, R - 0.15, 'brassOld'], [-0.05, R - 0.15, 'brassBright'], [-0.05, R]]);
    for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3 + 0.3; cord(g, 'brassOld', [x, y + 0.28 * Math.sin(a), 0.28 * Math.cos(a)], [x, y + (R - 0.12) * Math.sin(a), (R - 0.12) * Math.cos(a)], 0.04, 4); }
  }
}

export function dome(skin: Skin): void {
  for (const turn of [0, 2]) shell(skin, new Frame(skin.emit, [0, 0, 0], turn, skin.fine));
  telescope(skin);
}
