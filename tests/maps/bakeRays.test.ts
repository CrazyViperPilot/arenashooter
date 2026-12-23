import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { Rng } from '../../src/core/rng';
import { BakeRays } from '../../src/maps/builders/bakeRays';
import { buildSolidWorld } from '../../src/maps/builders/geometry';
import { MAPS } from '../../src/maps/registry';
import { createTrace } from '../../src/sim/collision/trace';

describe('rays of the light bake', () => {
  it('give the same result as the collision world, from any point and in any order', () => {
    for (const id of ['temple', 'caravan'] as const) {
      const map = MAPS[id], world = buildSolidWorld(map), rng = new Rng(7), rnd = () => rng.float(), tr = createTrace();
      const lamps = map.lights.map((l) => ({ x: l.pos[0], y: l.pos[1], z: l.pos[2], range: l.range }));
      const cone = [new Vector3(9, 20, -7), new Vector3(0, 24, 0), new Vector3(-30, 8, 14)];
      const rays = new BakeRays(world, 2.1, lamps, cone), from = new Vector3(), to = new Vector3(), dir = new Vector3();
      const free = (): number => world.traceRay(from, to, tr).fraction;
      let blocked = 0, wrong = 0;
      for (let i = 0; i < 3000; i++) {
        // Around the solids, where the vertices of an arena lie.
        const { min, max } = world.brushes[Math.floor(rnd() * world.brushes.length)]!;
        from.set(min.x - 1 + rnd() * (max.x - min.x + 2), min.y - 1 + rnd() * (max.y - min.y + 2), min.z - 1 + rnd() * (max.z - min.z + 2));
        rays.from(from.x, from.y, from.z);
        dir.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
        to.set(from.x + dir.x * 2.1, from.y + dir.y * 2.1, from.z + dir.z * 2.1);
        const short = free();
        if (short < 1) blocked++;
        if (rays.trace(dir.x, dir.y, dir.z) !== short) wrong++;
        cone.forEach((ray, k) => { to.copy(from).add(ray); if (rays.key(k) !== free()) wrong++; });
        const near = new Set(rays.inRange);
        lamps.forEach((l, n) => {
          to.set(l.x, l.y, l.z);
          if (from.distanceTo(to) >= l.range) return;
          if (!near.has(n) || rays.hidden(n, l.x, l.y, l.z) !== free() < 1) wrong++;
        });
      }
      expect(blocked).toBeGreaterThan(300);
      expect(wrong).toBe(0);
    }
  });
});
