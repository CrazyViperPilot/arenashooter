// Controller and keyboard binding tables (ARCHITECTURE §6.5). XR bindings are expressed relative to the dominant hand,
// so left-handed mirroring is just swapping which physical hand is "dominant".
import type { Hand } from '../core/types';

/** xr-standard gamepad layout (Quest Touch Plus). */
export const XR_BUTTON = { trigger: 0, squeeze: 1, stick: 3, primary: 4, secondary: 5 } as const; // primary = A/X, secondary = B/Y
export const XR_AXIS = { x: 2, y: 3, touchpadX: 0, touchpadY: 1 } as const;

export interface XRBindings {
  /** Hand whose stick moves. */
  moveHand: Hand;
  /** Hand whose stick turns / cycles weapons / drives the wheel; also fires, jumps, quick-switches. */
  dominantHand: Hand;
  offhandHand: Hand;
  // Dominant hand
  fireButton: number;
  jumpButton: number;
  wheelButton: number;
  quickSwitchButton: number;
  // Off hand
  reloadButton: number;
  scoreboardButton: number;
  pauseButton: number;
}

export function otherHand(h: Hand): Hand {
  return h === 'left' ? 'right' : 'left';
}

function makeBindings(dominant: Hand): Readonly<XRBindings> {
  return Object.freeze({
    dominantHand: dominant,
    offhandHand: otherHand(dominant),
    moveHand: otherHand(dominant),
    fireButton: XR_BUTTON.trigger,
    jumpButton: XR_BUTTON.primary,
    wheelButton: XR_BUTTON.secondary,
    quickSwitchButton: XR_BUTTON.squeeze,
    reloadButton: XR_BUTTON.squeeze,
    scoreboardButton: XR_BUTTON.primary,
    pauseButton: XR_BUTTON.secondary,
  });
}
const BINDINGS: Readonly<Record<Hand, Readonly<XRBindings>>> = { right: makeBindings('right'), left: makeBindings('left') };

/**
 * Right-handed: jump A, wheel B, quick right grip, reload left grip, scoreboard X, pause Y. Left-handed mirrors all of it.
 * Returns a shared frozen table (called every XR frame: no allocation).
 */
export function xrBindingsFor(dominant: Hand): Readonly<XRBindings> {
  return BINDINGS[dominant];
}

export const DESKTOP_KEYS = {
  forward: 'KeyW',
  back: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  jump: 'Space',
  quickSwitch: 'KeyQ',
  reload: 'KeyR',
  scoreboard: 'Tab',
  pause: 'Escape',
  weapons: ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'],
} as const;

export const MOUSE_LEFT = 0;
/** Radians of turn per pixel of mouse movement at sensitivity 1. */
export const MOUSE_RAD_PER_PIXEL = 0.0022;
export const DESKTOP_EYE_HEIGHT = 1.6;
export const DESKTOP_MAX_PITCH = (89 * Math.PI) / 180;
