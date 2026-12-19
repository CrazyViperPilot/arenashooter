import { describe, expect, it } from 'vitest';
import { PlayerCommandBuilder } from '../../src/app/playerCommand';
import { DEFAULT_SETTINGS } from '../../src/config/settings';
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
