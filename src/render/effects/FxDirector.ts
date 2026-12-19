// FxDirector: GameEvent -> effects (ARCHITECTURE §9.1, §5). Owns every effect system and the projectile, pickup and
// jump pad views, so the session only calls `sync(world, alpha)` + `update(dt)` once per render frame.
// Subscribes to the session bus; tolerates several ticks of events per frame. Pooled, allocation-free in steady state.
//
// Draw calls added: beams 1 + impacts 1 + muzzle 1 + particles 2 + projectiles 2 + pickups 9 + pads 1 = 17.
import {
  AdditiveBlending,
  Color,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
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
import { MuzzleFlash } from './MuzzleFlash';
import { fxRand, hexRgb, Particles } from './Particles';

const IMPACT_CAPACITY = 32;
const IMPACT_LIFE = 0.14;

const STYLE_PULSE: BeamStyle = { color: WEAPONS.pulse.color, width: 0.035, life: 0.5, speed: 160, streakLen: 3, alpha: 1 };
const STYLE_SHOTGUN: BeamStyle = { color: WEAPONS.shotgun.color, width: 0.012, life: 0.04, speed: 0, streakLen: 0, alpha: 0.45 };
const STYLE_RAIL: BeamStyle = { color: WEAPONS.rail.color, width: 0.07, life: 0.7, speed: 0, streakLen: 0, alpha: 1 };
const STYLE_OTHER: BeamStyle = { color: 0xffffff, width: 0.03, life: 0.3, speed: 160, streakLen: 3, alpha: 0.8 };

const SURFACE_COLOR: Readonly<Record<SurfaceKind, number>> = {
  metal: 0xffd9a0,
  grate: 0xffc680,
  concrete: 0xd8d8d8,
  energy: 0x66e8ff,
};
const ACTOR_HIT_COLOR = 0xff5a40;
const FLASH_SIZE: Readonly<Record<WeaponId, number>> = { pulse: 0.16, shotgun: 0.3, plasma: 0.22, rocket: 0.36, rail: 0.3 };
const PLAYER_FLASH_SCALE = 0.7;
const MAX_RAIL_SPARKLES = 60;

interface Impact {
  x: number; y: number; z: number;
  readonly q: Quaternion;
  r: number; g: number; b: number;
  size: number;
  age: number;
}

const Z_AXIS = new Vector3(0, 0, 1);

export class FxDirector {
  readonly particles: Particles;
  readonly beams: Beams;
  readonly muzzleFlash: MuzzleFlash;
  readonly projectiles: ProjectileViews;
  readonly pickups: PickupViews;
  readonly jumpPads: JumpPadViews;
  /**
   * Visual muzzle of the local player's weapon (world space), set by GameSession from `Viewmodel.getMuzzleWorld`.
   * Returns false when unavailable (tracer then starts at the event origin).
   */
  playerMuzzle: ((out: Vector3) => boolean) | null = null;

  private playerId = -1;
  private world: World | null = null;
  private readonly impactMesh: InstancedMesh;
  private readonly impactMat: MeshBasicMaterial;
  private readonly impactGeo: PlaneGeometry;
  private readonly impacts: Impact[] = [];
  private impactCount = 0;
  private impactOverwrite = 0;
  private readonly parent: Object3D;
  private readonly unsub: (() => void)[] = [];
  private readonly muzzle = new Vector3();
  private readonly m = new Matrix4();
  private readonly p = new Vector3();
  private readonly s = new Vector3();
  private readonly n = new Vector3();
  private readonly u = new Vector3();
  private readonly v = new Vector3();
  private readonly c = new Color();
  private readonly rgb = { r: 1, g: 1, b: 1 };

  constructor(parent: Object3D, camera: Object3D, bus: EventBus<GameEvent>) {
    this.parent = parent;
    this.particles = new Particles(parent);
    this.beams = new Beams(parent, camera);
    this.muzzleFlash = new MuzzleFlash(parent, camera, this.particles.glowTexture);
    this.projectiles = new ProjectileViews(parent, this.particles);
    this.pickups = new PickupViews(parent, camera, this.particles, this.particles.glowTexture, bus);
    this.jumpPads = new JumpPadViews(parent, this.particles, bus);

    this.impactGeo = new PlaneGeometry(1, 1);
    this.impactMat = new MeshBasicMaterial({
      map: this.particles.glowTexture,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.impactMesh = new InstancedMesh(this.impactGeo, this.impactMat, IMPACT_CAPACITY);
    this.impactMesh.name = 'fx.impacts';
    this.impactMesh.count = 0;
    this.impactMesh.frustumCulled = false;
    this.impactMesh.renderOrder = 6;
    this.impactMesh.setColorAt(0, this.c.set(0xffffff));
    parent.add(this.impactMesh);
    for (let i = 0; i < IMPACT_CAPACITY; i++) {
      this.impacts.push({ x: 0, y: 0, z: 0, q: new Quaternion(), r: 1, g: 1, b: 1, size: 0.2, age: 0 });
    }
    this.unsub.push(
      bus.on('hitscan', (e) => this.onHitscan(e)),
      bus.on('fire', (e) => this.onFire(e)),
      bus.on('projectileHit', (e) => this.onProjectileHit(e)),
      bus.on('kill', (e) => this.onKill(e)),
    );
  }

  // ---- event handlers -------------------------------------------------------------------------------------------

  private onFire(e: Extract<GameEvent, { type: 'fire' }>): void {
    const own = e.actor === this.playerId && this.playerMuzzle !== null && this.playerMuzzle(this.muzzle);
    if (own) this.flash(this.muzzle.x, this.muzzle.y, this.muzzle.z, e.dir[0], e.dir[1], e.dir[2], e.weapon, PLAYER_FLASH_SCALE, true);
    else {
      // bots: the event origin is the eye; the held weapon sits ~0.5 m ahead and a little lower
      this.flash(e.origin[0] + e.dir[0] * 0.5, e.origin[1] + e.dir[1] * 0.5 - 0.15, e.origin[2] + e.dir[2] * 0.5, e.dir[0], e.dir[1], e.dir[2], e.weapon, 1);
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
    const color = e.hitActor >= 0 ? ACTOR_HIT_COLOR : SURFACE_COLOR[e.surface ?? 'metal'];
    this.spawnImpact(e.to, e.normal, color, e.weapon === 'shotgun' ? 0.12 : e.weapon === 'rail' ? 0.4 : 0.2);
    const nl = e.normal[0] * e.normal[0] + e.normal[1] * e.normal[1] + e.normal[2] * e.normal[2];
    if (nl >= 0.25) {
      const count = e.weapon === 'shotgun' ? 3 : e.weapon === 'rail' ? 12 : 5;
      this.sparks(e.to[0], e.to[1], e.to[2], e.normal[0], e.normal[1], e.normal[2], color, count, 3.5, 0.25);
    }
    if (e.weapon === 'rail') this.railSparkles(fx, fy, fz, e.to[0], e.to[1], e.to[2]);
  }

  private tracer(ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: WeaponId): void {
    const style = w === 'pulse' ? STYLE_PULSE : w === 'shotgun' ? STYLE_SHOTGUN : w === 'rail' ? STYLE_RAIL : STYLE_OTHER;
    this.beams.spawn(ax, ay, az, bx, by, bz, style);
  }

  /** Spiral of sparkles around the rail beam (up to 60). */
  private railSparkles(ax: number, ay: number, az: number, bx: number, by: number, bz: number): void {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 0.5) return;
    this.n.set(dx / len, dy / len, dz / len);
    // any vector not parallel to n -> perpendicular basis (u, v)
    this.u.set(Math.abs(this.n.y) < 0.9 ? 0 : 1, Math.abs(this.n.y) < 0.9 ? 1 : 0, 0).cross(this.n).normalize();
    this.v.copy(this.n).cross(this.u);
    const count = Math.min(MAX_RAIL_SPARKLES, Math.floor(len * 1.5));
    hexRgb(WEAPONS.rail.color, this.rgb);
    for (let i = 0; i < count; i++) {
      const t = (i + fxRand()) / count;
      const ang = t * len * 2.4;
      const r = 0.1;
      const cx = Math.cos(ang) * r, cy = Math.sin(ang) * r;
      this.particles.emitAdditive(
        ax + dx * t + this.u.x * cx + this.v.x * cy,
        ay + dy * t + this.u.y * cx + this.v.y * cy,
        az + dz * t + this.u.z * cx + this.v.z * cy,
        this.u.x * cx * 1.5, this.u.y * cx * 1.5 + 0.2, this.u.z * cx * 1.5,
        0.45 + fxRand() * 0.25, 0.07, 0.01, this.rgb.r, this.rgb.g, this.rgb.b, 0.9, 0, 2,
      );
    }
  }

  private sparks(x: number, y: number, z: number, nx: number, ny: number, nz: number, hex: number, count: number, speed: number, life: number): void {
    hexRgb(hex, this.rgb);
    for (let i = 0; i < count; i++) {
      const rx = fxRand() * 2 - 1, ry = fxRand() * 2 - 1, rz = fxRand() * 2 - 1;
      const sp = speed * (0.4 + fxRand() * 0.8);
      this.particles.emitAdditive(
        x + nx * 0.03, y + ny * 0.03, z + nz * 0.03,
        (nx + rx * 0.8) * sp, (ny + ry * 0.8) * sp, (nz + rz * 0.8) * sp,
        life * (0.6 + fxRand() * 0.8), 0.05, 0.01, this.rgb.r, this.rgb.g, this.rgb.b, 1, 9, 0.8,
      );
    }
  }

  private onProjectileHit(e: Extract<GameEvent, { type: 'projectileHit' }>): void {
    const nl = e.normal[0] * e.normal[0] + e.normal[1] * e.normal[1] + e.normal[2] * e.normal[2];
    const nx = nl > 0.25 ? e.normal[0] : 0, ny = nl > 0.25 ? e.normal[1] : 1, nz = nl > 0.25 ? e.normal[2] : 0;
    if (e.weapon === 'rocket') this.explosion(e.pos[0], e.pos[1], e.pos[2], nx, ny, nz, e.radius > 0 ? e.radius : WEAPONS.rocket.splashRadius);
    else if (e.weapon === 'plasma') this.plasmaBurst(e.pos[0], e.pos[1], e.pos[2], nx, ny, nz);
    else {
      this.spawnImpact(e.pos, [nx, ny, nz], SURFACE_COLOR.metal, 0.2);
      this.sparks(e.pos[0], e.pos[1], e.pos[2], nx, ny, nz, SURFACE_COLOR.metal, 5, 3.5, 0.25);
    }
  }

  private explosion(x: number, y: number, z: number, nx: number, ny: number, nz: number, radius: number): void {
    const px = x + nx * 0.15, py = y + ny * 0.15, pz = z + nz * 0.15;
    const P = this.particles;
    // fireball cores and smoke may recycle live particles when a pool is full (trails yield first, see ProjectileViews)
    P.emitAdditive(px, py, pz, 0, 0, 0, 0.12, radius * 0.5, radius * 1.1, 1, 0.95, 0.8, 1, 0, 0, true);
    P.emitAdditive(px, py, pz, 0, 0, 0, 0.45, radius * 0.45, radius * 2.0, 1, 0.5, 0.15, 0.9, 0, 0, true);
    P.emitAdditive(px, py, pz, 0, 0.3, 0, 0.32, radius * 0.3, radius * 1.4, 1, 0.82, 0.45, 0.9, 0, 0, true);
    this.sparks(x, y, z, nx, ny, nz, 0xffb050, 24, 9, 0.55);
    for (let i = 0; i < 6; i++) {
      const g = 0.3 + fxRand() * 0.12;
      P.emitAlpha(
        px + (fxRand() - 0.5) * radius * 0.6, py + (fxRand() - 0.5) * radius * 0.4, pz + (fxRand() - 0.5) * radius * 0.6,
        (fxRand() - 0.5) * 1.2 + nx, 0.8 + fxRand() * 0.8 + ny, (fxRand() - 0.5) * 1.2 + nz,
        1.0 + fxRand() * 0.3, radius * 0.3, radius * 1.1, g, g, g, 0.5, 0, 1.4, true,
      );
    }
    this.spawnImpact([x, y, z], [nx, ny, nz], 0xffa860, radius * 2.4); // ground ring flash
  }

  private plasmaBurst(x: number, y: number, z: number, nx: number, ny: number, nz: number): void {
    const P = this.particles;
    P.emitAdditive(x + nx * 0.05, y + ny * 0.05, z + nz * 0.05, 0, 0, 0, 0.18, 0.2, 0.7, 0.75, 0.4, 1, 0.9);
    this.sparks(x, y, z, nx, ny, nz, WEAPONS.plasma.color, 10, 4.5, 0.35);
    this.spawnImpact([x, y, z], [nx, ny, nz], WEAPONS.plasma.color, 0.5);
  }

  private onKill(e: Extract<GameEvent, { type: 'kill' }>): void {
    const a = this.world?.actors[e.victim];
    if (!a || a.id !== e.victim) return;
    this.deathBurst(a.pos.x, a.pos.y + 1.0, a.pos.z, a.color);
  }

  private deathBurst(x: number, y: number, z: number, hex: number): void {
    hexRgb(hex, this.rgb);
    const P = this.particles;
    P.emitAdditive(x, y, z, 0, 0, 0, 0.2, 0.3, 1.0, this.rgb.r, this.rgb.g, this.rgb.b, 0.8);
    for (let i = 0; i < 18; i++) {
      P.emitAdditive(
        x, y, z, (fxRand() - 0.5) * 7, 1.5 + fxRand() * 5, (fxRand() - 0.5) * 7,
        0.6 + fxRand() * 0.4, 0.08, 0.01, this.rgb.r, this.rgb.g, this.rgb.b, 1, 9, 0.6,
      );
    }
  }

  private spawnImpact(to: readonly number[], normal: readonly number[], color: number, size: number): void {
    // Rail/other hits that reached max range have a zero normal: skip.
    const nl = normal[0]! * normal[0]! + normal[1]! * normal[1]! + normal[2]! * normal[2]!;
    if (nl < 0.25) return;
    let im: Impact;
    if (this.impactCount < IMPACT_CAPACITY) im = this.impacts[this.impactCount++]!;
    else {
      im = this.impacts[this.impactOverwrite]!;
      this.impactOverwrite = (this.impactOverwrite + 1) % IMPACT_CAPACITY;
    }
    this.n.set(normal[0]!, normal[1]!, normal[2]!).normalize();
    im.x = to[0]! + this.n.x * 0.02;
    im.y = to[1]! + this.n.y * 0.02;
    im.z = to[2]! + this.n.z * 0.02;
    im.q.setFromUnitVectors(Z_AXIS, this.n);
    this.c.setHex(color);
    im.r = this.c.r; im.g = this.c.g; im.b = this.c.b;
    im.size = size;
    im.age = 0;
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
    this.muzzleFlash.update(dt, this.playerMuzzle);
    this.projectiles.update(dt);
    this.pickups.update(dt);
    this.jumpPads.update(dt);
    this.particles.update(dt);
    let i = 0;
    while (i < this.impactCount) {
      const im = this.impacts[i]!;
      im.age += dt;
      if (im.age >= IMPACT_LIFE) {
        const last = --this.impactCount;
        if (i !== last) {
          this.impacts[i] = this.impacts[last]!;
          this.impacts[last] = im;
        }
        continue;
      }
      const f = 1 - im.age / IMPACT_LIFE;
      const sc = im.size * (0.6 + 0.8 * (1 - f));
      this.p.set(im.x, im.y, im.z);
      this.s.set(sc, sc, 1);
      this.m.compose(this.p, im.q, this.s);
      this.impactMesh.setMatrixAt(i, this.m);
      this.c.setRGB(im.r * f, im.g * f, im.b * f);
      this.impactMesh.setColorAt(i, this.c);
      i++;
    }
    this.impactMesh.count = this.impactCount;
    this.impactMesh.instanceMatrix.needsUpdate = true;
    if (this.impactMesh.instanceColor) this.impactMesh.instanceColor.needsUpdate = true;
  }

  /**
   * Debug (`?debug=1`, key F; bound by T2.8): spawns every effect once in a row 4-6 m in front of `origin`
   * along `forward` (any vector; the horizontal part is used). Does not need a running sim.
   */
  debugSpawnAll(origin: Vector3, forward: Vector3): void {
    this.n.set(forward.x, 0, forward.z);
    if (this.n.lengthSq() < 1e-6) this.n.set(0, 0, -1);
    this.n.normalize();
    this.u.set(-this.n.z, 0, this.n.x); // right
    const ox = origin.x, oy = Math.max(origin.y - 0.4, 1.0), oz = origin.z;
    const at = (fwd: number, side: number, up: number, out: Vector3): Vector3 =>
      out.set(ox + this.n.x * fwd + this.u.x * side, oy + up, oz + this.n.z * fwd + this.u.z * side);
    const a = new Vector3(), b = new Vector3(); // debug-only allocations
    const ids: readonly WeaponId[] = ['pulse', 'shotgun', 'plasma', 'rocket', 'rail'];
    // muzzle flashes + tracers, one per weapon
    ids.forEach((w, i) => {
      at(2, (i - 2) * 0.6, 0, a);
      this.flash(a.x, a.y, a.z, this.n.x, 0, this.n.z, w, 1);
      at(14, (i - 2) * 0.8, 0.2, b);
      this.tracer(a.x, a.y, a.z, b.x, b.y, b.z, w);
      if (w === 'rail') this.railSparkles(a.x, a.y, a.z, b.x, b.y, b.z);
    });
    // surface impacts
    const sc: SurfaceKind[] = ['metal', 'grate', 'concrete', 'energy'];
    sc.forEach((k, i) => {
      at(8, (i - 1.5) * 0.7, -0.2, a);
      this.spawnImpact([a.x, a.y, a.z], [-this.n.x, 0, -this.n.z], SURFACE_COLOR[k], 0.2);
      this.sparks(a.x, a.y, a.z, -this.n.x, 0, -this.n.z, SURFACE_COLOR[k], 6, 3.5, 0.25);
    });
    at(8, 3, -0.2, a);
    this.spawnImpact([a.x, a.y, a.z], [-this.n.x, 0, -this.n.z], ACTOR_HIT_COLOR, 0.2);
    this.sparks(a.x, a.y, a.z, -this.n.x, 0, -this.n.z, ACTOR_HIT_COLOR, 6, 3.5, 0.25);
    // rocket explosion + plasma burst + death burst
    at(10, -3, -0.5, a);
    this.explosion(a.x, a.y, a.z, 0, 1, 0, WEAPONS.rocket.splashRadius > 0 ? WEAPONS.rocket.splashRadius : 3);
    at(8, 2, 0.2, a);
    this.plasmaBurst(a.x, a.y, a.z, -this.n.x, 0, -this.n.z);
    at(9, 0, 0, a);
    this.deathBurst(a.x, a.y, a.z, 0xff8a3d);
    // smoke puffs (trail look) and pad stream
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
    this.impactCount = 0;
    this.impactMesh.count = 0;
  }

  dispose(): void {
    for (const u of this.unsub) u();
    this.unsub.length = 0;
    this.beams.dispose();
    this.muzzleFlash.dispose();
    this.projectiles.dispose();
    this.pickups.dispose();
    this.jumpPads.dispose();
    this.particles.dispose();
    this.parent.remove(this.impactMesh);
    this.impactMesh.dispose();
    this.impactGeo.dispose();
    this.impactMat.dispose();
  }
}
