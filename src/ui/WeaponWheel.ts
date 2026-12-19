// Radial weapon wheel (ARCHITECTURE §6.7): 5 sectors per WEAPON_ORDER, highlight from the dominant stick via
// wheelSectorFromStick, selection is confirmed by XRInput on stick release (InputActions.selectWeapon).
import { Vector3, type Object3D } from 'three';
import { WEAPONS } from '../config/weapons';
import { WEAPON_ORDER, type WeaponId } from '../core/types';
import { wheelSectorFromStick } from '../input/wheel';
import { Panel } from './Panel';
import { PANEL_SIZES, UI_COLORS, font, hexCss } from './theme';

export const WHEEL_MAX_HZ = 30;
const WHEEL_COUNT = WEAPON_ORDER.length;

interface WheelSlot { owned: boolean; mag: number; reserve: number }
/** Structural subset of Actor used by the wheel. */
export interface WheelActor { weapon: WeaponId; weapons: Record<WeaponId, WheelSlot> }

/** Weapon under the stick, or null inside the dead centre. */
export function wheelWeaponAt(x: number, y: number): WeaponId | null {
  const i = wheelSectorFromStick(x, y, WHEEL_COUNT);
  return i < 0 ? null : WEAPON_ORDER[i]!;
}

/** Display ammo for a weapon: magazine + reserve for magazine weapons, else reserve. */
export function wheelAmmo(slot: WheelSlot): number {
  return slot.mag + slot.reserve;
}

export class WeaponWheel extends Panel {
  private sector = -1;
  private current: WeaponId = 'pulse';
  private readonly owned: boolean[] = [false, false, false, false, false];
  private readonly ammo: number[] = [0, 0, 0, 0, 0];
  private shownSector = -2;
  private shownCurrent: WeaponId | null = null;
  private readonly shownOwned: boolean[] = [false, false, false, false, false];
  private readonly shownAmmo: number[] = [-1, -1, -1, -1, -1];
  private held = false;
  private baseScale = 1;
  private readonly dir = new Vector3();

  constructor() {
    super({ widthPx: PANEL_SIZES.wheel.w, heightPx: PANEL_SIZES.wheel.h, widthM: PANEL_SIZES.wheel.widthM, maxHz: WHEEL_MAX_HZ });
    this.mesh.name = 'weaponWheel';
    this.mesh.renderOrder = 30;
    this.mesh.visible = false;
    // Transient modal overlay: never cut by walls or by the gun / hand it floats next to.
    this.material.depthTest = false;
  }

  /** Highlighted weapon (null in the dead centre / while hidden). */
  get highlighted(): WeaponId | null {
    return this.held && this.sector >= 0 ? WEAPON_ORDER[this.sector]! : null;
  }

  get visible(): boolean {
    return this.held;
  }

  /** Desktop: head-locked while shown (transient only), centred in front of the camera. */
  attachToCamera(camera: Object3D): void {
    this.mesh.removeFromParent();
    this.baseScale = 1.6;
    this.mesh.position.set(0, 0, -0.55);
    this.mesh.rotation.set(0, 0, 0);
    this.mesh.scale.setScalar(this.baseScale);
    camera.add(this.mesh);
  }

  /** XR: add the mesh to the scene root (not the rig); call `sync` with world anchor/head each frame. */
  attachToScene(scene: Object3D): void {
    this.mesh.removeFromParent();
    this.baseScale = 1;
    this.mesh.scale.setScalar(1);
    scene.add(this.mesh);
  }

  /**
   * Once per render frame. `held` = InputActions.wheelHeld; stick x right / y up = InputActions.wheelStick.
   * XR: pass the dominant controller world position as `anchor` and the head world position as `head`: the wheel
   * floats 0.2 m from the hand toward the head and faces it. Desktop (attachToCamera): pass null for both.
   */
  sync(dt: number, held: boolean, stickX: number, stickY: number, actor: WheelActor | undefined, anchor: Vector3 | null, head: Vector3 | null): void {
    if (held !== this.held) {
      this.held = held;
      this.mesh.visible = held;
      if (held) this.markDirty();
    }
    if (!held) return;
    if (actor !== undefined) {
      this.current = actor.weapon;
      for (let i = 0; i < WHEEL_COUNT; i++) {
        const slot = actor.weapons[WEAPON_ORDER[i]!];
        this.owned[i] = slot.owned;
        this.ammo[i] = wheelAmmo(slot);
      }
    }
    this.sector = wheelSectorFromStick(stickX, stickY, WHEEL_COUNT);
    if (this.changed()) this.markDirty();
    if (anchor !== null && head !== null) {
      this.dir.copy(head).sub(anchor);
      const len = this.dir.length();
      if (len > 1e-4) this.dir.multiplyScalar(0.2 / len);
      this.mesh.position.copy(anchor).add(this.dir);
      this.mesh.position.y += 0.03;
      this.mesh.lookAt(head);
    }
    super.update(dt);
  }

  private changed(): boolean {
    if (this.sector !== this.shownSector || this.current !== this.shownCurrent) return true;
    for (let i = 0; i < WHEEL_COUNT; i++) {
      if (this.owned[i] !== this.shownOwned[i] || this.ammo[i] !== this.shownAmmo[i]) return true;
    }
    return false;
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    this.shownSector = this.sector;
    this.shownCurrent = this.current;
    for (let i = 0; i < WHEEL_COUNT; i++) {
      this.shownOwned[i] = this.owned[i]!;
      this.shownAmmo[i] = this.ammo[i]!;
    }
    const cx = this.widthPx / 2;
    const cy = this.heightPx / 2;
    const R = 246;
    const r = 66;
    const step = (Math.PI * 2) / WHEEL_COUNT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < WHEEL_COUNT; i++) {
      const id = WEAPON_ORDER[i]!;
      const def = WEAPONS[id];
      const owned = this.owned[i]!;
      const hot = i === this.sector;
      const isCurrent = id === this.current;
      const c = -Math.PI / 2 + i * step;
      const a0 = c - step / 2 + 0.03;
      const a1 = c + step / 2 - 0.03;
      ctx.beginPath();
      ctx.arc(cx, cy, R, a0, a1);
      ctx.arc(cx, cy, r, a1, a0, true);
      ctx.closePath();
      ctx.fillStyle = hot ? (owned ? hexCss(def.color) : UI_COLORS.hover) : owned ? 'rgba(12,20,34,0.88)' : 'rgba(12,20,34,0.55)';
      ctx.fill();
      ctx.lineWidth = isCurrent ? 8 : 3;
      ctx.strokeStyle = isCurrent ? UI_COLORS.text : owned ? hexCss(def.color) : UI_COLORS.disabled;
      ctx.stroke();
      const lr = (R + r) / 2 + 6;
      const lx = cx + Math.cos(c) * lr;
      const ly = cy + Math.sin(c) * lr;
      const ammo = this.ammo[i]!;
      ctx.fillStyle = hot && owned ? UI_COLORS.bgSolid : owned ? UI_COLORS.text : UI_COLORS.disabled;
      ctx.font = font(34);
      ctx.fillText(def.shortName, lx, ly - 18);
      ctx.font = font(48, true, true);
      ctx.fillStyle = !owned ? UI_COLORS.disabled : ammo === 0 ? UI_COLORS.danger : hot ? UI_COLORS.bgSolid : UI_COLORS.ammo;
      ctx.fillText(owned ? String(ammo) : '-', lx, ly + 26);
    }
    // hub
    ctx.beginPath();
    ctx.arc(cx, cy, r - 10, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(8,12,20,0.9)';
    ctx.fill();
    ctx.fillStyle = UI_COLORS.textDim;
    ctx.font = font(30);
    ctx.fillText(String(WEAPONS[this.current].slot), cx, cy);
  }
}
