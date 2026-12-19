// InputActions (per render frame) → ActorCommand (per sim tick), ARCHITECTURE §4.4.
import { Euler } from 'three';
import type { Settings } from '../config/settings';
import type { WeaponId } from '../core/types';
import type { InputActions } from '../input/InputActions';
import type { ActorCommand } from '../sim/ActorCommand';

export interface Suppression {
  fire?: boolean;
  move?: boolean;
  weapons?: boolean;
}

export class PlayerCommandBuilder {
  // Latched edges (reset when written to a tick)
  private firePressed = false;
  private jumpPressed = false;
  private quickSwitch = false;
  private reload = false;
  private select: WeaponId | null = null;
  private cycle: -1 | 0 | 1 = 0;
  private turnDelta = 0;
  private snapTurn = false;
  // Latest held states
  private fireHeld = false;
  private jumpHeld = false;
  private moveX = 0;
  private moveY = 0;
  private moveYaw = 0;
  private headYaw = 0;
  private readonly head = { x: 0, y: 1.6, z: 0 };
  private readonly aimOrigin = { x: 0, y: 1.6, z: 0 };
  private readonly aimDir = { x: 0, y: 0, z: -1 };
  private readonly euler = new Euler();
  private suppressFire = false;
  private suppressMove = false;
  private suppressWeapons = false;

  constructor(private readonly getSettings: () => Settings) {}

  /** Per render frame: OR edges, sum turnDelta, keep latest held states and poses. */
  accumulate(a: InputActions): void {
    // Edges of suppressed groups are discarded so they do not fire when the suppression ends.
    if (!this.suppressFire && a.firePressed) this.firePressed = true;
    if (!this.suppressMove && a.jumpPressed) this.jumpPressed = true;
    if (!this.suppressWeapons) {
      if (a.quickSwitchPressed) this.quickSwitch = true;
      if (a.reloadPressed) this.reload = true;
      if (a.selectWeapon !== null) this.select = a.selectWeapon;
      if (a.nextWeaponPressed) this.cycle = 1;
      if (a.prevWeaponPressed) this.cycle = -1;
    }
    this.turnDelta += a.turnDelta;
    if (a.snapTurn) this.snapTurn = true;

    this.fireHeld = a.fireHeld;
    this.jumpHeld = a.jumpHeld;
    this.moveX = a.move.x;
    this.moveY = a.move.y;
    this.moveYaw = a.moveBasisYaw;

    if (a.head.valid) {
      this.head.x = a.head.position.x;
      this.head.y = a.head.position.y;
      this.head.z = a.head.position.z;
      this.headYaw = this.euler.setFromQuaternion(a.head.quaternion, 'YXZ').y;
    }
    if (a.aim.valid) {
      this.aimOrigin.x = a.aim.origin.x;
      this.aimOrigin.y = a.aim.origin.y;
      this.aimOrigin.z = a.aim.origin.z;
      this.aimDir.x = a.aim.direction.x;
      this.aimDir.y = a.aim.direction.y;
      this.aimDir.z = a.aim.direction.z;
    }
  }

  /** Per sim tick: write into cmd. Edges and turnDelta go to the first tick after they happened, then reset. */
  writeTo(cmd: ActorCommand): void {
    const move = !this.suppressMove;
    let mx = move ? this.moveX : 0;
    let my = move ? this.moveY : 0;
    const len = Math.hypot(mx, my);
    if (len > 1) {
      mx /= len;
      my /= len;
    }
    cmd.moveRight = mx;
    cmd.moveForward = my;
    cmd.moveYaw = this.moveYaw;
    cmd.jumpPressed = move && this.jumpPressed;
    cmd.jumpHeld = move && (this.jumpHeld || this.jumpPressed);

    cmd.tracked = true;
    cmd.turnDelta = this.turnDelta;
    cmd.snapTurn = this.snapTurn;
    cmd.head.set(this.head.x, this.head.y, this.head.z);
    cmd.headYaw = this.headYaw;
    cmd.aimOrigin.set(this.aimOrigin.x, this.aimOrigin.y, this.aimOrigin.z);
    cmd.aimDir.set(this.aimDir.x, this.aimDir.y, this.aimDir.z).normalize();
    cmd.heightOffset = this.getSettings().heightOffset;

    const fire = !this.suppressFire;
    cmd.firePressed = fire && this.firePressed;
    // A press-and-release between two ticks still counts as held for one tick.
    cmd.fireHeld = fire && (this.fireHeld || this.firePressed);

    const weapons = !this.suppressWeapons;
    cmd.selectWeapon = weapons ? this.select : null;
    cmd.cycleWeapon = weapons ? this.cycle : 0;
    cmd.quickSwitch = weapons && this.quickSwitch;
    cmd.reload = weapons && this.reload;

    this.firePressed = false;
    this.jumpPressed = false;
    this.quickSwitch = false;
    this.reload = false;
    this.select = null;
    this.cycle = 0;
    this.turnDelta = 0;
    this.snapTurn = false;
  }

  /** While menus / wheel are open: suppress fire, movement, weapon edges. Unspecified groups keep their state. */
  setSuppressed(s: Suppression): void {
    if (s.fire !== undefined) this.suppressFire = s.fire;
    if (s.move !== undefined) this.suppressMove = s.move;
    if (s.weapons !== undefined) this.suppressWeapons = s.weapons;
    if (this.suppressFire) this.firePressed = false;
    if (this.suppressMove) this.jumpPressed = false;
    if (this.suppressWeapons) {
      this.quickSwitch = false;
      this.reload = false;
      this.select = null;
      this.cycle = 0;
    }
  }
}
