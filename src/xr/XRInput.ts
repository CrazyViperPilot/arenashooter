// XR controllers → InputActions (ARCHITECTURE §4.3, §6.1, §6.4, §6.5). All poses are in tracking space.
import { Vector2, Vector3, type Object3D, type Quaternion } from 'three';
import type { Settings } from '../config/settings';
import { yawOf } from '../core/math';
import { WEAPON_ORDER, type Hand } from '../core/types';
import { createInputActions, resetFrameEdges, type InputActions, type TrackedPose } from '../input/InputActions';
import { xrBindingsFor, XR_AXIS, XR_BUTTON } from '../input/bindings';
import { GAZE_TURN_SPEED, GazeTurnState, handHeadingYaw } from '../input/gazeTurn';
import { FlickState, SnapTurnState, MOVE_DEADZONE, SMOOTH_TURN_DEADZONE, applyRadialDeadzone } from '../input/stick';
import { wheelSectorFromStick } from '../input/wheel';

/** What XRInput needs from three's WebXRManager (structurally satisfied by `renderer.xr`). */
export interface XRInputHost {
  getController(index: number): Object3D;
  getControllerGrip(index: number): Object3D;
  getReferenceSpace(): XRReferenceSpace | null;
  getFrame?(): XRFrame | null;
  getCamera?(): { position: Vector3; quaternion: Quaternion; cameras?: readonly unknown[] };
}

type InputSettings = Pick<Settings, 'dominantHand' | 'jumpButton' | 'turnMode' | 'snapAngleDeg' | 'smoothTurnDegPerSec' | 'moveDirection'>;

interface HandState {
  connected: boolean;
  gamepad: Gamepad | null;
  prevTrigger: boolean;
  prevSqueeze: boolean;
  prevPrimary: boolean;
  prevSecondary: boolean;
  prevPointerTrigger: boolean;
}

function newHand(): HandState {
  return { connected: false, gamepad: null, prevTrigger: false, prevSqueeze: false, prevPrimary: false, prevSecondary: false, prevPointerTrigger: false };
}

function prevOf(h: HandState, button: number): boolean {
  if (button === XR_BUTTON.trigger) return h.prevTrigger;
  if (button === XR_BUTTON.squeeze) return h.prevSqueeze;
  if (button === XR_BUTTON.primary) return h.prevPrimary;
  return h.prevSecondary;
}

function savePrevButtons(h: HandState): void {
  const gp = h.gamepad;
  h.prevTrigger = btn(gp, XR_BUTTON.trigger);
  h.prevSqueeze = btn(gp, XR_BUTTON.squeeze);
  h.prevPrimary = btn(gp, XR_BUTTON.primary);
  h.prevSecondary = btn(gp, XR_BUTTON.secondary);
}

const FORWARD = new Vector3(0, 0, -1);
const HANDS: readonly Hand[] = ['left', 'right'];
const HEAD_FWD_EPS_SQ = 1e-6;

export class XRInput {
  readonly actions: InputActions = createInputActions();
  /** True when only hand-tracking sources are present (show "Please use your controllers"). */
  handTrackingOnly = false;

  private readonly hands: Record<Hand, HandState> = { left: newHand(), right: newHand() };
  /** Controller index (0/1) → hand, assigned from `connected` events. -1 = none. */
  private readonly indexHand: (Hand | null)[] = [null, null];
  private readonly rays: Object3D[];
  private readonly grips: Object3D[];
  private readonly snap = new SnapTurnState();
  private readonly flick = new FlickState();
  private readonly gazeTurn = new GazeTurnState();
  private readonly dz = new Vector2();
  private readonly tmpV = new Vector3();
  private lastHeadYaw = 0;
  private pointerHand: Hand | null = null;
  private wheelWasHeld = false;
  private readonly cleanup: (() => void)[] = [];
  private hasHand = false;
  private hasController = false;

  constructor(
    private readonly host: XRInputHost,
    private readonly getSettings: () => InputSettings,
  ) {
    this.actions.source = 'xr';
    this.rays = [host.getController(0), host.getController(1)];
    this.grips = [host.getControllerGrip(0), host.getControllerGrip(1)];
    for (let i = 0; i < 2; i++) {
      const ray = this.rays[i];
      const onConnected = (e: unknown): void => this.onConnected(i, (e as { data?: XRInputSource }).data);
      const onDisconnected = (): void => this.onDisconnected(i);
      ray.addEventListener('connected' as never, onConnected as never);
      ray.addEventListener('disconnected' as never, onDisconnected as never);
      this.cleanup.push(() => {
        ray.removeEventListener('connected' as never, onConnected as never);
        ray.removeEventListener('disconnected' as never, onDisconnected as never);
      });
    }
  }

  dispose(): void {
    for (const c of this.cleanup) c();
    this.cleanup.length = 0;
  }

  /** Gamepad of a hand for haptics; null when not connected. */
  gamepad(hand: Hand): Gamepad | null {
    return this.hands[hand].gamepad;
  }

  isConnected(hand: Hand): boolean {
    return this.hands[hand].connected;
  }

  private onConnected(index: number, data: XRInputSource | undefined): void {
    if (!data) return;
    // Hand-tracking sources are ignored for gameplay.
    if (data.hand) {
      this.hasHand = true;
      this.handTrackingOnly = !this.hasController;
      return;
    }
    const hand = data.handedness;
    if (hand !== 'left' && hand !== 'right') return;
    this.indexHand[index] = hand;
    const s = this.hands[hand];
    s.connected = true;
    s.gamepad = data.gamepad ?? null;
    this.hasController = true;
    this.handTrackingOnly = false;
  }

  private onDisconnected(index: number): void {
    const hand = this.indexHand[index];
    this.indexHand[index] = null;
    if (hand) {
      this.hands[hand] = newHand();
      if (this.pointerHand === hand) this.pointerHand = null;
    }
    this.hasController = this.hands.left.connected || this.hands.right.connected;
    if (!this.hasController && this.hasHand) this.handTrackingOnly = true;
  }

  private rayOf(hand: Hand): Object3D | null {
    const i = this.indexHand.indexOf(hand);
    return i < 0 ? null : this.rays[i];
  }
  private gripOf(hand: Hand): Object3D | null {
    const i = this.indexHand.indexOf(hand);
    return i < 0 ? null : this.grips[i];
  }

  /** Sample the controllers. Call once per XR frame; returns the (reused) InputActions. */
  sample(frame: XRFrame | null, dt: number): InputActions {
    const a = this.actions;
    resetFrameEdges(a);
    const s = this.getSettings();
    const b = xrBindingsFor(s.dominantHand, s.jumpButton);

    this.sampleHead(frame, a.head);
    this.samplePoses(b.dominantHand, b.offhandHand);

    const dom = this.hands[b.dominantHand];
    const off = this.hands[b.offhandHand];
    const jumpHand = this.hands[b.jumpHand];
    const domGp = dom.gamepad;
    const offGp = off.gamepad;

    // Buttons
    const domTrigger = btn(domGp, b.fireButton);
    const jumpDown = btn(jumpHand.gamepad, b.jumpButton);
    const domWheel = btn(domGp, b.wheelButton);
    const domQuick = btn(domGp, b.quickSwitchButton);
    const offReload = btn(offGp, b.reloadButton);
    const offScore = btn(offGp, b.scoreboardButton);
    const offPause = btn(offGp, b.pauseButton);

    a.fireHeld = domTrigger;
    a.firePressed = domTrigger && !prevOf(dom, b.fireButton);
    a.jumpHeld = jumpDown;
    a.jumpPressed = jumpDown && !prevOf(jumpHand, b.jumpButton);
    a.quickSwitchPressed = domQuick && !prevOf(dom, b.quickSwitchButton);
    a.reloadPressed = offReload && !prevOf(off, b.reloadButton);
    a.scoreboardHeld = offScore;
    a.pausePressed = offPause && !prevOf(off, b.pauseButton);
    a.wheelHeld = domWheel;

    savePrevButtons(dom);
    savePrevButtons(off);

    // Locomotion: off-hand stick
    if (offGp) {
      applyRadialDeadzone(axis(offGp, XR_AXIS.x), -axis(offGp, XR_AXIS.y), MOVE_DEADZONE, this.dz);
      a.move.copy(this.dz);
    } else {
      a.move.set(0, 0);
    }
    // Gaze basis from horizontal head forward (keeps last valid yaw when looking straight up/down or on a dropped pose).
    // PlayerCommandBuilder swaps in the body heading when `moveDirection` is 'stick'.
    if (a.head.valid) {
      this.tmpV.copy(FORWARD).applyQuaternion(a.head.quaternion);
      if (this.tmpV.x * this.tmpV.x + this.tmpV.z * this.tmpV.z > HEAD_FWD_EPS_SQ) {
        this.lastHeadYaw = yawOf(this.tmpV.x, this.tmpV.z);
      }
    }
    a.moveBasisYaw = this.lastHeadYaw;

    // Turn towards the gaze while running forward. Sampled in every mode, so the controller's resting angle is known.
    const offRay = this.rayOf(b.offhandHand);
    const gazeTurn = this.gazeTurn.update(
      a.head.valid ? this.lastHeadYaw : null,
      offRay && offRay.visible ? handHeadingYaw(offRay.quaternion) : null,
      a.move.y,
      (GAZE_TURN_SPEED * s.smoothTurnDegPerSec * Math.PI) / 180,
      dt,
    );
    if (s.moveDirection === 'head' && !a.wheelHeld) a.gazeTurnDelta = gazeTurn;
    else this.gazeTurn.stop();

    // Dominant stick: wheel, snap/smooth turn, weapon cycle
    let rawX = 0;
    let rawY = 0;
    if (domGp) {
      rawX = axis(domGp, XR_AXIS.x);
      rawY = -axis(domGp, XR_AXIS.y);
    }
    applyRadialDeadzone(rawX, rawY, MOVE_DEADZONE, this.dz);
    const sx = this.dz.x;
    const sy = this.dz.y;

    if (a.wheelHeld) {
      a.wheelStick.set(sx, sy);
      // The stick drives the wheel: no turning, no cycling; keep both state machines disarmed-neutral.
      this.snap.reset();
      this.flick.reset();
    } else {
      a.wheelStick.set(0, 0);
      if (this.wheelWasHeld) {
        // Released: confirm the highlighted sector (stick position of the previous frame is the last highlight).
        const sector = wheelSectorFromStick(this.lastWheelX, this.lastWheelY, WEAPON_ORDER.length);
        if (sector >= 0) a.selectWeapon = WEAPON_ORDER[sector];
      }
      // Turning
      if (s.turnMode === 'snap') {
        const dir = this.snap.update(sx, sy);
        if (dir !== 0) {
          a.turnDelta = -dir * ((s.snapAngleDeg * Math.PI) / 180);
          a.snapTurn = true;
        }
      } else {
        applyRadialDeadzone(rawX, rawY, SMOOTH_TURN_DEADZONE, this.dz);
        a.turnDelta = -this.dz.x * ((s.smoothTurnDegPerSec * Math.PI) / 180) * dt;
      }
      // Weapon cycle flick
      const f = this.flick.update(sx, sy);
      if (f > 0) a.nextWeaponPressed = true;
      else if (f < 0) a.prevWeaponPressed = true;
    }
    this.lastWheelX = a.wheelStick.x;
    this.lastWheelY = a.wheelStick.y;
    this.wheelWasHeld = a.wheelHeld;

    this.samplePointer(b.dominantHand);
    return a;
  }

  private lastWheelX = 0;
  private lastWheelY = 0;

  private sampleHead(frame: XRFrame | null, out: TrackedPose): void {
    out.valid = false;
    const f = frame ?? this.host.getFrame?.() ?? null;
    if (f) {
      const ref = this.host.getReferenceSpace();
      if (ref) {
        try {
          const pose = f.getViewerPose(ref);
          const t = pose?.transform ?? pose?.views?.[0]?.transform;
          if (t) {
            out.position.set(t.position.x, t.position.y, t.position.z);
            out.quaternion.set(t.orientation.x, t.orientation.y, t.orientation.z, t.orientation.w);
            out.valid = true;
            return;
          }
        } catch {
          // Fall through to Three's XR camera below.
        }
      }
    }
    const cam = this.host.getCamera?.();
    if (cam && (cam.cameras === undefined || cam.cameras.length > 0)) {
      out.position.copy(cam.position);
      out.quaternion.copy(cam.quaternion);
      out.valid = true;
    }
  }

  private samplePoses(dominant: Hand, offhand: Hand): void {
    const a = this.actions;
    const dRay = this.rayOf(dominant);
    const dGrip = this.gripOf(dominant);
    const oGrip = this.gripOf(offhand);

    if (dRay && dRay.visible) {
      a.aim.origin.copy(dRay.position);
      a.aim.direction.copy(FORWARD).applyQuaternion(dRay.quaternion).normalize();
      a.aim.valid = true;
    } else {
      a.aim.valid = false;
    }
    copyPose(dGrip, a.dominantGrip);
    copyPose(oGrip, a.offhandGrip);
  }

  private samplePointer(dominant: Hand): void {
    const a = this.actions;
    const p = a.pointer;
    // The hand whose trigger was pulled last becomes the pointer; default to the dominant hand.
    let pulled: Hand | null = null;
    for (let hi = 0; hi < HANDS.length; hi++) {
      const h = HANDS[hi]!;
      const st = this.hands[h];
      const down = btn(st.gamepad, 0);
      if (down && !st.prevPointerTrigger) pulled = h;
      st.prevPointerTrigger = down;
    }
    if (pulled) this.pointerHand = pulled;
    const hand = this.pointerHand ?? dominant;
    const ray = this.rayOf(hand);
    p.hand = hand;
    if (ray && ray.visible) {
      p.origin.copy(ray.position);
      p.direction.copy(FORWARD).applyQuaternion(ray.quaternion).normalize();
      p.valid = true;
    } else {
      p.valid = false;
    }
    const held = btn(this.hands[hand].gamepad, 0);
    p.selectHeld = held;
    p.selectPressed = pulled === hand;
  }
}

function btn(gp: Gamepad | null, index: number): boolean {
  if (!gp) return false;
  const b = gp.buttons[index];
  return b !== undefined && b.pressed;
}

function axis(gp: Gamepad, index: number): number {
  // xr-standard: axes 2/3 are the thumbstick; fall back to 0/1 for controllers that expose only one pair.
  if (gp.axes.length >= 4) return gp.axes[index] ?? 0;
  return gp.axes[index - 2] ?? 0;
}

function copyPose(src: Object3D | null, out: TrackedPose): void {
  if (src && src.visible) {
    out.position.copy(src.position);
    out.quaternion.copy(src.quaternion);
    out.valid = true;
  } else {
    out.valid = false;
  }
}
