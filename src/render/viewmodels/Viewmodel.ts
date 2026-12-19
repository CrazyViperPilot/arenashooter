// Viewmodel (ARCHITECTURE §6.6): the local player's weapon, attached to the dominant controller ray (XR) or the
// camera (desktop). Shows the actor's current weapon; lower/raise animation follows the actor's weaponPhase;
// recoil kicks on the player's own `fire` events. No per-frame allocations.
import { Group, type Object3D, type Vector3 } from 'three';
import { WEAPON_LOWER_TIME, WEAPON_RAISE_TIME, WEAPONS } from '../../config/weapons';
import type { EventBus } from '../../core/events';
import { clamp, damp } from '../../core/math';
import type { WeaponId } from '../../core/types';
import { WEAPON_ORDER } from '../../core/types';
import type { WeaponPhase } from '../../sim/Actor';
import type { GameEvent } from '../../sim/events';
import type { World } from '../../sim/World';
import { buildViewmodel, type ViewmodelModel } from './weaponModels';

export const XR_OFFSET: readonly [number, number, number] = [0, -0.035, 0.07];
export const DESKTOP_OFFSET: readonly [number, number, number] = [0.18, -0.16, -0.35];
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
    });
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
    this.root.position.set(o[0], o[1], o[2]);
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
  }

  private show(id: WeaponId): void {
    this.models[this.shown].root.visible = false;
    this.shown = id;
    this.models[id].root.visible = true;
  }

  update(dt: number): void {
    this.phaseTime += dt;
    let target = 0;
    if (this.phase === 'lowering') target = clamp(this.phaseTime / WEAPON_LOWER_TIME, 0, 1);
    else if (this.phase === 'raising') target = 1 - clamp(this.phaseTime / WEAPON_RAISE_TIME, 0, 1);
    this.lower = target;
    this.recoilAmt = damp(this.recoilAmt, 0, RECOIL_RATE, dt);
    if (this.recoilAmt < 0.001) this.recoilAmt = 0;
    const o = this.desktop ? DESKTOP_OFFSET : XR_OFFSET;
    const l = this.lower * this.lower * (3 - 2 * this.lower); // smoothstep
    this.root.position.set(o[0], o[1] - LOWER_DROP * l, o[2] + RECOIL_BACK * this.recoilAmt);
    this.root.rotation.x = -LOWER_TILT * l + this.recoilRad * this.recoilAmt * 4;
  }

  /** Visual muzzle in world space (tracer origin). False when hidden / not attached. */
  getMuzzleWorld(out: Vector3): boolean {
    if (!this.root.visible || this.root.parent === null) return false;
    this.models[this.shown].muzzle.getWorldPosition(out);
    return true;
  }

  get currentWeapon(): WeaponId {
    return this.shown;
  }

  dispose(): void {
    this.unsub();
    this.root.removeFromParent();
    // Geometry/materials are shared caches owned by weaponModels (disposeWeaponModels()).
  }
}
