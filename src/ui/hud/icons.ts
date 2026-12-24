// HUD symbols as polygons in a 100 x 100 box (weapons: 100 x 44), drawn in code. Weapon silhouettes follow the side view of
// the game's own models (src/render/viewmodels/weaponModels.ts); the barrel points right, towards the victim in the kill feed.
import type { PowerKind, WeaponId } from '../../core/types';

export type Poly = readonly number[]; // x, y pairs

const WEAPON_SHAPES: Readonly<Record<WeaponId, readonly Poly[]>> = {
  pulse: [
    [0, 9, 17, 9, 17, 11, 25, 11, 25, 5, 30, 5, 30, 0, 36, 0, 36, 4, 52, 4, 52, 6, 74, 6, 74, 9, 84, 9, 84, 11, 92, 11, 92, 9, 100, 9, 100, 18, 92, 18, 92, 16, 84, 16, 84, 18, 74, 18, 74, 21, 52, 21, 51, 42, 43, 42, 44, 22, 34, 22, 27, 41, 19, 37, 27, 21, 23, 20, 23, 17, 17, 17, 17, 20, 5, 20, 5, 23, 0, 23],
  ],
  shotgun: [
    [0, 15, 24, 9, 24, 5, 32, 5, 32, 2, 37, 2, 37, 4, 50, 4, 52, 6, 90, 6, 90, 3, 95, 3, 95, 6, 100, 6, 100, 13, 88, 13, 88, 18, 24, 18, 24, 20, 3, 27],
    [57, 20, 79, 20, 79, 26, 57, 26],
    [27, 20, 37, 20, 29, 36, 21, 32],
  ],
  plasma: [
    [6, 9, 20, 9, 20, 2, 29, 2, 29, 8, 58, 8, 58, 3, 68, 3, 68, 33, 58, 33, 58, 32, 26, 32, 26, 30, 18, 44, 8, 39, 14, 29, 6, 28, 0, 22, 0, 15],
    [71, 3, 100, 5, 100, 10, 71, 11],
    [71, 15, 90, 16, 90, 21, 71, 22],
    [71, 26, 100, 27, 100, 32, 71, 34],
  ],
  rocket: [
    [0, 9, 7, 6, 16, 6, 16, 0, 26, 0, 26, 6, 32, 6, 36, 3, 58, 3, 62, 6, 76, 6, 76, 28, 56, 28, 56, 36, 40, 36, 40, 29, 32, 43, 22, 38, 27, 28, 7, 28, 0, 25],
    [79, 4, 100, 4, 100, 30, 79, 30],
  ],
  rail: [
    [0, 12, 11, 12, 11, 3, 17, 3, 17, 6, 38, 6, 38, 12, 47, 12, 47, 14, 98, 14, 98, 18, 47, 18, 47, 23, 27, 23, 20, 36, 12, 32, 17, 23, 15, 23, 15, 20, 5, 20, 5, 25, 0, 25],
    [52, 10, 57, 10, 57, 22, 52, 22],
    [65, 10, 70, 10, 70, 22, 65, 22],
    [78, 10, 83, 10, 83, 22, 78, 22],
    [92, 8, 97, 8, 97, 24, 92, 24],
  ],
};
export const WEAPON_ICON_RATIO = 0.44;

export type IconId =
  | 'health' | 'healthBroken' | 'healthOver' | 'armor1' | 'armor2' | 'armor3' | 'armorOff'
  | 'eliminate' | 'void' | 'hazard' | 'lead' | 'tied' | 'clock' | 'target' | 'streak' | 'up' | 'down' | 'life' | 'wave' | PowerKind;

// Vital core: a leaning centre blade with two detached side blocks (reads as a cross, built from the HUD's blades).
const CORE_LEFT: Poly = [6, 34, 29, 34, 22, 66, -1, 66];
const CORE_RIGHT: Poly = [78, 34, 101, 34, 94, 66, 71, 66];
const CORE_BAR: Poly = [41, 2, 72, 2, 59, 98, 28, 98];
// Lamellar armour: up to three stacked chevron plates; more plates = more armour.
const PLATE_1: Poly = [4, 4, 50, 22, 96, 4, 96, 32, 50, 52, 4, 32];
const PLATE_2: Poly = [12, 43, 50, 60, 88, 43, 88, 57, 50, 76, 12, 57];
const PLATE_3: Poly = [24, 69, 50, 82, 76, 69, 76, 76, 50, 98, 24, 76];
const OCT_OUT: Poly = [30, 2, 70, 2, 98, 30, 98, 70, 70, 98, 30, 98, 2, 70, 2, 30];
const OCT_IN: Poly = [36, 16, 16, 36, 16, 64, 36, 84, 64, 84, 84, 64, 84, 36, 64, 16];

const ICONS: Readonly<Record<IconId, readonly Poly[]>> = {
  health: [CORE_LEFT, CORE_BAR, CORE_RIGHT],
  // Broken core: the blade is split by a jagged gap and the halves are offset.
  healthBroken: [[2, 24, 25, 24, 18, 56, -5, 56], [35, 0, 66, 0, 61, 36, 48, 28, 42, 44, 29, 40], [50, 50, 60, 60, 74, 48, 68, 100, 37, 100, 43, 58], [82, 46, 105, 46, 98, 78, 75, 78]],
  healthOver: [CORE_LEFT, CORE_BAR, CORE_RIGHT, [2, 2, 26, 2, 24, 13, 12, 13, 10, 24, -2, 24], [98, 98, 74, 98, 76, 87, 88, 87, 90, 76, 102, 76]],
  armor1: [PLATE_1],
  armor2: [PLATE_1, PLATE_2],
  armor3: [PLATE_1, PLATE_2, PLATE_3],
  armorOff: [[4, 4, 50, 22, 96, 4, 96, 14, 50, 33, 4, 14], [4, 78, 14, 78, 50, 96, 86, 78, 96, 78, 50, 100]],
  eliminate: [[4, 10, 18, 0, 50, 36, 82, 0, 96, 10, 63, 50, 96, 90, 82, 100, 50, 64, 18, 100, 4, 90, 37, 50]],
  void: [[4, 6, 50, 34, 96, 6, 96, 24, 50, 52, 4, 24], [22, 46, 50, 63, 78, 46, 78, 62, 50, 79, 22, 62], [40, 82, 50, 88, 60, 82, 50, 100]],
  hazard: [[58, 0, 20, 56, 44, 56, 34, 100, 82, 38, 56, 38, 72, 0]],
  lead: [[14, 60, 32, 60, 24, 98, 6, 98], [48, 2, 66, 2, 46, 98, 28, 98], [76, 32, 94, 32, 80, 98, 62, 98]],
  tied: [[12, 22, 100, 22, 95, 42, 7, 42], [6, 58, 94, 58, 89, 78, 1, 78]],
  clock: [OCT_OUT, OCT_IN, [44, 26, 56, 26, 56, 48, 74, 60, 68, 70, 44, 55]],
  target: [OCT_OUT, OCT_IN, [40, 38, 60, 38, 60, 62, 40, 62]],
  streak: [[8, 52, 50, 10, 92, 52, 92, 72, 50, 32, 8, 72], [8, 80, 50, 40, 92, 80, 92, 100, 50, 60, 8, 100]],
  up: [[50, 14, 98, 84, 2, 84]],
  down: [[2, 16, 98, 16, 50, 86]],
  // A fighter: head and shoulders. The core above is the health of one life, this counts the lives.
  life: [[38, 4, 62, 4, 72, 14, 72, 34, 62, 44, 38, 44, 28, 34, 28, 14], [26, 52, 74, 52, 96, 72, 96, 98, 4, 98, 4, 72]],
  // Two crests rolling to the right.
  wave: [[0, 40, 24, 12, 50, 34, 76, 12, 100, 40, 100, 56, 76, 32, 50, 54, 24, 32, 0, 56], [0, 74, 24, 46, 50, 68, 76, 46, 100, 74, 100, 90, 76, 66, 50, 88, 24, 66, 0, 90]],
  // The silhouettes of the holograms (render/powerModels.ts).
  powerDamage: [[50, 2, 96, 40, 96, 62, 50, 24, 4, 62, 4, 40], [50, 38, 96, 76, 96, 98, 50, 60, 4, 98, 4, 76]],
  powerShield: [[50, 0, 90, 14, 90, 52, 74, 80, 50, 100, 26, 80, 10, 52, 10, 14], [50, 20, 30, 28, 30, 50, 50, 78, 70, 50, 70, 28]],
  powerDrain: [[50, 0, 66, 30, 82, 56, 82, 72, 70, 92, 50, 100, 30, 92, 18, 72, 18, 56, 34, 30], [38, 54, 32, 64, 34, 76, 46, 86, 44, 70]],
  powerAmmo: [[24, 24, 38, 28, 50, 40, 62, 28, 76, 24, 92, 32, 100, 50, 92, 68, 76, 76, 62, 72, 50, 60, 38, 72, 24, 76, 8, 68, 0, 50, 8, 32],
    [25, 40, 16, 44, 14, 50, 16, 56, 25, 60, 33, 57, 40, 50, 33, 43], [75, 40, 67, 43, 60, 50, 67, 57, 75, 60, 84, 56, 86, 50, 84, 44]],
};

function fillPolys(ctx: CanvasRenderingContext2D, polys: readonly Poly[], x: number, y: number, s: number): void {
  ctx.beginPath();
  for (const p of polys) {
    ctx.moveTo(x + p[0]! * s, y + p[1]! * s);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(x + p[i]! * s, y + p[i + 1]! * s);
    ctx.closePath();
  }
}

function paint(ctx: CanvasRenderingContext2D, color: string, outline: number, rule: CanvasFillRule): void {
  if (outline > 0) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = outline * 2;
    ctx.strokeStyle = 'rgba(5,7,11,0.82)';
    ctx.stroke();
  }
  ctx.fillStyle = color;
  ctx.fill(rule);
}

/** Any symbol given as polygons in the 100 x 100 box (menu icons, emblem). */
export function drawPolys(ctx: CanvasRenderingContext2D, polys: readonly Poly[], x: number, y: number, size: number, color: string, outline = 0): void {
  fillPolys(ctx, polys, x, y, size / 100);
  paint(ctx, color, outline, 'evenodd');
}

/** Symbol with its box at (x, y), `size` px wide and high. */
export function drawIcon(ctx: CanvasRenderingContext2D, id: IconId, x: number, y: number, size: number, color: string, outline = 0): void {
  fillPolys(ctx, ICONS[id], x, y, size / 100);
  paint(ctx, color, outline, 'evenodd'); // the octagons have holes
}

/** Weapon silhouette with its box at (x, y), `width` px wide and `width * WEAPON_ICON_RATIO` high. */
export function drawWeapon(ctx: CanvasRenderingContext2D, id: WeaponId, x: number, y: number, width: number, color: string, outline = 0): void {
  fillPolys(ctx, WEAPON_SHAPES[id], x, y, width / 100);
  paint(ctx, color, outline, 'nonzero'); // the coils overlap the barrel
}

/** Armour symbol for a value: more plates from 50 and from 100 upwards; an empty rail without armour. */
export function armorIcon(armor: number): IconId {
  return armor <= 0 ? 'armorOff' : armor <= 50 ? 'armor1' : armor <= 100 ? 'armor2' : 'armor3';
}
