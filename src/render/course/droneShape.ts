// Shapes of the drones on HIGHLINE (docs/highline), from the plates and paints of the robots. Millimetres in the frame of the drone,
// -Z is where its eye looks; about a metre from rotor to rotor, so what one sees is what one hits.
import type { BufferGeometry } from 'three';
import { IRON, JOINT, LIP, PAINT, RECESS, SHADE, Shell, STEEL, type Point, type Ring } from '../botArmor';
import { PLATE, SHIELD, VENT } from '../botSurface';

/** Middles of the four rotors (m). */
export const ROTORS: readonly (readonly [number, number, number])[] = [[-0.4, 0.13, -0.27], [0.4, 0.13, -0.27], [-0.4, 0.13, 0.33], [0.4, 0.13, 0.33]];
export const ROTOR_RADIUS = 0.19;
/** Where the eye sits and the salvo leaves (m). */
export const EYE_Z = -0.37;

/** Eight-sided slice of the hull: half width, front and back end. */
function slice(y: number, w: number, front: number, back: number): Ring {
  const c = w * 0.46;
  return [[-c, y, front], [c, y, front], [w, y, front + 110], [w, y, back - 90], [c, y, back], [-c, y, back], [-w, y, back - 90], [-w, y, front + 110]];
}

function box(s: Shell, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, paint: number): void {
  const lo: Ring = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], hi: Ring = lo.map(([x, , z]) => [x, y1, z] as Point);
  s.band(lo, hi, paint);
  s.cap(hi, paint);
  s.face(lo, JOINT);
}

export function hullGeometry(): BufferGeometry {
  const s = new Shell(), a = slice(-150, 90, -190, 170), b = slice(-40, 215, -330, 330), c = slice(50, 215, -330, 330), d = slice(165, 110, -150, 200);
  s.face(a, JOINT);
  s.band(a, b, [IRON, STEEL, IRON, STEEL, IRON, STEEL, IRON, STEEL], 0.6, [VENT, PLATE, PLATE, PLATE, VENT, PLATE, PLATE, PLATE]);
  s.band(b, c, [RECESS, STEEL, PAINT, STEEL, IRON, STEEL, PAINT, STEEL], 0.85, [0, 0, SHIELD, 0, VENT, 0, SHIELD]);
  s.band(c, d, [STEEL, PAINT, STEEL, PAINT, STEEL, PAINT, STEEL, PAINT], 0.9, [PLATE, PLATE, PLATE, PLATE, PLATE, PLATE, PLATE, PLATE]);
  s.cap(d, IRON);
  // brow above the eye, barrel below it, aerial at the back
  box(s, -120, 120, 48, 74, -372, -250, PAINT);
  box(s, -34, 34, -150, -92, -420, -60, IRON);
  box(s, -46, 46, -160, -82, -440, -410, STEEL);
  box(s, -9, 9, 150, 330, 150, 176, STEEL);
  for (const [x, y, z] of ROTORS) {
    const cx = x * 1000, cy = y * 1000, cz = z * 1000, side = Math.sign(cx), n = 10, r = ROTOR_RADIUS * 1000 + 14, R = r + 26;
    // arm from the hull to the hub
    const in0 = side * 150, out0 = cx, w = 34;
    const lo: Ring = [[in0, 0, cz * 0.72 - w], [out0, cy - 62, cz - w], [out0, cy - 62, cz + w], [in0, 0, cz * 0.72 + w]], hi: Ring = lo.map(([px, py, pz]) => [px, py + 46, pz] as Point);
    if (side > 0) { s.band(lo, hi, IRON); s.cap(hi, STEEL); s.face(lo, JOINT); } else { s.band([...lo].reverse(), [...hi].reverse(), IRON); s.face(hi, STEEL); s.face([...lo].reverse(), JOINT); }
    box(s, cx - 30, cx + 30, cy - 66, cy + 14, cz - 30, cz + 30, STEEL);
    // the ring around the blades: painted outside, dark inside
    for (let i = 0; i < n; i++) {
      const p = (k: number, dy: number, q: number): Point => { const t = (q / n) * Math.PI * 2; return [cx + Math.sin(t) * k, cy + dy, cz - Math.cos(t) * k]; };
      s.face([p(R, -52, i), p(R, 40, i), p(R, 40, i + 1), p(R, -52, i + 1)], i % 5 === 0 ? SHADE : PAINT, 0.7, PLATE);
      s.face([p(r, -52, i + 1), p(r, 40, i + 1), p(r, 40, i), p(r, -52, i)], RECESS);
      s.face([p(R, 40, i), p(r, 40, i), p(r, 40, i + 1), p(R, 40, i + 1)], LIP);
      s.face([p(r, -52, i), p(R, -52, i), p(R, -52, i + 1), p(r, -52, i + 1)], JOINT);
    }
  }
  return s.finish();
}

/** Three blades, seen from above and below. */
export function rotorGeometry(): BufferGeometry {
  const s = new Shell(), r = ROTOR_RADIUS * 1000;
  for (let i = 0; i < 3; i++) {
    const t = (i / 3) * Math.PI * 2, c = Math.cos(t), n = Math.sin(t), p = (x: number, y: number, z: number): Point => [x * c - z * n, y, x * n + z * c];
    const q: Ring = [p(18, 8, -16), p(r, 14, -26), p(r, -6, 26), p(18, -4, 16)];
    s.face(q, STEEL);
    s.face([...q].reverse(), IRON);
  }
  return s.finish();
}

/** What shines by itself: the eye in its recess and a strip on either flank. Attributes of a robot's visor. */
export function lampGeometry(): BufferGeometry {
  const s = new Shell(), white = 0xffffff, n = 8, z = EYE_Z * 1000, eye: Ring = [];
  for (let i = 0; i < n; i++) { const t = ((i + 0.5) / n) * Math.PI * 2; eye.push([-Math.sin(t) * 92, 5 + Math.cos(t) * 46, z]); }
  s.face(eye, white);
  eye.forEach((a, i) => { const b = eye[(i + 1) % n]!; s.face([[a[0], a[1], z], [a[0], a[1], z + 60], [b[0], b[1], z + 60], [b[0], b[1], z]], 0x555555); });
  for (const k of [-1, 1]) {
    const strip: Ring = [[k * 219, -6, 170], [k * 219, 16, 170], [k * 219, 16, -150], [k * 219, -6, -150]];
    s.face(k < 0 ? strip : [...strip].reverse(), 0x999999);
  }
  return s.finish(true);
}
