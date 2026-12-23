import { Box3, Triangle, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { caravan, SUN } from '../../src/maps/caravan';
import { HULL_HALF_WIDTH, HULL_HEIGHT, PLAYER_EYE_MAX } from '../../src/config/constants';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { generateNavGraph } from '../../src/ai/navgraph/generate';
import { caravanDetails } from '../../src/maps/builders/caravanDetails';
import { buildColliders } from '../../src/maps/builders/colliders';
import { buildMapGeometry, buildSolidWorld, countTriangles } from '../../src/maps/builders/geometry';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { THEMES } from '../../src/render/themes';
import { createTrace } from '../../src/sim/collision/trace';
import { World } from '../../src/sim/World';
import { place } from '../sim/testWorld';

const solid = buildSolidWorld(caravan);
const col = new CollisionWorld(buildColliders(caravan));
interface Part { box: Box3; tris: Triangle[]; slot: string; tint: number }
const touches = (p: Part, b: Box3): boolean => p.box.intersectsBox(b) && p.tris.some((t) => b.intersectsTriangle(t));

function parts(fine: boolean): Part[] {
  const out: Part[] = [];
  caravanDetails(caravan, (slot, tint, points, tints) => {
    const v = points.map((p) => new Vector3(...p));
    // Perceived brightness of what the face emits, averaged over its corners.
    const luma = (t: readonly number[]): number => 0.21 * t[0]! + 0.72 * t[1]! + 0.07 * t[2]!;
    const base = slot === 'trim' ? [0.7, 0.4, 0.18] : slot === 'accent' ? [0.44, 0.11, 1] : [1, 1, 1]; // colour of the unlit slots
    const all = (tints ?? [tint]).map((t) => t.map((c, i) => c * base[i]!));
    out.push({ slot, tint: all.reduce((a, t) => a + luma(t), 0) / all.length, box: new Box3().setFromPoints(v), tris: v.slice(2).map((c, i) => new Triangle(v[0], v[i + 1], c)) });
  }, fine, solid, true);
  return out;
}
const fine = parts(true);
const all = [...fine, ...parts(false)];

it('stays below the static budget with a reserve: 55,000 / 35,000 triangles, at most ten finite batches', () => {
  for (const [cell, max] of [[1, 55_000], [2, 35_000]] as const) {
    const geos = buildMapGeometry(caravan, { cell, cull: true });
    expect(geos.size).toBeLessThanOrEqual(10);
    expect(countTriangles(geos)).toBeLessThanOrEqual(max);
    for (const geo of geos.values()) {
      for (const attr of Object.values(geo.attributes)) expect(attr.array.every(Number.isFinite)).toBe(true);
      geo.dispose();
    }
  }
});

it('cuts its surfaces along the shadows of the sun in the theme', () => expect([...SUN]).toEqual([...THEMES.caravan.sun.dir]));

it('keeps everything inside the canyon but the cliffs, the engine and the cockpit on the rim', () => {
  for (const p of all) {
    const { min, max } = p.box, far = Math.max(-min.x, max.x, -min.z, max.z);
    if (far <= 22.01) continue;
    expect(min.y, 'Out of the outline ' + JSON.stringify(p.box)).toBeGreaterThan(5);
    expect(far).toBeLessThan(32);
  }
});

it('does not reach into the walking space of any navigation node', () => {
  for (const n of generateNavGraph(caravan, col).nodes) {
    const body = new Box3(new Vector3(n.pos.x - 0.1, n.pos.y + 0.09, n.pos.z - 0.1), new Vector3(n.pos.x + 0.1, n.pos.y + 2.12, n.pos.z + 0.1));
    const hit = all.find((p) => touches(p, body));
    if (hit) throw Error('Node ' + n.pos.toArray() + ' hits ' + hit.slot + ' ' + JSON.stringify(hit.box));
  }
});

it('keeps the 2.12 m head room of all six flights clear of decoration, centred and off centre', () => {
  const height = Math.max(HULL_HEIGHT, PLAYER_EYE_MAX + 0.12);
  const size = new Vector3(HULL_HALF_WIDTH * 2, height, HULL_HALF_WIDTH * 2), lift = new Vector3(0, height / 2, 0);
  const world = new World(caravan, col, validateMatchConfig({ ...DEFAULT_MATCH, mapId: 'caravan', botCount: 0, dummies: 0 }));
  world.start();
  world.match.phase = 'playing';
  const a = world.actors[0]!;
  caravan.jumpPads.forEach((pad, i) => {
    const route = new Box3().setFromPoints([new Vector3(...pad.pos), new Vector3(...pad.target)]).expandByScalar(3);
    route.max.y += pad.apex + height;
    const nearby = all.filter((p) => p.box.intersectsBox(route));
    for (let k = 0; k < 9; k++) {
      const r = k === 8 ? 0 : pad.radius * 0.9, w = (k * Math.PI) / 4;
      place(a, pad.pos[0] + Math.cos(w) * r, pad.pos[1], pad.pos[2] + Math.sin(w) * r);
      a.padLockUntil = a.padCooldownUntil = -1;
      let landed = false;
      for (let tick = 1; tick <= 200 && !landed; tick++) {
        const before = a.pos.clone();
        world.step();
        for (const t of [0.5, 1]) {
          const body = new Box3().setFromCenterAndSize(before.clone().lerp(a.pos, t).add(lift), size), head = body.clone();
          body.min.y += 0.025;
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

it('turns only the wind wheel: it lives alone inside the animated volume, whole', () => {
  // Same volume as `levelSpin` in materials.ts for the lamp slot of this arena.
  let faces = 0;
  for (const p of all) {
    if (p.slot !== 'trim') continue;
    const v = p.tris.flatMap((t) => [t.a, t.b, t.c]);
    const inside = v.filter((q) => Math.abs(q.z - 9.7) <= 0.9 && (q.x + 10.8) ** 2 + (q.y - 9.3) ** 2 <= 3).length;
    if (inside === 0) continue;
    expect(inside, 'face cut by the volume ' + JSON.stringify(p.box)).toBe(v.length);
    faces++;
  }
  expect(faces).toBeGreaterThan(40);
  expect(faces).toBeLessThan(200);
});

it('shows what it hits: every surface seen from the ways has a face within 10 cm of its collider', () => {
  const cells = new Map<string, Triangle[]>(), key = (x: number, y: number, z: number): string => x + ',' + y + ',' + z, b = new Box3();
  for (const p of fine) for (const t of p.tris) {
    b.makeEmpty().expandByPoint(t.a).expandByPoint(t.b).expandByPoint(t.c).expandByScalar(0.11);
    for (let x = Math.floor(b.min.x); x <= b.max.x; x++) for (let y = Math.floor(b.min.y); y <= b.max.y; y++) for (let z = Math.floor(b.min.z); z <= b.max.z; z++) {
      const k = key(x, y, z), list = cells.get(k);
      if (list) list.push(t); else cells.set(k, [t]);
    }
  }
  const tr = createTrace(), eye = new Vector3(), end = new Vector3(), hit = new Vector3(), q = new Vector3(), holes: string[] = [];
  let rays = 0;
  generateNavGraph(caravan, col).nodes.forEach((n, i) => {
    for (let k = 0; k < 30; k++) {
      const a = (k * 2.399963 + i) % (2 * Math.PI), up = ((k * 0.618034 + i * 0.37) % 1) * 1.7 - 0.8, c = Math.sqrt(Math.max(0, 1 - up * up));
      eye.set(n.pos.x, n.pos.y + 1.6, n.pos.z);
      end.set(eye.x + Math.cos(a) * c * 50, eye.y + up * 50, eye.z + Math.sin(a) * c * 50);
      solid.traceRay(eye, end, tr);
      if (tr.fraction === 1 || tr.startSolid) continue;
      hit.copy(eye).lerp(end, tr.fraction);
      if (hit.y > 7.65 && Math.max(Math.abs(hit.x), Math.abs(hit.z)) > 20.5) continue; // cliffs out of reach: free relief
      rays++;
      if (!(cells.get(key(Math.floor(hit.x), Math.floor(hit.y), Math.floor(hit.z))) ?? []).some((t) => t.closestPointToPoint(hit, q).distanceTo(hit) <= 0.1)) holes.push(hit.toArray().map((v) => v.toFixed(2)).join(' '));
    }
  });
  expect(rays).toBeGreaterThan(5000);
  expect(holes, holes.length + ' of ' + rays).toEqual([]);
});

it('draws a floor under everybody: a surface within 2 cm of every node, spawn and item', () => {
  const geos = buildMapGeometry(caravan, { cell: 1 }), up: Triangle[] = [];
  for (const g of geos.values()) {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), at = (i: number): Vector3 => new Vector3().fromBufferAttribute(p, g.index!.getX(i));
    for (let i = 0; i < g.index!.count; i += 3) if (n.getY(g.index!.getX(i)) > 0.8) up.push(new Triangle(at(i), at(i + 1), at(i + 2)));
    g.dispose();
  }
  // A node beside a leaning rock may rest on its foot, a few centimetres up.
  const spots = [
    ...generateNavGraph(caravan, col).nodes.map((n) => [...n.pos.toArray(), 0.08] as const),
    ...[...caravan.spawns, ...caravan.pickups].map((s) => [...s.pos, 0.025] as const),
  ];
  const at = new Vector3(), n = new Vector3();
  for (const [x, y, z, below] of spots) {
    const found = up.some((t) => {
      t.getNormal(n); // height of the (possibly sloping) face at this place
      const h = t.a.y - (n.x * (x + 0.004 - t.a.x) + n.z * (z + 0.003 - t.a.z)) / n.y;
      const lean = (0.3 * (Math.abs(n.x) + Math.abs(n.z))) / n.y; // a box on a slope stands on its edge
      return h > y - below - lean && h < y + 0.1 && t.containsPoint(at.set(x + 0.004, h, z + 0.003));
    });
    expect(found, [x, y, z].join()).toBe(true);
  }
});

it('keeps lamps above the heads: nothing glaring stands upright at body height', () => {
  // Upright glowing faces between knee and eye level within three metres of a place where somebody stands.
  const nodes = generateNavGraph(caravan, col).nodes;
  for (const p of fine) {
    if (p.slot !== 'trim' && p.slot !== 'accent') continue;
    const s = p.box.getSize(new Vector3()), c = p.box.getCenter(new Vector3());
    if (p.tint <= 0.62 || s.y < 0.25 || Math.max(s.x, s.z) < 0.25) continue;
    const near = nodes.find((n) => c.y > n.pos.y + 0.4 && c.y < n.pos.y + 1.7 && Math.hypot(c.x - n.pos.x, c.z - n.pos.z) < 3);
    if (near) throw Error(`Glare ${p.tint.toFixed(2)} at ${c.toArray().map((q) => q.toFixed(1))} size ${s.toArray().map((q) => q.toFixed(2))} beside ${near.pos.toArray()}`);
  }
});

it('puts no lamp inside a wall', () => {
  for (const l of caravan.lights) expect(solid.testBox(new Vector3(...l.pos), new Vector3(0.02, 0.02, 0.02)), String(l.pos)).toBe(false);
});
