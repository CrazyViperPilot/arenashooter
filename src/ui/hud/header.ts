// Match information that is always on screen: clock, own place and score, the opponent that matters, gap and frag limit.
import { t } from '../../i18n/i18n';
import type { World } from '../../sim/World';
import { Panel } from '../Panel';
import { formatClock, hexCss } from '../theme';
import { drawIcon, type IconId } from './icons';
import { HUD_SIZES } from './layout';
import { createStanding, gapText, ordinal, readClock, readStanding, type ClockState } from './model';
import { blade, plate } from './shapes';
import { ClimbHudState, drawClimbHeader } from './climb';
import { drawSurvivalHeader, SurvivalHudState } from './survival';
import { HUD_COLORS, LEAN, rgba, type HudStyle } from './tokens';
import { drawText, fitText, textWidth } from './type';

export class MatchState {
  readonly standing = createStanding();
  readonly clock: ClockState = { mode: 'countdown', seconds: 0 };
  fragLimit = 0;
  readonly survival = new SurvivalHudState();
  readonly climb = new ClimbHudState();
  /** Spectator: the header compares the leader (own side) with the runner-up. */
  spectated: { name: string; color: number } | null = null;
  private key = '';
  private readonly last = { rank: -1, shared: false, frags: 0, rival: -2, rivalFrags: 0, seconds: -1, mode: '', limit: -1 };

  /** Returns true when something visible changed. No allocation. */
  sync(world: World, ownId: number): boolean {
    readStanding(world.actors, ownId, this.standing);
    if (this.standing.rank === 0 && this.standing.rival.id >= 0) {
      const leader = world.actors[this.standing.rival.id]!;
      this.spectated = leader;
      readStanding(world.actors, leader.id, this.standing);
    } else this.spectated = null;
    readClock(world, this.clock);
    if (world.survival !== null) return this.survival.sync(world); // place and rival mean nothing there
    if (world.climb !== null) return this.climb.sync(world);
    this.fragLimit = world.config.fragLimit;
    const s = this.standing, l = this.last;
    if (l.rank === s.rank && l.shared === s.shared && l.frags === s.frags && l.rival === s.rival.id && l.rivalFrags === s.rival.frags
      && l.seconds === this.clock.seconds && l.mode === this.clock.mode && l.limit === this.fragLimit && this.key === (this.spectated ?? s.rival).name) return false;
    l.rank = s.rank; l.shared = s.shared; l.frags = s.frags; l.rival = s.rival.id; l.rivalFrags = s.rival.frags;
    l.seconds = this.clock.seconds; l.mode = this.clock.mode; l.limit = this.fragLimit;
    this.key = (this.spectated ?? s.rival).name;
    return true;
  }
}

/** Colours and label of the clock; warning states invert the plate, so they differ in shape and brightness too. */
export function clockLook(c: ClockState): { text: string; fill: string | null; ink: string } {
  switch (c.mode) {
    case 'countdown': return { text: formatClock(c.seconds), fill: null, ink: HUD_COLORS.inkDim };
    case 'minute': return { text: formatClock(c.seconds), fill: null, ink: HUD_COLORS.warn };
    case 'final': return { text: formatClock(c.seconds), fill: HUD_COLORS.warn, ink: HUD_COLORS.inkDark };
    case 'overtime': return { text: formatClock(c.seconds), fill: HUD_COLORS.danger, ink: HUD_COLORS.inkDark };
    default: return { text: formatClock(c.seconds), fill: null, ink: HUD_COLORS.ink };
  }
}

/** Arrow or bars for the gap to the rival. */
export function gapIcon(gap: number): IconId {
  return gap > 0 ? 'up' : gap < 0 ? 'down' : 'tied';
}

export class MatchPanel extends Panel {
  constructor(private readonly state: MatchState, private readonly style: HudStyle, private readonly ss: number) {
    const s = HUD_SIZES.match;
    super({ widthPx: s.w * ss, heightPx: s.h * ss, widthM: s.w / 1000, maxHz: 10 });
    this.mesh.name = 'hud.match';
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    ctx.scale(this.ss, this.ss);
    const { standing: s, clock, fragLimit } = this.state, st = this.style;
    if (this.state.survival.on) {
      drawSurvivalHeader(ctx, st, this.state.survival);
      return;
    }
    if (this.state.climb.on) {
      drawClimbHeader(ctx, st, this.state.climb);
      return;
    }
    const cx = HUD_SIZES.match.w / 2;
    const y = 6, h = 46, base = y + h - 11;

    // clock: the tallest blade, everything else hangs on its slanted sides
    const cw = 138, ch = 58, clockX = cx - cw / 2 - (LEAN * ch) / 2;
    const look = clockLook(clock);
    if (look.fill !== null) blade(ctx, clockX, y, cw, ch, look.fill);
    else plate(ctx, st, clockX, y, cw, ch);
    drawText(ctx, look.text, cx, y + ch - 14, 32, look.ink, { lean: LEAN, weight: 0.17, align: 'center' });

    // own side
    const ownRight = clockX - 6 + LEAN * (ch - h);
    const player = s.rank > 0;
    const w = 188, ownX = ownRight - w;
    plate(ctx, st, ownX, y, w, h, 'left');
    const leadsAlone = player && s.gap > 0, spectated = this.state.spectated;
    if (spectated !== null) {
      blade(ctx, ownRight - 5, y, 5, h, hexCss(spectated.color));
      const n = String(s.frags);
      drawText(ctx, n, ownRight - 16, base, 28, HUD_COLORS.ink, { lean: LEAN, weight: 0.18, align: 'right' });
      const nx = ownRight - 16 - Math.max(textWidth(n, 28), textWidth('00', 28)) - 16;
      drawText(ctx, fitText(spectated.name, 15, nx - ownX - 14), nx, base, 15, HUD_COLORS.inkDim, { align: 'right' });
    } else if (player) {
      blade(ctx, ownRight - 5, y, 5, h, HUD_COLORS.self);
      const fx = ownRight - 16;
      drawText(ctx, String(s.frags), fx, base, 28, HUD_COLORS.ink, { lean: LEAN, weight: 0.18, align: 'right' });
      const rank = ordinal(s.rank);
      drawText(ctx, rank, ownX + 40, base, 19, leadsAlone ? HUD_COLORS.self : HUD_COLORS.inkDim, { lean: LEAN });
      if (leadsAlone) drawIcon(ctx, 'lead', ownX + 44 + textWidth(rank, 19) + 6, base - 20, 20, HUD_COLORS.self);
      else if (s.shared) drawIcon(ctx, 'tied', ownX + 44 + textWidth(rank, 19) + 6, base - 18, 16, HUD_COLORS.inkDim);
    }

    // the opponent that matters: the leader, or the runner-up while leading
    const rivalX = clockX + cw + 6 + LEAN * (ch - h);
    if (s.rival.id >= 0) {
      plate(ctx, st, rivalX, y, w, h, 'right');
      blade(ctx, rivalX, y, 5, h, hexCss(s.rival.color));
      const n = String(s.rival.frags);
      drawText(ctx, n, rivalX + 20, base, 28, HUD_COLORS.ink, { lean: LEAN, weight: 0.18 });
      const nx = rivalX + 20 + Math.max(textWidth(n, 28), textWidth('00', 28)) + 16;
      drawText(ctx, fitText(s.rival.name, 15, w - (nx - rivalX) + 4), nx, base, 15, HUD_COLORS.inkDim);
    }

    // race to the frag limit: own bar, rival notch, goal
    const ty = y + ch + 14;
    if (fragLimit > 0 && clock.mode !== 'overtime') {
      const tw = 236, tx = cx - tw / 2;
      const own = Math.min(1, Math.max(0, s.frags) / fragLimit), riv = Math.min(1, Math.max(0, s.rival.frags) / fragLimit);
      blade(ctx, tx, ty, tw, 5, rgba(HUD_COLORS.track, 0.9));
      if (player && own > 0) blade(ctx, tx, ty - 1, tw * own, 7, spectated === null ? HUD_COLORS.self : hexCss(spectated.color));
      if (s.rival.id >= 0) {
        blade(ctx, tx + tw * riv - 3, ty - 6, 6, 17, 'rgba(5,7,11,0.85)');
        blade(ctx, tx + tw * riv - 2, ty - 5, 4, 15, hexCss(s.rival.color));
      }
      drawIcon(ctx, 'target', tx + tw + 12, ty - 6, 16, HUD_COLORS.ink, 3);
      drawText(ctx, String(fragLimit), tx + tw + 34, ty + 9, 14, HUD_COLORS.ink, { outline: st.outline * 2 });
      if (player && s.rival.id >= 0) this.drawGap(ctx, s.gap, tx - 14, ty + 10);
    } else if (clock.mode === 'overtime') {
      drawText(ctx, t('SUDDEN DEATH'), cx, ty + 16, 18, HUD_COLORS.danger, { lean: LEAN, align: 'center', weight: 0.18, outline: st.outline * 1.3 });
    } else if (player && s.rival.id >= 0) {
      this.drawGap(ctx, s.gap, cx + 20, ty + 10);
    }
  }

  /** Signed distance to the rival with an arrow (behind: down, ahead: up, level: two bars). */
  private drawGap(ctx: CanvasRenderingContext2D, gap: number, right: number, base: number): void {
    const color = gap > 0 && this.state.spectated === null ? HUD_COLORS.self : gap < 0 ? HUD_COLORS.warn : HUD_COLORS.ink;
    const t = gapText(gap);
    drawText(ctx, t, right, base, 17, color, { align: 'right', weight: 0.18, outline: this.style.outline * 2 });
    drawIcon(ctx, gapIcon(gap), right - textWidth(t, 17) - 21, base - 15, 14, color, 3);
  }
}
