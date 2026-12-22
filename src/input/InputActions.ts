// Per-render-frame input abstraction (ARCHITECTURE §4.3). All poses are in tracking space.
import { Quaternion, Vector2, Vector3 } from 'three';
import type { Hand, WeaponId } from '../core/types';

export interface TrackedPose {
  readonly position: Vector3;
  readonly quaternion: Quaternion;
  valid: boolean;
}
export interface TrackedRay {
  readonly origin: Vector3;
  readonly direction: Vector3;
  valid: boolean;
}
export type PointerRay = TrackedRay & { hand: Hand | 'mouse'; selectPressed: boolean; selectHeld: boolean };

export interface InputActions {
  source: 'desktop' | 'xr';
  // Locomotion / turning
  readonly move: Vector2; // x = strafe right, y = forward; deadzoned, |v| ≤ 1
  moveBasisYaw: number; // tracking-space yaw of the locomotion reference (head or off-hand controller)
  turnDelta: number; // rad to turn this frame (snap step, smooth-turn rate × dt, desktop mouse X)
  snapTurn: boolean; // turnDelta came from a snap
  gazeTurnDelta: number; // XR, moveDirection 'head': rad to turn towards the gaze this frame; applied only while the player can move
  pitchDelta: number; // desktop only (mouse Y); XR: 0
  // Held
  fireHeld: boolean;
  jumpHeld: boolean;
  wheelHeld: boolean;
  scoreboardHeld: boolean;
  // Edges (true only in the frame they happened)
  firePressed: boolean;
  jumpPressed: boolean;
  quickSwitchPressed: boolean;
  reloadPressed: boolean;
  nextWeaponPressed: boolean;
  prevWeaponPressed: boolean;
  pausePressed: boolean;
  selectWeapon: WeaponId | null; // desktop 1–5 or weapon-wheel release
  readonly wheelStick: Vector2; // dominant stick while wheelHeld (for the wheel highlight)
  // Poses (tracking space)
  readonly head: TrackedPose;
  readonly aim: TrackedRay; // XR: dominant controller target ray; desktop: camera forward
  readonly dominantGrip: TrackedPose;
  readonly offhandGrip: TrackedPose;
  // UI pointer (menus). XR: last hand that pulled its trigger; desktop: mouse ray. Tracking space.
  readonly pointer: PointerRay;
}

function pose(): TrackedPose {
  return { position: new Vector3(), quaternion: new Quaternion(), valid: false };
}
function ray(): TrackedRay {
  return { origin: new Vector3(), direction: new Vector3(0, 0, -1), valid: false };
}

export function createInputActions(): InputActions {
  return {
    source: 'desktop',
    move: new Vector2(),
    moveBasisYaw: 0,
    turnDelta: 0,
    snapTurn: false,
    gazeTurnDelta: 0,
    pitchDelta: 0,
    fireHeld: false,
    jumpHeld: false,
    wheelHeld: false,
    scoreboardHeld: false,
    firePressed: false,
    jumpPressed: false,
    quickSwitchPressed: false,
    reloadPressed: false,
    nextWeaponPressed: false,
    prevWeaponPressed: false,
    pausePressed: false,
    selectWeapon: null,
    wheelStick: new Vector2(),
    head: pose(),
    aim: ray(),
    dominantGrip: pose(),
    offhandGrip: pose(),
    pointer: { origin: new Vector3(), direction: new Vector3(0, 0, -1), valid: false, hand: 'mouse', selectPressed: false, selectHeld: false },
  };
}

/** Clears edge fields, turnDelta (+ snapTurn), gazeTurnDelta, pitchDelta, selectWeapon and pointer.selectPressed. */
export function resetFrameEdges(a: InputActions): void {
  a.firePressed = false;
  a.jumpPressed = false;
  a.quickSwitchPressed = false;
  a.reloadPressed = false;
  a.nextWeaponPressed = false;
  a.prevWeaponPressed = false;
  a.pausePressed = false;
  a.selectWeapon = null;
  a.turnDelta = 0;
  a.snapTurn = false;
  a.gazeTurnDelta = 0;
  a.pitchDelta = 0;
  a.pointer.selectPressed = false;
}
