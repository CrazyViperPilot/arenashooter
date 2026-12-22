import { Box3, Triangle, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { HULL_HALF_WIDTH, HULL_HEIGHT, PLAYER_EYE_MAX } from '../../src/config/constants';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { generateNavGraph } from '../../src/ai/navgraph/generate';
import { buildColliders } from '../../src/maps/builders/colliders';
import { buildMapGeometry, countTriangles } from '../../src/maps/builders/geometry';
import { templeDetails } from '../../src/maps/builders/templeDetails';
import { temple } from '../../src/maps/temple';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { World } from '../../src/sim/World';
import { place } from '../sim/testWorld';
import { standable } from './templeUsage';

const col = new CollisionWorld(buildColliders(temple));
interface Part { box: Box3; tris: Triangle[]; slot: string }

/** Exact test against the faces: the box around half an arch would fill the arch. */
const touches = (p: Part, b: Box3): boolean => p.box.intersectsBox(b) && p.tris.some((t) => b.intersectsTriangle(t));

function parts(fine: boolean): Part[] {
  const out: Part[] = [];
  templeDetails(temple, (slot, _, points) => {
    const v = points.map((p) => new Vector3(...p));
    out.push({ slot, box: new Box3().setFromPoints(v), tris: v.slice(2).map((c, i) => new Triangle(v[0], v[i + 1], c)) });
  }, fine);
  return out;
}
const all = [...parts(true), ...parts(false)];

it('meets the commissioned budget: 55,000 / 35,000 triangles, at most ten finite batches', () => {
  for (const [cell, max] of [[1, 55_000], [2, 35_000]] as const) {
    const geos = buildMapGeometry(temple, { cell, cull: true });
    expect(geos.size).toBeLessThanOrEqual(10);
    expect(countTriangles(geos)).toBeLessThanOrEqual(max);
    for (const geo of geos.values()) {
      for (const attr of Object.values(geo.attributes)) expect(attr.array.every(Number.isFinite)).toBe(true);
      geo.dispose();
    }
  }
});

it('stays inside the arena bounds', () => {
  const bounds = new Box3(new Vector3(...temple.bounds.min), new Vector3(...temple.bounds.max));
  for (const p of all) if (!bounds.containsBox(p.box)) throw Error('Out of bounds ' + JSON.stringify(p));
});

it('keeps the 2.12 m head room of all twelve flights clear of decoration, centred and off centre', () => {
  const height = Math.max(HULL_HEIGHT, PLAYER_EYE_MAX + 0.12);
  const size = new Vector3(HULL_HALF_WIDTH * 2, height, HULL_HALF_WIDTH * 2);
  const lift = new Vector3(0, height / 2, 0);
  const config = validateMatchConfig({ ...DEFAULT_MATCH, mapId: 'temple', botCount: 0, dummies: 0 });
  temple.jumpPads.forEach((pad, i) => {
    const route = new Box3().setFromPoints([new Vector3(...pad.pos), new Vector3(...pad.target)]).expandByScalar(3);
    route.max.y += pad.apex + height;
    const nearby = all.filter((p) => p.box.intersectsBox(route));
    for (let k = 0; k < 9; k++) {
      const r = k === 8 ? 0 : pad.radius * 0.9, w = (k * Math.PI) / 4;
      const world = new World(temple, col, config);
      world.start();
      world.match.phase = 'playing';
      const a = world.actors[0]!;
      place(a, ...standable(pad.pos, Math.cos(w) * r, Math.sin(w) * r));
      a.padLockUntil = a.padCooldownUntil = -1;
      let landed = false;
      for (let tick = 1; tick <= 200 && !landed; tick++) {
        const before = a.pos.clone();
        world.step();
        for (const t of [0.25, 0.5, 0.75, 1]) {
          const body = new Box3().setFromCenterAndSize(before.clone().lerp(a.pos, t).add(lift), size);
          const head = body.clone();
          body.min.y += 0.025; // paint under the feet is fine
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

it('does not reach into the walking space of any navigation node', () => {
  const nav = generateNavGraph(temple, col);
  for (const n of nav.nodes) {
    // Nodes stand 0.43 m from a wall at the closest: reliefs may be up to 0.3 m deep.
    const body = new Box3(new Vector3(n.pos.x - 0.1, n.pos.y + 0.05, n.pos.z - 0.1), new Vector3(n.pos.x + 0.1, n.pos.y + 2.12, n.pos.z + 0.1));
    const hit = all.find((p) => touches(p, body));
    if (hit) throw Error('Node ' + n.pos.toArray() + ' hits ' + hit.slot + ' ' + JSON.stringify(hit.box));
  }
});

it('turns only rotor and fan blades: nothing else glows inside the animated volumes', () => {
  // Same volumes as `levelSpin` in materials.ts. Glow slots only, the other materials never move.
  const inRotor = (p: Vector3): boolean => p.y > 13.05 && p.y < 14.55 && p.x * p.x + p.z * p.z < 40;
  let rotor = 0, fans = 0;
  templeDetails(temple, (slot, _, points) => {
    if (slot !== 'trim' && slot !== 'accent') return;
    const v = points.map((p) => new Vector3(...p));
    const inside = v.filter(inRotor).length;
    if (inside > 0) {
      expect(inside, 'face cut by the rotor volume').toBe(v.length);
      rotor++;
    }
    const spun = v.filter((p) => {
      const side = Math.abs(p.x) > Math.abs(p.z), far = Math.max(Math.abs(p.x), Math.abs(p.z));
      const along = side ? p.z + Math.sign(p.x) * 19 : p.x - Math.sign(p.z) * 19;
      return far > 21.05 && far < 21.47 && along * along + (p.y - 8.9) ** 2 < 3.4;
    }).length;
    if (spun > 0) {
      expect(spun, 'face cut by a fan volume').toBe(v.length);
      fans++;
    }
  }, true);
  expect(rotor).toBeGreaterThan(20);
  expect(fans).toBeGreaterThan(20);
});
