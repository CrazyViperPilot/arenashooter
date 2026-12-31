import { Box3, Triangle, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { academy, CELLAR_Y, DAIS, HEIGHTS, KILL_Y, OUT } from '../../src/maps/academy';
import { HULL_HALF_WIDTH, HULL_HEIGHT, PLAYER_EYE_MAX } from '../../src/config/constants';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { generateNavGraph } from '../../src/ai/navgraph/generate';
import { academyDetails } from '../../src/maps/builders/academyDetails';
import { buildColliders } from '../../src/maps/builders/colliders';
import { buildMapGeometry, buildSolidWorld, countTriangles } from '../../src/maps/builders/geometry';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { createTrace } from '../../src/sim/collision/trace';
import { World } from '../../src/sim/World';
import { place } from '../sim/testWorld';

const solid = buildSolidWorld(academy);
const col = new CollisionWorld(buildColliders(academy));
interface Part { box: Box3; tris: Triangle[]; slot: string; tint: number }
const touches = (p: Part, b: Box3): boolean => p.box.intersectsBox(b) && p.tris.some((t) => b.intersectsTriangle(t));

function parts(fine: boolean): Part[] {
  const out: Part[] = [];
  academyDetails(academy, (slot, tint, points, tints) => {
    const v = points.map((p) => new Vector3(...p));
    // Perceived brightness of what the face emits, averaged over its corners.
    const luma = (t: readonly number[]): number => 0.21 * t[0]! + 0.72 * t[1]! + 0.07 * t[2]!;
    const base = slot === 'trim' ? [0.58, 0.32, 0.15] : slot === 'accent' ? [0.79, 0.76, 1] : [1, 1, 1]; // colour of the unlit slots
    const all = (tints ?? [tint]).map((t) => t.map((c, i) => c * base[i]!));
    out.push({ slot, tint: all.reduce((a, t) => a + luma(t), 0) / all.length, box: new Box3().setFromPoints(v), tris: v.slice(2).map((c, i) => new Triangle(v[0], v[i + 1], c)) });
  }, fine);
  return out;
}
const fine = parts(true);
const all = [...fine, ...parts(false)];

it('stays below the static budget with a reserve: 55,000 / 35,000 triangles, at most ten finite batches', () => {
  for (const [cell, max] of [[1, 55_000], [2, 35_000]] as const) {
    const geos = buildMapGeometry(academy, { cell, cull: true });
    expect(geos.size).toBeLessThanOrEqual(10);
    expect(countTriangles(geos)).toBeLessThanOrEqual(max);
    for (const geo of geos.values()) {
      for (const attr of Object.values(geo.attributes)) expect(attr.array.every(Number.isFinite)).toBe(true);
      geo.dispose();
    }
  }
});

it('keeps the arena inside its outline; behind the walls stand only the towers of the castle', () => {
  for (const p of all) {
    const { min, max } = p.box, far = Math.max(-min.x, max.x, -min.z, max.z);
    expect(max.y).toBeLessThan(45);
    expect(min.y, p.slot + JSON.stringify(p.box)).toBeGreaterThan(KILL_Y);
    if (far <= OUT + 0.15) continue;
    expect(['wall', 'hazard', 'trim', 'metal', 'dark'], p.slot).toContain(p.slot);
    expect(far).toBeLessThan(45);
  }
});

it('floats every candle whole inside one cell of the lattice that the shader lets bob, and nothing else there', () => {
  // `levelSpin` in materials.ts lifts warm vertices with |x| <= 7.6, |z| <= 15.9 between 4.9 and 7.7 m or 11 and 16 m, each by the phase of
  // its 1 m cell: a part that crosses a border would tear, a lamp fixed to a wall or bridge would come loose.
  const moves = (v: Vector3): boolean => Math.abs(v.x) <= 7.6 && Math.abs(v.z) <= 15.9 && ((v.y >= 4.9 && v.y <= 7.7) || (v.y >= 11 && v.y <= 16));
  const cells = new Set<string>();
  for (const p of all) if (p.slot === 'trim') {
    const points = p.tris.flatMap((t) => [t.a, t.b, t.c]), moving = points.filter(moves).length;
    if (moving === 0) continue;
    expect(moving, JSON.stringify(p.box)).toBe(points.length);
    const cell = new Set(points.map((v) => [v.x, v.y, v.z].map(Math.floor).join()));
    expect(cell.size, JSON.stringify(p.box)).toBe(1);
    expect(solid.testBox(p.box.getCenter(new Vector3()), new Vector3(0.12, 0.2, 0.12)), 'candle in a wall ' + JSON.stringify(p.box)).toBe(false);
    cells.add([...cell][0]!);
  }
  expect(cells.size).toBeGreaterThan(150);
});

it('does not reach into the walking space of any navigation node', () => {
  for (const n of generateNavGraph(academy, col).nodes) {
    const body = new Box3(new Vector3(n.pos.x - 0.1, n.pos.y + 0.09, n.pos.z - 0.1), new Vector3(n.pos.x + 0.1, n.pos.y + 2.12, n.pos.z + 0.1));
    const hit = all.find((p) => touches(p, body));
    if (hit) throw Error('Node ' + n.pos.toArray() + ' hits ' + hit.slot + ' ' + JSON.stringify(hit.box));
  }
});

it('keeps the 2.12 m head room of all six flights clear of decoration, centred and off centre', () => {
  const height = Math.max(HULL_HEIGHT, PLAYER_EYE_MAX + 0.12);
  const size = new Vector3(HULL_HALF_WIDTH * 2, height, HULL_HALF_WIDTH * 2), lift = new Vector3(0, height / 2, 0);
  const world = new World(academy, col, validateMatchConfig({ ...DEFAULT_MATCH, mapId: 'academy', botCount: 0, dummies: 0 }));
  world.start();
  world.match.phase = 'playing';
  const a = world.actors[0]!;
  academy.jumpPads.forEach((pad, i) => {
    const route = new Box3().setFromPoints([new Vector3(...pad.pos), new Vector3(...pad.target)]).expandByScalar(3);
    route.max.y += pad.apex + height;
    const nearby = all.filter((p) => p.box.intersectsBox(route));
    for (let k = 0; k < 9; k++) {
      const r = k === 8 ? 0 : pad.radius * 0.9, w = (k * Math.PI) / 4;
      place(a, pad.pos[0] + Math.cos(w) * r, pad.pos[1], pad.pos[2] + Math.sin(w) * r);
      a.padLockUntil = a.padCooldownUntil = -1;
      let landed = false;
      for (let tick = 1; tick <= 220 && !landed; tick++) {
        const before = a.pos.clone();
        world.step();
        for (const t of [0.5, 1]) {
          const body = new Box3().setFromCenterAndSize(before.clone().lerp(a.pos, t).add(lift), size), head = body.clone();
          body.min.y += 0.09; // like for the ways: pads and markings lie flat on the floor
          const hit = nearby.find((p) => touches(p, body));
          if (hit) throw Error(`Pad ${i} start ${k} tick ${tick} hits ${hit.slot} ${JSON.stringify(hit.box)}`);
          head.min.y += HULL_HEIGHT;
          if (col.testBox(head.getCenter(new Vector3()), head.getSize(new Vector3()).multiplyScalar(0.5))) throw Error(`Pad ${i} start ${k} tick ${tick}: head in a wall`);
        }
        landed = a.grounded && a.padCooldownUntil >= 0;
      }
      expect(landed, `pad ${i} start ${k}`).toBe(true);
    }
  });
});

it('shows what it hits: every surface seen from the ways has a face within 10 cm of its collider', () => {
  const cells = new Map<string, Triangle[]>(), key = (x: number, y: number, z: number): string => x + ',' + y + ',' + z, b = new Box3();
  const drawn: Triangle[] = []; // as in the game, after hidden faces were culled
  for (const g of buildMapGeometry(academy, { cell: 1, cull: true }).values()) {
    const p = g.getAttribute('position'), at = (i: number): Vector3 => new Vector3().fromBufferAttribute(p, g.index!.getX(i));
    for (let i = 0; i < g.index!.count; i += 3) drawn.push(new Triangle(at(i), at(i + 1), at(i + 2)));
    g.dispose();
  }
  for (const t of drawn) {
    b.makeEmpty().expandByPoint(t.a).expandByPoint(t.b).expandByPoint(t.c).expandByScalar(0.35);
    for (let x = Math.floor(b.min.x); x <= b.max.x; x++) for (let y = Math.floor(b.min.y); y <= b.max.y; y++) for (let z = Math.floor(b.min.z); z <= b.max.z; z++) {
      const k = key(x, y, z), list = cells.get(k);
      if (list) list.push(t); else cells.set(k, [t]);
    }
  }
  const tr = createTrace(), eye = new Vector3(), end = new Vector3(), hit = new Vector3(), q = new Vector3(), holes: string[] = [];
  // Stairs collide as a smooth slope through the middle of the drawn steps, which stand out on both sides.
  const sloping = academy.prims.flatMap((p) => p.kind === 'stairs' ? [new Box3(new Vector3(...p.min), new Vector3(...p.max)).expandByScalar(0.1)] : p.kind === 'prism' ? [new Box3().setFromPoints([...p.a, ...p.b].map((v) => new Vector3(...v))).expandByScalar(0.1)] : []);
  let rays = 0;
  const nodes = generateNavGraph(academy, col).nodes;
  /** Tops of the walls and what lies more than 2.6 m above every way: arches and mouldings that nobody can touch. */
  const free = (h: Vector3): boolean => !nodes.some((n) => h.y > n.pos.y - 0.4 && h.y < n.pos.y + 2.6 && Math.hypot(h.x - n.pos.x, h.z - n.pos.z) < 1.5);
  nodes.forEach((n, i) => {
    for (let k = 0; k < 30; k++) {
      const a = (k * 2.399963 + i) % (2 * Math.PI), up = ((k * 0.618034 + i * 0.37) % 1) * 1.7 - 0.8, c = Math.sqrt(Math.max(0, 1 - up * up));
      eye.set(n.pos.x, n.pos.y + 1.6, n.pos.z);
      end.set(eye.x + Math.cos(a) * c * 50, eye.y + up * 50, eye.z + Math.sin(a) * c * 50);
      solid.traceRay(eye, end, tr);
      if (tr.fraction === 1 || tr.startSolid) continue;
      hit.copy(eye).lerp(end, tr.fraction);
      if (hit.y < CELLAR_Y - 0.02) continue;
      const far = free(hit) ? 0.4 : sloping.some((b) => b.containsPoint(hit)) ? 0.16 : 0.1;
      rays++;
      if (!(cells.get(key(Math.floor(hit.x), Math.floor(hit.y), Math.floor(hit.z))) ?? []).some((t) => t.closestPointToPoint(hit, q).distanceTo(hit) <= far)) holes.push(hit.toArray().map((v) => v.toFixed(2)).join(' '));
    }
  });
  expect(rays).toBeGreaterThan(5000);
  expect(holes, holes.length + ' of ' + rays).toEqual([]);
});

it('draws a floor under everybody: a surface within 2 cm of every node, spawn and item', () => {
  const geos = buildMapGeometry(academy, { cell: 1 }), up: Triangle[] = [];
  for (const g of geos.values()) {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), at = (i: number): Vector3 => new Vector3().fromBufferAttribute(p, g.index!.getX(i));
    for (let i = 0; i < g.index!.count; i += 3) if (n.getY(g.index!.getX(i)) > 0.8) up.push(new Triangle(at(i), at(i + 1), at(i + 2)));
    g.dispose();
  }
  const flat = (y: number): boolean => [...HEIGHTS, DAIS.y].some((h) => Math.abs(y - h) < 0.03);
  const spots = [ // on stairs a body rests on the smooth slope that collides, up to half a step above the drawn tread
    ...generateNavGraph(academy, col).nodes.map((n) => [...n.pos.toArray(), flat(n.pos.y) ? 0.03 : 0.12] as const),
    ...[...academy.spawns, ...academy.pickups].map((s) => [...s.pos, flat(s.pos[1]) ? 0.025 : 0.12] as const),
  ];
  const at = new Vector3(), n = new Vector3();
  for (const [x, y, z, below] of spots) {
    // Somewhere under the body, 60 cm square: at the foot of a ramp it rests with one edge on the slope.
    const found = [[0, 0], [0.29, 0.29], [-0.29, 0.29], [0.29, -0.29], [-0.29, -0.29]].some(([dx, dz]) => up.some((t) => {
      t.getNormal(n); // height of the (possibly sloping) face at this place
      const px = x + dx! + 0.004, pz = z + dz! + 0.003, h = t.a.y - (n.x * (px - t.a.x) + n.z * (pz - t.a.z)) / n.y;
      return h > y - below - 0.01 && h < y + 0.1 && t.containsPoint(at.set(px, h, pz));
    }));
    expect(found, [x, y, z].join()).toBe(true);
  }
});

it('keeps lamps above the heads: nothing glaring stands upright at body height', () => {
  // Upright glowing faces between knee and eye level within three metres of a place where somebody stands.
  const nodes = generateNavGraph(academy, col).nodes;
  for (const p of fine) {
    if (p.slot !== 'trim' && p.slot !== 'accent') continue;
    const s = p.box.getSize(new Vector3()), c = p.box.getCenter(new Vector3());
    if (p.tint <= 0.62 || s.y < 0.25 || Math.max(s.x, s.z) < 0.25) continue;
    const near = nodes.find((n) => c.y > n.pos.y + 0.4 && c.y < n.pos.y + 1.7 && Math.hypot(c.x - n.pos.x, c.z - n.pos.z) < 3);
    if (near) throw Error(`Glare ${p.tint.toFixed(2)} at ${c.toArray().map((q) => q.toFixed(1))} size ${s.toArray().map((q) => q.toFixed(2))} beside ${near.pos.toArray()}`);
  }
});

it('puts no lamp inside a wall', () => {
  for (const l of academy.lights) expect(solid.testBox(new Vector3(...l.pos), new Vector3(0.02, 0.02, 0.02)), String(l.pos)).toBe(false);
});
