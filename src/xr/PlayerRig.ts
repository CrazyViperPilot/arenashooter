// PlayerRig (render side, ARCHITECTURE §6.1-6.3): root -> offset -> camera + controller spaces.
import { Group, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { angleDiff, clamp, lerp, wrapAngle } from '../core/math';

/** Structural subset of `sim/Actor` used by the rig (keeps this module independent of the sim). */
export interface RigActorLike {
  readonly rigOrigin: Vector3;
  readonly prevRigOrigin: Vector3;
  rigYaw: number;
  prevRigYaw: number;
  heightOffset: number;
  grounded: boolean;
}

/** `renderer.xr` satisfies this; tests pass null and get plain groups. */
export interface ControllerSource {
  getController(index: number): Group;
  getControllerGrip(index: number): Group;
}

/** Head pose change caused by a tracking recenter (tracking-space x / z / yaw before and after). */
export interface RecenterDelta {
  oldX: number;
  oldZ: number;
  oldYaw: number;
  newX: number;
  newZ: number;
  newYaw: number;
}

/**
 * XR `reset` event on the reference space (Meta-button recenter, floor / guardian change) moves the tracking origin, so
 * the head pose jumps. Without this the sim would read the jump as physical roomscale walking and drag the body along
 * (and the view would be rotated in the world). The rig absorbs it instead: the head stays at the same world position and
 * the same world heading (`rigYaw += oldYaw - newYaw`, `rigOrigin` re-derived from the unchanged world head position).
 * `rigOrigin.y` and the body are untouched. No interpolation across the correction.
 */
export function applyRecenter(a: RigActorLike, d: RecenterDelta): void {
  const o = a.rigOrigin;
  const c0 = Math.cos(a.rigYaw), s0 = Math.sin(a.rigYaw);
  const hx = o.x + c0 * d.oldX + s0 * d.oldZ;
  const hz = o.z - s0 * d.oldX + c0 * d.oldZ;
  a.rigYaw = wrapAngle(a.rigYaw + d.oldYaw - d.newYaw);
  const c = Math.cos(a.rigYaw), s = Math.sin(a.rigYaw);
  o.x = hx - (c * d.newX + s * d.newZ);
  o.z = hz - (-s * d.newX + c * d.newZ);
  a.prevRigOrigin.x = o.x;
  a.prevRigOrigin.z = o.z;
  a.prevRigYaw = a.rigYaw;
}

export const DESKTOP_EYE_HEIGHT = 1.6;
export const VERTICAL_SMOOTH_TIME = 0.06;
export const VERTICAL_SMOOTH_MAX_STEP = 0.6;

const _v1 = new Vector3();
const _v2 = new Vector3();
const _q1 = new Quaternion();

export class PlayerRig {
  readonly root = new Group();
  readonly offset = new Group();
  readonly controllerRay: [Group, Group];
  readonly controllerGrip: [Group, Group];
  desktopMode = true;
  pitch = 0;
  heightOffset = 0;

  private smoothY = 0;
  private smoothVel = 0;
  private lastTargetY = 0;
  private hasY = false;

  constructor(
    readonly camera: PerspectiveCamera,
    xr: ControllerSource | null = null,
  ) {
    this.root.name = 'rig.root';
    this.offset.name = 'rig.offset';
    this.root.add(this.offset);
    this.offset.add(camera);
    this.controllerRay = [xr ? xr.getController(0) : new Group(), xr ? xr.getController(1) : new Group()];
    this.controllerGrip = [xr ? xr.getControllerGrip(0) : new Group(), xr ? xr.getControllerGrip(1) : new Group()];
    this.offset.add(this.controllerRay[0], this.controllerRay[1], this.controllerGrip[0], this.controllerGrip[1]);
    this.setDesktopMode(true);
  }

  addTo(parent: { add(...o: Group[]): unknown }): void {
    parent.add(this.root);
  }

  /** Desktop: camera at (0, 1.6, 0) with pitch. XR: three drives the camera pose from the headset. */
  setDesktopMode(desktop: boolean): void {
    this.desktopMode = desktop;
    if (desktop) {
      this.camera.position.set(0, DESKTOP_EYE_HEIGHT, 0);
      this.camera.quaternion.identity();
      this.camera.rotation.set(this.pitch, 0, 0);
    }
  }

  setPitch(pitch: number): void {
    this.pitch = clamp(pitch, -Math.PI / 2 + 0.01, Math.PI / 2 - 0.01);
    if (this.desktopMode) this.camera.rotation.set(this.pitch, 0, 0);
  }

  setHeightOffset(h: number): void {
    this.heightOffset = h;
    this.offset.position.y = h;
  }

  /** Interpolate from the sim's rig state. Call once per rendered frame. */
  followActor(actor: RigActorLike, alpha: number, dt: number): void {
    const a = clamp(alpha, 0, 1);
    const p = actor.prevRigOrigin;
    const c = actor.rigOrigin;
    const root = this.root;
    root.position.x = lerp(p.x, c.x, a);
    root.position.z = lerp(p.z, c.z, a);
    const targetY = lerp(p.y, c.y, a);

    const small = this.hasY && actor.grounded && Math.abs(targetY - this.lastTargetY) < VERTICAL_SMOOTH_MAX_STEP &&
      Math.abs(targetY - this.smoothY) < VERTICAL_SMOOTH_MAX_STEP;
    if (small) {
      this.smoothDamp(targetY, dt);
    } else {
      this.smoothY = targetY;
      this.smoothVel = 0;
    }
    this.lastTargetY = targetY;
    this.hasY = true;
    root.position.y = this.smoothY;

    root.rotation.y = wrapAngle(actor.prevRigYaw + angleDiff(actor.prevRigYaw, actor.rigYaw) * a);
    this.setHeightOffset(actor.heightOffset);
  }

  /** Critically damped spring (smoothTime 0.06 s) toward targetY. */
  private smoothDamp(target: number, dt: number): void {
    if (dt <= 0) return;
    const omega = 2 / VERTICAL_SMOOTH_TIME;
    const x = omega * dt;
    const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const change = this.smoothY - target;
    const temp = (this.smoothVel + omega * change) * dt;
    this.smoothVel = (this.smoothVel - omega * temp) * e;
    this.smoothY = target + (change + temp) * e;
  }

  /** Drop vertical smoothing state (respawn / teleport). */
  resetSmoothing(): void {
    this.hasY = false;
    this.smoothVel = 0;
  }

  /** Menus / lobby: place the rig without a sim. */
  setFree(pos: Vector3, yaw: number): void {
    this.root.position.copy(pos);
    this.root.rotation.y = yaw;
    this.smoothY = pos.y;
    this.smoothVel = 0;
    this.lastTargetY = pos.y;
    this.hasY = false;
  }

  /** Menus: rotate the rig by `delta` radians about the head's vertical axis. */
  applyFreeTurn(delta: number): void {
    const root = this.root;
    // Head position in rig-root-local horizontal coordinates (camera lives in offset space; offset has no yaw).
    const hx = this.camera.position.x;
    const hz = this.camera.position.z;
    const before = _v1.set(hx, 0, hz).applyQuaternion(root.quaternion).add(root.position);
    root.rotation.y = wrapAngle(root.rotation.y + delta);
    const after = _v2.set(hx, 0, hz).applyQuaternion(root.quaternion).add(root.position);
    root.position.x += before.x - after.x;
    root.position.z += before.z - after.z;
  }

  /** Tracking-space point -> world: root transform x translate(0, heightOffset, 0). `out` may alias `p`. */
  trackingToWorld(p: Vector3, out: Vector3): Vector3 {
    out.set(p.x, p.y + this.heightOffset, p.z);
    return out.applyQuaternion(this.root.quaternion).add(this.root.position);
  }

  /** Tracking-space direction -> world (rotation only). `out` may alias `d`. */
  trackingDirToWorld(d: Vector3, out: Vector3): Vector3 {
    return out.copy(d).applyQuaternion(this.root.quaternion);
  }

  /** World direction -> tracking space. */
  worldDirToTracking(d: Vector3, out: Vector3): Vector3 {
    _q1.copy(this.root.quaternion).invert();
    return out.copy(d).applyQuaternion(_q1);
  }
}
