// What moves on the course of a climb: the hoist, the balloons to shoot at, the light over the next checkpoint, the panes of the glass
// floor and the ghost of the best run. Reads the sim state only; everything exists before the match starts.
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicMaterial, type Object3D, type Vector3 } from 'three';
import { TARGET_RADIUS } from '../../config/climb';
import type { GhostPose, GhostTrack } from '../../config/ghost';
import { buildDetailGeometry } from '../../maps/builders/geometry';
import { bar, quad, ring, slab } from '../../maps/builders/highlineParts';
import { Frame, horizontal, type Face, type Point } from '../../maps/builders/steelwork';
import { DECKS } from '../../maps/highline';
import type { MatSlot } from '../../maps/MapDef';
import type { ClimbState } from '../../sim/climb';
import { getLevelMaterials, type Quality } from '../materials';

const NEAR_GHOST = 1.1; // m: closer than this it would only be in the way
const LIT = 1.5; // the loose parts get no baked light: brightness of an open place

function paint(draw: (f: Frame) => void): Map<MatSlot, BufferGeometry> {
  const out = buildDetailGeometry((emit: Face) => draw(new Frame((s, t, p) => emit(s, s === 'trim' || s === 'accent' ? t : [t[0] * LIT, t[1] * LIT, t[2] * LIT], p))));
  out.get('accent')?.deleteAttribute('normal');
  return out;
}

function hoist(f: Frame): void {
  // Origin: middle of the plate at the height of its top.
  slab(f, 'siteYellowDeep', 'siteBlack', -1.5, 1.5, -1.5, 1.5, 0, 0.24, 1.5);
  for (let i = 0; i < 3; i++) quad(f, i === 1 ? 'siteWhite' : 'siteYellow', -1.3, 1.3, -1.12 + i * 0.86, -0.6 + i * 0.86, 0.006);
  const posts: Point[] = [[1.44, 0, 1.44], [1.44, 0, 0], [1.44, 0, -1.44], [0, 0, -1.44], [-1.44, 0, -1.44]];
  for (const p of posts) bar(f, 'siteYellow', p, [p[0], 1.15, p[2]], 0.07);
  for (const [a, b] of [[posts[0]!, posts[2]!], [posts[2]!, posts[4]!]] as const) for (const [h, w] of [[1.12, 0.08], [0.6, 0.05], [0.12, 0.16]] as const) bar(f, h === 0.6 ? 'siteWhite' : 'siteYellow', [a[0], h, a[2]], [b[0], h, b[2]], w);
  bar(f, 'siteBlack', [1.62, -0.2, 0], [1.62, 2.4, 0], 0.18); // runs on the mast
}

function balloon(f: Frame, [x, y, z]: Point): void {
  const n = 10, rows = 7, r = TARGET_RADIUS, at = (j: number, i: number): Point => {
    const t = (j / rows) * Math.PI, a = (i / n) * Math.PI * 2, s = Math.sin(t) * r * (j > rows / 2 ? 0.94 : 1);
    return [x + s * Math.sin(a), y + Math.cos(t) * r * (j > rows / 2 ? 1.16 : 1), z + s * Math.cos(a)];
  };
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
    const q = [at(j, i), at(j + 1, i), at(j + 1, i + 1), at(j, i + 1)];
    f.face(Math.floor(i / 2) % 2 ? 'siteWhite' : 'primer', ...(j === 0 ? [q[0]!, q[1]!, q[2]!] : j === rows - 1 ? [q[0]!, q[1]!, q[3]!] : q));
  }
  bar(f, 'siteBlack', [x, y - r * 1.12, z], [x + 0.1, y - r - 1.5, z + 0.06], 0.02, 3);
}

function marker(f: Frame): void {
  const k = 0.26, h = 0.42, c: Point[] = [[k, 0, 0], [0, 0, k], [-k, 0, 0], [0, 0, -k]];
  for (let i = 0; i < 4; i++) {
    const a = c[i]!, b = c[(i + 1) % 4]!;
    f.face(i % 2 ? 'route' : 'routeDim', b, a, [0, h, 0]);
    f.face(i % 2 ? 'routeDim' : 'route', a, b, [0, -h, 0]);
  }
}

/** Slim figure made of few faces; it stands with its feet at 0 and looks to -z. */
function figure(): BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  const tube = (x: number, z: number, rows: readonly (readonly [number, number, number])[]): void => {
    const n = 8, base = pos.length / 3;
    for (const [y, rx, rz] of rows) for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pos.push(x + Math.cos(a) * rx, y, z + Math.sin(a) * rz); }
    for (let j = 1; j < rows.length; j++) for (let i = 0; i < n; i++) { const a = base + (j - 1) * n + i, b = base + (j - 1) * n + ((i + 1) % n); idx.push(a, a + n, b, b, a + n, b + n); }
  };
  tube(0, 0, [[1.46, 0, 0], [1.5, 0.1, 0.11], [1.62, 0.13, 0.15], [1.74, 0.1, 0.12], [1.8, 0, 0]]);
  tube(0, 0, [[0.84, 0, 0], [0.86, 0.17, 0.12], [1.05, 0.15, 0.11], [1.3, 0.23, 0.14], [1.42, 0.12, 0.09], [1.45, 0, 0]]);
  for (const s of [-1, 1]) {
    tube(s * 0.1, 0, [[0, 0, 0], [0.02, 0.07, 0.13], [0.12, 0.06, 0.07], [0.5, 0.075, 0.08], [0.82, 0.09, 0.1], [0.85, 0, 0]]);
    tube(s * 0.29, -0.04, [[0.76, 0, 0], [0.8, 0.05, 0.05], [1.1, 0.055, 0.06], [1.36, 0.06, 0.07], [1.4, 0, 0]]);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals(); // unused, but without them the shader would be another program
  return g;
}

function panes(): BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  for (const d of DECKS) if (d.kind === 'glass') { const b = pos.length / 3; pos.push(d.x0, d.y - 0.02, d.z0, d.x0, d.y - 0.02, d.z1, d.x1, d.y - 0.02, d.z1, d.x1, d.y - 0.02, d.z0); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals(); // unused, but without them the shader would be another program
  return g;
}

export class CourseView {
  readonly group = new Group();
  private readonly lifts: Group[] = [];
  private readonly balloons: Mesh;
  private readonly marker = new Group();
  private readonly ghost: Mesh;
  private readonly geometries: BufferGeometry[] = [];
  // One side, no fog, no tone curve: the same shader program as the fader in front of the eyes, so none is added.
  private readonly clear = new MeshBasicMaterial({ color: 0x9fd4e2, transparent: true, opacity: 0.2, depthWrite: false, fog: false, toneMapped: false });
  private readonly spirit = new MeshBasicMaterial({ color: 0x5ff2ea, transparent: true, opacity: 0.42, depthWrite: false, fog: false, toneMapped: false });
  private readonly pose: GhostPose = { x: 0, y: 0, z: 0, yaw: 0, shown: false };
  /** Vertices per balloon, and which ones are already gone. */
  private readonly perBalloon: number;
  private readonly full: Float32Array;
  private readonly gone: Uint8Array;
  private time = 0;
  track: GhostTrack | null = null;

  constructor(parent: Object3D, private readonly state: ClimbState, quality: Quality) {
    const { course } = state, mat = getLevelMaterials('highline', quality);
    const mesh = (g: BufferGeometry, slot: MatSlot | null, to: Object3D, name: string): Mesh => {
      const m = new Mesh(g, slot === null ? this.clear : mat[slot]);
      m.name = `course:${name}`;
      this.geometries.push(g);
      to.add(m);
      return m;
    };
    for (const l of course.lifts) {
      const g = new Group(), { min, max } = l.floor;
      g.position.set((min[0] + max[0]) / 2, max[1], (min[2] + max[2]) / 2);
      for (const [slot, geo] of paint(hoist)) mesh(geo, slot, g, 'hoist');
      this.lifts.push(g);
      this.group.add(g);
    }
    const all = paint((f) => { for (const t of course.targets) balloon(f, [...t] as Point); }).get('hazard')!;
    (all.getAttribute('uv').array as Float32Array).fill(0.12); // cloth: one clean spot of the painted steel
    this.balloons = mesh(all, 'hazard', this.group, 'balloons');
    this.full = (all.getAttribute('position').array as Float32Array).slice();
    this.perBalloon = this.full.length / 3 / course.targets.length;
    this.gone = new Uint8Array(course.targets.length);
    for (const [slot, geo] of paint(marker)) mesh(geo, slot, this.marker, 'marker');
    const foot = new Group();
    for (const [slot, geo] of paint((f) => ring(horizontal(f, 0), 'route', 0, 0, 0.02, 0.62, 0.74, 20))) mesh(geo, slot, foot, 'foot');
    foot.name = 'foot';
    this.marker.add(foot);
    this.group.add(this.marker);
    mesh(panes(), null, this.group, 'glass').renderOrder = 3;
    this.ghost = mesh(figure(), null, this.group, 'ghost');
    this.ghost.material = this.spirit;
    this.ghost.renderOrder = 4;
    this.ghost.visible = false;
    parent.add(this.group);
  }

  sync(alpha: number, dt: number, eye: Vector3): void {
    const s = this.state;
    this.time += dt;
    for (let i = 0; i < this.lifts.length; i++) { const l = s.lifts[i]!; this.lifts[i]!.position.y = l.def.floor.max[1] + l.prevY + (l.y - l.prevY) * alpha; }
    this.syncBalloons(s);
    const next = s.phase === 'done' ? undefined : s.course.checkpoints[s.checkpoint + 1];
    this.marker.visible = next !== undefined;
    if (next !== undefined) {
      const [x, y, z] = next.spawn.pos;
      this.marker.position.set(x, y + 2.35 + 0.08 * Math.sin(this.time * 1.6), z);
      const d = Math.hypot(x - eye.x, y - eye.y, z - eye.z);
      this.marker.scale.setScalar(Math.min(2.6, Math.max(1, d / 16))); // found from afar, not in the way up close
      for (let i = 0; i < this.marker.children.length - 1; i++) this.marker.children[i]!.rotation.y = this.time * 0.9;
      const foot = this.marker.children[this.marker.children.length - 1]!;
      foot.position.y = (y - this.marker.position.y) / this.marker.scale.y;
    }
    this.ghost.visible = false;
    if (this.track === null || s.phase !== 'run') return;
    this.track.at(s.seconds + alpha / 60, this.pose);
    const p = this.pose;
    if (!p.shown || Math.hypot(p.x - eye.x, p.y + 1 - eye.y, p.z - eye.z) < NEAR_GHOST) return;
    this.ghost.visible = true;
    this.ghost.position.set(p.x, p.y, p.z);
    this.ghost.rotation.y = p.yaw;
  }

  private syncBalloons(s: ClimbState): void {
    this.balloons.position.y = 0.06 * Math.sin(this.time * 1.1);
    const attr = this.balloons.geometry.getAttribute('position') as BufferAttribute, a = attr.array as Float32Array, n = this.perBalloon * 3;
    for (let i = 0; i < this.gone.length; i++) {
      const hit = s.hit[i]!;
      if (hit === this.gone[i]) continue;
      this.gone[i] = hit;
      // A burst balloon folds into one point, so nothing of it is drawn.
      for (let k = i * n; k < (i + 1) * n; k++) a[k] = hit === 1 ? this.full[i * n + ((k - i * n) % 3)]! : this.full[k]!;
      attr.needsUpdate = true;
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const g of this.geometries) g.dispose();
    this.clear.dispose();
    this.spirit.dispose();
  }
}
