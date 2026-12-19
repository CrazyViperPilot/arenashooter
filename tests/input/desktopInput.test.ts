import { describe, expect, it } from 'vitest';
import { DesktopInput } from '../../src/input/DesktopInput';

function make(sens = 1, invertY = false) {
  const s = { mouseSensitivity: sens, invertY };
  return { input: new DesktopInput(() => s), s };
}

describe('DesktopInput', () => {
  it('WASD movement, diagonal normalised', () => {
    const { input } = make();
    input.handleKeyDown('KeyW');
    expect(input.sample().move.y).toBe(1);
    input.handleKeyDown('KeyD');
    const m = input.sample().move;
    expect(m.length()).toBeCloseTo(1);
    input.handleKeyUp('KeyW');
    input.handleKeyUp('KeyD');
    input.handleKeyDown('KeyA');
    input.handleKeyDown('KeyS');
    const b = input.sample().move;
    expect(b.x).toBeLessThan(0);
    expect(b.y).toBeLessThan(0);
  });

  it('key edges: jump, quick switch, reload, pause, select 1-5, scoreboard hold', () => {
    const { input } = make();
    input.handleKeyDown('Space');
    input.handleKeyDown('KeyQ');
    input.handleKeyDown('KeyR');
    input.handleKeyDown('Escape');
    input.handleKeyDown('Digit4');
    input.handleKeyDown('Tab');
    let a = input.sample();
    expect(a.jumpPressed && a.jumpHeld).toBe(true);
    expect(a.quickSwitchPressed && a.reloadPressed && a.pausePressed).toBe(true);
    expect(a.selectWeapon).toBe('rocket');
    expect(a.scoreboardHeld).toBe(true);
    a = input.sample();
    expect(a.jumpPressed).toBe(false);
    expect(a.jumpHeld).toBe(true);
    expect(a.selectWeapon).toBe(null);
    expect(a.pausePressed).toBe(false);
    input.handleKeyUp('Tab');
    expect(input.sample().scoreboardHeld).toBe(false);
  });

  it('key repeat does not re-trigger edges', () => {
    const { input } = make();
    input.handleKeyDown('Space');
    input.sample();
    input.handleKeyDown('Space', true);
    expect(input.sample().jumpPressed).toBe(false);
  });

  it('mouse look only while locked; sensitivity and invert', () => {
    const { input, s } = make(2);
    input.handleMouseMove(100, 50);
    expect(input.sample().turnDelta).toBe(0);
    input.setLocked(true);
    input.handleMouseMove(100, 50);
    let a = input.sample();
    expect(a.turnDelta).toBeCloseTo(-100 * 0.0022 * 2); // mouse right → turn right → negative yaw
    expect(a.pitchDelta).toBeCloseTo(-50 * 0.0022 * 2); // mouse down → look down
    s.invertY = true;
    input.handleMouseMove(0, 50);
    a = input.sample();
    expect(a.pitchDelta).toBeGreaterThan(0);
    expect(a.turnDelta).toBe(0);
  });

  it('pitch accumulates, clamps, and rotates the aim ray', () => {
    const { input } = make();
    input.setLocked(true);
    input.handleMouseMove(0, -100000);
    const a = input.sample();
    expect(a.aim.direction.y).toBeGreaterThan(0.99);
    expect(a.aim.direction.length()).toBeCloseTo(1);
    expect(a.head.position.y).toBeCloseTo(1.6);
    expect(input.currentPitch).toBeLessThanOrEqual(Math.PI / 2);
  });

  it('fire needs pointer lock; click shorter than a frame still registers; lock loss releases', () => {
    const { input } = make();
    input.handleMouseDown(0);
    input.handleMouseUp(0);
    expect(input.sample().firePressed).toBe(false);
    input.setLocked(true);
    input.handleMouseDown(0);
    input.handleMouseUp(0);
    let a = input.sample();
    expect(a.firePressed).toBe(true);
    expect(a.fireHeld).toBe(true);
    input.handleMouseDown(0);
    a = input.sample();
    expect(a.fireHeld).toBe(true);
    a = input.sample();
    expect(a.fireHeld).toBe(true);
    expect(a.firePressed).toBe(false);
    let lost = 0;
    input.onPointerLockLost = () => lost++;
    input.setLocked(false);
    expect(lost).toBe(1);
    expect(input.sample().fireHeld).toBe(false);
  });

  it('mouse wheel cycles weapons', () => {
    const { input } = make();
    input.handleWheel(-100);
    expect(input.sample().nextWeaponPressed).toBe(true);
    input.handleWheel(100);
    const a = input.sample();
    expect(a.prevWeaponPressed).toBe(true);
    expect(a.nextWeaponPressed).toBe(false);
  });

  it('unlocked cursor is the menu pointer', () => {
    const { input } = make();
    input.handleMouseMove(0, 0, 0, 0);
    input.handleMouseDown(0);
    const a = input.sample();
    expect(a.pointer.hand).toBe('mouse');
    expect(a.pointer.selectPressed).toBe(true);
    expect(a.firePressed).toBe(false);
    expect(a.pointer.selectHeld).toBe(true);
    expect(a.pointer.direction.z).toBeLessThan(-0.99);
  });
});
