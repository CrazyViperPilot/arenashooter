import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { clearEdges, copyCommand, createCommand } from '../../src/sim/ActorCommand';
import { createInputActions, resetFrameEdges } from '../../src/input/InputActions';
import { WEAPON_ORDER } from '../../src/core/types';

describe('ActorCommand', () => {
  it('copyCommand copies all fields; clearEdges only resets edges', () => {
    const a = createCommand();
    a.moveForward = 1; a.moveRight = -0.5; a.moveYaw = 1.2; a.jumpHeld = true; a.jumpPressed = true;
    a.tracked = true; a.turnDelta = 0.4; a.snapTurn = true; a.headYaw = 0.3; a.heightOffset = 0.2;
    a.head.set(1, 2, 3); a.aimOrigin.set(4, 5, 6); a.aimDir.set(0, 1, 0);
    a.fireHeld = true; a.firePressed = true; a.selectWeapon = 'rail'; a.cycleWeapon = -1; a.quickSwitch = true; a.reload = true;
    const b = createCommand();
    copyCommand(a, b);
    expect(b).toEqual(a);
    expect(b.head).not.toBe(a.head);
    clearEdges(b);
    expect(b.jumpPressed || b.firePressed || b.quickSwitch || b.reload || b.snapTurn).toBe(false);
    expect(b.selectWeapon).toBeNull();
    expect(b.cycleWeapon).toBe(0);
    expect(b.turnDelta).toBe(0);
    expect(b.jumpHeld && b.fireHeld && b.tracked).toBe(true);
    expect(b.head.equals(new Vector3(1, 2, 3))).toBe(true);
  });
});

describe('InputActions', () => {
  it('resetFrameEdges clears edges but keeps held state and poses', () => {
    const i = createInputActions();
    i.fireHeld = true; i.firePressed = true; i.jumpPressed = true; i.pausePressed = true; i.reloadPressed = true;
    i.quickSwitchPressed = true; i.nextWeaponPressed = true; i.prevWeaponPressed = true;
    i.turnDelta = 1; i.snapTurn = true; i.pitchDelta = 0.2; i.selectWeapon = 'pulse'; i.pointer.selectPressed = true; i.pointer.selectHeld = true;
    i.head.position.set(0, 1.7, 0);
    resetFrameEdges(i);
    expect(i.firePressed || i.jumpPressed || i.pausePressed || i.reloadPressed || i.quickSwitchPressed || i.nextWeaponPressed || i.prevWeaponPressed).toBe(false);
    expect(i.turnDelta).toBe(0); expect(i.pitchDelta).toBe(0); expect(i.snapTurn).toBe(false);
    expect(i.selectWeapon).toBeNull();
    expect(i.pointer.selectPressed).toBe(false);
    expect(i.fireHeld && i.pointer.selectHeld).toBe(true);
    expect(i.head.position.y).toBe(1.7);
  });
});

describe('types', () => {
  it('WEAPON_ORDER has the five weapons in slot order', () => {
    expect(WEAPON_ORDER).toEqual(['pulse', 'shotgun', 'plasma', 'rocket', 'rail']);
  });
});
