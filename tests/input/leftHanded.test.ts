// Left-handed end-to-end through the input layer (T5.3, ARCHITECTURE §6.5): moving with the right stick, turning /
// cycling / wheel on the left stick, aim and pointer from the left hand, off-hand controller for the move basis.
import { describe, expect, it } from 'vitest';
import { Group, Quaternion, Vector3, type Object3D } from 'three';
import { DEFAULT_SETTINGS, type Settings } from '../../src/config/settings';
import { XRInput, type XRInputHost } from '../../src/xr/XRInput';
import type { Hand } from '../../src/core/types';

interface FakePad { buttons: { pressed: boolean; value: number }[]; axes: number[] }
const pad = (): FakePad => ({ buttons: Array.from({ length: 7 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0] });

function setup(over: Partial<Settings>) {
  const rays = [new Group(), new Group()];
  const grips = [new Group(), new Group()];
  const host: XRInputHost = { getController: (i) => rays[i] as Object3D, getControllerGrip: (i) => grips[i] as Object3D, getReferenceSpace: () => null };
  const settings: Settings = { ...DEFAULT_SETTINGS, ...over };
  const input = new XRInput(host, () => settings);
  const pads: Record<Hand, FakePad> = { left: pad(), right: pad() };
  rays[0]!.dispatchEvent({ type: 'connected', data: { handedness: 'left', gamepad: pads.left } } as never);
  rays[1]!.dispatchEvent({ type: 'connected', data: { handedness: 'right', gamepad: pads.right } } as never);
  return { input, pads, rays, settings };
}

describe('left-handed sticks and poses', () => {
  it('right stick moves, left stick turns; the right-handed mapping is the exact mirror', () => {
    for (const dom of ['right', 'left'] as const) {
      const { input, pads } = setup({ dominantHand: dom });
      const moveHand: Hand = dom === 'right' ? 'left' : 'right';
      pads[moveHand].axes = [0, 0, 0, -1]; // stick forward
      let a = input.sample(null, 0.011);
      expect(a.move.y, dom).toBeCloseTo(1, 5);
      expect(a.turnDelta).toBe(0);
      pads[moveHand].axes = [0, 0, 0, 0];
      pads[dom].axes = [0, 0, 1, 0]; // dominant stick right = snap turn right (negative yaw)
      a = input.sample(null, 0.011);
      expect(a.snapTurn, dom).toBe(true);
      expect(a.turnDelta, dom).toBeCloseTo(-Math.PI / 4, 6);
      expect(a.move.length(), dom).toBe(0);
    }
  });

  it('smooth turn and weapon-cycle flicks come from the left stick when left-handed', () => {
    const { input, pads } = setup({ dominantHand: 'left', turnMode: 'smooth' });
    pads.left.axes = [0, 0, 1, 0];
    let a = input.sample(null, 0.1);
    expect(a.turnDelta).toBeCloseTo(-(120 * Math.PI) / 180 * 0.1, 6);
    pads.left.axes = [0, 0, 0, -1]; // flick up
    a = input.sample(null, 0.011);
    expect(a.nextWeaponPressed).toBe(true);
    pads.right.axes = [0, 0, 0, 1]; // the off-hand stick never cycles
    pads.left.axes = [0, 0, 0, 0];
    a = input.sample(null, 0.011);
    expect(a.prevWeaponPressed).toBe(false);
  });

  it('aim and wheel use the left controller; the off-hand controller does not steer the move basis', () => {
    const { input, pads, rays } = setup({ dominantHand: 'left' });
    rays[0]!.position.set(-0.3, 1.2, -0.2); // left ray (index 0)
    rays[0]!.visible = true;
    rays[1]!.visible = true;
    rays[1]!.quaternion.copy(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -Math.PI / 2)); // right hand faces +X
    pads.left.buttons[5] = { pressed: true, value: 1 }; // Y = wheel (dominant secondary)
    pads.left.axes = [0, 0, 0.9, 0];
    const a = input.sample(null, 0.011);
    expect(a.aim.valid).toBe(true);
    expect(a.aim.origin.x).toBeCloseTo(-0.3);
    expect(a.wheelHeld).toBe(true);
    expect(a.wheelStick.x).toBeGreaterThan(0.5);
    expect(a.moveBasisYaw).toBe(0); // gaze basis, no head pose
  });
});
