// The city under HIGHLINE (docs/highline): streets with traffic, a river, some thousand walls with windows, and thin cloud between them
// and the climber. One mesh, one draw call, no textures: everything is painted by the fragment shader from the world position.
import { BufferAttribute, BufferGeometry, Mesh, ShaderMaterial, Vector3 } from 'three';
import { CORE, ROOFS, SEAM, STREET, TERRACE } from '../../maps/highline';
import { SKY_ORDER } from '../Sky';
import { LEVEL_TIME } from '../materials';

/** Street grid: middle of a street in x and z, distance to the next one. Chosen so that no street runs through the course. */
export const GRID = { x: -16, z: -22, dx: 44, dz: 64, road: 5, walk: 2.5 } as const;
const RIVER_ROW = 2; // the blocks between z = 42 + 64 and 42 + 128
const REACH_X = 8, REACH_Z = 6;

/** Kind of a wall: 0 ground, 1 windows, 2 raw storeys of the tower itself, 3 plain. */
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
  const face = (p: readonly (readonly [number, number, number])[], n: readonly [number, number, number], kind: number, seed: number, top: number): void => {
    const b = pos.length / 3;
    for (const v of p) { pos.push(...v); nor.push(...n); data.push(kind, seed, top); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  const R = 430;
  face([[-R, STREET, -R], [-R, STREET, R], [R, STREET, R], [R, STREET, -R]], [0, 1, 0], 0, 0, STREET);
  for (const t of cityBlocks()) {
    const { x0, x1, z0, z1, y0, y1, kind, seed } = t;
    face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], kind, seed, y1);
    face([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], kind, seed, y1);
    face([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], kind, seed, y1);
    face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], kind, seed, y1);
    if (y1 < -SEAM - 0.01) face([[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], [0, 1, 0], 3, seed, y1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('aData', new BufferAttribute(new Float32Array(data), 3));
  g.setIndex(idx);
  return g;
}

const VERT = /* glsl */ `
attribute vec3 aData;
varying vec3 vPos;
varying vec3 vNor;
varying vec3 vData;
varying vec3 vEye;
void main() {
  vPos = position;
  vNor = normal;
  vData = aData;
  vEye = (inverse(viewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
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
  return mix(col, paint, body);
}

vec3 ground(vec3 p, float w) {
  vec2 g = vec2(p.x - (${GRID.x.toFixed(1)}), p.z - (${GRID.z.toFixed(1)}));
  vec2 size = vec2(${GRID.dx.toFixed(1)}, ${GRID.dz.toFixed(1)}), cell = floor(g / size + 0.5), q = g - cell * size; // q: distance to the next crossing
  vec2 a = abs(q);
  float road = ${GRID.road.toFixed(1)};
  vec2 lot = floor(g / size);
  if (lot.y == ${RIVER_ROW.toFixed(1)} && a.x > road + 1.0) {
    float bank = min(fract(g.y / size.y), 1.0 - fract(g.y / size.y)) * size.y;
    vec3 water = mix(vec3(0.1, 0.24, 0.3), vec3(0.2, 0.38, 0.44), noise(p.xz * vec2(0.05, 0.16) + 0.05 * uTime));
    water += vec3(0.9, 0.72, 0.5) * smoothstep(0.7, 0.95, noise(p.xz * vec2(0.3, 1.1) + vec2(0.3, 0.1) * uTime)) * 0.4;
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
  return col;
}

vec3 facade(vec3 p, vec3 n, float raw, float top, vec3 view, float w) {
  float seed = floor(raw * 1024.0 + 0.5) / 1024.0; // interpolated it is not quite the same everywhere, and a hash would show that
  float u = abs(n.x) > 0.5 ? p.z : p.x, down = top - p.y;
  float style = fract(seed * 7.3), storey = 3.2 + 0.6 * fract(seed * 3.1), wide = style < 0.35 ? 2.4 : style < 0.7 ? 4.6 : 1.5;
  vec3 stone = mix(vec3(0.54, 0.43, 0.32), vec3(0.3, 0.35, 0.42), fract(seed * 5.7));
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
  vec3 glass = mix(vec3(0.05, 0.08, 0.11), vec3(0.55, 0.66, 0.74), 0.18 + 0.55 * flat_ * flat_ + 0.2 * each);
  glass += vec3(1.0, 0.62, 0.3) * step(0.93, each) * 0.35;
  float key = max(0.0, dot(n, uSun));
  vec3 light = vec3(0.42, 0.5, 0.62) + vec3(1.25, 1.02, 0.74) * key;
  // Darker towards the street, where the houses stand close.
  float deep = smoothstep(${STREET.toFixed(1)} - 4.0, ${STREET.toFixed(1)} + 30.0, p.y);
  return mix(stone * light, glass * (0.7 + 0.5 * key), pane) * (0.5 + 0.5 * deep);
}

vec3 raw(vec3 p, vec3 n, float w) {
  float u = abs(n.x) > 0.5 ? p.z : p.x;
  vec2 f = vec2(fract((u + 6.0) / 4.0), fract((p.y + 64.0) / 4.0)), pw = vec2(w / 4.0);
  float open = smoothstep(0.085 - pw.x, 0.085 + pw.x, 0.5 - abs(f.x - 0.5)) * smoothstep(0.04 - pw.y, 0.04 + pw.y, f.y) * (1.0 - smoothstep(0.895 - pw.y, 0.895 + pw.y, f.y));
  float key = max(0.0, dot(n, uSun)), h = hash(floor(vec2((u + 6.0) / 4.0, (p.y + 64.0) / 4.0)) + n.xz * 7.0);
  vec3 light = vec3(0.42, 0.5, 0.62) + vec3(1.25, 1.02, 0.74) * key;
  vec3 inside = h < 0.6 ? mix(vec3(0.16, 0.24, 0.31), vec3(0.4, 0.52, 0.6), f.y) : vec3(0.42, 0.2, 0.13) * light;
  return mix(vec3(0.42, 0.4, 0.37) * light, inside, open);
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
  else {
    // Roof: gravel, a pale parapet comes from the brighter rim of the noise, a few boxes of machines.
    vec2 c = floor(vPos.xz / 3.4), f = fract(vPos.xz / 3.4);
    float box = step(0.8, hash(c + vData.y)) * edge(0.16, 0.5 - abs(f.x - 0.5), w / 3.4) * edge(0.2, 0.5 - abs(f.y - 0.5), w / 3.4);
    vec3 roof = mix(vec3(0.4, 0.38, 0.36), vec3(0.6, 0.57, 0.52), fract(vData.y * 13.0)) * (0.85 + 0.3 * noise(vPos.xz * 0.8));
    if (fract(vData.y * 17.0) > 0.8) roof = vec3(0.24, 0.36, 0.18) * (0.7 + 0.6 * noise(vPos.xz * 0.9));
    col = mix(roof, vec3(0.72, 0.74, 0.75), box) * 1.12;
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
    float puff = smoothstep(0.56, 0.82, d) * fade * (0.45 + 0.55 * smoothstep(20.0, 130.0, distance(at, vEye.xz)));
    col = mix(col, mix(vec3(0.78, 0.84, 0.9), vec3(1.06, 1.0, 0.92), smoothstep(0.52, 0.8, d)), puff * 0.8);
  }
  // Haze: thicker near the ground, warm towards the sun.
  float haze = 1.0 - exp(-pow(dist / 390.0, 1.8));
  haze = max(haze, smoothstep(330.0, 420.0, dist));
  float warm = pow(max(0.0, dot(-view.xz, normalize(uSun.xz))), 2.0);
  vec3 air = mix(vec3(0.42, 0.57, 0.74), vec3(0.88, 0.75, 0.58), warm);
  air = mix(air, vec3(0.74, 0.76, 0.75), smoothstep(250.0, 420.0, dist)); // where the sky takes over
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
