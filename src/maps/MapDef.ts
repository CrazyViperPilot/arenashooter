// Map definition types (ARCHITECTURE §4.12). Types only; no runtime code.
import type { MapId, PickupKind, ThemeId, Vec3T } from '../core/types';

/** Direction in which a ramp's top surface rises. Same union as `RampDir` in sim/collision/Brush.ts (structurally identical). */
export type RampDir = '+x' | '-x' | '+z' | '-z';

export type MatSlot = 'floor' | 'grate' | 'wall' | 'metal' | 'dark' | 'trim' | 'accent' | 'hazard' | 'pad';
export interface PrimBase {
  mat: MatSlot;
  collide?: boolean; // default true
  visible?: boolean; // default true; false = invisible clip brush (railings, smoothing)
  bare?: boolean; // collides, blocks light and carries navigation, but a detail builder draws its surface
  glow?: number; // linear intensity multiplier for trim / accent geometry
  edgeGlow?: boolean; // builder adds emissive 'trim' strips along the top outer edges
  skirt?: MatSlot; // box sides and underside, stair risers and stringers. Collision uses mat.
  roomFace?: RampDir | '-y' | '+y'; // sealed shell boxes only. Keep the whole brush for movement and AO.
  cell?: number; // coarsens the light grid of this prim by a factor, for large quiet faces such as high ceilings
  uvScale?: number; // texture metres per repeat, default 2
}
export interface BoxPrim extends PrimBase {
  kind: 'box'; min: Vec3T; max: Vec3T;
  skinXZ?: readonly [number, number]; // render-only allowance on each X/Z face for inset panels
}
export interface RampPrim extends PrimBase { kind: 'ramp'; min: Vec3T; max: Vec3T; up: RampDir } // solid wedge, low edge at min.y
export interface StairsPrim extends PrimBase { kind: 'stairs'; min: Vec3T; max: Vec3T; up: RampDir; steps: number } // visual steps, ramp collider
export interface CylinderPrim extends PrimBase {
  kind: 'cylinder'; base: Vec3T; radius: number; height: number; sides?: number;
  skinInset?: number; // metres reserved for cladding in rendering and light bake only
} // render sides default 16
export interface ObbPrim extends PrimBase { kind: 'obb'; center: Vec3T; half: Vec3T; yawDeg: number }
/**
 * Convex solid between two flat outlines with the same number of corners: `a[i]` and `b[i]` are joined by straight edges, every side
 * face must be flat. Rocks (outlines at two heights) and sloping hull plates (outlines at two ends). Helpers: `prism`, `extrude`.
 */
export interface PrismPrim extends PrimBase { kind: 'prism'; a: readonly Vec3T[]; b: readonly Vec3T[] }
export type Prim = BoxPrim | RampPrim | StairsPrim | CylinderPrim | ObbPrim | PrismPrim;

export interface SpawnDef { pos: Vec3T; yawDeg: number }
export interface PickupSpot { kind: PickupKind; pos: Vec3T } // floor point; item floats at +PICKUP_FLOAT_HEIGHT
export interface JumpPadDef { pos: Vec3T; radius: number; target: Vec3T; apex: number } // apex: metres above max(pos.y, target.y)
export interface BakeLight { pos: Vec3T; color: number; intensity: number; range: number } // baked into vertex colours (M4)
export interface NavHints {
  spacing?: number; // default 2.0
  links?: { from: Vec3T; to: Vec3T; kind: 'walk' | 'jump' | 'drop' }[];
  exclude?: { min: Vec3T; max: Vec3T }[];
  holdFlight?: boolean; // bots keep the line of a jump pad until they land, also in a fight: for pads that throw across a deadly gap
}
type Box3T = { min: Vec3T; max: Vec3T };
/** Standing in the box reaches it; `spawn` is where a fall brings the climber back to. The last one of a course is its finish. */
export interface CheckpointDef extends Box3T { spawn: SpawnDef }
/** Platform that carries whoever stands on `floor` straight up by `rise` metres. `prims` move together, drawn and collided at the lower stop. */
export interface LiftDef { prims: BoxPrim[]; floor: Box3T; rise: number; seconds: number }
/** Air that slows a fall to `sink` m/s and leads to the middle of the box. */
export interface GlideDef extends Box3T { sink: number }
/** A climb instead of an arena (sim/climb.ts). */
/** An enemy on the course and the stretch it guards: awake while the last checkpoint is `from`..`to`. */
export type PostDef = { readonly pos: Vec3T; readonly from: number; readonly to: number } & (
  | { readonly kind: 'guard'; readonly yawDeg: number }
  | { readonly kind: 'drone'; readonly along: 'x' | 'y' | 'z'; readonly reach: number }
);
export interface CourseDef {
  start: Box3T; // the clock starts when the climber leaves it
  checkpoints: CheckpointDef[]; // in order; the first is the start
  targets: Vec3T[];
  lifts: LiftDef[];
  glides: GlideDef[];
  street: number; // height of the street, for the number on the HUD
  posts: readonly PostDef[]; // enemies, for a climb with them
}
export interface MapDef {
  id: MapId;
  name: string;
  description: string;
  theme: ThemeId;
  bounds: { min: Vec3T; max: Vec3T }; // all geometry inside; grid extent
  killY: number; // below → 'void' death
  lava?: number; // height of a lava mirror above killY: other texts, sounds and sparks for the same death, shots end at it for the eye. Presentation only
  minimapTop?: number; // menu thumbnail: prims starting at or above this height (roof slabs, lintels) are left out
  prims: Prim[];
  spawns: SpawnDef[]; // ≥ 8 (proto ≥ 4)
  dummySpots?: SpawnDef[]; // debug target dummies (proto)
  pickups: PickupSpot[];
  jumpPads: JumpPadDef[];
  lights: BakeLight[];
  nav?: NavHints;
  recommendedBots: readonly [number, number];
  course?: CourseDef;
}
