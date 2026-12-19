// Particle systems (ARCHITECTURE §9.1): one additive (512) and one alpha (64) pool, each one draw call.
// Quads are billboarded in the vertex shader in view space (correct per eye). CPU simulation is struct-of-arrays;
// only the active range of the instance attributes is uploaded. No allocations after construction.
import {
  AdditiveBlending,
  BufferAttribute,
  DataTexture,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  Mesh,
  NormalBlending,
  RGBAFormat,
  ShaderMaterial,
  UnsignedByteType,
  type Object3D,
} from 'three';

export const ADDITIVE_CAPACITY = 512;
export const ALPHA_CAPACITY = 64;

let seed = 0x9e3779b9;
/** Cheap render-side random in [0, 1) (visual variation only; the sim never sees it). */
export function fxRand(): number {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}

export function makeGlowTexture(n = 32): DataTexture {
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = ((x + 0.5) / n) * 2 - 1, dy = ((y + 0.5) / n) * 2 - 1;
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

const VERT = /* glsl */ `
attribute vec4 posSize;
attribute vec4 color;
varying vec4 vColor;
varying vec2 vUv;
void main() {
  vColor = color;
  vUv = position.xy + 0.5;
  vec4 mv = modelViewMatrix * vec4(posSize.xyz, 1.0);
  mv.xy += position.xy * posSize.w;
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = /* glsl */ `
uniform sampler2D map;
varying vec4 vColor;
varying vec2 vUv;
void main() {
  float a = texture2D(map, vUv).a;
  gl_FragColor = vec4(vColor.rgb, vColor.a * a);
}`;

class ParticlePool {
  readonly mesh: Mesh;
  readonly geometry: InstancedBufferGeometry;
  readonly material: ShaderMaterial;
  count = 0;
  /** Emits rejected because the pool was full (perf review / smoke: must stay 0). */
  dropped = 0;
  /** Emits that overwrote a live particle (`steal`): high-priority effects when the pool is full. */
  stolen = 0;
  private stealNext = 0;
  private readonly posSize: Float32Array;
  private readonly colors: Float32Array;
  private readonly posAttr: InstancedBufferAttribute;
  private readonly colAttr: InstancedBufferAttribute;
  // simulation SoA
  private readonly px: Float32Array; private readonly py: Float32Array; private readonly pz: Float32Array;
  private readonly vx: Float32Array; private readonly vy: Float32Array; private readonly vz: Float32Array;
  private readonly age: Float32Array; private readonly life: Float32Array;
  private readonly s0: Float32Array; private readonly s1: Float32Array;
  private readonly cr: Float32Array; private readonly cg: Float32Array; private readonly cb: Float32Array; private readonly ca: Float32Array;
  private readonly grav: Float32Array; private readonly drag: Float32Array;

  constructor(readonly capacity: number, additive: boolean, map: DataTexture, order: number) {
    const c = capacity;
    this.px = new Float32Array(c); this.py = new Float32Array(c); this.pz = new Float32Array(c);
    this.vx = new Float32Array(c); this.vy = new Float32Array(c); this.vz = new Float32Array(c);
    this.age = new Float32Array(c); this.life = new Float32Array(c);
    this.s0 = new Float32Array(c); this.s1 = new Float32Array(c);
    this.cr = new Float32Array(c); this.cg = new Float32Array(c); this.cb = new Float32Array(c); this.ca = new Float32Array(c);
    this.grav = new Float32Array(c); this.drag = new Float32Array(c);
    this.posSize = new Float32Array(c * 4);
    this.colors = new Float32Array(c * 4);

    this.geometry = new InstancedBufferGeometry();
    this.geometry.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0]), 3));
    this.geometry.setIndex([0, 1, 2, 2, 1, 3]);
    this.posAttr = new InstancedBufferAttribute(this.posSize, 4).setUsage(DynamicDrawUsage);
    this.colAttr = new InstancedBufferAttribute(this.colors, 4).setUsage(DynamicDrawUsage);
    this.geometry.setAttribute('posSize', this.posAttr);
    this.geometry.setAttribute('color', this.colAttr);
    this.geometry.instanceCount = 0;

    this.material = new ShaderMaterial({
      uniforms: { map: { value: map } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: additive ? AdditiveBlending : NormalBlending,
    });
    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    this.mesh.name = additive ? 'fx.particles.add' : 'fx.particles.alpha';
  }

  emit(
    x: number, y: number, z: number, vx: number, vy: number, vz: number,
    life: number, s0: number, s1: number, r: number, g: number, b: number, a: number, grav: number, drag: number,
    steal = false,
  ): void {
    let i: number;
    if (this.count < this.capacity) i = this.count++;
    else if (steal) {
      // Full: recycle a live slot round-robin (oldest-ish; invisible in a dense burst) instead of losing a key effect.
      i = this.stealNext;
      this.stealNext = (i + 1) % this.capacity;
      this.stolen++;
    } else {
      this.dropped++;
      return;
    }
    this.px[i] = x; this.py[i] = y; this.pz[i] = z;
    this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.age[i] = 0; this.life[i] = life;
    this.s0[i] = s0; this.s1[i] = s1;
    this.cr[i] = r; this.cg[i] = g; this.cb[i] = b; this.ca[i] = a;
    this.grav[i] = grav; this.drag[i] = drag;
  }

  private move(dst: number, src: number): void {
    this.px[dst] = this.px[src]!; this.py[dst] = this.py[src]!; this.pz[dst] = this.pz[src]!;
    this.vx[dst] = this.vx[src]!; this.vy[dst] = this.vy[src]!; this.vz[dst] = this.vz[src]!;
    this.age[dst] = this.age[src]!; this.life[dst] = this.life[src]!;
    this.s0[dst] = this.s0[src]!; this.s1[dst] = this.s1[src]!;
    this.cr[dst] = this.cr[src]!; this.cg[dst] = this.cg[src]!; this.cb[dst] = this.cb[src]!; this.ca[dst] = this.ca[src]!;
    this.grav[dst] = this.grav[src]!; this.drag[dst] = this.drag[src]!;
  }

  update(dt: number): void {
    let i = 0;
    while (i < this.count) {
      const age = (this.age[i]! += dt);
      const life = this.life[i]!;
      if (age >= life) {
        const last = --this.count;
        if (i !== last) this.move(i, last);
        continue;
      }
      const damp = Math.max(0, 1 - this.drag[i]! * dt);
      const vx = (this.vx[i]! *= damp);
      const vy = (this.vy[i]! = this.vy[i]! * damp - this.grav[i]! * dt);
      const vz = (this.vz[i]! *= damp);
      const x = (this.px[i]! += vx * dt), y = (this.py[i]! += vy * dt), z = (this.pz[i]! += vz * dt);
      const t = age / life;
      const o = i * 4;
      this.posSize[o] = x; this.posSize[o + 1] = y; this.posSize[o + 2] = z;
      this.posSize[o + 3] = this.s0[i]! + (this.s1[i]! - this.s0[i]!) * t;
      const f = 1 - t;
      this.colors[o] = this.cr[i]!; this.colors[o + 1] = this.cg[i]!; this.colors[o + 2] = this.cb[i]!;
      this.colors[o + 3] = this.ca[i]! * f;
      i++;
    }
    this.geometry.instanceCount = this.count;
    const n = this.count * 4;
    this.posAttr.clearUpdateRanges(); this.colAttr.clearUpdateRanges();
    if (n > 0) {
      this.posAttr.addUpdateRange(0, n);
      this.colAttr.addUpdateRange(0, n);
      this.posAttr.needsUpdate = true;
      this.colAttr.needsUpdate = true;
    }
  }

  clear(): void {
    this.count = 0;
    this.geometry.instanceCount = 0;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

export class Particles {
  private readonly add: ParticlePool;
  private readonly alpha: ParticlePool;
  private readonly tex: DataTexture;

  constructor(private readonly parent: Object3D) {
    this.tex = makeGlowTexture(32);
    this.add = new ParticlePool(ADDITIVE_CAPACITY, true, this.tex, 7);
    this.alpha = new ParticlePool(ALPHA_CAPACITY, false, this.tex, 4);
    parent.add(this.add.mesh, this.alpha.mesh);
  }

  get glowTexture(): DataTexture { return this.tex; }
  get additiveCount(): number { return this.add.count; }
  get alphaCount(): number { return this.alpha.count; }
  /** Emits dropped because a pool was full since construction. */
  get additiveDropped(): number { return this.add.dropped; }
  get alphaDropped(): number { return this.alpha.dropped; }
  get additiveStolen(): number { return this.add.stolen; }
  get alphaStolen(): number { return this.alpha.stolen; }

  /**
   * Additive glow particle. `a` is the starting alpha; it fades linearly to 0; size lerps s0 -> s1 (metres).
   * `steal`: when the pool is full, overwrite a live particle instead of dropping this one (explosion cores).
   */
  emitAdditive(
    x: number, y: number, z: number, vx: number, vy: number, vz: number,
    life: number, s0: number, s1: number, r: number, g: number, b: number, a = 1, grav = 0, drag = 0, steal = false,
  ): void {
    this.add.emit(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, grav, drag, steal);
  }

  /** Alpha-blended particle (smoke). `steal` as for emitAdditive. */
  emitAlpha(
    x: number, y: number, z: number, vx: number, vy: number, vz: number,
    life: number, s0: number, s1: number, r: number, g: number, b: number, a = 0.5, grav = 0, drag = 0, steal = false,
  ): void {
    this.alpha.emit(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, grav, drag, steal);
  }

  update(dt: number): void {
    this.add.update(dt);
    this.alpha.update(dt);
  }

  clear(): void {
    this.add.clear();
    this.alpha.clear();
  }

  dispose(): void {
    this.parent.remove(this.add.mesh, this.alpha.mesh);
    this.add.dispose();
    this.alpha.dispose();
    this.tex.dispose();
  }
}

/** 0xRRGGBB -> display-space components in [0,1] (particles bypass colour management). */
export function hexRgb(hex: number, out: { r: number; g: number; b: number }): void {
  out.r = ((hex >> 16) & 255) / 255;
  out.g = ((hex >> 8) & 255) / 255;
  out.b = (hex & 255) / 255;
}
