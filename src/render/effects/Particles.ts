// Particle systems (ARCHITECTURE §9.1): one additive (512) and one alpha (64) pool, each one draw call.
// Both pools blend premultiplied (ONE, ONE_MINUS_SRC_ALPHA) with one shared program: the shader writes how much of the
// background a sprite hides. Glows hide nothing (additive), smoke and debris hide what they cover, fire sits in between, so
// overlapping flames keep their structure instead of adding up to a white disc (package 8).
// Quads are billboarded in the vertex shader in view space (correct per eye). CPU simulation is struct-of-arrays;
// only the active range of the instance attributes is uploaded. No allocations after construction.
import {
  AddEquation,
  BufferAttribute,
  CustomBlending,
  DataTexture,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  RGBAFormat,
  ShaderMaterial,
  UnsignedByteType,
  type Object3D,
} from 'three';
import { ATLAS_GLSL, makeFxAtlas } from './FxAtlas';
import { persistentRange } from './updateRange';

export const ADDITIVE_CAPACITY = 512;
export const ALPHA_CAPACITY = 64;
/**
 * T5.1 overdraw cap: a round (non-streak) particle is never wider than this fraction of its view depth, i.e. it covers at most
 * ~(cap / (2 tan(fov / 2)))^2 of the view (about 25 % at 0.8 on a 90 deg lens) however close the camera is. Before, a rocket
 * detonating 3 m away stacked ~6 additive layers of 3-5 m sprites over the whole view (fill-rate on Quest, white-out in VR).
 * Sprites farther away than 1.25 x their size are unaffected. The comfort side of the flash is T5.4's.
 */
export const PARTICLE_SCREEN_CAP = 0.8;
/** T5.4: round sprites wider than ~0.6 x view depth dim down to this opacity multiplier (full at <= 0.6, min at >= 1.2). */
export const PARTICLE_NEAR_DIM = 0.4;
/** T5.4: billboards are lifted toward the eye by this fraction of their size (max PARTICLE_LIFT_MAX m): soft wall clipping. */
export const PARTICLE_LIFT_FRAC = 0.35;
export const PARTICLE_LIFT_MAX = 1.2;
/**
 * Sprites fade out between these view depths (metres), so nothing is cut open by the near plane or pasted over an eye. Shared
 * with GlowSprites. The far end stays below the depth of the desktop muzzle (0.47 m) and of an arm's-length VR muzzle.
 */
export const NEAR_FADE: readonly [number, number] = [0.14, 0.4];
/** Thinnest drawn spark (radians of view): below that the width is held and the brightness drops instead (no flicker). */
export const MIN_SPARK_ANGLE = 0.0016;
/** `flip` values below 0: opaque debris in the additive pool. */
export const FLIP_CHIP_HOT = -1; // starts glowing, cools to its own colour
export const FLIP_CHIP = -2; // cold fragment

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
attribute vec4 misc; // tile, roll (rad), age fraction, flipbook frames (0 = none)
attribute vec4 vel;  // world velocity, stretch (metres of streak per m/s of screen speed; 0 = round sprite)
varying vec4 vColor;
varying vec2 vUv;
varying vec3 vMisc;
varying float vFade;
void main() {
  vColor = color;
  vFade = 1.0;
  vUv = position.xy + 0.5;
  vMisc = vec3(misc.x, misc.z, misc.w);
  vec4 mv = modelViewMatrix * vec4(posSize.xyz, 1.0);
  float s = posSize.w;
  float near = smoothstep(${NEAR_FADE[0].toFixed(2)}, ${NEAR_FADE[1].toFixed(2)}, -mv.z);
  if (vel.w > 0.0) {
    vec2 v = (modelViewMatrix * vec4(vel.xyz, 0.0)).xy;
    float sp = length(v);
    vec2 d = sp > 1e-3 ? v / sp : vec2(1.0, 0.0);
    float len = s + vel.w * sp;
    float thin = max(s, ${MIN_SPARK_ANGLE.toFixed(4)} * -mv.z);
    vFade = s / max(thin, 1e-5);
    mv.xy += d * (position.x * len) + vec2(-d.y, d.x) * (position.y * thin);
  } else {
    float depth = max(-mv.z, 0.05);
    // T5.4 comfort: a sprite wider than ~0.6 x its view depth dims to ${PARTICLE_NEAR_DIM.toFixed(2)} (a close rocket flashes instead of whiting out)
    vFade = 1.0 - (1.0 - ${PARTICLE_NEAR_DIM.toFixed(2)}) * smoothstep(0.6, 1.2, s / depth);
    s = min(s, ${PARTICLE_SCREEN_CAP.toFixed(2)} * depth);
    // T5.4 soft clip: lift the billboard toward the eye (screen position and size unchanged) so it does not hard-cut into the
    // wall / pillar it sits in front of; at most ${PARTICLE_LIFT_MAX.toFixed(1)} m, never past half the view depth
    float lift = min(min(${PARTICLE_LIFT_FRAC.toFixed(2)} * s, ${PARTICLE_LIFT_MAX.toFixed(1)}), 0.5 * depth);
    float k = (depth - lift) / depth;
    mv.xyz *= k;
    s *= k;
    float c = cos(misc.y), sn = sin(misc.y);
    mv.xy += vec2(c * position.x - sn * position.y, sn * position.x + c * position.y) * s;
  }
  vFade *= near;
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = /* glsl */ `
uniform sampler2D map;
uniform float occlusion; // of plain sprites: 0 additive pool, 1 smoke pool
varying vec4 vColor;
varying vec2 vUv;
varying vec3 vMisc;
varying float vFade;
${ATLAS_GLSL}
void main() {
  float a;
  float hide = occlusion;
  vec3 rgb = vColor.rgb;
  if (vMisc.z > 0.5) {
    // Fire: cross-fade the eroding frames. Local temperature falls with age, so every lobe runs white -> yellow -> orange ->
    // dark red -> soot from its rim inwards; the sooty parts hide the background, the hot ones shine over it.
    float pos = vMisc.y * (vMisc.z - 1.0);
    float i = floor(pos);
    vec4 t = mix(texture2D(map, atlasUv(vMisc.x + i, vUv)), texture2D(map, atlasUv(vMisc.x + min(i + 1.0, vMisc.z - 1.0), vUv)), pos - i);
    a = t.a;
    float temp = clamp(0.42 + t.r * 0.95 - vMisc.y * 1.05, 0.0, 1.0);
    rgb *= mix(mix(vec3(0.05, 0.04, 0.04), vec3(0.62, 0.12, 0.03), smoothstep(0.0, 0.3, temp)),
      mix(vec3(1.0, 0.45, 0.09), vec3(1.0, 0.9, 0.62), smoothstep(0.6, 1.0, temp)), smoothstep(0.22, 0.62, temp));
    hide = 0.82 - 0.3 * temp;
  } else {
    vec4 t = texture2D(map, atlasUv(vMisc.x, vUv));
    a = t.a;
    if (vMisc.z < -0.5) {
      hide = 1.0;
      rgb = vMisc.z < -1.5 ? rgb : mix(vec3(1.0, 0.62, 0.2), rgb, smoothstep(0.05, 0.5, vMisc.y));
    } else {
      rgb = mix(rgb, vec3(1.0), t.r * 0.7) * t.g;
    }
  }
  a *= vColor.a * vFade;
  gl_FragColor = vec4(rgb * a, a * hide);
}`;

class ParticlePool {
  readonly mesh: Mesh;
  readonly geometry: InstancedBufferGeometry;
  readonly material: ShaderMaterial;
  count = 0;
  /** High-water mark of live particles since construction (perf review / smoke log). */
  peak = 0;
  /** Emits rejected because the pool was full (perf review / smoke: must stay 0). */
  dropped = 0;
  /** Emits that overwrote a live particle (`steal`): high-priority effects when the pool is full. */
  stolen = 0;
  private stealNext = 0;
  private readonly posSize: Float32Array;
  private readonly colors: Float32Array;
  private readonly miscA: Float32Array;
  private readonly velA: Float32Array;
  private readonly posAttr: InstancedBufferAttribute;
  private readonly colAttr: InstancedBufferAttribute;
  private readonly miscAttr: InstancedBufferAttribute;
  private readonly velAttr: InstancedBufferAttribute;
  // simulation SoA
  private readonly px: Float32Array; private readonly py: Float32Array; private readonly pz: Float32Array;
  private readonly vx: Float32Array; private readonly vy: Float32Array; private readonly vz: Float32Array;
  private readonly age: Float32Array; private readonly life: Float32Array;
  private readonly s0: Float32Array; private readonly s1: Float32Array;
  private readonly cr: Float32Array; private readonly cg: Float32Array; private readonly cb: Float32Array; private readonly ca: Float32Array;
  private readonly grav: Float32Array; private readonly drag: Float32Array;
  private readonly tile: Float32Array; private readonly roll: Float32Array; private readonly spin: Float32Array;
  private readonly stretch: Float32Array; private readonly flip: Float32Array;
  private readonly uploadPos: (count: number) => void; private readonly uploadCol: (count: number) => void;
  private readonly uploadMisc: (count: number) => void; private readonly uploadVel: (count: number) => void;

  constructor(readonly capacity: number, private readonly additive: boolean, map: DataTexture, order: number) {
    const c = capacity;
    const f = (): Float32Array => new Float32Array(c);
    this.px = f(); this.py = f(); this.pz = f();
    this.vx = f(); this.vy = f(); this.vz = f();
    this.age = f(); this.life = f();
    this.s0 = f(); this.s1 = f();
    this.cr = f(); this.cg = f(); this.cb = f(); this.ca = f();
    this.grav = f(); this.drag = f();
    this.tile = f(); this.roll = f(); this.spin = f(); this.stretch = f(); this.flip = f();
    this.posSize = new Float32Array(c * 4);
    this.colors = new Float32Array(c * 4);
    this.miscA = new Float32Array(c * 4);
    this.velA = new Float32Array(c * 4);

    this.geometry = new InstancedBufferGeometry();
    this.geometry.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0]), 3));
    this.geometry.setIndex([0, 1, 2, 2, 1, 3]);
    this.posAttr = new InstancedBufferAttribute(this.posSize, 4).setUsage(DynamicDrawUsage);
    this.colAttr = new InstancedBufferAttribute(this.colors, 4).setUsage(DynamicDrawUsage);
    this.miscAttr = new InstancedBufferAttribute(this.miscA, 4).setUsage(DynamicDrawUsage);
    this.velAttr = new InstancedBufferAttribute(this.velA, 4).setUsage(DynamicDrawUsage);
    this.geometry.setAttribute('posSize', this.posAttr);
    this.geometry.setAttribute('color', this.colAttr);
    this.geometry.setAttribute('misc', this.miscAttr);
    this.geometry.setAttribute('vel', this.velAttr);
    this.geometry.instanceCount = 0;
    this.uploadPos = persistentRange(this.posAttr);
    this.uploadCol = persistentRange(this.colAttr);
    this.uploadMisc = persistentRange(this.miscAttr);
    this.uploadVel = persistentRange(this.velAttr);

    this.material = new ShaderMaterial({
      uniforms: { map: { value: map }, occlusion: { value: additive ? 0 : 1 } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    });
    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    this.mesh.name = additive ? 'fx.particles.add' : 'fx.particles.alpha';
  }

  emit(
    x: number, y: number, z: number, vx: number, vy: number, vz: number,
    life: number, s0: number, s1: number, r: number, g: number, b: number, a: number, grav: number, drag: number,
    steal: boolean, tile: number, stretch: number, spin: number, flip: number, delay: number,
  ): void {
    let i: number;
    if (this.count < this.capacity) {
      i = this.count++;
      if (this.count > this.peak) this.peak = this.count;
    } else if (steal) {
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
    this.age[i] = -delay; this.life[i] = life;
    this.s0[i] = s0; this.s1[i] = s1;
    this.cr[i] = r; this.cg[i] = g; this.cb[i] = b; this.ca[i] = a;
    this.grav[i] = grav; this.drag[i] = drag;
    this.tile[i] = tile; this.stretch[i] = stretch; this.spin[i] = spin; this.flip[i] = flip;
    this.roll[i] = fxRand() * 6.2831853;
  }

  private move(dst: number, src: number): void {
    this.px[dst] = this.px[src]!; this.py[dst] = this.py[src]!; this.pz[dst] = this.pz[src]!;
    this.vx[dst] = this.vx[src]!; this.vy[dst] = this.vy[src]!; this.vz[dst] = this.vz[src]!;
    this.age[dst] = this.age[src]!; this.life[dst] = this.life[src]!;
    this.s0[dst] = this.s0[src]!; this.s1[dst] = this.s1[src]!;
    this.cr[dst] = this.cr[src]!; this.cg[dst] = this.cg[src]!; this.cb[dst] = this.cb[src]!; this.ca[dst] = this.ca[src]!;
    this.grav[dst] = this.grav[src]!; this.drag[dst] = this.drag[src]!;
    this.tile[dst] = this.tile[src]!; this.roll[dst] = this.roll[src]!; this.spin[dst] = this.spin[src]!;
    this.stretch[dst] = this.stretch[src]!; this.flip[dst] = this.flip[src]!;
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
      if (age < 0) { // scheduled (a later stage of an explosion): holds its slot, draws nothing, does not move yet
        this.posSize[i * 4 + 3] = 0;
        this.colors[i * 4 + 3] = 0;
        this.velA[i * 4 + 3] = 0;
        i++;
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
      const f = 1 - t;
      const flip = this.flip[i]!;
      this.posSize[o + 3] = this.s0[i]! + (this.s1[i]! - this.s0[i]!) * (flip > 0 ? 1 - f * f * f : t); // fire bursts out, then hangs
      this.colors[o] = this.cr[i]!; this.colors[o + 1] = this.cg[i]!; this.colors[o + 2] = this.cb[i]!;
      // fire keeps full strength longer (its frames erode), debris vanishes at the end, smoke also fades in; glows fade linearly
      this.colors[o + 3] = this.ca[i]! * (flip > 0 ? Math.min(1, f * 1.8) : flip < 0 ? Math.min(1, f * 4) : this.additive ? f : f * Math.min(1, t * 8));
      this.miscA[o] = this.tile[i]!;
      this.miscA[o + 1] = this.roll[i]! + this.spin[i]! * age;
      this.miscA[o + 2] = t;
      this.miscA[o + 3] = flip;
      this.velA[o] = vx; this.velA[o + 1] = vy; this.velA[o + 2] = vz; this.velA[o + 3] = this.stretch[i]!;
      i++;
    }
    this.geometry.instanceCount = this.count;
    const n = this.count * 4;
    this.uploadPos(n); this.uploadCol(n); this.uploadMisc(n); this.uploadVel(n);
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
    this.tex = makeFxAtlas();
    this.add = new ParticlePool(ADDITIVE_CAPACITY, true, this.tex, 7);
    this.alpha = new ParticlePool(ALPHA_CAPACITY, false, this.tex, 4);
    parent.add(this.add.mesh, this.alpha.mesh);
  }

  /** The shared effect atlas (see FxAtlas.ts); GlowSprites samples the same texture. */
  get atlas(): DataTexture { return this.tex; }
  /** @deprecated kept for M2 callers: the atlas replaces the old glow texture (tile 0 is the glow). */
  get glowTexture(): DataTexture { return this.tex; }
  get additiveCount(): number { return this.add.count; }
  get alphaCount(): number { return this.alpha.count; }
  /** High-water marks since construction. */
  get additivePeak(): number { return this.add.peak; }
  get alphaPeak(): number { return this.alpha.peak; }
  /** Emits dropped because a pool was full since construction. */
  get additiveDropped(): number { return this.add.dropped; }
  get alphaDropped(): number { return this.alpha.dropped; }
  get additiveStolen(): number { return this.add.stolen; }
  get alphaStolen(): number { return this.alpha.stolen; }

  /**
   * Additive glow particle. `a` is the starting alpha; it fades linearly to 0; size lerps s0 -> s1 (metres).
   * `steal`: when the pool is full, overwrite a live particle instead of dropping this one (explosion cores).
   * `tile`: atlas tile (T_*; default soft glow). `stretch` > 0: velocity-aligned streak of `s0..s1` thickness and
   * `size + stretch * screenSpeed` length (sparks). `spin`: roll rate rad/s. `flip` > 0: noise flipbook with that many
   * frames starting at `tile` (use FIRE_FRAMES + T_FIRE), with a heat colour ramp; < 0: solid debris (FLIP_CHIP*).
   * `delay`: seconds before the particle appears (stages of one explosion).
   */
  emitAdditive(
    x: number, y: number, z: number, vx: number, vy: number, vz: number,
    life: number, s0: number, s1: number, r: number, g: number, b: number, a = 1, grav = 0, drag = 0, steal = false,
    tile = 0, stretch = 0, spin = 0, flip = 0, delay = 0,
  ): void {
    this.add.emit(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, grav, drag, steal, tile, stretch, spin, flip, delay);
  }

  /** Alpha-blended particle (smoke). Same parameters as emitAdditive. */
  emitAlpha(
    x: number, y: number, z: number, vx: number, vy: number, vz: number,
    life: number, s0: number, s1: number, r: number, g: number, b: number, a = 0.5, grav = 0, drag = 0, steal = false,
    tile = 4, stretch = 0, spin = 0, flip = 0, delay = 0,
  ): void {
    this.alpha.emit(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, grav, drag, steal, tile, stretch, spin, flip, delay);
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

