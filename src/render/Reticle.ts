// Reticle (ARCHITECTURE §6.6): a dot at the first hit along the aim ray (world via traceRay, actors via capsules),
// constant angular size, red over enemies. T2.6 adds hit markers on top. Once-per-frame, allocation-free.
import { CircleGeometry, Mesh, MeshBasicMaterial, Vector3, type Object3D } from 'three';
import { createTrace, type TraceResult } from '../sim/collision/trace';
import { rayCapsule } from '../sim/collision/capsule';
import type { World } from '../sim/World';

export const RETICLE_ANGLE = 0.3 * (Math.PI / 180); // angular diameter
export const RETICLE_MAX_RANGE = 120;
const COLOR_NEUTRAL = 0xffffff;
const COLOR_ENEMY = 0xff3030;

export class Reticle {
  readonly mesh: Mesh;
  private readonly geometry = new CircleGeometry(0.5, 12);
  private readonly material: MeshBasicMaterial;
  private readonly trace: TraceResult = createTrace();
  private readonly end = new Vector3();
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private enemy = false;
  private readonly parent: Object3D;

  constructor(parent: Object3D, private readonly camera: Object3D) {
    this.parent = parent;
    this.material = new MeshBasicMaterial({ color: COLOR_NEUTRAL, toneMapped: false, transparent: true, opacity: 0.9, depthWrite: false });
    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.name = 'reticle';
    this.mesh.renderOrder = 10;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    parent.add(this.mesh);
  }

  /**
   * @param origin world-space aim ray origin (controller ray / camera); @param dir unit world-space direction.
   * @param ownerId local actor id (excluded from the actor test).
   */
  update(world: World, origin: Vector3, dir: Vector3, ownerId: number): void {
    const self = world.actors[ownerId];
    if (self === undefined || !self.alive) {
      this.mesh.visible = false;
      return;
    }
    this.end.copy(dir).multiplyScalar(RETICLE_MAX_RANGE).add(origin);
    world.col.traceRay(origin, this.end, this.trace);
    let dist = this.trace.fraction * RETICLE_MAX_RANGE;
    const hitWorld = this.trace.fraction < 1;
    let enemy = false;
    const actors = world.actors;
    for (let i = 0; i < actors.length; i++) {
      const t = actors[i]!;
      if (t.id === ownerId || !t.alive) continue;
      t.capsule(this.a, this.b);
      const d = rayCapsule(origin, dir, dist, this.a, this.b, 0.32);
      if (d >= 0 && d <= dist) {
        dist = d;
        enemy = true;
      }
    }
    if (!hitWorld && !enemy) {
      this.mesh.visible = false;
      return;
    }
    if (enemy !== this.enemy) {
      this.enemy = enemy;
      this.material.color.setHex(enemy ? COLOR_ENEMY : COLOR_NEUTRAL);
    }
    const back = Math.min(0.03, dist * 0.5); // pull toward the viewer to avoid z-fighting
    this.mesh.position.copy(dir).multiplyScalar(dist - back).add(origin);
    const s = Math.max(0.004, dist * RETICLE_ANGLE);
    this.mesh.scale.set(s, s, s);
    this.camera.getWorldQuaternion(this.mesh.quaternion);
    this.mesh.visible = true;
  }

  setVisible(v: boolean): void {
    if (!v) this.mesh.visible = false;
  }

  dispose(): void {
    this.parent.remove(this.mesh);
    this.geometry.dispose();
    this.material.dispose();
  }
}
