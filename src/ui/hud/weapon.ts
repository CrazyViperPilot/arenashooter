// Weapon and ammunition: state of the own weapon and the desktop panel (ammo, reserve, reload, weapon rack).
import { t } from '../../i18n/i18n';
import { WEAPONS } from '../../config/weapons';
import { WEAPON_ORDER, type WeaponId } from '../../core/types';
import type { Actor } from '../../sim/Actor';
import { Panel } from '../Panel';
import { drawIcon, drawWeapon, WEAPON_ICON_RATIO } from './icons';
import { HUD_SIZES } from './layout';
import { actionStep, ammoState, createRack, Pulse, readRack, type AmmoState, type RackSlot } from './model';
import { blade, plate, segmentBar } from './shapes';
import { HUD_COLORS, LEAN, rgba, weaponTint, type HudStyle } from './tokens';
import { drawText, textWidth } from './type';

/** Seconds the rack stays emphasised after a weapon change. */
export const SWITCH_SECONDS = 1.6;
const ACTION_STEPS = 10;

export class WeaponState {
  alive = false;
  weapon: WeaponId = 'pulse';
  mag = 0;
  reserve = 0;
  state: AmmoState = 'ok';
  /** The variant's weapon never runs dry: a sign instead of a number. */
  endless = false;
  reloading = false;
  /** Reload / recharge progress in tenths, -1 = idle. */
  step = -1;
  readonly rack = createRack();
  readonly switched = new Pulse(SWITCH_SECONDS, 1);
  /** Trigger pulled without ammunition. */
  readonly dry = new Pulse(0.3, 2);
  private first = true;

  /** Returns true when something visible changed. */
  sync(a: Pick<Actor, 'alive' | 'weapon' | 'pendingWeapon' | 'weapons' | 'weaponPhase' | 'weaponTimer'>, endless = false): boolean {
    const target = a.pendingWeapon ?? a.weapon; // the panel shows the choice at once, not after the lowering animation
    const slot = a.weapons[target];
    const state = ammoState(target, slot.mag, slot.reserve), reloading = a.weaponPhase === 'reloading' && target === a.weapon;
    const step = target === a.weapon ? actionStep(a.weaponPhase, a.weaponTimer, a.weapon, ACTION_STEPS) : -1;
    let changed = readRack(a, this.rack);
    if (target !== this.weapon && !this.first && a.alive) this.switched.fire();
    if (a.alive !== this.alive || target !== this.weapon || slot.mag !== this.mag || slot.reserve !== this.reserve || state !== this.state
      || reloading !== this.reloading || step !== this.step || endless !== this.endless) changed = true;
    this.first = false;
    this.alive = a.alive;
    this.weapon = target;
    this.mag = slot.mag;
    this.reserve = slot.reserve;
    this.state = state;
    this.endless = endless;
    this.reloading = reloading;
    this.step = step;
    return changed;
  }

  tick(dt: number): boolean {
    const a = this.switched.tick(dt), b = this.dry.tick(dt);
    return a || b;
  }

  /** Rounds ready to fire (magazine, or the whole stock for weapons without one). */
  get loaded(): number {
    return WEAPONS[this.weapon].magSize > 0 ? this.mag : this.reserve;
  }
}

// Everything hangs on one slanted line at the right screen edge: ammunition below, the weapon rack as a narrow column above.
// The column stays right of the weapon model. Weapons without a magazine carry their stock gauge on the model itself, right where the
// plate would repeat it, so their plate is narrow and shows the number only.
const H = HUD_SIZES.weapon.h;
const PLATE = { w: 236, wStock: 116, wEmpty: 172, h: 94, bottom: H - 6 } as const;
const SLOT = { h: 34, gap: 5, idle: 66, idleWide: 104, active: 120, activeWide: 246 } as const;
const RIGHT = HUD_SIZES.weapon.w - 4 - LEAN * (H - 10);

/** Right end of the slanted line at canvas height y. */
const rightAt = (y: number): number => RIGHT + LEAN * (PLATE.bottom - y);

/** Desktop: lower right corner. */
export class WeaponPanel extends Panel {
  constructor(private readonly state: WeaponState, private readonly style: HudStyle, private readonly ss: number) {
    const s = HUD_SIZES.weapon;
    super({ widthPx: s.w * ss, heightPx: s.h * ss, widthM: s.w / 1000, maxHz: 20 });
    this.mesh.name = 'hud.weapon';
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    ctx.scale(this.ss, this.ss);
    if (!this.state.alive) return;
    this.drawAmmo(ctx);
    this.drawRack(ctx);
  }

  private drawAmmo(ctx: CanvasRenderingContext2D): void {
    const s = this.state, def = WEAPONS[s.weapon], tint = weaponTint(def.color);
    const stock = def.magSize <= 0, pw = !stock ? PLATE.w : s.state === 'empty' ? PLATE.wEmpty : PLATE.wStock;
    const right = RIGHT, x = right - pw, top = PLATE.bottom - PLATE.h;
    if (s.state === 'empty') {
      blade(ctx, x, top, pw, PLATE.h, HUD_COLORS.danger, { notch: 16, notchAt: 'bl' });
      drawText(ctx, t('EMPTY'), right - 22 + LEAN * 30, PLATE.bottom - 32, 32, HUD_COLORS.inkDark, { lean: LEAN, weight: 0.19, align: 'right' });
      if (s.dry.level > 0) blade(ctx, x + 16, PLATE.bottom - 9, pw - 16, 9, HUD_COLORS.ink); // trigger pulled in vain
      return;
    }
    plate(ctx, this.style, x, top, pw, PLATE.h, 'left', { notch: 16, notchAt: 'bl' });
    blade(ctx, right - 5, top, 5, PLATE.h, tint);

    // gauge: magazine or the running reload; a slow weapon without a magazine shows its recharge there
    const low = s.state === 'low', gx = x + 30, gw = pw - 30 - 18, gy = PLATE.bottom - 20;
    if (stock) {
      const bw = low ? gw - 22 : gw;
      if (low) drawIcon(ctx, 'down', gx + gw - 13, gy - 3, 15, HUD_COLORS.warn); // shape cue next to the colour
      if (s.step >= 0) {
        blade(ctx, gx, gy + 2, bw, 5, HUD_COLORS.track);
        blade(ctx, gx, gy + 2, (bw * s.step) / ACTION_STEPS, 5, HUD_COLORS.ink);
      }
    } else if (s.reloading) segmentBar(ctx, gx, gy, gw, 9, ACTION_STEPS, s.step, ACTION_STEPS, HUD_COLORS.ink, { gap: 4 });
    else segmentBar(ctx, gx, gy, gw, 9, ACTION_STEPS, s.loaded, def.magSize, low ? HUD_COLORS.warn : tint, { gap: 4 });

    // numbers
    const base = PLATE.bottom - 32, ink = low ? HUD_COLORS.warn : HUD_COLORS.ink;
    let end = right - 20 + LEAN * 32;
    if (!stock) {
      end -= Math.max(textWidth('000', 22), textWidth(String(s.reserve), 22));
      drawText(ctx, String(s.reserve), end, base, 22, s.reserve === 0 ? HUD_COLORS.warn : HUD_COLORS.inkDim, { lean: LEAN });
      blade(ctx, end - 16, base - 36, 4, 36, HUD_COLORS.track);
      end -= 26;
    }
    if (s.reloading) {
      drawText(ctx, t('RELOAD'), end, base - 6, 20, HUD_COLORS.ink, { lean: LEAN, align: 'right', weight: 0.18 });
      return;
    }
    if (s.endless) {
      drawIcon(ctx, 'powerAmmo', end - 58, base - 54, 62, ink);
      return;
    }
    const w = drawText(ctx, String(s.loaded), end, base, 50, ink, { lean: LEAN, align: 'right', weight: 0.18 });
    if (low && !stock) drawIcon(ctx, 'down', end - w - 24, base - 32, 15, HUD_COLORS.warn);
  }

  private drawRack(ctx: CanvasRenderingContext2D): void {
    const s = this.state, wide = s.switched.level > 0, n = WEAPON_ORDER.length;
    for (let i = 0; i < n; i++) {
      const id = WEAPON_ORDER[i]!, r = s.rack[i]!, active = id === s.weapon;
      const bottom = PLATE.bottom - PLATE.h - 10 - (n - 1 - i) * (SLOT.h + SLOT.gap);
      const w = active ? (wide ? SLOT.activeWide : SLOT.active) : wide ? SLOT.idleWide : SLOT.idle;
      drawSlot(ctx, this.style, id, rightAt(bottom) - w, bottom - SLOT.h, w, r, active, wide);
    }
  }
}

/** Rack slot: the selected weapon as a long filled blade, others as silhouettes, missing ones as a short floor line. */
function drawSlot(ctx: CanvasRenderingContext2D, style: HudStyle, id: WeaponId, x: number, y: number, w: number, r: RackSlot, active: boolean, wide: boolean): void {
  const def = WEAPONS[id], tint = weaponTint(def.color), empty = r.state === 'empty', h = SLOT.h, bottom = y + h;
  if (!r.owned) {
    blade(ctx, x + w - SLOT.idle, bottom - 3, SLOT.idle, 3, rgba(HUD_COLORS.track, 0.9));
    return;
  }
  if (active) blade(ctx, x, y, w, h, tint, { notch: 9, notchAt: 'bl' });
  else plate(ctx, style, x, y, w, h);
  const color = active ? HUD_COLORS.inkDark : empty ? HUD_COLORS.inkDim : tint;
  const iw = active ? 72 : 46, ih = iw * WEAPON_ICON_RATIO, right = x + w + LEAN * h * 0.5, ix = right - iw - 9;
  drawWeapon(ctx, id, ix, y + (h - ih) / 2, iw, color);
  if (active) {
    if (wide) drawText(ctx, def.shortName, x + 24, bottom - 9, 16, HUD_COLORS.inkDark, { lean: LEAN, weight: 0.17 });
  } else {
    if (wide) drawText(ctx, String(r.ammo), x + 12, bottom - 10, 15, empty ? HUD_COLORS.danger : r.state === 'low' ? HUD_COLORS.warn : HUD_COLORS.ink, { weight: 0.17 });
    blade(ctx, x, bottom - 3, w * Math.min(1, r.ammo / def.maxAmmo), 3, r.state === 'low' ? HUD_COLORS.warn : tint);
  }
  if (empty) { // struck through: no ammunition
    ctx.beginPath();
    ctx.moveTo(ix - 4, bottom - 4);
    ctx.lineTo(ix + iw + 5, y + 5);
    ctx.lineWidth = 3;
    ctx.strokeStyle = active ? HUD_COLORS.inkDark : HUD_COLORS.danger;
    ctx.stroke();
  }
}
