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
  type Object3D,
} from 'three';

export const BEAM_CAPACITY = 32;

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
}

interface Entry {
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
  r: number; g: number; b: number;
  style: BeamStyle;
  age: number;
}

export class Beams {
  readonly mesh: Mesh;
  private readonly geometry: BufferGeometry;
  private readonly material: MeshBasicMaterial;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly entries: Entry[] = [];
  private readonly tmpColor = new Color();
  private count = 0;
  private overwrite = 0;
  private readonly parent: Object3D;
  private readonly camera: Object3D;

  constructor(parent: Object3D, camera: Object3D, readonly capacity = BEAM_CAPACITY) {
    this.parent = parent;
    this.camera = camera;
    const dummy: BeamStyle = { color: 0, width: 0, life: 1, speed: 0, streakLen: 0, alpha: 0 };
    for (let i = 0; i < capacity; i++) {
      this.entries.push({ ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, r: 1, g: 1, b: 1, style: dummy, age: 0 });
    }
    this.positions = new Float32Array(capacity * 12);
    this.colors = new Float32Array(capacity * 16);
    const index = new Uint16Array(capacity * 6);
    for (let i = 0; i < capacity; i++) {
      const v = i * 4, o = i * 6;
      index[o] = v; index[o + 1] = v + 1; index[o + 2] = v + 2;
      index[o + 3] = v + 2; index[o + 4] = v + 1; index[o + 5] = v + 3;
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
    });
    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.name = 'beams';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    parent.add(this.mesh);
  }

  get activeCount(): number {
    return this.count;
  }

  /** Start a beam from a to b (world space). When the pool is full the slot of the round-robin cursor is reused. */
  spawn(ax: number, ay: number, az: number, bx: number, by: number, bz: number, style: BeamStyle): void {
    let e: Entry;
    if (this.count < this.capacity) {
      e = this.entries[this.count++]!;
    } else {
      e = this.entries[this.overwrite]!;
      this.overwrite = (this.overwrite + 1) % this.capacity;
    }
    e.ax = ax; e.ay = ay; e.az = az; e.bx = bx; e.by = by; e.bz = bz;
    this.tmpColor.setHex(style.color);
    e.r = this.tmpColor.r; e.g = this.tmpColor.g; e.b = this.tmpColor.b;
    e.style = style;
    e.age = 0;
  }

  clear(): void {
    this.count = 0;
    this.geometry.setDrawRange(0, 0);
  }

  /** Age entries, drop finished ones (swap-remove) and rebuild the ribbon vertices of the survivors. */
  update(dt: number): void {
    const cam = this.camera.matrixWorld.elements;
    const cx = cam[12]!, cy = cam[13]!, cz = cam[14]!;
    const P = this.positions, C = this.colors;
    let i = 0;
    while (i < this.count) {
      const e = this.entries[i]!;
      e.age += dt;
      const s = e.style;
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
          const f = 1 - e.age / s.life;
          a0 = a1 = s.alpha * f;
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
      const k = sl > 1e-6 ? (s.width * 0.5) / sl : 0;
      sx *= k; sy *= k; sz *= k;
      const p0x = e.ax + dx * t0, p0y = e.ay + dy * t0, p0z = e.az + dz * t0;
      const p1x = e.ax + dx * t1, p1y = e.ay + dy * t1, p1z = e.az + dz * t1;
      const o = i * 12;
      P[o] = p0x + sx; P[o + 1] = p0y + sy; P[o + 2] = p0z + sz;
      P[o + 3] = p0x - sx; P[o + 4] = p0y - sy; P[o + 5] = p0z - sz;
      P[o + 6] = p1x + sx; P[o + 7] = p1y + sy; P[o + 8] = p1z + sz;
      P[o + 9] = p1x - sx; P[o + 10] = p1y - sy; P[o + 11] = p1z - sz;
      const c = i * 16;
      for (let v = 0; v < 4; v++) {
        const a = v < 2 ? a0 : a1;
        C[c + v * 4] = e.r; C[c + v * 4 + 1] = e.g; C[c + v * 4 + 2] = e.b; C[c + v * 4 + 3] = a;
      }
      i++;
    }
    this.geometry.setDrawRange(0, this.count * 6);
    (this.geometry.attributes.position as BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.color as BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.parent.remove(this.mesh);
    this.geometry.dispose();
    this.material.dispose();
  }
}
