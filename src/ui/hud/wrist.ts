// VR wrist panel: health, armour and match standing on the off hand. Ammunition is NOT repeated here: in VR it is on the
// weapon itself (hud/gunPlate.ts), next to where the player aims.
import { Panel } from '../Panel';
import { hexCss } from '../theme';
import { clockLook, gapIcon, type MatchState } from './header';
import { drawIcon } from './icons';
import { gapText, ordinal } from './model';
import { blade, plate } from './shapes';
import { drawClimbWrist } from './climb';
import { drawSurvivalWrist } from './survival';
import { HUD_COLORS, LEAN, rgba, type HudStyle } from './tokens';
import { drawText, fitText, textWidth } from './type';
import { drawVitals, type VitalsLayout, type VitalsState } from './vitals';

export const WRIST_SIZE = { w: 640, h: 320, widthM: 0.14 } as const;

/** Large type (cap height at least 0.7 degrees at 0.4 m), bars under the numbers' right side. */
const WRIST_VITALS: VitalsLayout = {
  x: 6, y: 212, w: 616, healthH: 122, armorH: 78, armorW: 590, gap: 6, healthCap: 78, armorCap: 44, icon: 62, barX: 330, barW: 246, barH: 36,
};

export class WristPanel extends Panel {
  constructor(private readonly vitals: VitalsState, private readonly match: MatchState, private readonly style: HudStyle) {
    super({ widthPx: WRIST_SIZE.w, heightPx: WRIST_SIZE.h, widthM: WRIST_SIZE.widthM, maxHz: 10, mipmaps: true });
    this.mesh.name = 'hud.wrist';
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    if (this.match.climb.on) {
      drawClimbWrist(ctx, this.style, this.match.climb);
      return;
    }
    drawVitals(ctx, this.style, this.vitals, WRIST_VITALS, 'none');
    this.drawMatch(ctx);
  }

  private drawMatch(ctx: CanvasRenderingContext2D): void {
    const { standing: s, clock, fragLimit } = this.match;
    const y = 220, h = 92, base = y + 58;
    if (this.match.survival.on) {
      drawSurvivalWrist(ctx, this.style, this.match.survival, y, h);
      return;
    }
    const look = clockLook(clock);
    const cw = 172, w = 420;
    plate(ctx, this.style, 6, y, w, h);
    blade(ctx, 6, y, 6, h, HUD_COLORS.self);
    // place, score, gap
    drawText(ctx, ordinal(Math.max(1, s.rank)), 48, base, 34, HUD_COLORS.ink, { lean: LEAN, weight: 0.17 });
    const score = String(s.frags);
    drawText(ctx, score, 176, base, 46, HUD_COLORS.ink, { lean: LEAN, weight: 0.18 });
    if (s.rival.id >= 0) {
      const gx = 176 + textWidth(score, 46) + 26, color = s.gap > 0 ? HUD_COLORS.self : s.gap < 0 ? HUD_COLORS.warn : HUD_COLORS.ink;
      drawIcon(ctx, gapIcon(s.gap), gx, base - 26, 22, color);
      const end = gx + 30 + drawText(ctx, gapText(s.gap), gx + 30, base - 2, 26, color, { weight: 0.17 });
      drawText(ctx, fitText(s.rival.name, 17, w - end), end + 16, base - 2, 17, HUD_COLORS.inkDim);
    }
    if (fragLimit > 0) {
      const tw = w - 60, tx = 40, ty = y + h - 18;
      blade(ctx, tx, ty, tw, 7, rgba(HUD_COLORS.track, 0.9));
      if (s.frags > 0) blade(ctx, tx, ty, tw * Math.min(1, s.frags / fragLimit), 7, HUD_COLORS.self);
      if (s.rival.id >= 0) blade(ctx, tx + tw * Math.min(1, Math.max(0, s.rival.frags) / fragLimit) - 3, ty - 6, 7, 19, hexCss(s.rival.color));
    }
    // clock
    const cx = 6 + w + 8;
    if (look.fill !== null) blade(ctx, cx, y, cw, h, look.fill, { notch: 16 });
    else plate(ctx, this.style, cx, y, cw, h, 'none', { notch: 16 });
    drawText(ctx, look.text, cx + cw / 2 + LEAN * 34, base + 8, 40, look.ink, { lean: LEAN, weight: 0.17, align: 'center' });
  }
}
