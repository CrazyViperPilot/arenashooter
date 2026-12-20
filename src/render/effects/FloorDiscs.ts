// FloorDiscs: ONE additive InstancedMesh (one draw call) of unit discs lying on the floor, shared by jump pads
// (animated rings) and pickup pedestal respawn rings (progress arc). Owners write once per frame between `begin()` and
// `end()`; the shader animates itself from a time uniform. Allocation-free.
import { persistentRange } from './updateRange';
import {
  AdditiveBlending,
  CircleGeometry,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  ShaderMaterial,
  type Object3D,
} from 'three';

export const DISC_CAPACITY = 96;

const VERT = /* glsl */ `
attribute vec4 aCol; // rgb, fill (< 0: jump pad, otherwise ring progress 0..1)
varying vec2 vUv;
varying vec4 vCol;
void main() {
  vUv = uv;
  vCol = aCol;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;
const FRAG = /* glsl */ `
uniform float time;
varying vec2 vUv;
varying vec4 vCol;
void main() {
  vec2 p = vUv - 0.5;
  float r = length(p) * 2.0;
  if (r > 1.0) discard;
  if (vCol.a < 0.0) {
    // jump pad: dark base, bright rim, rings pulsing outward, rotating chevron wedges
    float rim = smoothstep(0.82, 0.93, r) * (1.0 - smoothstep(0.96, 1.0, r));
    float wave = fract(r * 3.0 - time * 1.4);
    float rings = smoothstep(0.0, 0.15, wave) * (1.0 - smoothstep(0.15, 0.55, wave)) * (1.0 - r * 0.6);
    float ang = atan(p.y, p.x);
    float wedge = pow(max(0.0, cos(ang * 3.0 + time * 1.2)), 6.0) * smoothstep(0.2, 0.35, r) * (1.0 - smoothstep(0.62, 0.78, r));
    float core = (1.0 - r) * 0.18;
    float v = rim * 1.1 + rings * 0.8 + core + wedge * 0.55;
    vec3 col = mix(vCol.rgb * 0.5, mix(vCol.rgb, vec3(1.0), 0.65), clamp(v, 0.0, 1.0));
    gl_FragColor = vec4(col * v, 0.35 + 0.65 * clamp(v, 0.0, 1.0));
  } else {
    // pedestal respawn ring: a track that fills clockwise from the top; flashes when full
    float f = vCol.a;
    float band = smoothstep(0.72, 0.78, r) * (1.0 - smoothstep(0.93, 1.0, r));
    float frac = fract(atan(p.x, p.y) / 6.2831853 + 1.0);
    float lit = 1.0 - smoothstep(f - 0.01, f + 0.01, frac);
    float head = exp(-pow((frac - f) * 14.0, 2.0)) * step(f, 0.999);
    float pulse = 0.85 + 0.15 * sin(time * 8.0);
    float v = band * (0.14 + lit * 0.95 * pulse + head * 1.3);
    float inner = (1.0 - smoothstep(0.0, 0.72, r)) * f * f * 0.22;
    gl_FragColor = vec4(vCol.rgb * (v + inner), 1.0);
  }
}`;

export class FloorDiscs {
  readonly mesh: InstancedMesh;
  private readonly geo = new CircleGeometry(1, 40);
  private readonly mat: ShaderMaterial;
  private readonly col: InstancedBufferAttribute;
  private readonly colArr: Float32Array;
  private readonly uploadMatrices: (count: number) => void;
  private readonly uploadColors: (count: number) => void;
  private n = 0;
  private time = 0;

  constructor(private readonly parent: Object3D, readonly capacity = DISC_CAPACITY) {
    this.mat = new ShaderMaterial({
      uniforms: { time: { value: 0 } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.mesh = new InstancedMesh(this.geo, this.mat, capacity);
    this.mesh.name = 'fx.floorDiscs';
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.colArr = new Float32Array(capacity * 4);
    this.col = new InstancedBufferAttribute(this.colArr, 4).setUsage(DynamicDrawUsage);
    this.geo.setAttribute('aCol', this.col);
    this.uploadMatrices = persistentRange(this.mesh.instanceMatrix);
    this.uploadColors = persistentRange(this.col);
    parent.add(this.mesh);
  }

  get count(): number { return this.n; }

  /** Starts a frame (the shader clock advances by `dt`; wrapped so long sessions keep float precision). */
  begin(dt: number): void {
    this.n = 0;
    this.time = (this.time + dt) % 50; // 50 s * 1.4 = 70 whole pad ring periods: seamless
    this.mat.uniforms.time!.value = this.time;
  }

  /** `fill` < 0: jump pad look; 0..1: pedestal ring progress. `m` must lay the unit disc on the floor (XZ). */
  add(m: Matrix4, r: number, g: number, b: number, fill: number): void {
    const i = this.n;
    if (i >= this.capacity) return;
    this.n = i + 1;
    this.mesh.setMatrixAt(i, m);
    const o = i * 4;
    this.colArr[o] = r; this.colArr[o + 1] = g; this.colArr[o + 2] = b; this.colArr[o + 3] = fill;
  }

  end(): void {
    const n = this.n;
    this.mesh.count = n;
    this.uploadMatrices(n * 16);
    this.uploadColors(n * 4);
  }

  clear(): void {
    this.n = 0;
    this.mesh.count = 0;
  }

  dispose(): void {
    this.parent.remove(this.mesh);
    this.mesh.dispose();
    this.geo.dispose();
    this.mat.dispose();
  }
}
