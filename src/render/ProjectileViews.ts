// ProjectileViews (ARCHITECTURE §9.1): rockets are one InstancedMesh (1 draw call, vertex-coloured missile with fins);
// plasma bolts and the rocket flare are glow sprites in the shared GlowSprites mesh (0 extra draw calls). Interpolated
// between sim ticks. Rockets leave a flame + noisy smoke trail with embers, plasma a sparkling ion trail.
// `sync` writes instance transforms; `update` emits trail particles; `writeGlow` adds the sprites. No per-frame allocations.
import {
  BufferAttribute,
  Color,
  ConeGeometry,
  CylinderGeometry,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
  BoxGeometry,
  type BufferGeometry,
  type Object3D,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MAX_PROJECTILES } from '../config/constants';
import { WEAPONS } from '../config/weapons';
import type { World } from '../sim/World';
import { T_DOT, T_GLOW, T_SMOKE, T_STREAK } from './effects/FxAtlas';
import type { GlowSprites } from './effects/GlowSprites';
import { ADDITIVE_CAPACITY, ALPHA_CAPACITY, fxRand, hexRgb, type Particles } from './effects/Particles';

const SMOKE_INTERVAL = 0.03;
/**
 * Trails are the lowest-priority particles: they are skipped while a pool is this close to full, leaving room for
 * explosions (6 smoke puffs, ~30 additive each). M2 firefight (8 shooters): alpha peaked at 64 and dropped puffs
 * without this.
 */
const TRAIL_ALPHA_RESERVE = 20;
const TRAIL_ADDITIVE_RESERVE = 128;
const PLASMA_TRAIL_INTERVAL = 0.025;
const Z_AXIS = new Vector3(0, 0, 1);
const X_AXIS = new Vector3(1, 0, 0);
const ROLL90 = new Quaternion().setFromAxisAngle(X_AXIS, Math.PI / 2);

/** Missile: tapered body, red nose cone, 4 dark tail fins, glowing nozzle ring; long axis +Z (points along velocity). */
function buildRocketGeometry(): BufferGeometry {
  const col = (g: BufferGeometry, r: number, gr: number, b: number): BufferGeometry => {
    const n = g.getAttribute('position').count;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = r; a[i * 3 + 1] = gr; a[i * 3 + 2] = b; }
    g.setAttribute('color', new BufferAttribute(a, 3));
    g.deleteAttribute('normal');
    g.deleteAttribute('uv');
    return g;
  };
  const parts: BufferGeometry[] = [];
  const body = new CylinderGeometry(0.036, 0.05, 0.3, 8, 1, true);
  body.rotateX(Math.PI / 2); // +Y -> +Z : narrow end forward
  body.translate(0, 0, -0.02);
  parts.push(col(body, 0.78, 0.8, 0.84));
  const nose = new ConeGeometry(0.036, 0.14, 8);
  nose.rotateX(Math.PI / 2);
  nose.translate(0, 0, 0.2);
  parts.push(col(nose, 1.0, 0.28, 0.1));
  const band = new CylinderGeometry(0.052, 0.052, 0.035, 8, 1, true);
  band.rotateX(Math.PI / 2);
  band.translate(0, 0, 0.06);
  parts.push(col(band, 1.0, 0.7, 0.15));
  const nozzle = new CylinderGeometry(0.05, 0.04, 0.05, 8);
  nozzle.rotateX(Math.PI / 2);
  nozzle.translate(0, 0, -0.19);
  parts.push(col(nozzle, 1.0, 0.85, 0.45));
  for (let i = 0; i < 4; i++) {
    const fin = new BoxGeometry(0.008, 0.11, 0.11);
    fin.translate(0, 0.07, -0.12);
    fin.rotateZ((i * Math.PI) / 2);
    parts.push(col(fin, 0.28, 0.3, 0.36));
  }
  const merged = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  return merged;
}

export class ProjectileViews {
  readonly rockets: InstancedMesh;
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
  private readonly rad = new Float32Array(MAX_PROJECTILES);
  private readonly timer = new Float32Array(MAX_PROJECTILES);
  private rocketCount = 0;
  private plasmaCount = 0;
  private time = 0;

  private readonly m = new Matrix4();
  private readonly p = new Vector3();
  private readonly d = new Vector3();
  private readonly s = new Vector3();
  private readonly q = new Quaternion();
  private readonly q2 = new Quaternion();
  private readonly cq = new Quaternion();
  private readonly colorScratch = new Color();
  private readonly rocketRgb = { r: 1, g: 1, b: 1 };
  private readonly plasmaRgb = { r: 1, g: 1, b: 1 };

  constructor(private readonly parent: Object3D, private readonly particles: Particles) {
    const rg = buildRocketGeometry();
    const rm = new MeshBasicMaterial({ vertexColors: true });
    this.geos.push(rg);
    this.mats.push(rm);
    this.rockets = new InstancedMesh(rg, rm, MAX_PROJECTILES);
    this.rockets.name = 'fx.rockets';
    this.rockets.count = 0;
    this.rockets.frustumCulled = false;
    this.rockets.renderOrder = 3;
    this.rockets.setColorAt(0, this.colorScratch.set(0xffffff));
    parent.add(this.rockets);
    hexRgb(WEAPONS.rocket.color, this.rocketRgb);
    hexRgb(WEAPONS.plasma.color, this.plasmaRgb);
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
      this.rad[i] = pr.radius;
      // direction from velocity (fallback: previous direction kept)
      const vl = Math.hypot(pr.vel.x, pr.vel.y, pr.vel.z);
      if (vl > 1e-3) { this.dx[i] = pr.vel.x / vl; this.dy[i] = pr.vel.y / vl; this.dz[i] = pr.vel.z / vl; }
      else if (this.dx[i] === 0 && this.dy[i] === 0 && this.dz[i] === 0) this.dz[i] = 1;
      if (k === 1) {
        this.p.set(x, y, z);
        this.d.set(this.dx[i]!, this.dy[i]!, this.dz[i]!);
        this.q.setFromUnitVectors(Z_AXIS, this.d);
        // slow roll about the flight axis
        this.q2.setFromAxisAngle(Z_AXIS, this.time * 9 + i);
        this.q.multiply(this.q2);
        this.s.set(1, 1, 1);
        this.m.compose(this.p, this.q, this.s);
        this.rockets.setMatrixAt(nr, this.m);
        this.rockets.setColorAt(nr, this.colorScratch.setRGB(1, 1, 1));
        nr++;
      } else np++;
    }
    this.rocketCount = nr;
    this.plasmaCount = np;
    this.rockets.count = nr;
    this.rockets.instanceMatrix.needsUpdate = true;
    if (this.rockets.instanceColor) this.rockets.instanceColor.needsUpdate = true;
  }

  /** Trail particles, driven by the render clock. */
  update(dt: number): void {
    this.time += dt;
    const P = this.particles;
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const k = this.kind[i]!;
      if (k === 0) continue;
      const x = this.px[i]!, y = this.py[i]!, z = this.pz[i]!;
      const dx = this.dx[i]!, dy = this.dy[i]!, dz = this.dz[i]!;
      if (k === 1) {
        // flame: hot additive blob stretched along the exhaust every frame
        if (P.additiveCount < ADDITIVE_CAPACITY - TRAIL_ADDITIVE_RESERVE) {
          P.emitAdditive(x - dx * 0.26, y - dy * 0.26, z - dz * 0.26, -dx * 3, -dy * 3, -dz * 3, 0.14, 0.2, 0.05, 1, 0.55, 0.16, 0.85, 0, 2, false, T_GLOW);
        }
        this.timer[i]! += dt;
        let guard = 0;
        while (this.timer[i]! >= SMOKE_INTERVAL && guard++ < 3) {
          this.timer[i]! -= SMOKE_INTERVAL;
          if (P.alphaCount >= ALPHA_CAPACITY - TRAIL_ALPHA_RESERVE) continue;
          const g = 0.5 + 0.15 * fxRand();
          P.emitAlpha(
            x - dx * 0.4 + (fxRand() - 0.5) * 0.05, y - dy * 0.4 + (fxRand() - 0.5) * 0.05, z - dz * 0.4 + (fxRand() - 0.5) * 0.05,
            (fxRand() - 0.5) * 0.4, 0.25 + fxRand() * 0.2, (fxRand() - 0.5) * 0.4,
            0.6, 0.12, 0.5, g, g, g * 1.05, 0.42, 0, 1.4, false, T_SMOKE, 0, (fxRand() - 0.5) * 1.6,
          );
          // a glowing ember now and then
          if (fxRand() < 0.3 && P.additiveCount < ADDITIVE_CAPACITY - TRAIL_ADDITIVE_RESERVE) {
            P.emitAdditive(
              x - dx * 0.3, y - dy * 0.3, z - dz * 0.3, (fxRand() - 0.5) * 1.4, (fxRand() - 0.5) * 1.4 + 0.3, (fxRand() - 0.5) * 1.4,
              0.35, 0.025, 0.01, 1, 0.65, 0.25, 1, 4, 0.5, false, T_DOT,
            );
          }
        }
        if (this.timer[i]! > SMOKE_INTERVAL) this.timer[i] = 0;
      } else {
        // fading ion trail: little hard dots that drift and shrink
        if (P.additiveCount >= ADDITIVE_CAPACITY - TRAIL_ADDITIVE_RESERVE) continue;
        this.timer[i]! += dt;
        if (this.timer[i]! >= PLASMA_TRAIL_INTERVAL) {
          this.timer[i] = 0;
          P.emitAdditive(
            x, y, z, (fxRand() - 0.5) * 0.7, (fxRand() - 0.5) * 0.7, (fxRand() - 0.5) * 0.7,
            0.28, 0.13, 0.015, this.plasmaRgb.r, this.plasmaRgb.g, this.plasmaRgb.b, 0.7, 0, 1.5, false, T_DOT,
          );
        }
      }
    }
  }

  /** Writes the projectile sprites (plasma bolts, rocket exhaust flare) into the shared glow mesh. */
  writeGlow(glow: GlowSprites, camera: Object3D): void {
    const cq = camera.getWorldQuaternion(this.cq);
    const t = this.time;
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const k = this.kind[i]!;
      if (k === 0) continue;
      const x = this.px[i]!, y = this.py[i]!, z = this.pz[i]!;
      const dx = this.dx[i]!, dy = this.dy[i]!, dz = this.dz[i]!;
      const flick = 0.85 + 0.15 * Math.sin(t * 61 + i * 3.1) + 0.1 * Math.sin(t * 37 + i);
      this.d.set(dx, dy, dz);
      if (k === 1) {
        const c = this.rocketRgb;
        // flare at the nozzle + long flame streak (crossed pair) trailing behind
        this.p.set(x - dx * 0.26, y - dy * 0.26, z - dz * 0.26);
        const fs = 0.5 * flick;
        this.s.set(fs, fs, 1);
        this.m.compose(this.p, cq, this.s);
        glow.add(this.m, c.r * 0.85, c.g * 0.6, c.b * 0.35, T_GLOW);
        const fs2 = 0.18 * flick;
        this.s.set(fs2, fs2, 1);
        this.m.compose(this.p, cq, this.s);
        glow.add(this.m, 1, 0.95, 0.8, T_GLOW);
        this.q.setFromUnitVectors(X_AXIS, this.d.set(-dx, -dy, -dz));
        const len = 0.95 * flick;
        this.p.set(x - dx * (0.3 + len * 0.5), y - dy * (0.3 + len * 0.5), z - dz * (0.3 + len * 0.5));
        this.s.set(len, 0.2, 1);
        this.m.compose(this.p, this.q, this.s);
        glow.add(this.m, 1, 0.55, 0.2, T_STREAK);
        this.q2.copy(this.q).multiply(ROLL90);
        this.m.compose(this.p, this.q2, this.s);
        glow.add(this.m, 1, 0.55, 0.2, T_STREAK);
      } else {
        const c = this.plasmaRgb;
        const r = Math.max(0.1, this.rad[i]! * 1.6);
        this.p.set(x, y, z);
        const big = r * 4.2 * flick;
        this.s.set(big, big, 1);
        this.m.compose(this.p, cq, this.s);
        glow.add(this.m, c.r * 0.7, c.g * 0.5, c.b * 0.95, T_GLOW);
        const core = r * 1.9;
        this.s.set(core, core, 1);
        this.m.compose(this.p, cq, this.s);
        glow.add(this.m, 0.85 + 0.15 * c.r, 0.8 + 0.2 * c.g, 1, T_GLOW);
        // streak behind the bolt (crossed pair)
        this.q.setFromUnitVectors(X_AXIS, this.d.set(-dx, -dy, -dz));
        const len = 0.9;
        this.p.set(x - dx * len * 0.45, y - dy * len * 0.45, z - dz * len * 0.45);
        this.s.set(len, r * 1.3, 1);
        this.m.compose(this.p, this.q, this.s);
        glow.add(this.m, c.r * 0.9, c.g * 0.6, c.b, T_STREAK);
        this.q2.copy(this.q).multiply(ROLL90);
        this.m.compose(this.p, this.q2, this.s);
        glow.add(this.m, c.r * 0.9, c.g * 0.6, c.b, T_STREAK);
      }
    }
  }

  /**
   * Nearest live projectile to `ref` (for the pooled point light): writes its position and colour (display space);
   * rockets win over plasma. Returns 0 (none), 1 (rocket) or 2 (plasma).
   */
  lightSource(ref: Vector3, outPos: Vector3, outRgb: { r: number; g: number; b: number }): number {
    let best = -1, bestD = 1e9, bestKind = 0;
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const k = this.kind[i]!;
      if (k === 0) continue;
      const dx = this.px[i]! - ref.x, dy = this.py[i]! - ref.y, dz = this.pz[i]! - ref.z;
      const d = dx * dx + dy * dy + dz * dz - (k === 1 ? 400 : 0); // rockets are favoured
      if (d < bestD) { bestD = d; best = i; bestKind = k; }
    }
    if (best < 0) return 0;
    outPos.set(this.px[best]!, this.py[best]!, this.pz[best]!);
    const c = bestKind === 1 ? this.rocketRgb : this.plasmaRgb;
    outRgb.r = c.r; outRgb.g = c.g; outRgb.b = c.b;
    return bestKind;
  }

  clear(): void {
    this.kind.fill(0);
    this.ids.fill(-1);
    this.rockets.count = 0;
    this.rocketCount = this.plasmaCount = 0;
  }

  dispose(): void {
    this.parent.remove(this.rockets);
    this.rockets.dispose();
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
  }
}
