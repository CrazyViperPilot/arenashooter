// Theme table per ThemeId (ARCHITECTURE §4.16, palettes §9.3–9.6). Intensities of hemi / sun are albedo-like multipliers
// (`Environment.apply` multiplies by π for three's physical lights). Albedos are lighter than the concept palette on
// purpose: the textures carry dark grooves and the baked AO darkens corners, so flat colours must not start near-black.
import type { SurfaceKind, ThemeId, Vec3T } from '../core/types';
import type { MatSlot } from '../maps/MapDef';

export type TexturePattern = 'alloy' | 'ashlar' | 'asphalt' | 'deck' | 'plain' | 'panels' | 'grate' | 'hazard' | 'tiles' | 'grid' | 'wood' | 'books';
/** Animated emissive style (shared uniforms, see `materials.ts`): slag flicker, rising core bands, slow pulse, wind along the ring, wet neon, caustics, ion engine, lava crust, falling snow, river and condors, floating candles. */
export type LevelAnim = 'none' | 'slag' | 'core' | 'pulse' | 'wind' | 'neon' | 'sea' | 'ion' | 'lava' | 'snow' | 'river' | 'candle';
export interface MaterialSpec { color: number; roughness: number; metalness: number; emissive?: number; emissiveIntensity?: number; pattern: TexturePattern }
export interface Theme {
  id: ThemeId;
  /** `dome`: draw the sky sphere (false for enclosed halls: saves a full-screen pass). `glow`: strength of the horizon band / nebula. `planet`: distant ringed gas giant. `city`: far towers above a sea of clouds. `sea`: deep water with light shafts. `dusk`: direction of a low sun over table mountains. `day`: direction of a morning sun over haze. `ash`: ash clouds lit from below, a vent in the middle open to the stars. `moon`: direction of a large moon among nebulae, over the roofs of a castle. */
  sky: { top: number; horizon: number; bottom: number; stars: boolean; dome?: boolean; glow?: number; planet?: boolean; city?: boolean; sea?: boolean; dusk?: Vec3T; ash?: boolean; aurora?: boolean; day?: Vec3T; noon?: Vec3T; moon?: Vec3T };
  /** How far the camera sees in metres (CAMERA_FAR without). */
  view?: number;
  fog: { color: number; near: number; far: number };
  hemi: { sky: number; ground: number; intensity: number };
  sun: { color: number; intensity: number; dir: Vec3T };
  accent: number; secondary: number; padColor: number;
  exposure: number;
  /** Linear reflected tint, short AO strength, key cone (metres, attenuation, spread) and fixture gain. */
  bake?: {
    base: Vec3T; ao: number; reach: number; shade: number; spread: number; gain: number;
    /** Daylit halls: tint of full shade, shade of faces turned from the sun (0..1) and brightness of ceilings (0.72 without). */
    cool?: Vec3T; away?: number; ceiling?: number;
    /** Tint that climbs with the height: factor at `from` metres and below, factor at `to` metres and above. */
    climb?: { from: number; to: number; low: Vec3T; high: Vec3T };
  };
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
  fog: { color: 0x935f49, near: 9, far: 64 },
  hemi: { sky: 0xd9e6ff, ground: 0xab775e, intensity: 0.51 },
  sun: { color: 0xcce5ff, intensity: 0.82, dir: [-0.34, -1, -0.18] },
  bake: { base: [0.71,0.74,0.82], ao: 0.68, reach: 8.5, shade: 0.83, spread: 0.23, gain: 1.22 },
  accent: 0xff8a1f, secondary: 0xffd27a, padColor: 0xffb347,
  exposure: 1.08,
  envIntensity: 0.29,
  anim: 'slag',
  surfaces: { ...SURFACES, floor: 'metal', wall: 'metal', grate: 'grate' },
  materials: {
    floor: { color: 0x825543, roughness: 0.65, metalness: 0.38, pattern: 'deck' },
    grate: { color: 0x666e79, roughness: 0.65, metalness: 0.46, pattern: 'grate' },
    wall: { color: 0x626771, roughness: 0.64, metalness: 0.4, pattern: 'panels' },
    metal: { color: 0x8a796d, roughness: 0.54, metalness: 0.62, pattern: 'panels' },
    dark: { color: 0x454d59, roughness: 0.64, metalness: 0.48, pattern: 'alloy' },
    trim: { color: 0xff7219, roughness: 0.5, metalness: 0.0, emissive: 0xff7219, emissiveIntensity: 0.32, pattern: 'plain' },
    accent: { color: 0xb9dcff, roughness: 0.5, metalness: 0.0, emissive: 0xb9dcff, emissiveIntensity: 0.5, pattern: 'plain' },
    hazard: { color: 0xd8a818, roughness: 0.7, metalness: 0.1, pattern: 'hazard' },
    pad: { color: 0xffb347, roughness: 0.5, metalness: 0.0, emissive: 0xffb347, emissiveIntensity: 1.0, pattern: 'plain' },
  },
};

/** CRYO REACTOR: cold white alloy, cyan trims, bands that rise along the core. Roofed octagon, no sky. */
const reactor: Theme = {
  id: 'reactor',
  sky: { top: 0x0b1a24, horizon: 0x1c3342, bottom: 0x08121a, stars: false, dome: false, glow: 0 },
  fog: { color: 0x566592, near: 10, far: 62 },
  hemi: { sky: 0xe3efff, ground: 0x817aaa, intensity: 0.45 },
  sun: { color: 0xe4f6ff, intensity: 0.68, dir: [-0.38, -1, 0.22] },
  bake: { base: [0.62,0.69,0.86], ao: 0.65, reach: 9.5, shade: 0.78, spread: 0.19, gain: 1.15 },
  accent: 0x3ee8ff, secondary: 0x9fdcff, padColor: 0x35ffa0,
  exposure: 1.0,
  envIntensity: 0.22,
  anim: 'core',
  surfaces: { ...SURFACES, floor: 'metal', wall: 'metal', grate: 'grate' },
  materials: {
    floor: { color: 0x65778a, roughness: 0.56, metalness: 0.28, pattern: 'tiles' },
    grate: { color: 0x627b92, roughness: 0.55, metalness: 0.43, pattern: 'grate' },
    wall: { color: 0xafc2d3, roughness: 0.48, metalness: 0.09, pattern: 'tiles' },
    metal: { color: 0x738b9e, roughness: 0.46, metalness: 0.46, pattern: 'alloy' },
    dark: { color: 0x384965, roughness: 0.61, metalness: 0.51, pattern: 'alloy' },
    // A pale ice base leaves room for saturated cyan, white and violet within the vertex colour budget.
    trim: { color: 0x9be2ff, roughness: 0.5, metalness: 0.0, emissive: 0x9be2ff, emissiveIntensity: 0.73, pattern: 'plain' },
    accent: { color: 0xffa23f, roughness: 0.4, metalness: 0.0, emissive: 0xffa23f, emissiveIntensity: 1.24, pattern: 'plain' },
    hazard: { color: 0xf0c830, roughness: 0.7, metalness: 0.1, pattern: 'hazard' },
    pad: { color: 0x35ffa0, roughness: 0.5, metalness: 0.0, emissive: 0x35ffa0, emissiveIntensity: 1.0, pattern: 'plain' },
  },
};

/** VOID SPIRE: graphite/violet platforms over a starfield, magenta glow edges, gold accents. */
const spire: Theme = {
  id: 'spire',
  sky: { top: 0x05030c, horizon: 0x301955, bottom: 0x0a0514, stars: true, dome: true, glow: 0.77, planet: true },
  fog: { color: 0x493573, near: 12, far: 79 },
  hemi: { sky: 0xd8d7ff, ground: 0xb29ade, intensity: 0.63 },
  sun: { color: 0xbddaff, intensity: 1.42, dir: [-0.84, -0.76, 0.37] },
  bake: { base: [0.89,0.84,1], ao: 0.65, reach: 26, shade: 0.76, spread: 0.09, gain: 1.05 },
  accent: 0xff3ec8, secondary: 0xffc857, padColor: 0xffc857,
  exposure: 1.04,
  envIntensity: 0.26,
  anim: 'pulse',
  surfaces: { ...SURFACES, floor: 'metal', wall: 'metal', grate: 'grate' },
  materials: {
    floor: { color: 0x51566a, roughness: 0.62, metalness: 0.32, pattern: 'deck' },
    grate: { color: 0x383c52, roughness: 0.68, metalness: 0.44, pattern: 'grate' },
    wall: { color: 0x585975, roughness: 0.57, metalness: 0.4, pattern: 'panels' },
    metal: { color: 0x747b91, roughness: 0.66, metalness: 0.46, pattern: 'alloy' },
    dark: { color: 0x39374d, roughness: 0.6, metalness: 0.5, pattern: 'alloy' },
    trim: { color: 0xf457d1, roughness: 0.5, metalness: 0.0, emissive: 0xf457d1, emissiveIntensity: 0.79, pattern: 'plain' },
    accent: { color: 0xffd29c, roughness: 0.5, metalness: 0.0, emissive: 0xffd29c, emissiveIntensity: 0.74, pattern: 'plain' },
    hazard: { color: 0xf0c040, roughness: 0.7, metalness: 0.1, pattern: 'hazard' },
    pad: { color: 0xffc857, roughness: 0.5, metalness: 0.0, emissive: 0xffc857, emissiveIntensity: 1.0, pattern: 'plain' },
  },
};

/** GALE TEMPLE: pale sandstone, patinated bronze and dark turbine steel in warm daylight. Jade (accent, pad) marks wind only. */
const temple: Theme = {
  id: 'temple',
  sky: { top: 0x3f7fae, horizon: 0xf3dcae, bottom: 0xb89a70, stars: false, dome: true, glow: 0.35 },
  fog: { color: 0xd8bf94, near: 14, far: 92 },
  hemi: { sky: 0xfff0dc, ground: 0xc4a884, intensity: 0.5 },
  sun: { color: 0xffe2ae, intensity: 1.15, dir: [-0.42, -1, -0.3] },
  bake: { base: [2.3, 2.06, 1.68], ao: 0.62, reach: 24, shade: 0.74, spread: 0.02, gain: 0.95, cool: [0.84, 1.0, 1.42], away: 0.66, ceiling: 0.62 },
  accent: 0x18b878, secondary: 0xffd9a0, padColor: 0x18b878,
  exposure: 1.0,
  envIntensity: 0.34,
  anim: 'wind',
  surfaces: { ...SURFACES, grate: 'grate' },
  materials: {
    floor: { color: 0x7f7a71, roughness: 0.82, metalness: 0.02, pattern: 'tiles' },
    grate: { color: 0x7d7a5c, roughness: 0.6, metalness: 0.45, pattern: 'grate' },
    wall: { color: 0xc4b08e, roughness: 0.9, metalness: 0.0, pattern: 'ashlar' },
    metal: { color: 0xa08c60, roughness: 0.44, metalness: 0.6, pattern: 'alloy' },
    dark: { color: 0x687074, roughness: 0.58, metalness: 0.5, pattern: 'alloy' },
    trim: { color: 0xffd9a0, roughness: 0.5, metalness: 0.0, emissive: 0xffd9a0, emissiveIntensity: 0.7, pattern: 'plain' },
    accent: { color: 0x18b878, roughness: 0.5, metalness: 0.0, emissive: 0x18b878, emissiveIntensity: 0.9, pattern: 'plain' },
    hazard: { color: 0x8c8c8c, roughness: 0.82, metalness: 0.0, pattern: 'plain' },
    pad: { color: 0x18b878, roughness: 0.5, metalness: 0.0, emissive: 0x18b878, emissiveIntensity: 1.0, pattern: 'plain' },
  },
};

/** RAIN DISTRICT: night-blue facades and wet asphalt, acid yellow neon, a few warm windows. Colour comes from the baked lamps. */
const district: Theme = {
  id: 'district',
  sky: { top: 0x070c1e, horizon: 0x2c3f70, bottom: 0x131c38, stars: false, dome: true, glow: 0.3, city: true },
  fog: { color: 0x24345c, near: 14, far: 96 },
  hemi: { sky: 0xc6d6ff, ground: 0x8794c8, intensity: 0.62 },
  sun: { color: 0xb4caff, intensity: 0.9, dir: [-0.46, -1, 0.34] },
  bake: { base: [0.42, 0.46, 0.6], ao: 0.7, reach: 14, shade: 0.45, spread: 0.16, gain: 2.1 },
  accent: 0xe6ff2a, secondary: 0xffb46a, padColor: 0xe6ff2a,
  exposure: 1.05,
  envIntensity: 0.42,
  anim: 'neon',
  surfaces: { ...SURFACES, metal: 'metal', dark: 'metal', grate: 'grate' },
  materials: {
    floor: { color: 0x4a5368, roughness: 0.5, metalness: 0.1, pattern: 'asphalt' },
    grate: { color: 0x5b6a86, roughness: 0.48, metalness: 0.45, pattern: 'grate' },
    wall: { color: 0x54617f, roughness: 0.62, metalness: 0.08, pattern: 'tiles' },
    metal: { color: 0x7284a0, roughness: 0.42, metalness: 0.5, pattern: 'alloy' },
    dark: { color: 0x36435e, roughness: 0.56, metalness: 0.4, pattern: 'alloy' },
    // A pale base: warm windows, cyan, coral and violet neon come from the vertex colours.
    trim: { color: 0xdac5d8, roughness: 0.5, metalness: 0.0, emissive: 0xdac5d8, emissiveIntensity: 0.5, pattern: 'plain' },
    accent: { color: 0xe6ff2a, roughness: 0.5, metalness: 0.0, emissive: 0xe6ff2a, emissiveIntensity: 0.95, pattern: 'plain' },
    hazard: { color: 0x8c8c8c, roughness: 0.6, metalness: 0.0, pattern: 'plain' },
    // Not a pad: dark windows, screens and still water, see `splitGlow` in builders/districtDetails.ts.
    pad: { color: 0xaaa6d0, roughness: 0.5, metalness: 0.0, emissive: 0xaaa6d0, emissiveIntensity: 0.2, pattern: 'plain' },
  },
};

/** SUNKEN ARCHIVE: pale stone, warm dark wood and brass under the deep sea; ultramarine from outside, reading lamps inside. */
const archive: Theme = {
  id: 'archive',
  sky: { top: 0x3270cc, horizon: 0x143a80, bottom: 0x06122c, stars: false, dome: true, glow: 0.4, sea: true },
  fog: { color: 0x2f4d8c, near: 14, far: 88 },
  hemi: { sky: 0xe4e8ff, ground: 0xb7a58c, intensity: 0.6 },
  sun: { color: 0xc4d6ff, intensity: 0.85, dir: [-0.3, -1, 0.36] },
  bake: { base: [0.5, 0.56, 0.74], ao: 0.66, reach: 15, shade: 0.6, spread: 0.2, gain: 1.75 },
  accent: 0x3f6fff, secondary: 0xffb562, padColor: 0x3f6fff,
  exposure: 1.05,
  envIntensity: 0.32,
  anim: 'sea',
  surfaces: { ...SURFACES, dark: 'concrete', hazard: 'concrete' },
  materials: {
    floor: { color: 0x827e78, roughness: 0.72, metalness: 0.02, pattern: 'tiles' },
    // Books: neutral cloth with the grain of their spines, coloured per vertex.
      grate: { color: 0x8c8c8c, roughness: 0.8, metalness: 0.0, pattern: 'books' },
    wall: { color: 0xb0a894, roughness: 0.85, metalness: 0.0, pattern: 'ashlar' },
    metal: { color: 0xb08a4c, roughness: 0.36, metalness: 0.62, pattern: 'plain' },
    dark: { color: 0x8a5f42, roughness: 0.62, metalness: 0.02, pattern: 'wood' },
    // Neutral base: warm lamps, dim water and the globe take their colour from the vertices.
    trim: { color: 0xffd3a0, roughness: 0.5, metalness: 0.0, emissive: 0xffd3a0, emissiveIntensity: 0.7, pattern: 'plain' },
    accent: { color: 0x3f6fff, roughness: 0.5, metalness: 0.0, emissive: 0x3f6fff, emissiveIntensity: 1.0, pattern: 'plain' },
    hazard: { color: 0x686868, roughness: 0.8, metalness: 0.0, pattern: 'plain' },
    // Not a pad: water, sea silhouettes and dark panes, see `tide`, `abyss` and `shoal` in builders/steelwork.ts.
    pad: { color: 0x9fb2e0, roughness: 0.5, metalness: 0.0, emissive: 0x9fb2e0, emissiveIntensity: 0.2, pattern: 'plain' },
  },
};

/** LAST CARAVAN: dark red rock, scorched white and graphite hull, low sun. Violet marks only what the ion engines light. */
const caravan: Theme = {
  id: 'caravan',
  sky: { top: 0x4a3a66, horizon: 0xf0873c, bottom: 0x7a3a26, stars: false, dome: true, glow: 0, dusk: [-0.94, 0.24, 0.234] },
  fog: { color: 0xc0714a, near: 16, far: 110 },
  hemi: { sky: 0xffe2cc, ground: 0xb8857a, intensity: 0.64 },
  sun: { color: 0xffb37a, intensity: 1.1, dir: [0.8646, -0.454, -0.2155] },
  bake: { base: [2.2, 1.9, 1.6], ao: 0.62, reach: 60, shade: 0.77, spread: 0.02, gain: 1.1, cool: [0.8, 0.9, 1.4], away: 0.7, ceiling: 0.62 },
  accent: 0xb25cff, secondary: 0xffb46a, padColor: 0xb25cff,
  exposure: 1.0,
  envIntensity: 0.3,
  anim: 'ion',
  surfaces: { ...SURFACES, metal: 'metal', dark: 'metal', grate: 'grate' },
  materials: {
    floor: { color: 0xa8683e, roughness: 0.92, metalness: 0.0, pattern: 'asphalt' },
    grate: { color: 0x8a6448, roughness: 0.8, metalness: 0.0, pattern: 'wood' },
    wall: { color: 0x783f30, roughness: 0.92, metalness: 0.0, pattern: 'asphalt' },
    metal: { color: 0xb8b2a6, roughness: 0.55, metalness: 0.25, pattern: 'panels' },
    dark: { color: 0x4c4a4e, roughness: 0.6, metalness: 0.4, pattern: 'alloy' },
    trim: { color: 0xffc48a, roughness: 0.5, metalness: 0.0, emissive: 0xffc48a, emissiveIntensity: 0.7, pattern: 'plain' },
    accent: { color: 0xb25cff, roughness: 0.5, metalness: 0.0, emissive: 0xb25cff, emissiveIntensity: 1.0, pattern: 'plain' },
    hazard: { color: 0x707070, roughness: 0.85, metalness: 0.0, pattern: 'plain' },
    pad: { color: 0xb25cff, roughness: 0.5, metalness: 0.0, emissive: 0xb25cff, emissiveIntensity: 1.0, pattern: 'plain' },
  },
};

/** DEEP CALDERA: black basalt, obsidian and scorched pale heat shields. Lit from the lake below: red at the shore, blue at the crown. */
const caldera: Theme = {
  id: 'caldera',
  sky: { top: 0x070b18, horizon: 0x2a2030, bottom: 0x1a0a08, stars: true, dome: true, glow: 0, ash: true },
  fog: { color: 0x2c2230, near: 14, far: 90 },
  hemi: { sky: 0xd4e0ff, ground: 0xc09488, intensity: 0.7 },
  sun: { color: 0xa8c4ff, intensity: 0.42, dir: [-0.35, -0.86, -0.37] },
  bake: { base: [0.66, 0.7, 0.8], ao: 0.7, reach: 14, shade: 0.42, spread: 0.12, gain: 1.2, cool: [0.8, 0.9, 1.16], away: 0.8, ceiling: 0.74, climb: { from: -1, to: 16, low: [1.1, 0.58, 0.4], high: [0.84, 1.02, 1.3] } },
  accent: 0x6cff3a, secondary: 0xffb070, padColor: 0x6cff3a,
  exposure: 1.05,
  envIntensity: 0.3,
  anim: 'lava',
  surfaces: { ...SURFACES, metal: 'metal', dark: 'metal', grate: 'grate' },
  materials: {
    floor: { color: 0x5a5a64, roughness: 0.8, metalness: 0.05, pattern: 'asphalt' },
    grate: { color: 0x6c6a70, roughness: 0.6, metalness: 0.4, pattern: 'grate' },
    wall: { color: 0x68686e, roughness: 0.66, metalness: 0.08, pattern: 'asphalt' },
    metal: { color: 0xc4bdb0, roughness: 0.55, metalness: 0.2, pattern: 'panels' },
    dark: { color: 0x4a4c54, roughness: 0.55, metalness: 0.45, pattern: 'alloy' },
    trim: { color: 0xdfe8ff, roughness: 0.5, metalness: 0.0, emissive: 0xdfe8ff, emissiveIntensity: 0.8, pattern: 'plain' },
    accent: { color: 0x6cff3a, roughness: 0.5, metalness: 0.0, emissive: 0x6cff3a, emissiveIntensity: 1.0, pattern: 'plain' },
    hazard: { color: 0x707070, roughness: 0.85, metalness: 0.0, pattern: 'plain' },
    // Not a pad: the lava (builders/calderaLava.ts), drawn by the branch of the level animation.
    pad: { color: 0xff6a24, roughness: 0.6, metalness: 0.0, emissive: 0xff6a24, emissiveIntensity: 1.0, pattern: 'plain' },
  },
};

/** FROST MERIDIAN: moonlit snow, dark granite, blue ice, copper with patina. Warm lamps show the shelters, gold the pads and edges. */
const meridian: Theme = {
  id: 'meridian',
  sky: { top: 0x050c22, horizon: 0x1d3a5c, bottom: 0x0d1c33, stars: true, dome: true, glow: 0, aurora: true },
  fog: { color: 0x1c3350, near: 16, far: 110 },
  hemi: { sky: 0xc6e2ff, ground: 0x8fa6c8, intensity: 0.62 },
  sun: { color: 0xbcd6ff, intensity: 0.62, dir: [0.5, -0.72, -0.48] },
  bake: { base: [0.6, 0.74, 0.92], ao: 0.72, reach: 16, shade: 0.5, spread: 0.1, gain: 1.15, cool: [0.72, 0.92, 1.1], away: 0.75, ceiling: 0.74 },
  accent: 0xffde26, secondary: 0xffbe78, padColor: 0xffde26,
  exposure: 1.05,
  envIntensity: 0.3,
  anim: 'snow',
  surfaces: { ...SURFACES, metal: 'metal', dark: 'metal', grate: 'concrete' },
  materials: {
    floor: { color: 0xc4cfdc, roughness: 0.86, metalness: 0.0, pattern: 'asphalt' }, // snow; with a dark tint bare rock
    grate: { color: 0x7fb6dc, roughness: 0.24, metalness: 0.05, pattern: 'asphalt' }, // ice
    wall: { color: 0x7a828e, roughness: 0.78, metalness: 0.04, pattern: 'ashlar' },
    metal: { color: 0xa8a49c, roughness: 0.5, metalness: 0.45, pattern: 'panels' },
    dark: { color: 0x545a66, roughness: 0.55, metalness: 0.45, pattern: 'alloy' },
    trim: { color: 0xffe0b8, roughness: 0.5, metalness: 0.0, emissive: 0xffe0b8, emissiveIntensity: 0.9, pattern: 'plain' },
    accent: { color: 0xffde26, roughness: 0.5, metalness: 0.0, emissive: 0xffde26, emissiveIntensity: 1.0, pattern: 'plain' },
    hazard: { color: 0x808080, roughness: 0.85, metalness: 0.0, pattern: 'plain' },
    pad: { color: 0xffde26, roughness: 0.5, metalness: 0.0, emissive: 0xffde26, emissiveIntensity: 1.0, pattern: 'plain' },
  },
};

/** CONDOR CANYON: a gorge in bright afternoon light. The beds of rock tell the height: dark schist at the river, green shale at the shelf, red walls, a pale rim. */
const canyon: Theme = {
  id: 'canyon',
  // `noon`: direction towards the sun, the same as the key below.
  sky: { top: 0x1f5fb4, horizon: 0xa9cdea, bottom: 0x9a7f74, stars: false, dome: true, glow: 0, noon: [-0.52, 0.7, 0.49] },
  view: 420,
  fog: { color: 0xa9c4dc, near: 26, far: 250 },
  hemi: { sky: 0xc4dcff, ground: 0xd8a884, intensity: 0.66 },
  sun: { color: 0xfff0d6, intensity: 1.5, dir: [0.52, -0.7, -0.49] },
  bake: { base: [1.34, 1.28, 1.18], ao: 0.55, reach: 40, shade: 0.5, spread: 0.02, gain: 1.1, cool: [0.84, 0.98, 1.3], away: 0.36, ceiling: 1.0 },
  accent: 0xf43cff, secondary: 0xffd9a0, padColor: 0xf43cff,
  exposure: 1.0,
  envIntensity: 0.28,
  anim: 'river',
  surfaces: { ...SURFACES, metal: 'metal', dark: 'metal', grate: 'grate' },
  materials: {
    floor: { color: 0xd8c4a4, roughness: 0.92, metalness: 0.0, pattern: 'asphalt' }, // sand, soil and the pale beds
    grate: { color: 0x9aa3a8, roughness: 0.5, metalness: 0.45, pattern: 'grate' },
    wall: { color: 0x94705c, roughness: 0.9, metalness: 0.0, pattern: 'asphalt' }, // the dark, green and red beds
    metal: { color: 0xc4c8c8, roughness: 0.42, metalness: 0.45, pattern: 'panels' },
    dark: { color: 0x4a5058, roughness: 0.55, metalness: 0.45, pattern: 'alloy' },
    trim: { color: 0xb49670, roughness: 0.5, metalness: 0.0, emissive: 0xb49670, emissiveIntensity: 1.0, pattern: 'plain' }, // dark enough for the condors, times 2.5 for the lamps
    accent: { color: 0xf43cff, roughness: 0.5, metalness: 0.0, emissive: 0xf43cff, emissiveIntensity: 1.0, pattern: 'plain' },
    hazard: { color: 0x808080, roughness: 0.85, metalness: 0.0, pattern: 'plain' },
    // Not a pad: the river and its fall (builders/canyonRiver.ts), moved by the branch of the level animation.
    pad: { color: 0x64bcbc, roughness: 0.5, metalness: 0.0, emissive: 0x64bcbc, emissiveIntensity: 1.0, pattern: 'plain' },
  },
};

/** SPELLWICK HALL: honey-coloured stone and dark oak in candlelight below a violet night sky. White moonlight marks pads and edges only. */
const academy: Theme = {
  id: 'academy',
  // `moon`: direction towards the moon, the same as the key below.
  sky: { top: 0x0a0b2c, horizon: 0x33296a, bottom: 0x0b0c22, stars: true, dome: true, glow: 0, moon: [-0.32, 0.6, -0.733] },
  fog: { color: 0x241f48, near: 18, far: 120 },
  hemi: { sky: 0xd2d0ff, ground: 0xb89a88, intensity: 0.62 },
  sun: { color: 0xc4ccff, intensity: 0.7, dir: [0.32, -0.6, 0.733] },
  bake: { base: [0.5, 0.5, 0.68], ao: 0.7, reach: 16, shade: 0.5, spread: 0.12, gain: 1.7, cool: [0.86, 0.86, 1.12], away: 0.72, ceiling: 0.7 },
  accent: 0xe6e2ff, secondary: 0xffb45c, padColor: 0xe6e2ff,
  exposure: 1.05,
  envIntensity: 0.28,
  anim: 'candle',
  surfaces: { ...SURFACES, dark: 'concrete', grate: 'concrete', hazard: 'concrete' },
  materials: {
    floor: { color: 0x928e88, roughness: 0.74, metalness: 0.02, pattern: 'ashlar' },
    grate: { color: 0x8c8c8c, roughness: 0.8, metalness: 0.0, pattern: 'books' },
    wall: { color: 0xb2a482, roughness: 0.88, metalness: 0.0, pattern: 'ashlar' },
    metal: { color: 0xa88c5c, roughness: 0.42, metalness: 0.55, pattern: 'alloy' },
    dark: { color: 0x7c553a, roughness: 0.64, metalness: 0.02, pattern: 'wood' },
    trim: { color: 0xc89a6c, roughness: 0.5, metalness: 0.0, emissive: 0xc89a6c, emissiveIntensity: 1.0, pattern: 'plain' }, // dark enough for wax, times 2.5 for the flames
    accent: { color: 0xe6e2ff, roughness: 0.5, metalness: 0.0, emissive: 0xe6e2ff, emissiveIntensity: 1.0, pattern: 'plain' },
    hazard: { color: 0x787878, roughness: 0.85, metalness: 0.0, pattern: 'plain' },
    // Not a pad: stained glass and brew, which take their colour from the vertices.
    pad: { color: 0x8a8a9a, roughness: 0.5, metalness: 0.0, emissive: 0x8a8a9a, emissiveIntensity: 1.0, pattern: 'plain' },
  },
};

/** Lobby: ready room of dark metal, lit by its own fixtures (baked), cyan light lines, stars behind the windows. */
const lobby: Theme = {
  id: 'lobby',
  sky: { top: 0x04060f, horizon: 0x16254a, bottom: 0x070a16, stars: true, dome: true, glow: 0.7 },
  fog: { color: 0x0a1228, near: 18, far: 90 },
  hemi: { sky: 0xc4d2ea, ground: 0x4a5464, intensity: 0.56 },
  sun: { color: 0xd8e6ff, intensity: 0.42, dir: [-0.3, -1, -0.5] },
  accent: 0x35d6ff, secondary: 0xffffff, padColor: 0x35d6ff,
  exposure: 1.05,
  bake: { base: [0.36, 0.4, 0.5], ao: 0.78, reach: 3, shade: 0.12, spread: 0.14, gain: 1.05, ceiling: 0.8 },
  envIntensity: 0.5,
  anim: 'none',
  surfaces: SURFACES,
  materials: {
    floor: { color: 0x4a525c, roughness: 0.42, metalness: 0.45, pattern: 'deck' },
    grate: { color: 0x5a6472, roughness: 0.5, metalness: 0.5, pattern: 'grate' },
    wall: { color: 0x575e68, roughness: 0.52, metalness: 0.35, pattern: 'alloy' },
    metal: { color: 0x7d8897, roughness: 0.38, metalness: 0.68, pattern: 'panels' },
    dark: { color: 0x424b59, roughness: 0.5, metalness: 0.5, pattern: 'alloy' },
    trim: { color: 0x35d6ff, roughness: 0.5, metalness: 0.0, emissive: 0x35d6ff, emissiveIntensity: 1.2, pattern: 'plain' },
    accent: { color: 0xffffff, roughness: 0.5, metalness: 0.0, emissive: 0xffffff, emissiveIntensity: 0.8, pattern: 'plain' },
    hazard: { color: 0xf0c030, roughness: 0.7, metalness: 0.1, pattern: 'hazard' },
    pad: { color: 0x35d6ff, roughness: 0.5, metalness: 0.0, emissive: 0x35d6ff, emissiveIntensity: 1.0, pattern: 'plain' },
  },
};

/** HIGHLINE: raw concrete and painted steel in clear morning light, high above a hazy city. The light turquoise (accent, pad) shows the way only. */
const highline: Theme = {
  id: 'highline',
  sky: { top: 0x1c4f7e, horizon: 0xf2b27c, bottom: 0xc79a86, stars: false, dome: true, glow: 0, day: [0.8, 0.27, 0.52] },
  view: 420,
  fog: { color: 0xc9a694, near: 40, far: 400 },
  hemi: { sky: 0xb9ccf4, ground: 0xc79d86, intensity: 0.44 },
  sun: { color: 0xffb873, intensity: 1.62, dir: [-0.8, -0.34, -0.52] },
  bake: { base: [1.6, 1.42, 1.24], ao: 0.62, reach: 30, shade: 0.6, spread: 0.02, gain: 1, cool: [0.62, 0.88, 1.5], away: 0.62, ceiling: 0.7 },
  accent: 0x19c8c0, secondary: 0xffb347, padColor: 0x19c8c0,
  exposure: 1.0,
  envIntensity: 0.32,
  anim: 'pulse',
  surfaces: { ...SURFACES, hazard: 'metal', dark: 'grate', grate: 'grate' },
  materials: {
    floor: { color: 0xa39e97, roughness: 0.82, metalness: 0.0, pattern: 'ashlar' },
    grate: { color: 0xd8d0c6, roughness: 0.86, metalness: 0.0, pattern: 'wood' },
    wall: { color: 0xa9a59c, roughness: 0.94, metalness: 0.0, pattern: 'tiles' },
    metal: { color: 0x98a1a8, roughness: 0.48, metalness: 0.55, pattern: 'alloy' },
    dark: { color: 0x4d555c, roughness: 0.6, metalness: 0.45, pattern: 'alloy' },
    trim: { color: 0xffffff, roughness: 0.5, metalness: 0.0, emissive: 0xffffff, emissiveIntensity: 0.8, pattern: 'plain' },
    accent: { color: 0x19c8c0, roughness: 0.5, metalness: 0.0, emissive: 0x19c8c0, emissiveIntensity: 1.1, pattern: 'plain' },
    hazard: { color: 0xa6a6a6, roughness: 0.6, metalness: 0.0, pattern: 'alloy' },
    pad: { color: 0x19c8c0, roughness: 0.5, metalness: 0.0, emissive: 0x19c8c0, emissiveIntensity: 1.1, pattern: 'plain' },
  },
};

export const THEMES: Readonly<Record<ThemeId, Theme>> = { grey, foundry, reactor, spire, temple, district, archive, caravan, caldera, meridian, canyon, academy, highline, lobby };
