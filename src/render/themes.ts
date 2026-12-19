// Theme table per ThemeId (ARCHITECTURE §4.16). `grey` is complete; the others are placeholders until M3/M4.
import type { SurfaceKind, ThemeId, Vec3T } from '../core/types';
import type { MatSlot } from '../maps/MapDef';

export type TexturePattern = 'plain' | 'panels' | 'grate' | 'hazard' | 'tiles' | 'grid';
export interface MaterialSpec { color: number; roughness: number; metalness: number; emissive?: number; emissiveIntensity?: number; pattern: TexturePattern }
export interface Theme {
  id: ThemeId;
  sky: { top: number; horizon: number; bottom: number; stars: boolean };
  fog: { color: number; near: number; far: number };
  hemi: { sky: number; ground: number; intensity: number };
  sun: { color: number; intensity: number; dir: Vec3T };
  accent: number; secondary: number; padColor: number;
  exposure: number;
  surfaces: Partial<Record<MatSlot, SurfaceKind>>; // footstep / impact sound per slot
  materials: Record<MatSlot, MaterialSpec>;
}

const SURFACES: Partial<Record<MatSlot, SurfaceKind>> = {
  floor: 'concrete', grate: 'grate', wall: 'concrete', metal: 'metal', dark: 'metal', trim: 'energy', accent: 'energy', hazard: 'metal', pad: 'energy',
};

const grey: Theme = {
  id: 'grey',
  sky: { top: 0x3a4658, horizon: 0x8a96a6, bottom: 0x2a2f38, stars: false },
  fog: { color: 0x8a96a6, near: 30, far: 90 },
  hemi: { sky: 0xdfe8f5, ground: 0x4a4f58, intensity: 1.0 },
  sun: { color: 0xffffff, intensity: 1.6, dir: [-0.4, 0.8, 0.45] },
  accent: 0x35d6ff, secondary: 0xffb347, padColor: 0x35ffa0,
  exposure: 1.0,
  surfaces: SURFACES,
  materials: {
    floor: { color: 0x9aa0a8, roughness: 0.9, metalness: 0.0, pattern: 'grid' },
    grate: { color: 0x70767e, roughness: 0.8, metalness: 0.2, pattern: 'grid' },
    wall: { color: 0x7d838c, roughness: 0.9, metalness: 0.0, pattern: 'grid' },
    metal: { color: 0x8a9098, roughness: 0.5, metalness: 0.6, pattern: 'grid' },
    dark: { color: 0x3c4046, roughness: 0.8, metalness: 0.3, pattern: 'grid' },
    trim: { color: 0x35d6ff, roughness: 0.5, metalness: 0.0, emissive: 0x35d6ff, emissiveIntensity: 1.0, pattern: 'plain' },
    accent: { color: 0xffb347, roughness: 0.6, metalness: 0.1, emissive: 0xffb347, emissiveIntensity: 0.6, pattern: 'grid' },
    hazard: { color: 0xe0c030, roughness: 0.8, metalness: 0.0, pattern: 'grid' },
    pad: { color: 0x35ffa0, roughness: 0.5, metalness: 0.0, emissive: 0x35ffa0, emissiveIntensity: 1.0, pattern: 'plain' },
  },
};

/** Placeholder theme: the grey greybox with another accent and fog tint (real palettes arrive with the arenas). */
function placeholder(id: ThemeId, accent: number, secondary: number, fog: number, stars: boolean): Theme {
  const materials = { ...grey.materials };
  materials.trim = { ...grey.materials.trim, color: accent, emissive: accent };
  materials.accent = { ...grey.materials.accent, color: secondary, emissive: secondary };
  return { ...grey, id, accent, secondary, fog: { ...grey.fog, color: fog }, sky: { ...grey.sky, horizon: fog, stars }, materials };
}

export const THEMES: Readonly<Record<ThemeId, Theme>> = {
  grey,
  foundry: placeholder('foundry', 0xff7a1a, 0xffd23a, 0x4a3026, false),
  reactor: placeholder('reactor', 0x35e0ff, 0x7aa8ff, 0x1c3342, false),
  spire: placeholder('spire', 0xb04aff, 0xff4ab0, 0x120c26, true),
  lobby: placeholder('lobby', 0x35d6ff, 0xffffff, 0x0a0c18, true),
};
