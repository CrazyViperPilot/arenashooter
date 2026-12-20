// Theme table per ThemeId (ARCHITECTURE §4.16, palettes §9.3–9.6). Intensities of hemi / sun are albedo-like multipliers
// (`Environment.apply` multiplies by π for three's physical lights). Albedos are lighter than the concept palette on
// purpose: the textures carry dark grooves and the baked AO darkens corners, so flat colours must not start near-black.
import type { SurfaceKind, ThemeId, Vec3T } from '../core/types';
import type { MatSlot } from '../maps/MapDef';

export type TexturePattern = 'plain' | 'panels' | 'grate' | 'hazard' | 'tiles' | 'grid';
/** Animated emissive style (shared uniforms, see `materials.ts`): slag flicker, rising core bands, slow pulse. */
export type LevelAnim = 'none' | 'slag' | 'core' | 'pulse';
export interface MaterialSpec { color: number; roughness: number; metalness: number; emissive?: number; emissiveIntensity?: number; pattern: TexturePattern }
export interface Theme {
  id: ThemeId;
  /** `dome`: draw the sky sphere (false for enclosed halls: saves a full-screen pass). `glow`: strength of the horizon band / nebula. `planet`: distant ringed gas giant. */
  sky: { top: number; horizon: number; bottom: number; stars: boolean; dome?: boolean; glow?: number; planet?: boolean };
  fog: { color: number; near: number; far: number };
  hemi: { sky: number; ground: number; intensity: number };
  sun: { color: number; intensity: number; dir: Vec3T };
  accent: number; secondary: number; padColor: number;
  exposure: number;
  /** Scale of the shared PMREM environment map (`Scene.environmentIntensity`); 0 disables image-based light. */
  envIntensity: number;
  /** Which animated emissive style the `trim` / `accent` slots use. */
  anim: LevelAnim;
  surfaces: Partial<Record<MatSlot, SurfaceKind>>; // footstep / impact sound per slot
  materials: Record<MatSlot, MaterialSpec>;
}

const SURFACES: Partial<Record<MatSlot, SurfaceKind>> = {
  floor: 'concrete', grate: 'grate', wall: 'concrete', metal: 'metal', dark: 'metal', trim: 'energy', accent: 'energy', hazard: 'metal', pad: 'energy',
};

const grey: Theme = {
  id: 'grey',
  sky: { top: 0x3a4658, horizon: 0x8a96a6, bottom: 0x2a2f38, stars: false, dome: true, glow: 0 },
  fog: { color: 0x8a96a6, near: 30, far: 90 },
  hemi: { sky: 0xdfe8f5, ground: 0x4a4f58, intensity: 0.9 },
  sun: { color: 0xffffff, intensity: 1.2, dir: [-0.4, -0.8, -0.45] },
  accent: 0x35d6ff, secondary: 0xffb347, padColor: 0x35ffa0,
  exposure: 1.0,
  envIntensity: 0.5,
  anim: 'none',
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

/** SLAGWORKS: smelting hall. Warm gunmetal, rust floor panels, amber trims, slag glow; hot haze fog, no sky (roofed). */
const foundry: Theme = {
  id: 'foundry',
  sky: { top: 0x2a1a12, horizon: 0x5a3220, bottom: 0x1a100a, stars: false, dome: false, glow: 0 },
  fog: { color: 0x3a2418, near: 26, far: 82 },
  hemi: { sky: 0xffd9b0, ground: 0x95683f, intensity: 0.8 },
  sun: { color: 0xffb878, intensity: 0.8, dir: [-0.35, -1, -0.25] },
  accent: 0xff8a1f, secondary: 0xffd27a, padColor: 0xffb347,
  exposure: 1.2,
  envIntensity: 0.7,
  anim: 'slag',
  surfaces: { ...SURFACES, floor: 'metal', wall: 'metal', grate: 'grate' },
  materials: {
    floor: { color: 0x553626, roughness: 0.78, metalness: 0.25, pattern: 'panels' },
    grate: { color: 0x707882, roughness: 0.55, metalness: 0.55, pattern: 'grate' },
    wall: { color: 0x5a5859, roughness: 0.7, metalness: 0.35, pattern: 'panels' },
    metal: { color: 0x8a8174, roughness: 0.42, metalness: 0.75, pattern: 'panels' },
    dark: { color: 0x4c525c, roughness: 0.65, metalness: 0.5, pattern: 'panels' },
    trim: { color: 0xff8a1f, roughness: 0.5, metalness: 0.0, emissive: 0xff8a1f, emissiveIntensity: 1.25, pattern: 'plain' },
    accent: { color: 0xffd27a, roughness: 0.5, metalness: 0.0, emissive: 0xffd27a, emissiveIntensity: 0.9, pattern: 'panels' },
    hazard: { color: 0xd8a818, roughness: 0.7, metalness: 0.1, pattern: 'hazard' },
    pad: { color: 0xffb347, roughness: 0.5, metalness: 0.0, emissive: 0xffb347, emissiveIntensity: 1.0, pattern: 'plain' },
  },
};

/** CRYO REACTOR: cold white alloy, cyan trims, bands that rise along the core. Roofed octagon, no sky. */
const reactor: Theme = {
  id: 'reactor',
  sky: { top: 0x0b1a24, horizon: 0x1c3342, bottom: 0x08121a, stars: false, dome: false, glow: 0 },
  fog: { color: 0x14303f, near: 30, far: 90 },
  hemi: { sky: 0xe0f4ff, ground: 0x7c9ab4, intensity: 0.55 },
  sun: { color: 0xe6f6ff, intensity: 0.4, dir: [-0.2, -1, -0.15] },
  accent: 0x3ee8ff, secondary: 0x9fdcff, padColor: 0x35ffa0,
  exposure: 1.0,
  envIntensity: 0.25,
  anim: 'core',
  surfaces: { ...SURFACES, floor: 'metal', wall: 'metal', grate: 'grate' },
  materials: {
    floor: { color: 0x66747f, roughness: 0.4, metalness: 0.25, pattern: 'tiles' },
    grate: { color: 0x6a7888, roughness: 0.5, metalness: 0.55, pattern: 'grate' },
    wall: { color: 0x7e8c9c, roughness: 0.5, metalness: 0.3, pattern: 'panels' },
    metal: { color: 0xa8b6c4, roughness: 0.32, metalness: 0.65, pattern: 'panels' },
    dark: { color: 0x586a7c, roughness: 0.55, metalness: 0.5, pattern: 'panels' },
    trim: { color: 0x3ee8ff, roughness: 0.5, metalness: 0.0, emissive: 0x3ee8ff, emissiveIntensity: 1.2, pattern: 'plain' },
    accent: { color: 0x9fdcff, roughness: 0.4, metalness: 0.0, emissive: 0x9fdcff, emissiveIntensity: 1.0, pattern: 'panels' },
    hazard: { color: 0xf0c830, roughness: 0.7, metalness: 0.1, pattern: 'hazard' },
    pad: { color: 0x35ffa0, roughness: 0.5, metalness: 0.0, emissive: 0x35ffa0, emissiveIntensity: 1.0, pattern: 'plain' },
  },
};

/** VOID SPIRE: graphite/violet platforms over a starfield, magenta glow edges, gold accents. */
const spire: Theme = {
  id: 'spire',
  sky: { top: 0x05030c, horizon: 0x3a1566, bottom: 0x0a0514, stars: true, dome: true, glow: 1, planet: true },
  fog: { color: 0x1a0e2e, near: 42, far: 115 },
  hemi: { sky: 0xd4b8ff, ground: 0x6a58a0, intensity: 0.65 },
  sun: { color: 0xffe2a8, intensity: 0.65, dir: [-0.45, -0.9, -0.3] },
  accent: 0xff3ec8, secondary: 0xffc857, padColor: 0xffc857,
  exposure: 1.05,
  envIntensity: 0.5,
  anim: 'pulse',
  surfaces: { ...SURFACES, floor: 'metal', wall: 'metal', grate: 'grate' },
  materials: {
    floor: { color: 0x413a60, roughness: 0.55, metalness: 0.35, pattern: 'panels' },
    grate: { color: 0x4a4268, roughness: 0.5, metalness: 0.55, pattern: 'grate' },
    wall: { color: 0x5a4890, roughness: 0.55, metalness: 0.35, pattern: 'panels' },
    metal: { color: 0x584e82, roughness: 0.4, metalness: 0.7, pattern: 'panels' },
    dark: { color: 0x4a3e78, roughness: 0.55, metalness: 0.5, pattern: 'panels' },
    trim: { color: 0xff3ec8, roughness: 0.5, metalness: 0.0, emissive: 0xff3ec8, emissiveIntensity: 1.3, pattern: 'plain' },
    accent: { color: 0xffc857, roughness: 0.5, metalness: 0.0, emissive: 0xffc857, emissiveIntensity: 1.0, pattern: 'panels' },
    hazard: { color: 0xf0c040, roughness: 0.7, metalness: 0.1, pattern: 'hazard' },
    pad: { color: 0xffc857, roughness: 0.5, metalness: 0.0, emissive: 0xffc857, emissiveIntensity: 1.0, pattern: 'plain' },
  },
};

/** Lobby: dark navy deck under a starfield with cyan rims. */
const lobby: Theme = {
  id: 'lobby',
  sky: { top: 0x04060f, horizon: 0x16254a, bottom: 0x070a16, stars: true, dome: true, glow: 0.7 },
  fog: { color: 0x0a1228, near: 18, far: 90 },
  hemi: { sky: 0xbcd4ff, ground: 0x2a3858, intensity: 0.95 },
  sun: { color: 0xd8ecff, intensity: 0.8, dir: [-0.3, -1, -0.5] },
  accent: 0x35d6ff, secondary: 0xffffff, padColor: 0x35d6ff,
  exposure: 1.05,
  envIntensity: 0.9,
  anim: 'none',
  surfaces: SURFACES,
  materials: {
    floor: { color: 0x6a7a98, roughness: 0.5, metalness: 0.35, pattern: 'panels' },
    grate: { color: 0x70809e, roughness: 0.5, metalness: 0.5, pattern: 'grate' },
    wall: { color: 0x6a7a98, roughness: 0.55, metalness: 0.3, pattern: 'panels' },
    metal: { color: 0x8a9ab8, roughness: 0.4, metalness: 0.7, pattern: 'panels' },
    dark: { color: 0x4a5878, roughness: 0.55, metalness: 0.5, pattern: 'panels' },
    trim: { color: 0x35d6ff, roughness: 0.5, metalness: 0.0, emissive: 0x35d6ff, emissiveIntensity: 1.2, pattern: 'plain' },
    accent: { color: 0xffffff, roughness: 0.5, metalness: 0.0, emissive: 0xffffff, emissiveIntensity: 0.8, pattern: 'panels' },
    hazard: { color: 0xf0c030, roughness: 0.7, metalness: 0.1, pattern: 'hazard' },
    pad: { color: 0x35d6ff, roughness: 0.5, metalness: 0.0, emissive: 0x35d6ff, emissiveIntensity: 1.0, pattern: 'plain' },
  },
};

export const THEMES: Readonly<Record<ThemeId, Theme>> = { grey, foundry, reactor, spire, lobby };
