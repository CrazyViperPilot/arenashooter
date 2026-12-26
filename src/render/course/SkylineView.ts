// The city under HIGHLINE (docs/highline) at sunrise: streets with traffic, a river with its bridge and wheel, some thousand walls with
// lit windows, neon signs, and thin cloud between them and the climber. An airship and three flocks of birds move in the vertex shader.
// One mesh, one draw call, no textures: everything is painted by the fragment shader from the world position.
import { BufferAttribute, BufferGeometry, Mesh, ShaderMaterial, Vector3 } from 'three';
import { CORE, ROOFS, SEAM, STREET, TERRACE } from '../../maps/highline';
import { SKY_ORDER } from '../Sky';
import { landmarks, WHEEL, type Put } from './landmarks';
import { LEVEL_TIME } from '../materials';

/** Street grid: middle of a street in x and z, distance to the next one. Chosen so that no street runs through the course. */
export const GRID = { x: -16, z: -22, dx: 44, dz: 64, road: 5, walk: 2.5 } as const;
const RIVER_ROW = 2; // the blocks between z = 42 + 64 and 42 + 128
const REACH_X = 8, REACH_Z = 6;

/** Kind of a wall: 0 ground, 1 windows, 2 raw storeys of the tower itself, 3 roof. Landmarks use 4 to 8 (landmarks.ts). */
interface Tower { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number; kind: number; seed: number }

function rnd(a: number, b: number, c: number): number {
  const s = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

/** All houses, the lower parts of the course's own among them. */
export function cityBlocks(): Tower[] {
  const out: Tower[] = [], own = [{ x0: -CORE, x1: CORE, z0: -CORE, z1: CORE, y: 0, kind: 2 }, { ...TERRACE, y: 0, kind: 1 }, ...[ROOFS.b, ROOFS.c, ROOFS.e].map((r) => ({ ...r, kind: 1 }))];
  own.forEach((r, i) => out.push({ x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, y0: STREET, y1: r.y - SEAM, kind: r.kind, seed: 0.13 + i * 0.19 }));
  const inset = GRID.road + GRID.walk;
  for (let i = -REACH_X; i <= REACH_X; i++) for (let j = -REACH_Z; j <= REACH_Z; j++) {
    if (j === RIVER_ROW) continue;
    const bx0 = GRID.x + i * GRID.dx + inset, bz0 = GRID.z + j * GRID.dz + inset, w = GRID.dx - 2 * inset, d = GRID.dz - 2 * inset;
    if (rnd(i, j, 5) < 0.12 && Math.abs(i) + Math.abs(j) > 0) continue; // a park
    const nz = 2 + Math.floor(rnd(i, j, 1) * 2), nx = rnd(i, j, 2) < 0.6 ? 2 : 1;
    for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
      const h = rnd(i * 9 + a, j * 9 + b, 3), x0 = bx0 + (w * a) / nx + (a ? 1 : 0), z0 = bz0 + (d * b) / nz + (b ? 1 : 0), x1 = bx0 + (w * (a + 1)) / nx, z1 = bz0 + (d * (b + 1)) / nz;
      if (own.some((r) => x0 < r.x1 + 1.5 && x1 > r.x0 - 1.5 && z0 < r.z1 + 1.5 && z1 > r.z0 - 1.5)) continue;
      const away = Math.hypot((x0 + x1) / 2 + 12, (z0 + z1) / 2);
      // Close by, everything stays far below the feet; further out a few towers look over the horizon.
      let top = 12 + 22 * h * h + 8 * rnd(i, j, 4);
      if (away > 90 && h > 0.72) top += 26 * (h - 0.6) * 2.5 * Math.min(2.4, away / 90);
      const seed = rnd(i * 3 + a, j * 5 + b, 8);
      out.push({ x0, x1, z0, z1, y0: STREET, y1: STREET + top, kind: 1, seed });
      if (h > 0.4) { // a second, narrower part on top
        const k = 0.18 + 0.12 * seed, up = top * (0.1 + 0.32 * seed);
        out.push({ x0: x0 + (x1 - x0) * k, x1: x1 - (x1 - x0) * k, z0: z0 + (z1 - z0) * k, z1: z1 - (z1 - z0) * k, y0: STREET + top, y1: STREET + top + up, kind: 1, seed });
      }
    }
  }
  return out;
}

function geometry(): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], data: number[] = [], idx: number[] = [];
  const put: Put = (p, n, kind, seed, top) => {
    const b = pos.length / 3;
    for (const v of p) { pos.push(...v); nor.push(...n); data.push(kind, seed, top); }
    for (let i = 2; i < p.length; i++) idx.push(b, b + i - 1, b + i);
  };
  const R = 430;
  put([[-R, STREET, -R], [-R, STREET, R], [R, STREET, R], [R, STREET, -R]], [0, 1, 0], 0, 0, STREET);
  const blocks = cityBlocks();
  for (const t of blocks) {
    const { x0, x1, z0, z1, y0, y1, kind, seed } = t;
    put([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], kind, seed, y1);
    put([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], kind, seed, y1);
    put([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], kind, seed, y1);
    put([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], kind, seed, y1);
    if (y1 < -SEAM - 0.01) put([[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], [0, 1, 0], 3, seed, y1);
  }
  landmarks(put, blocks.slice(5));
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('aData', new BufferAttribute(new Float32Array(data), 3));
  g.setIndex(idx);
  return g;
}

const VERT = /* glsl */ `
#define WHEEL_X ${WHEEL[0].toFixed(1)}
#define WHEEL_Y ${WHEEL[1].toFixed(1)}
#define WHEEL_Z ${WHEEL[2].toFixed(1)}
attribute vec3 aData;
uniform float uTime;
varying vec3 vPos;
varying vec3 vNor;
varying vec3 vData;
varying vec3 vEye;
void main() {
  vPos = position;
  vNor = normal;
  vData = aData;
  if (aData.x > 5.5) {
    if (aData.x < 6.5) {
      // Airship: a slow round about the tower, nose ahead (+x of its own space).
      float a = uTime * 0.045 + 3.9, c = cos(a), s = sin(a);
      vec3 q = vec3(position.x * s + position.z * c, position.y, -position.x * c + position.z * s);
      vPos = vec3(-10.0 - 84.0 * -c, 27.0 + 2.0 * sin(uTime * 0.13), -6.0 + 84.0 * s) + vec3(-q.x, q.y, -q.z);
      vNor = vec3(-(normal.x * s + normal.z * c), normal.y, -(-normal.x * c + normal.z * s));
    } else if (aData.x < 7.5) {
      // Birds: each flock on a ring of its own, wing tips (y > 0 in their own space) beat.
      float k = floor(aData.y), a = uTime * (0.16 + 0.03 * k) * (k == 1.0 ? -1.0 : 1.0) + k * 2.1, dir = k == 1.0 ? -1.0 : 1.0;
      float r = 27.0 + 8.0 * k + aData.z, beat = sin(uTime * 7.0 + aData.z * 2.7 + k) * 0.5 + 0.18;
      vec3 q = vec3(position.x, position.y * beat, position.z * dir);
      a += fract(aData.y) * 1.2;
      float c = cos(a), s = sin(a);
      vPos = vec3(-9.0 + (r + q.x) * c - q.z * s, 19.0 + 13.0 * k + 1.6 * sin(a * 3.0 + aData.z) + q.y, -4.0 + (r + q.x) * s + q.z * c);
      vNor = vec3(0.0, 1.0, 0.0);
    } else {
      // Great wheel on the river, about its own axle (z).
      float a = uTime * 0.05, c = cos(a), s = sin(a);
      vPos = vec3(WHEEL_X + position.x * c - position.y * s, WHEEL_Y + position.x * s + position.y * c, WHEEL_Z + position.z);
      vNor = vec3(normal.x * c - normal.y * s, normal.x * s + normal.y * c, normal.z);
    }
  }
  vEye = (inverse(viewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
}`;

const FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uSun;
varying vec3 vPos;
varying vec3 vNor;
varying vec3 vData;
varying vec3 vEye;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
// Soft edged step whose edge is never sharper than the pixel.
float edge(float at, float x, float w) { return smoothstep(at - w, at + w, x); }

// One lane of cars: s along the road, off across it.
vec3 cars(vec3 col, float s, float off, float speed, float lane, float w) {
  float t = s - uTime * speed, c = floor(t / 13.0), f = fract(t / 13.0) * 13.0 - 6.5 + 4.0 * (hash(vec2(c, lane)) - 0.5);
  if (hash(vec2(c, lane + 3.0)) < 0.42) return col;
  float body = edge(-2.1, -abs(f), w) * edge(-0.9, -abs(off), w);
  float k = hash(vec2(c, lane + 7.0));
  vec3 paint = k < 0.3 ? vec3(0.75) : k < 0.5 ? vec3(0.06, 0.07, 0.09) : k < 0.66 ? vec3(0.62, 0.09, 0.06) : k < 0.8 ? vec3(0.95, 0.6, 0.06) : vec3(0.1, 0.22, 0.42);
  paint *= 0.55 + 0.45 * edge(-1.0, -abs(f + 0.2), w); // roof between the panes
  // Lamps: white ahead, red behind.
  float ahead = f * sign(speed), glow = edge(-0.8, -abs(off), w);
  col = mix(col, paint * 0.7, body);
  col += vec3(1.3, 1.1, 0.75) * glow * smoothstep(1.7, 2.1, ahead) * smoothstep(5.4, 2.0, ahead) * 0.6;
  return col + vec3(1.2, 0.08, 0.04) * glow * smoothstep(1.6, 2.0, -ahead) * smoothstep(2.9, 2.2, -ahead);
}

vec3 ground(vec3 p, float w) {
  vec2 g = vec2(p.x - (${GRID.x.toFixed(1)}), p.z - (${GRID.z.toFixed(1)}));
  vec2 size = vec2(${GRID.dx.toFixed(1)}, ${GRID.dz.toFixed(1)}), cell = floor(g / size + 0.5), q = g - cell * size; // q: distance to the next crossing
  vec2 a = abs(q);
  float road = ${GRID.road.toFixed(1)};
  vec2 lot = floor(g / size);
  if (lot.y == ${RIVER_ROW.toFixed(1)} && a.x > road + 1.0) {
    float bank = min(fract(g.y / size.y), 1.0 - fract(g.y / size.y)) * size.y;
    vec3 water = mix(vec3(0.09, 0.2, 0.3), vec3(0.5, 0.36, 0.32), noise(p.xz * vec2(0.05, 0.16) + 0.05 * uTime));
    water += vec3(1.3, 0.72, 0.36) * smoothstep(0.76, 0.98, noise(p.xz * vec2(0.3, 1.1) + vec2(0.3, 0.1) * uTime)) * 0.7;
    vec3 quay = vec3(0.42, 0.4, 0.37);
    return mix(quay, water, edge(road + 5.0, bank, w));
  }
  vec3 asphalt = vec3(0.13, 0.14, 0.155) * (0.9 + 0.2 * noise(p.xz * 0.4));
  vec3 pave = vec3(0.4, 0.385, 0.36);
  float park = noise(lot * 3.7) > 0.62 ? 1.0 : 0.35;
  vec3 yard = mix(vec3(0.33, 0.32, 0.3), vec3(0.13, 0.24, 0.1) * (0.6 + 0.8 * noise(p.xz * 0.55)), park * edge(road + 3.2, min(a.x, a.y), w));
  float inX = edge(-road, -a.x, w), inZ = edge(-road, -a.y, w), any = max(inX, inZ), cross = inX * inZ;
  vec3 col = mix(mix(pave, yard, edge(road + 2.6, min(a.x, a.y), w)), asphalt, any);
  float fine = 1.0 - smoothstep(0.25, 0.8, w);
  // Lane marks, and zebra stripes in front of each crossing.
  float dash = max(inX * edge(-0.09, -a.x, w) * step(0.5, fract(p.z / 6.0)), inZ * edge(-0.09, -a.y, w) * step(0.5, fract(p.x / 6.0))) * (1.0 - cross);
  float zebra = max(inX * step(road + 0.6, a.y) * step(a.y, road + 3.0) * step(0.5, fract(p.x / 1.1)), inZ * step(road + 0.6, a.x) * step(a.x, road + 3.0) * step(0.5, fract(p.z / 1.1)));
  col = mix(col, vec3(0.7), max(dash, zebra) * fine);
  float far = 1.0 - smoothstep(0.8, 2.2, w);
  if (far > 0.0) {
    vec3 c = col;
    if (a.x < road && a.y > road + 3.2) { c = cars(c, p.z, q.x - 2.4, -7.0 - hash(cell) * 3.0, cell.x * 2.0, w); c = cars(c, p.z, q.x + 2.4, 7.0 + hash(cell.yx) * 3.0, cell.x * 2.0 + 1.0, w); }
    else if (a.y < road) { c = cars(c, p.x, q.y - 2.4, 8.0, cell.y * 2.0 + 90.0, w); c = cars(c, p.x, q.y + 2.4, -8.0, cell.y * 2.0 + 91.0, w); }
    col = mix(col, c, far);
  }
  // Street lamps are still on: warm pools along both kerbs, one stretched glow once they are too small to tell apart.
  vec2 l = vec2(a.x - road, a.y - road);
  float along = a.x < a.y ? p.z : p.x, off = min(abs(l.x), abs(l.y));
  float pool = exp(-off * off * 0.09) * mix(exp(-pow(fract(along / 16.0) * 16.0 - 8.0, 2.0) * 0.06), 0.42, smoothstep(1.0, 4.0, w));
  return col * vec3(0.72, 0.78, 0.98) + vec3(1.0, 0.56, 0.2) * pool * 0.62;
}

vec3 facade(vec3 p, vec3 n, float raw, float top, vec3 view, float w) {
  float seed = floor(raw * 1024.0 + 0.5) / 1024.0; // interpolated it is not quite the same everywhere, and a hash would show that
  float u = abs(n.x) > 0.5 ? p.z : p.x, down = top - p.y;
  float style = fract(seed * 7.3), storey = 3.2 + 0.6 * fract(seed * 3.1), wide = style < 0.35 ? 2.4 : style < 0.7 ? 4.6 : 1.5;
  vec3 stone = mix(vec3(0.56, 0.42, 0.33), vec3(0.24, 0.31, 0.42), fract(seed * 5.7));
  if (style > 0.4 && fract(seed * 11.0) < 0.45) stone = vec3(0.46, 0.2, 0.12); // brick
  vec2 g = vec2(u / wide, down / storey), f = fract(g), c = floor(g);
  vec2 pw = vec2(w / wide, w / storey);
  float mx = style < 0.35 ? 0.22 : style < 0.7 ? 0.03 : 0.07, my = style < 0.7 ? 0.24 : 0.09;
  float pane = smoothstep(mx - pw.x, mx + pw.x, 0.5 - abs(f.x - 0.5)) * smoothstep(my - pw.y, my + pw.y, 0.5 - abs(f.y - 0.5));
  float mean = (1.0 - 2.0 * mx) * (1.0 - 2.0 * my);
  pane = mix(pane, mean, smoothstep(0.3, 1.1, max(pw.x, pw.y)));
  pane *= smoothstep(0.5, 0.9, down);
  float each = mix(hash(c + floor(seed * 911.0)), 0.5, smoothstep(0.3, 1.1, max(pw.x, pw.y)));
  // Glass mirrors the bright morning at a flat angle and is dark when looked into.
  float flat_ = 1.0 - abs(dot(view, n));
  float key = max(0.0, dot(n, uSun));
  vec3 mirror = mix(vec3(0.24, 0.36, 0.52), vec3(1.25, 0.72, 0.42), smoothstep(0.0, 0.7, key));
  vec3 glass = mix(vec3(0.035, 0.06, 0.1), mirror, 0.16 + 0.6 * flat_ * flat_ + 0.2 * each);
  // Early risers: whole storeys of offices, single rooms elsewhere. Far off it is their mean.
  float room = hash(c * vec2(1.0, 3.0) + floor(seed * 677.0)), floorLit = hash(vec2(c.y, floor(seed * 331.0)));
  float share = 0.1 + 0.26 * fract(seed * 23.0), fine = 1.0 - smoothstep(0.3, 1.1, max(pw.x, pw.y));
  float on = mix(share, max(step(1.0 - share, room), step(0.9, floorLit) * step(0.12, room)), fine);
  vec3 lamp = mix(vec3(1.5, 0.82, 0.34), vec3(1.0, 0.98, 0.86), step(0.72, fract(room * 7.0)) * fine);
  glass = mix(glass, lamp * (0.62 + 0.5 * f.y), on * (1.0 - 0.6 * key));
  // Close by: blinds at different heights, a frame with a bar, the shade under the lintel, joints in the wall.
  float close = 1.0 - smoothstep(0.03, 0.12, max(pw.x, pw.y));
  if (close > 0.0) {
    float blind = 0.3 * floor(hash(c * vec2(5.0, 2.0) + 7.0) * 3.0), y = (f.y - my) / (1.0 - 2.0 * my), x = (f.x - mx) / (1.0 - 2.0 * mx);
    vec3 near = glass * mix(1.25, 0.7, y) + vec3(0.16, 0.15, 0.17) * smoothstep(0.02, 0.0, abs(fract(x * 0.6 - y * 0.45 + each) - 0.3) - 0.09) * (0.35 + key);
    near = mix(near, vec3(0.62, 0.55, 0.5) * (0.35 + 0.5 * key) * (0.86 + 0.14 * step(0.5, fract(y * 14.0))), (1.0 - edge(blind, y, pw.y)) * step(0.01, blind) * 0.8);
    float frame = min(min(x, 1.0 - x) * wide, min(y, 1.0 - y) * storey), cross_ = min(abs(x - 0.5) * wide, style < 0.7 ? abs(y - 0.62) * storey : 9.0);
    near = mix(near, vec3(0.07, 0.07, 0.09), 1.0 - edge(0.09, min(frame, cross_ + 0.045), w));
    glass = mix(glass, near * mix(0.45, 1.0, smoothstep(0.0, 0.22, y)), close);
    vec2 joint = abs(fract(vec2(u / 1.2 + 0.5 * floor(p.y / 0.6), p.y / 0.6)) - 0.5);
    stone *= 1.0 - close * (0.16 * (1.0 - edge(0.02, (0.5 - max(joint.x * 1.0, joint.y)) * 0.6, w)) + 0.1 * (hash(floor(vec2(u / 1.2 + 0.5 * floor(p.y / 0.6), p.y / 0.6))) - 0.5));
    stone = mix(stone, vec3(0.62, 0.56, 0.5), close * (1.0 - edge(0.12, abs(y - 1.0) * storey - 0.04, w)) * (1.0 - pane)); // sill
  }
  vec3 light = vec3(0.28, 0.36, 0.6) + vec3(1.45, 0.86, 0.46) * key;
  // Darker towards the street, where the houses stand close.
  float deep = smoothstep(${STREET.toFixed(1)} - 4.0, ${STREET.toFixed(1)} + 30.0, p.y);
  // A pale cornice at the top and a base with shops at the street.
  stone = mix(stone, vec3(0.66, 0.58, 0.5), 1.0 - edge(0.9, down, w));
  vec3 wall = stone * light * (0.42 + 0.58 * deep);
  float shop = 1.0 - edge(${STREET.toFixed(1)} + 4.2, p.y, w);
  vec3 col = mix(wall, glass * (0.6 + 0.4 * deep), pane);
  return mix(col, vec3(1.3, 0.72, 0.32) * (0.35 + 0.65 * step(0.4, hash(vec2(floor(u / 4.0), floor(seed * 97.0))))), shop * 0.7);
}

vec3 raw(vec3 p, vec3 n, float w) {
  float u = abs(n.x) > 0.5 ? p.z : p.x;
  vec2 f = vec2(fract((u + 6.0) / 4.0), fract((p.y + 64.0) / 4.0)), pw = vec2(w / 4.0);
  float open = smoothstep(0.085 - pw.x, 0.085 + pw.x, 0.5 - abs(f.x - 0.5)) * smoothstep(0.04 - pw.y, 0.04 + pw.y, f.y) * (1.0 - smoothstep(0.895 - pw.y, 0.895 + pw.y, f.y));
  float key = max(0.0, dot(n, uSun)), h = hash(floor(vec2((u + 6.0) / 4.0, (p.y + 64.0) / 4.0)) + n.xz * 7.0);
  vec3 light = vec3(0.27, 0.35, 0.58) + vec3(1.5, 0.88, 0.48) * key;
  vec3 inside = h < 0.6 ? mix(vec3(0.12, 0.2, 0.3), vec3(0.62, 0.5, 0.46), f.y) : vec3(0.42, 0.2, 0.13) * light;
  return mix(vec3(0.42, 0.4, 0.37) * light, inside, open);
}

// Landmarks. 4 painted steel, 5 light (seed: colour, a top above zero blinks), 6 airship, 7 bird, 8 wheel (seed above 0.5: its lamps).
vec3 object(float kind, float seed, float top, vec3 n, vec3 p) {
  float key = max(0.0, dot(n, uSun));
  vec3 light = vec3(0.34, 0.42, 0.62) + vec3(1.7, 1.02, 0.56) * key;
  if (kind > 6.5 && kind < 7.5) return vec3(0.1, 0.09, 0.12);
  bool lamp = (kind > 4.5 && kind < 5.5) || (kind > 7.5 && seed > 0.5);
  if (lamp) {
    float k = floor(fract(seed) * 8.0 + 0.5);
    vec3 c = k < 1.0 ? vec3(0.02, 0.9, 1.15) : k < 2.0 ? vec3(1.6, 0.16, 0.14) : k < 3.0 ? vec3(1.7, 0.78, 0.14) : k < 4.0 ? vec3(0.6, 0.12, 1.4) : k < 5.0 ? vec3(1.6, 1.3, 0.8) : vec3(2.2, 0.12, 0.08);
    return c * (top > 0.0 ? 0.25 + 0.9 * smoothstep(0.55, 0.95, sin(uTime * 1.7 + top)) : 1.0);
  }
  vec3 paint = seed < 0.2 ? vec3(0.62, 0.16, 0.1) : seed < 0.4 ? vec3(0.72, 0.68, 0.6) : seed < 0.6 ? vec3(0.09, 0.3, 0.36) : seed < 0.8 ? vec3(0.85, 0.4, 0.12) : vec3(0.18, 0.2, 0.26);
  return paint * light;
}

void main() {
  vec3 toEye = vEye - vPos;
  float dist = length(toEye);
  vec3 view = toEye / dist, n = normalize(vNor);
  // Size of a pixel on the surface: every line below fades before it gets finer than that.
  float w = max(length(fwidth(vPos)) * 0.5, 0.004);
  vec3 col;
  if (vData.x < 0.5) {
    col = ground(vPos, w) * vec3(1.02, 1.0, 0.98);
  } else if (vData.x < 1.5) col = facade(vPos, n, vData.y, vData.z, view, w);
  else if (vData.x < 2.5) col = raw(vPos, n, w);
  else if (vData.x > 3.5) col = object(vData.x, vData.y, vData.z, n, vPos);
  else {
    // Roof: gravel, a pale parapet comes from the brighter rim of the noise, a few boxes of machines.
    vec2 c = floor(vPos.xz / 3.4), f = fract(vPos.xz / 3.4);
    float box = step(0.8, hash(c + vData.y)) * edge(0.16, 0.5 - abs(f.x - 0.5), w / 3.4) * edge(0.2, 0.5 - abs(f.y - 0.5), w / 3.4);
    vec3 roof = mix(vec3(0.34, 0.33, 0.36), vec3(0.58, 0.5, 0.44), fract(vData.y * 13.0)) * (0.85 + 0.3 * noise(vPos.xz * 0.8));
    if (fract(vData.y * 17.0) > 0.8) roof = vec3(0.24, 0.36, 0.18) * (0.7 + 0.6 * noise(vPos.xz * 0.9));
    col = mix(roof, vec3(0.72, 0.74, 0.75), box) * vec3(1.02, 0.88, 0.86);
  }
  col = pow(col, vec3(1.22)); // deeper shade and colour, before the air lies over it
  // Drifting cloud, a thin sheet at one height that the line of sight crosses.
  const float sheet = -17.0;
  if (vPos.y < sheet && vEye.y > sheet) {
    float k = (vEye.y - sheet) / (vEye.y - vPos.y);
    vec2 at = mix(vEye.xz, vPos.xz, k);
    vec2 q = at * 0.021 + vec2(0.012, 0.004) * uTime;
    float d = noise(q) * 0.55 + noise(q * 2.3 + 4.0) * 0.28 + noise(q * 5.1 + 9.0) * 0.17;
    float fade = smoothstep(0.0, 9.0, sheet - vPos.y) * smoothstep(0.0, 6.0, vEye.y - sheet);
    // Open right below the climber: the street has to be seen, the sheet closes farther out.
    float puff = 0.62 * smoothstep(0.62, 0.94, d) * fade * (0.45 + 0.55 * smoothstep(20.0, 130.0, distance(at, vEye.xz)));
    col = mix(col, mix(vec3(0.5, 0.52, 0.72), vec3(1.25, 0.86, 0.66), smoothstep(0.52, 0.82, d)), puff * 0.8);
  }
  // Haze: thicker near the ground, warm towards the sun.
  float haze = 1.0 - exp(-pow(dist / 430.0, 2.2));
  haze = max(haze, smoothstep(330.0, 420.0, dist));
  float warm = pow(max(0.0, dot(-view.xz, normalize(uSun.xz))), 2.0);
  vec3 air = mix(vec3(0.2, 0.3, 0.54), vec3(1.0, 0.55, 0.31), warm);
  air = mix(air, mix(vec3(0.36, 0.37, 0.54), vec3(0.98, 0.58, 0.38), warm), smoothstep(250.0, 420.0, dist)); // where the sky takes over
  // Mist lies in the streets, gold where the sun reaches it.
  haze = max(haze, 0.24 * smoothstep(${STREET.toFixed(1)} + 26.0, ${STREET.toFixed(1)}, vPos.y) * smoothstep(90.0, 300.0, dist));
  col = mix(col, air, haze);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class SkylineView {
  readonly mesh: Mesh;
  private readonly geometry = geometry();
  private readonly material: ShaderMaterial;

  /** `sunDir`: towards the sun, as the sky draws it. */
  constructor(sunDir: readonly [number, number, number]) {
    this.material = new ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, fog: false,
      uniforms: { uTime: LEVEL_TIME, uSun: { value: new Vector3(...sunDir).normalize() } },
    });
    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.name = 'skyline';
    this.mesh.renderOrder = SKY_ORDER - 1; // after everything in front of it
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
  }

  get triangles(): number {
    return this.geometry.index!.count / 3;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
