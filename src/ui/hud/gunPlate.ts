// Ammunition plate on the weapon (canvas drawing; the mesh belongs to render/viewmodels/Viewmodel.ts).
// VR: the only ammo display, with large digits. Desktop: the numbers are in the corner panel, so the plate only carries the
// magazine gauge and the state symbol and repeats no digits.
import type { Language } from '../../config/language';
import { getLanguage, t } from '../../i18n/i18n';
import { WEAPONS } from '../../config/weapons';
import type { WeaponId } from '../../core/types';
import { drawIcon, drawWeapon } from './icons';
import { ammoState } from './model';
import { blade, segmentBar } from './shapes';
import { HUD_COLORS, LEAN, rgba, weaponTint } from './tokens';
import { drawText, textWidth } from './type';

export const GUN_PLATE = { w: 256, h: 128, steps: 8 } as const;

export interface GunPlateState {
  weapon: WeaponId;
  mag: number;
  reserve: number;
  reloading: boolean;
  /** Reload progress in `GUN_PLATE.steps`, -1 = idle. */
  step: number;
  /** Desktop: gauge only. */
  compact: boolean;
  /** VR: health is critical (the wrist panel is out of view while aiming). */
  critical: boolean;
  /** The variant's weapon never runs dry: a sign instead of a number. */
  endless: boolean;
  /** Part of the state, so the words on the plate follow a change. */
  language: Language;
}

export function createGunPlateState(): GunPlateState {
  return { weapon: 'pulse', mag: -1, reserve: -1, reloading: false, step: -1, compact: false, critical: false, endless: false, language: getLanguage() };
}

export function gunPlateEqual(a: GunPlateState, b: GunPlateState): boolean {
  return a.weapon === b.weapon && a.mag === b.mag && a.reserve === b.reserve && a.reloading === b.reloading && a.step === b.step
    && a.compact === b.compact && a.critical === b.critical && a.endless === b.endless && a.language === b.language;
}

export function copyGunPlate(from: GunPlateState, to: GunPlateState): void {
  to.weapon = from.weapon; to.mag = from.mag; to.reserve = from.reserve; to.reloading = from.reloading;
  to.step = from.step; to.compact = from.compact; to.critical = from.critical; to.endless = from.endless; to.language = from.language;
}

export function drawGunPlate(ctx: CanvasRenderingContext2D, s: GunPlateState): void {
  const { w: W, h: H } = GUN_PLATE;
  const def = WEAPONS[s.weapon], tint = weaponTint(def.color), state = ammoState(s.weapon, s.mag, s.reserve);
  const empty = state === 'empty', low = state === 'low';
  const loaded = def.magSize > 0 ? s.mag : s.reserve;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = empty ? HUD_COLORS.danger : rgba(HUD_COLORS.plate, 0.86);
  // chamfered screen, cut like the plates of the HUD
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(W - 26, 0);
  ctx.lineTo(W, 26);
  ctx.lineTo(W, H);
  ctx.lineTo(26, H);
  ctx.lineTo(0, H - 26);
  ctx.closePath();
  ctx.fill();
  blade(ctx, 0, 0, 7, H - 26, empty ? HUD_COLORS.inkDark : tint, { lean: 0 });

  const total = def.magSize > 0 ? def.magSize : def.maxAmmo, segs = 10;
  const gx = 24, gw = W - 24 - 22, bar = (h: number): void => {
    const y = H - h - 14;
    if (s.reloading) segmentBar(ctx, gx, y, gw, h, GUN_PLATE.steps, s.step, GUN_PLATE.steps, HUD_COLORS.ink, { gap: 5 });
    else segmentBar(ctx, gx, y, gw, h, segs, loaded, total, low ? HUD_COLORS.warn : tint, { gap: 4 });
  };

  if (s.compact) {
    if (empty) {
      drawWeapon(ctx, s.weapon, 40, 30, 150, HUD_COLORS.inkDark);
      ctx.beginPath();
      ctx.moveTo(34, 104);
      ctx.lineTo(212, 22);
      ctx.lineWidth = 9;
      ctx.strokeStyle = HUD_COLORS.inkDark;
      ctx.stroke();
      return;
    }
    bar(56);
    if (low && !s.reloading) drawIcon(ctx, 'down', W / 2 - 14, 14, 28, HUD_COLORS.warn);
    else blade(ctx, 26, 22, 60, 8, s.reloading ? HUD_COLORS.ink : tint);
    return;
  }

  if (empty) {
    drawText(ctx, t('EMPTY'), W / 2 + 4, 82, 42, HUD_COLORS.inkDark, { lean: LEAN, weight: 0.19, align: 'center' });
    if (s.critical) criticalTab(ctx, W, HUD_COLORS.inkDark, HUD_COLORS.danger);
    return;
  }
  const ink = low ? HUD_COLORS.warn : HUD_COLORS.ink, base = 86;
  if (s.reloading) {
    drawText(ctx, t('RELOAD'), 26, base - 12, 40, HUD_COLORS.ink, { lean: LEAN, weight: 0.18 });
  } else {
    if (s.endless) drawIcon(ctx, 'powerAmmo', 24, 8, 88, ink);
    else drawText(ctx, String(loaded), 26, base, 66, ink, { lean: LEAN, weight: 0.18 });
    if (def.magSize > 0) drawText(ctx, String(s.reserve), W - 20, base, 34, s.reserve === 0 ? HUD_COLORS.warn : HUD_COLORS.inkDim, { lean: LEAN, align: 'right' });
    else if (!s.critical) drawWeapon(ctx, s.weapon, W - 104, base - 40, 84, tint);
    if (low) drawIcon(ctx, 'down', 26 + textWidth(String(loaded), 66) + 26, 40, 24, HUD_COLORS.warn);
  }
  bar(18);
  if (s.critical) criticalTab(ctx, W, HUD_COLORS.danger, HUD_COLORS.inkDark);
}

/** Filled tab with the broken core at the top edge: "your health is critical" without looking at the wrist. */
function criticalTab(ctx: CanvasRenderingContext2D, W: number, fill: string, ink: string): void {
  blade(ctx, W - 108, 0, 70, 46, fill, { lean: 0, notch: 14, notchAt: 'bl' });
  drawIcon(ctx, 'healthBroken', W - 88, 7, 32, ink);
}
