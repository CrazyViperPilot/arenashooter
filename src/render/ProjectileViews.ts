// ProjectileViews (ARCHITECTURE §9.1, package 8): rockets are one InstancedMesh (1 draw call, vertex-coloured missile with
// fins); exhaust plumes and plasma orbs are quads in the shared GlowSprites mesh (0 extra draw calls). Interpolated between
// sim ticks. `sync` writes instance transforms; `update` emits trail particles; `writeGlow` adds the quads. No per-frame
// allocations.
//
// Launch path. The simulation starts a projectile on the aim line, 0.25 m in front of the eye (desktop) or controller, and
// that must not change. Drawn there, the shooter looked straight into the rocket's tail: its fins filled the view and the
// stacked exhaust hid the target for ~150 ms. The view therefore starts every projectile at the muzzle of the weapon that
// fired it and blends the sideways offset out over MERGE_DISTANCE metres of flight. Only the picture moves; hits, splash and
// timing keep using the simulated position.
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
import { axialFade, composeAxial } from './effects/axial';
import { FIRE_FRAMES, T_DOT, T_FIRE, T_GLOW, T_JET, T_SMOKE, T_STREAK } from './effects/FxAtlas';
import type { GlowSprites } from './effects/GlowSprites';
import { ADDITIVE_CAPACITY, ALPHA_CAPACITY, fxRand, hexRgb, type Particles } from './effects/Particles';
import { lavaSplash } from './effects/lava';
import { buildSnowballGeometry, SNOW_COLOR, SNOWBALL_RADIUS } from './effects/Snow';

/** Metres of flight between two smoke segments / embers / plasma sparks (distance based: no beads, no frame-rate dependence). */
const SMOKE_STEP = 0.8;
const EMBER_STEP = 1.3;
const PLASMA_STEP = 1.1;
/**
 * Trails are the lowest-priority particles: they are skipped while a pool is this close to full, leaving room for
 * explosions (smoke puffs, ~35 additive each). M2 firefight (8 shooters): alpha peaked at 64 and dropped puffs
 * without this.
 */
const TRAIL_ALPHA_RESERVE = 20;
const TRAIL_ADDITIVE_RESERVE = 128;
/** Flight distance over which the visual muzzle offset blends into the simulated path. */
export const MERGE_DISTANCE = 9;
/** Offsets beyond this are not a weapon in a hand (teleport, stale pose): ignored. */
const MAX_OFFSET = 1.2;
const Z_AXIS = new Vector3(0, 0, 1);
const TAIL = 0.215; // nozzle plane behind the projectile centre (metres)

/** Share of the muzzle offset left after `s` metres of flight: 1 at the muzzle, 0 from MERGE_DISTANCE on, smooth at both ends. */
export function launchBlend(s: number): number {
  const t = Math.min(1, Math.max(0, s / MERGE_DISTANCE));
  return 1 - t * t * (3 - 2 * t);
}

/**
 * Exhaust strength by view direction; `away` = flight direction . direction from the eye to the rocket. A rocket flying
 * straight away (away -> 1) shows its nozzle and the whole plume stacked on one spot, usually right over its target: the glow
 * drops to a small ember there. From the side and the front it is at full strength.
 */
export function exhaustView(away: number): number {
  const t = Math.min(1, Math.max(0, (away - 0.55) / 0.43));
  return 1 - 0.72 * t * t * (3 - 2 * t);
}

/**
 * Hammerhead round: blunt orange warhead, light body with a dark recessed waist, four swept tail fins and a dark nozzle with a
 * small hot throat. Long axis +Z (points along velocity). Unlit, so the facets carry their own light: brighter on two
 * opposite sides, which makes the slow roll visible.
 */
export function buildRocketGeometry(): BufferGeometry {
  const col = (g: BufferGeometry, r: number, gr: number, b: number, relief = 0.28): BufferGeometry => {
    const pos = g.getAttribute('position');
    const a = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const ang = Math.atan2(pos.getY(i), pos.getX(i));
      const k = 1 - relief * (0.5 - 0.5 * Math.cos(ang * 2 - 1.1));
      a[i * 3] = r * k; a[i * 3 + 1] = gr * k; a[i * 3 + 2] = b * k;
    }
    g.setAttribute('color', new BufferAttribute(a, 3));
    g.deleteAttribute('normal');
    g.deleteAttribute('uv');
    return g;
  };
  const parts: BufferGeometry[] = [];
  const tube = (r0: number, r1: number, z0: number, z1: number, c: readonly [number, number, number], open = true): void => {
    const g = new CylinderGeometry(r1, r0, z1 - z0, 10, 1, open); // +Y end = r1 = forward
    g.rotateX(Math.PI / 2);
    g.translate(0, 0, (z0 + z1) / 2);
    parts.push(col(g, ...c));
  };
  tube(0.042, 0.046, -0.17, -0.05, [0.5, 0.53, 0.6]);
  tube(0.038, 0.038, -0.05, -0.02, [0.1, 0.11, 0.13]);
  tube(0.046, 0.046, -0.02, 0.1, [0.62, 0.65, 0.71]);
  tube(0.047, 0.047, 0.035, 0.06, [1.0, 0.62, 0.12]);
  tube(0.046, 0.034, 0.1, 0.16, [1.0, 0.24, 0.08]);
  const nose = new ConeGeometry(0.034, 0.075, 10, 1, true);
  nose.rotateX(Math.PI / 2);
  nose.translate(0, 0, 0.1975);
  parts.push(col(nose, 1.0, 0.36, 0.14));
  tube(0.04, 0.028, -0.215, -0.17, [0.13, 0.13, 0.15]); // bell, flares to the rear
  const back = new CylinderGeometry(0.0405, 0.0405, 0.002, 10); // dark rear plate ...
  back.rotateX(Math.PI / 2);
  back.translate(0, 0, -0.205);
  parts.push(col(back, 0.09, 0.08, 0.09));
  const throat = new CylinderGeometry(0.019, 0.019, 0.002, 8); // ... with a small hot throat
  throat.rotateX(Math.PI / 2);
  throat.translate(0, 0, -0.2085);
  parts.push(col(throat, 1.0, 0.72, 0.36, 0));
  for (let i = 0; i < 4; i++) {
    const fin = new BoxGeometry(0.007, 0.05, 0.085);
    const p = fin.getAttribute('position');
    for (let v = 0; v < p.count; v++) if (p.getY(v) > 0 && p.getZ(v) > 0) p.setZ(v, p.getZ(v) - 0.05); // swept leading edge
    fin.translate(0, 0.064, -0.13);
    fin.rotateZ((i * Math.PI) / 2);
    parts.push(col(fin, 0.24, 0.26, 0.32));
  }
  const merged = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  return merged;
}

export class ProjectileViews {
  readonly rockets: InstancedMesh;
  /**
   * Muzzle of the weapon an actor holds (set by FxDirector); the launch path starts there. Returns the scale the weapon is
   * drawn at (desktop viewmodels are smaller and closer than life), 0 when it is not drawn.
   */
  muzzleOf: ((actor: number, out: Vector3) => number) | null = null;
  private readonly geos: BufferGeometry[] = [];
  private readonly mats: MeshBasicMaterial[] = [];
  // per pool slot (index into world.projectiles)
  private readonly kind = new Uint8Array(MAX_PROJECTILES); // 0 none (or still inside the barrel), 1 rocket, 2 plasma
  private readonly ids = new Int32Array(MAX_PROJECTILES).fill(-1);
  private readonly px = new Float32Array(MAX_PROJECTILES);
  private readonly py = new Float32Array(MAX_PROJECTILES);
  private readonly pz = new Float32Array(MAX_PROJECTILES);
  private readonly dx = new Float32Array(MAX_PROJECTILES);
  private readonly dy = new Float32Array(MAX_PROJECTILES);
  private readonly dz = new Float32Array(MAX_PROJECTILES);
  private readonly rad = new Float32Array(MAX_PROJECTILES);
  /** launch point on the sim path, muzzle offset across the path, distance of the muzzle along it, metres flown */
  private readonly start = new Float32Array(MAX_PROJECTILES * 3);
  private readonly offset = new Float32Array(MAX_PROJECTILES * 3);
  private readonly muzzleAt = new Float32Array(MAX_PROJECTILES);
  private readonly scale0 = new Float32Array(MAX_PROJECTILES); // drawn scale at the muzzle, 1 once merged
  private readonly scale = new Float32Array(MAX_PROJECTILES);
  private readonly flown = new Float32Array(MAX_PROJECTILES);
  private readonly trail = new Float32Array(MAX_PROJECTILES); // flown distance up to which smoke / sparks are emitted
  private readonly ember = new Float32Array(MAX_PROJECTILES);
  private readonly own = new Uint8Array(MAX_PROJECTILES);
  private readonly sunk = new Int32Array(MAX_PROJECTILES).fill(-1); // id of the projectile that went into the lava
  private rocketCount = 0;
  private plasmaCount = 0;
  private time = 0;

  private readonly m = new Matrix4();
  private readonly p = new Vector3();
  private readonly d = new Vector3();
  private readonly s = new Vector3();
  private readonly eye = new Vector3();
  private readonly q = new Quaternion();
  private readonly q2 = new Quaternion();
  private readonly cq = new Quaternion();
  private readonly colorScratch = new Color();
  private readonly rocketRgb = { r: 1, g: 1, b: 1 };
  private readonly plasmaRgb = { r: 1, g: 1, b: 1 };

  /** `snow` (Christmas mode): rockets and plasma are snowballs, both drawn by the rocket mesh. */
  constructor(private readonly parent: Object3D, private readonly particles: Particles, private readonly snow = false) {
    const rg = snow ? buildSnowballGeometry(2) : buildRocketGeometry();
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
    hexRgb(snow ? SNOW_COLOR : WEAPONS.rocket.color, this.rocketRgb);
    hexRgb(snow ? SNOW_COLOR : WEAPONS.plasma.color, this.plasmaRgb);
  }

  get activeRockets(): number { return this.rocketCount; }
  get activePlasma(): number { return this.plasmaCount; }

  /** Drawn position of pool slot `i` (false while empty or inside the barrel). */
  getVisual(i: number, out: Vector3): boolean {
    if (this.kind[i] === 0 || this.kind[i] === undefined) return false;
    out.set(this.px[i]!, this.py[i]!, this.pz[i]!);
    return true;
  }

  /** First sight of a projectile: remember where its path starts and how far off that path the firing muzzle sits. */
  private launch(i: number, owner: number): void {
    const o = i * 3;
    this.flown[i] = 0;
    this.offset[o] = this.offset[o + 1] = this.offset[o + 2] = 0;
    this.muzzleAt[i] = 0;
    this.scale0[i] = 1;
    const drawn = this.muzzleOf === null ? 0 : this.muzzleOf(owner, this.p);
    if (drawn > 0) {
      const x = this.p.x - this.start[o]!, y = this.p.y - this.start[o + 1]!, z = this.p.z - this.start[o + 2]!;
      const along = x * this.dx[i]! + y * this.dy[i]! + z * this.dz[i]!;
      const lx = x - along * this.dx[i]!, ly = y - along * this.dy[i]!, lz = z - along * this.dz[i]!;
      if (Math.abs(along) < MAX_OFFSET && lx * lx + ly * ly + lz * lz < MAX_OFFSET * MAX_OFFSET) {
        this.offset[o] = lx; this.offset[o + 1] = ly; this.offset[o + 2] = lz;
        this.muzzleAt[i] = Math.max(0, along);
        this.scale0[i] = Math.min(1, drawn);
      }
    }
    this.trail[i] = this.muzzleAt[i]! + 0.5;
    this.ember[i] = this.muzzleAt[i]! + 0.8;
  }

  /** `playerId`: the local player (their own trail is drawn lighter: it lies on the line of sight). */
  sync(world: World, alpha: number, playerId = -1): void {
    const lava = world.map.lava ?? -Infinity;
    let nr = 0, np = 0, n = 0;
    const list = world.projectiles;
    for (let i = 0; i < list.length && i < MAX_PROJECTILES; i++) {
      const pr = list[i]!;
      let k = 0;
      if (pr.active) k = pr.weapon === 'rocket' ? 1 : pr.weapon === 'plasma' ? 2 : 0;
      if (k === 0) { this.kind[i] = 0; this.ids[i] = -1; continue; }
      const o = i * 3;
      // direction from velocity (fallback: previous direction kept)
      const vl = Math.hypot(pr.vel.x, pr.vel.y, pr.vel.z);
      if (vl > 1e-3) { this.dx[i] = pr.vel.x / vl; this.dy[i] = pr.vel.y / vl; this.dz[i] = pr.vel.z / vl; }
      else if (this.dx[i] === 0 && this.dy[i] === 0 && this.dz[i] === 0) this.dz[i] = 1;
      const x = pr.prevPos.x + (pr.pos.x - pr.prevPos.x) * alpha;
      const y = pr.prevPos.y + (pr.pos.y - pr.prevPos.y) * alpha;
      const z = pr.prevPos.z + (pr.pos.z - pr.prevPos.z) * alpha;
      if (this.ids[i] !== pr.id) {
        this.ids[i] = pr.id;
        this.start[o] = pr.prevPos.x; this.start[o + 1] = pr.prevPos.y; this.start[o + 2] = pr.prevPos.z;
        this.own[i] = pr.owner === playerId ? 1 : 0;
        this.launch(i, pr.owner);
      }
      const flown = (x - this.start[o]!) * this.dx[i]! + (y - this.start[o + 1]!) * this.dy[i]! + (z - this.start[o + 2]!) * this.dz[i]!;
      this.flown[i] = flown;
      // still behind the muzzle plane: hidden by the barrel, and on desktop right in front of the eye
      if (flown < this.muzzleAt[i]!) { this.kind[i] = 0; continue; }
      this.kind[i] = k;
      const w = launchBlend(flown - this.muzzleAt[i]!);
      this.px[i] = x + this.offset[o]! * w;
      this.py[i] = y + this.offset[o + 1]! * w;
      this.pz[i] = z + this.offset[o + 2]! * w;
      if (this.py[i]! < lava) { // gone below the mirror of the lava: only a splash is seen of it
        if (this.kind[i] !== 0 && this.sunk[i] !== pr.id) { this.sunk[i] = pr.id; lavaSplash(this.particles, this.px[i]!, lava, this.pz[i]!, k === 1 ? 1 : 0.5); }
        this.kind[i] = 0;
        continue;
      }
      const sc = 1 + (this.scale0[i]! - 1) * w * w;
      this.scale[i] = sc;
      this.rad[i] = pr.radius * sc;
      if (k === 1) nr++;
      else np++;
      if (this.snow) {
        const r = SNOWBALL_RADIUS[pr.weapon] * sc;
        this.m.makeScale(r, r, r).setPosition(this.px[i]!, this.py[i]!, this.pz[i]!);
        this.rockets.setMatrixAt(n, this.m);
        this.rockets.setColorAt(n++, this.colorScratch.setRGB(1, 1, 1));
      } else if (k === 1) {
        this.p.set(this.px[i]!, this.py[i]!, this.pz[i]!);
        this.d.set(this.dx[i]!, this.dy[i]!, this.dz[i]!);
        this.q.setFromUnitVectors(Z_AXIS, this.d);
        // slow roll about the flight axis
        this.q2.setFromAxisAngle(Z_AXIS, this.time * 9 + i);
        this.q.multiply(this.q2);
        this.s.set(sc, sc, sc);
        this.m.compose(this.p, this.q, this.s);
        this.rockets.setMatrixAt(n, this.m);
        this.rockets.setColorAt(n++, this.colorScratch.setRGB(1, 1, 1));
      }
    }
    this.rocketCount = nr;
    this.plasmaCount = np;
    this.rockets.count = n;
    this.rockets.instanceMatrix.needsUpdate = true;
    if (this.rockets.instanceColor) this.rockets.instanceColor.needsUpdate = true;
  }

  /** Trail particles at fixed distances along the path (the render clock only ages them). */
  update(dt: number): void {
    this.time += dt;
    const P = this.particles;
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const k = this.kind[i]!;
      if (k === 0) continue;
      const x = this.px[i]!, y = this.py[i]!, z = this.pz[i]!;
      const dx = this.dx[i]!, dy = this.dy[i]!, dz = this.dz[i]!;
      const flown = this.flown[i]!;
      if (k === 1) {
        // smoke: overlapping segments stretched along the path, a continuous tail instead of a row of puffs
        const own = this.own[i] === 1;
        let guard = 0;
        while (flown - 0.55 >= this.trail[i]! && guard++ < 4) {
          const back = flown - this.trail[i]!;
          this.trail[i]! += SMOKE_STEP;
          if (P.alphaCount >= ALPHA_CAPACITY - TRAIL_ALPHA_RESERVE) continue;
          const g = (this.snow ? 0.8 : 0.4) + 0.12 * fxRand(); // powder snow or smoke
          P.emitAlpha(
            x - dx * back, y - dy * back, z - dz * back,
            -dx * 0.9 + (fxRand() - 0.5) * 0.12, -dy * 0.9 + 0.14 + fxRand() * 0.1, -dz * 0.9 + (fxRand() - 0.5) * 0.12,
            0.6 + fxRand() * 0.2, own ? 0.08 : 0.14, own ? 0.32 : 0.46, g, g, g * 1.06, own ? 0.22 : 0.62, 0, 0, false, T_SMOKE, 1.05,
          );
        }
        if (guard >= 4) this.trail[i] = flown;
        while (flown - 0.3 >= this.ember[i]!) {
          const back = flown - this.ember[i]!;
          this.ember[i]! += EMBER_STEP * (0.7 + 0.6 * fxRand());
          if (P.additiveCount >= ADDITIVE_CAPACITY - TRAIL_ADDITIVE_RESERVE) continue;
          P.emitAdditive(
            x - dx * back, y - dy * back, z - dz * back, -dx * 2 + (fxRand() - 0.5) * 1.8, -dy * 2 + (fxRand() - 0.5) * 1.8 + 0.4, -dz * 2 + (fxRand() - 0.5) * 1.8,
            0.3 + 0.15 * fxRand(), 0.02, 0.008, this.snow ? 0.8 : 1, this.snow ? 0.9 : 0.6, this.snow ? 1 : 0.2, 1, 5, 0.6, false, T_STREAK, 0.03,
          );
        }
      } else {
        // ion sparks shed by the orb
        let guard = 0;
        while (flown - 0.2 >= this.trail[i]! && guard++ < 3) {
          const back = flown - this.trail[i]!;
          this.trail[i]! += PLASMA_STEP;
          if (P.additiveCount >= ADDITIVE_CAPACITY - TRAIL_ADDITIVE_RESERVE) continue;
          P.emitAdditive(
            x - dx * back, y - dy * back, z - dz * back, (fxRand() - 0.5) * 0.9, (fxRand() - 0.5) * 0.9, (fxRand() - 0.5) * 0.9,
            0.24, 0.05, 0.01, this.plasmaRgb.r, this.plasmaRgb.g, this.plasmaRgb.b, 0.85, 0, 1.5, false, T_DOT,
          );
        }
        if (guard >= 3) this.trail[i] = flown;
      }
    }
  }

  /** Writes the exhaust plumes and plasma orbs into the shared glow mesh. */
  writeGlow(glow: GlowSprites, camera: Object3D): void {
    if (this.rocketCount + this.plasmaCount === 0) return;
    const cq = camera.getWorldQuaternion(this.cq);
    const eye = camera.getWorldPosition(this.eye);
    const t = this.time;
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const k = this.kind[i]!;
      if (k === 0) continue;
      const x = this.px[i]!, y = this.py[i]!, z = this.pz[i]!;
      const dx = this.dx[i]!, dy = this.dy[i]!, dz = this.dz[i]!;
      const ex = x - eye.x, ey = y - eye.y, ez = z - eye.z;
      const dist = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1;
      const away = (ex * dx + ey * dy + ez * dz) / dist;
      if (this.snow) {
        // no exhaust, only a pale halo; a big ball coming towards the eye keeps the rocket's wider warning corona
        const front = k === 1 ? Math.max(0, -away) : 0;
        const sz = SNOWBALL_RADIUS[k === 1 ? 'rocket' : 'plasma'] * 4.5 * this.scale[i]! + front * 0.03 * Math.min(dist, 25);
        const v = 0.4 * exhaustView(away);
        this.p.set(x, y, z);
        this.m.compose(this.p, cq, this.s.set(sz, sz, 1));
        glow.add(this.m, this.rocketRgb.r * v, this.rocketRgb.g * v, this.rocketRgb.b * v, T_GLOW);
        continue;
      }
      const flick = 0.92 + 0.08 * Math.sin(t * 61 + i * 3.1) + 0.06 * Math.sin(t * 97 + i);
      const out = this.flown[i]! - this.muzzleAt[i]!; // metres since the muzzle: the plume cannot reach back into the gun
      if (k === 1) {
        const v = exhaustView(away) * flick;
        const sc = this.scale[i]!, tail = TAIL * sc;
        const nx = x - dx * tail, ny = y - dy * tail, nz = z - dz * tail;
        const len = Math.min(0.85 * flick, 0.12 + out * 0.8) * sc;
        // outer flame and white-hot inner cone, one eye-facing quad each
        let f = axialFade(composeAxial(this.m, nx, ny, nz, -dx, -dy, -dz, len, 0.19 * sc, eye));
        glow.add(this.m, 1.0 * f, 0.5 * f, 0.16 * f, T_JET);
        f = axialFade(composeAxial(this.m, nx, ny, nz, -dx, -dy, -dz, len * 0.42, 0.085 * sc, eye));
        glow.add(this.m, 1.0 * f, 0.82 * f, 0.55 * f, T_JET);
        // nozzle glow; a rocket coming towards the eye gets a wider, still transparent corona as a warning (constant on screen)
        const front = Math.max(0, -away);
        const sz = (0.17 + front * (0.34 + 0.04 * Math.min(dist, 25))) * sc;
        this.p.set(nx, ny, nz);
        this.m.compose(this.p, cq, this.s.set(sz, sz, 1));
        glow.add(this.m, (1 + 0.5 * front) * v, (0.58 + 0.2 * front) * v, (0.22 + 0.04 * front) * v, T_GLOW);
      } else {
        const c = this.plasmaRgb;
        const r = Math.max(0.1 * this.scale[i]!, this.rad[i]! * 1.6);
        const v = 0.5 + 0.5 * exhaustView(away);
        this.p.set(x, y, z);
        // orb: white-violet core, turbulent shell turning around it, narrow halo
        const core = r * 1.15 * flick;
        this.m.compose(this.p, cq, this.s.set(core, core, 1));
        glow.add(this.m, 0.92 * v, 0.8 * v, 1 * v, T_DOT);
        const shell = r * 2.1;
        this.q2.setFromAxisAngle(Z_AXIS, t * 14 + i * 1.7);
        this.q.copy(cq).multiply(this.q2);
        this.m.compose(this.p, this.q, this.s.set(shell, shell, 1));
        glow.add(this.m, c.r * v, c.g * 0.75 * v, c.b * v, T_FIRE + 1 + (Math.floor(t * 24 + i) % (FIRE_FRAMES - 1)));
        const halo = r * 3 * flick;
        this.m.compose(this.p, cq, this.s.set(halo, halo, 1));
        glow.add(this.m, c.r * 0.45 * v, c.g * 0.35 * v, c.b * 0.55 * v, T_GLOW);
        // drawn-out tail
        const len = Math.min(0.75, 0.1 + out * 0.8);
        const f = axialFade(composeAxial(this.m, x, y, z, -dx, -dy, -dz, len, r * 1.1, eye)) * 0.9;
        glow.add(this.m, c.r * f, c.g * 0.6 * f, c.b * f, T_JET);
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
