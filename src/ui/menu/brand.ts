// Brand of the game: emblem and word mark for "ArenaShooter", built from the HUD's blades and typeface (docs/menu-lobby).
// Emblem: an arena wall seen from above, broken open at two opposite gates; two leaning blades meet in it as an "A" and a
// shot cuts through as its cross bar. Works in one colour, from 16 px favicon size up to the relief in the lobby.
import { drawPolys, type Poly } from '../hud/icons';
import { HUD_COLORS, LEAN } from '../hud/tokens';
import { drawText, textPath, textWidth } from '../hud/type';

const half: Poly = [76, 8, 70, 2, 30, 2, 2, 30, 2, 70, 8, 76, 15, 69, 12, 66, 12, 34, 34, 12, 66, 12, 69, 15];
/** Arena wall: two point-symmetric halves with a gate in the north-east and in the south-west. */
export const EMBLEM_RING: readonly Poly[] = [half, half.map((v) => 100 - v)];
/** The two blades of the A. The right one is cut short where the shot passes. */
export const EMBLEM_BLADES: readonly Poly[] = [
  [18, 82, 47, 20, 61, 20, 32, 82],
  [57, 34, 64, 20, 71, 35, 71, 35, 64, 49],
  [68, 58, 75, 44, 84, 63, 84, 82, 79, 82],
];
/** The shot: cross bar of the A, leaving the arena through the open gate. */
export const EMBLEM_SHOT: Poly = [40, 64, 45, 54, 60, 54, 92, 13, 97, 18, 65, 64];

export function drawEmblem(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, ink: string = HUD_COLORS.ink, accent: string = HUD_COLORS.self): void {
  drawPolys(ctx, EMBLEM_RING, x, y, size, ink);
  drawPolys(ctx, EMBLEM_BLADES, x, y, size, ink);
  drawPolys(ctx, [EMBLEM_SHOT], x, y, size, accent);
}

/**
 * One word in two weights: ARENA carries (own heavy letters as polygons, cap height 100), SHOOTER follows in the HUD's
 * strokes. Its R ends in a leg of its own that grows out of the bowl without a corner.
 */
const A: readonly Poly[] = [[0, 100, 0, 17, 17, 0, 50, 0, 67, 17, 67, 100, 43, 100, 43, 75, 24, 75, 24, 100], [24, 24, 24, 52, 43, 52, 43, 24]];
const R: readonly Poly[] = [[0, 0, 50, 0, 67, 17, 67, 46, 55, 58, 67, 70, 67, 100, 43, 100, 43, 78, 33, 68, 24, 68, 24, 100, 0, 100], [24, 24, 24, 45, 43, 45, 43, 24]];
const E: readonly Poly[] = [[0, 0, 60, 0, 60, 24, 24, 24, 24, 38, 54, 38, 54, 62, 24, 62, 24, 76, 60, 76, 60, 100, 0, 100]];
const N: readonly Poly[] = [[0, 100, 0, 0, 25, 0, 45, 46, 45, 0, 69, 0, 69, 100, 44, 100, 24, 54, 24, 100]];
const HEAVY: readonly (readonly [readonly Poly[], number])[] = [[A, 67], [R, 67], [E, 60], [N, 69], [A, 67]];
const HEAVY_TRACK = 12;
const JOIN = 19;
const LIGHT = { weight: 0.1, track: 0.2, lean: LEAN } as const;
const LEG = [[0.32, 0.52], [0.59, 0.8], [0.59, 1]] as const;

const heavyWidth = HEAVY.reduce((w, [, g]) => w + g + HEAVY_TRACK, -HEAVY_TRACK);
const lightX = heavyWidth + JOIN;
const lightWidth = textWidth('SHOOTER', 100, LIGHT.track);
const legX = lightX + textWidth('SHOOTE', 100, LIGHT.track) + LIGHT.track * 100;

/** Heavy letters as leaning polygons in the 100-unit cap box, baseline at y = 100. */
function heavyPolys(): Poly[] {
  const out: Poly[] = [];
  let x = 0;
  for (const [polys, w] of HEAVY) {
    for (const p of polys) out.push(p.map((v, i) => (i % 2 === 0 ? x + v + LEAN * (100 - p[i + 1]!) : v)));
    x += w + HEAVY_TRACK;
  }
  return out;
}
const HEAVY_POLYS = heavyPolys();
const LEG_POINTS = LEG.map(([x, y]) => [legX + x * 100 + LEAN * (100 - y * 100), y * 100] as const);

/** Width of the word mark at cap height `cap`, without the lean at its right end. */
export function wordmarkWidth(cap: number): number {
  return ((lightX + lightWidth) * cap) / 100;
}

/** Word mark with its baseline at y. Returns the width. */
export function drawWordmark(ctx: CanvasRenderingContext2D, x: number, y: number, cap: number, ink: string = HUD_COLORS.ink, accent: string = HUD_COLORS.self): number {
  const k = cap / 100;
  drawPolys(ctx, HEAVY_POLYS, x, y - cap, cap, ink);
  drawText(ctx, 'SHOOTEP', x + lightX * k, y, cap, accent, LIGHT);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  ctx.beginPath();
  for (const [px, py] of LEG_POINTS) ctx.lineTo(x + px * k, y - cap + py * k);
  ctx.strokeStyle = accent;
  ctx.lineWidth = LIGHT.weight * cap;
  ctx.stroke();
  return wordmarkWidth(cap);
}

const num = (v: number): string => String(Math.round(v * 10) / 10);
const poly = (p: Poly): string => {
  let d = '';
  for (let i = 0; i < p.length; i += 2) d += `${i === 0 ? 'M' : 'L'}${num(p[i]!)} ${num(p[i + 1]!)}`;
  return `${d}Z`;
};

/** Emblem as SVG path data in a 100 x 100 box. */
export function emblemPaths(): { ink: string; accent: string } {
  return { ink: [...EMBLEM_RING, ...EMBLEM_BLADES].map(poly).join(''), accent: poly(EMBLEM_SHOT) };
}

/** Word mark as SVG path data at cap height 100: `ink` is filled (even-odd), `accent` stroked, `leg` stroked with butt ends. */
export function wordmarkPaths(): { width: number; ink: string; accent: string; leg: string; dx: number; stroke: number } {
  const t = textPath('SHOOTEP', 100, LIGHT);
  return {
    width: Math.ceil(lightX + lightWidth + LEAN * 100), ink: HEAVY_POLYS.map(poly).join(''), accent: t.d, dx: Math.round(lightX), stroke: t.stroke,
    leg: LEG_POINTS.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${num(x)} ${num(y)}`).join(''),
  };
}

/**
 * Word mark for the relief in the lobby: filled outlines (first contour, then its holes) and the centre lines of the strokes, in
 * units of the cap height with the baseline at y = 0 and y up.
 */
export function wordmarkRelief(): { width: number; stroke: number; letters: [number, number][][][]; lines: [number, number][][] } {
  const up = (x: number, y: number): [number, number] => [x / 100, y / 100];
  const letters: [number, number][][][] = [];
  let i = 0;
  for (const [polys] of HEAVY) {
    letters.push(polys.map(() => {
      const p = HEAVY_POLYS[i++]!, out: [number, number][] = [];
      for (let k = 0; k < p.length; k += 2) out.push(up(p[k]!, 100 - p[k + 1]!));
      return out;
    }));
  }
  const t = textPath('SHOOTEP', 100, LIGHT), lines: [number, number][][] = [];
  for (const d of t.d.split('M').slice(1)) {
    const line = d.replace('Z', '').split('L').map((q) => q.split(' ').map(Number)).map(([x, y]) => up(x! + lightX, -y!));
    if (d.endsWith('Z')) line.push(line[0]!);
    lines.push(line);
  }
  lines.push(LEG_POINTS.map(([x, y]) => up(x, 100 - y)));
  return { width: wordmarkWidth(1), stroke: LIGHT.weight, letters, lines };
}
