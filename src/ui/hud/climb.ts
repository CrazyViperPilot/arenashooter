// Match information of the climb (docs/highline): clock, height above the street, checkpoints and targets instead of place and rival.
import { climbTime } from '../../sim/climb';
import type { World } from '../../sim/World';
import { t } from '../../i18n/i18n';
import { formatClock } from '../theme';
import { drawIcon } from './icons';
import { HUD_SIZES } from './layout';
import { blade, plate } from './shapes';
import { HUD_COLORS, LEAN, rgba, type HudStyle } from './tokens';
import { drawText } from './type';

export class ClimbHudState {
  on = false;
  /** Against the clock; a walk shows the height in the middle instead. */
  clock = true;
  running = false;
  seconds = 0;
  height = 0; // m above the street
  checkpoint = 0;
  checkpoints = 0;
  targets = 0;
  total = 0;
  /** Somebody shoots here: the wrist shows the health as well. */
  enemies = false;
  health = 0;

  /** Returns true when something visible changed. No allocation. */
  sync(world: World): boolean {
    const s = world.climb, a = world.actors[0];
    if (s === null || a === undefined) return false;
    const seconds = Math.floor(climbTime(s) + 1e-6), height = Math.max(0, Math.round(a.pos.y - world.map.bounds.min[1])), running = s.phase !== 'ready', health = Math.max(0, Math.ceil(a.health));
    if (this.on && this.seconds === seconds && this.height === height && this.running === running && this.checkpoint === s.checkpoint && this.targets === s.hits && this.health === health) return false;
    this.on = true;
    this.enemies = s.posts !== null;
    this.health = health;
    this.clock = world.config.clock;
    this.seconds = seconds;
    this.height = height;
    this.running = running;
    this.checkpoint = s.checkpoint;
    this.checkpoints = s.course.checkpoints.length - 1;
    this.targets = s.hits;
    this.total = s.hit.length;
    return true;
  }
}

const heightText = (s: ClimbHudState): string => `${s.height} ${t('M')}`;

/** Desktop header: targets on the left, clock (or height) in the middle, height (or checkpoint) on the right, the way below. */
export function drawClimbHeader(ctx: CanvasRenderingContext2D, st: HudStyle, s: ClimbHudState): void {
  const cx = HUD_SIZES.match.w / 2, y = 6, h = 46, ch = 58, base = y + h - 11, cw = 176, w = 150;
  const midX = cx - cw / 2 - (LEAN * ch) / 2;
  plate(ctx, st, midX, y, cw, ch);
  drawText(ctx, s.clock ? formatClock(s.seconds) : heightText(s), cx, y + ch - 14, 32, s.clock && !s.running ? HUD_COLORS.inkDim : HUD_COLORS.ink, { lean: LEAN, weight: 0.18, align: 'center' });

  const right = midX - 6 + LEAN * (ch - h), leftX = right - w;
  plate(ctx, st, leftX, y, w, h, 'left');
  blade(ctx, right - 5, y, 5, h, HUD_COLORS.warn);
  drawIcon(ctx, 'target', leftX + 36, y + 11, 24, HUD_COLORS.warn);
  drawText(ctx, `${s.targets}/${s.total}`, right - 18, base, 24, HUD_COLORS.ink, { lean: LEAN, weight: 0.18, align: 'right' });

  const rx = midX + cw + 6 + LEAN * (ch - h);
  plate(ctx, st, rx, y, w, h, 'right');
  blade(ctx, rx, y, 5, h, HUD_COLORS.self);
  drawIcon(ctx, s.clock ? 'up' : 'lead', rx + 20, y + 13, 20, HUD_COLORS.self);
  drawText(ctx, s.clock ? heightText(s) : `${s.checkpoint}/${s.checkpoints}`, rx + 50, base, 24, HUD_COLORS.ink, { lean: LEAN, weight: 0.18 });

  // one cell per stretch between two checkpoints
  const tw = 300, tx = cx - tw / 2, ty = y + ch + 14, n = Math.max(1, s.checkpoints), cell = tw / n;
  for (let i = 0; i < n; i++) blade(ctx, tx + i * cell, ty, cell - 4, 7, i < s.checkpoint ? HUD_COLORS.self : rgba(HUD_COLORS.track, 0.9));
}

/** The whole wrist panel. Alone on the tower nothing takes health, so the clock stands large where the vitals are in a match; with
 *  enemies both share that place. */
export function drawClimbWrist(ctx: CanvasRenderingContext2D, st: HudStyle, s: ClimbHudState): void {
  const x = 6, w = 616, top = 14, h = 128;
  plate(ctx, st, x, top, w, h);
  blade(ctx, x, top, 6, h, HUD_COLORS.self);
  const ink = s.clock && !s.running ? HUD_COLORS.inkDim : HUD_COLORS.ink, text = s.clock ? formatClock(s.seconds) : heightText(s);
  if (s.enemies) {
    const low = s.health <= 30, tone = low ? HUD_COLORS.danger : HUD_COLORS.self, bar = 236;
    drawIcon(ctx, 'health', 34, top + 24, 48, tone);
    drawText(ctx, String(s.health), 100, top + 74, 54, low ? HUD_COLORS.danger : HUD_COLORS.ink, { lean: LEAN, weight: 0.18 });
    blade(ctx, 36, top + 96, bar, 14, rgba(HUD_COLORS.track, 0.9));
    if (s.health > 0) blade(ctx, 36, top + 96, Math.max(8, bar * Math.min(1, s.health / 100)), 14, tone);
    drawIcon(ctx, s.clock ? 'clock' : 'up', 324, top + 42, 44, HUD_COLORS.self);
    drawText(ctx, text, x + w - 28, top + 90, 54, ink, { lean: LEAN, weight: 0.18, align: 'right' });
  } else {
    drawIcon(ctx, s.clock ? 'clock' : 'up', 46, top + 32, 64, HUD_COLORS.self);
    drawText(ctx, text, 146, top + 102, 78, ink, { lean: LEAN, weight: 0.18 });
  }

  const by = top + h + 16, bw = w - 40, n = Math.max(1, s.checkpoints), cell = bw / n;
  for (let i = 0; i < n; i++) blade(ctx, x + 20 + i * cell, by, cell - 6, 18, i < s.checkpoint ? HUD_COLORS.self : rgba(HUD_COLORS.track, 0.9));

  const y = by + 34, rh = 106, base = y + 72, half = (w - 10) / 2;
  plate(ctx, st, x, y, half, rh);
  blade(ctx, x, y, 6, rh, HUD_COLORS.warn);
  drawIcon(ctx, 'target', 44, y + 30, 46, HUD_COLORS.warn);
  drawText(ctx, `${s.targets}/${s.total}`, 110, base, 40, HUD_COLORS.ink, { lean: LEAN, weight: 0.18 });
  const rx = x + half + 10;
  plate(ctx, st, rx, y, half, rh, 'none', { notch: 16 });
  drawIcon(ctx, s.clock ? 'up' : 'lead', rx + 34, y + 32, 42, HUD_COLORS.self);
  drawText(ctx, s.clock ? heightText(s) : `${s.checkpoint}/${s.checkpoints}`, rx + 94, base, 40, HUD_COLORS.ink, { lean: LEAN, weight: 0.18 });
}
