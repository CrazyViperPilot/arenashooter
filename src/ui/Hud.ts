// Player HUD (ARCHITECTURE §6.7): owns the shared state (vitals, weapon, match) and its two presentations.
// Desktop: three camera panels (vitals lower left, weapon lower right, match header top centre), sized from the screen height.
// XR: one wrist panel on the off hand; ammunition is on the weapon (hud/gunPlate.ts). Panels redraw only on change.
import { Vector3, type Object3D } from 'three';
import { damp, smoothstep } from '../core/math';
import type { World } from '../sim/World';
import { MatchPanel, MatchState } from './hud/header';
import { HUD_SIZES, createLayout, layoutDesktop, placeRect, type DesktopLayout } from './hud/layout';
import { PowerPanel, PowerState } from './hud/power';
import { createHudStyle, type HudStyle } from './hud/tokens';
import { VitalsPanel, VitalsState } from './hud/vitals';
import { WeaponPanel, WeaponState } from './hud/weapon';
import { WRIST_SIZE, WristPanel } from './hud/wrist';

/** Head forward · panel normal below which the wrist HUD starts / finishes expanding. */
export const HUD_LOOK_START = -0.7;
export const HUD_LOOK_FULL = -0.9;
export const HUD_EXPAND_SCALE = 1.4;
const DIM_OPACITY = 0.8;
const HUD_ORDER = 20;

/** 0..1 expansion from head-forward · panel-normal (smooth, with hysteresis-free smoothstep band). */
export function lookExpansion(dot: number): number {
  return smoothstep(HUD_LOOK_START, HUD_LOOK_FULL, dot);
}

/**
 * Canvas px per design px (1080 lines): sharp on common screens without oversized uploads. In the headset the panels cover
 * about 29 degrees at most, so more than 1.5 would only cost upload time and shimmer.
 */
export function hudResolution(screenHeightPx: number, xr: boolean): number {
  return !xr && screenHeightPx > 1500 ? 2 : 1.5;
}

/** Lower edge of the glowing dock frame around the wrist panel, from its centre (xr/ControllerModels). */
const DOCK_EDGE = 0.052;

export class Hud {
  readonly vitals = new VitalsState();
  readonly weapon = new WeaponState();
  readonly match = new MatchState();
  readonly power = new PowerState();
  readonly layout: DesktopLayout = createLayout();
  private readonly vitalsPanel: VitalsPanel;
  private readonly weaponPanel: WeaponPanel;
  private readonly matchPanel: MatchPanel;
  private readonly wrist: WristPanel;
  private readonly powerPanel: PowerPanel;
  private readonly normal = new Vector3();
  private expand = 0;
  private scale = 1;
  private desktop = true;
  private player = true;
  private climb = false;
  private visible = true;
  private fov = 0;
  private aspect = 0;

  constructor(readonly style: HudStyle = createHudStyle(), ss = 1.5) {
    this.vitalsPanel = new VitalsPanel(this.vitals, style, ss);
    this.weaponPanel = new WeaponPanel(this.weapon, style, ss);
    this.matchPanel = new MatchPanel(this.match, style, ss);
    this.wrist = new WristPanel(this.vitals, this.match, style);
    this.powerPanel = new PowerPanel(this.power, style, ss);
    for (const p of [this.vitalsPanel, this.weaponPanel, this.matchPanel, this.powerPanel]) {
      p.mesh.renderOrder = HUD_ORDER;
      // 1 m in front of the eye, which can be 0.3 m from a wall: ignoring depth is safe on a mono screen.
      p.setDepthTest(false);
    }
    this.wrist.mesh.renderOrder = HUD_ORDER;
    this.wrist.setOpacity(DIM_OPACITY);
    this.applyVisibility(); // no effect runs yet: the power-up panel must not cost a draw call
  }

  /** XR: the wrist panel goes to the off-hand grip (grip space: +Y out of the back of the hand, +Z toward the wrist). */
  attachToGrip(grip: Object3D): void {
    this.detach();
    this.desktop = false;
    const m = this.wrist.mesh;
    m.position.set(0, 0.045, 0.07);
    m.rotation.set(-Math.PI / 2 + 0.35, 0, 0);
    const pm = this.powerPanel.mesh, scale = WRIST_SIZE.widthM / (HUD_SIZES.power.w / 1000);
    pm.scale.setScalar(scale);
    pm.position.set(0, -DOCK_EDGE - (HUD_SIZES.power.h / 1000) * scale * 0.5, 0); // toward the elbow: the hand would cover it above
    m.add(pm); // follows position, tilt and growth of the wrist panel
    this.powerPanel.setDepthTest(true);
    grip.add(m); // depth-tested world-space panel: occluded normally, stereo-correct
    this.expand = 0;
    this.applyLook();
    this.redraw();
  }

  attachToCamera(camera: Object3D): void {
    this.detach();
    this.desktop = true;
    this.powerPanel.setDepthTest(false);
    camera.add(this.vitalsPanel.mesh, this.weaponPanel.mesh, this.matchPanel.mesh, this.powerPanel.mesh);
    this.fov = 0; // place again
    this.redraw();
  }

  private detach(): void {
    for (const p of [this.vitalsPanel, this.weaponPanel, this.matchPanel, this.wrist, this.powerPanel]) p.mesh.removeFromParent();
  }

  setVisible(v: boolean): void {
    this.visible = v;
    this.applyVisibility();
  }

  private applyVisibility(): void {
    const own = this.visible && this.player;
    this.vitalsPanel.mesh.visible = own && !(this.climb && !this.match.climb.enemies); // nothing takes health on a climb alone
    this.weaponPanel.mesh.visible = own;
    this.wrist.mesh.visible = own;
    this.powerPanel.mesh.visible = own && this.power.kind !== null;
    this.matchPanel.mesh.visible = this.visible; // spectators keep the standing: leader against runner-up
  }

  /** `Settings.hudScale`; the style object is changed by the caller. Redraws everything once. */
  applyStyle(hudScale: number): void {
    this.scale = hudScale;
    this.fov = 0;
    this.applyLook();
    this.redraw();
  }

  redraw(): void {
    for (const p of [this.vitalsPanel, this.weaponPanel, this.matchPanel, this.wrist, this.powerPanel]) p.markDirty();
  }

  /** Desktop: positions for the current field of view and aspect. Returns true when the layout changed. */
  placeDesktop(fovDeg: number, aspect: number): boolean {
    if (fovDeg === this.fov && aspect === this.aspect) return false;
    this.fov = fovDeg;
    this.aspect = aspect;
    const l = this.layout;
    layoutDesktop(aspect, this.scale, l);
    placeRect(this.vitalsPanel.mesh, 'vitals', l, fovDeg);
    placeRect(this.weaponPanel.mesh, 'weapon', l, fovDeg);
    placeRect(this.matchPanel.mesh, 'match', l, fovDeg);
    placeRect(this.powerPanel.mesh, 'power', l, fovDeg);
    return true;
  }

  /**
   * Once per render frame. `ownerId` is the local actor (-1 for spectators); `headWorldForward` the unit head forward vector in
   * world space (XR only; null on desktop). Reads the world, flags redraws only for changed values, runs the redraw gates.
   */
  sync(dt: number, world: World, ownerId: number, headWorldForward: Vector3 | null): void {
    const a = ownerId >= 0 ? world.actors[ownerId] : undefined;
    if ((a !== undefined) !== this.player) {
      this.player = a !== undefined;
      this.applyVisibility();
    }
    const reduced = this.style.reducedMotion;
    let vitals = this.vitals.tick(dt, reduced), weapon = this.weapon.tick(dt);
    if (a !== undefined) {
      vitals = this.vitals.sync(a, world.time) || vitals;
      weapon = this.weapon.sync(a, world.variant.weapon !== null) || weapon;
    }
    if (this.power.sync(a, world.time)) {
      this.powerPanel.markDirty();
      this.applyVisibility();
    }
    if (this.powerPanel.mesh.visible) this.powerPanel.update(dt);
    const match = this.match.sync(world, ownerId);
    if (this.climb !== this.match.climb.on) {
      this.climb = this.match.climb.on;
      this.applyVisibility();
    }
    if (this.desktop) {
      if (vitals) this.vitalsPanel.markDirty();
      if (weapon) this.weaponPanel.markDirty();
      if (match) this.matchPanel.markDirty();
      if (this.vitalsPanel.mesh.visible) this.vitalsPanel.update(dt);
      if (this.weaponPanel.mesh.visible) this.weaponPanel.update(dt);
      if (this.matchPanel.mesh.visible) this.matchPanel.update(dt);
      return;
    }
    if (vitals || match) this.wrist.markDirty();
    if (!this.wrist.mesh.visible) return;
    if (headWorldForward !== null) {
      this.wrist.mesh.getWorldDirection(this.normal);
      this.expand = damp(this.expand, lookExpansion(headWorldForward.dot(this.normal)), 14, dt);
      this.applyLook();
    }
    this.wrist.update(dt);
  }

  private applyLook(): void {
    const s = this.scale * (1 + (HUD_EXPAND_SCALE - 1) * this.expand);
    this.wrist.mesh.scale.set(s, s, s);
    this.wrist.setOpacity(DIM_OPACITY + (1 - DIM_OPACITY) * this.expand);
  }

  dispose(): void {
    for (const p of [this.vitalsPanel, this.weaponPanel, this.matchPanel, this.wrist, this.powerPanel]) p.dispose();
  }
}
