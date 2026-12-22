// Muzzle flashes (ARCHITECTURE §9.1, package 8): one short, individual discharge per weapon, built from quads placed in the
// frame of the real muzzle, so barrels, prongs and rails light up where they are. Drawn through the shared GlowSprites mesh
// (no draw call of their own).
//
//   pulse    cyan impulse: hair-thin white edge inside a cyan lance, one crisp ring at the muzzle            50 ms
//   shotgun  two orange jets, one per barrel, the second 26 ms after the first                               85 ms
//   plasma   violet arcs jumping between the three emitter prongs, small charge in the middle                75 ms
//   rocket   directed hot launch jet and a thin pressure ring; leaves the rocket itself visible             100 ms
//   rail     needle of light, gone after 45 ms, then two faint discharges crawling back along the rails     150 ms
import { Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import type { WeaponId } from '../../core/types';
import { axialFade, composeAxial } from './axial';
import type { GlowSprites } from './GlowSprites';
import { T_ARC, T_BURST, T_GLOW, T_JET, T_RING, T_SMOKE, T_STAR, T_STREAK, T_WAVE } from './FxAtlas';
import { fxRand, hexRgb } from './Particles';

export const FLASH_CAPACITY = 8;
/** Seconds each flash lives. */
export const FLASH_LIFE: Readonly<Record<WeaponId, number>> = { pulse: 0.05, shotgun: 0.085, plasma: 0.075, rocket: 0.1, rail: 0.15 };
/** Quads of the standard (pulse) flash; the first is the core exactly at the muzzle, the second its camera-facing halo. */
export const SPRITES_PER_FLASH = 5;
/** Half the distance between the Breacher's barrels and the Ion's prong tips relative to the muzzle (weaponModels, metres). */
const BARREL_X = 0.029;
const PRONGS: readonly (readonly [number, number])[] = [[0, 0.052], [-0.05, -0.032], [0.05, -0.032]];
const RAIL_X = 0.026;

/**
 * Current muzzle of an actor's weapon in world space; false when it is not drawn. `frame` receives the muzzle's world matrix:
 * X right, Y up, -Z along the bore, uniform scale of the drawn weapon (0.45 on desktop, 1 in VR and for bots).
 */
export type MuzzleSource = (out: Vector3, frame?: Matrix4) => boolean;
export type ActorMuzzleSource = (actor: number, out: Vector3, frame?: Matrix4) => boolean;

interface Flash {
  x: number; y: number; z: number;
  readonly frame: Matrix4;
  /** fire direction: jets follow the shot even while recoil lifts the drawn weapon */
  dx: number; dy: number; dz: number;
  size: number;
  r: number; g: number; b: number;
  roll: number;
  age: number;
  weapon: WeaponId;
  /** The local player's own flash: follows the viewmodel muzzle every frame instead of staying world-fixed. */
  own: boolean;
  /** Actor whose drawn weapon the flash follows (-1: world-fixed). */
  actor: number;
}

const Z_AXIS = new Vector3(0, 0, 1);

export class MuzzleFlash {
  private readonly flashes: Flash[] = [];
  private count = 0;
  /** High-water mark of live flashes. */
  peak = 0;
  private overwrite = 0;
  private readonly m = new Matrix4();
  private readonly p = new Vector3();
  private readonly s = new Vector3();
  private readonly d = new Vector3();
  private readonly eye = new Vector3();
  private readonly qa = new Quaternion();
  private readonly qRoll = new Quaternion();
  private readonly cq = new Quaternion();
  private readonly rgb = { r: 1, g: 1, b: 1 };
  private readonly ownPos = new Vector3();
  private readonly ownFrame = new Matrix4();
  // flash being drawn
  private glow!: GlowSprites;
  private f!: Flash;

  constructor(private readonly camera: Object3D, private readonly snow = false) {
    for (let i = 0; i < FLASH_CAPACITY; i++) {
      this.flashes.push({ x: 0, y: 0, z: 0, frame: new Matrix4(), dx: 0, dy: 0, dz: -1, size: 1, r: 1, g: 1, b: 1, roll: 0, age: 0, weapon: 'pulse', own: false, actor: -1 });
    }
  }

  get activeCount(): number { return this.count; }

  /**
   * (x,y,z): muzzle position, (dx,dy,dz): unit fire direction, `size`: scale of the drawn weapon (1 = life size).
   * `own`: the local player's flash; `update` then re-reads its pose from `ownMuzzle` every frame so it stays on the gun
   * while the player moves / turns (a world-fixed flash trails ~25 cm behind at 5 m/s). `actor`: same for a bot's weapon.
   */
  spawn(
    x: number, y: number, z: number, dx: number, dy: number, dz: number, color: number, size: number, own = false,
    weapon: WeaponId = 'pulse', actor = -1,
  ): void {
    let f: Flash;
    if (this.count < FLASH_CAPACITY) {
      f = this.flashes[this.count++]!;
      if (this.count > this.peak) this.peak = this.count;
    } else {
      f = this.flashes[this.overwrite]!;
      this.overwrite = (this.overwrite + 1) % FLASH_CAPACITY;
    }
    f.x = x; f.y = y; f.z = z;
    f.dx = dx; f.dy = dy; f.dz = dz;
    // frame from the fire direction: -Z along the shot, X horizontal
    const h = Math.sqrt(dx * dx + dz * dz);
    const rx = h > 1e-4 ? -dz / h : 1, rz = h > 1e-4 ? dx / h : 0;
    const ux = -rz * dy, uy = rz * dx - rx * dz, uz = rx * dy;
    f.frame.set(rx, ux, -dx, 0, 0, uy, -dy, 0, rz, uz, -dz, 0, 0, 0, 0, 1);
    f.size = size;
    f.roll = fxRand() * Math.PI * 2;
    hexRgb(color, this.rgb);
    f.r = this.rgb.r; f.g = this.rgb.g; f.b = this.rgb.b;
    f.age = 0;
    f.own = own;
    f.weapon = weapon;
    f.actor = actor;
  }

  /**
   * Ages flashes and writes their sprites into `glow` (between glow.begin() / glow.end()).
   * `ownMuzzle` / `actorMuzzle` write the current drawn muzzle (world) and return false when unavailable.
   */
  update(dt: number, ownMuzzle: MuzzleSource | null, glow: GlowSprites, actorMuzzle: ActorMuzzleSource | null = null): void {
    if (this.count === 0) return;
    // World-space billboard orientation: the camera sits inside the rig (root yaw -> offset -> camera), so its local
    // quaternion is not its world rotation (wrong whenever rigYaw != 0, on desktop and in XR).
    this.camera.getWorldQuaternion(this.cq);
    this.camera.getWorldPosition(this.eye);
    this.glow = glow;
    let i = 0;
    while (i < this.count) {
      const f = this.flashes[i]!;
      f.age += dt;
      if (f.age >= FLASH_LIFE[f.weapon]) {
        const last = --this.count;
        if (i !== last) { this.flashes[i] = this.flashes[last]!; this.flashes[last] = f; }
        continue;
      }
      if (f.own ? ownMuzzle !== null : f.actor >= 0 && actorMuzzle !== null) {
        this.ownFrame.identity();
        const ok = f.own ? ownMuzzle!(this.ownPos, this.ownFrame) : actorMuzzle!(f.actor, this.ownPos, this.ownFrame);
        if (ok) {
          f.x = this.ownPos.x; f.y = this.ownPos.y; f.z = this.ownPos.z;
          const e = this.ownFrame.elements;
          const sc = Math.sqrt(e[0]! * e[0]! + e[1]! * e[1]! + e[2]! * e[2]!);
          if (e[12] !== 0 || e[13] !== 0 || e[14] !== 0) { // a source may only provide the position
            f.frame.copy(this.ownFrame);
            for (let k = 0; k < 12; k++) f.frame.elements[k]! /= sc;
          }
        }
      }
      this.f = f;
      if (this.snow) this.puff(f.age);
      else switch (f.weapon) {
        case 'pulse': this.pulse(f.age); break;
        case 'shotgun': this.shotgun(f.age); break;
        case 'plasma': this.plasma(f.age); break;
        case 'rocket': this.rocket(f.age); break;
        case 'rail': this.rail(f.age); break;
      }
      i++;
    }
  }

  // ---- recipes: positions and sizes in weapon metres, x right, y up, z forward along the bore ------------------------

  /** Christmas mode, all weapons: a little cloud of powder snow blown out of the barrel. */
  private puff(age: number): void {
    const { r, g, b, weapon, roll } = this.f;
    const t = age / FLASH_LIFE[weapon], k = (1 - t) * (1 - t), o = Math.sqrt(t);
    const big = weapon === 'rocket' || weapon === 'shotgun' ? 1.4 : 1;
    this.bill(0, 0, 0.03 + 0.12 * o, (0.16 + 0.16 * o) * big, T_SMOKE, r, g, b, k, roll);
    this.bill(0, 0, 0.02, 0.18 * big, T_GLOW, r, g, b, k * 0.4);
    this.disc(0, 0, 0.012, (0.05 + 0.08 * o) * big, T_RING, r, g, b, k * 0.4);
  }

  private pulse(age: number): void {
    const { r, g, b } = this.f;
    const t = age / FLASH_LIFE.pulse, k = (1 - t) * (1 - t) * 1.5;
    this.bill(0, 0, 0, 0.2 * (0.8 + 0.4 * t), T_STAR, 0.5 + r * 0.5, 0.5 + g * 0.5, 0.5 + b * 0.5, k, this.f.roll);
    this.bill(0, 0, 0, 0.26, T_GLOW, r, g, b, k * 0.8);
    this.axis(0, 0, -0.01, 0.34 + 0.1 * t, 0.06, T_STREAK, r, g, b, k);
    this.axis(0, 0, 0, 0.3 + 0.16 * t, 0.013, T_STREAK, 0.85, 1, 1, k * 1.2);
    this.disc(0, 0, 0.012, 0.05 + 0.06 * Math.sqrt(t), T_RING, r, g, b, k * 0.6);
  }

  private shotgun(age: number): void {
    const { r, g, b, roll } = this.f;
    const first = roll > Math.PI ? 1 : -1;
    for (let n = 0; n < 2; n++) {
      const t = (age - n * 0.026) / 0.059;
      if (t < 0 || t >= 1) continue;
      const x = BARREL_X * (n === 0 ? first : -first);
      const k = (1 - t) * (1 - t) * 1.45;
      this.axis(x, 0, -0.02, 0.26 + 0.2 * Math.sqrt(t), 0.13 + 0.04 * t, T_JET, r, g * 0.92, b * 0.8, k);
      this.bill(x, 0, 0.015, 0.1, T_GLOW, 1, 0.86, 0.6, k);
      this.bill(x, 0, 0.03, 0.22 + 0.1 * t, T_BURST, r, g * 0.9, b * 0.7, k, roll + n);
    }
    const t = age / FLASH_LIFE.shotgun;
    this.bill(0, 0, 0.03, 0.42, T_GLOW, r, g * 0.8, b * 0.6, 0.5 * (1 - t));
  }

  private plasma(age: number): void {
    const { r, g, b } = this.f;
    const t = age / FLASH_LIFE.plasma, k = 1 - t;
    // the arcs re-strike with a new shape every frame while the charge collapses into the middle
    for (let n = 0; n < 3; n++) {
      const a = PRONGS[n]!, c = PRONGS[(n + 1) % 3]!;
      const flip = fxRand() < 0.5 ? -1 : 1;
      this.span(a[0], a[1], 0.004, c[0], c[1], 0.004, 0.055 * flip, T_ARC, 0.35 + r * 0.65, 0.3 + g * 0.7, 1, k * (0.75 + 0.6 * fxRand()));
      this.bill(a[0], a[1], 0.004, 0.036, T_GLOW, 0.9, 0.75, 1, k * 1.2);
    }
    this.bill(0, 0, 0.02, 0.1 * (1 - 0.4 * t), T_GLOW, 0.6 + r * 0.4, 0.5 + g * 0.5, 1, k * 1.1);
    this.bill(0, 0, 0.02, 0.24, T_GLOW, r, g, b, k * 0.4);
    this.axis(0, 0, 0.01, 0.2, 0.05, T_JET, r, g, b, k * 0.8);
  }

  private rocket(age: number): void {
    const { r, g, b } = this.f;
    const t = age / FLASH_LIFE.rocket, k = (1 - t) * (1 - t) * 1.4;
    this.axis(0, 0, -0.03, 0.3 + 0.18 * Math.sqrt(t), 0.17 + 0.05 * t, T_JET, 1, 0.55 + g * 0.2, 0.2, k * 0.9);
    this.bill(0, 0, 0.05, 0.36 * (1 - 0.3 * t), T_BURST, 1, 0.62, 0.26, k, this.f.roll);
    this.bill(0, 0, 0.03, 0.44 * (1 - 0.25 * t), T_GLOW, 1, 0.66, 0.3, k * 0.9);
    this.disc(0, 0, 0.015, 0.16 + 0.16 * Math.sqrt(t), T_WAVE, r, g * 1.2, b, k * 0.28);
  }

  private rail(age: number): void {
    const { r, g, b } = this.f;
    const t = age / 0.045;
    if (t < 1) {
      const k = (1 - t) * 1.4;
      this.axis(0, 0, 0, 0.62, 0.014, T_STREAK, 0.9, 1, 0.92, k);
      this.axis(0, 0, -0.02, 0.5, 0.07, T_STREAK, r, g, b, k * 0.8);
      this.bill(0, 0, 0, 0.17, T_GLOW, r, g, b, k * 0.8);
      this.bill(0, 0, 0, 0.17, T_STAR, 0.6 + r * 0.4, 1, 0.6 + b * 0.4, k);
      this.disc(0, 0, 0.01, 0.05 + 0.05 * t, T_RING, r, g, b, k * 0.5);
    }
    // residual charge running back down the open rails
    const u = age / FLASH_LIFE.rail, k = (1 - u) * (1 - u) * 0.7;
    for (let s = -1; s <= 1; s += 2) {
      const z = -0.02 - 0.34 * u;
      this.span(s * RAIL_X, 0.012, z, s * RAIL_X, 0.012, z - 0.2, 0.045 * (fxRand() < 0.5 ? -1 : 1), T_ARC, r, g, b, k);
    }
  }

  // ---- quad helpers ----------------------------------------------------------------------------------------------------

  /** weapon-local (x right, y up, z forward) -> world, into `out` */
  private local(x: number, y: number, z: number, out: Vector3): Vector3 {
    const f = this.f, e = f.frame.elements, s = f.size;
    return out.set(
      f.x + (e[0]! * x + e[4]! * y - e[8]! * z) * s,
      f.y + (e[1]! * x + e[5]! * y - e[9]! * z) * s,
      f.z + (e[2]! * x + e[6]! * y - e[10]! * z) * s,
    );
  }

  /** camera-facing quad */
  private bill(x: number, y: number, z: number, size: number, tile: number, r: number, g: number, b: number, k: number, roll = 0): void {
    const s = size * this.f.size;
    this.local(x, y, z, this.p);
    this.qa.copy(this.cq);
    if (roll !== 0) this.qa.multiply(this.qRoll.setFromAxisAngle(Z_AXIS, roll));
    this.m.compose(this.p, this.qa, this.s.set(s, s, 1));
    this.glow.add(this.m, r * k, g * k, b * k, tile);
  }

  /** quad along the shot, starting at (x, y, z), turned about its long axis towards the eye */
  private axis(x: number, y: number, z: number, len: number, width: number, tile: number, r: number, g: number, b: number, k: number): void {
    const f = this.f, s = f.size;
    this.local(x, y, z, this.p);
    const kk = k * axialFade(composeAxial(this.m, this.p.x, this.p.y, this.p.z, f.dx, f.dy, f.dz, len * s, width * s, this.eye));
    this.glow.add(this.m, r * kk, g * kk, b * kk, tile);
  }

  /** quad between two weapon-local points (arcs); a negative width mirrors the tile */
  private span(ax: number, ay: number, az: number, bx: number, by: number, bz: number, width: number, tile: number, r: number, g: number, b: number, k: number): void {
    this.local(ax, ay, az, this.p);
    this.local(bx, by, bz, this.d).sub(this.p);
    const len = this.d.length();
    if (len < 1e-6) return;
    this.d.multiplyScalar(1 / len);
    composeAxial(this.m, this.p.x, this.p.y, this.p.z, this.d.x, this.d.y, this.d.z, len, width * this.f.size, this.eye);
    this.glow.add(this.m, r * k, g * k, b * k, tile);
  }

  /** quad across the bore (rings) */
  private disc(x: number, y: number, z: number, size: number, tile: number, r: number, g: number, b: number, k: number): void {
    const s = size * this.f.size;
    this.local(x, y, z, this.p);
    this.m.copy(this.f.frame);
    const e = this.m.elements;
    for (let i = 0; i < 8; i++) e[i]! *= s;
    e[12] = this.p.x; e[13] = this.p.y; e[14] = this.p.z;
    this.glow.add(this.m, r * k, g * k, b * k, tile);
  }

  clear(): void {
    this.count = 0;
  }
}
