// Holograms of the random power-ups, one silhouette each: double chevron (damage), shield, drop (life drain), endless loop
// (ammo). Unlit like every pickup, so each facet carries its own shade; the instance colour gives the hue.
import { BufferAttribute, ExtrudeGeometry, LatheGeometry, Shape, TorusGeometry, Vector2, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PowerKind } from '../core/types';

/** Flat facets with a baked light from above and one side: position + colour, `tone` darkens a whole part. Disposes `src`. */
function faceted(src: BufferGeometry, tone = 1): BufferGeometry {
  const g = src.getIndex() === null ? src : src.toNonIndexed();
  if (g !== src) src.dispose();
  g.computeVertexNormals();
  const n = g.getAttribute('normal'), c = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) {
    const shade = Math.min(1, 0.62 + 0.3 * n.getY(i) + 0.22 * Math.abs(n.getZ(i)));
    c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = Math.max(0.3, shade) * tone;
  }
  g.setAttribute('color', new BufferAttribute(c, 3));
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  return g;
}

/** Plate with bevelled edges from an outline (x, y pairs), centred in depth. */
function plate(points: readonly number[], depth = 0.07): BufferGeometry {
  const s = new Shape();
  s.moveTo(points[0]!, points[1]!);
  for (let i = 2; i < points.length; i += 2) s.lineTo(points[i]!, points[i + 1]!);
  s.closePath();
  return new ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 1, steps: 1 }).translate(0, 0, -depth / 2);
}

/** About 0.6 m high, centred on the item. The caller owns the geometry. */
export function buildPowerModel(kind: PowerKind): BufferGeometry {
  switch (kind) {
    case 'powerDamage': {
      const chevron = (y: number): BufferGeometry => plate([-0.25, y - 0.12, 0, y + 0.1, 0.25, y - 0.12, 0.25, y + 0.02, 0, y + 0.24, -0.25, y + 0.02]);
      // Two crossed pairs: seen from the side a single plate would only be a bar.
      return merged([-0.17, 0.08].flatMap((y) => [faceted(chevron(y)), faceted(chevron(y).rotateY(Math.PI / 2))]));
    }
    case 'powerShield': return merged([
      faceted(plate([0, 0.31, 0.24, 0.21, 0.24, -0.04, 0.14, -0.21, 0, -0.32, -0.14, -0.21, -0.24, -0.04, -0.24, 0.21]), 0.55),
      faceted(plate([0, 0.2, 0.14, 0.13, 0.14, -0.04, 0, -0.2, -0.14, -0.04, -0.14, 0.13], 0.16), 1.1), // bright raised boss on both sides
    ]);
    case 'powerDrain': return faceted(new LatheGeometry([[0, -0.27], [0.12, -0.24], [0.2, -0.14], [0.21, -0.03], [0.14, 0.12], [0.05, 0.25], [0, 0.34]].map(([x, y]) => new Vector2(x, y)), 8));
    case 'powerAmmo': {
      const loop = (side: 1 | -1): BufferGeometry => new TorusGeometry(0.13, 0.05, 6, 14).scale(1.15, 1, 1).translate(side * 0.165, 0, 0);
      return merged([faceted(loop(-1)), faceted(loop(1))]);
    }
  }
}

function merged(parts: BufferGeometry[]): BufferGeometry {
  const g = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return g;
}
