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
import { WEAPONS } from '../../config/weapons';
import type { EventBus } from '../../core/events';
import type { SurfaceKind, WeaponId } from '../../core/types';
import type { GameEvent } from '../../sim/events';
import type { World } from '../../sim/World';
import { JumpPadViews } from '../JumpPadViews';
import { PickupViews } from '../PickupViews';
import { ProjectileViews } from '../ProjectileViews';
import { Beams, type BeamStyle } from './Beams';
import { FloorDiscs } from './FloorDiscs';
import { FIRE_FRAMES, T_DOT, T_FIRE, T_GLOW, T_RING, T_SHARD, T_SMOKE, T_STAR, T_STREAK, T_WAVE } from './FxAtlas';
import { GlowSprites } from './GlowSprites';
import { MuzzleFlash } from './MuzzleFlash';
import { fxRand, hexRgb, Particles } from './Particles';

export type FxQuality = 'performance' | 'balanced' | 'quality';

const IMPACT_CAPACITY = 40;

const STYLE_PULSE: BeamStyle = { color: WEAPONS.pulse.color, width: 0.03, life: 0.5, speed: 170, streakLen: 3.5, alpha: 1, core: 0.65 };
const STYLE_SHOTGUN: BeamStyle = { color: WEAPONS.shotgun.color, width: 0.012, life: 0.05, speed: 0, streakLen: 0, alpha: 0.5, core: 0.4 };
const STYLE_RAIL: BeamStyle = { color: WEAPONS.rail.color, width: 0.035, life: 0.8, speed: 0, streakLen: 0, alpha: 1, core: 0.8 };
const STYLE_RAIL_GLOW: BeamStyle = { color: WEAPONS.rail.color, width: 0.1, life: 0.55, speed: 0, streakLen: 0, alpha: 0.4, core: 0 };
const STYLE_OTHER: BeamStyle = { color: 0xffffff, width: 0.03, life: 0.3, speed: 160, streakLen: 3, alpha: 0.8 };

const SURFACE_COLOR: Readonly<Record<SurfaceKind, number>> = {
  metal: 0xffc880,
  grate: 0xffa850,
  concrete: 0xd8d4cc,
  energy: 0x66e8ff,
};
const ACTOR_HIT_COLOR = 0xff6a48;
const FLASH_SIZE: Readonly<Record<WeaponId, number>> = { pulse: 0.16, shotgun: 0.3, plasma: 0.22, rocket: 0.36, rail: 0.32 };
const PLAYER_FLASH_SCALE = 0.7;
const MAX_RAIL_SPARKLES = 60;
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
  readonly projectiles: ProjectileViews;
  readonly pickups: PickupViews;
  readonly jumpPads: JumpPadViews;
  /** The pooled light (always created; only in the scene while quality === 'quality'). Intensity 0 when idle. */
  readonly light: PointLight;
  /**
   * Visual muzzle of the local player's weapon (world space), set by GameSession from `Viewmodel.getMuzzleWorld`.
   * Returns false when unavailable (tracer then starts at the event origin).
   */
  playerMuzzle: ((out: Vector3) => boolean) | null = null;

  private playerId = -1;
  private world: World | null = null;
  private readonly impacts: Impact[] = [];
  private impactCount = 0;
  private impactOverwrite = 0;
  private readonly parent: Object3D;
  private readonly camera: Object3D;
  private readonly unsub: (() => void)[] = [];
  private readonly muzzle = new Vector3();
  private readonly m = new Matrix4();
  private readonly p = new Vector3();
  private readonly s = new Vector3();
  private readonly n = new Vector3();
  private readonly u = new Vector3();
  private readonly v = new Vector3();
  private readonly cq = new Quaternion();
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

  constructor(parent: Object3D, camera: Object3D, bus: EventBus<GameEvent>) {
    this.parent = parent;
    this.camera = camera;
    this.particles = new Particles(parent);
    this.glow = new GlowSprites(parent, this.particles.atlas);
    this.discs = new FloorDiscs(parent);
    this.beams = new Beams(parent, camera);
    this.muzzleFlash = new MuzzleFlash(camera);
    this.projectiles = new ProjectileViews(parent, this.particles);
    this.pickups = new PickupViews(parent, camera, this.particles, bus);
    this.jumpPads = new JumpPadViews(this.particles, bus);
    this.light = new PointLight(0xffffff, 0, LIGHT_DISTANCE, 2);
    this.light.name = 'fx.light';
    for (let i = 0; i < IMPACT_CAPACITY; i++) {
      this.impacts.push({ x: 0, y: 0, z: 0, q: new Quaternion(), r: 1, g: 1, b: 1, size0: 0.2, size1: 0.2, life: 0.14, age: 0, tile: T_GLOW, billboard: false, graze: false });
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

  private onFire(e: Extract<GameEvent, { type: 'fire' }>): void {
    const own = e.actor === this.playerId && this.playerMuzzle !== null && this.playerMuzzle(this.muzzle);
    let x: number, y: number, z: number;
    if (own) {
      x = this.muzzle.x; y = this.muzzle.y; z = this.muzzle.z;
      this.flash(x, y, z, e.dir[0], e.dir[1], e.dir[2], e.weapon, PLAYER_FLASH_SCALE, true);
    } else {
      // bots: the event origin is the eye; the held weapon sits ~0.5 m ahead and a little lower
      x = e.origin[0] + e.dir[0] * 0.5; y = e.origin[1] + e.dir[1] * 0.5 - 0.15; z = e.origin[2] + e.dir[2] * 0.5;
      this.flash(x, y, z, e.dir[0], e.dir[1], e.dir[2], e.weapon, 1);
    }
    if (this.lightOn) {
      hexRgb(WEAPONS[e.weapon].color, this.rgb);
      const big = e.weapon === 'rocket' || e.weapon === 'shotgun' || e.weapon === 'rail';
      this.pulse(x + e.dir[0] * 0.3, y + e.dir[1] * 0.3, z + e.dir[2] * 0.3, this.rgb.r, this.rgb.g, this.rgb.b,
        (own ? LIGHT_MUZZLE_OWN : LIGHT_MUZZLE_OTHER) * (big ? 1.4 : 1), 0.08);
    }
    // shell / spark puff at the muzzle for the heavy weapons
    if (e.weapon === 'shotgun' || e.weapon === 'rocket' || e.weapon === 'rail') {
      hexRgb(WEAPONS[e.weapon].color, this.rgb);
      const cnt = Math.round((e.weapon === 'shotgun' ? 6 : 4) * this.density);
      for (let i = 0; i < cnt; i++) {
        const sp = 2 + fxRand() * 4;
        this.particles.emitAdditive(
          x, y, z, e.dir[0] * sp + (fxRand() - 0.5) * 2, e.dir[1] * sp + (fxRand() - 0.5) * 2, e.dir[2] * sp + (fxRand() - 0.5) * 2,
          0.2 + fxRand() * 0.1, 0.02, 0.01, 1, 0.85, 0.55, 1, 4, 1, false, T_STREAK, 0.03,
        );
      }
    }
  }

  private flash(x: number, y: number, z: number, dx: number, dy: number, dz: number, w: WeaponId, scale: number, own = false): void {
    this.muzzleFlash.spawn(x, y, z, dx, dy, dz, WEAPONS[w].color, FLASH_SIZE[w] * scale, own);
  }

  private onHitscan(e: Extract<GameEvent, { type: 'hitscan' }>): void {
    let fx = e.from[0], fy = e.from[1], fz = e.from[2];
    if (e.actor === this.playerId && this.playerMuzzle !== null && this.playerMuzzle(this.muzzle)) {
      fx = this.muzzle.x; fy = this.muzzle.y; fz = this.muzzle.z;
    }
    this.tracer(fx, fy, fz, e.to[0], e.to[1], e.to[2], e.weapon);
    const nl = e.normal[0] * e.normal[0] + e.normal[1] * e.normal[1] + e.normal[2] * e.normal[2];
    const valid = nl >= 0.25;
    if (e.hitActor >= 0) this.actorHit(e.to[0], e.to[1], e.to[2], valid ? e.normal[0] : 0, valid ? e.normal[1] : 1, valid ? e.normal[2] : 0, e.weapon);
    else if (valid) this.surfaceHit(e.to[0], e.to[1], e.to[2], e.normal[0], e.normal[1], e.normal[2], e.surface ?? 'metal', e.weapon);
    if (e.weapon === 'rail') this.railSparkles(fx, fy, fz, e.to[0], e.to[1], e.to[2]);
  }

  private tracer(ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: WeaponId): void {
    const style = w === 'pulse' ? STYLE_PULSE : w === 'shotgun' ? STYLE_SHOTGUN : w === 'rail' ? STYLE_RAIL : STYLE_OTHER;
    this.beams.spawn(ax, ay, az, bx, by, bz, style);
    if (w === 'rail' && this.beams.activeCount < 20) this.beams.spawn(ax, ay, az, bx, by, bz, STYLE_RAIL_GLOW);
  }

  /** Spiral of orbiting sparkle dashes around the rail beam (up to 60). */
  private railSparkles(ax: number, ay: number, az: number, bx: number, by: number, bz: number): void {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 0.5) return;
    this.n.set(dx / len, dy / len, dz / len);
    // any vector not parallel to n -> perpendicular basis (u, v)
    this.u.set(Math.abs(this.n.y) < 0.9 ? 0 : 1, Math.abs(this.n.y) < 0.9 ? 1 : 0, 0).cross(this.n).normalize();
    this.v.copy(this.n).cross(this.u);
    const count = Math.min(Math.round(MAX_RAIL_SPARKLES * this.density), Math.floor(len * 1.5));
    hexRgb(WEAPONS.rail.color, this.rgb);
    for (let i = 0; i < count; i++) {
      const t = (i + fxRand() * 0.3) / count;
      const ang = t * len * 2.6;
      const sa = Math.sin(ang), ca = Math.cos(ang);
      const r = 0.1;
      const cx = ca * r, cy = sa * r;
      // orbiting direction (tangent of the circle) + a little outward drift and forward motion
      const tx = -sa * 1.4 + ca * 0.3, ty = ca * 1.4 + sa * 0.3;
      this.particles.emitAdditive(
        ax + dx * t + this.u.x * cx + this.v.x * cy,
        ay + dy * t + this.u.y * cx + this.v.y * cy,
        az + dz * t + this.u.z * cx + this.v.z * cy,
        this.u.x * tx + this.v.x * ty + this.n.x * 0.5, this.u.y * tx + this.v.y * ty + this.n.y * 0.5 + 0.1, this.u.z * tx + this.v.z * ty + this.n.z * 0.5,
        0.5 + fxRand() * 0.3, 0.035, 0.012, 0.6 + this.rgb.r * 0.4, 0.8 + this.rgb.g * 0.2, 0.6 + this.rgb.b * 0.4, 0.95, 0, 1.2, false, T_STREAK, 0.16,
      );
    }
  }

  /** Streak sparks thrown off a surface: bright, velocity-stretched, falling. */
  private sparks(x: number, y: number, z: number, nx: number, ny: number, nz: number, hex: number, count: number, speed: number, life: number, spread = 0.8): void {
    hexRgb(hex, this.rgb);
    const cnt = Math.max(1, Math.round(count * this.density));
    for (let i = 0; i < cnt; i++) {
      const rx = fxRand() * 2 - 1, ry = fxRand() * 2 - 1, rz = fxRand() * 2 - 1;
      const sp = speed * (0.4 + fxRand() * 0.8);
      this.particles.emitAdditive(
        x + nx * 0.03, y + ny * 0.03, z + nz * 0.03,
        (nx + rx * spread) * sp, (ny + ry * spread) * sp, (nz + rz * spread) * sp,
        life * (0.6 + fxRand() * 0.8), 0.03, 0.012, this.rgb.r, this.rgb.g, this.rgb.b, 1, 9, 0.6, false, T_STREAK, 0.028,
      );
    }
  }

  private dust(x: number, y: number, z: number, nx: number, ny: number, nz: number, shade: number, count: number): void {
    const cnt = Math.round(count * this.density);
    for (let i = 0; i < cnt; i++) {
      const g = shade * (0.85 + fxRand() * 0.3);
      this.particles.emitAlpha(
        x + nx * 0.06, y + ny * 0.06, z + nz * 0.06,
        nx * 0.8 + (fxRand() - 0.5) * 0.6, ny * 0.8 + 0.2 + (fxRand() - 0.5) * 0.6, nz * 0.8 + (fxRand() - 0.5) * 0.6,
        0.55, 0.05, 0.3, g, g, g * 0.98, 0.32, 0, 2.4, false, T_SMOKE, (fxRand() - 0.5) * 2,
      );
    }
  }

  /** Surface-tinted bullet / beam impact: flash star + sparks, plus dust on concrete and a crackle on energy walls. */
  private surfaceHit(x: number, y: number, z: number, nx: number, ny: number, nz: number, surface: SurfaceKind, w: WeaponId): void {
    const hex = SURFACE_COLOR[surface];
    const rail = w === 'rail';
    const shot = w === 'shotgun';
    const size = shot ? 0.14 : rail ? 0.5 : 0.24;
    this.addImpact(x, y, z, nx, ny, nz, T_STAR, hex, size * 0.7, size * 1.3, rail ? 0.22 : 0.16, false);
    this.addImpact(x, y, z, nx, ny, nz, T_GLOW, hex, size * 1.3, size * 2.4, rail ? 0.26 : 0.12, false);
    if (rail) {
      hexRgb(WEAPONS.rail.color, this.rgb);
      this.addImpact(x, y, z, nx, ny, nz, T_WAVE, WEAPONS.rail.color, 0.3, 1.8, 0.35, false);
    }
    const base = shot ? 3 : rail ? 14 : 6;
    switch (surface) {
      case 'metal':
        this.sparks(x, y, z, nx, ny, nz, hex, base, 4.2, 0.28);
        break;
      case 'grate':
        this.sparks(x, y, z, nx, ny, nz, hex, base, 3.4, 0.4, 1.1);
        break;
      case 'concrete':
        this.sparks(x, y, z, nx, ny, nz, 0xeeeeee, Math.ceil(base * 0.5), 3.0, 0.22);
        this.dust(x, y, z, nx, ny, nz, 0.62, shot ? 1 : rail ? 3 : 2);
        break;
      case 'energy':
        this.sparks(x, y, z, nx, ny, nz, hex, base + 2, 3.0, 0.32, 1.3);
        this.addImpact(x, y, z, nx, ny, nz, T_RING, hex, size * 0.4, size * 3, 0.22, false);
        break;
    }
  }

  /** Hit on a bot / dummy: hot flash + red-orange sparks + a stinging ring (no dust). */
  private actorHit(x: number, y: number, z: number, nx: number, ny: number, nz: number, w: WeaponId): void {
    const rail = w === 'rail';
    const size = rail ? 0.7 : w === 'shotgun' ? 0.22 : 0.36;
    this.addImpact(x, y, z, nx, ny, nz, T_STAR, 0xfff0d8, size * 0.9, size * 1.5, 0.16, true);
    this.addImpact(x, y, z, nx, ny, nz, T_GLOW, ACTOR_HIT_COLOR, size * 1.4, size * 2.8, 0.14, true);
    this.addImpact(x, y, z, nx, ny, nz, T_RING, 0xffb890, size * 0.5, size * 2.6, 0.2, true);
    this.sparks(x, y, z, nx, ny, nz, ACTOR_HIT_COLOR, rail ? 14 : w === 'shotgun' ? 3 : 7, 4.5, 0.3, 1.2);
  }

  private onProjectileHit(e: Extract<GameEvent, { type: 'projectileHit' }>): void {
    const nl = e.normal[0] * e.normal[0] + e.normal[1] * e.normal[1] + e.normal[2] * e.normal[2];
    const nx = nl > 0.25 ? e.normal[0] : 0, ny = nl > 0.25 ? e.normal[1] : 1, nz = nl > 0.25 ? e.normal[2] : 0;
    if (e.weapon === 'rocket') this.explosion(e.pos[0], e.pos[1], e.pos[2], nx, ny, nz, e.radius > 0 ? e.radius : WEAPONS.rocket.splashRadius);
    else if (e.weapon === 'plasma') this.plasmaBurst(e.pos[0], e.pos[1], e.pos[2], nx, ny, nz);
    else this.surfaceHit(e.pos[0], e.pos[1], e.pos[2], nx, ny, nz, 'metal', e.weapon);
  }

  /** Rocket explosion: white-hot flash, noise-flipbook fireball lobes, ground shock ring, sparks, embers and smoke. */
  private explosion(x: number, y: number, z: number, nx: number, ny: number, nz: number, radius: number): void {
    const P = this.particles;
    const dn = this.density;
    // billboards are depth-clipped by the surface they sit on: lift the fireball along the normal (more on floors)
    const lift = 0.15 + radius * (ny > 0.6 ? 0.42 : 0.3);
    const px = x + nx * lift, py = y + ny * lift, pz = z + nz * lift;
    // fireball cores and smoke may recycle live particles when a pool is full (trails yield first, see ProjectileViews)
    P.emitAdditive(px, py, pz, 0, 0, 0, 0.09, radius * 0.4, radius * 1.0, 1, 0.9, 0.6, 1, 0, 0, true, T_GLOW);
    P.emitAdditive(px, py, pz, nx * 0.6, ny * 0.6 + 0.4, nz * 0.6, 0.6, radius * 0.7, radius * 1.75, 1, 0.62, 0.22, 1, 0, 1.5, true, T_FIRE, 0, (fxRand() - 0.5) * 1.5, FIRE_FRAMES);
    const lobes = dn < 1 ? 2 : 3;
    for (let i = 0; i < lobes; i++) {
      const a = fxRand() * Math.PI * 2, d = radius * (0.2 + fxRand() * 0.3);
      P.emitAdditive(
        px + Math.cos(a) * d, py + fxRand() * radius * 0.25, pz + Math.sin(a) * d,
        Math.cos(a) * 1.2 + nx * 2, 0.6 + fxRand() * 1.0 + ny * 2, Math.sin(a) * 1.2 + nz * 2,
        0.42 + fxRand() * 0.2, radius * 0.32, radius * (1.0 + fxRand() * 0.45), 1, 0.55, 0.2, 0.95, 0, 2, true, T_FIRE, 0, (fxRand() - 0.5) * 3, FIRE_FRAMES,
      );
    }
    this.sparks(x, y, z, nx, ny, nz, 0xffb050, 18, 10, 0.6, 0.9);
    const embers = Math.round(8 * dn);
    for (let i = 0; i < embers; i++) {
      P.emitAdditive(
        px, py, pz, (nx + (fxRand() - 0.5) * 1.6) * 4, (ny + fxRand() * 1.2) * 4 + 2, (nz + (fxRand() - 0.5) * 1.6) * 4,
        0.8 + fxRand() * 0.5, 0.05, 0.015, 1, 0.5, 0.15, 1, 7, 0.7, false, T_DOT,
      );
    }
    const puffs = Math.round(6 * dn);
    for (let i = 0; i < puffs; i++) {
      const g = 0.22 + fxRand() * 0.1;
      P.emitAlpha(
        px + (fxRand() - 0.5) * radius * 0.6, py + (fxRand() - 0.2) * radius * 0.4, pz + (fxRand() - 0.5) * radius * 0.6,
        (fxRand() - 0.5) * 1.4 + nx, 0.8 + fxRand() * 0.9 + ny, (fxRand() - 0.5) * 1.4 + nz,
        1.1 + fxRand() * 0.4, radius * 0.3, radius * 1.0, g, g, g, 0.6, 0, 1.3, true, T_SMOKE, (fxRand() - 0.5) * 1.2,
      );
    }
    // flash sprites: surface-bound shock wave + scorch glow, plus a camera-facing hot core
    // (T5.4: capped at 2 x blast radius across and faded by view angle; before: 10 m ring / 7.7 m scorch at grazing angles)
    this.addImpact(x, y, z, nx, ny, nz, T_WAVE, 0xffa860, radius * 0.5, radius * 2.0, 0.32, false, true);
    this.addImpact(x, y, z, nx, ny, nz, T_GLOW, 0xff8030, radius * 1.0, radius * 1.9, 0.3, false, true);
    this.addImpact(px, py, pz, 0, 0, 0, T_STAR, 0xffe0b0, radius * 0.9, radius * 1.7, 0.14, true);
    this.pulse(px, py + 0.4, pz, 1, 0.62, 0.28, LIGHT_EXPLOSION, 0.3);
  }

  private plasmaBurst(x: number, y: number, z: number, nx: number, ny: number, nz: number): void {
    const P = this.particles;
    hexRgb(WEAPONS.plasma.color, this.rgb);
    const { r, g, b } = this.rgb;
    P.emitAdditive(x + nx * 0.06, y + ny * 0.06, z + nz * 0.06, 0, 0, 0, 0.2, 0.25, 0.9, r, g, b, 0.9, 0, 0, false, T_GLOW);
    P.emitAdditive(x + nx * 0.1, y + ny * 0.1, z + nz * 0.1, 0, 0, 0, 0.16, 0.3, 0.7, 1, 0.95, 1, 0.9, 0, 0, false, T_STAR);
    this.sparks(x, y, z, nx, ny, nz, WEAPONS.plasma.color, 11, 5, 0.38, 1.1);
    const drops = Math.round(4 * this.density);
    for (let i = 0; i < drops; i++) {
      P.emitAdditive(x, y, z, (nx + (fxRand() - 0.5)) * 1.8, (ny + (fxRand() - 0.5)) * 1.8, (nz + (fxRand() - 0.5)) * 1.8, 0.5, 0.09, 0.02, r, g, b, 0.9, 1.5, 1.2, false, T_DOT);
    }
    this.addImpact(x, y, z, nx, ny, nz, T_WAVE, WEAPONS.plasma.color, 0.2, 1.3, 0.28, false);
    this.addImpact(x, y, z, nx, ny, nz, T_GLOW, WEAPONS.plasma.color, 0.6, 1.2, 0.2, false);
    this.pulse(x + nx * 0.4, y + ny * 0.4, z + nz * 0.4, r, g, b, 22, 0.2);
  }

  private onKill(e: Extract<GameEvent, { type: 'kill' }>): void {
    const a = this.world?.actors[e.victim];
    if (!a || a.id !== e.victim) return;
    this.deathBurst(a.pos.x, a.pos.y + 1.0, a.pos.z, a.color);
  }

  /**
   * Bot / actor death: colour-coded flash, shock ring, tumbling shards, streak sparks and a soft smoke puff.
   * (x, y, z) is the burst centre (chest height); `hex` the actor identity colour. Public so integration can reuse it.
   */
  deathBurst(x: number, y: number, z: number, hex: number): void {
    hexRgb(hex, this.rgb);
    const r = 0.45 + this.rgb.r * 0.55, g = 0.45 + this.rgb.g * 0.55, b = 0.45 + this.rgb.b * 0.55; // lifted towards white
    const P = this.particles;
    P.emitAdditive(x, y, z, 0, 0, 0, 0.22, 0.4, 1.7, this.rgb.r, this.rgb.g, this.rgb.b, 0.85, 0, 0, true, T_GLOW);
    P.emitAdditive(x, y, z, 0, 0, 0, 0.14, 0.6, 1.8, 1, 1, 1, 0.9, 0, 0, true, T_STAR);
    P.emitAdditive(x, y - 0.5, z, 0, 0.2, 0, 0.4, 0.4, 3.0, r, g, b, 0.7, 0, 0, true, T_WAVE);
    const shards = Math.round(12 * this.density);
    for (let i = 0; i < shards; i++) {
      P.emitAdditive(
        x, y, z, (fxRand() - 0.5) * 7, 1.5 + fxRand() * 5, (fxRand() - 0.5) * 7,
        0.7 + fxRand() * 0.4, 0.13, 0.04, r, g, b, 1, 11, 0.5, false, T_SHARD, 0, (fxRand() - 0.5) * 18,
      );
    }
    const sparks = Math.round(14 * this.density);
    for (let i = 0; i < sparks; i++) {
      P.emitAdditive(
        x, y, z, (fxRand() - 0.5) * 9, 1 + fxRand() * 6, (fxRand() - 0.5) * 9,
        0.5 + fxRand() * 0.4, 0.03, 0.012, 1, 0.9, 0.7, 1, 9, 0.6, false, T_STREAK, 0.03,
      );
    }
    P.emitAlpha(x, y - 0.2, z, 0, 0.6, 0, 1.0, 0.3, 1.1, 0.2, 0.2, 0.22, 0.4, 0, 1.2, false, T_SMOKE, 0.5);
    this.pulse(x, y + 0.2, z, this.rgb.r, this.rgb.g, this.rgb.b, LIGHT_DEATH, 0.3);
  }

  private addImpact(
    x: number, y: number, z: number, nx: number, ny: number, nz: number,
    tile: number, color: number, size0: number, size1: number, life: number, billboard: boolean, graze = false,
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
    hexRgb(color, this.rgb); // sprites bypass colour management: display-space components
    im.r = this.rgb.r; im.g = this.rgb.g; im.b = this.rgb.b;
    im.size0 = size0; im.size1 = size1;
    im.life = life;
    im.age = 0;
    im.tile = tile;
    im.billboard = billboard;
    im.graze = graze;
  }

  // ---- frame ----------------------------------------------------------------------------------------------------

  /** Per render frame, before update(): interpolated views + remembers the local player (muzzle override). */
  sync(world: World, alpha: number): void {
    this.world = world;
    const pl = world.player();
    this.playerId = pl !== null && pl.kind === 'player' ? pl.id : -1;
    this.projectiles.sync(world, alpha);
    this.pickups.sync(world, alpha);
    this.jumpPads.sync(world, alpha);
  }

  update(dt: number): void {
    this.beams.update(dt);
    this.projectiles.update(dt);
    this.pickups.update(dt);
    this.jumpPads.update(dt);
    this.particles.update(dt);
    const glow = this.glow;
    glow.begin();
    this.discs.begin(dt);
    this.muzzleFlash.update(dt, this.playerMuzzle, glow);
    this.projectiles.writeGlow(glow, this.camera);
    this.pickups.write(glow, this.discs);
    this.jumpPads.write(this.discs, glow);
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
      const t = im.age / im.life;
      const f = 1 - t;
      let sc = im.size0 + (im.size1 - im.size0) * Math.sqrt(t); // fast out, slow settle
      this.p.set(im.x, im.y, im.z);
      let k = f * f * (im.tile === T_WAVE || im.tile === T_RING ? 1.2 : 1.6);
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
      this.m.compose(this.p, im.billboard ? cq : im.q, this.s);
      glow.add(this.m, im.r * k, im.g * k, im.b * k, im.tile);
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
      this.flash(a.x, a.y, a.z, fx, 0, fz, w, 1);
      at(14, (i - 2) * 0.8, 0.2, b);
      this.tracer(a.x, a.y, a.z, b.x, b.y, b.z, w);
      if (w === 'rail') this.railSparkles(a.x, a.y, a.z, b.x, b.y, b.z);
    });
    // surface impacts
    const sc: SurfaceKind[] = ['metal', 'grate', 'concrete', 'energy'];
    sc.forEach((k, i) => {
      at(8, (i - 1.5) * 0.7, -0.2, a);
      this.surfaceHit(a.x, a.y, a.z, -fx, 0, -fz, k, 'pulse');
    });
    at(8, 3, -0.2, a);
    this.actorHit(a.x, a.y, a.z, -fx, 0, -fz, 'pulse');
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
    this.particles.clear();
    this.projectiles.clear();
    this.jumpPads.clear();
    this.glow.clear();
    this.discs.clear();
    this.impactCount = 0;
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
    this.projectiles.dispose();
    this.pickups.dispose();
    this.jumpPads.dispose();
    this.glow.dispose();
    this.discs.dispose();
    this.particles.dispose();
  }
}
