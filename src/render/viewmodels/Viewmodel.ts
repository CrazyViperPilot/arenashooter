// Viewmodel (ARCHITECTURE §6.6): the local player's weapon, attached to the dominant controller ray (XR) or the
// camera (desktop). Shows the actor's current weapon; lower/raise animation follows the actor's weaponPhase;
// recoil kicks on the player's own `fire` events. No per-frame allocations.
import {
  CanvasTexture,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  type Matrix4,
  type Object3D,
  type Vector3,
} from 'three';
import { WEAPON_LOWER_TIME, WEAPON_RAISE_TIME, WEAPONS } from '../../config/weapons';
import type { EventBus } from '../../core/events';
import { clamp, damp } from '../../core/math';
import type { WeaponId } from '../../core/types';
import { WEAPON_ORDER } from '../../core/types';
import type { WeaponPhase } from '../../sim/Actor';
import type { GameEvent } from '../../sim/events';
import type { World } from '../../sim/World';
import { buildViewmodel, WEAPON_DISPLAY, WEAPON_MUZZLE, type ViewmodelModel } from './weaponModels';

// XR: the model's barrel runs exactly along the controller target ray (so tracers/aim agree): rotation is only the
// grip yaw/pitch of the ray (XR_PITCH = 0) and the per-weapon vertical offset puts the muzzle axis ON the ray
// (y = -WEAPON_MUZZLE[id].y), so the aim line never depends on a hand-tuned number. The hand origin sits
// XR_OFFSET[2] = 7 cm behind the ray origin; the pistol grip of every model is raked GRIP_RAKE (~30 degrees,
// weaponModels) to follow the Touch Plus handle, which leans back and down from the forward ray. To adapt to a headset
// change XR_OFFSET z / GRIP_RAKE, never the pitch.
export const XR_OFFSET: readonly [number, number, number] = [0, 0, 0.07];
// M2 review: 0 keeps the binding §6.6 invariant "barrel = gameplay aim ray" (0.1 rad put the barrel 5.7° above the
// true aim line, ~2 m high at 20 m). Tune the grip rake instead.
export const XR_PITCH = 0;
export const DESKTOP_OFFSET: readonly [number, number, number] = [0.17, -0.16, -0.22];
const DESKTOP_SCALE = 0.45;
const DESKTOP_YAW = 0.05; // toes the muzzle slightly toward screen centre
const LOWER_DROP = 0.22; // metres
const LOWER_TILT = 0.7; // radians
const RECOIL_BACK = 0.05; // metres per 1.0 recoil-amount
const RECOIL_RATE = 16; // 1/s decay

export class Viewmodel {
  /** Attach point: add this Group to the controller ray / camera (done by attach*()). */
  readonly root = new Group();
  private readonly models: Record<WeaponId, ViewmodelModel>;
  private shown: WeaponId = 'pulse';
  private playerId = -1;
  private phase: WeaponPhase = 'idle';
  private phaseTime = 0; // seconds since phase began (render clock)
  private lower = 0; // 0 = up, 1 = fully lowered
  private recoilAmt = 0;
  private recoilRad = 0;
  private alive = false;
  private visibleWanted = true;
  private desktop = true;
  private readonly unsub: () => void;
  private fireTime = 1e9; // seconds since the player's last shot (pump / charge animation)
  // ammo plate (CanvasTexture 128x64, redrawn only when the shown numbers change)
  private readonly display: Mesh | null = null;
  private readonly displayCtx: CanvasRenderingContext2D | null = null;
  private readonly displayTex: CanvasTexture | null = null;
  private dispMag = -2;
  private dispReserve = -2;
  private dispReload = false;
  private dispWeapon: WeaponId | null = null;

  constructor(bus: EventBus<GameEvent>) {
    this.root.name = 'viewmodel';
    this.models = {} as Record<WeaponId, ViewmodelModel>;
    for (const id of WEAPON_ORDER) {
      const m = buildViewmodel(id);
      m.root.visible = id === this.shown;
      this.models[id] = m;
      this.root.add(m.root);
    }
    this.unsub = bus.on('fire', (e) => {
      if (e.actor !== this.playerId) return;
      this.recoilAmt = 1;
      this.recoilRad = WEAPONS[e.weapon].recoil;
      this.fireTime = 0;
    });
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        this.displayCtx = ctx;
        this.displayTex = new CanvasTexture(canvas);
        this.displayTex.colorSpace = SRGBColorSpace;
        const mat = new MeshBasicMaterial({ map: this.displayTex, transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false });
        mat.forceSinglePass = true; // T5.1: one draw call and one program instead of back + front passes
        this.display = new Mesh(new PlaneGeometry(0.07, 0.035), mat);
        this.display.name = 'ammoDisplay';
        this.display.frustumCulled = false;
        this.root.add(this.display);
        this.placeDisplay();
      }
    }
    this.applyOffset();
  }

  /** XR: parent to the dominant controller's target-ray space. */
  attachToController(ray: Object3D): void {
    this.desktop = false;
    ray.add(this.root);
    this.applyOffset();
  }

  /** Desktop: parent to the camera. */
  attachToCamera(camera: Object3D): void {
    this.desktop = true;
    camera.add(this.root);
    this.applyOffset();
  }

  /** Remove from the current parent (e.g. when the dominant hand changes before re-attaching). */
  detach(): void {
    this.root.removeFromParent();
  }

  setVisible(v: boolean): void {
    this.visibleWanted = v;
    this.root.visible = v && this.alive;
  }

  private applyOffset(): void {
    const o = this.desktop ? DESKTOP_OFFSET : XR_OFFSET;
    this.root.position.set(o[0], o[1] + this.muzzleDrop(), o[2]);
    this.root.scale.setScalar(this.desktop ? DESKTOP_SCALE : 1);
    this.root.rotation.y = this.desktop ? DESKTOP_YAW : 0;
  }

  /** XR only: lowers the model so its muzzle axis lies exactly on the controller ray. */
  private muzzleDrop(): number {
    return this.desktop ? 0 : -WEAPON_MUZZLE[this.shown][1];
  }

  private placeDisplay(): void {
    if (!this.display) return;
    const d = WEAPON_DISPLAY[this.shown];
    this.display.position.set(d.p[0], d.p[1], d.p[2]);
    this.display.rotation.x = d.rx;
  }

  /** Redraw the ammo plate if (and only if) the numbers / weapon / reload state changed. */
  private syncDisplay(mag: number, reserve: number, reloading: boolean): void {
    const ctx = this.displayCtx;
    if (!ctx || !this.displayTex) return;
    if (mag === this.dispMag && reserve === this.dispReserve && reloading === this.dispReload && this.dispWeapon === this.shown) return;
    this.dispMag = mag;
    this.dispReserve = reserve;
    this.dispReload = reloading;
    this.dispWeapon = this.shown;
    const def = WEAPONS[this.shown];
    const col = '#' + def.color.toString(16).padStart(6, '0');
    ctx.clearRect(0, 0, 128, 64);
    ctx.fillStyle = 'rgba(8,12,18,0.78)';
    ctx.fillRect(0, 0, 128, 64);
    ctx.strokeStyle = col;
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, 125, 61);
    ctx.fillStyle = col;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    if (reloading) {
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText('RELOAD', 64, 32);
    } else if (def.magSize > 0) {
      ctx.font = 'bold 40px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(String(mag), 10, 34);
      ctx.font = 'bold 22px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('/' + reserve, 120, 42);
    } else {
      ctx.font = 'bold 44px sans-serif';
      ctx.fillStyle = reserve > 0 ? col : '#ff5050';
      ctx.fillText(String(reserve), 64, 34);
    }
    this.displayTex.needsUpdate = true;
  }

  /** Per render frame: pick up the local actor's weapon state. */
  sync(world: World, _alpha: number): void {
    const a = world.player();
    if (a === null) {
      this.playerId = -1;
      this.alive = false;
      this.root.visible = false;
      return;
    }
    this.playerId = a.id;
    this.alive = a.alive;
    if (a.weaponPhase !== this.phase) {
      this.phase = a.weaponPhase;
      this.phaseTime = 0;
    }
    if (a.weaponPhase !== 'lowering' && a.weapon !== this.shown) this.show(a.weapon);
    this.root.visible = this.visibleWanted && this.alive;
    const slot = a.weapons[this.shown];
    this.syncDisplay(slot.mag, slot.reserve, a.weaponPhase === 'reloading');
  }

  private show(id: WeaponId): void {
    this.models[this.shown].root.visible = false;
    this.shown = id;
    this.models[id].root.visible = true;
    this.placeDisplay();
  }

  update(dt: number): void {
    this.phaseTime += dt;
    let target = 0;
    if (this.phase === 'lowering') target = clamp(this.phaseTime / WEAPON_LOWER_TIME, 0, 1);
    else if (this.phase === 'raising') target = 1 - clamp(this.phaseTime / WEAPON_RAISE_TIME, 0, 1);
    this.lower = target;
    this.recoilAmt = damp(this.recoilAmt, 0, RECOIL_RATE, dt);
    if (this.recoilAmt < 0.001) this.recoilAmt = 0;
    this.fireTime += dt;
    const o = this.desktop ? DESKTOP_OFFSET : XR_OFFSET;
    const l = this.lower * this.lower * (3 - 2 * this.lower); // smoothstep
    this.root.position.set(o[0], o[1] + this.muzzleDrop() - LOWER_DROP * l, o[2] + RECOIL_BACK * this.recoilAmt);
    // reload: gun rolls/tips while the magazine drops out and slides back in
    let reload = 0;
    let magY = 0;
    if (this.phase === 'reloading') {
      const t = clamp(this.phaseTime / WEAPONS[this.shown].reloadTime, 0, 1);
      reload = Math.sin(t * Math.PI);
      const e = t < 0.45 ? t / 0.45 : t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1;
      magY = -0.14 * e;
    }
    this.root.rotation.x = (this.desktop ? 0 : XR_PITCH) - LOWER_TILT * l + this.recoilRad * this.recoilAmt * 4 + 0.25 * reload;
    this.root.rotation.z = -0.4 * reload;
    const m = this.models[this.shown];
    if (m.mag) m.mag.position.y = magY;
    if (m.pump) {
      const t = this.fireTime / WEAPONS.shotgun.cooldown;
      m.pump.position.z = 0.085 * Math.sin(clamp((t - 0.15) / 0.65, 0, 1) * Math.PI);
    }
    if (m.charge) m.charge.scale.z = Math.max(0.001, clamp(this.fireTime / WEAPONS.rail.cooldown, 0, 1));
  }

  /**
   * Visual muzzle in world space (tracer origin). False when hidden / not attached. `frame` receives the muzzle's world
   * matrix (-Z along the bore, scaled like the drawn weapon), so flashes sit on barrels and prongs in either hand.
   */
  getMuzzleWorld(out: Vector3, frame?: Matrix4): boolean {
    if (!this.root.visible || this.root.parent === null) return false;
    const muzzle = this.models[this.shown].muzzle;
    muzzle.getWorldPosition(out); // updates the matrices of the parent chain
    frame?.copy(muzzle.matrixWorld);
    return true;
  }

  get currentWeapon(): WeaponId {
    return this.shown;
  }

  dispose(): void {
    this.unsub();
    this.root.removeFromParent();
    if (this.display) {
      this.display.geometry.dispose();
      (this.display.material as MeshBasicMaterial).dispose();
    }
    this.displayTex?.dispose();
    // Geometry/materials are shared caches owned by weaponModels (disposeWeaponModels()).
  }
}
