// UI manager (ARCHITECTURE §6.7): screen stack, placement in front of the head, pointer routing (XR laser or desktop mouse ray),
// hover / click feedback hooks. Menus are plain `UiScreen` objects; they never touch the App. Also hosts `MenuPanel`, the shared
// base class of the main / settings / pause menus, and small pure option helpers.
import { Group, PlaneGeometry, Vector3 } from 'three';
import type { Hand } from '../core/types';
import type { InputActions } from '../input/InputActions';
import { Panel, type PointerEvent3D } from './Panel';
import { createPointerHit, PointerVisual, rayPanelHit, yawOfForward } from './Pointer';
import { UI_COLORS, font } from './theme';
import { roundRect, drawButton, uvToPx, type Widget, type WidgetState } from './widgets';

export type UiSoundId = 'ui_hover' | 'ui_click' | 'ui_back';
export type UiHapticKind = 'hover' | 'click';

/** A screen on the stack. `panel` is the only mesh raycast while the screen is on top. All other members are optional. */
export interface UiScreen {
  readonly panel: Panel;
  /** Placement distance from the head in metres (default 1.9; desktop uses 80 % of it). */
  readonly distance?: number;
  onEnter?(): void;
  onExit?(): void;
  /** Pointer pressed on a widget (canvas px). */
  onPress?(widget: string, px: number, py: number): void;
  /** While the pointer stays held after a press, every frame; keeps firing when the ray leaves the panel (sliders). */
  onDrag?(widget: string, px: number, py: number): void;
  /** Released over the widget it was pressed on. */
  onClick?(widget: string, px: number, py: number): void;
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
const DESKTOP_DISTANCE_SCALE = 0.8;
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
  private readonly rayO = new Vector3();
  private readonly rayD = new Vector3();
  private readonly tmp = new Vector3();
  private readonly hit = createPointerHit();
  private readonly px = { x: 0, y: 0 };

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

  push(screen: UiScreen): void {
    const prev = this.top;
    if (prev !== null) {
      this.resetPointer(prev);
      prev.onExit?.();
      prev.panel.mesh.visible = false;
    }
    this.stack.push(screen);
    this.group.add(screen.panel.mesh);
    screen.panel.mesh.visible = true;
    screen.panel.markDirty();
    this.pendingPlace = true;
    screen.onEnter?.();
  }

  pop(): UiScreen | null {
    const s = this.stack.pop();
    if (s === undefined) return null;
    this.resetPointer(s);
    s.onExit?.();
    s.panel.mesh.removeFromParent();
    const next = this.top;
    if (next !== null) {
      this.group.add(next.panel.mesh);
      next.panel.mesh.visible = true;
      next.panel.markDirty();
      this.pendingPlace = true;
      next.onEnter?.();
    } else {
      this.pointer.hide();
    }
    return s;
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
    if (this.pendingPlace) this.place(screen);
    else this.trackLost(dt, screen);
    screen.tick?.(dt);
    screen.panel.update(dt);
    this.updatePointer(screen, actions, space);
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
    const yaw = yawOfForward(this.tmp);
    if (!Number.isNaN(yaw)) this.headYaw = yaw;
  }

  private place(screen: UiScreen): void {
    this.pendingPlace = false;
    this.lostFor = 0;
    const d = (screen.distance ?? DEFAULT_DISTANCE) * (this.desktop ? DESKTOP_DISTANCE_SCALE : 1);
    const yaw = this.headYaw;
    const m = screen.panel.mesh;
    m.position.set(this.headPos.x - Math.sin(yaw) * d, this.headPos.y - (this.desktop ? 0 : HEIGHT_DROP), this.headPos.z - Math.cos(yaw) * d);
    m.rotation.set(0, yaw, 0);
    m.scale.set(1, 1, 1);
    m.updateMatrixWorld(true);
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
    const onPanel = gotHit && this.hit.inside;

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
    if (p.selectPressed && onPanel && over !== null && this.pressed === null) {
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
          screen.onClick?.(w, this.px.x, this.px.y);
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

/** Greedy word wrap of `text` into at most `maxLines` lines of at most `maxW` px (uses the context's current font). */
export function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const t = cur === '' ? w : `${cur} ${w}`;
    if (cur !== '' && ctx.measureText(t).width > maxW) {
      lines.push(cur);
      cur = w;
      if (lines.length === maxLines) break;
    } else {
      cur = t;
    }
  }
  if (lines.length < maxLines && cur !== '') lines.push(cur);
  return lines;
}

// ---------------------------------------------------------------------------------------------------------------
// MenuPanel: shared canvas drawing + hover/press state of the menus

export interface MenuPanelOptions {
  widthPx: number;
  heightPx: number;
  widthM: number;
  distance?: number;
  maxHz?: number;
}

export abstract class MenuPanel extends Panel implements UiScreen {
  readonly distance: number | undefined;

  constructor(opts: MenuPanelOptions) {
    super({ widthPx: opts.widthPx, heightPx: opts.heightPx, widthM: opts.widthM, maxHz: opts.maxHz ?? 30, transparent: true, mipmaps: true });
    this.distance = opts.distance;
  }

  get panel(): Panel {
    return this;
  }

  /** Visual state of a widget `id`; derived widgets (`id:dec`, `id:inc`) count for their parent. */
  protected stateOf(id: string): WidgetState {
    if (this.pressed !== null && (this.pressed === id || this.pressed.startsWith(`${id}:`))) return 'press';
    if (this.hovered !== null && (this.hovered === id || this.hovered.startsWith(`${id}:`))) return 'hover';
    return 'normal';
  }

  /** Dark rounded panel with a glowing border and a centred title. */
  protected drawFrame(ctx: CanvasRenderingContext2D, title: string, titlePx = 56): void {
    const w = this.widthPx;
    const h = this.heightPx;
    ctx.fillStyle = 'rgba(8,12,20,0.94)';
    roundRect(ctx, 4, 4, w - 8, h - 8, 28);
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = UI_COLORS.border;
    ctx.stroke();
    ctx.fillStyle = UI_COLORS.text;
    ctx.font = font(titlePx);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, w / 2, 46);
  }

  /** Largest font size ≤ `px` at which `text` fits `maxW`. */
  protected fit(ctx: CanvasRenderingContext2D, text: string, maxW: number, px: number, bold = true): number {
    let size = px;
    ctx.font = font(size, bold);
    while (size > 16 && ctx.measureText(text).width > maxW) {
      size -= 2;
      ctx.font = font(size, bold);
    }
    return size;
  }

  /** Stepper row: dimmed label above the value, `<` `>` arrows at the sides. */
  protected drawChoice(ctx: CanvasRenderingContext2D, w: Widget, label: string, value: string, state: WidgetState, arrows = true): void {
    drawButton(ctx, w, '', state);
    const enabled = w.enabled !== false;
    const cy = w.y + w.h / 2;
    if (arrows && enabled) {
      ctx.fillStyle = UI_COLORS.accent;
      ctx.font = font(Math.min(64, w.h * 0.62));
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('<', w.x + w.h * 0.5, cy);
      ctx.fillText('>', w.x + w.w - w.h * 0.5, cy);
    }
    const inner = w.w - w.h * 2 - 8;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = enabled ? UI_COLORS.textDim : UI_COLORS.disabled;
    ctx.font = font(Math.min(30, w.h * 0.34));
    ctx.fillText(label, w.x + w.w / 2, w.y + w.h * 0.27);
    ctx.fillStyle = enabled ? UI_COLORS.text : UI_COLORS.disabled;
    ctx.font = font(this.fit(ctx, value, inner, Math.min(46, w.h * 0.5)));
    ctx.fillText(value, w.x + w.w / 2, w.y + w.h * 0.68);
  }

  /** Plain button with auto-shrunk label (primary = accent fill). */
  protected drawAction(ctx: CanvasRenderingContext2D, w: Widget, label: string, state: WidgetState, primary = false, danger = false): void {
    const enabled = w.enabled !== false;
    ctx.fillStyle = !enabled ? UI_COLORS.panel : state === 'press' ? UI_COLORS.press : state === 'hover' ? (danger ? '#8a2a2a' : UI_COLORS.hover)
      : danger ? '#5a1c1c' : primary ? UI_COLORS.accentDim : UI_COLORS.panelLight;
    roundRect(ctx, w.x, w.y, w.w, w.h, 14);
    ctx.fill();
    ctx.lineWidth = state === 'hover' ? 6 : 3;
    ctx.strokeStyle = !enabled ? UI_COLORS.disabled : danger ? UI_COLORS.danger : UI_COLORS.border;
    ctx.stroke();
    ctx.fillStyle = !enabled ? UI_COLORS.disabled : state === 'press' ? UI_COLORS.bgSolid : UI_COLORS.text;
    ctx.font = font(this.fit(ctx, label, w.w - 32, Math.min(52, w.h * 0.52)));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, w.x + w.w / 2, w.y + w.h / 2 + 2);
  }
}
