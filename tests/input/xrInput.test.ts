import { describe, expect, it } from 'vitest';
import { Group, Quaternion, Vector3, type Object3D } from 'three';
import { DEFAULT_SETTINGS, type Settings } from '../../src/config/settings';
import { XRInput, type XRInputHost } from '../../src/xr/XRInput';
import { xrBindingsFor } from '../../src/input/bindings';
import { Haptics } from '../../src/xr/haptics';
import type { Hand } from '../../src/core/types';

interface FakePad {
  buttons: { pressed: boolean; value: number }[];
  axes: number[];
}
function pad(): FakePad {
  return { buttons: Array.from({ length: 7 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0] };
}
function press(p: FakePad, i: number, v = true): void {
  p.buttons[i] = { pressed: v, value: v ? 1 : 0 };
}

function setup(over: Partial<Settings> = {}) {
  const rays = [new Group(), new Group()];
  const grips = [new Group(), new Group()];
  const host: XRInputHost = {
    getController: (i) => rays[i] as Object3D,
    getControllerGrip: (i) => grips[i] as Object3D,
    getReferenceSpace: () => null,
  };
  const settings: Settings = { ...DEFAULT_SETTINGS, ...over };
  const input = new XRInput(host, () => settings);
  const pads: Record<Hand, FakePad> = { left: pad(), right: pad() };
  const connect = (i: number, hand: Hand, extra: Record<string, unknown> = {}) => {
    rays[i].dispatchEvent({ type: 'connected', data: { handedness: hand, gamepad: pads[hand], ...extra } } as never);
  };
  connect(0, 'left');
  connect(1, 'right');
  return { input, pads, rays, grips, settings, connect };
}

describe('XRInput mapping, right-handed', () => {
  it('maps buttons per table', () => {
    const { input, pads } = setup();
    press(pads.right, 0);
    let a = input.sample(null, 0.011);
    expect(a.fireHeld && a.firePressed).toBe(true);
    a = input.sample(null, 0.011);
    expect(a.fireHeld).toBe(true);
    expect(a.firePressed).toBe(false);
    press(pads.right, 0, false);

    press(pads.right, 4); // A = jump
    a = input.sample(null, 0.011);
    expect(a.jumpPressed && a.jumpHeld).toBe(true);
    expect(a.scoreboardHeld).toBe(false);
    press(pads.right, 4, false);

    press(pads.left, 4); // X = scoreboard
    a = input.sample(null, 0.011);
    expect(a.scoreboardHeld).toBe(true);
    expect(a.jumpPressed).toBe(false);
    press(pads.left, 4, false);

    press(pads.left, 5); // Y = pause
    a = input.sample(null, 0.011);
    expect(a.pausePressed).toBe(true);
    expect(a.wheelHeld).toBe(false);
    press(pads.left, 5, false);

    press(pads.right, 1); // right grip = quick switch
    a = input.sample(null, 0.011);
    expect(a.quickSwitchPressed).toBe(true);
    expect(a.reloadPressed).toBe(false);
    press(pads.right, 1, false);

    press(pads.left, 1); // left grip = reload
    a = input.sample(null, 0.011);
    expect(a.reloadPressed).toBe(true);
    expect(a.quickSwitchPressed).toBe(false);
  });

  it('left stick moves (forward = stick up), deadzoned', () => {
    const { input, pads } = setup();
    pads.left.axes = [0, 0, 0.1, -0.1];
    expect(input.sample(null, 0.011).move.length()).toBe(0);
    pads.left.axes = [0, 0, 0, -1];
    const a = input.sample(null, 0.011);
    expect(a.move.y).toBeCloseTo(1);
    expect(a.move.x).toBeCloseTo(0);
    pads.left.axes = [0, 0, 1, 0];
    expect(input.sample(null, 0.011).move.x).toBeCloseTo(1);
  });
});

describe('XRInput mapping, left-handed (mirrored)', () => {
  it('swaps hands for every action', () => {
    const { input, pads } = setup({ dominantHand: 'left' });
    press(pads.left, 0);
    let a = input.sample(null, 0.011);
    expect(a.firePressed).toBe(true);
    press(pads.left, 0, false);
    press(pads.right, 0); // off-hand trigger does not fire
    a = input.sample(null, 0.011);
    expect(a.fireHeld).toBe(false);
    press(pads.right, 0, false);

    press(pads.left, 4); // X = jump
    a = input.sample(null, 0.011);
    expect(a.jumpPressed).toBe(true);
    press(pads.left, 4, false);
    press(pads.right, 4); // A = scoreboard
    a = input.sample(null, 0.011);
    expect(a.scoreboardHeld).toBe(true);
    press(pads.right, 4, false);
    press(pads.right, 5); // B = pause
    a = input.sample(null, 0.011);
    expect(a.pausePressed).toBe(true);
    press(pads.right, 5, false);
    press(pads.left, 5); // Y = wheel
    a = input.sample(null, 0.011);
    expect(a.wheelHeld).toBe(true);
    press(pads.left, 5, false);
    input.sample(null, 0.011);
    press(pads.left, 1); // left grip = quick switch
    a = input.sample(null, 0.011);
    expect(a.quickSwitchPressed).toBe(true);
    press(pads.left, 1, false);
    press(pads.right, 1); // right grip = reload
    a = input.sample(null, 0.011);
    expect(a.reloadPressed).toBe(true);
    press(pads.right, 1, false);

    pads.right.axes = [0, 0, 0, -1]; // right stick moves
    a = input.sample(null, 0.011);
    expect(a.move.y).toBeCloseTo(1);
  });

  it('bindings table mirrors', () => {
    expect(xrBindingsFor('right').moveHand).toBe('left');
    expect(xrBindingsFor('left').moveHand).toBe('right');
    expect(xrBindingsFor('left').dominantHand).toBe('left');
  });
});

describe('XRInput turning, wheel, cycle', () => {
  it('snap turn: stick right turns negative yaw once, re-arms', () => {
    const { input, pads } = setup();
    pads.right.axes = [0, 0, 0.95, 0];
    let a = input.sample(null, 0.011);
    expect(a.snapTurn).toBe(true);
    expect(a.turnDelta).toBeCloseTo(-Math.PI / 4);
    a = input.sample(null, 0.011);
    expect(a.turnDelta).toBe(0);
    expect(a.snapTurn).toBe(false);
    pads.right.axes = [0, 0, 0, 0];
    input.sample(null, 0.011);
    pads.right.axes = [0, 0, -0.95, 0];
    a = input.sample(null, 0.011);
    expect(a.turnDelta).toBeCloseTo(Math.PI / 4);
  });

  it('smooth turn scales with dt and respects deadzone 0.2', () => {
    const { input, pads } = setup({ turnMode: 'smooth', smoothTurnDegPerSec: 120 });
    pads.right.axes = [0, 0, 0.15, 0];
    expect(input.sample(null, 0.1).turnDelta).toBeCloseTo(0);
    pads.right.axes = [0, 0, 1, 0];
    const a = input.sample(null, 0.1);
    expect(a.turnDelta).toBeCloseTo(-(120 * Math.PI) / 180 * 0.1);
    expect(a.snapTurn).toBe(false);
  });

  it('flick up/down cycles weapons', () => {
    const { input, pads } = setup();
    pads.right.axes = [0, 0, 0, -0.95];
    expect(input.sample(null, 0.011).nextWeaponPressed).toBe(true);
    pads.right.axes = [0, 0, 0, 0];
    input.sample(null, 0.011);
    pads.right.axes = [0, 0, 0, 0.95];
    expect(input.sample(null, 0.011).prevWeaponPressed).toBe(true);
  });

  it('wheel suppresses turn and cycle; release selects the highlighted weapon', () => {
    const { input, pads } = setup();
    press(pads.right, 5);
    pads.right.axes = [0, 0, 0.95, 0]; // right → sector 1 of 5 (shotgun) at 90°? 90° is between sector 1 (72°) and 2 (144°)
    let a = input.sample(null, 0.011);
    expect(a.wheelHeld).toBe(true);
    expect(a.turnDelta).toBe(0);
    expect(a.snapTurn).toBe(false);
    pads.right.axes = [0, 0, 0, -0.95];
    a = input.sample(null, 0.011);
    expect(a.nextWeaponPressed).toBe(false);
    expect(a.wheelStick.y).toBeGreaterThan(0.8);
    // release with the stick up → sector 0 = pulse
    press(pads.right, 5, false);
    a = input.sample(null, 0.011);
    expect(a.wheelHeld).toBe(false);
    expect(a.selectWeapon).toBe('pulse');
    expect(input.sample(null, 0.011).selectWeapon).toBe(null);
  });

  it('wheel released inside the dead centre selects nothing', () => {
    const { input, pads } = setup();
    press(pads.right, 5);
    input.sample(null, 0.011);
    press(pads.right, 5, false);
    expect(input.sample(null, 0.011).selectWeapon).toBe(null);
  });
});

describe('XRInput sources and pointer', () => {
  it('ignores hand-tracking sources', () => {
    const rays = [new Group(), new Group()];
    const host: XRInputHost = { getController: (i) => rays[i], getControllerGrip: () => new Group(), getReferenceSpace: () => null };
    const input = new XRInput(host, () => DEFAULT_SETTINGS);
    rays[0].dispatchEvent({ type: 'connected', data: { handedness: 'left', hand: {}, gamepad: pad() } } as never);
    expect(input.isConnected('left')).toBe(false);
    expect(input.handTrackingOnly).toBe(true);
    rays[1].dispatchEvent({ type: 'connected', data: { handedness: 'right', gamepad: pad() } } as never);
    expect(input.handTrackingOnly).toBe(false);
  });

  it('identifies hands by handedness, not controller index', () => {
    const { input, rays, pads, settings } = setup();
    rays[1].dispatchEvent({ type: 'disconnected' } as never);
    rays[0].dispatchEvent({ type: 'disconnected' } as never);
    // reconnect swapped
    rays[0].dispatchEvent({ type: 'connected', data: { handedness: 'right', gamepad: pads.right } } as never);
    rays[1].dispatchEvent({ type: 'connected', data: { handedness: 'left', gamepad: pads.left } } as never);
    rays[0].position.set(1, 1, -1);
    rays[1].position.set(-1, 1, -1);
    void settings;
    const a = input.sample(null, 0.011);
    expect(a.aim.valid).toBe(true);
    expect(a.aim.origin.x).toBe(1); // right-handed: dominant = right = index 0 now
  });

  it('pointer follows the last trigger pulled', () => {
    const { input, pads, rays } = setup();
    rays[0].position.set(-0.3, 1, -0.2);
    rays[1].position.set(0.3, 1, -0.2);
    let a = input.sample(null, 0.011);
    expect(a.pointer.hand).toBe('right');
    press(pads.left, 0);
    a = input.sample(null, 0.011);
    expect(a.pointer.hand).toBe('left');
    expect(a.pointer.selectPressed).toBe(true);
    expect(a.pointer.origin.x).toBeCloseTo(-0.3);
    a = input.sample(null, 0.011);
    expect(a.pointer.selectPressed).toBe(false);
    expect(a.pointer.selectHeld).toBe(true);
    press(pads.left, 0, false);
    press(pads.right, 0);
    a = input.sample(null, 0.011);
    expect(a.pointer.hand).toBe('right');
  });

  it('move basis follows the off-hand controller or the head', () => {
    const { input, rays, settings } = setup();
    // off-hand (left, index 0) rotated 90° left about Y → forward = (-1,0,0) → yaw = π/2
    rays[0].quaternion.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
    expect(input.sample(null, 0.011).moveBasisYaw).toBeCloseTo(Math.PI / 2);
    settings.moveDirection = 'head';
    expect(input.sample(null, 0.011).moveBasisYaw).toBe(0); // no head pose
    void Quaternion;
  });

  it('aim ray is the dominant controller target ray in tracking space', () => {
    const { input, rays } = setup();
    rays[1].position.set(0.2, 1.2, -0.3);
    rays[1].quaternion.setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2); // pitch up
    const a = input.sample(null, 0.011);
    expect(a.aim.direction.y).toBeCloseTo(1);
    expect(a.aim.origin.y).toBeCloseTo(1.2);
  });
});

describe('Haptics', () => {
  it('scales by settings and tolerates missing actuators', () => {
    const calls: [number, number][] = [];
    const gp = { hapticActuators: [{ pulse: (v: number, ms: number) => (calls.push([v, ms]), Promise.resolve(true)) }] } as unknown as Gamepad;
    const h = new Haptics((hand) => (hand === 'right' ? gp : null), () => ({ haptics: 0.5 }));
    h.pulse('right', 0.8, 40);
    h.pulse('left', 1, 10);
    expect(calls).toEqual([[0.4, 40]]);
    const off = new Haptics(() => gp, () => ({ haptics: 0 }));
    off.pulse('right', 1, 10);
    expect(calls.length).toBe(1);
  });
});
