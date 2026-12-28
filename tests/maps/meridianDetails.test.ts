import { Box3, Triangle, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { ABYSS_Y, meridian, OUT, WALL } from '../../src/maps/meridian';
import { HULL_HALF_WIDTH, HULL_HEIGHT, PLAYER_EYE_MAX } from '../../src/config/constants';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { generateNavGraph } from '../../src/ai/navgraph/generate';
import { meridianDetails } from '../../src/maps/builders/meridianDetails';
import { buildColliders } from '../../src/maps/builders/colliders';
import { buildMapGeometry, buildSolidWorld, countTriangles } from '../../src/maps/builders/geometry';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { createTrace } from '../../src/sim/collision/trace';
import { World } from '../../src/sim/World';
import { place } from '../sim/testWorld';

const solid = buildSolidWorld(meridian);
const col = new CollisionWorld(buildColliders(meridian));
interface Part { box: Box3; tris: Triangle[]; slot: string; tint: number }
const touches = (p: Part, b: Box3): boolean => p.box.intersectsBox(b) && p.tris.some((t) => b.intersectsTriangle(t));

function parts(fine: boolean): Part[] {
  const out: Part[] = [];
  meridianDetails(meridian, (slot, tint, points, tints) => {
    const v = points.map((p) => new Vector3(...p));
    // Perceived brightness of what the face emits, averaged over its corners.
    const luma = (t: readonly number[]): number => 0.21 * t[0]! + 0.72 * t[1]! + 0.07 * t[2]!;
    const base = slot === 'trim' ? [1, 0.745, 0.479] : slot === 'accent' ? [1, 0.73, 0.02] : [1, 1, 1]; // colour of the unlit slots
    const all = (tints ?? [tint]).map((t) => t.map((c, i) => c * base[i]!));
    out.push({ slot, tint: all.reduce((a, t) => a + luma(t), 0) / all.length, box: new Box3().setFromPoints(v), tris: v.slice(2).map((c, i) => new Triangle(v[0], v[i + 1], c)) });
  }, fine, solid, true);
  return out;
}
const fine = parts(true);
const all = [...fine, ...parts(false)];

it('stays below the static budget with a reserve: 55,000 / 35,000 triangles, at most ten finite batches', () => {
  for (const [cell, max] of [[1, 55_000], [2, 35_000]] as const) {
    const geos = buildMapGeometry(meridian, { cell, cull: true });
    expect(geos.size).toBeLessThanOrEqual(10);
    expect(countTriangles(geos)).toBeLessThanOrEqual(max);
    for (const geo of geos.values()) {
      for (const attr of Object.values(geo.attributes)) expect(attr.array.every(Number.isFinite)).toBe(true);
      geo.dispose();
    }
  }
});

it('keeps everything inside the outline but the snow on the walls and the crags behind them; flakes start far above', () => {
  for (const p of all) {
    const { min, max } = p.box, far = Math.max(-min.x, max.x, -min.z, max.z), size = max.clone().sub(min);
    if (min.y > 20) {
      // `levelSpin` in materials.ts finds the middle of a flake on a half-metre lattice: every corner has to lie closest to it.
      expect(p.slot).toBe('trim');
      const c = [...p.tris[0]!.a.toArray()].map((v) => Math.round(v * 2) / 2);
      for (const t of p.tris) for (const v of [t.a, t.b, t.c]) v.toArray().forEach((q, i) => expect(Math.abs(q - c[i]!)).toBeLessThan(0.1));
      continue;
    }
    if (far <= OUT + 0.02) continue;
    // Nobody looks behind a wall: what stands there may only be scenery.
    expect(p.slot, JSON.stringify(p.box)).toBe('floor');
    expect(far, JSON.stringify(p.box)).toBeLessThan(40);
    expect(size.y).toBeLessThan(16);
  }
  for (const p of all) if (p.box.min.y < 20 && p.box.max.y < -0.6) expect(p.box.min.y).toBeGreaterThan(p.box.min.x < -WALL - 1 || p.box.max.x > WALL + 1 || p.box.min.z < -WALL - 1 || p.box.max.z > WALL + 1 ? -8 : ABYSS_Y - 0.2);
});

it('does not reach into the walking space of any navigation node', () => {
  for (const n of generateNavGraph(meridian, col).nodes) {
    const body = new Box3(new Vector3(n.pos.x - 0.1, n.pos.y + 0.09, n.pos.z - 0.1), new Vector3(n.pos.x + 0.1, n.pos.y + 2.12, n.pos.z + 0.1));
    const hit = all.find((p) => touches(p, body));
    if (hit) throw Error('Node ' + n.pos.toArray() + ' hits ' + hit.slot + ' ' + JSON.stringify(hit.box));
  }
});

it('keeps the 2.12 m head room of all eight flights clear of decoration, centred and off centre', () => {
  const height = Math.max(HULL_HEIGHT, PLAYER_EYE_MAX + 0.12);
  const size = new Vector3(HULL_HALF_WIDTH * 2, height, HULL_HALF_WIDTH * 2), lift = new Vector3(0, height / 2, 0);
  const world = new World(meridian, col, validateMatchConfig({ ...DEFAULT_MATCH, mapId: 'meridian', botCount: 0, dummies: 0 }));
  world.start();
  world.match.phase = 'playing';
  const a = world.actors[0]!;
  meridian.jumpPads.forEach((pad, i) => {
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
  for (const p of fine) for (const t of p.tris) {
    b.makeEmpty().expandByPoint(t.a).expandByPoint(t.b).expandByPoint(t.c).expandByScalar(0.35);
    for (let x = Math.floor(b.min.x); x <= b.max.x; x++) for (let y = Math.floor(b.min.y); y <= b.max.y; y++) for (let z = Math.floor(b.min.z); z <= b.max.z; z++) {
      const k = key(x, y, z), list = cells.get(k);
      if (list) list.push(t); else cells.set(k, [t]);
    }
  }
  const tr = createTrace(), eye = new Vector3(), end = new Vector3(), hit = new Vector3(), q = new Vector3(), holes: string[] = [];
  let rays = 0;
  const nodes = generateNavGraph(meridian, col).nodes;
  /** Tops of the walls and what lies more than 2.6 m above every way: heaped snow, arches and girders that nobody can touch. */
  const free = (h: Vector3): boolean => !nodes.some((n) => h.y > n.pos.y - 0.4 && h.y < n.pos.y + 2.6 && Math.hypot(h.x - n.pos.x, h.z - n.pos.z) < 1.5);
  nodes.forEach((n, i) => {
    for (let k = 0; k < 30; k++) {
      const a = (k * 2.399963 + i) % (2 * Math.PI), up = ((k * 0.618034 + i * 0.37) % 1) * 1.7 - 0.8, c = Math.sqrt(Math.max(0, 1 - up * up));
      eye.set(n.pos.x, n.pos.y + 1.6, n.pos.z);
      end.set(eye.x + Math.cos(a) * c * 50, eye.y + up * 50, eye.z + Math.sin(a) * c * 50);
      solid.traceRay(eye, end, tr);
      if (tr.fraction === 1 || tr.startSolid) continue;
      hit.copy(eye).lerp(end, tr.fraction);
      if (Math.abs(hit.x) < 1.45 && hit.y > 9.5) continue; // the slit of the dome is open to the eye, and shut for whoever flies
      const far = free(hit) ? 0.4 : 0.1;
      rays++;
      if (!(cells.get(key(Math.floor(hit.x), Math.floor(hit.y), Math.floor(hit.z))) ?? []).some((t) => t.closestPointToPoint(hit, q).distanceTo(hit) <= far)) holes.push(hit.toArray().map((v) => v.toFixed(2)).join(' '));
    }
  });
  expect(rays).toBeGreaterThan(5000);
  expect(holes, holes.length + ' of ' + rays).toEqual([]);
});

it('draws a floor under everybody: a surface within 2 cm of every node, spawn and item', () => {
  const geos = buildMapGeometry(meridian, { cell: 1 }), up: Triangle[] = [];
  for (const g of geos.values()) {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), at = (i: number): Vector3 => new Vector3().fromBufferAttribute(p, g.index!.getX(i));
    for (let i = 0; i < g.index!.count; i += 3) if (n.getY(g.index!.getX(i)) > 0.8) up.push(new Triangle(at(i), at(i + 1), at(i + 2)));
    g.dispose();
  }
  // On the stairs a body rests with its upper edge on the slope of the collider: 30 cm times its rise above the drawn step.
  const onStairs = (y: number): number => (y > 0.02 && y < 2.6 || y > 2.8 && y < 5.3 ? 0.27 : 0.03);
  const spots = [
    ...generateNavGraph(meridian, col).nodes.map((n) => [...n.pos.toArray(), onStairs(n.pos.y)] as const),
    ...[...meridian.spawns, ...meridian.pickups].map((s) => [...s.pos, 0.025] as const),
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
  const nodes = generateNavGraph(meridian, col).nodes;
  for (const p of fine) {
    if (p.slot !== 'trim' && p.slot !== 'accent') continue;
    const s = p.box.getSize(new Vector3()), c = p.box.getCenter(new Vector3());
    if (p.tint <= 0.62 || s.y < 0.25 || Math.max(s.x, s.z) < 0.25) continue;
    const near = nodes.find((n) => c.y > n.pos.y + 0.4 && c.y < n.pos.y + 1.7 && Math.hypot(c.x - n.pos.x, c.z - n.pos.z) < 3);
    if (near) throw Error(`Glare ${p.tint.toFixed(2)} at ${c.toArray().map((q) => q.toFixed(1))} size ${s.toArray().map((q) => q.toFixed(2))} beside ${near.pos.toArray()}`);
  }
});

it('puts no lamp inside a wall', () => {
  for (const l of meridian.lights) expect(solid.testBox(new Vector3(...l.pos), new Vector3(0.02, 0.02, 0.02)), String(l.pos)).toBe(false);
});
