// What is seen of the course: budgets, no floor without a picture and no picture without a floor.
import { describe, expect, it } from 'vitest';
import { buildMapGeometry } from '../../src/maps/builders/geometry';
import { CHECKPOINTS, DECKS, highline, PROPS } from '../../src/maps/highline';
import { SkylineView } from '../../src/render/course/SkylineView';
import type { BufferGeometry } from 'three';
import { BROAD, FAST, Pilot } from './pilot';

const triangles = (m: Map<string, BufferGeometry>): number => [...m.values()].reduce((n, g) => n + (g.index?.count ?? g.getAttribute('position').count) / 3, 0);

describe('looks of the course', () => {
  it('stays inside the static budgets together with the city', () => {
    const city = new SkylineView([0.78, 0.4, 0.44]).triangles;
    for (const [quality, cell, max] of [['balanced', 1, 60000], ['performance', 2, 38000]] as const) {
      const geo = buildMapGeometry(highline, { cell, cull: true }), all = triangles(geo) + city;
      console.log(`[highline] ${quality}: ${triangles(geo)} + city ${city} = ${all} triangles, ${geo.size + 1} draws`);
      expect(all).toBeLessThan(max);
      expect(geo.size + 1).toBeLessThanOrEqual(10);
    }
  });

  it('every deck shows a surface where it carries', () => {
    const pos = [...buildMapGeometry(highline).values()].map((g) => g.getAttribute('position'));
    for (const d of DECKS) {
      let near = 0;
      for (const p of pos) for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i) - d.y) < 0.03 && p.getX(i) > d.x0 - 0.02 && p.getX(i) < d.x1 + 0.02 && p.getZ(i) > d.z0 - 0.02 && p.getZ(i) < d.z1 + 0.02) near++;
      expect(near, JSON.stringify(d)).toBeGreaterThanOrEqual(4);
    }
  });

  it('furniture keeps clear of checkpoints, pads and both ways', () => {
    const away = (p: (typeof PROPS)[number], x: number, z: number): number => Math.hypot(Math.max(p.x0 - x, 0, x - p.x1), Math.max(p.z0 - z, 0, z - p.z1));
    for (const p of PROPS) {
      for (const { spawn: { pos } } of CHECKPOINTS) if (pos[1] > p.y - 1 && pos[1] < p.y + p.h) expect(away(p, pos[0], pos[2]), `${p.kind} at a checkpoint`).toBeGreaterThan(1);
      for (const { pos, radius } of highline.jumpPads) if (Math.abs(pos[1] - p.y) < 1) expect(away(p, pos[0], pos[2]), `${p.kind} at a pad`).toBeGreaterThan(radius + 0.5);
    }
    // Where two climbers really are, tick by tick: shoulders (0.3 m) and a hand's breadth more.
    for (const way of [FAST, BROAD]) {
      const p = new Pilot(way);
      for (let i = 0; i < 6000 && p.world.match.phase !== 'ended'; i++) {
        p.step();
        const { x, y, z } = p.me.pos;
        for (const o of PROPS) if (y > o.y - 1.8 && y < o.y + o.h && away(o, x, z) < 0.45) expect.fail(`${o.kind} in the way at ${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}`);
      }
      expect(p.world.match.phase).toBe('ended');
    }
  });
});
