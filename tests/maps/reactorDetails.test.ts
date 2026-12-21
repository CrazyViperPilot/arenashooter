import { expect, it } from 'vitest';
import { Box3, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { HULL_HALF_WIDTH, HULL_HEIGHT, PLAYER_EYE_MAX, SIM_DT } from '../../src/config/constants';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { reactor } from '../../src/maps/reactor';
import { buildColliders } from '../../src/maps/builders/colliders';
import { reactorDetails } from '../../src/maps/builders/reactorDetails';
import { buildMapGeometry, countTriangles } from '../../src/maps/builders/geometry';
import { World } from '../../src/sim/World';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { placeRigAtSpawn } from '../../src/sim/tracking';

const col = new CollisionWorld(buildColliders(reactor));

it('keeps seven batches, the same lights and brushes, and grating only on walking faces', () => {
  expect(col.brushes.length).toBe(60);
  expect(reactor.lights.length).toBe(35);
  for (const cell of [1, 2]) {
    const geos = buildMapGeometry(reactor, { cell, cull: true });
    expect(geos.size).toBe(7);
    expect(countTriangles(geos)).toBeLessThanOrEqual(cell === 1 ? 60000 : 38000);
    // Radial sightlines must meet the opaque jacket even between clamps.
    // Probe half-facets too, away from the shared edge of two triangles.
    const liner = new Mesh(geos.get('dark')!, new MeshBasicMaterial());
    const ray = new Raycaster();
    for (let i = 0; i < 48; i++) {
      const t = ((i + 0.25) * Math.PI) / 24;
      ray.ray.direction.set(-Math.cos(t), 0, -Math.sin(t));
      for (const y of [-1.32, 1.6, 5.6, 6.93]) {
        ray.ray.origin.copy(ray.ray.direction).multiplyScalar(-5.2);
        ray.ray.origin.y = y;
        const hit = ray.intersectObject(liner, false)[0];
        expect(hit.distance).toBeLessThan(1.01);
      }
    }
    liner.material.dispose();
    const normals = geos.get('grate')!.getAttribute('normal');
    for (let i = 0; i < normals.count; i++) if (normals.getY(i) !== 1) throw Error('Grating on a non-tread face');
    for (const g of geos.values()) {
      for (const a of Object.values(g.attributes)) expect(a.array.every(Number.isFinite)).toBe(true);
      g.dispose();
    }
  }
});

it('keeps manufactured faces clear of all four swept player hulls from launch to landing', () => {
  const limits = new Box3(new Vector3(...reactor.bounds.min), new Vector3(...reactor.bounds.max));
  const parts: Box3[] = [];
  for (const fine of [false, true]) {
    reactorDetails((_slot, _tint, points) => {
      const part = new Box3().setFromPoints(points.map((p) => new Vector3(...p)));
      if (!limits.containsBox(part)) throw Error('Out of bounds: ' + JSON.stringify(part));
      parts.push(part);
    }, fine);
  }
  expect(parts.length).toBeGreaterThan(0);
  // Include tracked eyes at the configured maximum and 12 cm above
  // them for the top of the headset. The real hull is 1.7 m high.
  const height = Math.max(HULL_HEIGHT, PLAYER_EYE_MAX + 0.12);
  const hull = new Vector3(HULL_HALF_WIDTH, height / 2, HULL_HALF_WIDTH);
  const config = validateMatchConfig({ ...DEFAULT_MATCH, botCount: 0, dummies: 0 });
  for (const pad of reactor.jumpPads) {
    const corridor = new Box3().setFromPoints([new Vector3(...pad.pos), new Vector3(...pad.target)]);
    corridor.expandByScalar(1);
    corridor.max.y += pad.apex + height;
    const nearby = parts.filter((part) => corridor.intersectsBox(part));
    const world = new World(reactor, col, config);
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
    let flightTicks = 0;
    for (let tick = 0; tick < 4 / SIM_DT; tick++) {
      const before = a.pos.clone();
      world.step();
      flightTicks++;
      peak = Math.max(peak, a.pos.y + HULL_HEIGHT);
      const swept = new Box3().setFromPoints([before, a.pos]).expandByVector(hull);
      swept.translate(new Vector3(0, hull.y, 0));
      if (!corridor.containsBox(swept)) throw Error('Pad left search corridor');
      // A landing may touch flush paint and seams on the top surface.
      const hit = nearby.find((part) => part.max.y > swept.min.y + 0.025 && swept.intersectsBox(part));
      if (hit) throw Error('Pad ' + pad.pos + ' tick ' + tick + ' hits ' + JSON.stringify(hit));
      if (a.grounded && a.padCooldownUntil >= 0) break;
    }
    // Measured at d48e3a2. On the first grounded tick the ground probe
    // can still leave the actor slightly above the exact floor plane.
    const fromTrench = pad.pos[1] < 0;
    expect(flightTicks).toBe(fromTrench ? 78 : 87);
    expect(a.grounded).toBe(true);
    expect(peak).toBeCloseTo(pad.target[1] + pad.apex + HULL_HEIGHT, 2);
    expect(a.pos.distanceTo(new Vector3(...pad.target))).toBeCloseTo(fromTrench ? 0.08108 : 0.02325, 4);
  }
});
