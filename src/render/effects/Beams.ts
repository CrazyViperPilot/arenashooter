// Tracer / beam ribbon pool (ARCHITECTURE §9.1): camera-facing quads in one additive mesh, one draw call.
// Capacity 32. Storage is preallocated; `spawn` and `update` do not allocate.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  Vector3,
  type Object3D,
} from 'three';

export const BEAM_CAPACITY = 32;
/**
 * Thinnest drawn half-width in radians of view. A 1 cm rail core is far below a pixel at 20 m and would break up into dashes;
 * each end is widened to this angle and dimmed by the same ratio (package 8).
 */
export const MIN_BEAM_ANGLE = 0.0021;
/** Ends closer to the eye than this (metres) taper: a beam leaving the own gun starts as a point, not as a wide wedge. */
export const BEAM_TAPER_DIST = 3;

/** Width factor of a ribbon end `dist` metres from the eye. */
export function beamWidthScale(width: number, dist: number): number {
  return Math.max(Math.min(1, dist / BEAM_TAPER_DIST), (MIN_BEAM_ANGLE * dist) / width);
}

/** Immutable look of a beam; define once, pass by reference. */
export interface BeamStyle {
  readonly color: number;
  /** ribbon width in metres */
  readonly width: number;
  /** seconds (hard cap for travelling streaks) */
  readonly life: number;
  /** > 0: a streak of `streakLen` metres travels from a to b at this speed; 0: full-length ribbon fading over `life` */
  readonly speed: number;
  readonly streakLen: number;
  /** peak alpha 0..1 */
  readonly alpha: number;
  /** 0..1: how far the centre line is mixed towards white-hot (default 0.5); edges keep the colour and fade to 0 */
  readonly core?: number;
  /** full-length ribbons: exponent of the fade over `life` (default 1); 2+ = bright start, long faint afterglow */
  readonly fade?: number;
}

interface Entry {
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
  r: number; g: number; b: number;
  cr: number; cg: number; cb: number;
  style: BeamStyle;
  age: number;
  /** actor whose muzzle the start snaps to on the first drawn frame (-1: none / done) */
  actor: number;
}

export class Beams {
  readonly mesh: Mesh;
  private readonly geometry: BufferGeometry;
  private readonly material: MeshBasicMaterial;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly entries: Entry[] = [];
  private readonly tmpColor = new Color();
  private readonly start = new Vector3();
  private count = 0;
  /** High-water mark of live beams. */
  peak = 0;
  private overwrite = 0;
  private readonly parent: Object3D;
  private readonly camera: Object3D;

  constructor(parent: Object3D, camera: Object3D, readonly capacity = BEAM_CAPACITY) {
    this.parent = parent;
    this.camera = camera;
    const dummy: BeamStyle = { color: 0, width: 0, life: 1, speed: 0, streakLen: 0, alpha: 0 };
    for (let i = 0; i < capacity; i++) {
      this.entries.push({ ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, r: 1, g: 1, b: 1, cr: 1, cg: 1, cb: 1, style: dummy, age: 0, actor: -1 });
    }
    this.positions = new Float32Array(capacity * 18);
    this.colors = new Float32Array(capacity * 24);
    // per beam: 6 vertices (left / centre / right at each end), 4 triangles; the centre line is the bright one
    const index = new Uint16Array(capacity * 12);
    for (let i = 0; i < capacity; i++) {
      const v = i * 6, o = i * 12;
      index.set([v, v + 1, v + 3, v + 3, v + 1, v + 4, v + 1, v + 2, v + 4, v + 4, v + 2, v + 5], o);
    }
    this.geometry = new BufferGeometry();
    const pos = new BufferAttribute(this.positions, 3).setUsage(DynamicDrawUsage);
    const col = new BufferAttribute(this.colors, 4).setUsage(DynamicDrawUsage);
    this.geometry.setAttribute('position', pos);
    this.geometry.setAttribute('color', col);
    this.geometry.setIndex(new BufferAttribute(index, 1));
    this.geometry.setDrawRange(0, 0);
    this.material = new MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
      fog: false, // additive light like fx.glow and the particles; shares the program of reticle and damage crescents
    });
    this.material.forceSinglePass = true; // T5.1: transparent DoubleSide otherwise draws twice (back, front) and compiles a flipped program
    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.name = 'beams';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    parent.add(this.mesh);
  }

  get activeCount(): number {
    return this.count;
  }

  /**
   * Start a beam from a to b (world space). When the pool is full the slot of the round-robin cursor is reused. `actor`: the
   * start moves to that actor's muzzle in the next update (recoil has lifted the drawn weapon since the shot was simulated).
   */
  spawn(ax: number, ay: number, az: number, bx: number, by: number, bz: number, style: BeamStyle, actor = -1): void {
    let e: Entry;
    if (this.count < this.capacity) {
      e = this.entries[this.count++]!;
      if (this.count > this.peak) this.peak = this.count;
    } else {
      e = this.entries[this.overwrite]!;
      this.overwrite = (this.overwrite + 1) % this.capacity;
    }
    e.ax = ax; e.ay = ay; e.az = az; e.bx = bx; e.by = by; e.bz = bz;
    this.tmpColor.setHex(style.color);
    e.r = this.tmpColor.r; e.g = this.tmpColor.g; e.b = this.tmpColor.b;
    const w = style.core ?? 0.5;
    e.cr = e.r + (1 - e.r) * w; e.cg = e.g + (1 - e.g) * w; e.cb = e.b + (1 - e.b) * w;
    e.style = style;
    e.age = 0;
    e.actor = actor;
  }

  clear(): void {
    this.count = 0;
    this.geometry.setDrawRange(0, 0);
  }

  /** Age entries, drop finished ones (swap-remove) and rebuild the ribbon vertices of the survivors. */
  update(dt: number, muzzleOf: ((actor: number, out: Vector3) => number) | null = null): void {
    const cam = this.camera.matrixWorld.elements;
    const cx = cam[12]!, cy = cam[13]!, cz = cam[14]!;
    const P = this.positions, C = this.colors;
    let i = 0;
    while (i < this.count) {
      const e = this.entries[i]!;
      e.age += dt;
      const s = e.style;
      if (e.actor >= 0) {
        if (muzzleOf !== null && muzzleOf(e.actor, this.start) > 0) { e.ax = this.start.x; e.ay = this.start.y; e.az = this.start.z; }
        e.actor = -1;
      }
      const dx = e.bx - e.ax, dy = e.by - e.ay, dz = e.bz - e.az;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      let done = e.age >= s.life || len < 1e-4;
      let t0 = 0, t1 = 1, a0 = 1, a1 = 1;
      if (!done) {
        if (s.speed > 0) {
          const head = e.age * s.speed;
          const tail = head - s.streakLen;
          if (tail >= len) done = true;
          else {
            t1 = Math.min(head, len) / len;
            t0 = Math.max(tail, 0) / len;
            a0 = 0;
            a1 = s.alpha;
          }
        } else {
          a0 = a1 = s.alpha * Math.pow(1 - e.age / s.life, s.fade ?? 1);
        }
      }
      if (done) {
        const last = --this.count;
        if (i !== last) {
          const tmp = this.entries[i]!;
          this.entries[i] = this.entries[last]!;
          this.entries[last] = tmp;
        }
        continue; // re-process the swapped-in entry at index i
      }
      // side = normalize(dir x toCamera) * width/2
      const mx = e.ax + dx * 0.5 - cx, my = e.ay + dy * 0.5 - cy, mz = e.az + dz * 0.5 - cz;
      let sx = dy * mz - dz * my, sy = dz * mx - dx * mz, sz = dx * my - dy * mx;
      const sl = Math.sqrt(sx * sx + sy * sy + sz * sz);
      const k = sl > 1e-6 ? s.width / sl : 0; // half-width on each side of the centre line is `width`
      sx *= k; sy *= k; sz *= k;
      const p0x = e.ax + dx * t0, p0y = e.ay + dy * t0, p0z = e.az + dz * t0;
      const p1x = e.ax + dx * t1, p1y = e.ay + dy * t1, p1z = e.az + dz * t1;
      // per end: a minimum angular width (no shimmering sub-pixel ribbons, dimmed in exchange) and a taper close to the eye
      const g0 = beamWidthScale(s.width, Math.sqrt((p0x - cx) ** 2 + (p0y - cy) ** 2 + (p0z - cz) ** 2));
      const g1 = beamWidthScale(s.width, Math.sqrt((p1x - cx) ** 2 + (p1y - cy) ** 2 + (p1z - cz) ** 2));
      if (g0 > 1) a0 /= Math.sqrt(g0);
      if (g1 > 1) a1 /= Math.sqrt(g1);
      const o = i * 18;
      P[o] = p0x + sx * g0; P[o + 1] = p0y + sy * g0; P[o + 2] = p0z + sz * g0;
      P[o + 3] = p0x; P[o + 4] = p0y; P[o + 5] = p0z;
      P[o + 6] = p0x - sx * g0; P[o + 7] = p0y - sy * g0; P[o + 8] = p0z - sz * g0;
      P[o + 9] = p1x + sx * g1; P[o + 10] = p1y + sy * g1; P[o + 11] = p1z + sz * g1;
      P[o + 12] = p1x; P[o + 13] = p1y; P[o + 14] = p1z;
      P[o + 15] = p1x - sx * g1; P[o + 16] = p1y - sy * g1; P[o + 17] = p1z - sz * g1;
      const c = i * 24;
      for (let v = 0; v < 6; v++) {
        const centre = v === 1 || v === 4;
        const a = v < 3 ? a0 : a1;
        C[c + v * 4] = centre ? e.cr : e.r; C[c + v * 4 + 1] = centre ? e.cg : e.g; C[c + v * 4 + 2] = centre ? e.cb : e.b;
        C[c + v * 4 + 3] = centre ? a : 0;
      }
      i++;
    }
    this.geometry.setDrawRange(0, this.count * 12);
    (this.geometry.attributes.position as BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.color as BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.parent.remove(this.mesh);
    this.geometry.dispose();
    this.material.dispose();
  }
}
