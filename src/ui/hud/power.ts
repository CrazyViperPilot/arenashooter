// The own active power-up: symbol, name and seconds left. Desktop: bottom centre between vitals and weapon; XR: above the wrist
// panel. The panel exists only while an effect runs (no draw call otherwise) and redraws once per second.
import { PICKUPS } from '../../config/pickups';
import { POWER_COLORS } from '../../config/powerups';
import type { PowerKind } from '../../core/types';
import { t, type MessageKey } from '../../i18n/i18n';
import type { Actor } from '../../sim/Actor';
import { Panel } from '../Panel';
import { drawIcon } from './icons';
import { HUD_SIZES } from './layout';
import { blade, plate, segmentBar } from './shapes';
import { HUD_COLORS, LEAN, weaponTint, type HudStyle } from './tokens';
import { drawText, fitText } from './type';

const NAMES: Readonly<Record<PowerKind, MessageKey>> = {
  powerDamage: 'DOUBLE DAMAGE', powerShield: 'INVULNERABLE', powerDrain: 'LIFE DRAIN', powerAmmo: 'ENDLESS AMMO',
};

const TAB = 54, PAD = 16, CLOCK = 62;
/** Cap height of the name and the width it can take. */
export const POWER_NAME_CAP = 17;
export const POWER_NAME_ROOM = HUD_SIZES.power.w - LEAN * (HUD_SIZES.power.h - 4) - 4 - TAB - PAD * 2 - CLOCK;

export function powerName(kind: PowerKind): string {
  return t(NAMES[kind]);
}

export class PowerState {
  kind: PowerKind | null = null;
  seconds = 0;

  /** Returns true when something visible changed. */
  sync(a: Pick<Actor, 'alive' | 'power' | 'powerUntil'> | undefined, time: number): boolean {
    const kind = a !== undefined && a.alive ? a.power : null;
    const seconds = kind === null ? 0 : Math.max(1, Math.ceil(a!.powerUntil - time - 1e-6));
    if (kind === this.kind && seconds === this.seconds) return false;
    this.kind = kind;
    this.seconds = seconds;
    return true;
  }
}

export class PowerPanel extends Panel {
  constructor(private readonly state: PowerState, private readonly style: HudStyle, private readonly ss: number) {
    const s = HUD_SIZES.power;
    super({ widthPx: s.w * ss, heightPx: s.h * ss, widthM: s.w / 1000, maxHz: 10 });
    this.mesh.name = 'hud.power';
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    const { kind, seconds } = this.state;
    if (kind === null) return;
    ctx.scale(this.ss, this.ss);
    const h = HUD_SIZES.power.h - 4, w = HUD_SIZES.power.w - LEAN * h - 4, x = 2, y = 2, tab = TAB;
    const color = weaponTint(POWER_COLORS[kind]), total = PICKUPS[kind].power!;
    plate(ctx, this.style, x, y, w, h, 'none', { notch: 12 });
    blade(ctx, x, y, tab, h, color);
    drawIcon(ctx, kind, x + LEAN * h * 0.5 + (tab - 38) / 2, y + (h - 38) / 2, 38, HUD_COLORS.inkDark);
    const tx = x + tab + PAD, right = x + w - PAD, room = POWER_NAME_ROOM;
    drawText(ctx, String(seconds), right + LEAN * 14, y + h - 15, 34, HUD_COLORS.ink, { lean: LEAN, weight: 0.18, align: 'right' });
    drawText(ctx, fitText(powerName(kind), POWER_NAME_CAP, room), tx + LEAN * 34, y + 28, POWER_NAME_CAP, HUD_COLORS.ink, { lean: LEAN, weight: 0.17 });
    segmentBar(ctx, tx + 2, y + h - 21, room, 10, total, seconds, total, color, { gap: 3 });
  }
}
