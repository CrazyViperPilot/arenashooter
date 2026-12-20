// GlowSprites: ONE additive InstancedMesh (one draw call) for every oriented/billboarded glow quad that is not a
// simulated particle: muzzle flashes, impact flashes and shock rings, pickup halos, plasma bolts, rocket flares.
// Owners write into it once per frame between `begin()` and `end()` (FxDirector.update). Allocation-free.
import {
  AdditiveBlending,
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
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;
const FRAG = /* glsl */ `
uniform sampler2D map;
varying vec3 vRgb;
varying float vTile;
varying vec2 vUv;
${ATLAS_GLSL}
void main() {
  float a = texture2D(map, atlasUv(vTile, vUv)).a;
  gl_FragColor = vec4(vRgb * a, a);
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
    });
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
