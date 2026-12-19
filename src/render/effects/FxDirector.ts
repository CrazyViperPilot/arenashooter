// FxDirector: GameEvent -> effects (M1: hitscan tracers + impact flashes). ARCHITECTURE §9.1, §5.
// Subscribes to the session bus; tolerates several ticks of events per frame. Pooled, allocation-free in steady state.
import {
  AdditiveBlending,
  Color,
  DataTexture,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  RGBAFormat,
  UnsignedByteType,
  Vector3,
  type Object3D,
} from 'three';
import { WEAPONS } from '../../config/weapons';
import type { EventBus } from '../../core/events';
import type { SurfaceKind, WeaponId } from '../../core/types';
import type { GameEvent } from '../../sim/events';
import type { World } from '../../sim/World';
import { Beams, type BeamStyle } from './Beams';

const IMPACT_CAPACITY = 32;
const IMPACT_LIFE = 0.14;

const STYLE_PULSE: BeamStyle = { color: WEAPONS.pulse.color, width: 0.035, life: 0.5, speed: 160, streakLen: 3, alpha: 1 };
const STYLE_SHOTGUN: BeamStyle = { color: WEAPONS.shotgun.color, width: 0.012, life: 0.04, speed: 0, streakLen: 0, alpha: 0.45 };
const STYLE_RAIL: BeamStyle = { color: WEAPONS.rail.color, width: 0.07, life: 0.7, speed: 0, streakLen: 0, alpha: 1 };
const STYLE_OTHER: BeamStyle = { color: 0xffffff, width: 0.03, life: 0.3, speed: 160, streakLen: 3, alpha: 0.8 };

const SURFACE_COLOR: Readonly<Record<SurfaceKind, number>> = {
  metal: 0xffd9a0,
  grate: 0xffc680,
  concrete: 0xd8d8d8,
  energy: 0x66e8ff,
};
const ACTOR_HIT_COLOR = 0xff5a40;

function makeGlowTexture(): DataTexture {
  const n = 32;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = (x + 0.5) / n * 2 - 1, dy = (y + 0.5) / n * 2 - 1;
      const r = Math.sqrt(dx * dx + dy * dy);
      const a = Math.max(0, 1 - r);
      const o = (y * n + x) * 4;
      data[o] = data[o + 1] = data[o + 2] = 255;
      data[o + 3] = Math.round(255 * a * a);
    }
  }
  const t = new DataTexture(data, n, n, RGBAFormat, UnsignedByteType);
  t.magFilter = LinearFilter;
  t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

interface Impact {
  x: number; y: number; z: number;
  readonly q: Quaternion;
  r: number; g: number; b: number;
  size: number;
  age: number;
}

const Z_AXIS = new Vector3(0, 0, 1);

export class FxDirector {
  readonly beams: Beams;
  /**
   * Visual muzzle of the local player's weapon (world space), set by GameSession from `Viewmodel.getMuzzleWorld`.
   * Returns false when unavailable (tracer then starts at the event origin).
   */
  playerMuzzle: ((out: Vector3) => boolean) | null = null;

  private playerId = -1;
  private readonly impactMesh: InstancedMesh;
  private readonly impactMat: MeshBasicMaterial;
  private readonly impactGeo: PlaneGeometry;
  private readonly impactTex: DataTexture;
  private readonly impacts: Impact[] = [];
  private impactCount = 0;
  private impactOverwrite = 0;
  private readonly parent: Object3D;
  private readonly unsub: (() => void)[] = [];
  private readonly muzzle = new Vector3();
  private readonly m = new Matrix4();
  private readonly p = new Vector3();
  private readonly s = new Vector3();
  private readonly n = new Vector3();
  private readonly c = new Color();

  constructor(parent: Object3D, camera: Object3D, bus: EventBus<GameEvent>) {
    this.parent = parent;
    this.beams = new Beams(parent, camera);
    this.impactGeo = new PlaneGeometry(1, 1);
    this.impactTex = makeGlowTexture();
    this.impactMat = new MeshBasicMaterial({
      map: this.impactTex,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.impactMesh = new InstancedMesh(this.impactGeo, this.impactMat, IMPACT_CAPACITY);
    this.impactMesh.name = 'fx.impacts';
    this.impactMesh.count = 0;
    this.impactMesh.frustumCulled = false;
    this.impactMesh.renderOrder = 6;
    this.impactMesh.setColorAt(0, this.c.set(0xffffff));
    parent.add(this.impactMesh);
    for (let i = 0; i < IMPACT_CAPACITY; i++) {
      this.impacts.push({ x: 0, y: 0, z: 0, q: new Quaternion(), r: 1, g: 1, b: 1, size: 0.2, age: 0 });
    }
    this.unsub.push(bus.on('hitscan', (e) => this.onHitscan(e)));
  }

  private onHitscan(e: Extract<GameEvent, { type: 'hitscan' }>): void {
    let fx = e.from[0], fy = e.from[1], fz = e.from[2];
    if (e.actor === this.playerId && this.playerMuzzle !== null && this.playerMuzzle(this.muzzle)) {
      fx = this.muzzle.x; fy = this.muzzle.y; fz = this.muzzle.z;
    }
    const style = e.weapon === 'pulse' ? STYLE_PULSE : e.weapon === 'shotgun' ? STYLE_SHOTGUN : e.weapon === 'rail' ? STYLE_RAIL : STYLE_OTHER;
    this.beams.spawn(fx, fy, fz, e.to[0], e.to[1], e.to[2], style);
    // pellets: skip impact flashes for shotgun misses on actors' behalf? keep all; pool overwrites oldest.
    this.spawnImpact(e.to, e.normal, e.hitActor >= 0 ? ACTOR_HIT_COLOR : SURFACE_COLOR[e.surface ?? 'metal'], e.weapon);
  }

  private spawnImpact(to: readonly [number, number, number], normal: readonly [number, number, number], color: number, weapon: WeaponId): void {
    // Rail/other hits that reached max range have a zero normal: skip.
    const nl = normal[0] * normal[0] + normal[1] * normal[1] + normal[2] * normal[2];
    if (nl < 0.25) return;
    let im: Impact;
    if (this.impactCount < IMPACT_CAPACITY) im = this.impacts[this.impactCount++]!;
    else {
      im = this.impacts[this.impactOverwrite]!;
      this.impactOverwrite = (this.impactOverwrite + 1) % IMPACT_CAPACITY;
    }
    this.n.set(normal[0], normal[1], normal[2]).normalize();
    im.x = to[0] + this.n.x * 0.02;
    im.y = to[1] + this.n.y * 0.02;
    im.z = to[2] + this.n.z * 0.02;
    im.q.setFromUnitVectors(Z_AXIS, this.n);
    this.c.setHex(color);
    im.r = this.c.r; im.g = this.c.g; im.b = this.c.b;
    im.size = weapon === 'shotgun' ? 0.12 : weapon === 'rail' ? 0.4 : 0.2;
    im.age = 0;
  }

  /** Per render frame, before update(): remembers which actor is the local player (muzzle override). */
  sync(world: World, _alpha: number): void {
    const pl = world.player();
    this.playerId = pl !== null && pl.kind === 'player' ? pl.id : -1;
  }

  update(dt: number): void {
    this.beams.update(dt);
    let i = 0;
    while (i < this.impactCount) {
      const im = this.impacts[i]!;
      im.age += dt;
      if (im.age >= IMPACT_LIFE) {
        const last = --this.impactCount;
        if (i !== last) {
          this.impacts[i] = this.impacts[last]!;
          this.impacts[last] = im;
        }
        continue;
      }
      const f = 1 - im.age / IMPACT_LIFE;
      const sc = im.size * (0.6 + 0.8 * (1 - f));
      this.p.set(im.x, im.y, im.z);
      this.s.set(sc, sc, 1);
      this.m.compose(this.p, im.q, this.s);
      this.impactMesh.setMatrixAt(i, this.m);
      this.c.setRGB(im.r * f, im.g * f, im.b * f);
      this.impactMesh.setColorAt(i, this.c);
      i++;
    }
    this.impactMesh.count = this.impactCount;
    this.impactMesh.instanceMatrix.needsUpdate = true;
    if (this.impactMesh.instanceColor) this.impactMesh.instanceColor.needsUpdate = true;
  }

  /** Drop all live effects (respawn / match restart). */
  clear(): void {
    this.beams.clear();
    this.impactCount = 0;
    this.impactMesh.count = 0;
  }

  dispose(): void {
    for (const u of this.unsub) u();
    this.unsub.length = 0;
    this.beams.dispose();
    this.parent.remove(this.impactMesh);
    this.impactMesh.dispose();
    this.impactGeo.dispose();
    this.impactMat.dispose();
    this.impactTex.dispose();
  }
}
