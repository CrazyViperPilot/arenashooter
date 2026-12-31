// One material per MatSlot per theme and quality preset, cached (ARCHITECTURE §2.4 rule 7).
// - `balanced` / `quality`: MeshStandardMaterial (roughness / metalness, shared PMREM env via `scene.environment`);
// - `performance`: MeshLambertMaterial (hemi + sun + baked vertex colours only);
// - `trim` / `accent` / `pad`: unlit MeshBasicMaterial (the "glow");
// - animated emissive (slag flicker, rising core bands, slow pulse) = ONE shared uniform (`LEVEL_TIME`) read by an
//   `onBeforeCompile` patch on the `trim` and `accent` slots; nothing is allocated or uploaded per frame beyond that float.
import { Color, MeshBasicMaterial, MeshLambertMaterial, MeshStandardMaterial } from 'three';
import type { Material, WebGLProgramParametersWithUniforms } from 'three';
import type { Settings } from '../config/settings';
import type { ThemeId } from '../core/types';
import type { MatSlot } from '../maps/MapDef';
import { getReliefTexture, getTexture, getWideTexture } from './textures';
import { THEMES } from './themes';
import type { LevelAnim, MaterialSpec } from './themes';

export type Quality = Settings['quality'];
export const MAT_SLOTS: readonly MatSlot[] = ['floor', 'grate', 'wall', 'metal', 'dark', 'trim', 'accent', 'hazard', 'pad'];

/** Shared animation clock (seconds). Advanced by `Environment` on every render; also settable directly (tests, tools). */
export const LEVEL_TIME: { value: number } = { value: 0 };
export function setLevelTime(seconds: number): void {
  LEVEL_TIME.value = seconds;
}

const ANIM_KIND: Record<LevelAnim, number> = { none: 0, slag: 1, core: 2, pulse: 3, wind: 4, neon: 6, sea: 8, ion: 12, lava: 14, snow: 18, river: 20, candle: 24 };

// One shared GLSL function for all themes (the style is a per-material uniform) so every theme reuses one
// glow program instead of compiling one variant per arena.
const ANIM_GLSL = `
uniform float uLvlKind;
float riverNoise(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  vec4 h = fract(sin(vec4(dot(i, vec2(12.99, 78.23)), dot(i + vec2(1.0, 0.0), vec2(12.99, 78.23)), dot(i + vec2(0.0, 1.0), vec2(12.99, 78.23)), dot(i + 1.0, vec2(12.99, 78.23)))) * 4375.85);
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}
float levelAnim(vec3 p) {
  if (uLvlKind > 23.5) {
    // Academy. Every flame flickers on its own (one phase per metre of the lattice that also carries the floating candles), the brew in
    // the cellar turns slowly around its cauldron, moonlight and glass are steady.
    if (uLvlKind > 25.5) {
      if (p.y > -2.4 || abs(p.z) > 3.0) return 1.0;
      vec2 d = vec2(abs(p.x) - 2.2, p.z);
      float r = length(d), swirl = sin(3.0 * atan(d.y, d.x) + r * 7.0 - uLvlTime * 1.6);
      return 0.8 + 0.3 * swirl + 0.5 * smoothstep(0.7, 0.95, riverNoise(d * 5.0 + vec2(0.0, uLvlTime * 0.9)));
    }
    if (uLvlKind < 24.5) return 1.0;
    float seat = dot(floor(p), vec3(3.7, 1.3, 5.9));
    return 0.93 + 0.05 * sin(uLvlTime * 5.3 + seat) + 0.04 * sin(uLvlTime * 8.9 + seat * 1.7);
  }
  if (uLvlKind > 21.5) {
    // Canyon: the river. Foam runs with the current: down the north branch, around the bastion, under the arch, around the second bend
    // and out to the south. s counts metres along the river, t across it; both run on around the bends, so no line ever breaks.
    if (p.z < -26.3 && p.y > -0.72) {
      float veil = riverNoise(vec2(p.x * 3.1, p.y * 0.42 + uLvlTime * 2.6)) * 0.6 + riverNoise(vec2(p.x * 7.3, p.y * 0.9 + uLvlTime * 4.1)) * 0.4;
      return 0.62 + 1.25 * smoothstep(0.34, 0.8, veil);
    }
    float s, t;
    if (p.x + p.z < 0.0 ? p.x < -10.0 : p.x < 10.0) {
      vec2 d = p.xz + vec2(10.0, 3.0);
      if (p.x > -10.0) { s = 5.5 + d.x; t = d.y; }
      else if (d.y < 0.0) { s = d.y; t = -d.x; }
      else { s = 3.5 * atan(d.y, -d.x); t = length(d); }
    } else if (p.x < 10.0) { s = 15.5 + p.x; t = p.z + 3.0; }
    else {
      vec2 d = p.xz - vec2(10.0, 3.0);
      if (d.y > 0.0) { s = 31.0 + d.y; t = 6.0 - d.x; }
      else { s = 25.5 + 3.5 * atan(d.x, -d.y); t = 6.0 - length(d); }
    }
    float rush = 0.35 + 0.65 * smoothstep(7.0, 1.5, abs(p.x)) * step(abs(p.z), 4.0);
    float run = uLvlTime * 1.5;
    vec2 q = vec2(s * 0.42 - run * 0.42, t * 1.35 + 0.35 * sin(s * 0.7 - run * 0.5));
    float streak = riverNoise(q) * 0.6 + riverNoise(q * vec2(2.3, 2.9) + vec2(-0.35 * run, 4.0)) * 0.4;
    float glint = riverNoise(vec2(s * 1.9 - run * 1.2, t * 3.6 + sin(s * 1.3)));
    return 0.8 + 0.28 * streak + 0.35 * smoothstep(0.72, 0.95, glint) + 1.7 * rush * smoothstep(0.6, 0.78, streak);
  }
  if (uLvlKind < 0.5 || uLvlKind > 17.5) return 1.0;
  if (uLvlKind > 13.5) {
    // Caldera: olivine and lamps are steady, only the lava moves. Plates of dark crust, whose edges wander slowly, float on it;
    // the bright line runs along the borders of a Voronoi diagram. The fall on the needle is the same pattern, stretched and streaming.
    if (uLvlKind < 15.5) return 1.0;
    float falls = step(-1.1, p.y);
    vec2 r = p.xz - 4.066;
    vec2 q = falls > 0.5
      ? vec2(3.1 * atan(r.x - r.y, r.x + r.y) + 0.35 * sin(p.y * 0.9 + uLvlTime * 1.3), p.y * 0.34 + uLvlTime * 0.8)
      : p.xz * 0.52 + 0.16 * vec2(sin(p.z * 0.7 + uLvlTime * 0.11), sin(p.x * 0.6 - uLvlTime * 0.13));
    vec2 cell = floor(q);
    vec2 f = q - cell;
    float d1 = 8.0, d2 = 8.0, tone = 0.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 h = fract((cell + g) * vec2(0.1031, 0.1030) + 0.37);
      h += dot(h, h.yx + 33.33);
      h = fract(vec2(h.x + h.y, h.x * h.y) * 7.13);
      vec2 o = g + 0.5 + 0.36 * sin(uLvlTime * 0.16 + 6.2831 * h) - f;
      float d = dot(o, o);
      if (d < d1) { d2 = d1; d1 = d; tone = h.x; } else if (d < d2) d2 = d;
    }
    float gap = sqrt(d2) - sqrt(d1);
    if (falls > 0.5) return 0.16 + 0.5 * tone * tone + 2.5 * smoothstep(0.36, 0.0, gap);
    float breath = 0.5 + 0.5 * sin(uLvlTime * 0.4 + tone * 6.2831);
    return 0.05 + 0.07 * tone + 0.16 * smoothstep(0.3, 0.02, gap) + 3.1 * (0.7 + 0.3 * breath) * smoothstep(0.075 + 0.05 * tone, 0.0, gap);
  }
  if (uLvlKind > 11.5) {
    // Caravan: the torn main engine in the eastern wall breathes, its plasma crawls outwards. All other lamps are steady.
    vec2 e = p.yz - vec2(12.3, 3.2);
    if (uLvlKind > 12.5 || p.x < 17.0 || dot(e, e) > 16.0) return 1.0;
    float beat = 0.5 + 0.5 * sin(uLvlTime * 1.1);
    float r = length(e), arm = sin(4.0 * atan(e.y, e.x) + r * 2.6 - uLvlTime * 0.8);
    return 0.62 + 0.5 * beat * beat + 0.2 * arm * smoothstep(0.4, 1.4, r);
  }
  if (uLvlKind > 7.5) {
    if (uLvlKind > 9.5) {
      // Archive, dim slot: lines of light wander over the flooded reading room and the reef; panes and whales stay calm.
      float r2 = dot(p.xz, p.xz);
      if (p.y > -1.9 && r2 < 700.0) return 1.0;
      vec2 q = p.xz * (r2 < 700.0 ? 1.15 : 0.35);
      vec2 w = q + 0.55 * vec2(sin(q.y * 1.3 + uLvlTime * 0.31), sin(q.x * 1.1 - uLvlTime * 0.27));
      float a = abs(sin(w.x + sin(w.y * 1.7 + uLvlTime * 0.23)) + sin(w.y * 1.4 - uLvlTime * 0.19 + 0.8 * sin(w.x * 1.2)));
      float b = abs(sin(w.x * 1.9 - w.y * 1.1 - uLvlTime * 0.29) + sin(w.y * 2.3 + w.x * 0.7 + uLvlTime * 0.21));
      float net = smoothstep(0.2, 0.0, a) + 0.6 * smoothstep(0.24, 0.0, b);
      return p.y > 6.5 ? 1.0 : 1.0 + (r2 < 700.0 ? 2.6 : 0.5) * net;
    }
    // Ultramarine slot: a slow breath climbs the graticule of the globe. Lamps and route lights are steady.
    vec3 g = p - vec3(0.0, 4.9, 0.0);
    if (uLvlKind > 8.5 || dot(g, g) > 13.0) return 1.0;
    float breath = 0.5 + 0.5 * sin(g.y * 0.7 - uLvlTime * 0.7);
    return 0.42 + 0.95 * breath * breath;
  }
  if (uLvlKind < 1.5) {
    // Opposed troughs. Advect both wavelengths together so the hot
    // islands drift along the channel without flashing in peripheral vision.
    float rim = abs(abs(p.z) - 5.5);
    float pit = (1.0 - smoothstep(-2.39, -2.29, p.y)) * (1.0 - smoothstep(0.30, 0.33, rim));
    float flow = p.x - sign(p.z) * uLvlTime * 0.24;
    float wave = sin(flow * 3.2 + p.z * 13.0) * sin(flow * 5.1 - p.z * 17.0);
    float centre = 1.0 - smoothstep(0.02, 0.245, rim + 0.035 * wave);
    // Leave luminance headroom for warm tracers directly above the melt.
    float slag = 0.22 + centre * (1.13 + 0.65 * wave + 0.36 * sin(flow * 1.7 + wave));
    float amb = 0.96 + 0.025 * sin(uLvlTime * 0.8 + p.x * 0.3 + p.z * 0.2);
    float furnace = smoothstep(15.8, 16.4, -p.z) * smoothstep(5.2, 6.7, p.y) * (1.0 - smoothstep(3.9, 4.9, abs(p.x)));
    return mix(amb * (1.0 + furnace * 2.8), slag, pit);
  }
  if (uLvlKind < 2.5) {
    // Only the overhead winding carries a slow travelling crest. The
    // annulus excludes the origin, and the phase closes at the seam.
    if (p.y > 14.45 && p.y < 14.59 && abs(length(p.xz) - 7.5) < 0.96) {
      return 0.89 + 0.11 * sin(3.0 * atan(p.z, p.x) - uLvlTime * 0.52);
    }
    float core = (1.0 - smoothstep(6.5, 7.5, length(p.xz))) * (1.0 - smoothstep(9.0, 10.0, p.y));
    float band = 0.5 + 0.5 * sin(p.y * 1.1 - uLvlTime * 1.1);
    float weave = sin(8.0 * p.y + sin(9.0 * (p.x + p.z)) - uLvlTime * 1.8);
    float pulse = 0.77 + 0.81 * band * band + 0.065 * weave;
    float amb = 0.93 + 0.07 * sin(uLvlTime * 1.5 + p.x * 0.2 + p.z * 0.2);
    return mix(amb, pulse, core);
  }
  if (uLvlKind > 5.5) {
    // District: the hologram fish is drawn by scan lines that climb through it, two tired tubes dip now and then.
    if (p.y > 12.6) return 0.8 + 0.2 * sin(p.y * 7.0 - uLvlTime * 1.6);
    // They are the blade signs of the south and the north-west house front (districtStreets.ts); the dip is slow and shallow.
    vec2 d = p.xz * sign(p.z) - vec2(3.8, 12.35);
    if (dot(d, d) > 0.6 || p.y < 4.7 || p.y > 7.3) return 1.0;
    return 1.0 - 0.3 * smoothstep(0.9, 1.0, sin(uLvlTime * 0.7 + p.z));
  }
  if (uLvlKind > 3.5) {
    if (uLvlKind > 4.5) {
      // Warm slot: lamps and blades stay steady, only the water falling into the cistern moves.
      vec2 d = p.xz - vec2(15.9, 15.7);
      return dot(d, d) < 0.3 && p.y < 5.4 ? 0.88 + 0.2 * sin(p.y * 6.0 + uLvlTime * 5.0) : 1.0;
    }
    // Temple: jade route lights run with the wind, clockwise around the ring and inwards through the short halls.
    float along = abs(p.x) > abs(p.z) ? p.z * sign(p.x) : -p.x * sign(p.z);
    if (min(abs(p.x), abs(p.z)) < 3.05 && max(abs(p.x), abs(p.z)) < 16.4) along = -length(p.xz);
    float gust = 0.5 + 0.5 * sin(along * 0.9 - uLvlTime * 2.4);
    return 0.72 + 0.5 * gust * gust;
  }
  // Spire: keep the horizon and all route markers stationary.
  if (p.y >= 5.0 || dot(p.xz, p.xz) > 2.25) return 1.0;
  float crest = 0.5 + 0.5 * sin(p.y * 1.35 - uLvlTime * 0.92);
  // Static fluting on the opaque winding, with one travelling pulse.
  float angle = dot(p.xz, p.xz) < 0.0001 ? 0.0 : atan(p.z, p.x);
  float flute = 0.5 + 0.5 * cos(12.0 * angle + 0.42 * p.y);
  return (0.32 + 0.67 * flute * flute) * (0.82 + 0.54 * crest * crest);
}`;

// Slow machines of the temple: the great rotor under the roof eye and four wall fans turn in the vertex stage of the
// same glow program. Each lives in a volume that holds nothing else of the glow slots (see builders/templeParts.ts).
const SPIN_GLSL = `
uniform float uLvlTime;
uniform float uLvlKind;
vec3 levelSpin(vec3 p) {
  if (uLvlKind < 3.5) return p;
  if (uLvlKind > 23.5) {
    // Floating candles of the academy: each stands in the middle of a cell of a one-metre lattice, so all its corners share one phase.
    // Nothing else of the warm slot is in the air of the great hall between 4.9 and 7.7 m and above 11 m.
    if (uLvlKind < 24.5 || uLvlKind > 25.5 || abs(p.x) > 7.6 || abs(p.z) > 15.9 || p.y < 4.9 || (p.y > 7.7 && p.y < 11.0) || p.y > 16.0) return p;
    float seat = dot(floor(p), vec3(2.1, 4.3, 1.7));
    return p + vec3(0.05 * sin(uLvlTime * 0.43 + seat), 0.13 * sin(uLvlTime * 0.7 + seat * 1.3), 0.05 * cos(uLvlTime * 0.37 + seat));
  }
  if (uLvlKind > 19.5) {
    if (uLvlKind > 21.5) {
      // Low waves on the river, steeper in the rapids under the arch; they stay 15 cm below the banks.
      if (p.y < -0.6 && p.z > -26.0) p.y += (0.03 + 0.05 * smoothstep(8.0, 2.0, abs(p.x))) * (sin(p.x * 1.7 + p.z * 0.6 - uLvlTime * 2.1) + sin(p.z * 1.9 - p.x * 0.5 - uLvlTime * 1.6));
      return p;
    }
    // Condors above the canyon, each in a storey of its own of 8 m from 24 m up: they circle the arch, bank into the turn and
    // lift the tips of their wings now and then. Nothing else of the warm slot is that high.
    if (uLvlKind < 20.5 || p.y < 24.0) return p;
    float storey = floor((p.y - 24.0) / 8.0), way = mod(storey, 2.0) * 2.0 - 1.0;
    float turn = way * uLvlTime * (0.085 - 0.012 * storey) + storey * 2.1;
    float tip = max(0.0, abs(length(p.xz) - 17.0 - 8.0 * storey) - 0.6);
    p.y += tip * tip * 0.05 * sin(uLvlTime * 1.7 + storey) * smoothstep(0.35, 0.75, sin(uLvlTime * 0.31 + storey * 1.9)) + 0.8 * sin(uLvlTime * 0.17 + storey);
    return vec3(p.x * cos(turn) - p.z * sin(turn), p.y, p.x * sin(turn) + p.z * cos(turn));
  }
  if (uLvlKind > 17.5) {
    // Falling snow of the meridian: every flake is drawn around a point of a half-metre lattice between 30 and 42 m, far above all
    // other lamps. Here it falls through the 12 m over the courts; all its corners share the lattice point, so it never tears.
    if (p.y < 29.0) return p;
    vec3 c = floor(p * 2.0 + 0.5) * 0.5, h = fract(sin(vec3(dot(c, vec3(12.99, 78.23, 37.72)), dot(c, vec3(39.35, 11.14, 83.16)), dot(c, vec3(73.16, 52.24, 9.15)))) * 4375.85);
    float fall = mod(c.y - 30.0 + h.y * 0.5 - uLvlTime * (0.55 + 0.35 * h.x), 12.0) - 1.0;
    vec2 drift = 0.35 * vec2(sin(uLvlTime * (0.4 + 0.3 * h.z) + 6.28 * h.x), cos(uLvlTime * (0.35 + 0.3 * h.x) + 6.28 * h.z));
    return vec3(c.x + (h.x - 0.5) * 0.45 + drift.x, fall, c.z + (h.z - 0.5) * 0.45 + drift.y) + (p - c);
  }
  if (uLvlKind > 13.5) {
    // Slow swell of the lava lake; it ends at the walls and stays 13 cm above the depth at which a body dies.
    if (uLvlKind > 15.5 && p.y < -1.1) p.y += 0.035 * (sin(p.x * 0.8 + uLvlTime * 0.5) + sin(p.z * 0.7 - uLvlTime * 0.42));
    return p;
  }
  if (uLvlKind > 11.5) {
    // The wind wheel on the water tower of the caravan turns slowly; it alone lives in this drum above the tank.
    vec2 c = p.xy - vec2(-10.8, 9.3);
    if (uLvlKind < 12.5 || abs(p.z - 9.7) > 0.9 || dot(c, c) > 3.0) return p;
    float a = uLvlTime * 0.55;
    p.xy = vec2(-10.8 + c.x * cos(a) - c.y * sin(a), 9.3 + c.x * sin(a) + c.y * cos(a));
    return p;
  }
  if (uLvlKind > 7.5) {
    // Two whales circle the dome of the archive, beating slowly; nothing else of the dim slot is that far out and that high.
    if (uLvlKind < 9.5 || p.y < 6.5 || dot(p.xz, p.xz) < 900.0) return p;
    float along = atan(p.z, p.x) * 34.0, turn = uLvlTime * 0.018;
    p.y += sin(uLvlTime * 0.5 + along * 0.28) * 0.45;
    return vec3(p.x * cos(turn) - p.z * sin(turn), p.y, p.x * sin(turn) + p.z * cos(turn));
  }
  if (uLvlKind > 5.5) {
    // The hologram fish above the crossing swims on the spot, along the diagonal (1, 0, -1): nothing else is that high.
    if (p.y < 12.6 || dot(p.xz, p.xz) > 64.0) return p;
    float along = (p.x - p.z) * 0.7071;
    float sway = sin(uLvlTime * 0.9 + along * 0.55) * (0.1 + 0.022 * (4.5 - along) * (4.5 - along) * 0.5);
    return p + vec3(0.7071 * sway, 0.12 * sin(uLvlTime * 0.5), 0.7071 * sway);
  }
  vec2 q;
  if (p.y > 13.05 && p.y < 14.55 && dot(p.xz, p.xz) < 40.0) {
    float a = uLvlTime * 0.42;
    return vec3(p.x * cos(a) - p.z * sin(a), p.y, p.x * sin(a) + p.z * cos(a));
  }
  float far = max(abs(p.x), abs(p.z));
  if (far < 21.05 || far > 21.47) return p;
  bool side = abs(p.x) > abs(p.z);
  q = vec2(side ? p.z + sign(p.x) * 19.0 : p.x - sign(p.z) * 19.0, p.y - 8.9);
  if (dot(q, q) > 3.4) return p;
  float a = uLvlTime * 1.15;
  q = vec2(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a));
  p.y = 8.9 + q.y;
  if (side) p.z = q.x - sign(p.x) * 19.0; else p.x = q.x + sign(p.z) * 19.0;
  return p;
}`;

/** Patches a material so its glow is multiplied by `levelAnim(worldPos)`. */
function applyAnim(m: Material, anim: LevelAnim, warm = false, still = false): void {
  const kind = { value: ANIM_KIND[anim] + (warm && (anim === 'wind' || anim === 'neon' || anim === 'sea' || anim === 'ion' || anim === 'lava' || anim === 'river' || anim === 'candle') ? 1 : 0) + (still ? 2 : 0) };
  m.customProgramCacheKey = (): string => 'lvl:diffuse';
  m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms): void => {
    shader.uniforms.uLvlTime = LEVEL_TIME;
    shader.uniforms.uLvlKind = kind;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vLvlPos;\n${SPIN_GLSL}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = levelSpin(transformed);\nvLvlPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vLvlPos;\nuniform float uLvlTime;\n${ANIM_GLSL}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= levelAnim(vLvlPos);');
  };
}

/**
 * T5.1: gives an unlit vertex-coloured material the SAME program as the level `trim` glow (kind 0 = multiplier 1.0), so the
 * viewmodel glow parts and the level trim compile once. Both must also agree on the geometry attribute set (no normals).
 */
export function shareGlowProgram(m: Material): void {
  applyAnim(m, 'none');
}

const cache = new Map<string, Record<MatSlot, Material>>();

function makeMaterial(slot: MatSlot, spec: MaterialSpec, quality: Quality, anim: LevelAnim): Material {
  // Glow slots and pad discs are unlit; the emissive intensity is baked into the colour (> 1 burns to white under ACES).
  if (slot === 'trim' || slot === 'pad' || slot === 'accent') {
    const m = new MeshBasicMaterial({ color: new Color(spec.color).multiplyScalar(spec.emissiveIntensity ?? 1), vertexColors: true });
    applyAnim(m, slot === 'pad' && anim !== 'sea' && anim !== 'lava' && anim !== 'river' && anim !== 'candle' ? 'none' : anim, slot === 'trim', slot === 'pad' && (anim === 'sea' || anim === 'lava' || anim === 'river' || anim === 'candle'));
    return m;
  }
  const wide = slot === 'wall' || slot === 'dark' || slot === 'floor';
  // The painted `hazard` slot of the temple keeps a (4 px, white) map: without one it would need a shader program of its own.
  // Polished brass of the archive: the same white map, for the same reason.
  const map = spec.pattern === 'plain' && slot !== 'hazard' && !(slot === 'metal' && anim === 'sea') ? null : wide ? getWideTexture(spec.pattern) : getTexture(spec.pattern);
  if (quality === 'performance') {
    const m = new MeshLambertMaterial({ color: new Color(spec.color), map, vertexColors: true });
    if (spec.emissive !== undefined) {
      m.emissive = new Color(spec.emissive);
      m.emissiveIntensity = spec.emissiveIntensity ?? 1;
    }
    return m;
  }
  const m = new MeshStandardMaterial({ color: new Color(spec.color), roughness: spec.roughness, metalness: spec.metalness, map, vertexColors: true });
  // One additional fetch on the principal surfaces only. The same tangent
  // frame as Three's normal_fragment_maps handles mirrored projections.
  if (anim !== 'none' && (slot === 'floor' || slot === 'wall' || (quality === 'quality' && slot === 'metal'))) {
    m.normalMap = getReliefTexture(spec.pattern, wide);
    m.normalScale.setScalar(quality === 'quality' ? 0.9 : 0.68);
    m.customProgramCacheKey = () => 'level:relief';
    m.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `
        vec4 surface = texture2D(normalMap, vNormalMapUv);
        vec3 mapN = surface.xyz * 2.0 - 1.0;
        mapN.xy *= normalScale;
        normal = normalize(tbn * mapN);
        roughnessFactor = clamp(roughnessFactor + (surface.a - 0.5) * 0.58, 0.32, 0.96);
      `).replace('#include <lights_fragment_end>', `
        #include <lights_fragment_end>
        // Without this the PMREM and key highlights wash out sheltered floors.
        float access = clamp(dot(vColor.rgb, vec3(0.3, 0.55, 0.15)), 0.3, 1.0);
        reflectedLight.indirectSpecular *= access;
        reflectedLight.directSpecular *= access;
      `);
    };
  }
  return m;
}

/** Shared level materials for a theme; the same objects are returned for repeated calls. Do not dispose them from views. */
export function getLevelMaterials(themeId: ThemeId, quality: Quality): Readonly<Record<MatSlot, Material>> {
  const key = `${themeId}:${quality}`;
  let set = cache.get(key);
  if (!set) {
    const theme = THEMES[themeId];
    const out = {} as Record<MatSlot, Material>;
    for (const slot of MAT_SLOTS) out[slot] = makeMaterial(slot, theme.materials[slot], quality, theme.anim);
    set = out;
    cache.set(key, set);
  }
  return set;
}

export function disposeLevelMaterials(): void {
  for (const set of cache.values()) for (const m of Object.values(set)) m.dispose();
  cache.clear();
}

/**
 * Module-level shared materials that outlive a scene graph (viewmodel / bot weapon materials). three keeps every program a
 * material has ever compiled until `dispose()`, so after a light-count / environment change the stale set would stay alive
 * (M4 review: balanced -> quality -> performance -> balanced went 41 -> 49 -> 52 programs). They register here so
 * `releaseStalePrograms()` can free them; disposed materials simply recompile on next use.
 */
const persistent = new Set<Material>();
export function registerPersistentMaterial<T extends Material>(m: T): T {
  persistent.add(m);
  return m;
}

export function unregisterPersistentMaterial(m: Material | null): void {
  if (m !== null) persistent.delete(m);
}

/** Disposes the shared persistent materials and the level material cache (programs are released, objects stay valid). */
export function releaseStalePrograms(): void {
  for (const m of persistent) m.dispose();
  disposeLevelMaterials();
}
