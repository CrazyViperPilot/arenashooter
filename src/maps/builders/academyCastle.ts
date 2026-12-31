// What stands around SPELLWICK HALL: battlements on the outer walls, and beyond them the towers of the castle with their pointed roofs and
// lit windows. Nothing of it can be reached. The hills, the lake and the moon belong to the sky (render/Sky.ts).
import { CROWN_Y, OUT, SIDE, WALL } from '../academy';
import { halves } from './academyParts';
import { hash } from './archiveParts';
import { type Frame, type Finish, radial } from './steelwork';
import { place } from './templeParts';

interface Tower { x: number; z: number; r: number; h: number; roof: number; seed: number }
/** The large one with the dial strikes the hours (`arena_towerbell`). */
export const CLOCK = { x: -34, z: -30, r: 4.6, h: 25, roof: 13, seed: 1 } as const;
const TOWERS: readonly Tower[] = [
  CLOCK,
  { x: -27.5, z: -10, r: 2.6, h: 17.5, roof: 8, seed: 2 }, { x: -31, z: 8, r: 3.4, h: 15, roof: 9, seed: 3 }, { x: -26, z: 27, r: 3, h: 21, roof: 10, seed: 4 },
  { x: -6, z: 35, r: 3.8, h: 18, roof: 11, seed: 5 }, { x: 14, z: 30, r: 2.4, h: 16, roof: 7, seed: 6 }, { x: 33, z: 27, r: 4.2, h: 23, roof: 13, seed: 7 },
  { x: 28, z: 6, r: 2.8, h: 19, roof: 9, seed: 8 }, { x: 37, z: -8, r: 3.6, h: 16, roof: 10, seed: 9 }, { x: 27, z: -25, r: 3.2, h: 20, roof: 11, seed: 10 },
  { x: 5, z: -36, r: 3.4, h: 22, roof: 12, seed: 11 }, { x: -14, z: -30, r: 2.4, h: 17, roof: 8, seed: 12 },
];

function tower(f: Frame, { x, z, r, h, roof, seed }: Tower): void {
  const n = f.fine ? 12 : 8, g = place(f, x, 0, z);
  g.lathe('y', [0, 0, 0], n, [[-4, r, 'limeDeep'], [h - 2.4, r, 'limeDeep'], [h - 1.4, r + 0.5, 'limestone'], [h, r + 0.5]]);
  g.lathe('y', [0, 0, 0], n, [[h - 0.3, r + 0.95, 'roofSlateDeep'], [h + roof * 0.3, r * 0.62, 'roofSlate'], [h + roof, 0]]);
  g.lathe('y', [0, 0, 0], n, [[h, r + 0.4, 'limeDeep'], [h - 0.3, r + 0.95]]); // eaves, from below
  g.lathe('y', [0, h + roof - 0.1, 0], 4, [[0, 0.06, 'brassHot'], [0.7, 0.05, 'brassHot'], [0.8, 0.22, 'brassHot'], [1.2, 0]]);
  // Windows on the side of the arena.
  const face = Math.atan2(-x, -z), k = Math.round((h - 11) / 2.7);
  for (let j = 0; j < k; j++) for (const s of [-0.62, 0, 0.62]) {
    const q = hash(seed, j, s);
    if (q < 0.3) continue;
    const w = 0.26 + 0.1 * hash(seed, j), a = face + s, y = 10.6 + j * 2.7 + (s === 0 ? 0 : 0.8), d = (r + (y > h - 2.6 ? 0.55 : 0)) + 0.03, m: Finish = q < 0.55 ? 'hallWindowDim' : 'hallWindow';
    const v = radial(g, a, d);
    v.face(m, [-w, y, 0], [w, y, 0], [w, y + 0.95, 0], [0, y + 1.4, 0], [-w, y + 0.95, 0]);
  }
}

export function castle(f: Frame): void {
  // Battlements on the outer walls: merlons with a coping.
  halves(f, (g) => {
    const run = (w: Frame, x0: number, x1: number): void => {
      const n = Math.round((x1 - x0) / (g.fine ? 1.75 : 2.6));
      for (let i = 0; i < n; i++) {
        const x = x0 + ((x1 - x0) * (i + 0.5)) / n;
        w.box('limestone', x, CROWN_Y + 0.42, -0.5, ((x1 - x0) / n) * 0.56, 0.84, 0.98, false);
        w.face('limePale', [x - 0.55, CROWN_Y + 0.84, 0.05], [x + 0.55, CROWN_Y + 0.84, 0.05], [x + 0.55, CROWN_Y + 1.05, -0.5], [x - 0.55, CROWN_Y + 1.05, -0.5]);
        w.face('limePale', [x + 0.55, CROWN_Y + 0.84, -1.05], [x - 0.55, CROWN_Y + 0.84, -1.05], [x - 0.55, CROWN_Y + 1.05, -0.5], [x + 0.55, CROWN_Y + 1.05, -0.5]);
      }
      w.face('limePale', [x0, CROWN_Y - 0.24, 0.1], [x1, CROWN_Y - 0.24, 0.1], [x1, CROWN_Y, 0.1], [x0, CROWN_Y, 0.1]);
      w.face('limePale', [x0, CROWN_Y - 0.24, 0], [x1, CROWN_Y - 0.24, 0], [x1, CROWN_Y - 0.24, 0.1], [x0, CROWN_Y - 0.24, 0.1]);
    };
    run(place(g, WALL, 0, 0, 3), -OUT, OUT);
    const north = place(g, 0, 0, -WALL);
    run(north, SIDE[1] + 0.7, OUT);
    run(north, -OUT, -SIDE[1] - 0.7);
  });
  for (const t of TOWERS) tower(f, t);
  // Dial of the clock tower.
  const d = radial(place(f, CLOCK.x, 0, CLOCK.z), Math.atan2(-CLOCK.x, -CLOCK.z), CLOCK.r + 0.62), y = 21.4, n = f.fine ? 20 : 12;
  d.lathe('z', [0, y, 0], n, [[-0.6, 2.5, 'limePale'], [0.05, 2.35, 'brassHot'], [0.05, 2.1]]);
  d.face('hallWindow', ...Array.from({ length: n }, (_, i): [number, number, number] => [2.1 * Math.cos((i * 2 * Math.PI) / n), y + 2.1 * Math.sin((i * 2 * Math.PI) / n), 0.05]));
  for (let i = 0; i < 12; i++) d.box('oakDeep', 1.75 * Math.cos((i * Math.PI) / 6), y + 1.75 * Math.sin((i * Math.PI) / 6), 0.09, 0.16, 0.16, 0.02, false);
  d.beam('oakDeep', 0, y, 0.9, y + 0.75, 0.1, 0.16, 0.02);
  d.beam('oakDeep', 0, y, -0.5, y + 1.55, 0.1, 0.12, 0.02);
}
