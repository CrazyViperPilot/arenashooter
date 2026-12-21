import { expect, it } from 'vitest';
import { Box3, Vector3 } from 'three';
import { HULL_HALF_WIDTH, HULL_HEIGHT, SIM_DT } from '../../src/config/constants';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { foundry } from '../../src/maps/foundry';
import { buildColliders } from '../../src/maps/builders/colliders';
import { foundryDetails } from '../../src/maps/builders/foundryDetails';
import { buildMapGeometry, countTriangles } from '../../src/maps/builders/geometry';
import { World } from '../../src/sim/World';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { placeRigAtSpawn } from '../../src/sim/tracking';

const col = new CollisionWorld(buildColliders(foundry));

it('keeps eight batches, the same lights and brushes, and grating only on walking faces', () => {
  expect(col.brushes.length).toBe(101);
  expect(foundry.lights.length).toBe(27);
  for (const cell of [1, 2]) {
    const geos = buildMapGeometry(foundry, { cell, cull: true });
    expect(geos.size).toBe(8);
    expect(countTriangles(geos)).toBeLessThanOrEqual(cell === 1 ? 60000 : 38000);
    const normals = geos.get('grate')!.getAttribute('normal');
    for (let i = 0; i < normals.count; i++) if (normals.getY(i) !== 1) throw Error('Grating on a non-tread face');
    for (const g of geos.values()) {
      for (const a of Object.values(g.attributes)) expect(a.array.every(Number.isFinite)).toBe(true);
      g.dispose();
    }
  }
});

it('keeps manufactured faces clear of all four swept player hulls from launch to landing', () => {
  const limits = new Box3(new Vector3(...foundry.bounds.min), new Vector3(...foundry.bounds.max));
  const parts: Box3[] = [];
  for (const fine of [false, true]) {
    foundryDetails(
      foundry,
      (_slot, _tint, points) => {
        const part = new Box3().setFromPoints(points.map((p) => new Vector3(...p)));
        if (!limits.containsBox(part)) throw Error('Out of bounds: ' + JSON.stringify(part));
        parts.push(part);
      },
      fine,
    );
  }
  expect(parts.length).toBeGreaterThan(0);
  const hull = new Vector3(HULL_HALF_WIDTH, HULL_HEIGHT / 2, HULL_HALF_WIDTH);
  const config = validateMatchConfig({ ...DEFAULT_MATCH, botCount: 0, dummies: 0 });
  for (const pad of foundry.jumpPads) {
    const corridor = new Box3().setFromPoints([new Vector3(...pad.pos), new Vector3(...pad.target)]);
    corridor.expandByScalar(1);
    corridor.max.y += pad.apex + HULL_HEIGHT;
    const nearby = parts.filter((part) => corridor.intersectsBox(part));
    const world = new World(foundry, col, config);
    world.start();
    world.match.phase = 'playing';
    const a = world.actors[0];
    a.pos.set(...pad.pos);
    placeRigAtSpawn(a, a.pos, 0);
    a.prevPos.copy(a.pos);
    a.lastFreePos.copy(a.pos);
    a.vel.set(0, 0, 0);
    a.grounded = false;
    a.padLockUntil = a.padCooldownUntil = -1;
    let peak = -Infinity;
    for (let tick = 0; tick < 4 / SIM_DT; tick++) {
      const before = a.pos.clone();
      world.step();
      peak = Math.max(peak, a.pos.y + HULL_HEIGHT);
      const swept = new Box3().setFromPoints([before, a.pos]).expandByVector(hull);
      swept.translate(new Vector3(0, hull.y, 0));
      if (!corridor.containsBox(swept)) throw Error('Pad left search corridor');
      const hit = nearby.find((part) => swept.intersectsBox(part));
      if (hit) throw Error('Pad ' + pad.pos + ' tick ' + tick + ' hits ' + JSON.stringify(hit));
      if (a.grounded && a.padCooldownUntil >= 0) break;
    }
    expect(a.grounded).toBe(true);
    expect(peak).toBeCloseTo(pad.target[1] + pad.apex + HULL_HEIGHT, 2);
    expect(a.pos.distanceTo(new Vector3(...pad.target))).toBeLessThan(0.05);
  }
});
