// What is seen of the course: budgets, no floor without a picture and no picture without a floor.
import { describe, expect, it } from 'vitest';
import { buildMapGeometry } from '../../src/maps/builders/geometry';
import { DECKS, highline } from '../../src/maps/highline';
import { SkylineView } from '../../src/render/course/SkylineView';
import type { BufferGeometry } from 'three';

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
});
