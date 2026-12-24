// Survival on the HUD (docs/survival): wave, enemies left and lives. State shared by the desktop header and the wrist panel.
import type { WaveKind } from '../../config/survival';
import { t, type MessageKey } from '../../i18n/i18n';
import type { World } from '../../sim/World';
import { enemiesLeft, pauseLeft } from '../../sim/survival';
import { drawIcon } from './icons';
import { HUD_SIZES } from './layout';
import { blade, plate } from './shapes';
import { HUD_COLORS, LEAN, rgba, type HudStyle } from './tokens';
import { drawText } from './type';

export const WAVE_TITLE: Readonly<Record<Exclude<WaveKind, 'normal'>, MessageKey>> = {
  railguns: 'RAILGUNS ONLY', swarm: 'THE SWARM', rockets: 'ROCKET RAIN', armored: 'HEAVY PLATES', boss: 'THE GIANT',
};
const BOSS_STEPS = 40;

export class SurvivalHudState {
  /** False in a deathmatch: everything below is then unused. */
  on = false;
  wave = 0;
  special = false;
  lives = 0;
  enemies = 0;
  count = 0;
  /** Seconds until the next wave, 0 during a fight. */
  pause = 0;
  /** Health of the bosses in the arena in `BOSS_STEPS` steps, -1 without one. */
  boss = -1;

  /** Returns true when something visible changed. No allocation. */
  sync(world: World): boolean {
    const s = world.survival;
    if (s === null) return false;
    const pause = Math.ceil(pauseLeft(world)), enemies = enemiesLeft(s), special = s.phase === 'fight' && s.def.kind !== 'normal';
    let health = 0, most = 0;
    if (s.def.bosses > 0 && s.phase === 'fight') {
      for (let i = 1; i < world.actors.length; i++) {
        const a = world.actors[i]!;
        if (a.scale <= 1) continue;
        most += a.maxHealth;
        if (a.alive) health += Math.max(0, a.health);
      }
    }
    const boss = most > 0 ? Math.ceil((health / most) * BOSS_STEPS) : -1;
    if (this.on && this.wave === s.wave && this.special === special && this.lives === s.lives && this.enemies === enemies && this.count === s.def.count
      && this.pause === pause && this.boss === boss) return false;
    this.on = true;
    this.wave = s.wave;
    this.special = special;
    this.lives = s.lives;
    this.enemies = enemies;
    this.count = s.def.count;
    this.pause = pause;
    this.boss = boss;
    return true;
  }

  /** The wave that runs or comes next. */
  get shownWave(): number {
    return this.pause > 0 ? this.wave + 1 : Math.max(1, this.wave);
  }

  get bossShare(): number {
    return this.boss / BOSS_STEPS;
  }
}

/** One life left is a warning by colour and by an inverted plate. */
const livesInk = (lives: number): string => (lives <= 1 ? HUD_COLORS.danger : HUD_COLORS.ink);

/** Desktop header: lives on the left, the wave in the middle, enemies on the right, the progress of the wave below. */
export function drawSurvivalHeader(ctx: CanvasRenderingContext2D, st: HudStyle, s: SurvivalHudState): void {
  const cx = HUD_SIZES.match.w / 2, y = 6, h = 46, ch = 58, base = y + h - 11, cw = 176, w = 150;
  const midX = cx - cw / 2 - (LEAN * ch) / 2;
  if (s.special) blade(ctx, midX, y, cw, ch, HUD_COLORS.warn);
  else plate(ctx, st, midX, y, cw, ch);
  const ink = s.special ? HUD_COLORS.inkDark : HUD_COLORS.ink;
  drawText(ctx, t('WAVE'), cx - 18, y + ch - 20, 17, s.special ? ink : HUD_COLORS.inkDim, { lean: LEAN, weight: 0.16, align: 'right' });
  drawText(ctx, String(s.shownWave), cx - 4, y + ch - 14, 32, ink, { lean: LEAN, weight: 0.18 });

  const right = midX - 6 + LEAN * (ch - h), livesX = right - w;
  plate(ctx, st, livesX, y, w, h, 'left');
  blade(ctx, right - 5, y, 5, h, s.lives <= 1 ? HUD_COLORS.danger : HUD_COLORS.self);
  drawIcon(ctx, 'life', livesX + 62, y + 10, 26, livesInk(s.lives));
  drawText(ctx, String(s.lives), right - 18, base, 28, livesInk(s.lives), { lean: LEAN, weight: 0.18, align: 'right' });

  const foeX = midX + cw + 6 + LEAN * (ch - h), pause = s.pause > 0;
  plate(ctx, st, foeX, y, w, h, 'right');
  blade(ctx, foeX, y, 5, h, pause ? HUD_COLORS.self : HUD_COLORS.warn);
  drawIcon(ctx, pause ? 'clock' : 'target', foeX + 22, y + 11, 24, pause ? HUD_COLORS.self : HUD_COLORS.warn);
  drawText(ctx, String(pause ? s.pause : s.enemies), foeX + 58, base, 28, HUD_COLORS.ink, { lean: LEAN, weight: 0.18 });

  const ty = y + ch + 14;
  if (pause) {
    drawText(ctx, t('NEXT WAVE'), cx, ty + 14, 17, HUD_COLORS.self, { lean: LEAN, align: 'center', weight: 0.17, outline: st.outline * 1.3 });
    return;
  }
  const boss = s.boss >= 0, tw = boss ? 360 : 236, tx = cx - tw / 2, share = boss ? s.bossShare : s.count > 0 ? 1 - s.enemies / s.count : 0;
  blade(ctx, tx, ty, tw, boss ? 9 : 5, rgba(HUD_COLORS.track, 0.9));
  if (share > 0) blade(ctx, tx, ty - 1, tw * share, boss ? 11 : 7, boss ? HUD_COLORS.danger : HUD_COLORS.self);
}

/** Bottom row of the wrist panel: lives, enemies (or seconds of the pause) and the wave. */
export function drawSurvivalWrist(ctx: CanvasRenderingContext2D, st: HudStyle, s: SurvivalHudState, y: number, h: number): void {
  const base = y + 66, w = 420, cw = 172, pause = s.pause > 0;
  plate(ctx, st, 6, y, w, h);
  blade(ctx, 6, y, 6, h, s.lives <= 1 ? HUD_COLORS.danger : HUD_COLORS.self);
  drawIcon(ctx, 'life', 44, y + 22, 48, livesInk(s.lives));
  drawText(ctx, String(s.lives), 108, base, 46, livesInk(s.lives), { lean: LEAN, weight: 0.18 });
  drawIcon(ctx, pause ? 'clock' : 'target', 236, y + 23, 46, pause ? HUD_COLORS.self : HUD_COLORS.warn);
  drawText(ctx, String(pause ? s.pause : s.enemies), 298, base, 46, HUD_COLORS.ink, { lean: LEAN, weight: 0.18 });
  const cx = 6 + w + 8, ink = s.special ? HUD_COLORS.inkDark : HUD_COLORS.ink;
  if (s.special) blade(ctx, cx, y, cw, h, HUD_COLORS.warn, { notch: 16 });
  else plate(ctx, st, cx, y, cw, h, 'none', { notch: 16 });
  drawIcon(ctx, 'wave', cx + 20, y + 27, 38, s.special ? ink : HUD_COLORS.inkDim);
  drawText(ctx, String(s.shownWave), cx + 68, base, 46, ink, { lean: LEAN, weight: 0.18 });
}
