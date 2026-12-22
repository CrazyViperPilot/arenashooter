// InputActions (per render frame) → ActorCommand (per sim tick), ARCHITECTURE §4.4.
import { Vector3 } from 'three';
import type { Settings } from '../config/settings';
import { yawOf } from '../core/math';
import type { WeaponId } from '../core/types';
import type { InputActions } from '../input/InputActions';
import type { ActorCommand } from '../sim/ActorCommand';
import type { RecenterDelta } from '../xr/PlayerRig';

const HEAD_FWD_EPS_SQ = 1e-6;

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
  private gazeTurnDelta = 0;
  private snapTurn = false;
  // Latest held states
  private fireHeld = false;
  private jumpHeld = false;
  private moveX = 0;
  private moveY = 0;
  private moveYaw = 0;
  private headYaw = 0;
  private source: InputActions['source'] = 'desktop';
  // Stick-steered locomotion (VR, `moveDirection === 'stick'`): tracking-space yaw of the body heading. Fixed in
  // tracking space, so only the turn stick (rigYaw) rotates it in the world; re-anchored to the gaze on spawn,
  // recenter and when the mode is switched on.
  private bodyYaw = 0;
  private bodyMode = false;
  private readonly head = { x: 0, y: 1.6, z: 0 };
  private readonly aimOrigin = { x: 0, y: 1.6, z: 0 };
  private readonly aimDir = { x: 0, y: 0, z: -1 };
  private readonly fwd = new Vector3();
  private suppressFire = false;
  private suppressMove = false;
  private suppressWeapons = false;
  // Tracking recenter (XR reference-space `reset`): detected as "a new head sample arrived after the event".
  private recenterPending = false;
  private headSeq = 0;
  private recenterSeq = 0;
  private hasWritten = false;
  private readonly written = { x: 0, z: 0, yaw: 0 };
  private readonly recenter: RecenterDelta = { oldX: 0, oldZ: 0, oldYaw: 0, newX: 0, newZ: 0, newYaw: 0 };
  private recenterReady = false;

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
    this.gazeTurnDelta += a.gazeTurnDelta;
    if (a.snapTurn) this.snapTurn = true;

    this.fireHeld = a.fireHeld;
    this.jumpHeld = a.jumpHeld;
    this.moveX = a.move.x;
    this.moveY = a.move.y;
    this.moveYaw = a.moveBasisYaw;
    this.source = a.source;

    if (a.head.valid) {
      this.headSeq++;
      this.head.x = a.head.position.x;
      this.head.y = a.head.position.y;
      this.head.z = a.head.position.z;
      this.fwd.set(0, 0, -1).applyQuaternion(a.head.quaternion);
      if (this.fwd.x * this.fwd.x + this.fwd.z * this.fwd.z > HEAD_FWD_EPS_SQ) {
        this.headYaw = yawOf(this.fwd.x, this.fwd.z);
      }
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

  /**
   * Per sim tick: write into cmd. Edges and turnDelta go to the first tick after they happened, then reset.
   * `canMove` false (dead, countdown, match over): no turn with the gaze, which belongs to running.
   */
  writeTo(cmd: ActorCommand, canMove = true): void {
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
    const xr = this.source === 'xr';
    const bodyMode = xr && this.getSettings().moveDirection === 'stick';
    if (bodyMode && !this.bodyMode) this.bodyYaw = this.headYaw;
    this.bodyMode = bodyMode;
    cmd.moveYaw = xr ? (bodyMode ? this.bodyYaw : this.headYaw) : this.moveYaw;
    cmd.jumpPressed = move && this.jumpPressed;
    cmd.jumpHeld = move && (this.jumpHeld || this.jumpPressed);

    cmd.tracked = true;
    cmd.turnDelta = this.turnDelta + (move && canMove ? this.gazeTurnDelta : 0);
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

    // A recenter moved the tracking origin: hand the head pose change to the caller (once the first post-event head
    // sample is being written) so the rig can absorb it instead of the body (`applyRecenter`).
    if (this.recenterPending && this.headSeq > this.recenterSeq && this.hasWritten) {
      const r = this.recenter;
      r.oldX = this.written.x;
      r.oldZ = this.written.z;
      r.oldYaw = this.written.yaw;
      r.newX = this.head.x;
      r.newZ = this.head.z;
      r.newYaw = this.headYaw;
      this.recenterReady = true;
      this.recenterPending = false;
      // The recenter makes the current gaze the new forward; the body heading follows it.
      this.bodyYaw = this.headYaw;
    }
    this.written.x = this.head.x;
    this.written.z = this.head.z;
    this.written.yaw = this.headYaw;
    this.hasWritten = true;

    this.firePressed = false;
    this.jumpPressed = false;
    this.quickSwitch = false;
    this.reload = false;
    this.select = null;
    this.cycle = 0;
    this.turnDelta = 0;
    this.gazeTurnDelta = 0;
    this.snapTurn = false;
  }

  /** The XR reference space was reset (recenter). Takes effect with the next head sample, also across a pause. */
  markRecenter(): void {
    this.recenterPending = true;
    this.recenterSeq = this.headSeq;
  }

  /** The player (re)spawned: its body heading becomes the spawn facing (placeRigAtSpawn aligns the last written gaze). */
  anchorBodyToHead(): void {
    this.bodyYaw = this.written.yaw;
  }

  /** After `writeTo`: the head pose change of a recenter (reused object), or null. Each recenter is returned once. */
  takeRecenter(): RecenterDelta | null {
    if (!this.recenterReady) return null;
    this.recenterReady = false;
    return this.recenter;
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
