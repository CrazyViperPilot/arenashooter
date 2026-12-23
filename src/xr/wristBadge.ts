// Emblem on the wrist dock of the off-hand controller (docs/menu-lobby). It fills the dock while a menu is open and the wrist
// HUD is therefore hidden; otherwise the dock would be an empty plate. Pure geometry in the dock's plane, x right, y up.
import { BufferGeometry, Color, Float32BufferAttribute, ShapeUtils, Vector2 } from 'three';
import type { Poly } from '../ui/hud/icons';
import { EMBLEM_BLADES, EMBLEM_RING, EMBLEM_SHOT } from '../ui/menu/brand';

/** Size of the wrist HUD's quad on the dock (metres), and of the emblem on it. */
const W = 0.162, H = 0.087, SIZE = 0.062;
const PLATE = 0x080c14, INK = 0xaab8cc, SHOT = 0x35d0ff;

/** `base`: colour of the material that draws it; the vertex colours are divided by it, so they come out as listed above. */
export function wristBadgeGeometry(base: number): BufferGeometry {
  const pos: number[] = [], col: number[] = [], by = new Color(base);
  const add = (points: Vector2[], z: number, hex: number): void => {
    const p = points.filter((v, i) => !v.equals(points[(i + 1) % points.length]!));
    if (ShapeUtils.isClockWise(p)) p.reverse();
    const c = new Color(hex);
    for (const t of ShapeUtils.triangulateShape(p, [])) for (const i of t) {
      pos.push(p[i]!.x, p[i]!.y, z);
      col.push(c.r / by.r, c.g / by.g, c.b / by.b);
    }
  };
  const poly = (q: Poly): Vector2[] => Array.from({ length: q.length / 2 }, (_, i) =>
    new Vector2((q[i * 2]! / 100 - 0.5) * SIZE, (0.5 - q[i * 2 + 1]! / 100) * SIZE));
  add([new Vector2(-W / 2, -H / 2), new Vector2(W / 2, -H / 2), new Vector2(W / 2, H / 2), new Vector2(-W / 2, H / 2)], -0.001, PLATE);
  for (const q of [...EMBLEM_RING, ...EMBLEM_BLADES]) add(poly(q), 0, INK);
  add(poly(EMBLEM_SHOT), 0.0005, SHOT);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  // Unlit, but it is merged with the controller's accents, which have normals.
  g.setAttribute('normal', new Float32BufferAttribute(pos.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  return g;
}
