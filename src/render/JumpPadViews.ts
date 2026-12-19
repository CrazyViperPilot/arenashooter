// JumpPadViews (ARCHITECTURE §9.1): one InstancedMesh (1 draw call) of unit discs scaled to each pad radius, with an
// animated shader: dark base, bright rim and concentric rings pulsing outward (uniform time). A faint upward particle
// stream and a burst on the `jumpPad` event come from the shared particle pool.
import {
  AdditiveBlending,
  CircleGeometry,
  InstancedMesh,
  Matrix4,
  Quaternion,
  ShaderMaterial,
  Vector3,
  type Object3D,
} from 'three';
import type { EventBus } from '../core/events';
import type { GameEvent } from '../sim/events';
import type { World } from '../sim/World';
import { fxRand, type Particles } from './effects/Particles';

const MAX_PADS = 16;
const STREAM_RATE = 5; // particles / s / pad
const LIFT = 0.04;

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 p = vec4(position, 1.0);
  #ifdef USE_INSTANCING
  p = instanceMatrix * p;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * p;
}`;
const FRAG = /* glsl */ `
uniform float time;
varying vec2 vUv;
void main() {
  float r = length(vUv - 0.5) * 2.0;
  if (r > 1.0) discard;
  float rim = smoothstep(0.82, 0.93, r) * (1.0 - smoothstep(0.96, 1.0, r));
  float wave = fract(r * 3.0 - time * 1.4);
  float rings = smoothstep(0.0, 0.15, wave) * (1.0 - smoothstep(0.15, 0.55, wave)) * (1.0 - r * 0.6);
  float core = (1.0 - r) * 0.18;
  float v = rim * 1.1 + rings * 0.8 + core;
  vec3 col = mix(vec3(0.1, 0.55, 0.9), vec3(0.6, 1.0, 1.0), clamp(v, 0.0, 1.0));
  gl_FragColor = vec4(col * v, 0.35 + 0.65 * clamp(v, 0.0, 1.0));
}`;

export class JumpPadViews {
  readonly mesh: InstancedMesh;
  private readonly geo = new CircleGeometry(1, 32);
  private readonly mat: ShaderMaterial;
  private readonly unsub: () => void;
  private readonly stream = new Float32Array(MAX_PADS);
  private time = 0;
  private world: World | null = null;
  private built = -1;

  private readonly m = new Matrix4();
  private readonly p = new Vector3();
  private readonly s = new Vector3();
  private readonly q = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2); // circle faces +Y

  static readonly DRAW_CALLS = 1;

  constructor(private readonly parent: Object3D, private readonly particles: Particles, bus: EventBus<GameEvent>) {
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
    this.mesh = new InstancedMesh(this.geo, this.mat, MAX_PADS);
    this.mesh.name = 'fx.pads';
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    parent.add(this.mesh);
    this.unsub = bus.on('jumpPad', (e) => this.burst(e.index));
  }

  private burst(index: number): void {
    const pad = this.world?.pads[index];
    if (!pad) return;
    for (let i = 0; i < 14; i++) {
      const a = fxRand() * Math.PI * 2, rr = fxRand() * pad.radius * 0.8;
      this.particles.emitAdditive(
        pad.pos.x + Math.cos(a) * rr, pad.pos.y + LIFT, pad.pos.z + Math.sin(a) * rr,
        0, 3 + fxRand() * 3, 0, 0.45, 0.14, 0.02, 0.5, 0.95, 1, 0.8, 0, 1,
      );
    }
  }

  sync(world: World, _alpha: number): void {
    this.world = world;
    const n = Math.min(world.pads.length, MAX_PADS);
    if (n === this.built) return; // pads are static
    this.built = n;
    for (let i = 0; i < n; i++) {
      const pad = world.pads[i]!;
      this.p.set(pad.pos.x, pad.pos.y + LIFT, pad.pos.z);
      this.s.set(pad.radius, pad.radius, 1);
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  update(dt: number): void {
    // Wrap (50 s · 1.4 = 70 whole ring periods: seamless) so the shader never sees a large float on long sessions.
    this.time = (this.time + dt) % 50;
    this.mat.uniforms.time!.value = this.time;
    const w = this.world;
    if (w === null) return;
    const n = Math.min(w.pads.length, MAX_PADS);
    for (let i = 0; i < n; i++) {
      this.stream[i]! += dt * STREAM_RATE;
      while (this.stream[i]! >= 1) {
        this.stream[i]! -= 1;
        const pad = w.pads[i]!;
        const a = fxRand() * Math.PI * 2, rr = Math.sqrt(fxRand()) * pad.radius * 0.8;
        this.particles.emitAdditive(
          pad.pos.x + Math.cos(a) * rr, pad.pos.y + LIFT, pad.pos.z + Math.sin(a) * rr,
          0, 1.2 + fxRand() * 0.8, 0, 0.9, 0.08, 0.02, 0.45, 0.9, 1, 0.5, 0, 0.3,
        );
      }
    }
  }

  clear(): void {
    this.built = -1; // rebuild transforms on next sync (new map / restart)
  }

  dispose(): void {
    this.unsub();
    this.parent.remove(this.mesh);
    this.mesh.dispose();
    this.geo.dispose();
    this.mat.dispose();
  }
}
