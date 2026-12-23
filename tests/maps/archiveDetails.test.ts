import { Box3, Triangle, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { archive } from '../../src/maps/archive';
import { HULL_HALF_WIDTH, HULL_HEIGHT, PLAYER_EYE_MAX } from '../../src/config/constants';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { generateNavGraph } from '../../src/ai/navgraph/generate';
import { archiveDetails } from '../../src/maps/builders/archiveDetails';
import { buildColliders } from '../../src/maps/builders/colliders';
import { buildMapGeometry, buildSolidWorld, countTriangles } from '../../src/maps/builders/geometry';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { World } from '../../src/sim/World';
import { place } from '../sim/testWorld';

const col = new CollisionWorld(buildColliders(archive));
interface Part { box: Box3; tris: Triangle[]; slot: string; tint: number }
const touches = (p: Part, b: Box3): boolean => p.box.intersectsBox(b) && p.tris.some((t) => b.intersectsTriangle(t));

function parts(fine: boolean): Part[] {
  const out: Part[] = [];
  archiveDetails(archive, (slot, tint, points, tints) => {
    const v = points.map((p) => new Vector3(...p));
    // Perceived brightness of what the face emits, averaged over its corners.
    const luma = (t: readonly number[]): number => 0.21 * t[0]! + 0.72 * t[1]! + 0.07 * t[2]!;
    const base = slot === 'trim' ? [0.7, 0.46, 0.24] : slot === 'pad' ? [0.07, 0.09, 0.15] : slot === 'accent' ? [0.05, 0.16, 1] : [1, 1, 1]; // colour of the unlit slots
    const all = (tints ?? [tint]).map((t) => t.map((c, i) => c * base[i]!));
    out.push({ slot, tint: all.reduce((a, t) => a + luma(t), 0) / all.length, box: new Box3().setFromPoints(v), tris: v.slice(2).map((c, i) => new Triangle(v[0], v[i + 1], c)) });
  }, fine);
  return out;
}
const fine = parts(true);
const all = [...fine, ...parts(false)];

it('stays below the static budget with a reserve: 55,000 / 35,000 triangles, at most ten finite batches', () => {
  for (const [cell, max] of [[1, 55_000], [2, 35_000]] as const) {
    const geos = buildMapGeometry(archive, { cell, cull: true });
    expect(geos.size).toBeLessThanOrEqual(10);
    expect(countTriangles(geos)).toBeLessThanOrEqual(max);
    for (const geo of geos.values()) {
      for (const attr of Object.values(geo.attributes)) expect(attr.array.every(Number.isFinite)).toBe(true);
      geo.dispose();
    }
  }
});

it('keeps everything but the reef and the whales inside the dome and the four studies', () => {
  const outline = new Box3(new Vector3(-22.6, -2.1, -22.6), new Vector3(22.6, 18.4, 22.6));
  for (const p of all) {
    if (outline.containsBox(p.box)) continue;
    const near = Math.min(...p.tris.flatMap((t) => [t.a, t.b, t.c]).map((v) => Math.hypot(v.x, v.z)));
    if (p.slot !== 'pad' || near < 30) throw Error('Out of the outline ' + JSON.stringify(p.box));
  }
});

it('does not reach into the walking space of any navigation node', () => {
  for (const n of generateNavGraph(archive, col).nodes) {
    const body = new Box3(new Vector3(n.pos.x - 0.1, n.pos.y + 0.09, n.pos.z - 0.1), new Vector3(n.pos.x + 0.1, n.pos.y + 2.12, n.pos.z + 0.1));
    const hit = all.find((p) => touches(p, body));
    if (hit) throw Error('Node ' + n.pos.toArray() + ' hits ' + hit.slot + ' ' + JSON.stringify(hit.box));
  }
});

it('keeps the 2.12 m head room of all six flights clear of decoration, centred and off centre', () => {
  const height = Math.max(HULL_HEIGHT, PLAYER_EYE_MAX + 0.12);
  const size = new Vector3(HULL_HALF_WIDTH * 2, height, HULL_HALF_WIDTH * 2), lift = new Vector3(0, height / 2, 0);
  const world = new World(archive, col, validateMatchConfig({ ...DEFAULT_MATCH, mapId: 'archive', botCount: 0, dummies: 0 }));
  world.start();
  world.match.phase = 'playing';
  const a = world.actors[0]!;
  archive.jumpPads.forEach((pad, i) => {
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

it('moves only the two whales: they live alone inside the animated volume, whole', () => {
  // Same volume as `levelSpin` in materials.ts for the dim slot of this arena.
  let faces = 0;
  for (const p of all) {
    if (p.slot !== 'pad') continue;
    const v = p.tris.flatMap((t) => [t.a, t.b, t.c]);
    const inside = v.filter((q) => q.y >= 6.5 && q.x * q.x + q.z * q.z >= 900).length;
    if (inside === 0) continue;
    expect(inside, 'face cut by the volume ' + JSON.stringify(p.box)).toBe(v.length);
    faces++;
  }
  expect(faces).toBeGreaterThan(60);
  expect(faces).toBeLessThan(300);
});

it('draws a floor under everybody: a surface within 2 cm of every node, spawn and item', () => {
  const geos = buildMapGeometry(archive, { cell: 1 }), up: Triangle[] = [];
  for (const g of geos.values()) {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), at = (i: number): Vector3 => new Vector3().fromBufferAttribute(p, g.index!.getX(i));
    for (let i = 0; i < g.index!.count; i += 3) if (n.getY(g.index!.getX(i)) > 0.9) up.push(new Triangle(at(i), at(i + 1), at(i + 2)));
    g.dispose();
  }
  const spots = [...generateNavGraph(archive, col).nodes.map((n) => n.pos.toArray()), ...archive.spawns.map((s) => s.pos), ...archive.pickups.map((s) => s.pos)];
  const flat = new Vector3(), onStairs = (y: number): boolean => ![-2, 0, 3, 4.5, 9].some((l) => Math.abs(l - y) < 0.02);
  for (const [x, y, z] of spots) {
    if (onStairs(y)) continue;
    const found = up.some((t) => {
      if (Math.min(t.a.y, t.b.y, t.c.y) < y - 0.02 || Math.max(t.a.y, t.b.y, t.c.y) > y + 0.1) return false;
      return t.containsPoint(flat.set(x + 0.004, t.a.y, z + 0.003));
    });
    expect(found, [x, y, z].join()).toBe(true);
  }
});

it('keeps lamps above the heads: nothing glaring stands upright at body height', () => {
  // Upright glowing faces between knee and eye level within three metres of a place where somebody stands.
  const nodes = generateNavGraph(archive, col).nodes;
  for (const p of fine) {
    if (p.slot !== 'trim' && p.slot !== 'accent' && p.slot !== 'pad') continue;
    const s = p.box.getSize(new Vector3()), c = p.box.getCenter(new Vector3());
    if (p.tint <= 0.62 || s.y < 0.25 || Math.max(s.x, s.z) < 0.25) continue;
    const near = nodes.find((n) => c.y > n.pos.y + 0.4 && c.y < n.pos.y + 1.7 && Math.hypot(c.x - n.pos.x, c.z - n.pos.z) < 3);
    if (near) throw Error(`Glare ${p.tint.toFixed(2)} at ${c.toArray().map((q) => q.toFixed(1))} size ${s.toArray().map((q) => q.toFixed(2))} beside ${near.pos.toArray()}`);
  }
});

it('puts no lamp inside a wall', () => {
  const solid = buildSolidWorld(archive);
  for (const l of archive.lights) expect(solid.testBox(new Vector3(...l.pos), new Vector3(0.02, 0.02, 0.02)), String(l.pos)).toBe(false);
});
