// Wrist HUD (ARCHITECTURE §6.7): health/armor bars + numbers, ammo, frags/rank, timer. Canvas panel, redrawn only
// when a displayed value changes and at most 10 Hz. Look-to-expand scales/brightens the mesh (no redraw).
import { Vector3, type Object3D } from 'three';
import { MAX_HEALTH } from '../config/constants';
import { WEAPONS } from '../config/weapons';
import { damp, smoothstep } from '../core/math';
import type { WeaponId } from '../core/types';
import type { World } from '../sim/World';
import { Panel } from './Panel';
import { PANEL_SIZES, UI_COLORS, font, formatClock, healthColor, hexCss } from './theme';
import { drawBar } from './widgets';

export const HUD_MAX_HZ = 10;
/** Head forward · panel normal below which the HUD starts / finishes expanding. */
export const HUD_LOOK_START = -0.7;
export const HUD_LOOK_FULL = -0.9;
export const HUD_EXPAND_SCALE = 1.4;
export const HUD_DESKTOP_SCALE = 1.9;
const DIM_OPACITY = 0.7;

export interface HudSnapshot {
  alive: boolean;
  health: number; // rounded
  armor: number; // rounded
  weapon: WeaponId;
  mag: number;
  reserve: number;
  magSize: number; // 0 = no magazine
  reloading: boolean;
  frags: number;
  rank: number; // 1-based, 0 = unknown
  players: number;
  fragLimit: number;
  clock: number; // whole seconds (remaining with a time limit, else elapsed)
  countdown: boolean;
}

export function createHudSnapshot(): HudSnapshot {
  return { alive: false, health: 0, armor: 0, weapon: 'pulse', mag: 0, reserve: 0, magSize: 0, reloading: false, frags: 0, rank: 0, players: 0, fragLimit: 0, clock: 0, countdown: false };
}

export function hudSnapshotEqual(a: HudSnapshot, b: HudSnapshot): boolean {
  return a.alive === b.alive && a.health === b.health && a.armor === b.armor && a.weapon === b.weapon && a.mag === b.mag
    && a.reserve === b.reserve && a.magSize === b.magSize && a.reloading === b.reloading && a.frags === b.frags
    && a.rank === b.rank && a.players === b.players && a.fragLimit === b.fragLimit && a.clock === b.clock && a.countdown === b.countdown;
}

export function copyHudSnapshot(from: HudSnapshot, to: HudSnapshot): void {
  to.alive = from.alive; to.health = from.health; to.armor = from.armor; to.weapon = from.weapon; to.mag = from.mag;
  to.reserve = from.reserve; to.magSize = from.magSize; to.reloading = from.reloading; to.frags = from.frags;
  to.rank = from.rank; to.players = from.players; to.fragLimit = from.fragLimit; to.clock = from.clock; to.countdown = from.countdown;
}

interface RankActor { id: number; kind: string; frags: number; deaths: number }

/** 1-based rank by the same ordering as `standings` (frags desc, deaths asc, id asc); dummies excluded. No allocation. */
export function computeRank(actors: readonly RankActor[], id: number, out: { rank: number; players: number }): void {
  let rank = 1;
  let players = 0;
  let me: RankActor | undefined;
  for (let i = 0; i < actors.length; i++) {
    const a = actors[i]!;
    if (a.kind === 'dummy') continue;
    players++;
    if (a.id === id) me = a;
  }
  if (me === undefined) {
    out.rank = 0;
    out.players = players;
    return;
  }
  for (let i = 0; i < actors.length; i++) {
    const a = actors[i]!;
    if (a.kind === 'dummy' || a.id === id) continue;
    if (a.frags > me.frags || (a.frags === me.frags && (a.deaths < me.deaths || (a.deaths === me.deaths && a.id < id)))) rank++;
  }
  out.rank = rank;
  out.players = players;
}

/** 0..1 expansion from head-forward · panel-normal (smooth, with hysteresis-free smoothstep band). */
export function lookExpansion(dot: number): number {
  return smoothstep(HUD_LOOK_START, HUD_LOOK_FULL, dot);
}

/** Fill `out` from the world. Allocation-free. */
export function readHudSnapshot(world: World, ownerId: number, out: HudSnapshot, scratch: { rank: number; players: number }): void {
  const a = world.actors[ownerId];
  if (a === undefined) return;
  const slot = a.weapons[a.weapon];
  out.alive = a.alive;
  out.health = a.alive ? Math.max(0, Math.round(a.health)) : 0;
  out.armor = a.alive ? Math.max(0, Math.round(a.armor)) : 0;
  out.weapon = a.weapon;
  out.mag = slot.mag;
  out.reserve = slot.reserve;
  out.magSize = WEAPONS[a.weapon].magSize;
  out.reloading = a.weaponPhase === 'reloading';
  out.frags = a.frags;
  computeRank(world.actors, ownerId, scratch);
  out.rank = scratch.rank;
  out.players = scratch.players;
  out.fragLimit = world.config.fragLimit;
  const m = world.match;
  out.countdown = m.phase === 'countdown';
  const limit = world.config.timeLimitMin * 60;
  out.clock = limit > 0 ? Math.max(0, Math.ceil(limit - m.playTime)) : Math.floor(m.playTime);
}

export class Hud extends Panel {
  private readonly snap = createHudSnapshot();
  private readonly shown = createHudSnapshot();
  private readonly scratch = { rank: 0, players: 0 };
  private readonly normal = new Vector3();
  private readonly headFwd = new Vector3();
  private expand = 0;
  private baseScale = 1;
  private desktop = false;
  private first = true;

  constructor() {
    super({ widthPx: PANEL_SIZES.hud.w, heightPx: PANEL_SIZES.hud.h, widthM: PANEL_SIZES.hud.widthM, maxHz: HUD_MAX_HZ });
    this.mesh.name = 'hud';
    this.mesh.renderOrder = 20;
    this.material.opacity = DIM_OPACITY;
  }

  /** XR: attach to the off-hand grip (grip space: +Y out of the back of the hand, +Z toward the wrist). */
  attachToGrip(grip: Object3D): void {
    this.mesh.removeFromParent();
    this.desktop = false;
    this.baseScale = 1;
    this.mesh.position.set(0, 0.045, 0.07);
    this.mesh.rotation.set(-Math.PI / 2 + 0.35, 0, 0);
    this.material.depthTest = true; // world-space wrist panel: occluded normally (stereo-correct)
    grip.add(this.mesh);
  }

  /** Desktop: bottom-left of the view, always fully expanded. */
  attachToCamera(camera: Object3D): void {
    this.mesh.removeFromParent();
    this.desktop = true;
    this.baseScale = HUD_DESKTOP_SCALE;
    this.mesh.position.set(-0.51, -0.28, -0.5);
    this.mesh.rotation.set(0, 0, 0);
    this.expand = 1;
    // Head-locked 0.5 m in front of the eye: the eye can be 0.3 m from a wall (hull half width), so without this the
    // wall would cut through the HUD. Desktop only (mono), so ignoring depth is safe.
    this.material.depthTest = false;
    camera.add(this.mesh);
    this.applyLook();
  }

  setVisible(v: boolean): void {
    this.mesh.visible = v;
  }

  /**
   * Once per render frame. `headWorldForward` is the unit head forward vector in world space (XR only; pass null
   * on desktop). Reads the world, flags a redraw only when a displayed value changed, runs the 10 Hz gate.
   */
  sync(dt: number, world: World, ownerId: number, headWorldForward: Vector3 | null): void {
    readHudSnapshot(world, ownerId, this.snap, this.scratch);
    if (this.first || !hudSnapshotEqual(this.snap, this.shown)) {
      this.first = false;
      copyHudSnapshot(this.snap, this.shown);
      this.markDirty();
    }
    if (!this.desktop && headWorldForward !== null && this.mesh.visible) {
      this.mesh.getWorldDirection(this.normal);
      this.headFwd.copy(headWorldForward);
      const target = lookExpansion(this.headFwd.dot(this.normal));
      this.expand = damp(this.expand, target, 14, dt);
    }
    this.applyLook();
    super.update(dt);
  }

  private applyLook(): void {
    const e = this.expand;
    const s = this.baseScale * (this.desktop ? 1 : 1 + (HUD_EXPAND_SCALE - 1) * e);
    this.mesh.scale.set(s, s, s);
    this.material.opacity = this.desktop ? 0.9 : DIM_OPACITY + (1 - DIM_OPACITY) * e;
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    const s = this.shown;
    const W = this.widthPx;
    const H = this.heightPx;
    ctx.fillStyle = UI_COLORS.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = UI_COLORS.accentDim;
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, W - 4, H - 4);
    ctx.textBaseline = 'middle';

    // Left column: health + armor
    ctx.textAlign = 'left';
    ctx.fillStyle = healthColor(s.health);
    ctx.font = font(84, true, true);
    ctx.fillText(String(s.health), 20, 50);
    drawBar(ctx, 20, 96, 220, 16, s.health / MAX_HEALTH, healthColor(s.health));
    ctx.fillStyle = UI_COLORS.armor;
    ctx.font = font(52, true, true);
    ctx.fillText(String(s.armor), 20, 142);
    drawBar(ctx, 20, 174, 220, 12, s.armor / MAX_HEALTH, UI_COLORS.armor);

    // Right column: weapon + ammo
    const wd = WEAPONS[s.weapon];
    ctx.textAlign = 'right';
    ctx.fillStyle = hexCss(wd.color);
    ctx.font = font(34);
    ctx.fillText(wd.shortName, W - 20, 30);
    const empty = s.magSize > 0 ? s.mag === 0 && s.reserve === 0 : s.reserve === 0;
    ctx.fillStyle = empty ? UI_COLORS.danger : UI_COLORS.ammo;
    ctx.font = font(88, true, true);
    ctx.fillText(s.magSize > 0 ? String(s.mag) : String(s.reserve), W - 20, 100);
    ctx.font = font(40, true, true);
    ctx.fillStyle = UI_COLORS.textDim;
    ctx.fillText(s.reloading ? 'RELOAD' : s.magSize > 0 ? `/ ${s.reserve}` : 'AMMO', W - 20, 160);

    // Bottom strip: frags / rank / clock
    ctx.fillStyle = UI_COLORS.text;
    ctx.font = font(36, true, true);
    ctx.textAlign = 'left';
    const frags = s.fragLimit > 0 ? `${s.frags}/${s.fragLimit}` : String(s.frags);
    ctx.fillText(`F ${frags}`, 20, 226);
    ctx.textAlign = 'right';
    const rank = s.rank > 0 && s.players > 1 ? `#${s.rank}/${s.players}  ` : '';
    ctx.fillText(`${rank}${s.countdown ? '--:--' : formatClock(s.clock)}`, W - 20, 226);
  }
}
