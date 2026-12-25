// Millimetres, +Y up, -Z forward. Profiles run from the bottom up. Each face has
// its own normal and shares indices internally, so bevels stay crisp at distance.
import {
  BufferGeometry, Color, Float32BufferAttribute, Int8BufferAttribute,
  MeshLambertMaterial, Uint8BufferAttribute, Uint16BufferAttribute, Vector3,
} from 'three';
import { KNEE, ANKLE } from './BotLegIK';
import { buildArmorAtlas, panelUV, CUFF, HELM, KNUCKLE, PISTON, PLAIN, PLATE, SHIELD, VENT } from './botSurface';

export type Point = [number, number, number];
export type Ring = Point[];
type Paint = number | number[];
export const RECESS = 0x10151c, JOINT = 0x1d242e, IRON = 0x343d49, STEEL = 0x46525f;
const EDGE = 0x758594, NICKEL = 0x596875;
const FELT = 0xc4122c, FUR = 0xf4f7ff; // Santa hat
// Negative entries are paint reflectances, resolved against the instance colour.
export const BASE_DARKEN = 0.55;
export const PAINT = -BASE_DARKEN, SHADE = -0.27, LIP = -0.92;

function oct(y: number, w: number, d: number, z = 0, cut = 0.38): Ring {
  const x = w * (1 - cut), t = d * (1 - cut);
  return [[-x, y, z - d], [x, y, z - d], [w, y, z - t], [w, y, z + t], [x, y, z + d], [-x, y, z + d], [-w, y, z + t], [-w, y, z - t]];
}
function hex(y: number, w: number, d: number, z = 0): Ring {
  const x = w * 0.56;
  return [[-x, y, z - d], [x, y, z - d], [w, y, z], [x, y, z + d], [-x, y, z + d], [-w, y, z]];
}

export class Shell {
  joint = 0; // 0 rigid, 1 shin, 2 boot
  private positions: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private finishes: number[] = [];
  private uv: number[] = [];
  private indices: number[] = [];

  face(points: Ring, paint: number, ao = 1, tile = PLAIN): void {
    const a = new Vector3(...points[0]), b = new Vector3(...points[1]), c = new Vector3(...points[2]);
    const n = b.sub(a).cross(c.sub(a)).normalize();
    const rgb = paint < 0 ? new Color(-paint, -paint, -paint) : new Color(paint);
    const gloss = paint === RECESS || paint === JOINT || paint === FELT || paint === FUR ? 0 : paint < 0 ? 0.38 : 1;
    // Project pentagonal shields onto their dominant plane. Strips already
    // have a local UV frame along the lower and upper edges.
    const project = points.length === 5 && tile !== PLAIN;
    const axis = Math.abs(n.x) > Math.abs(n.z) ? 2 : 0;
    let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
    if (project) {
      for (const p of points) {
        left = Math.min(left, p[axis]);
        right = Math.max(right, p[axis]);
        bottom = Math.min(bottom, p[1]);
        top = Math.max(top, p[1]);
      }
    }
    const base = this.positions.length / 3;
    for (let i = 0; i < points.length; i++) {
      const [x, y, z] = points[i];
      this.positions.push(x / 1000, y / 1000, z / 1000);
      if (project) {
        panelUV(this.uv, tile, (points[i][axis] - left) / (right - left), (y - bottom) / (top - bottom));
      } else {
        panelUV(this.uv, tile, i > 1 ? 1 : 0, i === 1 || i === 2 ? 1 : 0);
      }
      this.normals.push(Math.round(n.x * 127), Math.round(n.y * 127), Math.round(n.z * 127));
      const k = (i === 0 || i === 3 ? ao : 1) * 255;
      this.colors.push(Math.round(rgb.r * k), Math.round(rgb.g * k), Math.round(rgb.b * k));
      this.finishes.push(paint < 0 ? 255 : 0, Math.round(255 * gloss), this.joint);
      if (i > 1) this.indices.push(base, base + i - 1, base + i);
    }
  }

  // A zero in a face list skips a covered side. No caps at internal seams.
  band(lo: Ring, hi: Ring, paint: Paint, ao = 0.72, tiles: number[] = []): void {
    for (let i = 0; i < lo.length; i++) {
      const j = (i + 1) % lo.length;
      const col = typeof paint === 'number' ? paint : paint[i];
      if (col) this.face([lo[i], hi[i], hi[j], lo[j]], col, ao, tiles[i]);
    }
  }

  cap(r: Ring, col: number): void { this.face([...r].reverse(), col); }

  // Inset or raised panel with a faceted rim. The outline winds towards the viewer.
  panel(outline: Ring, inset: number, depth: number, rim: Paint, fill: number, tile = PLAIN): void {
    const x = outline.reduce((s, p) => s + p[0], 0) / outline.length;
    const y = outline.reduce((s, p) => s + p[1], 0) / outline.length;
    const inner: Ring = outline.map(([u, v, z]) => [x + (u - x) * inset, y + (v - y) * inset, z + depth]);
    this.band(inner, outline, rim);
    this.face(inner, fill, 1, tile);
  }

  finish(unlit = false): BufferGeometry {
    const g = new BufferGeometry();
    g.setIndex(this.indices);
    g.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    g.setAttribute('color', new Uint8BufferAttribute(this.colors, 3, true));
    if (!unlit) {
      g.setAttribute('uv', new Uint16BufferAttribute(this.uv, 2, true));
      g.setAttribute('normal', new Int8BufferAttribute(this.normals, 3, true));
      g.setAttribute('finish', new Uint8BufferAttribute(this.finishes, 3, true));
    }
    return g;
  }
}

function torso(): BufferGeometry {
  const s = new Shell();
  const hip = oct(-38, 141, 94, 15), belt = oct(72, 185, 120, 14), top = oct(99, 160, 103, 12);
  s.face(hip, JOINT);
  s.band(hip, belt, [STEEL, IRON, STEEL, IRON, IRON, IRON, STEEL, IRON], 0.66, [SHIELD, 0, PLATE, 0, PLATE, 0, PLATE]);
  s.band(belt, top, STEEL);
  s.cap(top, JOINT);
  const waist = hex(94, 147, 103), ribs = hex(213, 156, 111, -4);
  s.band(waist, ribs, IRON, 0.64, [PISTON, PISTON, PISTON, PISTON, PISTON, PISTON]);
  const base = oct(189, 149, 109, -7), chest = oct(484, 236, 148, -23), collar = oct(594, 211, 118, -39);
  s.band(base, chest, [IRON, STEEL, IRON, JOINT, IRON, JOINT, IRON, STEEL], 0.42, [VENT, PLATE, PISTON, PLAIN, PLAIN, PLAIN, PISTON, PLATE]);
  s.band(chest, collar, [IRON, STEEL, STEEL, STEEL, IRON, STEEL, STEEL, STEEL], 0.6, [HELM]);
  s.cap(collar, IRON);
  s.band(hex(590, 100, 95, -58), hex(677, 83, 77, -66), JOINT);

  for (const side of [-1, 1]) {
    const plate: Ring = [[11, 553, -167], [141, 578, -144], [209, 506, -126], [155, 423, -148], [52, 365, -175]];
    for (const p of plate) p[0] *= side;
    if (side < 0) plate.reverse();
    s.panel(plate, 0.79, -42, STEEL, PAINT, CUFF);
  }
  s.panel([[-73, 481, -201], [73, 481, -201], [36, 353, -173], [-36, 353, -173]], 0.78, -16, STEEL, RECESS);
  s.face([[-42, 449, -216], [42, 449, -216], [14, 389, -203], [-14, 389, -203]], LIP);

  // Rear radiator with twin coloured shrouds and inset cooling slots.
  const pack = oct(231, 122, 66, 106), fin = oct(528, 174, 88, 124), lid = oct(605, 127, 59, 86);
  s.face(pack, JOINT);
  s.band(pack, fin, [0, 0, STEEL, PAINT, IRON, PAINT, STEEL, 0], 0.68, [0, 0, VENT, PLATE, 0, PLATE, VENT]);
  s.band(fin, lid, [0, IRON, IRON, STEEL, STEEL, STEEL, IRON, IRON]);
  s.cap(lid, STEEL);
  for (let i = 0; i < 4; i++) {
    const y = 316 + i * 46, w = 67 + i*4;
    const z = 172 + (y - 231) * 40/297 + 3; // clear the sloped back plate
    s.face([[-w, y, z], [w, y, z], [w + 7, y + 20, z + 6], [-w - 7, y + 20, z + 6]], i === 3 ? LIP : NICKEL);
  }
  return s.finish();
}

/** Christmas mode: fur brim around the dome, felt cone that folds over backwards, pompom hanging behind the head. */
function santaHat(s: Shell): void {
  const rim = oct(158, 136, 152, -8), fur = oct(180, 147, 160, -6), top = oct(212, 128, 136, -2);
  s.band(rim, fur, FUR, 0.8);
  s.band(fur, top, FUR, 1);
  const base = oct(206, 122, 128), mid = oct(318, 88, 92, 22), fold = oct(392, 48, 58, 78);
  s.band(base, mid, FELT, 0.7);
  s.band(mid, fold, FELT, 1);
  // beyond the fold the rings stand upright: the tip points backwards and down
  const tip: Ring = oct(0, 20, 20).map(([x, , z]) => [x, 338 - z, 196 - z * 0.3]);
  s.band(fold, tip, FELT, 1);
  const lo = hex(284, 26, 26, 208), a = hex(302, 47, 47, 208), b = hex(342, 47, 47, 208), hi = hex(360, 26, 26, 208);
  s.cap([...lo].reverse(), FUR);
  s.band(lo, a, FUR, 0.8);
  s.band(a, b, FUR, 1);
  s.band(b, hi, FUR, 1);
  s.cap(hi, FUR);
}

function head(santa: boolean): BufferGeometry {
  const s = new Shell();
  const chin = oct(-17, 82, 103, -46, 0.55), jaw = oct(61, 117, 131, -14, 0.51);
  const brow = oct(133, 133, 158, -15, 0.50);
  for (const i of [0, 1]) brow[i][1] -= 29;
  const dome = oct(186, 119, 124, -1, 0.48), crown = oct(226, 75, 82, 11);
  s.face(chin, IRON);
  s.band(chin, jaw, [IRON, STEEL, IRON, JOINT, JOINT, JOINT, IRON, STEEL]);
  const slot = oct(115, 119, 132, -12, 0.50);
  for (const i of [0, 1]) slot[i][1] -= 25;
  s.band(jaw, slot, RECESS);
  s.band(slot, brow, JOINT);
  s.band(brow, dome, [IRON, STEEL, IRON, STEEL, IRON, STEEL, IRON, STEEL], 0.74, [HELM, PLATE, PLAIN, PLAIN, VENT, PLAIN, PLAIN, PLATE]);
  s.band(dome, crown, [STEEL, EDGE, STEEL, IRON, STEEL, IRON, STEEL, EDGE]);
  s.cap(crown, STEEL);
  s.panel([[-66, 59, -148], [66, 59, -148], [34, -18, -150], [-34, -18, -150]], 0.73, -26, IRON, STEEL);
  for (const side of [-1, 1]) {
    const cheek: Ring = [[64, 10, -97], [87, 78, -98], [111, 141, -44], [110, 119, 74], [83, 29, 69]];
    const outer: Ring = [[135, 22, -81], [135, 74, -83], [135, 127, -37], [135, 105, 58], [135, 47, 51]];
    for (const r of [cheek, outer]) {
      for (const p of r) p[0] *= side;
      if (side < 0) r.reverse();
    }
    s.band(outer, cheek, IRON);
    s.face(outer, PAINT, 1, VENT);
  }
  if (santa) santaHat(s);
  return s.finish();
}

function visor(): BufferGeometry {
  const s = new Shell();
  // One continuous optical slit, swept upwards at the temples.
  for (const side of [-1, 1]) {
    const mid: Ring = [[0, 87, -164], [side * 61, 98, -157], [side * 61, 71, -155], [0, 62, -161]];
    const end: Ring = [mid[1], [side * 99, 111, -112], [side * 96, 90, -114], mid[2]];
    if (side < 0) {
      mid.reverse();
      end.reverse();
    }
    s.face(mid, 0xffffff);
    s.face(end, 0xc3deff);
  }
  return s.finish(true);
}

// Both arms share the same bent profile. The local -Z axis runs from shoulder
// to palm, so the two grip transforms can be baked once per weapon.
export const ARM_REACH = 0.5;
function arm(): BufferGeometry {
  const s = new Shell();
  const cuff = oct(-84, 111, 113), bell = oct(54, 99, 116), shoulder = oct(111, 65, 84);
  s.face(cuff, JOINT);
  s.band(cuff, bell, [PAINT, SHADE, PAINT, SHADE, PAINT, SHADE, PAINT, SHADE], 0.7, [SHIELD, PLAIN, SHIELD, PLAIN, SHIELD, PLAIN, SHIELD]);
  s.band(bell, shoulder, [LIP, STEEL, IRON, STEEL, LIP, STEEL, IRON, STEEL]);
  s.cap(shoulder, STEEL);
  const elbow = hex(-250, 72, 76, -135), joint = hex(-154, 81, 83, -120);
  s.face(elbow, JOINT);
  s.band(elbow, joint, JOINT, 0.65, [PLAIN, PISTON, PISTON, PLAIN, PISTON, PISTON]);
  s.band(joint, hex(-42, 82, 91, -35), [IRON, STEEL, IRON, STEEL, IRON, STEEL]);

  // Tilt each wrist section perpendicular to the rising forearm.
  const wrist = (d: number, y: number, w: number, h: number): Ring =>
    hex(0, w, h).map(([x,, v]) => [x, y + v * 0.88, -d + v * 0.47]);
  const start = wrist(147, -184, 72, 72), guard = wrist(210, -156, 88, 85);
  const end = wrist(397, -47, 61, 62), glove = wrist(484, -9, 45, 41);
  s.face(start, JOINT);
  s.band(start, guard, [IRON, SHADE, SHADE, IRON, SHADE, SHADE]);
  s.band(guard, end, [IRON, STEEL, IRON, STEEL, IRON, STEEL], 0.7, [PLATE, CUFF, PLATE, VENT, PLATE, CUFF]);
  s.band(end, glove, JOINT, 0.7, [PISTON, PISTON, PISTON, PISTON, PISTON, PISTON]);
  const fist = hex(-59, 58, 56, -488), fingers = hex(58, 51, 59, -505);
  s.face(fist, JOINT);
  s.band(fist, fingers, [IRON, IRON, STEEL, JOINT, STEEL, IRON], 0.8, [KNUCKLE, KNUCKLE, PLATE, PLAIN, PLATE, KNUCKLE]);
  s.cap(fingers, IRON);
  return s.finish();
}

function lowerLeg(s: Shell): void {
  s.joint = 1;
  const ankle = hex(-766, 73, 71, 7), shin = hex(-515, 105, 110, -47);
  const rim = hex(-471, 81, 91, -54);
  s.band(ankle, shin, [STEEL, IRON, STEEL, IRON, STEEL, IRON], 0.55, [PLATE, PLAIN, PLATE, VENT, PLATE]);
  s.band(shin, rim, [EDGE, PAINT, PAINT, PAINT, PAINT, PAINT]);
  s.cap(rim, JOINT);
  s.panel([[-77, -394, -146], [0, -359, -168], [77, -394, -146], [51, -515, -153], [-51, -515, -153]], 0.78, -30, STEEL, PAINT, HELM);

  s.joint = 2;
  const sole = hex(-875, 100, 163, -54), tread = hex(-832, 99, 166, -54);
  const toe = hex(-787, 94, 151, -54), boot = hex(-728, 74, 89, 0);
  s.face(sole, RECESS);
  s.band(sole, tread, JOINT);
  s.band(tread, toe, [IRON, JOINT, IRON, STEEL, IRON, JOINT]);
  s.band(toe, boot, [STEEL, IRON, IRON, IRON, IRON, IRON], 0.7, [PLATE]);
  s.cap(boot, JOINT);
}

function leg(): BufferGeometry {
  const s = new Shell();
  const knee = oct(-482, 74, 82, -66), socket = oct(-352, 84, 91, -71);
  s.band(knee, socket, [JOINT, IRON, JOINT, IRON, JOINT, IRON, JOINT, IRON], 0.62, [0, 0, PISTON, 0, PISTON, 0, PISTON]);
  const thigh = oct(-321, 94, 108, -67), upper = oct(-75, 112, 126, -12), hip = oct(15, 86, 95, 5);
  s.band(socket, thigh, [PAINT, STEEL, IRON, STEEL, PAINT, STEEL, IRON, STEEL]);
  s.band(thigh, upper, [STEEL, SHADE, SHADE, IRON, STEEL, IRON, SHADE, SHADE], 0.6, [PLATE, 0, CUFF, 0, VENT, 0, CUFF]);
  s.band(upper, hip, [IRON, JOINT, SHADE, IRON, SHADE, IRON, SHADE, JOINT], 0.75, [PISTON, 0, 0, 0, PLATE]);
  s.cap(hip, JOINT);
  lowerLeg(s);
  return s.finish();
}

type BotParts = [torso: BufferGeometry, head: BufferGeometry, visor: BufferGeometry, arm: BufferGeometry, leg: BufferGeometry];

/** `santa`: the head wears the Christmas mode's hat (same mesh, no extra draw call). */
export function buildBotParts(santa = false): BotParts {
  return [torso(), head(santa), visor(), arm(), leg()];
}

/** Only at setup / in diagnostics. Counts exactly the buffers submitted for one bot. */
export function botPartTriangles(santa = false): number {
  const parts = buildBotParts(santa);
  let total = 0;
  parts.forEach((g, i) => {
    total += (g.index?.count ?? g.getAttribute('position').count) / 3 * (i >= 3 ? 2 : 1);
    g.dispose();
  });
  return total;
}

// No extra pass. Resolve the paint mask, a subtle grazing highlight on exposed
// metal and the per-instance flash / collapse factors in the vertex stage.
export function armorMaterial(): MeshLambertMaterial {
  const m = new MeshLambertMaterial({ vertexColors: true, map: buildArmorAtlas() });
  m.customProgramCacheKey = () => 'bot-armor';
  m.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>',
      'diffuseColor.rgb *= 2.0 * texture2D(map, vMapUv).r;');
    shader.vertexShader = `
      attribute vec3 finish;
      attribute vec2 response;
      attribute vec4 kneeRotation;
      attribute vec4 ankleRotation;
      vec3 turn(vec4 q, vec3 v) {
        return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
      }
    ` + shader.vertexShader
      .replace('#include <beginnormal_vertex>', `
        #include <beginnormal_vertex>
        vec3 articulated = position;
        if (finish.z > 0.0) {
          const vec3 knee = vec3(0.0, ${KNEE.y}, ${KNEE.z});
          const vec3 ankle = vec3(0.0, ${ANKLE.y}, 0.0);
          if (finish.z > 1.5 / 255.0) {
            articulated = ankle + turn(ankleRotation, articulated - ankle);
            objectNormal = turn(ankleRotation, objectNormal);
          }
          articulated = knee + turn(kneeRotation, articulated - knee);
          objectNormal = turn(kneeRotation, objectNormal);
        }
      `)
      .replace('#include <begin_vertex>', 'vec3 transformed = articulated;')
      .replace('#include <color_vertex>', '')
      .replace('#include <project_vertex>', `
        #include <project_vertex>
        vec3 base = color * mix(vec3(1.0), instanceColor, finish.x);
        float edge = 1.0 - clamp(dot(normalize(transformedNormal), normalize(-mvPosition.xyz)), 0.0, 1.0);
        base *= mix(0.82, 1.15, finish.x);
        base += vec3(0.14, 0.18, 0.23) * edge * edge * finish.y;
        vColor = vec4(base * response.y + vec3(response.x * 0.08), 1.0);
      `);
  };
  return m;
}
