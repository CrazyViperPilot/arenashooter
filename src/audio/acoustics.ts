// What a place is made of, for the ear: map primitive under or at a point + theme → material, and whether something solid
// stands between two points. The simulation only knows metal / grate / energy, because every map was built from the same slots;
// what a slot looks like is up to the theme, so what it sounds like is too.
import { Vector3 } from 'three';
import type { SurfaceKind, ThemeId, Vec3T } from '../core/types';
import type { MapDef, MatSlot, Prim } from '../maps/MapDef';
import type { CollisionWorld } from '../sim/collision/CollisionWorld';
import { createTrace } from '../sim/collision/trace';
import type { Listener } from './spatial';

export type Material = 'metal' | 'grate' | 'stone' | 'ceramic' | 'wood' | 'energy';

type Slots = Partial<Record<MatSlot, Material>>;
const METAL: Record<MatSlot, Material> = {
  floor: 'metal', grate: 'grate', wall: 'metal', metal: 'metal', dark: 'metal', trim: 'energy', accent: 'energy', hazard: 'metal', pad: 'energy',
};
const STONE: Slots = { floor: 'stone', wall: 'stone', hazard: 'stone' };
/** Differences from an all-metal arena; follows the patterns in src/render/themes.ts. */
const THEME: Partial<Record<ThemeId, Slots>> = {
  reactor: { floor: 'ceramic', wall: 'ceramic' }, // white tiles on alloy
  temple: STONE, // sandstone, bronze, turbine steel
  district: { floor: 'stone', wall: 'ceramic', hazard: 'stone' }, // asphalt and tiled facades
  archive: { ...STONE, grate: 'wood', dark: 'wood' }, // ashlar, book walls, panelling
  caravan: { ...STONE, grate: 'wood' }, // sand and rock, wagon planks
  caldera: STONE, // basalt, station decks of metal and grating
  meridian: { ...STONE, grate: 'ceramic', hazard: 'wood' }, // snow and granite, ice, larch and iron
  canyon: { ...STONE, hazard: 'wood' }, // rock and sand, steel and glass skywalks, timber
  academy: { ...STONE, grate: 'wood', dark: 'wood' }, // ashlar and flags, books, oak
  grey: STONE,
};
export function materialOf(theme: ThemeId, slot: MatSlot): Material {
  return THEME[theme]?.[slot] ?? METAL[slot];
}

/** Without map data (tests, unknown points): the simulation's own coarse answer. */
export const FALLBACK: Readonly<Record<SurfaceKind, Material>> = { metal: 'metal', grate: 'grate', concrete: 'stone', energy: 'energy' };

interface Solid { readonly min: Vec3T; readonly max: Vec3T; readonly volume: number; readonly top: Material; readonly side: Material }

function boundsOf(p: Prim): [Vec3T, Vec3T] {
  switch (p.kind) {
    case 'box': case 'ramp': case 'stairs': return [p.min, p.max];
    case 'cylinder': return [[p.base[0] - p.radius, p.base[1], p.base[2] - p.radius], [p.base[0] + p.radius, p.base[1] + p.height, p.base[2] + p.radius]];
    case 'obb': {
      const a = (p.yawDeg * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
      const x = p.half[0] * c + p.half[2] * s, z = p.half[0] * s + p.half[2] * c;
      return [[p.center[0] - x, p.center[1] - p.half[1], p.center[2] - z], [p.center[0] + x, p.center[1] + p.half[1], p.center[2] + z]];
    }
    case 'prism': {
      const pts = [...p.a, ...p.b], at = (i: 0 | 1 | 2, f: (...v: number[]) => number): number => f(...pts.map((q) => q[i]));
      return [[at(0, Math.min), at(1, Math.min), at(2, Math.min)], [at(0, Math.max), at(1, Math.max), at(2, Math.max)]];
    }
  }
}

const NEAR = 0.08; // a hit point lies on the surface, give or take the trace epsilon

export class Acoustics {
  private readonly solids: Solid[] = [];
  private readonly from = new Vector3();
  private readonly to = new Vector3();
  private readonly trace = createTrace();
  /** Per collision brush: an invisible clip brush (railings, smoothing). Sound passes through those. */
  private readonly clip: boolean[] = [];

  constructor(map: MapDef, private readonly col: CollisionWorld) {
    for (const p of map.prims) {
      if (p.collide === false) continue;
      this.clip.push(p.visible === false);
      if (p.visible === false) continue;
      const [min, max] = boundsOf(p);
      const top = materialOf(map.theme, p.mat);
      const volume = (max[0] - min[0]) * (max[1] - min[1]) * (max[2] - min[2]);
      this.solids.push({ min, max, volume, top, side: p.skirt === undefined ? top : materialOf(map.theme, p.skirt) });
    }
    this.solids.sort((a, b) => a.volume - b.volume); // a crate standing in a hall answers before the hall
  }

  /** Material at a surface point; `up` = the surface can be walked on (tops and side cladding differ). */
  materialAt(x: number, y: number, z: number, up: boolean): Material | null {
    const list = this.solids;
    for (let i = 0; i < list.length; i++) {
      const s = list[i]!, a = s.min, b = s.max;
      if (x < a[0] - NEAR || x > b[0] + NEAR || y < a[1] - NEAR || y > b[1] + NEAR || z < a[2] - NEAR || z > b[2] + NEAR) continue;
      return up ? s.top : s.side;
    }
    return null;
  }

  /** One ray from the ear to just before the source. Sources on a wall do not hide behind their own wall. */
  occluded(ear: Listener, x: number, y: number, z: number): boolean {
    const dx = x - ear.x, dy = y - ear.y, dz = z - ear.z, d = Math.hypot(dx, dy, dz);
    if (d < 1) return false;
    const k = (d - 0.45) / d;
    this.from.set(ear.x, ear.y, ear.z);
    this.to.set(ear.x + dx * k, ear.y + dy * k, ear.z + dz * k);
    for (let tries = 0; tries < 3; tries++) {
      const t = this.col.traceRay(this.from, this.to, this.trace);
      if (t.fraction >= 1) return false;
      if (this.clip[t.brush] !== true) return !t.startSolid;
      // through the railing: go on just behind it
      const left = this.from.distanceTo(this.to), go = t.fraction * left + 0.35;
      if (go >= left) return false;
      this.from.lerp(this.to, go / left);
    }
    return false;
  }
}
