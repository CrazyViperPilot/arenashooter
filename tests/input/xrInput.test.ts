import { describe, expect, it } from 'vitest';
import { Euler, Group, Quaternion, Vector3, type Object3D } from 'three';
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

function setup(over: Partial<Settings> = {}, hostOver: Partial<XRInputHost> = {}) {
  const rays = [new Group(), new Group()];
  const grips = [new Group(), new Group()];
  const host: XRInputHost = {
    getController: (i) => rays[i] as Object3D,
    getControllerGrip: (i) => grips[i] as Object3D,
    getReferenceSpace: () => null,
    ...hostOver,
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

  it('jumpButton=offhandTrigger binds jump to left trigger (mirrored to right trigger left-handed)', () => {
    const rh = setup({ dominantHand: 'right', jumpButton: 'offhandTrigger' });
    press(rh.pads.right, 4); // A does not jump
    expect(rh.input.sample(null, 0.011).jumpPressed).toBe(false);
    press(rh.pads.right, 4, false);

    press(rh.pads.left, 0); // left index trigger = jump
    let a = rh.input.sample(null, 0.011);
    expect(a.jumpPressed && a.jumpHeld).toBe(true);
    expect(a.fireHeld).toBe(false);
    a = rh.input.sample(null, 0.011);
    expect(a.jumpPressed).toBe(false);
    expect(a.jumpHeld).toBe(true);
    press(rh.pads.left, 0, false);

    press(rh.pads.right, 1); // right grip still quick-switches
    expect(rh.input.sample(null, 0.011).quickSwitchPressed).toBe(true);

    const lh = setup({ dominantHand: 'left', jumpButton: 'offhandTrigger' });
    press(lh.pads.right, 0); // right trigger jumps when left-handed
    a = lh.input.sample(null, 0.011);
    expect(a.jumpPressed && a.jumpHeld).toBe(true);
    expect(a.fireHeld).toBe(false);
  });

  it('jumpButton=dominantGrip binds jump to right grip and swaps quick-switch to A (mirrored left-handed)', () => {
    const rh = setup({ dominantHand: 'right', jumpButton: 'dominantGrip' });
    press(rh.pads.right, 1); // right middle-finger grip = jump, NOT quick-switch
    let a = rh.input.sample(null, 0.011);
    expect(a.jumpPressed && a.jumpHeld).toBe(true);
    expect(a.quickSwitchPressed).toBe(false);
    a = rh.input.sample(null, 0.011);
    expect(a.jumpPressed).toBe(false);
    expect(a.jumpHeld).toBe(true);
    press(rh.pads.right, 1, false);

    press(rh.pads.right, 4); // A = quick-switch, NOT jump
    a = rh.input.sample(null, 0.011);
    expect(a.quickSwitchPressed).toBe(true);
    expect(a.jumpPressed || a.jumpHeld).toBe(false);

    const lh = setup({ dominantHand: 'left', jumpButton: 'dominantGrip' });
    press(lh.pads.left, 1); // left grip = jump
    a = lh.input.sample(null, 0.011);
    expect(a.jumpPressed && a.jumpHeld).toBe(true);
    expect(a.quickSwitchPressed).toBe(false);
    press(lh.pads.left, 1, false);
    press(lh.pads.left, 4); // X = quick-switch
    a = lh.input.sample(null, 0.011);
    expect(a.quickSwitchPressed).toBe(true);
    expect(a.jumpPressed).toBe(false);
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
    expect(xrBindingsFor('right', 'offhandTrigger').jumpHand).toBe('left');
    expect(xrBindingsFor('left', 'offhandTrigger').jumpHand).toBe('right');
    expect(xrBindingsFor('right', 'dominantGrip').jumpHand).toBe('right');
    expect(xrBindingsFor('left', 'dominantGrip').jumpHand).toBe('left');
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

  it('move basis is the gaze, not the off-hand controller', () => {
    const { input, rays } = setup();
    rays[0].quaternion.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
    expect(input.sample(null, 0.011).moveBasisYaw).toBe(0); // no head pose
  });

  describe('gaze turn', () => {
    /** Looks straight ahead for a second, then 50° to the left with the move stick at (0, 1); returns the turn in 1 s. */
    function lookLeft(over: Partial<Settings>, opts: { wheel?: boolean; bodyTurn?: boolean } = {}): { gaze: number; stick: number } {
      const cam = { position: new Vector3(0, 1.6, 0), quaternion: new Quaternion() };
      const { input, pads, rays } = setup(over, { getCamera: () => cam });
      const lefty = over.dominantHand === 'left';
      const off = lefty ? 1 : 0; // ray index of the off hand
      for (let i = 0; i < 72; i++) input.sample(null, 1 / 72);
      const yaw = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (50 * Math.PI) / 180);
      cam.quaternion.copy(yaw);
      if (opts.bodyTurn) rays[off].quaternion.copy(yaw);
      pads[lefty ? 'right' : 'left'].axes[3] = -1;
      if (opts.wheel) press(pads.right, 5);
      const sum = { gaze: 0, stick: 0 };
      for (let i = 0; i < 72; i++) {
        const a = input.sample(null, 1 / 72);
        sum.gaze += a.gazeTurnDelta;
        sum.stick += a.turnDelta;
      }
      return sum;
    }

    it("'head' turns towards the gaze, separately from the turn stick, for both handednesses", () => {
      expect(lookLeft({ moveDirection: 'head' }).gaze).toBeGreaterThan(0.6);
      expect(lookLeft({ moveDirection: 'head' }).stick).toBeCloseTo(0);
      expect(lookLeft({ moveDirection: 'head', dominantHand: 'left' }).gaze).toBeGreaterThan(0.6);
    });

    it('keeps up with a fast game: a target 60° aside is ahead again within 0.5 s at the default turn speed', () => {
      const cam = { position: new Vector3(0, 1.6, 0), quaternion: new Quaternion() };
      const { input, pads } = setup({ moveDirection: 'head' }, { getCamera: () => cam });
      for (let i = 0; i < 72; i++) input.sample(null, 1 / 72);
      pads.left.axes[3] = -1;
      let head = (60 * Math.PI) / 180;
      let t = 0;
      while (head > (10 * Math.PI) / 180 && t < 3) {
        cam.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), head); // the head stays on the target
        head -= input.sample(null, 1 / 72).gazeTurnDelta;
        t += 1 / 72;
      }
      expect(t).toBeLessThan(0.5);
    });

    it('follows the turn speed setting', () => {
      const slow = lookLeft({ moveDirection: 'head', smoothTurnDegPerSec: 60 }).gaze;
      expect(lookLeft({ moveDirection: 'head', smoothTurnDegPerSec: 180 }).gaze / slow).toBeCloseTo(3, 1);
    });

    it('does nothing for a real body turn, in the other modes or while the weapon wheel is open', () => {
      expect(lookLeft({ moveDirection: 'head' }, { bodyTurn: true }).gaze).toBe(0);
      expect(lookLeft({ moveDirection: 'stick' }).gaze).toBe(0);
      expect(lookLeft({ moveDirection: 'headFixed' }).gaze).toBe(0);
      expect(lookLeft({ moveDirection: 'head' }, { wheel: true }).gaze).toBe(0);
    });
  });

  it('head pose samples from XRFrame, host.getFrame() or host.getCamera() and keeps yaw across steep pitch / dropped frames', () => {
    const ref = {} as XRReferenceSpace;
    const qRight = new Quaternion().setFromEuler(new Euler(-0.4, -Math.PI / 2, 0.15, 'YXZ'));
    const qUp = new Quaternion().setFromEuler(new Euler(Math.PI / 2, 0, 0, 'YXZ'));
    const frameWith = (q: Quaternion): XRFrame => ({
      getViewerPose: () => ({ transform: { position: { x: 0.1, y: 1.65, z: -0.2 }, orientation: { x: q.x, y: q.y, z: q.z, w: q.w } } }),
    }) as unknown as XRFrame;

    // 1. Direct XRFrame
    const direct = setup({}, { getReferenceSpace: () => ref });
    let a = direct.input.sample(frameWith(qRight), 0.011);
    expect(a.head.valid).toBe(true);
    expect(a.moveBasisYaw).toBeCloseTo(-Math.PI / 2, 5);
    // Looking straight up keeps the previous horizontal gaze yaw (no gimbal flip).
    a = direct.input.sample(frameWith(qUp), 0.011);
    expect(a.moveBasisYaw).toBeCloseTo(-Math.PI / 2, 5);
    // Dropped frame keeps the previous horizontal gaze yaw instead of snapping to 0.
    a = direct.input.sample(null, 0.011);
    expect(a.head.valid).toBe(false);
    expect(a.moveBasisYaw).toBeCloseTo(-Math.PI / 2, 5);

    // 2. Fallback to host.getFrame() when frame argument is null
    const qLeft = new Quaternion().setFromEuler(new Euler(0.2, 0.8, 0, 'YXZ'));
    const viaGetFrame = setup({}, { getReferenceSpace: () => ref, getFrame: () => frameWith(qLeft) });
    a = viaGetFrame.input.sample(null, 0.011);
    expect(a.head.valid).toBe(true);
    expect(a.moveBasisYaw).toBeCloseTo(0.8, 5);

    // 3. Fallback to host.getCamera() when getViewerPose fails or ref is null
    const camQ = new Quaternion().setFromEuler(new Euler(0, -1.1, 0, 'YXZ'));
    const viaCam = setup({}, {
      getReferenceSpace: () => null,
      getCamera: () => ({ position: new Vector3(0, 1.7, 0), quaternion: camQ, cameras: [{}, {}] }),
    });
    a = viaCam.input.sample(null, 0.011);
    expect(a.head.valid).toBe(true);
    expect(a.head.position.y).toBeCloseTo(1.7);
    expect(a.moveBasisYaw).toBeCloseTo(-1.1, 5);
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
