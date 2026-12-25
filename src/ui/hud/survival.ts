// Survival on the HUD (docs/survival): wave, enemies left and lives. State shared by the desktop header and the wrist panel.
// The campaign (docs/campaign) uses the same row: the chapter instead of the wave, and in the last one the Core with its anchors.
import type { WaveKind } from '../../config/survival';
import { CORE_STAGES } from '../../config/campaign';
import { anchorsLeft } from '../../sim/core';
import { t, type MessageKey } from '../../i18n/i18n';
import type { World } from '../../sim/World';
import { enemiesLeft, pauseLeft } from '../../sim/survival';
import { drawIcon } from './icons';
import { HUD_SIZES } from './layout';
import { blade, plate } from './shapes';
import { HUD_COLORS, LEAN, rgba, type HudStyle } from './tokens';
import { drawText, textWidth } from './type';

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
  /** A chapter of the campaign: `wave` is its number. */
  campaign = false;
  /** Last chapter: anchors that feed the Core, 0 while it lies open; -1 without a Core. */
  anchors = -1;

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
    const core = world.campaign?.core ?? null, anchors = core === null ? -1 : core.open ? 0 : anchorsLeft(core);
    if (core !== null) {
      health = core.actor.alive ? Math.max(0, core.actor.health) : 0;
      most = core.actor.maxHealth;
    }
    const boss = most > 0 ? Math.ceil((health / most) * BOSS_STEPS) : -1;
    if (this.on && this.wave === s.wave && this.special === special && this.lives === s.lives && this.enemies === enemies && this.count === s.def.count
      && this.pause === pause && this.boss === boss && this.anchors === anchors) return false;
    this.on = true;
    this.campaign = world.campaign !== null;
    this.anchors = anchors;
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

  /** The title of the row, for the scoreboard and the pause menu. */
  get title(): string {
    return this.campaign ? t('CHAPTER {n}', { n: this.shownWave }) : t('WAVE {n}', { n: this.shownWave });
  }

  get bossShare(): number {
    return this.boss / BOSS_STEPS;
  }
}

/** One life left is a warning by colour and by an inverted plate. */
const livesInk = (lives: number): string => (lives <= 1 ? HUD_COLORS.danger : HUD_COLORS.ink);

/** Desktop header: lives on the left, the wave in the middle, enemies on the right, the progress of the wave below. */
export function drawSurvivalHeader(ctx: CanvasRenderingContext2D, st: HudStyle, s: SurvivalHudState): void {
  const cx = HUD_SIZES.match.w / 2, y = 6, h = 46, ch = 58, base = y + h - 11, name = t(s.campaign ? 'CHAPTER' : 'WAVE'), cw = s.campaign ? 108 + Math.ceil(textWidth(name, 15, 0.16)) : 176, w = 150;
  const midX = cx - cw / 2 - (LEAN * ch) / 2;
  if (s.special) blade(ctx, midX, y, cw, ch, HUD_COLORS.warn);
  else plate(ctx, st, midX, y, cw, ch);
  const ink = s.special ? HUD_COLORS.inkDark : HUD_COLORS.ink;
  const mid = s.campaign ? cx + cw / 2 - 62 : cx - 4;
  drawText(ctx, name, mid - 14, y + ch - 20, s.campaign ? 15 : 17, s.special ? ink : HUD_COLORS.inkDim, { lean: LEAN, weight: 0.16, align: 'right' });
  drawText(ctx, String(s.shownWave), mid, y + ch - 14, 32, ink, { lean: LEAN, weight: 0.18 });

  const right = midX - 6 + LEAN * (ch - h), livesX = right - w;
  plate(ctx, st, livesX, y, w, h, 'left');
  blade(ctx, right - 5, y, 5, h, s.lives <= 1 ? HUD_COLORS.danger : HUD_COLORS.self);
  drawIcon(ctx, 'life', livesX + 62, y + 10, 26, livesInk(s.lives));
  drawText(ctx, String(s.lives), right - 18, base, 28, livesInk(s.lives), { lean: LEAN, weight: 0.18, align: 'right' });

  const foeX = midX + cw + 6 + LEAN * (ch - h), pause = s.pause > 0;
  plate(ctx, st, foeX, y, w, h, 'right');
  blade(ctx, foeX, y, 5, h, pause ? HUD_COLORS.self : s.anchors === 0 ? HUD_COLORS.danger : HUD_COLORS.warn);
  drawIcon(ctx, pause ? 'clock' : s.anchors === 0 ? 'hazard' : 'target', foeX + 22, y + 11, 24, pause ? HUD_COLORS.self : s.anchors === 0 ? HUD_COLORS.danger : HUD_COLORS.warn);
  drawText(ctx, foes(s), foeX + 58, base, 28, HUD_COLORS.ink, { lean: LEAN, weight: 0.18 });

  const ty = y + ch + 14;
  if (pause) {
    drawText(ctx, t('NEXT WAVE'), cx, ty + 14, 17, HUD_COLORS.self, { lean: LEAN, align: 'center', weight: 0.17, outline: st.outline * 1.3 });
    return;
  }
  if (s.anchors >= 0) {
    drawCoreBar(ctx, st, s, cx, ty);
    return;
  }
  const boss = s.boss >= 0, tw = boss ? 360 : 236, tx = cx - tw / 2, share = boss ? s.bossShare : s.count > 0 ? 1 - s.enemies / s.count : 0;
  blade(ctx, tx, ty, tw, boss ? 9 : 5, rgba(HUD_COLORS.track, 0.9));
  if (share > 0) blade(ctx, tx, ty - 1, tw * share, boss ? 11 : 7, boss ? HUD_COLORS.danger : HUD_COLORS.self);
}

/** What is left to do, as a number: seconds of the pause, anchors, the open Core in percent, or enemies. */
function foes(s: SurvivalHudState): string {
  return s.pause > 0 ? String(s.pause) : s.anchors > 0 ? `${s.anchors}/3` : s.anchors === 0 ? `${Math.round(s.bossShare * 100)}%` : String(s.enemies);
}

/** Health of the Core in three parts, dim while its shield stands; what to do stands below. */
function drawCoreBar(ctx: CanvasRenderingContext2D, st: HudStyle, s: SurvivalHudState, cx: number, y: number): void {
  const open = s.anchors === 0, tw = 420, gap = 8, w = (tw - gap * (CORE_STAGES - 1)) / CORE_STAGES, x = cx - tw / 2, share = s.bossShare * CORE_STAGES;
  for (let i = 0; i < CORE_STAGES; i++) {
    const at = x + i * (w + gap), full = Math.min(1, Math.max(0, share - i));
    blade(ctx, at, y - 4, w, 9, rgba(HUD_COLORS.track, 0.9));
    if (full > 0) blade(ctx, at, y - 5, w * full, 11, open ? HUD_COLORS.danger : rgba(HUD_COLORS.inkDim, 0.7));
  }
  if (s.boss === 0) return; // it is over
  drawText(ctx, open ? t('HIT THE CORE') : t('DESTROY THE ANCHORS'), cx, y + 27, 15, open ? HUD_COLORS.danger : HUD_COLORS.warn, { lean: LEAN, align: 'center', weight: 0.17, outline: st.outline * 1.3 });
}

/** Bottom row of the wrist panel: lives, enemies (or seconds of the pause) and the wave. */
export function drawSurvivalWrist(ctx: CanvasRenderingContext2D, st: HudStyle, s: SurvivalHudState, y: number, h: number): void {
  const base = y + 66, w = 420, cw = 172, pause = s.pause > 0;
  plate(ctx, st, 6, y, w, h);
  blade(ctx, 6, y, 6, h, s.lives <= 1 ? HUD_COLORS.danger : HUD_COLORS.self);
  drawIcon(ctx, 'life', 44, y + 22, 48, livesInk(s.lives));
  drawText(ctx, String(s.lives), 108, base, 46, livesInk(s.lives), { lean: LEAN, weight: 0.18 });
  const open = s.anchors === 0;
  drawIcon(ctx, pause ? 'clock' : open ? 'hazard' : 'target', 216, y + 23, 46, pause ? HUD_COLORS.self : open ? HUD_COLORS.danger : HUD_COLORS.warn);
  drawText(ctx, foes(s), 278, base, 46, HUD_COLORS.ink, { lean: LEAN, weight: 0.18 });
  const cx = 6 + w + 8, ink = s.special ? HUD_COLORS.inkDark : HUD_COLORS.ink;
  if (s.special) blade(ctx, cx, y, cw, h, HUD_COLORS.warn, { notch: 16 });
  else plate(ctx, st, cx, y, cw, h, 'none', { notch: 16 });
  drawIcon(ctx, s.campaign ? 'lead' : 'wave', cx + 20, y + 27, 38, s.special ? ink : HUD_COLORS.inkDim);
  drawText(ctx, String(s.shownWave), cx + 68, base, 46, ink, { lean: LEAN, weight: 0.18 });
}
