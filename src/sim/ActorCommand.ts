// Per-tick actor command (ARCHITECTURE §4.4).
import { Vector3 } from 'three';
import type { WeaponId } from '../core/types';

export interface ActorCommand {
  // Movement: wish vector in the frame given by moveYaw.
  moveForward: number; // -1..1
  moveRight: number; // -1..1, |(moveRight, moveForward)| ≤ 1
  moveYaw: number; // tracked: tracking-space yaw (world = actor.rigYaw + moveYaw); bots: world yaw
  jumpHeld: boolean;
  jumpPressed: boolean;
  // View / aim
  tracked: boolean; // true for the local player (VR or desktop)
  turnDelta: number; // tracked only; applied at tick start, pivot = head
  snapTurn: boolean; // tracked only; disables rig interpolation for this tick
  readonly head: Vector3; // tracked: head position, tracking space
  headYaw: number; // tracked: head yaw, tracking space
  readonly aimOrigin: Vector3; // tracked: tracking space; bots: ignored (eye position is used)
  readonly aimDir: Vector3; // unit; tracked: tracking space; bots: world space
  heightOffset: number; // tracked only (seated / height setting)
  // Weapons
  fireHeld: boolean;
  firePressed: boolean;
  selectWeapon: WeaponId | null;
  cycleWeapon: -1 | 0 | 1;
  quickSwitch: boolean;
  reload: boolean;
}

export function createCommand(): ActorCommand {
  return {
    moveForward: 0,
    moveRight: 0,
    moveYaw: 0,
    jumpHeld: false,
    jumpPressed: false,
    tracked: false,
    turnDelta: 0,
    snapTurn: false,
    head: new Vector3(0, 1.6, 0),
    headYaw: 0,
    aimOrigin: new Vector3(0, 1.6, 0),
    aimDir: new Vector3(0, 0, -1),
    heightOffset: 0,
    fireHeld: false,
    firePressed: false,
    selectWeapon: null,
    cycleWeapon: 0,
    quickSwitch: false,
    reload: false,
  };
}

export function copyCommand(src: ActorCommand, dst: ActorCommand): void {
  dst.moveForward = src.moveForward;
  dst.moveRight = src.moveRight;
  dst.moveYaw = src.moveYaw;
  dst.jumpHeld = src.jumpHeld;
  dst.jumpPressed = src.jumpPressed;
  dst.tracked = src.tracked;
  dst.turnDelta = src.turnDelta;
  dst.snapTurn = src.snapTurn;
  dst.head.copy(src.head);
  dst.headYaw = src.headYaw;
  dst.aimOrigin.copy(src.aimOrigin);
  dst.aimDir.copy(src.aimDir);
  dst.heightOffset = src.heightOffset;
  dst.fireHeld = src.fireHeld;
  dst.firePressed = src.firePressed;
  dst.selectWeapon = src.selectWeapon;
  dst.cycleWeapon = src.cycleWeapon;
  dst.quickSwitch = src.quickSwitch;
  dst.reload = src.reload;
}

/** Clears one-tick edge fields: jumpPressed, firePressed, selectWeapon, cycleWeapon, quickSwitch, reload, turnDelta, snapTurn. */
export function clearEdges(cmd: ActorCommand): void {
  cmd.jumpPressed = false;
  cmd.firePressed = false;
  cmd.selectWeapon = null;
  cmd.cycleWeapon = 0;
  cmd.quickSwitch = false;
  cmd.reload = false;
  cmd.turnDelta = 0;
  cmd.snapTurn = false;
}
