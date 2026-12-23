import { Group, type ShaderMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { buildColliders } from '../../src/maps/builders/colliders';
import { buildMapGeometry } from '../../src/maps/builders/geometry';
import { MAPS } from '../../src/maps/registry';
import { BotShadows, COVER } from '../../src/render/BotShadows';
import { ARENAS } from '../balance/harness';

/** Up-facing drawn area (m²) lying 0.5 to 50 mm above the collision floor below it, and the part of it that contact shadows clear. */
function plates(id: (typeof ARENAS)[number]): { all: number; cleared: number } {
  const floors = buildColliders(MAPS[id]);
  let all = 0, cleared = 0;
  for (const geo of buildMapGeometry(MAPS[id], { cell: 1, cull: true }).values()) {
    const p = geo.getAttribute('position').array, ix = geo.getIndex()!.array;
    for (let i = 0; i < ix.length; i += 3) {
      const a = ix[i]! * 3, b = ix[i + 1]! * 3, c = ix[i + 2]! * 3, y = p[a + 1]!;
      const up = (p[b + 2]! - p[a + 2]!) * (p[c]! - p[a]!) - (p[b]! - p[a]!) * (p[c + 2]! - p[a + 2]!);
      if (up <= 1e-6 || Math.abs(p[b + 1]! - y) > 1e-4 || Math.abs(p[c + 1]! - y) > 1e-4) continue;
      const x = (p[a]! + p[b]! + p[c]!) / 3, z = (p[a + 2]! + p[b + 2]! + p[c + 2]!) / 3;
      let h = Infinity;
      for (const { min, max } of floors) if (x > min.x && x < max.x && z > min.z && z < max.z && y - max.y > -0.0005) h = Math.min(h, y - max.y);
      if (h < 0.0005 || h > 0.05) continue;
      all += up / 2;
      if (h < COVER) cleared += up / 2;
    }
  }
  return { all, cleared };
}

describe('contact shadows on floor detail', () => {
  it('clear the plates, puddles and marks that lie above the collision floor', () => {
    let all = 0, cleared = 0;
    for (const id of ARENAS) { const r = plates(id); all += r.all; cleared += r.cleared; }
    expect(all).toBeGreaterThan(1000); // the case is common: about 3,000 m² in seven arenas
    expect(cleared / all).toBeGreaterThan(0.97);
  });

  it('are pulled along the line of sight, so their place in the picture does not change', () => {
    const shader = (new BotShadows(new Group()).mesh.material as ShaderMaterial).vertexShader;
    expect(shader).toContain('p.xyz *= 1.0 - min(0.032 / max(eye, 0.001), 0.05)');
  });
});
