// Shared string unions and ids (ARCHITECTURE §4.1). No runtime dependencies.

export type Vec3T = readonly [number, number, number];
export type ActorId = number; // index into World.actors; -1 = none / world
export type MapId = 'proto' | 'foundry' | 'reactor' | 'spire' | 'temple' | 'district' | 'archive' | 'caravan' | 'caldera' | 'meridian' | 'canyon' | 'academy' | 'highline';
export type ThemeId = 'grey' | 'foundry' | 'reactor' | 'spire' | 'temple' | 'district' | 'archive' | 'caravan' | 'caldera' | 'meridian' | 'canyon' | 'academy' | 'highline' | 'lobby';
export type WeaponId = 'pulse' | 'shotgun' | 'plasma' | 'rocket' | 'rail';
export const WEAPON_ORDER: readonly WeaponId[] = ['pulse', 'shotgun', 'plasma', 'rocket', 'rail']; // slots 1..5
export type DifficultyId = 'easy' | 'medium' | 'hard' | 'nightmare';
export type MoveSpeedId = 'comfort' | 'standard' | 'fast';
export type Hand = 'left' | 'right';
export type SurfaceKind = 'metal' | 'grate' | 'concrete' | 'energy';
export type PickupKind =
  | 'health' | 'mega' | 'armorShard' | 'armorLight' | 'armorHeavy'
  | 'weaponShotgun' | 'weaponPlasma' | 'weaponRocket' | 'weaponRail'
  | 'ammoPulse' | 'ammoShells' | 'ammoCells' | 'ammoRockets' | 'ammoSlugs'
  | PowerKind;
export type ItemKind = Exclude<PickupKind, PowerKind>; // what a map can place
export type PowerKind = 'powerDamage' | 'powerShield' | 'powerDrain' | 'powerAmmo'; // random power-ups, never placed in a map
export type DamageCause = WeaponId | 'void' | 'world';
export type MatchPhase = 'countdown' | 'playing' | 'overtime' | 'ended';
export const GAME_TITLE = 'ArenaShooter';

// Convenience lists (additions to §4.1) for validation and menus.
export const MAP_IDS: readonly MapId[] = ['proto', 'foundry', 'reactor', 'spire', 'temple', 'district', 'archive', 'caravan', 'caldera', 'meridian', 'canyon', 'academy', 'highline'];
export const THEME_IDS: readonly ThemeId[] = ['grey', 'foundry', 'reactor', 'spire', 'temple', 'district', 'archive', 'caravan', 'caldera', 'meridian', 'canyon', 'academy', 'highline', 'lobby'];
export const DIFFICULTY_IDS: readonly DifficultyId[] = ['easy', 'medium', 'hard', 'nightmare'];
export const MOVE_SPEED_IDS: readonly MoveSpeedId[] = ['comfort', 'standard', 'fast'];
