// Reticle (ARCHITECTURE §6.6): shape per weapon at the first hit along the real aim ray (world via traceRay, actors via
// capsules), constant angular size; hit markers on top. It states only what is true: the shotgun ring and the pulse ticks
// sit on the real spread, the opponent cue means "this ray meets an opponent in range", and shapes disappear while the
// weapon cannot fire. Once per frame, allocation-free; one draw call plus one for a running marker.
import { DoubleSide, Mesh, MeshBasicMaterial, Vector3, type Object3D } from 'three';
import { WEAPONS } from '../config/weapons';
import type { EventBus } from '../core/events';
import { clamp } from '../core/math';
import type { Actor } from '../sim/Actor';
import type { GameEvent } from '../sim/events';
import { createTrace, type TraceResult } from '../sim/collision/trace';
import { rayCapsule } from '../sim/collision/capsule';
import type { World } from '../sim/World';
import { actionStep } from '../ui/hud/model';
import { buildMarkerGeometry, PROGRESS_STEPS, ReticleGeometry, type MarkerKind, type ReticleState } from './reticleShapes';

export const RETICLE_MAX_RANGE = 120;
export const HIT_MARKER_MS = 140;
export const KILL_MARKER_MS = 320;
const MARKER_ANGLE: Readonly<Record<MarkerKind, number>> = { hit: 0.021, armor: 0.023, kill: 0.027 };
/** The empty shape stays this long after a trigger pull without ammunition, also when the weapon changes by itself. */
const DRY_SECONDS = 0.3;

/** Marker progress 0..1 (1 = just triggered) for `elapsedMs` since the trigger and total `durationMs`; 0 when over. */
export function markerStrength(elapsedMs: number, durationMs: number): number {
  return elapsedMs >= durationMs || elapsedMs < 0 ? 0 : 1 - elapsedMs / durationMs;
}

/**
 * VR keeps the depth test, so walls hide the reticle as they hide the spot behind them. The shape is drawn this share of the
 * way closer to the eye, on the same line of sight: its edges then clear slanted surfaces around the hit point.
 */
export function eyePull(distance: number): number {
  return 0.05 + 0.1 * clamp((distance - 2) / 8, 0, 1);
}

export interface ReticleOptions { style: 'weapon' | 'dot'; xr: boolean; reducedMotion: boolean }

export class Reticle {
  readonly mesh: Mesh;
  private readonly shape = new ReticleGeometry();
  private readonly material: MeshBasicMaterial;
  private readonly trace: TraceResult = createTrace();
  private readonly end = new Vector3();
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly eye = new Vector3();
  private readonly state: ReticleState = { weapon: 'pulse', style: 'weapon', enemy: false, ready: true, empty: false, step: -1 };
  private readonly shown: ReticleState = { weapon: 'pulse', style: 'weapon', enemy: false, ready: false, empty: true, step: -2 };
  private options: ReticleOptions = { style: 'weapon', xr: false, reducedMotion: false };
  private dryUntil = -1e9;
  private readonly markerGeometry = buildMarkerGeometry();
  private readonly markerMaterial: MeshBasicMaterial;
  private readonly marker: Mesh;
  private markerStart = -1e9;
  private markerKind: MarkerKind = 'hit';
  private unsub: (() => void)[] = [];

  constructor(private readonly parent: Object3D, private readonly camera: Object3D) {
    // Unlit and without fog: a display, equally bright at any distance. The damage crescents use the same parameters, so
    // all of them share one shader program.
    const make = (): MeshBasicMaterial => {
      const m = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false, side: DoubleSide });
      m.forceSinglePass = true;
      return m;
    };
    this.material = make();
    this.mesh = new Mesh(this.shape.geometry, this.material);
    this.mesh.name = 'reticle';
    this.mesh.renderOrder = 10;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.markerMaterial = make();
    this.marker = new Mesh(this.markerGeometry, this.markerMaterial);
    this.marker.name = 'hitMarker';
    this.marker.renderOrder = 11;
    this.marker.frustumCulled = false;
    this.marker.visible = false;
    parent.add(this.mesh, this.marker);
  }

  configure(o: ReticleOptions): void {
    this.options = o;
    this.material.depthTest = o.xr;
  }

  /** Hit marker for a hit, a hit on armour or an elimination; a running elimination marker is never replaced by a hit. */
  showHit(kill: boolean, armor = false): void {
    const now = performance.now();
    if (!kill && this.markerKind === 'kill' && markerStrength(now - this.markerStart, KILL_MARKER_MS) > 0) return;
    this.markerStart = now;
    this.markerKind = kill ? 'kill' : armor ? 'armor' : 'hit';
    const [start, count] = this.markerGeometry.userData.parts[this.markerKind];
    this.markerGeometry.setDrawRange(start, count);
  }

  /** Subscribe to the bus: own damage dealt, own kills, own trigger pulls without ammunition. Returns unsubscribe. */
  connect(bus: EventBus<GameEvent>, ownerId: number): () => void {
    const offs = [
      bus.on('damage', (e) => {
        if (e.attacker === ownerId && e.victim !== ownerId) this.showHit(false, e.armor > 0);
      }),
      bus.on('kill', (e) => {
        if (e.killer === ownerId && e.victim !== ownerId) this.showHit(true);
      }),
      bus.on('dryFire', (e) => {
        if (e.actor === ownerId) this.dryUntil = performance.now() + DRY_SECONDS * 1000;
      }),
    ];
    const off = (): void => { for (const f of offs) f(); };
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
      this.setVisible(false);
      return;
    }
    this.end.copy(dir).multiplyScalar(RETICLE_MAX_RANGE).add(origin);
    world.col.traceRay(origin, this.end, this.trace);
    let dist = this.trace.fraction * RETICLE_MAX_RANGE; // nothing hit (sky): stays at the maximum distance
    const reach = WEAPONS[self.weapon].range || RETICLE_MAX_RANGE;
    let enemy = false;
    const actors = world.actors;
    for (let i = 0; i < actors.length; i++) {
      const t = actors[i]!;
      if (t.id === ownerId || !t.alive) continue;
      t.capsule(this.a, this.b);
      const d = rayCapsule(origin, dir, dist, this.a, this.b, 0.32);
      if (d >= 0 && d <= dist) {
        dist = d;
        enemy = d <= reach;
      }
    }
    this.syncShape(self, enemy);
    this.place(this.mesh, origin, dir, dist, this.options.xr ? eyePull(dist) : 0);
    this.mesh.scale.setScalar(Math.max(0.3, dist) * (1 - (this.options.xr ? eyePull(dist) : 0)));
    this.mesh.visible = true;
    this.updateMarker(origin, dir, dist);
  }

  private syncShape(self: Actor, enemy: boolean): void {
    const s = this.state, o = this.shown, slot = self.weapons[self.weapon];
    s.weapon = self.weapon;
    s.style = this.options.style;
    s.enemy = enemy;
    s.ready = self.weaponPhase === 'idle' || self.weaponPhase === 'cooldown';
    s.empty = slot.mag + slot.reserve <= 0 || performance.now() < this.dryUntil;
    s.step = actionStep(self.weaponPhase, self.weaponTimer, self.weapon, PROGRESS_STEPS);
    if (s.weapon === o.weapon && s.style === o.style && s.enemy === o.enemy && s.ready === o.ready && s.empty === o.empty && s.step === o.step) return;
    o.weapon = s.weapon; o.style = s.style; o.enemy = s.enemy; o.ready = s.ready; o.empty = s.empty; o.step = s.step;
    this.shape.compose(s);
  }

  /** Point at `dist` on the aim ray, moved towards the eye by the share `pull`; aligned with the view. */
  private place(m: Mesh, origin: Vector3, dir: Vector3, dist: number, pull: number): void {
    m.position.copy(dir).multiplyScalar(dist).add(origin);
    if (pull > 0) m.position.lerp(this.camera.getWorldPosition(this.eye), pull);
    this.camera.getWorldQuaternion(m.quaternion);
  }

  private updateMarker(origin: Vector3, dir: Vector3, dist: number): void {
    const strength = markerStrength(performance.now() - this.markerStart, this.markerKind === 'kill' ? KILL_MARKER_MS : HIT_MARKER_MS);
    this.marker.visible = strength > 0;
    if (strength <= 0) return;
    this.place(this.marker, origin, dir, dist, 0);
    const grow = this.options.reducedMotion ? 1 : 1 + 0.25 * (1 - strength);
    this.marker.scale.setScalar(Math.max(0.3, dist) * MARKER_ANGLE[this.markerKind] * grow);
    this.markerMaterial.opacity = Math.min(1, strength * 2);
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
    this.parent.remove(this.marker, this.mesh);
    this.markerGeometry.dispose();
    this.markerMaterial.dispose();
    this.shape.geometry.dispose();
    this.material.dispose();
  }
}
