// Shapes of the Core and its anchors (docs/campaign), from the same plates and paints as the robots: it built them. Millimetres in the
// frame of the ball, -Z is where its eye looks.
import { BufferAttribute, BufferGeometry, IcosahedronGeometry, Vector3 } from 'three';
import { ANCHOR_RADIUS, CORE_RADIUS } from '../config/campaign';
import { IRON, JOINT, PAINT, RECESS, Shell, STEEL, type Point, type Ring } from './botArmor';
import { PLATE, SHIELD, VENT } from './botSurface';

/** Petals of one half of the shell. */
export const PETALS = 6;
const R = CORE_RADIUS * 1000, THICK = 150;
/** Angles from the eye axis: rim of the iris, two folds, the equator. */
const ROWS = [23, 45, 68, 86] as const;
const DEG = Math.PI / 180;

/** Point of a petal: `t` from the axis, `a` around it, 0 = up. */
function at(r: number, t: number, a: number): Point {
  const s = Math.sin(t * DEG) * r;
  return [s * Math.sin(a * DEG), s * Math.cos(a * DEG), -Math.cos(t * DEG) * r];
}

function flip(p: Ring): Ring {
  return [...p].reverse();
}

/** One petal of the shell, pointing up; its hinge is at the equator. */
export function petalGeometry(): BufferGeometry {
  const s = new Shell(), half = 180 / PETALS - 1.6, mid = 11;
  for (let j = 0; j < ROWS.length - 1; j++) {
    const a = ROWS[j]!, b = ROWS[j + 1]!, rise = j === 1 ? 60 : 0, ra = R + (j === 1 ? 60 : j === 2 ? 60 : 0), rb = R + rise;
    // Outside: two flanks of steel and a painted keel.
    for (const side of [-1, 1]) {
      const q: Ring = [at(ra - 40, a, side * half), at(rb - 40, b, side * half), at(rb, b, side * mid), at(ra, a, side * mid)];
      s.face(side < 0 ? flip(q) : q, j === 1 ? STEEL : IRON, 0.8, j === 2 ? VENT : PLATE);
      const edge: Ring = [at(R - THICK, a, side * half), at(R - THICK, b, side * half), at(rb - 40, b, side * half), at(ra - 40, a, side * half)];
      s.face(side < 0 ? flip(edge) : edge, JOINT);
    }
    s.face([at(ra, a, mid), at(rb, b, mid), at(rb, b, -mid), at(ra, a, -mid)], j === 0 ? STEEL : PAINT, 0.85, SHIELD);
    s.face([at(R - THICK, a, -half), at(R - THICK, b, -half), at(R - THICK, b, half), at(R - THICK, a, half)], RECESS);
  }
  const a = ROWS[0], b = ROWS[ROWS.length - 1]!;
  s.face([at(R - THICK, a, half), at(R - 40, a, half), at(R, a, mid), at(R, a, -mid), at(R - 40, a, -half), at(R - THICK, a, -half)], PAINT);
  s.face([at(R - THICK, b, -half), at(R - 40, b, -half), at(R, b, -mid), at(R, b, mid), at(R - 40, b, half), at(R - THICK, b, half)], JOINT);
  return s.finish();
}

/** Toothed ring around the eye axis, inner radius 1.3 m. */
export function ringGeometry(): BufferGeometry {
  const s = new Shell(), n = 18, inner = R + 60, w = 70;
  for (let i = 0; i < n; i++) {
    const tooth = i % 3 === 0, a = (i * 360) / n, b = ((i + 1) * 360) / n, outer = inner + (tooth ? 170 : 75);
    const p = (r: number, d: number, z: number): Point => [r * Math.sin(d * DEG), r * Math.cos(d * DEG), z];
    const x0 = p(inner, a, -w), x1 = p(inner, b, -w), x2 = p(inner, b, w), x3 = p(inner, a, w);
    const y0 = p(outer, a, -w), y1 = p(outer, b, -w), y2 = p(outer, b, w), y3 = p(outer, a, w);
    s.face([y0, y3, y2, y1], tooth ? PAINT : STEEL, 1, PLATE);
    s.face([x0, x1, x2, x3], JOINT);
    s.face([x0, y0, y1, x1], tooth ? STEEL : IRON);
    s.face([x2, y2, y3, x3], tooth ? STEEL : IRON);
    if (tooth) {
      s.face([x0, x3, y3, y0], IRON);
      s.face([x1, y1, y2, x2], IRON);
    }
  }
  return s.finish();
}

/** Cage of an anchor: four claws that hold its light between two spikes. */
export function anchorGeometry(): BufferGeometry {
  const s = new Shell(), r = ANCHOR_RADIUS * 1000;
  const claw: readonly (readonly [number, number])[] = [[0.24, 1.18], [0.86, 0.72], [1.06, 0], [0.86, -0.72], [0.24, -1.18]];
  for (let k = 0; k < 4; k++) {
    const c = Math.cos((k * Math.PI) / 2), n = Math.sin((k * Math.PI) / 2);
    const p = (x: number, y: number, z: number): Point => [(x * c - z * n) * r, y * r, (x * n + z * c) * r];
    for (let j = 0; j < claw.length - 1; j++) {
      const [ax, ay] = claw[j]!, [bx, by] = claw[j + 1]!, wa = j === 0 ? 0.1 : 0.19, wb = j === claw.length - 2 ? 0.1 : 0.19, d = 0.16;
      s.face([p(ax, ay, wa), p(ax, ay, -wa), p(bx, by, -wb), p(bx, by, wb)], j === 0 || j === 3 ? STEEL : PAINT, 1, PLATE);
      s.face([p(ax - d, ay, -wa), p(ax - d, ay, wa), p(bx - d, by, wb), p(bx - d, by, -wb)], RECESS);
      s.face([p(ax, ay, -wa), p(ax - d, ay, -wa), p(bx - d, by, -wb), p(bx, by, -wb)], IRON);
      s.face([p(ax - d, ay, wa), p(ax, ay, wa), p(bx, by, wb), p(bx - d, by, wb)], IRON);
    }
  }
  for (const up of [1, -1]) {
    const y = up * 1.08 * r, tip: Point = [0, up * 1.72 * r, 0], w = 0.3 * r, q: Ring = [[w, y, 0], [0, y, w], [-w, y, 0], [0, y, -w]];
    for (let i = 0; i < 4; i++) {
      const a = q[i]!, b = q[(i + 1) % 4]!;
      s.face(up > 0 ? [b, a, tip] : [a, b, tip], i % 2 ? STEEL : PAINT);
    }
    s.face(up > 0 ? q : flip(q), JOINT);
  }
  return s.finish();
}

/** Ball of light with darker cells, radius 1. Lit by itself: the attributes of a robot's visor. */
export function lightGeometry(): BufferGeometry {
  const ico = new IcosahedronGeometry(1, 2), pos = ico.getAttribute('position'), color = new Uint8Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const f = Math.floor(i / 3), cell = ((f * 73 + 19) % 97) / 97, v = Math.round(255 * (0.45 + 0.55 * cell * cell));
    color.fill(v, i * 3, i * 3 + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', pos.clone());
  g.setAttribute('color', new BufferAttribute(color, 3, true));
  ico.dispose();
  return g;
}

/** The shield: a net of glowing triangles, bright on its lines and clear between them. Radius 1. */
export function shieldGeometry(): BufferGeometry {
  const ico = new IcosahedronGeometry(1, 2), src = ico.getAttribute('position'), faces = src.count / 3, position: number[] = [], color: number[] = [], index: number[] = [];
  const p = [new Vector3(), new Vector3(), new Vector3()], mid = new Vector3(), q = new Vector3();
  for (let f = 0; f < faces; f++) {
    mid.set(0, 0, 0);
    for (let k = 0; k < 3; k++) mid.addScaledVector(p[k]!.fromBufferAttribute(src, f * 3 + k), 1 / 3);
    const base = position.length / 3;
    for (let k = 0; k < 3; k++) {
      position.push(...p[k]!.toArray(), ...q.copy(p[k]!).lerp(mid, 0.3).toArray());
      color.push(1, 1, 1, 0.85, 1, 1, 1, 0);
    }
    for (let k = 0; k < 3; k++) {
      const a = base + k * 2, b = base + ((k + 1) % 3) * 2;
      index.push(a, b, b + 1, a, b + 1, a + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(color), 4));
  g.setIndex(index);
  ico.dispose();
  return g;
}
