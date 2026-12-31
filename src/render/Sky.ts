// Sky dome (ARCHITECTURE §9.1): one inside-out sphere, gradient + hash-based stars + a soft nebula band. The vertex shader ignores
// camera translation and pushes the sphere to the far plane, so the dome follows the head without any per-frame work and works for
// both XR eye cameras. It is drawn after every solid surface: its shader is the most expensive of the scene, and the depth test
// then rejects all of it that lies behind walls. Nothing opaque without depth may be drawn before it (SKY_ORDER).
import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import type { Vec3T } from '../core/types';
import { LEVEL_TIME } from './materials';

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
uniform float uCity;
uniform float uSea;
uniform float uAsh;
uniform float uAurora;
uniform vec3 uSun;
uniform vec3 uDay;
uniform vec3 uNoon;
uniform vec3 uMoon;
uniform float uTime;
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

// Far towers in two rows with lit storeys, standing in a sea of clouds that catches the city glow.
vec3 city(vec3 d, vec3 col) {
  float a = atan(d.x, d.z) / 6.2831853 + 0.5;
  if (d.y > -0.22 && d.y < 0.42) {
    for (int i = 0; i < 2; i++) {
      float k = float(i);
      float n = 46.0 + 38.0 * (1.0 - k);
      float u = a * n + k * 0.37;
      float c = mod(floor(u), n);
      vec3 id = vec3(c, 3.7 + k * 9.1, 1.3);
      float h = hash13(id);
      float w = 0.34 + 0.16 * hash13(id + 5.3);
      float top = mix(0.05, 0.2, h * h) + 0.1 * step(0.86, h) + 0.02 * k;
      float x = abs(fract(u) - 0.5);
      float mask = smoothstep(w, w - 0.03, x) * smoothstep(top, top - 0.004, d.y + 0.05 * smoothstep(0.24, 0.26, x));
      vec3 body = mix(uHorizon * 0.62, uTop * 1.4, k * 0.75);
      vec2 g = vec2(fract(u) * 9.0, d.y * (120.0 - 30.0 * k));
      float lit = step(0.74, hash13(vec3(floor(g), c + k * 71.0)));
      vec2 q = abs(fract(g) - 0.5);
      lit *= smoothstep(0.42, 0.3, q.x) * smoothstep(0.38, 0.24, q.y) * smoothstep(-0.02, 0.04, d.y);
      vec3 lamp = hash13(vec3(floor(g.y), c, 8.8)) > 0.62 ? vec3(0.5, 0.75, 1.0) : vec3(1.0, 0.72, 0.4);
      col = mix(col, body + lamp * lit * (0.14 + 0.14 * k), mask);
    }
  }
  float drift = vnoise(vec3(d.xz / max(0.08, 0.3 - d.y) * 2.6, 2.0)) * 0.6 + vnoise(vec3(d.xz / max(0.08, 0.3 - d.y) * 6.5, 7.0)) * 0.4;
  float sea = smoothstep(0.035, -0.05, d.y - 0.07 * (drift - 0.5));
  vec3 cloud = mix(uBottom, uHorizon * 1.25, smoothstep(0.25, 0.8, drift)) * (0.65 + 0.35 * smoothstep(-0.9, 0.0, d.y));
  return mix(col, cloud, sea);
}

// Deep water: bright towards the surface, slow shafts of light, three ridges of reef that fade with distance, drifting specks.
vec3 sea(vec3 d) {
  float h = d.y;
  vec3 col = mix(uHorizon, uTop, smoothstep(0.02, 0.95, h));
  col = mix(col, uBottom, smoothstep(0.1, -0.5, h));
  float a = atan(d.x, d.z);
  // Shafts fan out from one bright place high above and sink into the blue.
  vec3 s = normalize(vec3(0.42, 0.9, -0.3));
  float up = dot(d, s);
  vec2 q = vec2(dot(d, normalize(cross(s, vec3(0.0, 0.0, 1.0)))), dot(d, normalize(cross(s, vec3(1.0, 0.0, 0.0)))));
  float fan = atan(q.y, q.x) * 3.8197;
  float ray = vnoise(vec3(fan * 1.5 + 0.12 * uTime, 3.0, 0.07 * uTime)) * vnoise(vec3(fan * 4.0 - 0.09 * uTime, 9.0, 1.0));
  col += vec3(0.2, 0.42, 0.85) * smoothstep(0.2, 0.62, ray) * smoothstep(-0.35, 0.75, h) * (0.35 + 0.65 * smoothstep(0.1, 1.0, up));
  col += vec3(0.3, 0.55, 0.95) * pow(max(0.0, up), 9.0) * 0.8;
  if (h > 0.25) {
    // Underside of the waves, far above.
    vec2 w = d.xz / h * 3.2;
    float net = abs(vnoise(vec3(w * 1.6, 0.16 * uTime)) - 0.5) + abs(vnoise(vec3(w * 3.4 + 7.0, 0.2 * uTime)) - 0.5);
    col += vec3(0.3, 0.5, 0.9) * smoothstep(0.17, 0.0, net) * smoothstep(0.35, 0.95, h) * 0.6;
  }
  for (int i = 0; i < 3; i++) {
    float k = float(i), n = 10.0 + 9.0 * (2.0 - k);
    // Seamless around the horizon: the noise is read on a circle.
    vec2 c = vec2(cos(a), sin(a)) * n * 0.36;
    float ridge = vnoise(vec3(c, 4.0 + k * 7.0)) * 0.22 + vnoise(vec3(c * 3.3, 1.0 + k * 5.0)) * 0.09 + 0.025 * vnoise(vec3(c * 11.0, k));
    float top = ridge - 0.22 - 0.075 * k;
    vec3 body = mix(uHorizon, uBottom, 0.42 + 0.27 * k);
    col = mix(col, body * (1.0 + 0.5 * smoothstep(-0.05, 0.0, h - top)), smoothstep(0.012, -0.004, h - top));
  }
  float speck = starLayer(d + vec3(0.0, 0.004 * uTime, 0.0), 46.0, 0.1, 0.07) + starLayer(d, 90.0, 0.06, 0.1) * 0.6;
  return col + vec3(0.4, 0.6, 0.9) * speck * 0.22;
}

// Desert dusk: a low sun (uSun, zero vector without) in a hot horizon, thin lit cloud bars, three rows of mesas and a hazy plain.
vec3 dusk(vec3 d, vec3 col) {
  float h = d.y, up = max(0.0, h);
  float s = max(0.0, dot(d, uSun)), side = 0.5 + 0.5 * dot(normalize(d.xz + 1e-4), normalize(uSun.xz));
  // Violet overhead, deep orange towards the sun, dull rose on the far side.
  vec3 low = mix(uHorizon * vec3(0.62, 0.55, 0.78), uHorizon, side * side);
  col = mix(low, uTop, smoothstep(0.0, 0.62, pow(up, 0.72)));
  col += vec3(1.0, 0.42, 0.1) * (pow(s, 6.0) * 0.34 + pow(s, 40.0) * 0.5);
  float a = atan(d.x, d.z);
  if (h > 0.02) {
    // Level bars: long in azimuth, thin in height, with a frayed lower edge.
    vec2 c = vec2(cos(a), sin(a));
    float y = sqrt(h) * 15.0 + 1.2 * vnoise(vec3(c * 2.3, 1.0));
    float bar = vnoise(vec3(c * 1.9, y)) * 0.68 + vnoise(vec3(c * 6.0, y * 2.3)) * 0.32;
    float veil = smoothstep(0.52, 0.72, bar) * smoothstep(0.02, 0.1, h) * smoothstep(0.62, 0.22, h);
    col = mix(col, mix(vec3(0.5, 0.2, 0.3), vec3(1.5, 0.62, 0.24), side * 0.75 + 0.35 * pow(s, 4.0)), veil * 0.55);
  }
  float disc = acos(clamp(s, 0.0, 1.0));
  col = mix(col, vec3(3.4, 1.9, 0.8), smoothstep(0.056, 0.051, disc));
  col += vec3(1.3, 0.55, 0.16) * smoothstep(0.2, 0.05, disc) * 0.45;
  for (int i = 0; i < 3; i++) {
    float k = float(i), n = 9.0 + 5.0 * (2.0 - k);
    vec2 c = vec2(cos(a), sin(a)) * n * 0.42;
    float m = vnoise(vec3(c, 3.0 + 5.0 * k));
    // Table mountains: steep flanks, flat tops at two heights, a little rubble.
    float table = smoothstep(0.52, 0.56, m) * 0.075 + smoothstep(0.68, 0.71, m) * 0.05;
    float top = table * (1.15 - 0.2 * k) + 0.012 * vnoise(vec3(c * 5.0, k)) - 0.012 - 0.022 * k;
    vec3 body = mix(low * vec3(0.8, 0.62, 0.66), vec3(0.2, 0.062, 0.06), 0.3 + 0.27 * k);
    body *= 1.0 + 0.25 * step(0.5, fract((h - top) * 46.0)) * (0.4 + 0.2 * k);
    col = mix(col, body, smoothstep(0.0025, -0.0025, h - top));
  }
  vec3 plain = mix(low * vec3(0.72, 0.5, 0.5), uBottom, smoothstep(-0.05, -0.5, h));
  float dune = vnoise(vec3(d.xz / max(0.05, -h) * 0.8, 6.0));
  return mix(col, plain * (0.86 + 0.28 * dune), smoothstep(-0.02, -0.045, h));
}

// Sunrise above a city: teal overhead, apricot along the horizon, rose on the far side. High combed clouds catch the first light from
// below, a bank of towering clouds with bright rims stands far out, and under the horizon there is nothing but lit mist.
vec3 day(vec3 d) {
  float h = d.y, up = max(0.0, h), s = max(0.0, dot(d, uDay)), side = 0.5 + 0.5 * dot(normalize(d.xz + 1e-4), normalize(uDay.xz));
  vec3 low = mix(uHorizon * vec3(0.7, 0.72, 0.98), uHorizon * vec3(1.12, 0.94, 0.76), side * side);
  vec3 mid = mix(vec3(0.27, 0.4, 0.62), vec3(0.78, 0.62, 0.5), side * side);
  vec3 col = mix(mix(low, mid, smoothstep(0.0, 0.26, up)), uTop, smoothstep(0.08, 0.72, up));
  col += vec3(1.0, 0.5, 0.18) * (pow(s, 5.0) * 0.26 + pow(s, 36.0) * 0.5);
  if (h > 0.03) {
    vec2 w = d.xz / (h + 0.12);
    // Combed streaks, stretched along the wind; lit from below, so their thick parts are the shaded ones.
    vec2 q = vec2(w.x * 0.5 + w.y * 0.25, w.y * 1.5 - w.x * 0.6) + 0.004 * uTime;
    float streak = vnoise(vec3(q * 1.3, 2.0)) * 0.55 + vnoise(vec3(q * vec2(3.0, 5.0), 5.0)) * 0.3 + vnoise(vec3(q * vec2(7.0, 15.0), 9.0)) * 0.15;
    float veil = smoothstep(0.44, 0.74, streak) * smoothstep(0.03, 0.2, h);
    vec3 lit = mix(vec3(0.86, 0.5, 0.56), vec3(1.5, 0.82, 0.46), side) * (0.85 + 0.6 * s * s);
    col = mix(col, mix(lit, mix(vec3(0.42, 0.44, 0.62), vec3(0.8, 0.52, 0.5), side), smoothstep(0.62, 0.86, streak)), veil * 0.78);
  }
  if (h > -0.12 && h < 0.34) {
    // Read on a circle, so the bank closes around the horizon.
    float a = atan(d.x, d.z);
    vec2 c = vec2(cos(a), sin(a)) * 3.1;
    float heap = vnoise(vec3(c, 1.0)) * 0.6 + vnoise(vec3(c * 2.7, h * 9.0 + 3.0)) * 0.26 + abs(vnoise(vec3(c * 6.5, h * 22.0 + 5.0)) - 0.5) * 0.3;
    float top = 0.4 * smoothstep(0.42, 0.86, heap) * (0.55 + 0.45 * vnoise(vec3(c * 0.8, 7.0)));
    float body = smoothstep(0.03, -0.05, h - top);
    float rim = smoothstep(0.16, 0.0, top - h) * smoothstep(0.02, 0.09, h);
    float puff = vnoise(vec3(c * 5.0, h * 26.0));
    vec3 shade = mix(vec3(0.3, 0.36, 0.55), vec3(0.72, 0.5, 0.48), side) * (0.82 + 0.36 * puff);
    vec3 glow = mix(vec3(0.85, 0.58, 0.62), vec3(1.7, 1.02, 0.56), side);
    col = mix(col, mix(mix(low, shade, smoothstep(0.0, 0.1, h)), glow, rim * rim * (0.2 + 0.6 * puff)), body * 0.8);
  }
  col = mix(col, vec3(4.6, 3.1, 1.7), smoothstep(0.99895, 0.9992, s));
  col += vec3(1.4, 0.62, 0.2) * smoothstep(0.986, 0.9988, s) * 0.45;
  return mix(col, uBottom * mix(vec3(0.72, 0.84, 1.1), vec3(1.15, 0.95, 0.8), side), smoothstep(0.0, -0.2, h));
}

// Afternoon over a great canyon: deep blue overhead, loose white heaps of cloud with a shaded side, haze above the
// horizon. The table mountains below are geometry (maps/builders/canyonVista.ts).
vec3 noon(vec3 d) {
  float h = d.y, up = max(0.0, h), s = max(0.0, dot(d, uNoon));
  vec3 col = mix(uHorizon, uTop, smoothstep(0.0, 0.8, pow(up, 0.62)));
  col += vec3(1.0, 0.92, 0.76) * (pow(s, 7.0) * 0.1 + pow(s, 80.0) * 0.4);
  if (h > 0.05) {
    // Loose heaps overhead, on a level plane; the step towards the sun gives them a bright and a shaded side.
    vec2 w = d.xz / (h + 0.22) * 1.15 + 0.006 * uTime, k = w + uNoon.xz * 0.16;
    float fine = vnoise(vec3(w * 5.3, 3.0)) * 0.17 + vnoise(vec3(w * 12.1, 7.0)) * 0.08;
    float n = vnoise(vec3(w, 1.0)) * 0.5 + vnoise(vec3(w * 2.3, 5.0)) * 0.27 + fine;
    float n2 = vnoise(vec3(k, 1.0)) * 0.5 + vnoise(vec3(k * 2.3, 5.0)) * 0.27 + fine * 0.5 + 0.06;
    float cover = smoothstep(0.53, 0.68, n) * smoothstep(0.05, 0.2, h), light = clamp(0.66 + (n - n2) * 2.4, 0.0, 1.0);
    col = mix(col, mix(vec3(0.5, 0.6, 0.76), vec3(1.5, 1.48, 1.42), light), cover * 0.94);
  }
  float disc = acos(clamp(s, 0.0, 1.0));
  col += vec3(1.6, 1.4, 1.0) * smoothstep(0.16, 0.03, disc) * 0.5;
  col = mix(col, vec3(4.5, 4.2, 3.6), smoothstep(0.034, 0.028, disc));
  return mix(col, mix(uHorizon * 0.85, uBottom, smoothstep(0.0, -0.4, h)), smoothstep(-0.03, -0.09, h));
}

// Night above the vent: a cool moon behind torn banks of ash, which the lava lights from below. Stars show through the gaps.
vec3 ash(vec3 d, vec3 col) {
  float h = max(d.y, 0.0);
  vec3 m = normalize(vec3(0.42, 0.72, -0.5));
  float s = max(0.0, dot(d, m));
  vec2 w = d.xz / (0.32 + h) * 1.5 + vec2(0.012, 0.006) * uTime;
  float puff = abs(vnoise(vec3(w * 5.2, 4.0)) - 0.5) * 2.0, wisp = abs(vnoise(vec3(w * 12.0, 8.0)) - 0.5) * 2.0;
  float n = vnoise(vec3(w * 0.9, 1.0)) * 0.5 + vnoise(vec3(w * 2.3, 0.02 * uTime)) * 0.3 + puff * 0.1 + vnoise(vec3(w * 9.0, 6.0)) * 0.1 + wisp * 0.05;
  // A second look a step towards the moon gives the banks a lit and a dark side.
  vec2 k = w + (m.xz - d.xz) * 0.28;
  float n2 = vnoise(vec3(k * 0.9, 1.0)) * 0.6 + vnoise(vec3(k * 2.3, 0.02 * uTime)) * 0.4;
  float cover = smoothstep(0.38, 0.56, n), light = clamp(0.3 + (n - n2 * 0.95) * 2.4 + (puff - 0.4) * 0.22, 0.0, 1.0);
  col += vec3(0.5, 0.62, 0.9) * (pow(s, 24.0) * 0.16 + pow(s, 220.0) * 0.5);
  col = mix(col, vec3(0.95, 1.05, 1.25), smoothstep(0.99885, 0.99915, s));
  vec3 bank = mix(uHorizon * 0.42, vec3(0.13, 0.165, 0.27), light) + vec3(0.3, 0.38, 0.6) * pow(s, 10.0) * light * 0.55;
  bank += vec3(0.12, 0.024, 0.012) * smoothstep(0.34, 0.0, h) * (1.0 - light * 0.8);
  return mix(col, bank, cover * 0.94);
}

// Polar night: curtains of northern light that wander slowly, a small moon, three ridges of snowy peaks and, under the horizon, a sea
// of moonlit clouds. The curtains stand on a lower edge that winds with the azimuth; fine rays rise from it and fade upwards.
vec3 aurora(vec3 d, vec3 col) {
  float h = d.y, a = atan(d.x, d.z);
  vec2 c = vec2(cos(a), sin(a));
  if (h > 0.02) {
    vec3 light = vec3(0.0);
    for (int i = 0; i < 3; i++) {
      float k = float(i), t = uTime * (0.018 + 0.006 * k);
      // Folds: the azimuth itself is bent, so the curtain doubles back on itself.
      vec2 q = c * (1.5 + 0.7 * k) + vec2(t, 3.1 * k);
      float fold = vnoise(vec3(q * 1.7, 0.4 * t + 5.0 * k));
      float foot = 0.1 + 0.17 * k + 0.3 * (fold - 0.35) + 0.05 * sin(a * (5.0 + 2.0 * k) + 9.0 * fold + 2.0 * t);
      float e = h - foot;
      if (e < -0.03) continue;
      float ray = vnoise(vec3(c * (26.0 + 12.0 * k) + 7.0 * fold, 6.0 * t + k)) * 0.65 + vnoise(vec3(c * 80.0 + 16.0 * fold, 9.0 * t)) * 0.35;
      float veil = smoothstep(0.36, 0.68, vnoise(vec3(q * 0.9 + 4.0, 1.7 * k)));
      float tall = 0.16 + 0.3 * ray * (1.0 + 0.4 * k);
      float body = smoothstep(-0.03, 0.02, e) * exp(-max(0.0, e) / tall) * (0.35 + 0.95 * ray * ray);
      float up = clamp(e / (tall * 2.1), 0.0, 1.0);
      vec3 hue = mix(vec3(0.1, 1.0, 0.5), vec3(0.12, 0.62, 0.86), smoothstep(0.05, 0.5, up));
      hue = mix(hue, vec3(0.62, 0.24, 0.9), smoothstep(0.42, 1.0, up));
      light += hue * body * veil * (1.0 - 0.22 * k);
    }
    col += light * 0.42 * smoothstep(0.02, 0.12, h);
  }
  vec3 m = normalize(vec3(-0.5, 0.52, 0.62));
  float s = max(0.0, dot(d, m));
  col += vec3(0.42, 0.52, 0.8) * (pow(s, 30.0) * 0.12 + pow(s, 260.0) * 0.4);
  col = mix(col, vec3(1.2, 1.25, 1.35), smoothstep(0.99925, 0.99945, s));
  if (h < 0.24) {
    float side = 0.5 + 0.5 * dot(c.yx, normalize(m.xz));
    for (int i = 0; i < 3; i++) {
      float k = float(i), n = 3.4 - 0.7 * k;
      vec2 q = c * n + 11.0 * k;
      float r = 1.0 - abs(2.0 * vnoise(vec3(q, 2.0)) - 1.0), f = 1.0 - abs(2.0 * vnoise(vec3(q * 3.1, 5.0)) - 1.0), g = vnoise(vec3(q * 9.0, 8.0));
      float top = 0.17 * r * r + 0.055 * f + 0.018 * g - 0.035 - 0.05 * k;
      float below = top - h;
      if (below < -0.004) continue;
      // Snow on the faces towards the moon, bare rock in the steep parts below.
      float face = vnoise(vec3(q * 15.0 + 38.0 * h, 3.0)) * 0.55 + vnoise(vec3(q * 34.0 - 60.0 * h, 6.0)) * 0.45;
      float snow = smoothstep(0.42, 0.56, face + 0.12 * side - below * 1.1);
      vec3 body = mix(vec3(0.03, 0.045, 0.085), vec3(0.16, 0.24, 0.4) * (0.55 + 0.75 * side), snow);
      body = mix(body, uHorizon, 0.52 - 0.2 * k);
      col = mix(col, body, smoothstep(-0.004, 0.002, below));
    }
  }
  float drift = 0.0;
  vec2 w = d.xz / max(0.1, 0.16 - h);
  drift = vnoise(vec3(w * 1.6 + 0.01 * uTime, 2.0)) * 0.55 + vnoise(vec3(w * 4.4, 0.01 * uTime)) * 0.3 + vnoise(vec3(w * 11.0, 7.0)) * 0.15;
  vec3 cloud = mix(uBottom, vec3(0.2, 0.3, 0.46), smoothstep(0.28, 0.8, drift)) + vec3(0.01, 0.06, 0.045);
  return mix(col, mix(uHorizon, cloud, smoothstep(0.0, -0.16, h)), smoothstep(0.012, -0.03, h + 0.03 * (drift - 0.5)));
}

// Night over a castle: a big moon with a halo, a river of violet nebula across the sky, thin lit veils of cloud, and wooded hills around a
// lake that carries the glitter of the moon. The towers of the castle are geometry (maps/builders/academyCastle.ts).
vec3 moonlit(vec3 d, vec3 col) {
  float h = d.y, s = max(0.0, dot(d, uMoon));
  // The river of stars lies on a great circle beside the moon.
  vec3 pole = normalize(vec3(0.62, 0.42, -0.66));
  float across = dot(d, pole) + 0.16 * (vnoise(d * 2.6 + 3.0) - 0.5);
  float dust = vnoise(d * 5.0 + 9.0) * 0.6 + vnoise(d * 13.0) * 0.4;
  float river = exp(-across * across * 13.0) * smoothstep(-0.05, 0.4, h);
  col += mix(vec3(0.2, 0.12, 0.5), vec3(0.5, 0.2, 0.46), smoothstep(0.35, 0.75, vnoise(d * 3.1 + 21.0))) * river * (0.2 + 1.2 * dust * dust);
  col += vec3(0.8, 0.82, 1.0) * river * starLayer(d, 190.0, 0.42, 0.2) * 0.55;
  col += vec3(0.42, 0.46, 0.85) * (pow(s, 14.0) * 0.16 + pow(s, 150.0) * 0.42);
  float disc = acos(clamp(s, 0.0, 1.0));
  if (disc < 0.075) {
    vec3 e1 = normalize(cross(vec3(0.0, 1.0, 0.0), uMoon)), e2 = cross(uMoon, e1);
    vec2 q = vec2(dot(d, e1), dot(d, e2)) / 0.07;
    float seas = smoothstep(0.42, 0.7, vnoise(vec3(q * 1.7, 4.0)) * 0.7 + vnoise(vec3(q * 4.6, 8.0)) * 0.3);
    col = mix(col, vec3(1.36, 1.32, 1.22) * (1.0 - 0.34 * seas) * (1.0 - 0.22 * dot(q, q)), smoothstep(0.071, 0.0685, disc));
  }
  if (h > 0.04) {
    vec2 w = d.xz / (h + 0.2) * 1.1 + 0.005 * uTime;
    float veil = vnoise(vec3(w * vec2(0.8, 2.1), 1.0)) * 0.6 + vnoise(vec3(w * vec2(2.3, 5.2), 5.0)) * 0.4;
    col = mix(col, vec3(0.2, 0.17, 0.4) + vec3(0.6, 0.6, 0.8) * pow(s, 9.0), smoothstep(0.56, 0.86, veil) * smoothstep(0.04, 0.22, h) * 0.5);
  }
  float a = atan(d.x, d.z);
  vec2 c = vec2(cos(a), sin(a));
  for (int i = 0; i < 3; i++) {
    float k = float(i);
    float top = 0.15 * vnoise(vec3(c * (3.2 - 0.6 * k), 2.0 + 5.0 * k)) + 0.03 * vnoise(vec3(c * 11.0, 7.0 + k)) + 0.012 * vnoise(vec3(c * 70.0, k)) * k - 0.035 - 0.035 * k;
    col = mix(col, mix(uHorizon * 0.62, uBottom * 0.7, 0.32 + 0.34 * k), smoothstep(0.003, -0.003, h - top));
  }
  float glade = pow(max(0.0, dot(c.yx, normalize(uMoon.xz))), 24.0);
  float glint = step(0.62, vnoise(vec3(d.xz / max(0.05, -h) * 7.0, 0.5 * uTime)));
  vec3 lake = mix(uHorizon * 0.5, uBottom, smoothstep(-0.05, -0.5, h)) + vec3(0.7, 0.72, 0.9) * glade * glint * 0.35;
  return mix(col, lake, smoothstep(-0.05, -0.056, h));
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
  if (uCity > 0.5) col = city(d, col);
  if (uSea > 0.5) col = sea(d);
  if (uAsh > 0.5) col = ash(d, col);
  if (uAurora > 0.5) col = aurora(d, col);
  if (dot(uMoon, uMoon) > 0.0) col = moonlit(d, col);
  if (dot(uDay, uDay) > 0.0) col = day(d);
  if (dot(uNoon, uNoon) > 0.0) col = noon(d);
  if (dot(uSun, uSun) > 0.0) col = dusk(d, col);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Behind all solid meshes (0..100), before the laser dot (1000), the one opaque mesh that ignores depth. Transparent ones come later anyway. */
export const SKY_ORDER = 900;

export interface SkyParams { top: number; horizon: number; bottom?: number; stars?: boolean; dome?: boolean; glow?: number; planet?: boolean; city?: boolean; sea?: boolean; dusk?: Vec3T; ash?: boolean; aurora?: boolean; day?: Vec3T; noon?: Vec3T; moon?: Vec3T }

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
        uCity: { value: 0 },
        uSea: { value: 0 },
        uAsh: { value: 0 },
        uAurora: { value: 0 },
        uSun: { value: new Vector3() },
        uDay: { value: new Vector3() },
        uNoon: { value: new Vector3() },
        uMoon: { value: new Vector3() },
        uTime: LEVEL_TIME,
        uTint: { value: new Color(0x6a2aa8) },
      },
      side: BackSide,
      depthWrite: false,
      fog: false,
    });
    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.name = 'sky';
    this.mesh.renderOrder = SKY_ORDER;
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
    u.uCity!.value = p.city === true ? 1 : 0;
    u.uSea!.value = p.sea === true ? 1 : 0;
    u.uAsh!.value = p.ash === true ? 1 : 0;
    u.uAurora!.value = p.aurora === true ? 1 : 0;
    (u.uSun!.value as Vector3).set(...(p.dusk ?? [0, 0, 0]));
    if (p.dusk) (u.uSun!.value as Vector3).normalize();
    (u.uDay!.value as Vector3).set(...(p.day ?? [0, 0, 0]));
    if (p.day) (u.uDay!.value as Vector3).normalize();
    (u.uNoon!.value as Vector3).set(...(p.noon ?? [0, 0, 0]));
    if (p.noon) (u.uNoon!.value as Vector3).normalize();
    (u.uMoon!.value as Vector3).set(...(p.moon ?? [0, 0, 0]));
    if (p.moon) (u.uMoon!.value as Vector3).normalize();
    this.mesh.visible = p.dome === true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
