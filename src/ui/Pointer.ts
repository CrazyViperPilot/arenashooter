// Laser pointer (ARCHITECTURE §6.7): analytic ray-vs-panel intersection (pure, Node-testable) + the laser / hit-dot visuals.
// The ray is intersected with the panel's plane in panel-local space (equivalent to a Raycaster against the plane mesh,
// but allocation-free and able to continue past the panel edge while a slider is being dragged).
import { AdditiveBlending, BoxGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, SphereGeometry, Vector2, Vector3 } from 'three';
import type { Hand } from '../core/types';

export interface PointerHit {
  readonly uv: Vector2; // origin bottom-left, clamped to [0, 1] when requested
  readonly point: Vector3; // world
  distance: number;
  inside: boolean; // unclamped uv inside the panel
}

export function createPointerHit(): PointerHit {
  return { uv: new Vector2(), point: new Vector3(), distance: 0, inside: false };
}

/** Longest ray length considered a hit (m). */
export const POINTER_MAX_DISTANCE = 12;

const _inv = new Matrix4();
const _o = new Vector3();
const _d = new Vector3();

/**
 * Intersects a world-space ray with the panel plane (a PlaneGeometry `widthM` x `heightM` with `matrixWorld`).
 * Only the front face (+Z side) is hit. `extend` = also return hits outside the panel rectangle (uv clamped, `inside` false).
 */
export function rayPanelHit(
  matrixWorld: Matrix4, origin: Vector3, direction: Vector3, widthM: number, heightM: number, extend: boolean, out: PointerHit,
): boolean {
  _inv.copy(matrixWorld).invert();
  _o.copy(origin).applyMatrix4(_inv);
  _d.copy(direction).transformDirection(_inv);
  if (_o.z <= 1e-6 || _d.z >= -1e-6) return false; // behind the panel or pointing away
  const t = -_o.z / _d.z;
  const x = _o.x + _d.x * t;
  const y = _o.y + _d.y * t;
  const u = x / widthM + 0.5;
  const v = y / heightM + 0.5;
  const inside = u >= 0 && u <= 1 && v >= 0 && v <= 1;
  if (!inside && !extend) return false;
  out.inside = inside;
  out.uv.set(Math.min(1, Math.max(0, u)), Math.min(1, Math.max(0, v)));
  out.point.set(x, y, 0).applyMatrix4(matrixWorld);
  out.distance = out.point.distanceTo(origin);
  return out.distance <= POINTER_MAX_DISTANCE;
}

export type PointerVisualState = 'idle' | 'hover' | 'press';

const LASER_COLORS: Record<PointerVisualState, number> = { idle: 0x3ef0ff, hover: 0xffffff, press: 0xffd23e };
const LASER_OPACITY: Record<PointerVisualState, number> = { idle: 0.45, hover: 0.85, press: 1 };
const FORWARD = new Vector3(0, 0, -1);
const IDLE_LENGTH = 3;

/** Laser line + hit dot (2 draw calls). The mouse pointer (desktop) shows no visuals: the OS cursor is the pointer. */
export class PointerVisual {
  readonly group = new Group();
  private readonly laser: Mesh;
  private readonly dot: Mesh;
  private readonly laserMat: MeshBasicMaterial;
  private readonly dotMat: MeshBasicMaterial;
  private readonly laserGeo: BoxGeometry;
  private readonly dotGeo: SphereGeometry;
  private state: PointerVisualState = 'idle';

  constructor() {
    this.group.name = 'ui.pointer';
    this.laserGeo = new BoxGeometry(1, 1, 1).translate(0, 0, -0.5);
    this.laserMat = new MeshBasicMaterial({
      color: LASER_COLORS.idle, transparent: true, opacity: LASER_OPACITY.idle, blending: AdditiveBlending, depthWrite: false, toneMapped: false,
    });
    this.laser = new Mesh(this.laserGeo, this.laserMat);
    this.laser.frustumCulled = false;
    this.laser.renderOrder = 998;
    this.dotGeo = new SphereGeometry(1, 10, 6);
    this.dotMat = new MeshBasicMaterial({ color: LASER_COLORS.idle, depthTest: false, depthWrite: false, toneMapped: false });
    this.dot = new Mesh(this.dotGeo, this.dotMat);
    this.dot.frustumCulled = false;
    this.dot.renderOrder = 1000;
    this.group.add(this.laser, this.dot);
    this.group.visible = false;
  }

  hide(): void {
    this.group.visible = false;
  }

  /** Show for a ray (world space). `hitPoint` null = nothing under the ray (laser keeps a fixed length). */
  show(origin: Vector3, direction: Vector3, hitPoint: Vector3 | null, state: PointerVisualState, _hand: Hand): void {
    this.group.visible = true;
    const len = hitPoint !== null ? origin.distanceTo(hitPoint) : IDLE_LENGTH;
    this.laser.position.copy(origin);
    this.laser.quaternion.setFromUnitVectors(FORWARD, direction);
    this.laser.scale.set(0.004, 0.004, Math.max(0.05, len));
    this.dot.visible = hitPoint !== null;
    if (hitPoint !== null) {
      this.dot.position.copy(hitPoint);
      // Constant angular size: ~1 cm per 1.5 m.
      this.dot.scale.setScalar(Math.max(0.006, len * 0.007));
    }
    if (state !== this.state) {
      this.state = state;
      this.laserMat.color.setHex(LASER_COLORS[state]);
      this.laserMat.opacity = LASER_OPACITY[state];
      this.dotMat.color.setHex(LASER_COLORS[state]);
    }
  }

  /** For tests / debugging. */
  get visualState(): PointerVisualState {
    return this.state;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.laserGeo.dispose();
    this.dotGeo.dispose();
    this.laserMat.dispose();
    this.dotMat.dispose();
  }
}

/** Yaw (about +Y) of a world direction as used for panel placement: forward −Z rotated by yaw → (−sin, 0, −cos). NaN when near-vertical. */
export function yawOfForward(dir: Vector3, minHorizontal = 0.2): number {
  const h = Math.hypot(dir.x, dir.z);
  if (h < minHorizontal) return Number.NaN;
  return Math.atan2(-dir.x, -dir.z);
}
