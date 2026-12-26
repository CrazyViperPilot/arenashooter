// FxDirector: GameEvent -> effects (ARCHITECTURE §9.1, §5). Owns every effect system and the projectile, pickup and
// jump pad views, so the session only calls `sync(world, alpha)` + `update(dt)` once per render frame.
// Subscribes to the session bus; tolerates several ticks of events per frame. Pooled, allocation-free in steady state.
//
// Draw calls (T4.2): beams 1 + glow sprites 1 (muzzle, impacts, halos, shafts, plasma, flares) + particles 2 (additive,
// alpha) + rockets 1 + pickup batch 1 + floor discs 1 (pads, respawn rings) = 7, nothing else is created at runtime.
// The pooled PointLight (`quality` preset only, see setQuality) is not a draw call but lights the lit arena materials.
import {
  Matrix4,
  PointLight,
  Quaternion,
  Vector3,
  type Object3D,
} from 'three';
import { CORE_COLOR } from '../../config/campaign';
import { WEAPONS } from '../../config/weapons';
import type { EventBus } from '../../core/events';
import type { WeaponId } from '../../core/types';
import { createTrace } from '../../sim/collision/trace';
import type { GameEvent } from '../../sim/events';
import type { World } from '../../sim/World';
import { JumpPadViews } from '../JumpPadViews';
import { PickupViews } from '../PickupViews';
import { PowerAura } from '../PowerAura';
import { ProjectileViews } from '../ProjectileViews';
import { Beams, type BeamStyle } from './Beams';
import { FloorDiscs } from './FloorDiscs';
import { FIRE_FRAMES, T_ARC, T_BURST, T_DOT, T_FIRE, T_GLOW, T_RING, T_SCORCH, T_SHARD, T_SMOKE, T_STAR, T_STREAK, T_WAVE } from './FxAtlas';
import { GlowSprites } from './GlowSprites';
import { impactMaterialAt, type ImpactMaterial } from './impactMaterial';
import { lavaSplash } from './lava';
import { MuzzleFlash, type ActorMuzzleSource, type MuzzleSource } from './MuzzleFlash';
import { ALPHA_CAPACITY, FLIP_CHIP, FLIP_CHIP_HOT, fxRand, hexRgb, Particles } from './Particles';
import { SNOW_COLOR, SNOWBALL_SPEED, SnowballTracers } from './Snow';

export type FxQuality = 'performance' | 'balanced' | 'quality';

const IMPACT_CAPACITY = 40;

const STYLE_PULSE: BeamStyle = { color: WEAPONS.pulse.color, width: 0.016, life: 0.5, speed: 170, streakLen: 2.8, alpha: 1, core: 0.8 };
const STYLE_SHOTGUN: BeamStyle = { color: WEAPONS.shotgun.color, width: 0.007, life: 0.05, speed: 0, streakLen: 0, alpha: 0.5, core: 0.45 };
/** Lancer: a precise white-hot core that is gone after 0.16 s inside a narrow green afterglow. */
const STYLE_RAIL: BeamStyle = { color: WEAPONS.rail.color, width: 0.012, life: 0.16, speed: 0, streakLen: 0, alpha: 1, core: 1 };
const STYLE_RAIL_GLOW: BeamStyle = { color: WEAPONS.rail.color, width: 0.05, life: 0.5, speed: 0, streakLen: 0, alpha: 0.75, core: 0.1, fade: 2.4 };
const STYLE_OTHER: BeamStyle = { color: 0xffffff, width: 0.02, life: 0.3, speed: 160, streakLen: 3, alpha: 0.8 };

/** The beam of the Core (campaign): thicker than any weapon's, and in its own colour. */
const STYLE_CORE: BeamStyle = { color: CORE_COLOR, width: 0.07, life: 0.22, speed: 0, streakLen: 0, alpha: 1, core: 0.85 };
const STYLE_CORE_GLOW: BeamStyle = { color: CORE_COLOR, width: 0.3, life: 0.6, speed: 0, streakLen: 0, alpha: 0.8, core: 0.15, fade: 2.2 };
/** Christmas mode: faint powder streak behind a hitscan snowball, and the powder a rail shot leaves hanging in the air. */
const STYLE_SNOW: BeamStyle = { color: SNOW_COLOR, width: 0.025, life: 2, speed: SNOWBALL_SPEED, streakLen: 2.2, alpha: 0.4, core: 0.6 };
const STYLE_SNOW_RAIL: BeamStyle = { color: SNOW_COLOR, width: 0.04, life: 0.5, speed: 0, streakLen: 0, alpha: 0.45, core: 0.4, fade: 2.4 };

/** Colours and sprites of a rocket explosion: fire, or a burst of powder snow in the Christmas mode. */
const FIRE_BLAST = {
  core: [1, 0.9, 0.66], star: 0xffe6bc, tile: T_FIRE, frames: FIRE_FRAMES, tint: [1, 1, 1], billow: 1, lobe: 0.95,
  spark: 0xffbe6a, chip: 0x4a4038, hotChips: true, ember: [1, 0.45, 0.12], smoke: 0.3, wave: 0xffa860, mark: T_SCORCH, markColor: 0xb8602a, light: [1, 0.62, 0.28],
} as const;
const SNOW_BLAST = {
  core: [0.75, 0.88, 1], star: 0xe6f2ff, tile: T_SMOKE, frames: 0, tint: [0.75, 0.87, 1], billow: 0.55, lobe: 0.45,
  spark: 0xe6f2ff, chip: 0xf4f9ff, hotChips: false, ember: [0.85, 0.93, 1], smoke: 0.78, wave: 0xbfdcff, mark: T_SMOKE, markColor: 0xa9c4e0, light: [0.7, 0.85, 1],
} as const;

/** Sparks and ripples on an actor that still has armour. */
const ARMOR_HIT_COLOR = 0x8fe4ff;
/** Bots' flashes are drawn larger than life: at 15 m a life-size one is a few pixels, and it tells who is shooting. */
const BOT_FLASH_SCALE = 1.5;
/** The desktop viewmodel is small and seen from behind, which hides half of a true-to-scale flash. */
const OWN_FLASH_MIN_SCALE = 0.75;
const MAX_RAIL_SPARKLES = 36;
/** Dims the explosion light for bursts close to the eye, which would bleach light walls next to the player. */
export function nearLightScale(dist: number): number {
  return Math.min(1, Math.max(0.2, dist / 12));
}

/** Light pool: one PointLight, strongest pulse / projectile wins. */
const LIGHT_DISTANCE = 16;
const LIGHT_EXPLOSION = 110;
const LIGHT_DEATH = 24;
const LIGHT_ROCKET = 16;
const LIGHT_PLASMA = 7;
const LIGHT_MUZZLE_OWN = 9;
const LIGHT_MUZZLE_OTHER = 12;

interface Impact {
  x: number; y: number; z: number;
  readonly q: Quaternion;
  r: number; g: number; b: number;
  size0: number; size1: number;
  life: number;
  age: number;
  tile: number;
  billboard: boolean;
  /** Surface-bound flash that fades out as the view gets grazing (explosion shock ring / scorch, T5.4). */
  graze: boolean;
  /** Cools from yellow-white through red while it fades (burn marks). */
  cool: boolean;
  roll: number;
}

/**
 * T5.4 comfort: brightness multiplier for a camera-facing additive sprite of `size` m at `dist` m from the eye. Sprites that
 * would cover more than ~60 % of the view depth (ratio size / dist) dim down to 40 %, so a rocket going off next to the head
 * flashes instead of whiting out the view. 1 for anything farther away than 1.7 x its size.
 */
export function nearFlashFade(size: number, dist: number): number {
  const t = Math.min(1, Math.max(0, (size / Math.max(dist, 0.05) - 0.6) / 0.6));
  return 1 - 0.6 * t * t * (3 - 2 * t);
}

/** T5.4: fade of a flat surface quad by view angle; `cosView` = |normal . direction to the eye|. 0 edge-on, 1 face-on. */
export function grazeFade(cosView: number): number {
  const t = Math.min(1, Math.max(0, (cosView - 0.12) / 0.28));
  return t * t * (3 - 2 * t);
}

const Z_AXIS = new Vector3(0, 0, 1);

export class FxDirector {
  readonly particles: Particles;
  readonly glow: GlowSprites;
  readonly discs: FloorDiscs;
  readonly beams: Beams;
  readonly muzzleFlash: MuzzleFlash;
  /** Christmas mode only: the balls of the hitscan weapons (one more draw call while any fly). */
  readonly snowballs: SnowballTracers | null;
  readonly projectiles: ProjectileViews;
  readonly pickups: PickupViews;
  readonly jumpPads: JumpPadViews;
  private readonly auras: PowerAura;
  /** The pooled light (always created; only in the scene while quality === 'quality'). Intensity 0 when idle. */
  readonly light: PointLight;
  /**
   * Visual muzzle of the local player's weapon (world space), set by GameSession from `Viewmodel.getMuzzleWorld`.
   * Returns false when unavailable (tracer then starts at the event origin).
   */
  playerMuzzle: MuzzleSource | null = null;
  /** One more owner of glow quads (the Core of the campaign, render/BossView.ts); called between begin and end. */
  moreGlow: ((glow: GlowSprites) => void) | null = null;
  /** Same for the weapon in another actor's hands (BotViews.getMuzzleWorld). */
  actorMuzzle: ActorMuzzleSource | null = null;

  private playerId = -1;
  private world: World | null = null;
  private readonly impacts: Impact[] = [];
  private impactCount = 0;
  private impactOverwrite = 0;
  private readonly parent: Object3D;
  private readonly camera: Object3D;
  private readonly unsub: (() => void)[] = [];
  private readonly muzzle = new Vector3();
  private readonly frame = new Matrix4();
  /** unit direction of the shot being shown (zero: none) */
  private readonly inc = new Vector3();
  private readonly trace = createTrace();
  /** armour at the last rendered frame: event handlers already see the actor after the damage */
  private readonly shots = Array.from({ length: 16 }, () => ({ actor: -1, shotgun: false, scale: 1, x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0 }));
  private shotCount = 0;
  private readonly armorBefore = new Float32Array(32);
  private readonly qRoll = new Quaternion();
  private readonly m = new Matrix4();
  private readonly p = new Vector3();
  private readonly s = new Vector3();
  private readonly n = new Vector3();
  private readonly u = new Vector3();
  private readonly v = new Vector3();
  private readonly cq = new Quaternion();
  private readonly q = new Quaternion();
  private readonly camPos = new Vector3();
  private readonly rgb = { r: 1, g: 1, b: 1 };
  // quality / light
  private quality: FxQuality = 'balanced';
  private density = 1;
  private lightOn = false;
  private pulseAge = 99;
  private pulseLife = 0.25;
  private pulsePeak = 0;
  private readonly pulsePos = new Vector3();
  private readonly pulseRgb = { r: 1, g: 1, b: 1 };
  private readonly projPos = new Vector3();
  private readonly projRgb = { r: 1, g: 1, b: 1 };

  constructor(parent: Object3D, camera: Object3D, bus: EventBus<GameEvent>, private readonly snow = false) {
    this.parent = parent;
    this.camera = camera;
    this.particles = new Particles(parent);
    this.glow = new GlowSprites(parent, this.particles.atlas);
    this.discs = new FloorDiscs(parent);
    this.beams = new Beams(parent, camera);
    this.muzzleFlash = new MuzzleFlash(camera, snow);
    this.projectiles = new ProjectileViews(parent, this.particles, snow);
    this.snowballs = snow ? new SnowballTracers(parent) : null;
    this.projectiles.muzzleOf = this.drawnMuzzle;
    this.pickups = new PickupViews(parent, camera, this.particles, bus);
    this.jumpPads = new JumpPadViews(this.particles, bus);
    this.auras = new PowerAura(camera);
    this.light = new PointLight(0xffffff, 0, LIGHT_DISTANCE, 2);
    this.light.name = 'fx.light';
    for (let i = 0; i < IMPACT_CAPACITY; i++) {
      this.impacts.push({ x: 0, y: 0, z: 0, q: new Quaternion(), r: 1, g: 1, b: 1, size0: 0.2, size1: 0.2, life: 0.14, age: 0, tile: T_GLOW, billboard: false, graze: false, cool: false, roll: 0 });
    }
    this.unsub.push(
      bus.on('hitscan', (e) => this.onHitscan(e)),
      bus.on('fire', (e) => this.onFire(e)),
      bus.on('projectileHit', (e) => this.onProjectileHit(e)),
      bus.on('kill', (e) => this.onKill(e)),
    );
    // Debug handle (screenshots / console): window.__fx
    if (typeof window !== 'undefined') (window as unknown as { __fx?: FxDirector }).__fx = this;
  }

  // ---- quality ----------------------------------------------------------------------------------------------------

  /**
   * Applies a quality preset (call from the session setup / menu, BEFORE the shader precompile: adding the light
   * changes the light count of every lit material). `quality`: pooled PointLight in the scene (intensity 0 when
   * idle); `performance`: ~60 % particle density. Spark / smoke counts scale with the density; pool capacities stay.
   */
  setQuality(q: FxQuality): void {
    this.quality = q;
    this.density = q === 'performance' ? 0.6 : 1;
    this.setLightEnabled(q === 'quality');
  }

  getQuality(): FxQuality { return this.quality; }

  /** Adds / removes the pooled light from the scene (see setQuality). */
  setLightEnabled(on: boolean): void {
    if (on === this.lightOn) return;
    this.lightOn = on;
    this.light.intensity = 0;
    if (on) this.parent.add(this.light);
    else this.parent.remove(this.light);
  }

  get lightEnabled(): boolean { return this.lightOn; }

  private pulse(x: number, y: number, z: number, r: number, g: number, b: number, peak: number, life: number): void {
    if (!this.lightOn) return;
    const cur = this.pulsePeak * Math.max(0, 1 - this.pulseAge / this.pulseLife) ** 2;
    if (peak < cur) return;
    this.pulsePos.set(x, y, z);
    this.pulseRgb.r = r; this.pulseRgb.g = g; this.pulseRgb.b = b;
    this.pulsePeak = peak; this.pulseLife = life; this.pulseAge = 0;
  }

  private updateLight(dt: number): void {
    if (!this.lightOn) return;
    this.pulseAge += dt;
    const k = Math.max(0, 1 - this.pulseAge / this.pulseLife);
    let intensity = this.pulsePeak * k * k;
    let pos = this.pulsePos;
    let col = this.pulseRgb;
    const kind = this.projectiles.lightSource(this.camera.getWorldPosition(this.p), this.projPos, this.projRgb);
    if (kind !== 0) {
      const pi = kind === 1 ? LIGHT_ROCKET : LIGHT_PLASMA;
      if (pi > intensity) { intensity = pi; pos = this.projPos; col = this.projRgb; }
    }
    this.light.intensity = intensity < 0.05 ? 0 : intensity;
    if (intensity >= 0.05) {
      this.light.position.copy(pos);
      this.light.color.setRGB(col.r, col.g, col.b);
    }
  }

  // ---- event handlers -------------------------------------------------------------------------------------------

  /** Current muzzle of `actor`'s drawn weapon -> this.muzzle, its world matrix -> this.frame. False: not drawn / unknown. */
  private muzzleOf(actor: number): boolean {
    this.frame.identity();
    if (actor === this.playerId) return this.playerMuzzle !== null && this.playerMuzzle(this.muzzle, this.frame);
    return this.actorMuzzle !== null && this.actorMuzzle(actor, this.muzzle, this.frame);
  }

  /** Muzzle position into `out`; returns the scale the weapon is drawn at, 0 when it is not drawn. */
  private readonly drawnMuzzle = (actor: number, out: Vector3): number => {
    if (!this.muzzleOf(actor)) return 0;
    out.copy(this.muzzle);
    return this.frameScale();
  };

  private frameScale(): number {
    const e = this.frame.elements;
    return Math.hypot(e[0]!, e[1]!, e[2]!);
  }

  private onFire(e: Extract<GameEvent, { type: 'fire' }>): void {
    const own = e.actor === this.playerId;
    const drawn = this.muzzleOf(e.actor);
    let x: number, y: number, z: number, scale = BOT_FLASH_SCALE;
    if (drawn) {
      x = this.muzzle.x; y = this.muzzle.y; z = this.muzzle.z;
      if (own) scale = Math.max(OWN_FLASH_MIN_SCALE, this.frameScale()); // drawn at 0.45 on desktop, 1 in VR
    } else {
      // no model (tests, first frame): the event origin is the eye; the held weapon sits ~0.5 m ahead and a little lower
      x = e.origin[0] + e.dir[0] * 0.5; y = e.origin[1] + e.dir[1] * 0.5 - 0.15; z = e.origin[2] + e.dir[2] * 0.5;
    }
    this.muzzleFlash.spawn(x, y, z, e.dir[0], e.dir[1], e.dir[2], this.snow ? SNOW_COLOR : WEAPONS[e.weapon].color, scale, own && drawn, e.weapon, !own && drawn ? e.actor : -1);
    if (this.lightOn) {
      hexRgb(this.snow ? SNOW_COLOR : WEAPONS[e.weapon].color, this.rgb);
      const big = e.weapon === 'rocket' || e.weapon === 'shotgun' || e.weapon === 'rail';
      this.pulse(x + e.dir[0] * 0.3, y + e.dir[1] * 0.3, z + e.dir[2] * 0.3, this.rgb.r, this.rgb.g, this.rgb.b,
        (own ? LIGHT_MUZZLE_OWN : LIGHT_MUZZLE_OTHER) * (big ? 1.4 : 1), 0.08);
    }
    // a few sparks thrown forward out of the barrel of the heavy weapons
    if ((e.weapon === 'shotgun' || e.weapon === 'rocket') && this.shotCount < this.shots.length) {
      const s = this.shots[this.shotCount++]!;
      s.actor = drawn ? e.actor : -1; s.shotgun = e.weapon === 'shotgun'; s.scale = scale;
      s.x = x; s.y = y; s.z = z; s.dx = e.dir[0]; s.dy = e.dir[1]; s.dz = e.dir[2];
    }
  }

  /** Muzzle sparks of the shots since the last frame, thrown from the muzzles as they are drawn now (after recoil). */
  private muzzleSparks(): void {
    for (let k = 0; k < this.shotCount; k++) {
      const s = this.shots[k]!;
      if (s.actor >= 0 && this.muzzleOf(s.actor)) { s.x = this.muzzle.x; s.y = this.muzzle.y; s.z = this.muzzle.z; }
      const scale = s.scale;
      const cnt = this.amount(s.shotgun ? 6 : 4);
      const thick = 0.012 + 0.006 * scale;
      for (let i = 0; i < cnt; i++) {
        const sp = (4 + fxRand() * 6) * scale;
        const w = 2.2 * scale;
        this.particles.emitAdditive(
          s.x, s.y, s.z, s.dx * sp + (fxRand() - 0.5) * w, s.dy * sp + (fxRand() - 0.5) * w, s.dz * sp + (fxRand() - 0.5) * w,
          0.12 + fxRand() * 0.12, thick, thick * 0.4, this.snow ? 0.85 : 1, this.snow ? 0.93 : 0.72, this.snow ? 1 : 0.36, 1, 5, 2, false, T_STREAK, 0.02,
        );
      }
    }
    this.shotCount = 0;
  }

  private onHitscan(e: Extract<GameEvent, { type: 'hitscan' }>): void {
    let fx = e.from[0], fy = e.from[1], fz = e.from[2];
    if (this.muzzleOf(e.actor)) { fx = this.muzzle.x; fy = this.muzzle.y; fz = this.muzzle.z; }
    const lava = this.world?.map.lava;
    if (lava !== undefined && e.to[1] < lava && fy > lava) { // the shot ends for the eye where it enters the lava
      const k = (fy - lava) / (fy - e.to[1]), x = fx + (e.to[0] - fx) * k, z = fz + (e.to[2] - fz) * k;
      this.tracer(fx, fy, fz, x, lava, z, e.weapon, e.actor);
      lavaSplash(this.particles, x, lava, z, e.weapon === 'rail' ? 0.9 : e.weapon === 'shotgun' ? 0.25 : 0.4);
      return;
    }
    this.tracer(fx, fy, fz, e.to[0], e.to[1], e.to[2], e.weapon, e.actor);
    const nl = e.normal[0] * e.normal[0] + e.normal[1] * e.normal[1] + e.normal[2] * e.normal[2];
    const valid = nl >= 0.25;
    this.incidence(e.to[0] - e.from[0], e.to[1] - e.from[1], e.to[2] - e.from[2]);
    if (e.hitActor >= 0) this.actorHit(e.to[0], e.to[1], e.to[2], valid ? e.normal[0] : -this.inc.x, valid ? e.normal[1] : -this.inc.y, valid ? e.normal[2] : -this.inc.z, e.weapon, e.hitActor);
    else if (valid) {
      const mat = impactMaterialAt(this.world?.map ?? null, e.to[0], e.to[1], e.to[2], e.normal[1], e.surface);
      this.surfaceHit(e.to[0], e.to[1], e.to[2], e.normal[0], e.normal[1], e.normal[2], mat, e.weapon);
    }
    if (e.weapon === 'rail') this.railSparkles(fx, fy, fz, e.to[0], e.to[1], e.to[2], this.fromCore(e.actor) ? CORE_COLOR : WEAPONS.rail.color);
  }

  private incidence(dx: number, dy: number, dz: number): void {
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (l > 1e-6) this.inc.set(dx / l, dy / l, dz / l);
    else this.inc.set(0, 0, 0);
  }

  private tracer(ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: WeaponId, actor = -1): void {
    if (this.snowballs !== null) {
      this.snowballs.spawn(ax, ay, az, bx, by, bz, w);
      if (w !== 'shotgun') this.beams.spawn(ax, ay, az, bx, by, bz, w === 'rail' ? STYLE_SNOW_RAIL : STYLE_SNOW, actor);
      return;
    }
    if (this.fromCore(actor)) {
      this.beams.spawn(ax, ay, az, bx, by, bz, STYLE_CORE);
      this.beams.spawn(ax, ay, az, bx, by, bz, STYLE_CORE_GLOW);
      return;
    }
    const style = w === 'pulse' ? STYLE_PULSE : w === 'shotgun' ? STYLE_SHOTGUN : w === 'rail' ? STYLE_RAIL : STYLE_OTHER;
    this.beams.spawn(ax, ay, az, bx, by, bz, style, actor);
    if (w === 'rail' && this.beams.activeCount < 20) this.beams.spawn(ax, ay, az, bx, by, bz, STYLE_RAIL_GLOW, actor);
  }

  private fromCore(actor: number): boolean {
    return actor >= 0 && (this.world?.actors[actor]?.orb ?? 0) > 0;
  }

  /** Short dashes peeling off the rail beam in a loose spiral: they carry the direction of the shot, not brightness. */
  private railSparkles(ax: number, ay: number, az: number, bx: number, by: number, bz: number, color: number = WEAPONS.rail.color): void {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 0.5) return;
    this.n.set(dx / len, dy / len, dz / len);
    // any vector not parallel to n -> perpendicular basis (u, v)
    this.u.set(Math.abs(this.n.y) < 0.9 ? 0 : 1, Math.abs(this.n.y) < 0.9 ? 1 : 0, 0).cross(this.n).normalize();
    this.v.copy(this.n).cross(this.u);
    const count = Math.min(this.amount(MAX_RAIL_SPARKLES), Math.floor(len * 1.2));
    hexRgb(this.snow ? SNOW_COLOR : color, this.rgb);
    for (let i = 0; i < count; i++) {
      const t = 0.06 + (0.94 * (i + 0.4 + fxRand() * 0.5)) / count; // free of the muzzle
      const ang = t * len * 2.6;
      const sa = Math.sin(ang), ca = Math.cos(ang);
      const cx = ca * 0.045, cy = sa * 0.045;
      const tx = ca * 0.5 - sa * 0.35, ty = sa * 0.5 + ca * 0.35;
      this.particles.emitAdditive(
        ax + dx * t + this.u.x * cx + this.v.x * cy,
        ay + dy * t + this.u.y * cx + this.v.y * cy,
        az + dz * t + this.u.z * cx + this.v.z * cy,
        this.u.x * tx + this.v.x * ty + this.n.x * 1.6, this.u.y * tx + this.v.y * ty + this.n.y * 1.6, this.u.z * tx + this.v.z * ty + this.n.z * 1.6,
        0.28 + fxRand() * 0.3, 0.018, 0.006, 0.3 + this.rgb.r * 0.5, this.rgb.g, 0.3 + this.rgb.b * 0.5, 0.9, 0, 1.6, false, T_STREAK, 0.09,
      );
    }
  }

  /** Particle count for `n` wished sparks: preset density, thinned out as the additive pool fills up (nothing is dropped). */
  private amount(n: number): number {
    const fill = Math.min(1, Math.max(0, (this.particles.additiveCount - 300) / 170));
    return Math.round(n * this.density * (1 - 0.85 * fill));
  }

  /**
   * Streak sparks thrown off a surface. `along`: how much they follow the reflected shot (this.inc) instead of the normal,
   * `flat`: 1 keeps them close to the surface.
   */
  private sparks(
    x: number, y: number, z: number, nx: number, ny: number, nz: number, hex: number, count: number, speed: number, life: number,
    spread = 0.8, along = 0, flat = 0, thick = 0.024,
  ): void {
    hexRgb(hex, this.rgb);
    const dn = this.inc.x * nx + this.inc.y * ny + this.inc.z * nz;
    const cx = nx * (1 - flat * 0.75) + (this.inc.x - 2 * dn * nx) * along;
    const cy = ny * (1 - flat * 0.75) + (this.inc.y - 2 * dn * ny) * along;
    const cz = nz * (1 - flat * 0.75) + (this.inc.z - 2 * dn * nz) * along;
    const cnt = this.amount(count);
    for (let i = 0; i < cnt; i++) {
      let vx = cx + (fxRand() * 2 - 1) * spread, vy = cy + (fxRand() * 2 - 1) * spread, vz = cz + (fxRand() * 2 - 1) * spread;
      const into = vx * nx + vy * ny + vz * nz;
      if (into < 0.05) { const k = 0.05 - into; vx += nx * k; vy += ny * k; vz += nz * k; } // never into the wall
      const sp = speed * (0.35 + fxRand() * 0.85);
      this.particles.emitAdditive(
        x + nx * 0.03, y + ny * 0.03, z + nz * 0.03, vx * sp, vy * sp, vz * sp,
        life * (0.5 + fxRand() * 0.8), thick, thick * 0.4, this.rgb.r, this.rgb.g, this.rgb.b, 1, 10, 0.8, false, T_STREAK, 0.022,
      );
    }
  }

  /** Solid fragments: `hot` ones start glowing and cool down, the others are bits of the surface itself. */
  private chips(x: number, y: number, z: number, nx: number, ny: number, nz: number, hex: number, count: number, speed: number, size: number, life: number, hot: boolean): void {
    hexRgb(hex, this.rgb);
    const cnt = this.amount(count);
    for (let i = 0; i < cnt; i++) {
      const sp = speed * (0.5 + fxRand() * 0.7), s = size * (0.6 + fxRand() * 0.8), l = 0.75 + fxRand() * 0.35;
      this.particles.emitAdditive(
        x + nx * 0.05, y + ny * 0.05, z + nz * 0.05,
        (nx + (fxRand() * 2 - 1) * 0.8) * sp, (ny + (fxRand() * 2 - 1) * 0.8) * sp + speed * 0.25, (nz + (fxRand() * 2 - 1) * 0.8) * sp,
        life * (0.7 + fxRand() * 0.6), s, s * 0.8, this.rgb.r * l, this.rgb.g * l, this.rgb.b * l, 1, 12, 0.4, false, T_SHARD, 0, (fxRand() - 0.5) * 24,
        hot ? FLIP_CHIP_HOT : FLIP_CHIP,
      );
    }
  }

  private dust(x: number, y: number, z: number, nx: number, ny: number, nz: number, shade: number, count: number, size = 0.32, alpha = 0.3): void {
    if (this.particles.alphaCount >= ALPHA_CAPACITY - 16) return; // explosions need the rest of the pool
    const cnt = Math.max(1, Math.round(count * this.density));
    for (let i = 0; i < cnt; i++) {
      const g = shade * (0.85 + fxRand() * 0.3);
      this.particles.emitAlpha(
        x + nx * 0.06, y + ny * 0.06, z + nz * 0.06,
        nx * 0.8 + (fxRand() - 0.5) * 0.5, ny * 0.8 + 0.15 + (fxRand() - 0.5) * 0.5, nz * 0.8 + (fxRand() - 0.5) * 0.5,
        0.4 + fxRand() * 0.2, 0.05, size, g, g, g, alpha, 0, 2.6, false, T_SMOKE, 0, (fxRand() - 0.5) * 2,
      );
    }
  }

  /** Christmas mode: a snowball bursts. Powder, crumbs and a patch of snow that stays on the surface for a moment. */
  private snowSplat(x: number, y: number, z: number, nx: number, ny: number, nz: number, w: WeaponId, onActor: boolean): void {
    const shot = w === 'shotgun', big = w === 'rail' || w === 'plasma';
    const size = shot ? 0.16 : big ? 0.42 : 0.26;
    this.addImpact(x, y, z, nx, ny, nz, T_GLOW, SNOW_COLOR, size * 0.8, size * 1.5, 0.1, onActor);
    if (!onActor) this.addImpact(x, y, z, nx, ny, nz, T_SMOKE, SNOW_COLOR, size * 1.3, size * 1.6, shot ? 0.6 : 1.1, false);
    this.chips(x, y, z, nx, ny, nz, 0xf4f9ff, shot ? 1 : big ? 6 : 3, 2.6, big ? 0.05 : 0.035, 0.45, false);
    if (!shot || fxRand() < 0.35) this.dust(x, y, z, nx, ny, nz, 0.92, big ? 2 : 1, size * 1.4, 0.4);
  }

  /**
   * Bullet / beam impact, told apart by finish: metal throws hot sparks along the ricochet and keeps a glowing spot, ceramic
   * breaks into pale chips and powder, floor plates spray low and flat with a little dust, energy surfaces ripple and arc.
   */
  private surfaceHit(x: number, y: number, z: number, nx: number, ny: number, nz: number, mat: ImpactMaterial, w: WeaponId): void {
    if (this.snow) {
      this.snowSplat(x, y, z, nx, ny, nz, w, false);
      return;
    }
    const rail = w === 'rail', shot = w === 'shotgun';
    const size = shot ? 0.13 : rail ? 0.32 : 0.23;
    const hex = WEAPONS[w].color;
    if (rail) {
      this.addImpact(x, y, z, nx, ny, nz, T_GLOW, hex, 0.35, 0.7, 0.2, false);
      this.addImpact(x, y, z, nx, ny, nz, T_RING, hex, 0.15, 1.0, 0.24, false);
    }
    switch (mat) {
      case 'metal':
        this.addImpact(x, y, z, nx, ny, nz, T_STAR, 0xffe2b0, size * 1.1, size * 1.8, 0.09, false);
        this.addImpact(x, y, z, nx, ny, nz, T_SCORCH, 0xffa04a, size * 0.9, size, rail ? 0.9 : 0.5, false, false, true);
        this.sparks(x, y, z, nx, ny, nz, 0xffb861, shot ? 2 : rail ? 14 : 5, rail ? 8 : 6, 0.3, 0.45, 0.8);
        break;
      case 'deck':
        this.addImpact(x, y, z, nx, ny, nz, T_BURST, 0xffc890, size, size * 1.9, 0.1, false);
        this.sparks(x, y, z, nx, ny, nz, 0xffa24e, shot ? 2 : rail ? 12 : 6, 5, 0.3, 0.75, 0.55, 1);
        if (!shot || fxRand() < 0.3) this.dust(x, y, z, nx, ny, nz, 0.58, rail ? 2 : 1, 0.34, 0.4);
        this.addImpact(x, y, z, nx, ny, nz, T_SCORCH, 0xff8a3c, size * 0.8, size * 0.9, rail ? 0.7 : 0.35, false, false, true);
        break;
      case 'ceramic':
        this.addImpact(x, y, z, nx, ny, nz, T_GLOW, 0xd8f4ff, size * 1.3, size * 2, 0.08, false);
        this.chips(x, y, z, nx, ny, nz, 0xe6edf0, shot ? 1 : rail ? 8 : 3, 2.8, 0.045, 0.5, false);
        this.sparks(x, y, z, nx, ny, nz, 0xe8f6ff, shot ? 1 : rail ? 5 : 2, 4, 0.16, 0.7, 0.4);
        if (!shot || fxRand() < 0.35) this.dust(x, y, z, nx, ny, nz, 0.86, rail ? 3 : 1, rail ? 0.5 : 0.32, 0.36);
        break;
      case 'concrete':
        this.addImpact(x, y, z, nx, ny, nz, T_GLOW, 0xffe8c8, size, size * 1.8, 0.08, false);
        this.chips(x, y, z, nx, ny, nz, 0x8f8d88, shot ? 1 : rail ? 7 : 3, 2.6, 0.04, 0.5, false);
        if (!shot || fxRand() < 0.35) this.dust(x, y, z, nx, ny, nz, 0.6, rail ? 3 : 2, 0.36, 0.32);
        break;
      case 'energy':
        this.addImpact(x, y, z, nx, ny, nz, T_RING, 0x66e8ff, size * 0.8, size * 3.4, 0.22, false);
        this.addImpact(x, y, z, nx, ny, nz, T_RING, 0x66e8ff, size * 0.6, size * 5, 0.34, false, false, false, 0.07);
        if (!shot) for (let i = 0; i < 2; i++) this.addImpact(x, y, z, nx, ny, nz, T_ARC, 0xa6f4ff, size * 2.2, size * 3, 0.16 + i * 0.06, false);
        this.sparks(x, y, z, nx, ny, nz, 0x8cf0ff, shot ? 1 : 4, 2.6, 0.3, 1.2);
        break;
    }
  }

  /**
   * Hit on a bot / dummy. Bare hull: hot sparks off the plating plus fragments in the victim's identity colour. While armour is
   * left it answers instead: a cool ripple on the plate, an arc and pale sparks. Both stay small so the target stays readable.
   */
  private actorHit(x: number, y: number, z: number, nx: number, ny: number, nz: number, w: WeaponId, actor: number): void {
    const rail = w === 'rail', shot = w === 'shotgun';
    const size = rail ? 0.4 : shot ? 0.13 : 0.22;
    const victim = this.world?.actors[actor];
    const armored = victim !== undefined && (victim.armor > 0 || (this.armorBefore[actor] ?? 0) > 0);
    const identity = victim?.color ?? 0xff6a48;
    if (this.snow) this.snowSplat(x, y, z, nx, ny, nz, w, true);
    if (armored) {
      this.addImpact(x, y, z, nx, ny, nz, T_RING, ARMOR_HIT_COLOR, size, size * 3.2, 0.24, true);
      this.addImpact(x, y, z, nx, ny, nz, T_ARC, 0xe0fbff, size * 2, size * 3, 0.18, true);
      this.addImpact(x, y, z, 0, 0, 0, T_GLOW, ARMOR_HIT_COLOR, size * 1.1, size * 1.7, 0.1, true);
      this.sparks(x, y, z, nx, ny, nz, 0xc4f6ff, rail ? 10 : shot ? 2 : 5, 5, 0.24, 0.8, 0.6);
    } else {
      if (!this.snow) {
        this.addImpact(x, y, z, 0, 0, 0, T_STAR, 0xffe6c4, size * 1.1, size * 1.9, 0.1, true);
        this.addImpact(x, y, z, 0, 0, 0, T_GLOW, 0xff7a3c, size * 1.1, size * 1.8, 0.12, true);
        this.sparks(x, y, z, nx, ny, nz, 0xff9a4a, rail ? 12 : shot ? 2 : 6, 5.5, 0.28, 0.8, 0.5);
      }
      this.chips(x, y, z, nx, ny, nz, identity, rail ? 5 : shot ? 1 : 2, 3, 0.05, 0.5, true);
    }
  }

  private onProjectileHit(e: Extract<GameEvent, { type: 'projectileHit' }>): void {
    const nl = e.normal[0] * e.normal[0] + e.normal[1] * e.normal[1] + e.normal[2] * e.normal[2];
    const nx = nl > 0.25 ? e.normal[0] : 0, ny = nl > 0.25 ? e.normal[1] : 1, nz = nl > 0.25 ? e.normal[2] : 0;
    const x = e.pos[0], y = e.pos[1], z = e.pos[2];
    if (y < (this.world?.map.lava ?? -Infinity)) return; // under the lava
    this.inc.set(0, 0, 0);
    if (e.weapon === 'rocket') this.explosion(x, y, z, nx, ny, nz, e.radius > 0 ? e.radius : WEAPONS.rocket.splashRadius, e.hitActor >= 0 || nl <= 0.25);
    else if (this.snow) {
      if (e.hitActor < 0) this.snowSplat(x, y, z, nx, ny, nz, e.weapon, false);
    } else if (e.weapon === 'plasma') {
      const mat = e.hitActor >= 0 ? null : impactMaterialAt(this.world?.map ?? null, x, y, z, ny, null);
      this.plasmaBurst(x, y, z, nx, ny, nz, mat);
    } else this.surfaceHit(x, y, z, nx, ny, nz, 'metal', e.weapon);
    if (e.hitActor >= 0) this.actorHit(x, y, z, nx, ny, nz, e.weapon, e.hitActor);
  }

  /** Is there a surface under the point `r` metres from (x, y, z) in the plane of normal `this.n`, direction `a`? */
  private supported(x: number, y: number, z: number, a: number, r: number): boolean {
    const c = Math.cos(a) * r, s = Math.sin(a) * r, n = this.n;
    const px = x + this.u.x * c + this.v.x * s, py = y + this.u.y * c + this.v.y * s, pz = z + this.u.z * c + this.v.z * s;
    this.p.set(px + n.x * 0.12, py + n.y * 0.12, pz + n.z * 0.12);
    this.s.set(px - n.x * 0.12, py - n.y * 0.12, pz - n.z * 0.12);
    this.world!.col.traceRay(this.p, this.s, this.trace);
    return this.trace.fraction < 1 && !this.trace.startSolid;
  }

  /**
   * Largest radius up to `want` whose rim still lies on the surface around (x, y, z): shock ring and burn mark neither hang over
   * a ledge nor run into the wall next to it.
   */
  private surfaceRadius(x: number, y: number, z: number, nx: number, ny: number, nz: number, want: number): number {
    if (this.world === null) return want;
    this.n.set(nx, ny, nz).normalize();
    this.u.set(Math.abs(this.n.y) < 0.9 ? 0 : 1, Math.abs(this.n.y) < 0.9 ? 1 : 0, 0).cross(this.n).normalize();
    this.v.copy(this.n).cross(this.u);
    let r = want;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      while (r > want * 0.2 && !this.supported(x, y, z, a, r * 0.9)) r *= 0.72;
    }
    return r;
  }

  /**
   * Rocket explosion in stages: white-hot core (70 ms) -> fire lobes bursting out over the surface and cooling (0.45 s), directed
   * sparks and glowing fragments, a shock ring and a cooling burn mark on the surface itself, then thin smoke (from 80 ms on).
   * `airborne`: it went off on an actor; the marks go to the floor or stay away when there is none close by.
   */
  private explosion(x: number, y: number, z: number, nx: number, ny: number, nz: number, radius: number, airborne = false): void {
    const P = this.particles;
    const X = this.snow ? SNOW_BLAST : FIRE_BLAST;
    const dn = this.density;
    const lift = radius * (ny > 0.6 ? 0.2 : 0.16);
    const px = x + nx * lift, py = y + ny * lift, pz = z + nz * lift;
    // 1 core. Cores, fire and smoke may recycle live particles when a pool is full (trails yield first, see ProjectileViews)
    P.emitAdditive(px, py, pz, 0, 0, 0, 0.075, radius * 0.3, radius * 0.8, X.core[0], X.core[1], X.core[2], 1, 0, 0, true, T_GLOW);
    this.addImpact(px, py, pz, 0, 0, 0, T_STAR, X.star, radius * 0.5, radius * 1.0, 0.08, true);
    // 2 fire: one billow in the middle, lobes thrown over the hemisphere of the surface
    P.emitAdditive(px, py, pz, nx * 0.8, ny * 0.8 + 0.5, nz * 0.8, 0.42, radius * 0.25, radius * 0.95, X.tint[0], X.tint[1], X.tint[2], X.billow, 0, 1.5, true, X.tile, 0, (fxRand() - 0.5) * 2, X.frames);
    const lobes = dn < 1 ? 4 : 6;
    const turn = fxRand() * Math.PI * 2;
    for (let i = 0; i < lobes; i++) {
      const a = turn + ((i + fxRand() * 0.5) / lobes) * Math.PI * 2, up = 0.1 + fxRand() * 0.8;
      let dx = Math.cos(a) + nx * up, dy = (i % 2) * 0.5 - 0.1 + ny * up, dz = Math.sin(a) + nz * up;
      const into = dx * nx + dy * ny + dz * nz;
      if (into < 0.12) { dx += nx * (0.12 - into); dy += ny * (0.12 - into); dz += nz * (0.12 - into); }
      const sp = radius * (1.2 + fxRand() * 0.8), s = 0.42 + fxRand() * 0.24;
      P.emitAdditive(
        px, py, pz, dx * sp, dy * sp, dz * sp, 0.3 + fxRand() * 0.18, radius * 0.16, radius * s, X.tint[0], X.tint[1], X.tint[2], X.lobe, -2, 4.5, true,
        X.tile, 0, (fxRand() - 0.5) * 4, X.frames, fxRand() * 0.035,
      );
    }
    // 3 directed sparks, glowing fragments, a few slow embers
    this.sparks(x, y, z, nx, ny, nz, X.spark, 14, 11, 0.42, 0.75, 0, 0, 0.03);
    this.chips(x, y, z, nx, ny, nz, X.chip, 6, 7, 0.09, 0.9, X.hotChips);
    const embers = this.amount(6);
    for (let i = 0; i < embers; i++) {
      P.emitAdditive(
        px, py, pz, (nx + (fxRand() - 0.5) * 1.8) * 3, (ny + (fxRand() - 0.3) * 1.2) * 3 + 1, (nz + (fxRand() - 0.5) * 1.8) * 3,
        0.7 + fxRand() * 0.5, 0.035, 0.01, X.ember[0], X.ember[1], X.ember[2], 1, 2.5, 1.4, false, T_DOT, 0, 0, 0, 0.05,
      );
    }
    // 4 smoke: fades in while the fire goes out, thin enough to see through
    const puffs = Math.round(5 * dn);
    for (let i = 0; i < puffs; i++) {
      const g = X.smoke + fxRand() * 0.12;
      P.emitAlpha(
        px + (fxRand() - 0.5) * radius * 0.6, py + (fxRand() - 0.3) * radius * 0.3, pz + (fxRand() - 0.5) * radius * 0.6,
        (fxRand() - 0.5) * 1.2 + nx * 0.8, 0.7 + fxRand() * 0.7 + ny * 0.5, (fxRand() - 0.5) * 1.2 + nz * 0.8,
        0.8 + fxRand() * 0.45, radius * 0.25, radius * 0.75, g, g * 0.98, g * 0.96, 0.5, 0, 1.4, true, T_SMOKE, 0, (fxRand() - 0.5) * 1.2, 0, 0.08 + i * 0.03,
      );
    }
    // 5 surface: shock ring + cooling burn mark, kept inside the surface it lies on
    let gx = x, gy = y, gz = z, gnx = nx, gny = ny, gnz = nz, near = 1;
    if (this.world !== null) {
      // the rocket bursts one radius off the surface; marks belong onto it
      const reach = airborne ? radius * 0.7 : 0.5;
      const ax = airborne ? 0 : nx, ay = airborne ? 1 : ny, az = airborne ? 0 : nz;
      this.p.set(x + ax * 0.05, y + ay * 0.05, z + az * 0.05);
      this.s.set(x - ax * reach, y - ay * reach, z - az * reach);
      this.world.col.traceRay(this.p, this.s, this.trace);
      const t = this.trace;
      if (t.fraction < 1 && !t.startSolid) {
        near = airborne ? 1 - 0.7 * t.fraction : 1;
        gx = t.endPos.x; gy = t.endPos.y; gz = t.endPos.z;
        gnx = t.normal.x; gny = t.normal.y; gnz = t.normal.z;
      } else if (airborne) near = 0;
    }
    if (near > 0) {
      const r = this.surfaceRadius(gx, gy, gz, gnx, gny, gnz, radius * 0.95);
      const mark = Math.min(r, radius * 0.4) * near;
      this.addImpact(gx, gy, gz, gnx, gny, gnz, T_WAVE, X.wave, r * 0.35, r * 2, 0.24, false, true);
      this.addImpact(gx, gy, gz, gnx, gny, gnz, X.mark, X.markColor, mark * 1.8, mark * 2, 0.95, false, true, !this.snow);
    }
    this.pulse(px, py + 0.4, pz, X.light[0], X.light[1], X.light[2], LIGHT_EXPLOSION * nearLightScale(this.camera.getWorldPosition(this.s).distanceTo(this.p.set(px, py, pz))), 0.3);
  }

  /** Ion hit: a small turbulent ball collapsing into arcs that crawl over the surface. */
  private plasmaBurst(x: number, y: number, z: number, nx: number, ny: number, nz: number, mat: ImpactMaterial | null = 'metal'): void {
    const P = this.particles;
    const hex = WEAPONS.plasma.color;
    hexRgb(hex, this.rgb);
    const { r, g, b } = this.rgb;
    const ox = x + nx * 0.08, oy = y + ny * 0.08, oz = z + nz * 0.08;
    P.emitAdditive(ox, oy, oz, 0, 0, 0, 0.09, 0.16, 0.36, 1, 0.92, 1, 1, 0, 0, false, T_GLOW);
    P.emitAdditive(ox, oy, oz, 0, 0, 0, 0.2, 0.3, 0.72, r, g, b, 0.9, 0, 0, false, T_FIRE + 1, 0, 9);
    P.emitAdditive(ox, oy, oz, 0, 0, 0, 0.26, 0.24, 0.9, r * 0.8, g * 0.6, b, 0.7, 0, 0, false, T_FIRE + 3, 0, -6);
    this.sparks(x, y, z, nx, ny, nz, 0xe4a6ff, 7, 4.5, 0.28, 1.0);
    const drops = this.amount(4);
    for (let i = 0; i < drops; i++) {
      P.emitAdditive(x, y, z, (nx + (fxRand() - 0.5)) * 1.8, (ny + (fxRand() - 0.5)) * 1.8, (nz + (fxRand() - 0.5)) * 1.8, 0.45, 0.05, 0.01, r, g, b, 0.9, 1.5, 1.2, false, T_DOT);
    }
    if (mat !== null) {
      this.addImpact(x, y, z, nx, ny, nz, T_RING, hex, 0.18, 1.0, 0.2, false);
      const arcs = mat === 'metal' || mat === 'deck' || mat === 'energy' ? 3 : 1; // conductive surfaces carry the discharge
      for (let i = 0; i < arcs; i++) this.addImpact(x, y, z, nx, ny, nz, T_ARC, 0xe0a0ff, 0.5, 0.9, 0.16 + i * 0.07, false, false, false, i * 0.03);
      if (mat === 'ceramic' || mat === 'concrete') this.chips(x, y, z, nx, ny, nz, mat === 'ceramic' ? 0xe6edf0 : 0x8f8d88, 3, 2.4, 0.045, 0.45, false);
    }
    this.pulse(x + nx * 0.4, y + ny * 0.4, z + nz * 0.4, r, g, b, 22, 0.2);
  }

  private onKill(e: Extract<GameEvent, { type: 'kill' }>): void {
    const a = this.world?.actors[e.victim];
    if (!a || a.id !== e.victim) return;
    const lava = this.world?.map.lava;
    if (e.cause === 'void' && lava !== undefined) {
      this.lavaBurst(a.pos.x, lava, a.pos.z, a.color);
      return;
    }
    this.deathBurst(a.pos.x, a.pos.y + (a.orb > 0 ? a.orb : 1.0), a.pos.z, a.color);
  }

  /**
   * Bot / actor elimination, all in the victim's identity colour: short core, one thin ring, armour plates flying apart, rising
   * motes. (x, y, z) is the burst centre (chest height); `hex` the identity colour. Public so integration can reuse it.
   */
  deathBurst(x: number, y: number, z: number, hex: number): void {
    hexRgb(hex, this.rgb);
    const { r, g, b } = this.rgb;
    const P = this.particles;
    this.inc.set(0, 0, 0);
    P.emitAdditive(x, y, z, 0, 0, 0, 0.1, 0.3, 0.9, 0.5 + r * 0.5, 0.5 + g * 0.5, 0.5 + b * 0.5, 0.95, 0, 0, true, T_GLOW);
    P.emitAdditive(x, y, z, 0, 0, 0, 0.3, 0.4, 1.9, r, g, b, 1, 0, 0, true, T_RING);
    P.emitAdditive(x, y, z, 0, 0.3, 0, 0.26, 0.4, 1.3, r, g, b, 0.75, 0, 0.5, true, T_FIRE + 1, 0, 3);
    this.chips(x, y, z, 0, 0.6, 0, hex, 9, 4.2, 0.13, 0.85, false);
    this.chips(x, y, z, 0, 0.6, 0, 0x3a3d44, 5, 4.6, 0.11, 0.85, true);
    this.sparks(x, y, z, 0, 1, 0, hex, 9, 6, 0.4, 1.3, 0, 0.6, 0.026);
    const motes = this.amount(7);
    hexRgb(hex, this.rgb);
    for (let i = 0; i < motes; i++) {
      P.emitAdditive(
        x + (fxRand() - 0.5) * 0.6, y + (fxRand() - 0.7) * 1.1, z + (fxRand() - 0.5) * 0.6, (fxRand() - 0.5) * 0.7, 0.9 + fxRand() * 1.1, (fxRand() - 0.5) * 0.7,
        0.6 + fxRand() * 0.5, 0.05, 0.012, r, g, b, 1, -0.6, 0.6, false, T_DOT, 0, 0, 0, 0.06 + fxRand() * 0.1,
      );
    }
    for (let i = 0; i < 2; i++) P.emitAlpha(x, y - 0.3 + i * 0.4, z, (fxRand() - 0.5) * 0.6, 0.6, (fxRand() - 0.5) * 0.6, 0.8, 0.3, 0.95, 0.24, 0.24, 0.26, 0.32, 0, 1.2, false, T_SMOKE, 0, 0.6, 0, 0.05);
    this.pulse(x, y + 0.2, z, r, g, b, LIGHT_DEATH, 0.3);
  }

  /** A body in the lava: a ring runs over the crust, embers and drops shoot up and fall back, a few motes in the victim's colour. */
  lavaBurst(x: number, y: number, z: number, hex: number): void {
    const P = this.particles;
    this.inc.set(0, 0, 0);
    this.addImpact(x, y + 0.05, z, 0, 1, 0, T_RING, 0xffa040, 0.5, 2.6, 0.45, false, true);
    this.addImpact(x, y + 0.06, z, 0, 1, 0, T_GLOW, 0xff7a28, 1.6, 2.2, 0.5, false, true);
    P.emitAdditive(x, y + 0.5, z, 0, 0.8, 0, 0.32, 0.5, 1.6, 1, 0.5, 0.16, 0.9, 0, 0.5, true, T_FIRE + 1, 0, 3);
    lavaSplash(P, x, y, z, 1.6 * this.density);
    this.chips(x, y + 0.1, z, 0, 1, 0, 0xffa050, 7, 3.6, 0.1, 0.8, true);
    hexRgb(hex, this.rgb);
    const { r, g, b } = this.rgb, motes = this.amount(6);
    for (let i = 0; i < motes; i++) {
      P.emitAdditive(x + (fxRand() - 0.5) * 0.5, y + 0.2 + fxRand() * 0.7, z + (fxRand() - 0.5) * 0.5, (fxRand() - 0.5) * 0.6, 1.2 + fxRand() * 1.2, (fxRand() - 0.5) * 0.6,
        0.6 + fxRand() * 0.5, 0.05, 0.012, r, g, b, 1, -0.4, 0.6, false, T_DOT, 0, 0, 0, 0.05 + fxRand() * 0.1);
    }
    for (let i = 0; i < 3; i++) P.emitAlpha(x + (fxRand() - 0.5) * 0.4, y + 0.3 + i * 0.3, z + (fxRand() - 0.5) * 0.4, (fxRand() - 0.5) * 0.5, 1.1, (fxRand() - 0.5) * 0.5, 1, 0.3, 1.2, 0.3, 0.27, 0.26, 0.34, 0, 0.9, false, T_SMOKE, 0, 0.5, 0, 0.06 * i);
    this.pulse(x, y + 0.6, z, 1, 0.5, 0.2, LIGHT_DEATH, 0.35);
  }

  /** `cool`: the sprite cools like hot metal (white-yellow -> red -> out). `delay`: seconds until it appears. */
  private addImpact(
    x: number, y: number, z: number, nx: number, ny: number, nz: number,
    tile: number, color: number, size0: number, size1: number, life: number, billboard: boolean, graze = false, cool = false, delay = 0,
  ): void {
    let im: Impact;
    if (this.impactCount < IMPACT_CAPACITY) im = this.impacts[this.impactCount++]!;
    else {
      im = this.impacts[this.impactOverwrite]!;
      this.impactOverwrite = (this.impactOverwrite + 1) % IMPACT_CAPACITY;
    }
    this.n.set(nx, ny, nz);
    const hasN = this.n.lengthSq() > 1e-6;
    if (hasN) this.n.normalize();
    else this.n.set(0, 1, 0);
    const lift = billboard ? 0 : 0.02 + 0.004 * (this.impactCount % 4); // tiny per-slot lift: layered quads do not z-fight
    im.x = x + this.n.x * lift;
    im.y = y + this.n.y * lift;
    im.z = z + this.n.z * lift;
    im.q.setFromUnitVectors(Z_AXIS, this.n);
    im.roll = fxRand() * Math.PI * 2;
    im.q.multiply(this.qRoll.setFromAxisAngle(Z_AXIS, im.roll));
    hexRgb(color, this.rgb); // sprites bypass colour management: display-space components
    im.r = this.rgb.r; im.g = this.rgb.g; im.b = this.rgb.b;
    im.size0 = size0; im.size1 = size1;
    im.life = life;
    im.age = -delay;
    im.tile = tile;
    im.billboard = billboard;
    im.graze = graze;
    im.cool = cool;
  }

  // ---- frame ----------------------------------------------------------------------------------------------------

  /** Per render frame, before update(): interpolated views + remembers the local player (muzzle override). */
  sync(world: World, alpha: number): void {
    this.world = world;
    const pl = world.player();
    this.playerId = pl !== null && pl.kind === 'player' ? pl.id : -1;
    for (let i = 0; i < world.actors.length && i < this.armorBefore.length; i++) this.armorBefore[i] = world.actors[i]!.armor;
    this.projectiles.sync(world, alpha, this.playerId);
    this.pickups.sync(world, alpha);
    this.jumpPads.sync(world, alpha);
    this.auras.sync(world, alpha);
  }

  update(dt: number): void {
    this.beams.update(dt, this.drawnMuzzle);
    this.muzzleSparks();
    this.snowballs?.update(dt);
    this.projectiles.update(dt);
    this.pickups.update(dt);
    this.jumpPads.update(dt);
    this.particles.update(dt);
    const glow = this.glow;
    glow.begin();
    this.discs.begin(dt);
    this.muzzleFlash.update(dt, this.playerMuzzle, glow, this.actorMuzzle);
    this.projectiles.writeGlow(glow, this.camera);
    this.pickups.write(glow, this.discs);
    this.jumpPads.write(this.discs, glow);
    this.auras.write(dt, glow);
    this.moreGlow?.(glow);
    // impacts / flashes / shock rings
    const cq = this.camera.getWorldQuaternion(this.cq);
    const cam = this.camera.getWorldPosition(this.camPos);
    let i = 0;
    while (i < this.impactCount) {
      const im = this.impacts[i]!;
      im.age += dt;
      if (im.age >= im.life) {
        const last = --this.impactCount;
        if (i !== last) {
          this.impacts[i] = this.impacts[last]!;
          this.impacts[last] = im;
        }
        continue;
      }
      if (im.age < 0) { i++; continue; } // scheduled
      const t = im.age / im.life;
      const f = 1 - t;
      let sc = im.size0 + (im.size1 - im.size0) * Math.sqrt(t); // fast out, slow settle
      this.p.set(im.x, im.y, im.z);
      let k = f * f * (im.tile === T_WAVE || im.tile === T_RING ? 1.1 : 1.4);
      if (im.billboard) {
        // camera-facing flash: never wider than 0.8 x its distance and dimmed when it would cover most of the view
        const dx = im.x - cam.x, dy = im.y - cam.y, dz = im.z - cam.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (sc > 1) {
          sc = Math.min(sc, Math.max(0.8 * dist, 1));
          k *= nearFlashFade(sc, dist);
        }
      } else if (im.graze && sc > 1) {
        const dx = cam.x - im.x, dy = cam.y - im.y, dz = cam.z - im.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist > 0.05) {
          const sn = this.u.set(0, 0, 1).applyQuaternion(im.q); // surface normal of the quad
          k *= grazeFade(Math.abs(dx * sn.x + dy * sn.y + dz * sn.z) / dist);
        }
      }
      this.s.set(sc, sc, 1);
      if (im.billboard) this.q.copy(cq).multiply(this.qRoll.setFromAxisAngle(Z_AXIS, im.roll));
      this.m.compose(this.p, im.billboard ? this.q : im.q, this.s);
      if (im.cool) glow.add(this.m, im.r * k, im.g * k * (0.35 + 0.65 * f), im.b * k * f, im.tile);
      else glow.add(this.m, im.r * k, im.g * k, im.b * k, im.tile);
      i++;
    }
    if (this.impactCount > this.impactPeak) this.impactPeak = this.impactCount;
    glow.end();
    this.discs.end();
    this.updateLight(dt);
  }

  /** High-water marks since construction (log them from smoke / perf runs). */
  peaks(): { additive: number; alpha: number; glow: number; beams: number; flashes: number; impacts: number } {
    return {
      additive: this.particles.additivePeak,
      alpha: this.particles.alphaPeak,
      glow: this.glow.peak,
      beams: this.beams.peak,
      flashes: this.muzzleFlash.peak,
      impacts: this.impactPeak,
    };
  }

  private impactPeak = 0;

  /** Debug / screenshots: one rocket explosion at a point with a surface normal (default blast radius). */
  debugExplosion(x: number, y: number, z: number, nx: number, ny: number, nz: number): void {
    this.explosion(x, y, z, nx, ny, nz, WEAPONS.rocket.splashRadius > 0 ? WEAPONS.rocket.splashRadius : 3);
  }

  /** A blast in the air that belongs to no weapon. */
  blast(x: number, y: number, z: number, radius: number): void {
    this.explosion(x, y, z, 0, 1, 0, radius, true);
  }

  /**
   * Debug (`?debug=1`, key F; bound by T2.8): spawns every effect once in a row 4-6 m in front of `origin`
   * along `forward` (any vector; the horizontal part is used). Does not need a running sim.
   */
  debugSpawnAll(origin: Vector3, forward: Vector3): void {
    // debug-only allocations; the effect helpers below clobber this.n / this.u, so the frame is kept locally
    const dir = new Vector3(forward.x, 0, forward.z);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1);
    dir.normalize();
    const right = new Vector3(-dir.z, 0, dir.x);
    const ox = origin.x, oy = Math.max(origin.y - 0.4, 1.0), oz = origin.z;
    const at = (fwd: number, side: number, up: number, out: Vector3): Vector3 =>
      out.set(ox + dir.x * fwd + right.x * side, oy + up, oz + dir.z * fwd + right.z * side);
    const a = new Vector3(), b = new Vector3();
    const fx = dir.x, fz = dir.z;
    const ids: readonly WeaponId[] = ['pulse', 'shotgun', 'plasma', 'rocket', 'rail'];
    // muzzle flashes + tracers, one per weapon
    ids.forEach((w, i) => {
      at(2, (i - 2) * 0.6, 0, a);
      this.muzzleFlash.spawn(a.x, a.y, a.z, fx, 0, fz, WEAPONS[w].color, BOT_FLASH_SCALE, false, w);
      at(14, (i - 2) * 0.8, 0.2, b);
      this.tracer(a.x, a.y, a.z, b.x, b.y, b.z, w);
      if (w === 'rail') this.railSparkles(a.x, a.y, a.z, b.x, b.y, b.z);
    });
    // surface impacts
    const sc: ImpactMaterial[] = ['metal', 'deck', 'ceramic', 'concrete', 'energy'];
    this.inc.set(fx, 0, fz);
    sc.forEach((k, i) => {
      at(8, (i - 2) * 0.7, -0.2, a);
      this.surfaceHit(a.x, a.y, a.z, -fx, 0, -fz, k, 'pulse');
    });
    at(8, 3, -0.2, a);
    this.actorHit(a.x, a.y, a.z, -fx, 0, -fz, 'pulse', -1);
    // rocket explosion + plasma burst + death burst
    at(10, -3, -0.5, a);
    this.explosion(a.x, a.y, a.z, 0, 1, 0, WEAPONS.rocket.splashRadius > 0 ? WEAPONS.rocket.splashRadius : 3);
    at(8, 2, 0.2, a);
    this.plasmaBurst(a.x, a.y, a.z, -fx, 0, -fz);
    at(9, 0, 0, a);
    this.deathBurst(a.x, a.y, a.z, 0xff8a3d);
    // smoke puffs (trail look)
    at(5, 0, -0.6, a);
    for (let i = 0; i < 6; i++) {
      this.particles.emitAlpha(a.x, a.y + i * 0.05, a.z, 0, 0.3, 0, 0.8, 0.1, 0.45, 0.55, 0.55, 0.58, 0.4, 0, 1.2);
    }
  }

  /** Drop all live effects (respawn / match restart). Pickup/pad views keep following the world. */
  clear(): void {
    this.beams.clear();
    this.muzzleFlash.clear();
    this.snowballs?.clear();
    this.particles.clear();
    this.projectiles.clear();
    this.jumpPads.clear();
    this.glow.clear();
    this.discs.clear();
    this.impactCount = 0;
    this.shotCount = 0;
    this.pulseAge = 99;
    this.pulsePeak = 0;
    if (this.lightOn) this.light.intensity = 0;
  }

  dispose(): void {
    const pk = this.peaks();
    console.info(`[fx] high-water: additive ${pk.additive}/512, alpha ${pk.alpha}/64, glow ${pk.glow}/256, beams ${pk.beams}/32`);
    for (const u of this.unsub) u();
    this.unsub.length = 0;
    if (typeof window !== 'undefined' && (window as unknown as { __fx?: FxDirector }).__fx === this) {
      delete (window as unknown as { __fx?: FxDirector }).__fx;
    }
    this.setLightEnabled(false);
    this.light.dispose();
    this.beams.dispose();
    this.snowballs?.dispose();
    this.projectiles.dispose();
    this.pickups.dispose();
    this.jumpPads.dispose();
    this.glow.dispose();
    this.discs.dispose();
    this.particles.dispose();
  }
}
