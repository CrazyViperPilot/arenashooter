import { Box3, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { HULL_HALF_WIDTH, HULL_HEIGHT, PLAYER_EYE_MAX } from '../../src/config/constants';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { spire } from '../../src/maps/spire';
import { buildColliders } from '../../src/maps/builders/colliders';
import { buildMapGeometry, countTriangles } from '../../src/maps/builders/geometry';
import { spireDetails } from '../../src/maps/builders/spireDetails';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { World } from '../../src/sim/World';
import { place } from '../sim/testWorld';

const col = new CollisionWorld(buildColliders(spire));

it('keeps seven static batches, open bridges and the original solid count in both meshes', () => {
  expect(col.brushes).toHaveLength(43);
  expect(spire.lights).toHaveLength(17);
  for (const cell of [1, 2]) {
    const geos = buildMapGeometry(spire, { cell, cull: true });
    expect(geos.size).toBe(7);
    expect(countTriangles(geos)).toBeLessThanOrEqual(cell === 1 ? 60000 : 38000);
    const grate = geos.get('grate')!;
    const normal = grate.getAttribute('normal');
    for (let i = 0; i < normal.count; i++) if (normal.getY(i) !== 1) throw Error('Vertical grating');
    for (const geo of geos.values()) {
      for (const attr of Object.values(geo.attributes)) expect(attr.array.every(Number.isFinite)).toBe(true);
      geo.dispose();
    }
  }
});

it('limits decoration on all eight spans to flush paint, even on the open sides', () => {
  const spans = spire.prims.flatMap((p) =>
    p.kind === 'box' && p.mat === 'grate' ? [new Box3(new Vector3(...p.min), new Vector3(...p.max))] : [],
  );
  expect(spans).toHaveLength(8);
  for (const fine of [true, false]) {
    const marked = new Set<Box3>();
    spireDetails(
      spire,
      (slot, _, points) => {
        for (const [x, y, z] of points) {
          const p = new Vector3(x, 0, z);
          for (const span of spans) {
            if (span.distanceToPoint(p) > 0.1) continue;
            if (y > 0.025) throw Error('Protrusion at ' + [x, y, z]);
            if (slot === 'accent' && y > 0 && span.containsPoint(p)) marked.add(span);
          }
        }
      },
      fine,
    );
    expect(marked.size).toBe(8);
  }
});

it('clears all six swept VR envelopes and reproduces the first landing ticks from 59e7015', () => {
  const bounds = new Box3(new Vector3(...spire.bounds.min), new Vector3(...spire.bounds.max));
  const parts: Box3[] = [];
  for (const fine of [false, true]) {
    spireDetails(
      spire,
      (_, __, points) => {
        const part = new Box3().setFromPoints(points.map((p) => new Vector3(...p)));
        if (!bounds.containsBox(part)) throw Error('Out of bounds ' + JSON.stringify(part));
        parts.push(part);
      },
      fine,
    );
  }
  expect(parts.length).toBeGreaterThan(0);
  const height = Math.max(HULL_HEIGHT, PLAYER_EYE_MAX + 0.12);
  const half = new Vector3(HULL_HALF_WIDTH, height / 2, HULL_HALF_WIDTH);
  const offset = new Vector3(0, half.y, 0);
  const config = validateMatchConfig({ ...DEFAULT_MATCH, mapId: 'spire', botCount: 0, dummies: 0 });
  for (const pad of spire.jumpPads) {
    const rail = pad.target[1] === 11;
    const target = new Vector3(...pad.target);
    const corridor = new Box3().setFromPoints([new Vector3(...pad.pos), target]).expandByScalar(1);
    corridor.max.y += pad.apex + height;
    const nearby = parts.filter((p) => p.intersectsBox(corridor));
    const world = new World(spire, col, config);
    world.start();
    world.match.phase = 'playing';
    const a = world.actors[0];
    place(a, ...pad.pos);
    a.padLockUntil = a.padCooldownUntil = -1;
    let peak = -Infinity;
    for (let tick = 1; tick <= 150; tick++) {
      const before = a.pos.clone();
      world.step();
      peak = Math.max(peak, a.pos.y);
      const swept = new Box3().setFromPoints([before, a.pos]).expandByVector(half).translate(offset);
      if (!corridor.containsBox(swept)) throw Error('Left pad corridor ' + pad.pos);
      // Allow only the thin paint layer at the feet. Test actual solids
      // separately with the extra height above the physical body.
      const hit = nearby.find((p) => p.max.y > swept.min.y + 0.025 && swept.intersectsBox(p));
      if (hit) throw Error('Pad ' + pad.pos + ' at tick ' + tick + ' hits ' + JSON.stringify(hit));
      const head = swept.clone();
      head.min.y += HULL_HEIGHT;
      if (col.testBox(head.getCenter(new Vector3()), head.getSize(new Vector3()).multiplyScalar(0.5))) {
        throw Error('Head collision at ' + pad.pos + ' on tick ' + tick);
      }
      if (a.grounded && a.padCooldownUntil >= 0) break;
    }
    expect(world.tick).toBe(rail ? 101 : 74);
    expect(a.grounded && a.alive).toBe(true);
    expect(peak).toBeCloseTo(rail ? 15.0005 : 8.000306, 5);
    expect(a.pos.distanceTo(target)).toBeLessThan(0.002);
  }
});
