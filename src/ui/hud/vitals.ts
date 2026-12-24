// Health and armour: shared state (reactions) and drawing, used by the desktop corner panel and the VR wrist panel.
import { t } from '../../i18n/i18n';
import { MAX_HEALTH, OVERHEAL_CAP, PLAYER_RESPAWN_MIN } from '../../config/constants';
import type { Actor } from '../../sim/Actor';
import { Panel } from '../Panel';
import { armorIcon, drawIcon } from './icons';
import { HUD_SIZES } from './layout';
import { isCritical, overhealOf, Pulse, ValueReaction } from './model';
import { blade, bladePath, hazardTicks, plate, segmentBar } from './shapes';
import { createHudStyle, HUD_COLORS, LEAN, rgba, type HudStyle } from './tokens';
import { drawText, textWidth } from './type';

const ARMOR_BASE = 100;
/** On the filled critical plate dark figures stand without a contour. */
const NO_OUTLINE = { ...createHudStyle(), outline: 0 };

export class VitalsState {
  readonly health = new ValueReaction();
  readonly armor = new ValueReaction();
  /** Fires once when health drops into the critical range. */
  readonly alarm = new Pulse(0.5);
  alive = false;
  critical = false;
  /** Whole seconds until the automatic respawn (dead only). */
  respawn = 0;
  /** Down for good: the last life of a survival run. */
  over = false;
  /** Dead and the minimum wait is over: the fire button respawns. */
  ready = false;

  /** Returns true when something visible changed. */
  sync(a: Pick<Actor, 'alive' | 'health' | 'armor' | 'respawnAt' | 'deathTime'>, time: number): boolean {
    const h = a.alive ? Math.max(a.health > 0 ? 1 : 0, Math.round(a.health)) : 0, ar = a.alive ? Math.max(0, Math.round(a.armor)) : 0;
    let changed = false;
    if (a.alive !== this.alive) {
      this.alive = a.alive;
      this.health.reset(h);
      this.armor.reset(ar);
      this.alarm.clear();
      this.critical = false;
      changed = true;
    }
    if (this.health.set(h, MAX_HEALTH)) changed = true;
    if (this.armor.set(ar, ARMOR_BASE)) changed = true;
    const critical = a.alive && isCritical(h);
    if (critical !== this.critical) {
      this.critical = critical;
      if (critical) this.alarm.fire();
      else this.alarm.clear();
      changed = true;
    }
    const over = !a.alive && a.respawnAt === Infinity;
    if (over !== this.over) {
      this.over = over;
      changed = true;
    }
    const left = a.alive || over ? 0 : Math.max(0, Math.ceil(a.respawnAt - time)), ready = !a.alive && !over && time - a.deathTime >= PLAYER_RESPAWN_MIN;
    if (left !== this.respawn || ready !== this.ready) {
      this.respawn = left;
      this.ready = ready;
      changed = true;
    }
    return changed;
  }

  tick(dt: number, reducedMotion: boolean): boolean {
    const a = this.health.tick(dt, reducedMotion), b = this.armor.tick(dt, reducedMotion), c = this.alarm.tick(dt);
    return a || b || (c && !reducedMotion);
  }
}

/** Geometry of one vitals block; the wrist panel uses larger type on the same structure. */
export interface VitalsLayout {
  /** Bottom left corner and size of the health plate; the armour plate continues its slanted edge upwards. */
  x: number; y: number; w: number; healthH: number; armorH: number; armorW: number; gap: number;
  healthCap: number; armorCap: number; icon: number;
  /** Bars start here (relative to the plate's bottom left corner) and are this wide. */
  barX: number; barW: number; barH: number;
}

export const DESKTOP_VITALS: VitalsLayout = {
  x: 6, y: 164, w: 400, healthH: 96, armorH: 52, armorW: 372, gap: 6, healthCap: 56, armorCap: 28, icon: 42, barX: 226, barW: 160, barH: 22,
};

/** Left edge of the slanted column at height `yy` above the block's bottom. */
const slant = (l: VitalsLayout, up: number): number => l.x + LEAN * up;

export function drawVitals(ctx: CanvasRenderingContext2D, style: HudStyle, s: VitalsState, l: VitalsLayout, fade: 'right' | 'none'): void {
  if (s.alive) drawHealth(ctx, style, s, l, fade);
  else drawDown(ctx, style, s, l, fade);
  drawArmor(ctx, style, s, l, fade);
}

function drawHealth(ctx: CanvasRenderingContext2D, style: HudStyle, s: VitalsState, l: VitalsLayout, fade: 'right' | 'none'): void {
  const v = s.health.value, over = overhealOf(v), top = l.y - l.healthH, k = l.healthH / 96;
  const crit = s.critical;
  const color = crit ? HUD_COLORS.inkDark : over > 0 ? HUD_COLORS.overheal : HUD_COLORS.health;
  if (crit) {
    if (s.alarm.level > 0 && !style.reducedMotion) {
      // one expanding contour when the critical range is entered
      const e = (1 - s.alarm.level) * 9 * k + 3 * k;
      bladePath(ctx, l.x - e, top - e * 0.6, l.w * 0.9 + e * 2, l.healthH + e * 1.2);
      ctx.lineWidth = 3 * k;
      ctx.strokeStyle = rgba(HUD_COLORS.danger, 0.35 + 0.65 * s.alarm.level);
      ctx.stroke();
    }
    blade(ctx, l.x, top, l.w * 0.9, l.healthH, HUD_COLORS.danger, { notch: 16 * k });
    hazardTicks(ctx, slant(l, l.healthH) + 18 * k, top + 7 * k, l.w * 0.72, 7 * k, HUD_COLORS.inkDark, 18 * k);
  } else {
    plate(ctx, style, l.x, top, l.w, l.healthH, fade, { notch: 16 * k });
    blade(ctx, l.x, top, 5 * k, l.healthH, color);
  }
  const base = l.y - 18 * k;
  const iconY = base - l.healthCap / 2 - l.icon / 2;
  drawIcon(ctx, crit ? 'healthBroken' : over > 0 ? 'healthOver' : 'health', slant(l, l.y - base) + 22 * k, iconY, l.icon, color);
  const numX = l.x + 22 * k + l.icon + 22 * k;
  drawText(ctx, String(v), numX, base, l.healthCap, crit ? HUD_COLORS.inkDark : over > 0 ? HUD_COLORS.overheal : HUD_COLORS.ink, { lean: LEAN, weight: 0.18 });

  const bx = l.x + l.barX, by = base - l.barH;
  const barColor = crit ? HUD_COLORS.inkDark : HUD_COLORS.health;
  segmentBar(ctx, bx, by, l.barW, l.barH, 10, Math.min(v, MAX_HEALTH), MAX_HEALTH, barColor, {
    trail: Math.min(s.health.trail, MAX_HEALTH), trailColor: HUD_COLORS.ink, gap: 4 * k,
    offColor: crit ? rgba(HUD_COLORS.inkDark, 0.45) : undefined,
  });
  const over2 = overhealOf(s.health.trail);
  if (over > 0 || over2 > 0) {
    // second tier: points above 100 in their own colour and cells; the arrow says that they run down by themselves
    const oy = by - l.barH * 0.75;
    segmentBar(ctx, bx + LEAN * l.barH * 1.2, oy, l.barW, l.barH * 0.45, 10, over, OVERHEAL_CAP - MAX_HEALTH, HUD_COLORS.overheal, { trail: over2, gap: 4 * k });
    if (s.health.delta === 0 && over > 0) drawIcon(ctx, 'down', bx + LEAN * l.barH * 1.8, oy - 17 * k, 11 * k, HUD_COLORS.overheal);
  }
  if (s.health.delta > 0) {
    const dy = over > 0 ? by - l.barH * 0.75 - 7 * k : by - 9 * k;
    drawDelta(ctx, crit ? NO_OUTLINE : style, s.health.delta, bx + l.barW + LEAN * (base - dy) - 2 * k, dy, 17 * k, crit ? HUD_COLORS.inkDark : over > 0 ? HUD_COLORS.overheal : HUD_COLORS.health);
  }
}

function drawDelta(ctx: CanvasRenderingContext2D, style: HudStyle, delta: number, right: number, base: number, cap: number, color: string): void {
  const t = `+${delta}`, w = textWidth(t, cap);
  drawText(ctx, t, right, base, cap, color, { align: 'right', weight: 0.19, outline: style.outline * 1.6 });
  drawIcon(ctx, 'up', right - w - cap * 1.15, base - cap * 0.92, cap * 0.8, color, 2.5);
}

function drawArmor(ctx: CanvasRenderingContext2D, style: HudStyle, s: VitalsState, l: VitalsLayout, fade: 'right' | 'none'): void {
  const v = s.armor.value, k = l.healthH / 96, up = l.healthH + l.gap;
  const x = slant(l, up), y = l.y - up, top = y - l.armorH;
  const has = v > 0, color = has ? HUD_COLORS.armor : HUD_COLORS.inkDim;
  plate(ctx, style, x, top, l.armorW, l.armorH, fade, { notch: 10 * k });
  blade(ctx, x, top, 5 * k, l.armorH, has ? HUD_COLORS.armor : HUD_COLORS.track);
  const base = y - (l.armorH - l.armorCap) / 2, icon = l.icon * 0.76;
  drawIcon(ctx, armorIcon(v), x + 26 * k + LEAN * 10, base - l.armorCap / 2 - icon / 2, icon, color);
  drawText(ctx, String(v), x + 22 * k + l.icon + 22 * k, base, l.armorCap, has ? HUD_COLORS.ink : HUD_COLORS.inkDim, { lean: LEAN, weight: 0.17 });
  const h = l.barH * 0.62, bx = x + l.barX - (l.barX - 22 * k - l.icon - 22 * k) * 0.34, w = l.barW * 0.86;
  segmentBar(ctx, bx, base - h, w, h, 4, Math.min(v, ARMOR_BASE), ARMOR_BASE, HUD_COLORS.armor, { trail: Math.min(s.armor.trail, ARMOR_BASE), gap: 5 * k });
  const over = v - ARMOR_BASE, overTrail = s.armor.trail - ARMOR_BASE;
  if (over > 0 || overTrail > 0) segmentBar(ctx, bx + LEAN * h * 1.8, base - h * 1.75, w, h * 0.45, 4, Math.max(0, over), ARMOR_BASE, HUD_COLORS.ink, { trail: Math.max(0, overTrail), trailColor: HUD_COLORS.armor, gap: 5 * k });
  if (s.armor.delta > 0) drawDelta(ctx, style, s.armor.delta, bx + w + 72 * k, base, 15 * k, HUD_COLORS.armor);
}

function drawDown(ctx: CanvasRenderingContext2D, style: HudStyle, s: VitalsState, l: VitalsLayout, fade: 'right' | 'none'): void {
  const top = l.y - l.healthH, k = l.healthH / 96, base = l.y - 18 * k;
  plate(ctx, style, l.x, top, l.w, l.healthH, fade, { notch: 16 * k });
  blade(ctx, l.x, top, 5 * k, l.healthH, HUD_COLORS.danger);
  drawIcon(ctx, 'healthBroken', slant(l, l.y - base) + 22 * k, base - l.healthCap / 2 - l.icon / 2, l.icon, HUD_COLORS.danger);
  const x = l.x + 22 * k + l.icon + 22 * k;
  if (s.over) {
    drawText(ctx, t('RUN OVER'), x, base - 14 * k, 26 * k, HUD_COLORS.ink, { lean: LEAN, weight: 0.18 });
    return;
  }
  drawText(ctx, String(s.respawn), x, base, l.healthCap, HUD_COLORS.ink, { lean: LEAN, weight: 0.18 });
  const tx = x + l.healthCap * 0.62 + 24 * k;
  drawText(ctx, t('RESPAWN'), tx + LEAN * 30 * k, base - 30 * k, 20 * k, HUD_COLORS.ink, { lean: LEAN });
  drawText(ctx, t(s.ready ? 'PRESS FIRE' : 'WAIT'), tx, base, 16 * k, s.ready ? HUD_COLORS.self : HUD_COLORS.inkDim, { lean: LEAN });
}

/** Desktop: lower left corner. */
export class VitalsPanel extends Panel {
  constructor(private readonly state: VitalsState, private readonly style: HudStyle, private readonly ss: number) {
    const s = HUD_SIZES.vitals;
    super({ widthPx: s.w * ss, heightPx: s.h * ss, widthM: s.w / 1000, maxHz: 20 });
    this.mesh.name = 'hud.vitals';
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    ctx.scale(this.ss, this.ss);
    drawVitals(ctx, this.style, this.state, DESKTOP_VITALS, 'right');
  }
}
