// Sky dome (ARCHITECTURE §9.1): one inside-out sphere, gradient + hash-based stars + a soft nebula band, drawn first with
// no depth write. The vertex shader ignores camera translation and pushes the sphere to the far plane, so the dome follows
// the head without any per-frame work and works for both XR eye cameras.
import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry } from 'three';

const VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = p.xyww; // depth = 1: behind everything
}`;

const FRAG = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uBottom;
uniform float uStars;
uniform float uGlow;
uniform vec3 uTint;
uniform float uPlanet;
varying vec3 vDir;

float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y);
  float b = mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y);
  return mix(a, b, f.z);
}
float starLayer(vec3 d, float scale, float density, float radius) {
  vec3 p = d * scale;
  vec3 c = floor(p);
  float h = hash13(c);
  if (h > density) return 0.0;
  vec3 jitter = vec3(hash13(c + 7.1), hash13(c + 13.7), hash13(c + 23.3)) * 0.6 + 0.2;
  float dist = length(p - c - jitter);
  float tw = 0.65 + 0.35 * hash13(c + 41.0);
  return smoothstep(radius, 0.0, dist) * tw;
}

// Distant ringed gas giant (disc coordinates in a small-angle tangent frame, lit from the upper right).
vec3 planet(vec3 d, vec3 col) {
  vec3 P = normalize(vec3(-0.62, 0.17, -0.77));
  float R = 0.2;
  float cd = dot(d, P);
  if (cd < 0.2) return col;
  vec3 e1 = normalize(cross(vec3(0.0, 1.0, 0.0), P));
  vec3 e2 = cross(P, e1);
  vec2 q = vec2(dot(d, e1), dot(d, e2)) / sin(R);
  float rr = length(q);
  // Ring: tilted ellipse, back half hidden by the planet, front half drawn over it.
  vec2 qr = vec2(q.x * 0.94 + q.y * 0.34, -q.x * 0.34 + q.y * 0.94);
  float re = length(vec2(qr.x, qr.y / 0.26));
  float ring = smoothstep(1.45, 1.52, re) * smoothstep(2.15, 2.05, re) * (0.55 + 0.45 * sin(re * 38.0));
  vec3 ringCol = vec3(0.8, 0.55, 0.95) * ring * 0.55;
  vec3 outCol = col + vec3(0.45, 0.16, 0.75) * exp(-max(0.0, rr - 1.0) * 5.0) * 0.16 * step(0.0, 2.2 - rr);
  if (qr.y > 0.0) outCol += ringCol;
  if (rr < 1.0) {
    vec3 n = vec3(q, sqrt(max(0.0, 1.0 - rr * rr)));
    float diff = clamp(dot(n, normalize(vec3(0.6, 0.4, 0.7))), 0.0, 1.0);
    float band = 0.5 + 0.5 * sin(q.y * 9.0 + sin(q.x * 3.0 + 1.3) * 0.7);
    vec3 base = mix(vec3(0.22, 0.07, 0.42), vec3(0.95, 0.3, 0.7), band * 0.8);
    vec3 surf = base * (0.06 + 0.95 * diff) + vec3(0.5, 0.3, 1.0) * pow(1.0 - n.z, 3.0) * diff * 0.6;
    outCol = mix(outCol, surf, smoothstep(1.0, 0.985, rr));
  }
  if (qr.y <= 0.0) outCol += ringCol;
  return outCol;
}

void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = h > 0.0 ? mix(uHorizon, uTop, pow(h, 0.55)) : mix(uHorizon, uBottom, pow(-h, 0.5));
  if (uGlow > 0.0) {
    // Soft nebula clouds + a bright horizon band (two cheap noise octaves).
    float n = vnoise(d * 3.0 + 11.0) * 0.65 + vnoise(d * 7.0) * 0.35;
    float cloud = smoothstep(0.42, 0.9, n) * smoothstep(-0.2, 0.7, h);
    col += uTint * cloud * 0.5 * uGlow;
    col += uHorizon * exp(-abs(h) * 9.0) * 0.55 * uGlow;
  }
  if (uStars > 0.5) {
    float s = starLayer(d, 70.0, 0.14, 0.11) + starLayer(d, 140.0, 0.1, 0.16) * 0.7 + starLayer(d, 40.0, 0.04, 0.09) * 1.3;
    vec3 sc = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.9, 0.78), hash13(floor(d * 70.0)));
    col += sc * s * smoothstep(-0.1, 0.25, h + 0.1);
  }
  if (uPlanet > 0.5) col = planet(d, col);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface SkyParams { top: number; horizon: number; bottom?: number; stars?: boolean; dome?: boolean; glow?: number; planet?: boolean }

export class Sky {
  readonly mesh: Mesh;
  private readonly material: ShaderMaterial;
  private readonly geometry: SphereGeometry;

  constructor() {
    this.geometry = new SphereGeometry(10, 24, 12);
    this.material = new ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uTop: { value: new Color(0x000000) },
        uHorizon: { value: new Color(0x000000) },
        uBottom: { value: new Color(0x000000) },
        uStars: { value: 0 },
        uGlow: { value: 0 },
        uPlanet: { value: 0 },
        uTint: { value: new Color(0x6a2aa8) },
      },
      side: BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
    });
    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.name = 'sky';
    this.mesh.renderOrder = -1000;
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
  }

  /** Applies a theme's sky; hidden when `dome === false` (enclosed arenas show only the clear colour). */
  apply(p: SkyParams): void {
    const u = this.material.uniforms as Record<string, { value: unknown }>;
    (u.uTop!.value as Color).setHex(p.top);
    (u.uHorizon!.value as Color).setHex(p.horizon);
    (u.uBottom!.value as Color).setHex(p.bottom ?? p.horizon);
    // Nebula tint = a saturated blend of the horizon colour.
    (u.uTint!.value as Color).setHex(p.horizon).multiplyScalar(1.6);
    u.uStars!.value = p.stars === true ? 1 : 0;
    u.uGlow!.value = p.glow ?? 0;
    u.uPlanet!.value = p.planet === true ? 1 : 0;
    this.mesh.visible = p.dome === true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
