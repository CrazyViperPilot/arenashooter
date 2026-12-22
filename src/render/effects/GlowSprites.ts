// GlowSprites: ONE additive InstancedMesh (one draw call) for every oriented/billboarded glow quad that is not a
// simulated particle: muzzle flashes, impact flashes and shock rings, pickup halos, plasma bolts, rocket flares.
// Owners write into it once per frame between `begin()` and `end()` (FxDirector.update). Allocation-free.
import {
  AdditiveBlending,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  PlaneGeometry,
  ShaderMaterial,
  type DataTexture,
  type Object3D,
} from 'three';
import { ATLAS_GLSL } from './FxAtlas';
import { NEAR_FADE } from './Particles';
import { persistentRange } from './updateRange';

export const GLOW_CAPACITY = 256;

const VERT = /* glsl */ `
attribute vec4 aCol; // rgb (display space), tile
varying vec3 vRgb;
varying float vTile;
varying vec2 vUv;
void main() {
  vRgb = aCol.rgb;
  vTile = aCol.a;
  vUv = uv;
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  // Per vertex: long quads (rocket plume, tracer jets) that reach past the eye thin out instead of being cut by the near plane.
  vRgb *= smoothstep(${NEAR_FADE[0].toFixed(2)}, ${NEAR_FADE[1].toFixed(2)}, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = /* glsl */ `
uniform sampler2D map;
varying vec3 vRgb;
varying float vTile;
varying vec2 vUv;
${ATLAS_GLSL}
void main() {
  vec4 t = texture2D(map, atlasUv(vTile, vUv));
  // heat channel: jets, arcs and streaks run white along their core, scaled by their own brightness
  vec3 rgb = mix(vRgb, vec3(max(max(vRgb.r, vRgb.g), vRgb.b)), t.r * 0.75);
  gl_FragColor = vec4(rgb * t.a, t.a);
}`;

export class GlowSprites {
  readonly mesh: InstancedMesh;
  private readonly geo = new PlaneGeometry(1, 1);
  private readonly mat: ShaderMaterial;
  private readonly col: InstancedBufferAttribute;
  private readonly colArr: Float32Array;
  private readonly uploadMatrices: (count: number) => void;
  private readonly uploadColors: (count: number) => void;
  private n = 0;
  /** Adds rejected because the mesh was full (should stay 0). */
  dropped = 0;
  /** High-water mark of instances in one frame. */
  peak = 0;

  constructor(private readonly parent: Object3D, atlas: DataTexture, readonly capacity = GLOW_CAPACITY) {
    this.mat = new ShaderMaterial({
      uniforms: { map: { value: atlas } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide, // muzzle rings are seen from both ends of the barrel; mirrored arcs flip their winding
    });
    this.mat.forceSinglePass = true;
    this.mesh = new InstancedMesh(this.geo, this.mat, capacity);
    this.mesh.name = 'fx.glow';
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.colArr = new Float32Array(capacity * 4);
    this.col = new InstancedBufferAttribute(this.colArr, 4).setUsage(DynamicDrawUsage);
    this.geo.setAttribute('aCol', this.col);
    this.uploadMatrices = persistentRange(this.mesh.instanceMatrix);
    this.uploadColors = persistentRange(this.col);
    parent.add(this.mesh);
  }

  get count(): number { return this.n; }

  begin(): void {
    this.n = 0;
  }

  /** Adds one quad; (r, g, b) are display-space intensities (already faded). Returns false when full. */
  add(m: Matrix4, r: number, g: number, b: number, tile: number): boolean {
    const i = this.n;
    if (i >= this.capacity) {
      this.dropped++;
      return false;
    }
    this.n = i + 1;
    this.mesh.setMatrixAt(i, m);
    const o = i * 4;
    this.colArr[o] = r; this.colArr[o + 1] = g; this.colArr[o + 2] = b; this.colArr[o + 3] = tile;
    return true;
  }

  end(): void {
    const n = this.n;
    if (n > this.peak) this.peak = n;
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
