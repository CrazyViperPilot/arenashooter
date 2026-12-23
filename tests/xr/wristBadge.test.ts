import { Color } from 'three';
import { describe, expect, it } from 'vitest';
import { wristBadgeGeometry } from '../../src/xr/wristBadge';

describe('wrist badge', () => {
  const base = 0x35d0ff, g = wristBadgeGeometry(base);

  it('stays on the dock and faces the reader', () => {
    g.computeBoundingBox();
    const b = g.boundingBox!;
    expect(b.max.x - b.min.x).toBeLessThan(0.17);
    expect(b.max.y - b.min.y).toBeLessThan(0.095);
    expect(b.min.z).toBeGreaterThan(-0.002); // top of the dock
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i += 3) {
      const area = (p.getX(i + 1) - p.getX(i)) * (p.getY(i + 2) - p.getY(i)) - (p.getX(i + 2) - p.getX(i)) * (p.getY(i + 1) - p.getY(i));
      expect(area).toBeGreaterThan(0);
    }
    expect(p.count / 3).toBeLessThan(60);
  });

  it('has the attributes of the controller model, so it can be merged into it', () => {
    expect(Object.keys(g.attributes).sort()).toEqual(['color', 'normal', 'position']);
  });

  it('vertex colours undo the colour of the shared material', () => {
    const c = g.getAttribute('color'), m = new Color(base);
    const seen = new Set<string>();
    for (let i = 0; i < c.count; i++) seen.add(new Color(c.getX(i) * m.r, c.getY(i) * m.g, c.getZ(i) * m.b).getHexString());
    expect([...seen].sort()).toEqual(['080c14', '35d0ff', 'aab8cc']);
  });
});
