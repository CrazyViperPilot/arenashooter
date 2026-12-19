// One material per MatSlot per theme and quality preset, cached (ARCHITECTURE §2.4 rule 7).
import { Color, MeshBasicMaterial, MeshLambertMaterial, MeshStandardMaterial } from 'three';
import type { Material } from 'three';
import type { Settings } from '../config/settings';
import type { ThemeId } from '../core/types';
import type { MatSlot } from '../maps/MapDef';
import { getTexture } from './textures';
import { THEMES } from './themes';
import type { MaterialSpec } from './themes';

export type Quality = Settings['quality'];
export const MAT_SLOTS: readonly MatSlot[] = ['floor', 'grate', 'wall', 'metal', 'dark', 'trim', 'accent', 'hazard', 'pad'];

const cache = new Map<string, Record<MatSlot, Material>>();

function makeMaterial(slot: MatSlot, spec: MaterialSpec, quality: Quality): Material {
  const map = spec.pattern === 'plain' ? null : getTexture(spec.pattern);
  // Glow slots and pad discs are unlit.
  if (slot === 'trim' || slot === 'pad') {
    return new MeshBasicMaterial({ color: new Color(spec.color), vertexColors: true });
  }
  if (quality === 'performance') {
    const m = new MeshLambertMaterial({ color: new Color(spec.color), map, vertexColors: true });
    if (spec.emissive !== undefined) {
      m.emissive = new Color(spec.emissive);
      m.emissiveIntensity = spec.emissiveIntensity ?? 1;
    }
    return m;
  }
  const m = new MeshStandardMaterial({ color: new Color(spec.color), roughness: spec.roughness, metalness: spec.metalness, map, vertexColors: true });
  if (spec.emissive !== undefined) {
    m.emissive = new Color(spec.emissive);
    m.emissiveIntensity = spec.emissiveIntensity ?? 1;
  }
  return m;
}

/** Shared level materials for a theme; the same objects are returned for repeated calls. Do not dispose them from views. */
export function getLevelMaterials(themeId: ThemeId, quality: Quality): Readonly<Record<MatSlot, Material>> {
  const key = `${themeId}:${quality}`;
  let set = cache.get(key);
  if (!set) {
    const theme = THEMES[themeId];
    const out = {} as Record<MatSlot, Material>;
    for (const slot of MAT_SLOTS) out[slot] = makeMaterial(slot, theme.materials[slot], quality);
    set = out;
    cache.set(key, set);
  }
  return set;
}

export function disposeLevelMaterials(): void {
  for (const set of cache.values()) for (const m of Object.values(set)) m.dispose();
  cache.clear();
}
