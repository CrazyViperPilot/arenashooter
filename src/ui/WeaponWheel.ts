// Radial weapon wheel (ARCHITECTURE §6.7): five separate tiles around an open centre, one per WEAPON_ORDER sector, highlight from the dominant stick via
// wheelSectorFromStick, selection is confirmed by XRInput on stick release (InputActions.selectWeapon).
import { Vector3, type Object3D } from 'three';
import { WEAPONS } from '../config/weapons';
import { WEAPON_ORDER, type WeaponId } from '../core/types';
import { wheelSectorFromStick } from '../input/wheel';
import { drawIcon, drawWeapon, WEAPON_ICON_RATIO } from './hud/icons';
import { ammoState } from './hud/model';
import { blade, bladePath, segmentBar } from './hud/shapes';
import { createHudStyle, HUD_COLORS, LEAN, rgba, weaponTint, type HudStyle } from './hud/tokens';
import { drawText } from './hud/type';
import { Panel } from './Panel';

export const WHEEL_SIZE = { w: 512, h: 460, widthM: 0.21 } as const;
/** Tile size and ring radii in canvas px: neighbouring tiles never touch, the centre stays free. */
const TILE = { w: 146, h: 96, rx: 168, ry: 162 } as const;
/** XR: distance from the hand towards the head; close to the hand, so the wheel stays below the line of sight. */
const HAND_OFFSET = 0.12;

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
  /** The match's only weapon never runs dry: a sign instead of a number. Set once per match. */
  endless = false;
  private readonly ammo: number[] = [0, 0, 0, 0, 0];
  private readonly low: boolean[] = [false, false, false, false, false];
  private shownSector = -2;
  private shownCurrent: WeaponId | null = null;
  private readonly shownOwned: boolean[] = [false, false, false, false, false];
  private readonly shownAmmo: number[] = [-1, -1, -1, -1, -1];
  private held = false;
  private baseScale = 1;
  private readonly dir = new Vector3();

  constructor(private readonly style: HudStyle = createHudStyle()) {
    super({ widthPx: WHEEL_SIZE.w, heightPx: WHEEL_SIZE.h, widthM: WHEEL_SIZE.widthM, maxHz: WHEEL_MAX_HZ });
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
   * floats HAND_OFFSET from the hand toward the head and faces it. Desktop (attachToCamera): pass null for both.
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
        this.low[i] = ammoState(WEAPON_ORDER[i]!, slot.mag, slot.reserve) === 'low';
      }
    }
    this.sector = wheelSectorFromStick(stickX, stickY, WHEEL_COUNT);
    if (this.changed()) this.markDirty();
    if (anchor !== null && head !== null) {
      this.dir.copy(head).sub(anchor);
      const len = this.dir.length();
      if (len > 1e-4) this.dir.multiplyScalar(HAND_OFFSET / len);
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
    const cx = WHEEL_SIZE.w / 2, cy = WHEEL_SIZE.h / 2 + 18;
    for (let i = 0; i < WHEEL_COUNT; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / WHEEL_COUNT;
      this.drawTile(ctx, i, cx + Math.cos(a) * TILE.rx, cy + Math.sin(a) * TILE.ry);
    }
    if (this.sector >= 0) { // pointer from the open centre towards the selected tile
      const a = (this.sector * Math.PI * 2) / WHEEL_COUNT;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a);
      drawIcon(ctx, 'up', -15, -62, 30, HUD_COLORS.ink, 4);
      ctx.restore();
    }
  }

  /** One weapon. Selected: larger and filled; in the hand: white foot line; empty: struck through; missing: outline only. */
  private drawTile(ctx: CanvasRenderingContext2D, i: number, cx: number, cy: number): void {
    const id = WEAPON_ORDER[i]!, def = WEAPONS[id], tint = weaponTint(def.color);
    const owned = this.owned[i]!, ammo = this.ammo[i]!, hot = i === this.sector, k = hot ? 1.1 : 1;
    const w = TILE.w * k, h = TILE.h * k, x = cx - (w + LEAN * h) / 2, y = cy - h / 2;
    if (!owned) {
      bladePath(ctx, x, y, w, h, { notch: 14 });
      ctx.fillStyle = rgba(HUD_COLORS.plate, 0.45);
      ctx.fill();
      blade(ctx, x, y + h - 4, w, 4, hot ? HUD_COLORS.ink : HUD_COLORS.track);
      drawWeapon(ctx, id, cx - 40, cy - 40 * WEAPON_ICON_RATIO, 80, HUD_COLORS.track);
      return;
    }
    bladePath(ctx, x, y, w, h, { notch: 14 });
    ctx.fillStyle = hot ? tint : rgba(HUD_COLORS.plate, Math.max(0.82, this.style.plateAlpha));
    ctx.fill();
    const iw = 92 * k, ink = hot ? HUD_COLORS.inkDark : ammo === 0 ? HUD_COLORS.inkDim : tint;
    drawWeapon(ctx, id, cx - iw / 2 + 5, y + 10 * k, iw, ink);
    const low = this.low[i]!, base = y + h - 14 * k;
    const numColor = hot ? HUD_COLORS.inkDark : ammo === 0 ? HUD_COLORS.danger : low ? HUD_COLORS.warn : HUD_COLORS.ink;
    if (this.endless) drawIcon(ctx, 'powerAmmo', x + 18 * k, base - 29 * k, 34 * k, numColor);
    const tw = this.endless ? 0 : drawText(ctx, String(ammo), x + 18 * k, base, 24 * k, numColor, { lean: LEAN, weight: 0.18 });
    if (ammo > 0) {
      const bx = x + 18 * k + Math.max(tw, 46 * k) + 12;
      segmentBar(ctx, bx, base - 10 * k, x + w - 12 - bx, 10 * k, 5, ammo, def.maxAmmo, numColor, { gap: 3, offColor: hot ? rgba(HUD_COLORS.inkDark, 0.4) : undefined });
      if (low) drawIcon(ctx, 'down', x + w - 26 * k, base - 28 * k, 13 * k, numColor);
    } else {
      ctx.beginPath();
      ctx.moveTo(x + 14, y + h * 0.6);
      ctx.lineTo(x + w + LEAN * h - 18, y + 12);
      ctx.lineWidth = 6;
      ctx.strokeStyle = hot ? HUD_COLORS.inkDark : HUD_COLORS.danger;
      ctx.stroke();
    }
    if (id === this.current) blade(ctx, x - 2, y + h + 5, w, 7, HUD_COLORS.ink);
  }
}
