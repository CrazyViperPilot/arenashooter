// The lava of DEEP CALDERA: the lake under everything and the fall on the south-east side of the needle. Only light: it stands on the
// unlit pad slot, whose shader branch draws the crust and its wandering cracks (render/materials.ts). It never collides; a body
// sinks through and dies at `killY`. Whatever glows like this in the arena kills, so nothing else uses these finishes.
import { FALL, LAVA_Y, SPOUT, WALL } from '../caldera';
import { hash, smooth, type Skin } from './caravanSkin';
import type { Point } from './steelwork';

const S = Math.SQRT1_2;
/** Rings of the fall from the spout to the lake: height, radius, brightness. */
const STREAM = [[FALL.top, 0.5, 1], [FALL.top - 1.4, 0.44, 1.05], [11, 0.42, 1], [7, 0.45, 0.95], [3, 0.52, 0.95], [0.2, 0.62, 1.1], [LAVA_Y, 0.95, 1.35]] as const;

export function lava(skin: Skin): void {
  const send = (pts: Point[], shade: (p: Point) => number): void => skin.emit('pad', [1, 1, 1], pts, pts.map((p) => { const k = shade(p); return [k, k, k]; }));
  // The lake: a grid whose corners the swell of the shader moves. Hot around the needle, under the fall and here and there along the wall.
  const n = skin.fine ? 21 : 12, cell = (2 * WALL) / n;
  const heat = (p: Point): number => {
    const fall = Math.hypot(p[0] - FALL.at, p[2] - FALL.at), mid = Math.hypot(p[0], p[2]);
    return 0.62 + 0.75 * smooth(5, 0.6, fall) + 0.3 * smooth(9, 3, mid) + 0.25 * hash(p[0] * 3, p[2] * 3) - 0.18 * smooth(15, 21, Math.max(Math.abs(p[0]), Math.abs(p[2])));
  };
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = -WALL + i * cell, z = -WALL + j * cell;
    const pts: Point[] = [[x, LAVA_Y, z + cell], [x + cell, LAVA_Y, z + cell], [x + cell, LAVA_Y, z], [x, LAVA_Y, z]];
    const hidden = [0.02, 0.5, 0.98].every((a) => [0.02, 0.5, 0.98].every((b) => skin.buried([x + a * cell, LAVA_Y, z + b * cell], [0, 1, 0], 0.15)));
    if (!hidden) send(pts, heat);
  }
  // The fall and the pool in its channel.
  const sides = skin.fine ? 12 : 7, c = FALL.at;
  const at = (k: number, i: number): Point => { const [y, r] = STREAM[k]!, w = (i / sides) * 2 * Math.PI, f = 1 + 0.16 * Math.sin(w * 3 + k); return [c + r * f * Math.cos(w), y, c + r * f * Math.sin(w)]; };
  for (let k = 0; k + 1 < STREAM.length; k++) for (let i = 0; i < sides; i++) {
    const a = STREAM[k]![2], b = STREAM[k + 1]![2], pts = [at(k + 1, i + 1), at(k + 1, i), at(k, i), at(k, i + 1)];
    skin.emit('pad', [1, 1, 1], pts, [b, b, a, a].map((v): Point => [v, v, v]));
  }
  const y = SPOUT.y[0] + 0.52, w = SPOUT.half - 0.2, q = (p: number, s: number, h = y): Point => [(p - s) * S, h, (p + s) * S], out = SPOUT.r[1];
  send([q(1.9, -w), q(out, -w * 0.75), q(out, w * 0.75), q(1.9, w)].reverse(), () => 1.1);
  // Over the lip: a tongue that bends into the fall.
  const p = 5.75, rim = FALL.top;
  const tongue = [q(out, -w * 0.75), q(p - 0.1, -0.46, rim), q(p - 0.1, 0.46, rim), q(out, w * 0.75)];
  send([...tongue].reverse(), () => 1.15);
  send(tongue.map(([x, h, z]): Point => [x, h - 0.12, z]), () => 0.9); // seen from below
  send(Array.from({ length: sides }, (_, i) => at(0, sides - i)), () => 1.2);
}
