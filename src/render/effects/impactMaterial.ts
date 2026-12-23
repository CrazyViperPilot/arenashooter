// What a shot looks like when it hits (package 8). The simulation only knows metal / grate / energy, which also selects
// impact and footstep sounds and must not change. The arena materials are richer: this lookup finds the primitive under an
// impact point and classifies its visible finish. Presentation only; runs once per impact, allocation-free.
import type { SurfaceKind } from '../../core/types';
import type { MapDef, MatSlot, Prim } from '../../maps/MapDef';
import { THEMES } from '../themes';

export type ImpactMaterial = 'metal' | 'ceramic' | 'deck' | 'concrete' | 'energy';

const EPS = 0.08; // metres: hits stop TRACE_EPSILON off the plane; clad surfaces sit a little outside their collider

/** True when (x, y, z) lies on or inside the collider of `p` (within EPS). */
function touches(p: Prim, x: number, y: number, z: number): boolean {
  switch (p.kind) {
    case 'box': case 'ramp': case 'stairs':
      return x >= p.min[0] - EPS && x <= p.max[0] + EPS && y >= p.min[1] - EPS && y <= p.max[1] + EPS && z >= p.min[2] - EPS && z <= p.max[2] + EPS;
    case 'cylinder': {
      const dx = x - p.base[0], dz = z - p.base[2], r = p.radius + EPS;
      return y >= p.base[1] - EPS && y <= p.base[1] + p.height + EPS && dx * dx + dz * dz <= r * r;
    }
    case 'obb': {
      const a = (p.yawDeg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
      const dx = x - p.center[0], dz = z - p.center[2];
      return Math.abs(y - p.center[1]) <= p.half[1] + EPS && Math.abs(c * dx - s * dz) <= p.half[0] + EPS && Math.abs(s * dx + c * dz) <= p.half[2] + EPS;
    }
    case 'prism': { // the box around it is close enough for a choice of dust
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const o of [p.a, p.b]) for (const v of o) {
        x0 = Math.min(x0, v[0]); x1 = Math.max(x1, v[0]); y0 = Math.min(y0, v[1]); y1 = Math.max(y1, v[1]); z0 = Math.min(z0, v[2]); z1 = Math.max(z1, v[2]);
      }
      return x >= x0 - EPS && x <= x1 + EPS && y >= y0 - EPS && y <= y1 + EPS && z >= z0 - EPS && z <= z1 + EPS;
    }
  }
}

function classify(map: MapDef, slot: MatSlot, up: boolean): ImpactMaterial {
  if (slot === 'trim' || slot === 'accent' || slot === 'pad') return 'energy';
  const pattern = THEMES[map.theme].materials[slot].pattern;
  if (pattern === 'tiles') return map.id === 'archive' ? 'concrete' : 'ceramic'; // stone flags there, not glazed tiles
  if (pattern === 'ashlar' || pattern === 'asphalt' || pattern === 'wood' || pattern === 'books') return 'concrete';
  if (pattern === 'grid') return slot === 'floor' || slot === 'wall' ? 'concrete' : 'metal';
  if (pattern === 'grate' || pattern === 'deck' || (up && (slot === 'floor' || slot === 'hazard'))) return 'deck';
  return 'metal';
}

/** Visible finish at an impact point with surface normal height `ny`; `surface` is the simulation's own answer (fallback). */
export function impactMaterialAt(map: MapDef | null, x: number, y: number, z: number, ny: number, surface: SurfaceKind | null): ImpactMaterial {
  if (surface === 'energy') return 'energy';
  if (map !== null) {
    const up = ny > 0.6;
    for (let i = map.prims.length - 1; i >= 0; i--) { // later primitives are details placed on top of earlier slabs
      const p = map.prims[i]!;
      if (p.collide === false || p.visible === false || !touches(p, x, y, z)) continue;
      return classify(map, !up && p.skirt !== undefined ? p.skirt : p.mat, up);
    }
  }
  return surface === 'grate' ? 'deck' : surface === 'concrete' ? 'concrete' : 'metal';
}
