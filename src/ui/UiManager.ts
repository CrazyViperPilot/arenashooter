// UI manager (ARCHITECTURE §6.7): screen stack, placement in front of the head, pointer routing (XR laser or desktop mouse ray),
// keyboard focus, hover / click feedback hooks. Menus are plain `UiScreen` objects; they never touch the App. Also hosts small
// pure option helpers. The menus themselves draw with ui/menu/kit.ts.
import { Group, PlaneGeometry, Vector3 } from 'three';
import type { Hand } from '../core/types';
import type { InputActions } from '../input/InputActions';
import { menuKeyOf, nextFocus, type FocusDir } from './menu/focus';
import type { Panel, PointerEvent3D } from './Panel';
import { createPointerHit, PointerVisual, rayPanelHit, yawOfForward } from './Pointer';
import { uvToPx } from './widgets';

export type UiSoundId = 'ui_hover' | 'ui_click' | 'ui_back';
export type UiHapticKind = 'hover' | 'click';

/** A screen on the stack. `panel` is the only mesh raycast while the screen is on top. All other members are optional. */
export interface UiScreen {
  readonly panel: Panel;
  /** Placement distance from the head in metres (default 1.9). On a monitor the panel is fitted into the view instead. */
  readonly distance?: number;
  /** Seconds after it appeared during which presses are ignored (a screen that pops up while the player is firing). */
  readonly pressDelay?: number;
  /** Widget the keyboard focus starts on (default: the first one). */
  readonly focusStart?: string;
  onEnter?(): void;
  onExit?(): void;
  /** Pointer pressed on a widget (canvas px). */
  onPress?(widget: string, px: number, py: number): void;
  /** While the pointer stays held after a press, every frame; keeps firing when the ray leaves the panel (sliders). */
  onDrag?(widget: string, px: number, py: number): void;
  /** Released over the widget it was pressed on. */
  onClick?(widget: string, px: number, py: number): void;
  /** Arrow left / right on the focused widget: returns true when the widget used it (sliders). */
  onAdjust?(widget: string, dir: 1 | -1): boolean;
  /** B / Y / Esc. */
  onBack?(): void;
  /** Per-frame logic hook (named `tick` because menus are Panels, whose `update` is the redraw). */
  tick?(dt: number): void;
}

/** What the manager needs from PlayerRig (structural). `out` may alias the input. */
export interface UiSpace {
  trackingToWorld(p: Vector3, out: Vector3): Vector3;
  trackingDirToWorld(d: Vector3, out: Vector3): Vector3;
}

export interface UiManagerOptions {
  /** Controller haptics (hand is never 'mouse'). Wire to `haptics.uiHover(hand)` / `haptics.pulse(hand, 0.3, 25)`. */
  onHaptic?: (hand: Hand, kind: UiHapticKind) => void;
  /** UI sound hook; wire to `audio.play(id, { bus: 'ui' })`. */
  onSound?: (id: UiSoundId) => void;
  desktop?: boolean;
}

const DEFAULT_DISTANCE = 1.9;
/** Share of the monitor's height / width a panel may fill. */
export const DESKTOP_FIT = { h: 0.88, w: 0.94 } as const;
/** A click that changed the screen blocks further presses this long: a double click must not hit what appears below it. */
export const SCREEN_CHANGE_LOCK = 0.25;
/** Fade-in of a new screen (s). */
const APPEAR_SECONDS = 0.14;
const HEIGHT_DROP = 0.1; // XR: panel centre sits this far below the eyes
const LOST_ANGLE = (100 * Math.PI) / 180;
const LOST_SECONDS = 3;

export class UiManager {
  /** Add to the scene root (it is positioned in world space; do not parent it to the rig). */
  readonly group = new Group();
  readonly pointer = new PointerVisual();
  private readonly stack: UiScreen[] = [];
  private desktop: boolean;
  private pendingPlace = true;
  private lostFor = 0;

  private readonly headPos = new Vector3(0, 1.6, 0);
  private headYaw = 0;
  private headPitch = 0;
  private readonly rayO = new Vector3();
  private readonly rayD = new Vector3();
  private readonly tmp = new Vector3();
  private readonly hit = createPointerHit();
  private readonly px = { x: 0, y: 0 };
  private readonly lastPx = { x: 0, y: 0 };

  private view = { fovDeg: 75, aspect: 16 / 9 };
  private pressLock = 0;
  /** 0..1 fade-in of the top screen. */
  private appear = 1;
  /** Fade between screens (`Settings.reducedMotion` turns it off). */
  reducedMotion = false;

  private overPanel = false;
  private hover: string | null = null;
  private pressed: string | null = null;
  /** Last pointer hit on the active panel (null = ray not over it). */
  hovering: string | null = null;

  constructor(private readonly opts: UiManagerOptions = {}) {
    this.desktop = opts.desktop ?? false;
    this.group.name = 'ui.manager';
    this.group.add(this.pointer.group);
  }

  get top(): UiScreen | null {
    return this.stack.length > 0 ? this.stack[this.stack.length - 1]! : null;
  }

  get depth(): number {
    return this.stack.length;
  }

  /** True while any screen is shown (the App should route input to menus and not to gameplay). */
  get active(): boolean {
    return this.stack.length > 0;
  }

  setDesktop(desktop: boolean): void {
    if (desktop === this.desktop) return;
    this.desktop = desktop;
    this.pendingPlace = true;
  }

  /** Re-place the top panel in front of the head on the next update (call on "recenter" / session start). */
  recenter(): void {
    this.pendingPlace = true;
  }

  /** Desktop camera: panels are fitted into its view. */
  setView(fovDeg: number, aspect: number): void {
    if (fovDeg === this.view.fovDeg && aspect === this.view.aspect) return;
    this.view = { fovDeg, aspect };
    if (this.desktop) this.pendingPlace = true;
  }

  push(screen: UiScreen): void {
    const prev = this.top;
    if (prev !== null) {
      this.resetPointer(prev);
      prev.onExit?.();
      prev.panel.mesh.visible = false;
    }
    this.stack.push(screen);
    this.show(screen, prev);
  }

  pop(): UiScreen | null {
    const s = this.stack.pop();
    if (s === undefined) return null;
    this.resetPointer(s);
    s.onExit?.();
    s.panel.mesh.removeFromParent();
    const next = this.top;
    if (next !== null) this.show(next, s);
    else this.pointer.hide();
    return s;
  }

  /** Brings a screen up where the previous one stood; the first one is placed in front of the head on the next update. */
  private show(screen: UiScreen, prev: UiScreen | null): void {
    const mesh = screen.panel.mesh;
    this.group.add(mesh);
    mesh.visible = true;
    screen.panel.refresh();
    screen.panel.setFocus(null);
    screen.panel.setOpacity(0); // invisible until it is placed and drawn
    this.appear = 0;
    this.pressLock = screen.pressDelay ?? 0;
    if (prev !== null && !this.pendingPlace && (prev.distance ?? DEFAULT_DISTANCE) === (screen.distance ?? DEFAULT_DISTANCE)) {
      mesh.position.copy(prev.panel.mesh.position);
      mesh.rotation.copy(prev.panel.mesh.rotation);
      mesh.updateMatrixWorld(true);
    } else this.pendingPlace = true;
    screen.onEnter?.();
  }

  /** Replace the top screen (or push when empty). */
  replace(screen: UiScreen): void {
    const s = this.stack.pop();
    if (s !== undefined) {
      this.resetPointer(s);
      s.onExit?.();
      s.panel.mesh.removeFromParent();
    }
    this.push(screen);
  }

  /** Remove every screen. */
  clear(): void {
    while (this.stack.length > 0) this.pop();
  }

  /** B / Y / Esc: lets the top screen handle it. Returns true when a screen handled it. */
  back(): boolean {
    const s = this.top;
    if (s === null || s.onBack === undefined) return false;
    s.onBack();
    this.sound('ui_back');
    return true;
  }

  /**
   * Once per render frame while menus are (or may be) up. `actions` is the sampled input (pointer in tracking space),
   * `space` the PlayerRig. Does nothing when no screen is shown.
   */
  update(dt: number, actions: InputActions, space: UiSpace): void {
    const screen = this.top;
    if (screen === null) {
      this.pointer.hide();
      return;
    }
    this.readHead(actions, space);
    this.pressLock = Math.max(0, this.pressLock - dt);
    this.present(screen, dt);
    this.updatePointer(screen, actions, space);
    // A click that opened another screen shows it in the same frame.
    const next = this.top;
    if (next !== null && next !== screen) this.present(next, dt);
  }

  private present(screen: UiScreen, dt: number): void {
    // On the desktop the view may still move in the frame a menu opens (last mouse movement, interpolation): follow it.
    if (this.pendingPlace || this.desktop) this.place(screen);
    else this.trackLost(dt, screen);
    screen.tick?.(dt);
    if (this.top !== screen) return;
    screen.panel.update(dt);
    if (this.appear < 1) {
      this.appear = this.reducedMotion ? 1 : Math.min(1, this.appear + dt / APPEAR_SECONDS);
      screen.panel.setOpacity(this.appear * (2 - this.appear));
    }
  }

  /**
   * Keyboard control of the top screen (KeyboardEvent.code): arrows or WASD move the focus or adjust the focused slider,
   * Enter / Space press it. Returns true when the key was used. Esc runs through `back()` like the B button.
   */
  key(code: string): boolean {
    const screen = this.top, k = menuKeyOf(code);
    if (screen === null || k === null) return false;
    const panel = screen.panel, ws = panel.widgetList;
    if (k === 'press') {
      const id = panel.focus;
      if (id === null || !ws.some((w) => w.id === id && w.enabled !== false)) return false;
      if (this.pressLock > 0) return true;
      this.sound('ui_click');
      this.click(screen, id, 0, 0);
      return true;
    }
    const at = panel.focus;
    if (at !== null && (k === 'left' || k === 'right') && screen.onAdjust?.(at, k === 'left' ? -1 : 1) === true) {
      this.sound('ui_hover');
      return true;
    }
    const to = nextFocus(ws, at, k satisfies FocusDir, screen.focusStart);
    if (to !== null && to !== at) {
      panel.setFocus(to);
      this.sound('ui_hover');
    }
    return true;
  }

  /** Runs a widget's click; when that changes the screen, presses are locked for a moment. */
  private click(screen: UiScreen, widget: string, px: number, py: number): void {
    screen.onClick?.(widget, px, py);
    if (this.top !== null && this.top !== screen) this.pressLock = Math.max(this.pressLock, SCREEN_CHANGE_LOCK);
  }

  dispose(): void {
    this.clear();
    this.pointer.dispose();
    this.group.removeFromParent();
  }

  // ---------------------------------------------------------------------------------------------------------------

  private readHead(a: InputActions, space: UiSpace): void {
    const h = a.head;
    if (h.valid) {
      space.trackingToWorld(h.position, this.headPos);
      this.tmp.set(0, 0, -1).applyQuaternion(h.quaternion);
    } else {
      this.tmp.set(0, 1.6, 0);
      space.trackingToWorld(this.tmp, this.headPos);
      this.tmp.set(0, 0, -1);
    }
    space.trackingDirToWorld(this.tmp, this.tmp);
    this.headPitch = Math.asin(Math.max(-1, Math.min(1, this.tmp.y)));
    let yaw = yawOfForward(this.tmp);
    if (this.desktop) {
      // Looking straight up or down leaves no forward direction on the ground; the view's right-hand side always is one.
      space.trackingDirToWorld(this.tmp.set(1, 0, 0), this.tmp);
      yaw = Math.atan2(-this.tmp.z, this.tmp.x);
    }
    if (!Number.isNaN(yaw)) this.headYaw = yaw;
  }

  /** VR: upright in the room ahead of the head, then it stays. Desktop: square in the middle of the view, wherever it points. */
  private place(screen: UiScreen): void {
    this.pendingPlace = false;
    this.lostFor = 0;
    const d = this.desktop ? this.fitDistance(screen.panel) : screen.distance ?? DEFAULT_DISTANCE;
    const yaw = this.headYaw, pitch = this.desktop ? this.headPitch : 0, flat = Math.cos(pitch) * d;
    const m = screen.panel.mesh;
    m.position.set(this.headPos.x - Math.sin(yaw) * flat, this.headPos.y + (this.desktop ? Math.sin(pitch) * d : -HEIGHT_DROP), this.headPos.z - Math.cos(yaw) * flat);
    m.rotation.set(pitch, yaw, 0, 'YXZ');
    m.scale.set(1, 1, 1);
    m.updateMatrixWorld(true);
  }

  /** Distance at which the whole panel fits into the desktop camera's view, whatever the window's shape. */
  private fitDistance(panel: Panel): number {
    const p = (panel.mesh.geometry as PlaneGeometry).parameters, t = Math.tan((this.view.fovDeg * Math.PI) / 360);
    return Math.max(p.height / (2 * t * DESKTOP_FIT.h), p.width / (2 * t * this.view.aspect * DESKTOP_FIT.w));
  }

  /** If the user turned away from the menu for a long time, bring it back in front. */
  private trackLost(dt: number, screen: UiScreen): void {
    const m = screen.panel.mesh;
    const bearing = Math.atan2(-(m.position.x - this.headPos.x), -(m.position.z - this.headPos.z));
    if (angleBetweenYaws(bearing, this.headYaw) > LOST_ANGLE) {
      this.lostFor += dt;
      if (this.lostFor > LOST_SECONDS) this.pendingPlace = true;
    } else {
      this.lostFor = 0;
    }
  }

  private updatePointer(screen: UiScreen, a: InputActions, space: UiSpace): void {
    const p = a.pointer;
    const panel = screen.panel;
    if (!p.valid) {
      this.leave(panel, p.hand);
      this.pointer.hide();
      return;
    }
    space.trackingToWorld(p.origin, this.rayO);
    space.trackingDirToWorld(p.direction, this.rayD).normalize();

    const geo = panel.mesh.geometry as PlaneGeometry;
    const dragging = this.pressed !== null && p.selectHeld;
    const gotHit = rayPanelHit(panel.mesh.matrixWorld, this.rayO, this.rayD, geo.parameters.width, geo.parameters.height, dragging, this.hit);
    let onPanel = gotHit && this.hit.inside;
    if (onPanel) {
      uvToPx(this.hit.uv.x, this.hit.uv.y, panel.widthPx, panel.heightPx, this.px);
      onPanel = panel.catches(this.px.x, this.px.y);
    }
    if (p.hand !== 'mouse' || this.px.x !== this.lastPx.x || this.px.y !== this.lastPx.y) {
      if (onPanel) panel.setFocus(null); // the pointer moved: it leads again
      this.lastPx.x = this.px.x;
      this.lastPx.y = this.px.y;
    }

    // Hover bookkeeping.
    let over: string | null = null;
    if (onPanel) {
      over = panel.hitTest(this.hit.uv);
      if (!this.overPanel || over !== this.hover) {
        const prevWidget = this.hover;
        panel.onPointer({ type: 'hover', widget: over, hand: p.hand });
        this.overPanel = true;
        this.hover = over;
        if (over !== null && over !== prevWidget) this.feedback(p.hand, 'hover', 'ui_hover');
      }
    } else if (this.overPanel && !dragging) {
      this.leave(panel, p.hand);
    }
    this.hovering = this.hover;

    // Press / drag / release.
    if (p.selectPressed && onPanel && over !== null && this.pressed === null && this.pressLock <= 0) {
      this.pressed = over;
      panel.onPointer({ type: 'press', widget: over, hand: p.hand });
      uvToPx(this.hit.uv.x, this.hit.uv.y, panel.widthPx, panel.heightPx, this.px);
      screen.onPress?.(over, this.px.x, this.px.y);
      if (this.top !== screen) return;
    }
    if (this.pressed !== null) {
      const w = this.pressed;
      if (p.selectHeld) {
        if (gotHit && screen.onDrag !== undefined) {
          uvToPx(this.hit.uv.x, this.hit.uv.y, panel.widthPx, panel.heightPx, this.px);
          screen.onDrag(w, this.px.x, this.px.y);
        }
      } else {
        this.pressed = null;
        const click = onPanel && over === w;
        panel.onPointer({ type: 'release', widget: over, hand: p.hand });
        if (click) {
          uvToPx(this.hit.uv.x, this.hit.uv.y, panel.widthPx, panel.heightPx, this.px);
          this.feedback(p.hand, 'click', 'ui_click');
          this.click(screen, w, this.px.x, this.px.y);
        }
        if (this.top !== screen) return;
      }
    }

    // Visuals (XR laser only).
    if (p.hand === 'mouse') {
      this.pointer.hide();
    } else {
      this.pointer.show(this.rayO, this.rayD, onPanel ? this.hit.point : null, this.pressed !== null ? 'press' : over !== null ? 'hover' : 'idle', p.hand);
    }
  }

  private leave(panel: Panel, hand: Hand | 'mouse'): void {
    if (this.overPanel || this.hover !== null || this.pressed !== null) {
      const ev: PointerEvent3D = { type: 'leave', widget: null, hand };
      panel.onPointer(ev);
    }
    this.overPanel = false;
    this.hover = null;
    this.hovering = null;
    this.pressed = null;
  }

  private resetPointer(screen: UiScreen): void {
    this.leave(screen.panel, 'mouse');
  }

  private feedback(hand: Hand | 'mouse', kind: UiHapticKind, sound: UiSoundId): void {
    if (hand !== 'mouse') this.opts.onHaptic?.(hand, kind);
    this.sound(sound);
  }

  private sound(id: UiSoundId): void {
    this.opts.onSound?.(id);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Pure helpers shared by the menus

/** Next / previous entry of `list` after `current` (wraps). Unknown `current` yields the first entry. */
export function stepOption<T>(list: readonly T[], current: T, dir: 1 | -1): T {
  const i = list.indexOf(current);
  if (i < 0) return list[0]!;
  return list[(i + dir + list.length) % list.length]!;
}

/** Clamp-stepping variant (no wrap) for numeric ranges such as the bot count. */
export function stepClamped(current: number, dir: 1 | -1, min: number, max: number): number {
  return Math.min(max, Math.max(min, current + dir));
}

/** Angle in radians a head yaw is off a bearing, in [0, π]. */
export function angleBetweenYaws(a: number, b: number): number {
  let d = Math.abs(a - b) % (Math.PI * 2);
  if (d > Math.PI) d = Math.PI * 2 - d;
  return d;
}
