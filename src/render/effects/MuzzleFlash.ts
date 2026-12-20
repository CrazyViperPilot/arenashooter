// Muzzle flashes (ARCHITECTURE §9.1): per flash a spiky burst sprite + soft glow (camera-facing) and two crossed
// streak quads along the fire direction, weapon coloured with a white-hot core, ~60 ms, random roll/scale. They draw
// through the shared GlowSprites mesh (no draw call of their own, 4 sprites per flash).
import { Color, Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import type { GlowSprites } from './GlowSprites';
import { T_BURST, T_GLOW, T_STREAK } from './FxAtlas';
import { fxRand } from './Particles';

export const FLASH_CAPACITY = 8;
export const FLASH_LIFE = 0.06;
export const SPRITES_PER_FLASH = 4;

interface Flash {
  x: number; y: number; z: number;
  readonly q: Quaternion; // orientation of the crossed quads (local X along fire dir)
  size: number;
  r: number; g: number; b: number;
  roll: number;
  age: number;
  /** The local player's own flash: follows the viewmodel muzzle every frame instead of staying world-fixed. */
  own: boolean;
}

const X_AXIS = new Vector3(1, 0, 0);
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
  private readonly qa = new Quaternion();
  private readonly qb = new Quaternion();
  private readonly qRoll = new Quaternion();
  private readonly c = new Color();
  private readonly cq = new Quaternion();
  private readonly ownPos = new Vector3();
  private static readonly ROLL90 = new Quaternion().setFromAxisAngle(X_AXIS, Math.PI / 2);

  constructor(private readonly camera: Object3D) {
    for (let i = 0; i < FLASH_CAPACITY; i++) {
      this.flashes.push({ x: 0, y: 0, z: 0, q: new Quaternion(), size: 0.2, r: 1, g: 1, b: 1, roll: 0, age: 0, own: false });
    }
  }

  get activeCount(): number { return this.count; }

  /**
   * (x,y,z): muzzle position, (dx,dy,dz): unit fire direction, size in metres (length of the cross quads).
   * `own`: the local player's flash; `update` then re-reads its position from `ownMuzzle` every frame so it stays on
   * the gun while the player moves / turns (a world-fixed flash trails ~25 cm behind at 5 m/s).
   */
  spawn(x: number, y: number, z: number, dx: number, dy: number, dz: number, color: number, size: number, own = false): void {
    let f: Flash;
    if (this.count < FLASH_CAPACITY) {
      f = this.flashes[this.count++]!;
      if (this.count > this.peak) this.peak = this.count;
    }
    else {
      f = this.flashes[this.overwrite]!;
      this.overwrite = (this.overwrite + 1) % FLASH_CAPACITY;
    }
    f.x = x; f.y = y; f.z = z;
    this.d.set(dx, dy, dz);
    f.q.setFromUnitVectors(X_AXIS, this.d);
    this.qRoll.setFromAxisAngle(X_AXIS, fxRand() * Math.PI);
    f.q.multiply(this.qRoll);
    f.size = size * (0.8 + 0.4 * fxRand());
    f.roll = fxRand() * Math.PI * 2;
    this.c.setHex(color);
    f.r = this.c.r; f.g = this.c.g; f.b = this.c.b;
    f.age = 0;
    f.own = own;
  }

  /**
   * Ages flashes and writes their sprites into `glow` (between glow.begin() / glow.end()).
   * `ownMuzzle` writes the player's current visual muzzle (world) and returns false when unavailable.
   */
  update(dt: number, ownMuzzle: ((out: Vector3) => boolean) | null, glow: GlowSprites): void {
    // World-space billboard orientation: the camera sits inside the rig (root yaw -> offset -> camera), so its local
    // quaternion is not its world rotation (wrong whenever rigYaw != 0, on desktop and in XR).
    const cq = this.camera.getWorldQuaternion(this.cq);
    let ownValid = false;
    let ownChecked = false;
    let i = 0;
    while (i < this.count) {
      const f = this.flashes[i]!;
      f.age += dt;
      if (f.age >= FLASH_LIFE) {
        const last = --this.count;
        if (i !== last) { this.flashes[i] = this.flashes[last]!; this.flashes[last] = f; }
        continue;
      }
      const k = 1 - f.age / FLASH_LIFE;
      const grow = 0.75 + 0.5 * (1 - k);
      if (f.own && ownMuzzle !== null) {
        if (!ownChecked) { ownChecked = true; ownValid = ownMuzzle(this.ownPos); }
        if (ownValid) { f.x = this.ownPos.x; f.y = this.ownPos.y; f.z = this.ownPos.z; }
      }
      this.p.set(f.x, f.y, f.z);
      // billboard burst (rolled about the view axis) with a white-hot core mixed into the weapon colour
      this.qRoll.setFromAxisAngle(Z_AXIS, f.roll);
      this.qa.copy(cq).multiply(this.qRoll);
      const burst = f.size * 1.5 * grow;
      this.s.set(burst, burst, 1);
      this.m.compose(this.p, this.qa, this.s);
      glow.add(this.m, (f.r * 0.6 + 0.4) * k, (f.g * 0.6 + 0.4) * k, (f.b * 0.6 + 0.4) * k, T_BURST);
      // soft halo
      const halo = f.size * 2.4;
      this.s.set(halo, halo, 1);
      this.m.compose(this.p, cq, this.s);
      glow.add(this.m, f.r * 0.55 * k, f.g * 0.55 * k, f.b * 0.55 * k, T_GLOW);
      // crossed streak quads: long along local X, pushed forward so the flame leaves the barrel
      const len = f.size * 2.6 * grow;
      this.s.set(len, f.size * 0.75, 1);
      this.d.set(len * 0.38, 0, 0).applyQuaternion(f.q);
      this.p.set(f.x + this.d.x, f.y + this.d.y, f.z + this.d.z);
      this.m.compose(this.p, f.q, this.s);
      glow.add(this.m, f.r * k, f.g * k, f.b * k, T_STREAK);
      this.qb.copy(f.q).multiply(MuzzleFlash.ROLL90);
      this.m.compose(this.p, this.qb, this.s);
      glow.add(this.m, f.r * k, f.g * k, f.b * k, T_STREAK);
      i++;
    }
  }

  clear(): void {
    this.count = 0;
  }
}
