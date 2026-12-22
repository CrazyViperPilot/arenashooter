import { describe, expect, it } from 'vitest';
import { PlayerCommandBuilder } from '../../src/app/playerCommand';
import { DEFAULT_SETTINGS, type Settings } from '../../src/config/settings';
import { createInputActions, resetFrameEdges } from '../../src/input/InputActions';
import { createCommand } from '../../src/sim/ActorCommand';

function setup() {
  const b = new PlayerCommandBuilder(() => DEFAULT_SETTINGS);
  const a = createInputActions();
  const cmd = createCommand();
  return { b, a, cmd };
}

describe('PlayerCommandBuilder latching', () => {
  it('an edge in a frame with 0 ticks reaches the next tick exactly once', () => {
    const { b, a, cmd } = setup();
    a.firePressed = true;
    a.jumpPressed = true;
    a.reloadPressed = true;
    a.quickSwitchPressed = true;
    a.selectWeapon = 'rail';
    a.nextWeaponPressed = true;
    b.accumulate(a); // frame 1: no tick runs
    resetFrameEdges(a);
    b.accumulate(a); // frame 2: still nothing
    b.writeTo(cmd);
    expect(cmd.firePressed && cmd.jumpPressed && cmd.reload && cmd.quickSwitch).toBe(true);
    expect(cmd.selectWeapon).toBe('rail');
    expect(cmd.cycleWeapon).toBe(1);
    b.writeTo(cmd);
    expect(cmd.firePressed || cmd.jumpPressed || cmd.reload || cmd.quickSwitch).toBe(false);
    expect(cmd.selectWeapon).toBe(null);
    expect(cmd.cycleWeapon).toBe(0);
  });

  it('with 2 ticks in a frame only the first sees edges and turnDelta', () => {
    const { b, a, cmd } = setup();
    a.firePressed = true;
    a.turnDelta = -0.5;
    a.snapTurn = true;
    b.accumulate(a);
    b.writeTo(cmd);
    expect(cmd.firePressed).toBe(true);
    expect(cmd.turnDelta).toBe(-0.5);
    expect(cmd.snapTurn).toBe(true);
    b.writeTo(cmd);
    expect(cmd.firePressed).toBe(false);
    expect(cmd.turnDelta).toBe(0);
    expect(cmd.snapTurn).toBe(false);
  });

  it('sums turnDelta across frames', () => {
    const { b, a, cmd } = setup();
    a.turnDelta = 0.1;
    b.accumulate(a);
    a.turnDelta = 0.25;
    b.accumulate(a);
    b.writeTo(cmd);
    expect(cmd.turnDelta).toBeCloseTo(0.35);
  });

  it('keeps held states and latest poses across ticks', () => {
    const { b, a, cmd } = setup();
    a.fireHeld = true;
    a.jumpHeld = true;
    a.move.set(0.6, 0.8);
    a.moveBasisYaw = 1.2;
    a.head.valid = true;
    a.head.position.set(0.1, 1.7, -0.2);
    a.aim.valid = true;
    a.aim.origin.set(0.3, 1.2, 0);
    a.aim.direction.set(0, 0, -2);
    b.accumulate(a);
    b.writeTo(cmd);
    b.writeTo(cmd);
    expect(cmd.fireHeld && cmd.jumpHeld).toBe(true);
    expect(cmd.fireHeld).toBe(true);
    expect(cmd.moveRight).toBeCloseTo(0.6);
    expect(cmd.moveForward).toBeCloseTo(0.8);
    expect(cmd.moveYaw).toBe(1.2);
    expect(cmd.tracked).toBe(true);
    expect(cmd.head.y).toBeCloseTo(1.7);
    expect(cmd.aimOrigin.x).toBeCloseTo(0.3);
    expect(cmd.aimDir.length()).toBeCloseTo(1);
    expect(cmd.heightOffset).toBe(DEFAULT_SETTINGS.heightOffset);
  });

  it('a press and release between ticks still reports fireHeld for that tick', () => {
    const { b, a, cmd } = setup();
    a.firePressed = true;
    a.fireHeld = false;
    b.accumulate(a);
    b.writeTo(cmd);
    expect(cmd.fireHeld).toBe(true);
    b.writeTo(cmd);
    expect(cmd.fireHeld).toBe(false);
  });

  it('later cycle edge wins, headYaw is extracted from the head quaternion', () => {
    const { b, a, cmd } = setup();
    a.head.valid = true;
    a.head.quaternion.setFromAxisAngle({ x: 0, y: 1, z: 0 } as never, 0.7);
    a.prevWeaponPressed = true;
    b.accumulate(a);
    b.writeTo(cmd);
    expect(cmd.cycleWeapon).toBe(-1);
    expect(cmd.headYaw).toBeCloseTo(0.7);
  });
});

describe('PlayerCommandBuilder suppression', () => {
  it('suppressed fire / move / weapons produce nothing and drop pending edges', () => {
    const { b, a, cmd } = setup();
    a.firePressed = true;
    a.fireHeld = true;
    a.jumpPressed = true;
    a.move.set(0, 1);
    a.reloadPressed = true;
    a.selectWeapon = 'plasma';
    a.turnDelta = 0.2;
    b.accumulate(a);
    b.setSuppressed({ fire: true, move: true, weapons: true });
    b.writeTo(cmd);
    expect(cmd.fireHeld || cmd.firePressed || cmd.jumpPressed || cmd.reload).toBe(false);
    expect(cmd.moveForward).toBe(0);
    expect(cmd.selectWeapon).toBe(null);
    expect(cmd.turnDelta).toBeCloseTo(0.2); // turning is not suppressed
    // edges during suppression are discarded, not delivered after release
    resetFrameEdges(a);
    a.firePressed = true;
    b.accumulate(a);
    b.setSuppressed({ fire: false, move: false, weapons: false });
    b.writeTo(cmd);
    expect(cmd.firePressed).toBe(false);
    expect(cmd.moveForward).toBe(1); // held move state resumes after suppression
  });
});

describe('PlayerCommandBuilder VR move direction', () => {
  function xrSetup(moveDirection: Settings['moveDirection']) {
    const settings: Settings = { ...DEFAULT_SETTINGS, moveDirection };
    const b = new PlayerCommandBuilder(() => settings);
    const a = createInputActions();
    a.source = 'xr';
    a.move.set(0, 1);
    const cmd = createCommand();
    const look = (yaw: number): void => {
      a.head.valid = true;
      a.head.quaternion.setFromAxisAngle({ x: 0, y: 1, z: 0 } as never, yaw);
      a.moveBasisYaw = yaw; // XRInput: gaze basis
      b.accumulate(a);
    };
    return { b, a, cmd, settings, look };
  }

  it("'head': forward follows the gaze", () => {
    const { b, cmd, look } = xrSetup('head');
    look(0.4);
    b.writeTo(cmd);
    expect(cmd.moveYaw).toBeCloseTo(0.4);
    look(-1.1);
    b.writeTo(cmd);
    expect(cmd.moveYaw).toBeCloseTo(-1.1);
  });

  it("'stick': forward stays on the body heading while the head looks around", () => {
    const { b, cmd, look } = xrSetup('stick');
    look(0.3);
    b.writeTo(cmd);
    b.anchorBodyToHead(); // spawn: body faces the spawn direction
    expect(cmd.moveYaw).toBeCloseTo(0.3);
    look(1.4);
    b.writeTo(cmd);
    expect(cmd.moveYaw).toBeCloseTo(0.3); // only the turn stick (rigYaw) rotates it in the world
    look(-0.9);
    b.writeTo(cmd);
    b.anchorBodyToHead(); // respawn re-anchors to the gaze the spawn used
    b.writeTo(cmd);
    expect(cmd.moveYaw).toBeCloseTo(-0.9);
  });

  it("'stick': a recenter makes the current gaze the body heading", () => {
    const { b, cmd, look } = xrSetup('stick');
    look(0);
    b.writeTo(cmd);
    look(1.0);
    b.writeTo(cmd);
    expect(cmd.moveYaw).toBeCloseTo(0);
    b.markRecenter();
    look(1.0);
    b.writeTo(cmd);
    expect(b.takeRecenter()).not.toBe(null);
    b.writeTo(cmd);
    expect(cmd.moveYaw).toBeCloseTo(1.0);
  });

  it('switching to stick mid-match anchors the body heading to the current gaze, and switching back follows gaze immediately', () => {
    const { b, cmd, look, settings } = xrSetup('head');
    look(0.8);
    b.writeTo(cmd);
    settings.moveDirection = 'stick';
    look(0.8);
    b.writeTo(cmd);
    look(-0.5);
    b.writeTo(cmd);
    expect(cmd.moveYaw).toBeCloseTo(0.8);
    settings.moveDirection = 'head';
    b.writeTo(cmd);
    expect(cmd.moveYaw).toBeCloseTo(-0.5);
  });

  it("'head': keeps the last valid gaze yaw if a frame drops head tracking", () => {
    const { b, a, cmd, look } = xrSetup('head');
    look(0.9);
    b.writeTo(cmd);
    expect(cmd.moveYaw).toBeCloseTo(0.9);
    a.head.valid = false;
    a.moveBasisYaw = 0;
    b.accumulate(a);
    b.writeTo(cmd);
    expect(cmd.moveYaw).toBeCloseTo(0.9);
  });

  it("'headFixed': forward follows the gaze like 'head'", () => {
    const { b, cmd, look } = xrSetup('headFixed');
    look(0.4);
    b.writeTo(cmd);
    look(-0.6);
    b.writeTo(cmd);
    expect(cmd.moveYaw).toBeCloseTo(-0.6);
  });

  it('gaze turn is summed across frames, reaches one tick and adds to the stick turn', () => {
    const { b, a, cmd, look } = xrSetup('head');
    a.gazeTurnDelta = 0.02;
    look(0);
    a.turnDelta = 0.1;
    look(0);
    b.writeTo(cmd);
    expect(cmd.turnDelta).toBeCloseTo(0.14);
    b.writeTo(cmd);
    expect(cmd.turnDelta).toBe(0);
  });

  it('gaze turn is dropped while the player cannot move (menu, countdown, dead); the turn stick still works', () => {
    const { b, a, cmd, look } = xrSetup('head');
    a.gazeTurnDelta = 0.02;
    a.turnDelta = 0.1;
    look(0);
    b.writeTo(cmd, false);
    expect(cmd.turnDelta).toBeCloseTo(0.1);
    b.setSuppressed({ move: true });
    look(0);
    b.writeTo(cmd);
    expect(cmd.turnDelta).toBeCloseTo(0.1);
    a.gazeTurnDelta = 0;
    a.turnDelta = 0;
    b.setSuppressed({ move: false });
    look(0);
    b.writeTo(cmd);
    expect(cmd.turnDelta).toBe(0); // nothing left over
  });

  it('desktop input ignores the setting', () => {
    const { b, a, cmd } = xrSetup('stick');
    a.source = 'desktop';
    a.moveBasisYaw = 0;
    b.accumulate(a);
    b.writeTo(cmd);
    expect(cmd.moveYaw).toBe(0);
  });
});
