// ProjectileViews (ARCHITECTURE §9.1): rockets and plasma bolts as two InstancedMeshes (2 draw calls), interpolated
// between sim ticks. Rockets emit smoke puffs (30 ms) + an exhaust glow, plasma leaves a short glowing trail.
// `sync` writes instance transforms; `update` emits trail particles. No per-frame allocations.
import {
  Color,
  CylinderGeometry,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Object3D,
} from 'three';
import { MAX_PROJECTILES } from '../config/constants';
import { WEAPONS } from '../config/weapons';
import type { World } from '../sim/World';
import { ADDITIVE_CAPACITY, ALPHA_CAPACITY, fxRand, type Particles } from './effects/Particles';

const SMOKE_INTERVAL = 0.03;
/**
 * Trails are the lowest-priority particles: they are skipped while a pool is this close to full, leaving room for
 * explosions (6 smoke puffs, ~30 additive each). M2 firefight (8 shooters): alpha peaked at 64 and dropped puffs
 * without this.
 */
const TRAIL_ALPHA_RESERVE = 20;
const TRAIL_ADDITIVE_RESERVE = 128;
const PLASMA_TRAIL_INTERVAL = 0.02;
const Z_AXIS = new Vector3(0, 0, 1);
const ROCKET_COLOR = WEAPONS.rocket.color;
const PLASMA_COLOR = WEAPONS.plasma.color;

export class ProjectileViews {
  readonly rockets: InstancedMesh;
  readonly plasma: InstancedMesh;
  private readonly geos: BufferGeometry[] = [];
  private readonly mats: MeshBasicMaterial[] = [];
  // per pool slot (index into world.projectiles)
  private readonly kind = new Uint8Array(MAX_PROJECTILES); // 0 none, 1 rocket, 2 plasma
  private readonly ids = new Int32Array(MAX_PROJECTILES).fill(-1);
  private readonly px = new Float32Array(MAX_PROJECTILES);
  private readonly py = new Float32Array(MAX_PROJECTILES);
  private readonly pz = new Float32Array(MAX_PROJECTILES);
  private readonly dx = new Float32Array(MAX_PROJECTILES);
  private readonly dy = new Float32Array(MAX_PROJECTILES);
  private readonly dz = new Float32Array(MAX_PROJECTILES);
  private readonly timer = new Float32Array(MAX_PROJECTILES);
  private rocketCount = 0;
  private plasmaCount = 0;

  private readonly m = new Matrix4();
  private readonly p = new Vector3();
  private readonly d = new Vector3();
  private readonly s = new Vector3();
  private readonly q = new Quaternion();

  constructor(private readonly parent: Object3D, private readonly particles: Particles) {
    // Rocket: tapered body, long axis +Z (points along velocity).
    const rg = new CylinderGeometry(0.035, 0.07, 0.5, 8);
    rg.rotateX(Math.PI / 2); // cylinder Y -> Z; wide end (+Y radiusBottom) ends up at -Z (tail)
    const rm = new MeshBasicMaterial({ color: 0xffffff });
    const pg = new IcosahedronGeometry(0.5, 1);
    const pm = new MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.geos.push(rg, pg);
    this.mats.push(rm, pm);
    this.rockets = this.makeMesh(rg, rm, 'fx.rockets');
    this.plasma = this.makeMesh(pg, pm, 'fx.plasma');
  }

  private makeMesh(geo: BufferGeometry, mat: MeshBasicMaterial, name: string): InstancedMesh {
    const m = new InstancedMesh(geo, mat, MAX_PROJECTILES);
    m.name = name;
    m.count = 0;
    m.frustumCulled = false;
    m.renderOrder = 3;
    this.parent.add(m);
    return m;
  }

  get activeRockets(): number { return this.rocketCount; }
  get activePlasma(): number { return this.plasmaCount; }

  sync(world: World, alpha: number): void {
    let nr = 0, np = 0;
    const list = world.projectiles;
    for (let i = 0; i < list.length && i < MAX_PROJECTILES; i++) {
      const pr = list[i]!;
      let k = 0;
      if (pr.active) k = pr.weapon === 'rocket' ? 1 : pr.weapon === 'plasma' ? 2 : 0;
      if (k === 0) { this.kind[i] = 0; this.ids[i] = -1; continue; }
      if (this.ids[i] !== pr.id) { this.ids[i] = pr.id; this.timer[i] = 0; }
      this.kind[i] = k;
      const x = pr.prevPos.x + (pr.pos.x - pr.prevPos.x) * alpha;
      const y = pr.prevPos.y + (pr.pos.y - pr.prevPos.y) * alpha;
      const z = pr.prevPos.z + (pr.pos.z - pr.prevPos.z) * alpha;
      this.px[i] = x; this.py[i] = y; this.pz[i] = z;
      // direction from velocity (fallback: previous direction kept)
      const vl = Math.hypot(pr.vel.x, pr.vel.y, pr.vel.z);
      if (vl > 1e-3) { this.dx[i] = pr.vel.x / vl; this.dy[i] = pr.vel.y / vl; this.dz[i] = pr.vel.z / vl; }
      else if (this.dx[i] === 0 && this.dy[i] === 0 && this.dz[i] === 0) this.dz[i] = 1;
      this.p.set(x, y, z);
      if (k === 1) {
        this.d.set(this.dx[i]!, this.dy[i]!, this.dz[i]!);
        this.q.setFromUnitVectors(Z_AXIS, this.d);
        this.s.set(1, 1, 1);
        this.m.compose(this.p, this.q, this.s);
        this.rockets.setMatrixAt(nr, this.m);
        this.rockets.setColorAt(nr, this.colorScratch.setHex(ROCKET_COLOR));
        nr++;
      } else {
        const r = Math.max(0.1, pr.radius * 1.6);
        this.q.identity();
        this.s.set(r, r, r);
        this.m.compose(this.p, this.q, this.s);
        this.plasma.setMatrixAt(np, this.m);
        this.plasma.setColorAt(np, this.colorScratch.setHex(PLASMA_COLOR));
        np++;
      }
    }
    this.rocketCount = nr;
    this.plasmaCount = np;
    this.rockets.count = nr;
    this.plasma.count = np;
    this.rockets.instanceMatrix.needsUpdate = true;
    this.plasma.instanceMatrix.needsUpdate = true;
    if (this.rockets.instanceColor) this.rockets.instanceColor.needsUpdate = true;
    if (this.plasma.instanceColor) this.plasma.instanceColor.needsUpdate = true;
  }

  private readonly colorScratch = new Color();

  /** Trail particles, driven by the render clock. */
  update(dt: number): void {
    const P = this.particles;
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const k = this.kind[i]!;
      if (k === 0) continue;
      const x = this.px[i]!, y = this.py[i]!, z = this.pz[i]!;
      const dx = this.dx[i]!, dy = this.dy[i]!, dz = this.dz[i]!;
      if (k === 1) {
        // exhaust glow every frame
        if (P.additiveCount < ADDITIVE_CAPACITY - TRAIL_ADDITIVE_RESERVE) P.emitAdditive(x - dx * 0.3, y - dy * 0.3, z - dz * 0.3, 0, 0, 0, 0.1, 0.28, 0.06, 1, 0.55, 0.2, 0.9);
        this.timer[i]! += dt;
        let guard = 0;
        while (this.timer[i]! >= SMOKE_INTERVAL && guard++ < 3) {
          this.timer[i]! -= SMOKE_INTERVAL;
          if (P.alphaCount >= ALPHA_CAPACITY - TRAIL_ALPHA_RESERVE) continue;
          const g = 0.5 + 0.15 * fxRand();
          P.emitAlpha(
            x - dx * 0.35 + (fxRand() - 0.5) * 0.05, y - dy * 0.35 + (fxRand() - 0.5) * 0.05, z - dz * 0.35 + (fxRand() - 0.5) * 0.05,
            (fxRand() - 0.5) * 0.4, 0.25 + fxRand() * 0.2, (fxRand() - 0.5) * 0.4,
            0.5, 0.1, 0.45, g, g, g * 1.05, 0.4, 0, 1.2,
          );
        }
        if (this.timer[i]! > SMOKE_INTERVAL) this.timer[i] = 0;
      } else {
        // bright core glow every frame + sparse fading trail
        if (P.additiveCount >= ADDITIVE_CAPACITY - TRAIL_ADDITIVE_RESERVE) continue;
        P.emitAdditive(x, y, z, 0, 0, 0, 0.05, 0.42, 0.3, 0.72, 0.4, 1, 0.8);
        this.timer[i]! += dt;
        if (this.timer[i]! >= PLASMA_TRAIL_INTERVAL) {
          this.timer[i] = 0;
          P.emitAdditive(x, y, z, (fxRand() - 0.5) * 0.3, (fxRand() - 0.5) * 0.3, (fxRand() - 0.5) * 0.3, 0.22, 0.2, 0.02, 0.65, 0.35, 1, 0.65);
        }
      }
    }
  }

  clear(): void {
    this.kind.fill(0);
    this.ids.fill(-1);
    this.rockets.count = 0;
    this.plasma.count = 0;
    this.rocketCount = this.plasmaCount = 0;
  }

  dispose(): void {
    this.parent.remove(this.rockets, this.plasma);
    this.rockets.dispose();
    this.plasma.dispose();
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
  }
}
