// Reticle (ARCHITECTURE §6.6): a dot at the first hit along the aim ray (world via traceRay, actors via capsules),
// constant angular size, red over enemies. T2.6 adds hit markers on top. Once-per-frame, allocation-free.
import { BufferGeometry, CircleGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, Vector3, type Object3D } from 'three';
import type { EventBus } from '../core/events';
import type { GameEvent } from '../sim/events';
import { createTrace, type TraceResult } from '../sim/collision/trace';
import { rayCapsule } from '../sim/collision/capsule';
import type { World } from '../sim/World';

export const RETICLE_ANGLE = 0.3 * (Math.PI / 180); // angular diameter
export const RETICLE_MAX_RANGE = 120;
const COLOR_NEUTRAL = 0xffffff;
const COLOR_ENEMY = 0xff3030;
export const HIT_MARKER_MS = 120;
export const KILL_MARKER_MS = 240;
const HIT_ANGLE = 1.0 * (Math.PI / 180);
const KILL_ANGLE = 1.8 * (Math.PI / 180);
const MARKER_FALLBACK_DIST = 8;

/** Marker progress 0..1 (1 = just triggered) for `elapsedMs` since the trigger and total `durationMs`; 0 when over. */
export function markerStrength(elapsedMs: number, durationMs: number): number {
  return elapsedMs >= durationMs || elapsedMs < 0 ? 0 : 1 - elapsedMs / durationMs;
}

/** X made of two crossed bars in the unit square (z = 0), 8 vertices. */
function buildXGeometry(): BufferGeometry {
  const h = 0.5;
  const t = 0.09;
  const bar = (sign: number): number[] => {
    // bar along direction (1, sign) / sqrt2, thickness 2t
    const dx = Math.SQRT1_2;
    const dy = Math.SQRT1_2 * sign;
    const nx = -dy * t;
    const ny = dx * t;
    const ax = dx * h * 1.4;
    const ay = dy * h * 1.4;
    return [-ax - nx, -ay - ny, 0, ax - nx, ay - ny, 0, ax + nx, ay + ny, 0, -ax + nx, -ay + ny, 0];
  };
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([...bar(1), ...bar(-1)], 3));
  // Facing normals (unused by the unlit material) put the marker in the reticle's program (T5.1).
  g.setAttribute('normal', new Float32BufferAttribute(new Array<number>(8 * 3).fill(0).map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  return g;
}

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
  private readonly markerGeometry = buildXGeometry();
  private readonly markerMaterial: MeshBasicMaterial;
  private readonly marker: Mesh;
  private markerStart = -1e9;
  private markerDuration = HIT_MARKER_MS;
  private unsub: (() => void)[] = [];

  constructor(parent: Object3D, private readonly camera: Object3D) {
    this.parent = parent;
    this.material = new MeshBasicMaterial({ color: COLOR_NEUTRAL, toneMapped: false, transparent: true, opacity: 0.9, depthWrite: false });
    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.name = 'reticle';
    this.mesh.renderOrder = 10;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    parent.add(this.mesh);
    this.markerMaterial = new MeshBasicMaterial({ color: 0xffffff, toneMapped: false, transparent: true, depthTest: false, depthWrite: false });
    this.marker = new Mesh(this.markerGeometry, this.markerMaterial);
    this.marker.name = 'hitMarker';
    this.marker.renderOrder = 11;
    this.marker.frustumCulled = false;
    this.marker.visible = false;
    parent.add(this.marker);
  }

  /** Trigger the hit marker (white X, 120 ms) or the kill marker (bigger, red, 240 ms). */
  showHit(kill: boolean): void {
    const now = performance.now();
    if (!kill && this.markerDuration === KILL_MARKER_MS && markerStrength(now - this.markerStart, KILL_MARKER_MS) > 0) return; // keep the kill marker
    this.markerStart = now;
    this.markerDuration = kill ? KILL_MARKER_MS : HIT_MARKER_MS;
    this.markerMaterial.color.setHex(kill ? 0xff2a2a : 0xffffff);
  }

  /** Subscribe to the bus: damage dealt by `ownerId` -> hit marker, kill by `ownerId` -> kill marker. Returns unsubscribe. */
  connect(bus: EventBus<GameEvent>, ownerId: number): () => void {
    const offD = bus.on('damage', (e) => {
      if (e.attacker === ownerId && e.victim !== ownerId) this.showHit(false);
    });
    const offK = bus.on('kill', (e) => {
      if (e.killer === ownerId && e.victim !== ownerId) this.showHit(true);
    });
    const off = (): void => { offD(); offK(); };
    this.unsub.push(off);
    return off;
  }

  /**
   * @param origin world-space aim ray origin (controller ray / camera); @param dir unit world-space direction.
   * @param ownerId local actor id (excluded from the actor test).
   */
  update(world: World, origin: Vector3, dir: Vector3, ownerId: number): void {
    const self = world.actors[ownerId];
    if (self === undefined || !self.alive) {
      this.mesh.visible = false;
      this.marker.visible = false;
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
    this.updateMarker(origin, dir, hitWorld || enemy ? dist : MARKER_FALLBACK_DIST);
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

  private updateMarker(origin: Vector3, dir: Vector3, dist: number): void {
    const strength = markerStrength(performance.now() - this.markerStart, this.markerDuration);
    if (strength <= 0) {
      this.marker.visible = false;
      return;
    }
    const kill = this.markerDuration === KILL_MARKER_MS;
    const s = Math.max(0.004, dist * (kill ? KILL_ANGLE : HIT_ANGLE)) * (1 + 0.35 * (1 - strength));
    this.marker.position.copy(dir).multiplyScalar(Math.max(0.1, dist - 0.05)).add(origin);
    this.marker.scale.set(s, s, s);
    this.camera.getWorldQuaternion(this.marker.quaternion);
    this.markerMaterial.opacity = Math.min(1, strength * 1.6);
    this.marker.visible = true;
  }

  setVisible(v: boolean): void {
    if (!v) {
      this.mesh.visible = false;
      this.marker.visible = false;
    }
  }

  dispose(): void {
    for (const f of this.unsub) f();
    this.unsub.length = 0;
    this.parent.remove(this.marker);
    this.markerGeometry.dispose();
    this.markerMaterial.dispose();
    this.parent.remove(this.mesh);
    this.geometry.dispose();
    this.material.dispose();
  }
}
