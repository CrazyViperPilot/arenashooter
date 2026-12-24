// Pickup table (ARCHITECTURE §4.9).
import type { ItemKind, PickupKind, WeaponId } from '../core/types';

export interface PickupDef {
  readonly kind: PickupKind;
  readonly respawn: number;
  readonly initialDelay: number;
  readonly radius: number;
  readonly health?: { readonly amount: number; readonly cap: number };
  readonly armor?: { readonly amount: number; readonly cap: number };
  readonly weapon?: WeaponId;
  readonly ammo?: WeaponId; // amount = WEAPONS[ammo].pickupAmmo
  readonly power?: number; // seconds the effect lasts (random power-ups, config/powerups.ts)
  readonly botValue: number; // base desirability 0..1
}

export const PICKUP_FLOAT_HEIGHT = 0.6; // item centre above its floor spot
export const PICKUP_TOUCH_RADIUS = 0.8;

function def(d: Omit<PickupDef, 'radius'>): PickupDef {
  return { radius: PICKUP_TOUCH_RADIUS, ...d };
}

export const PICKUPS: Readonly<Record<PickupKind, PickupDef>> = {
  health: def({ kind: 'health', respawn: 20, initialDelay: 0, health: { amount: 25, cap: 100 }, botValue: 0.5 }),
  mega: def({ kind: 'mega', respawn: 45, initialDelay: 20, health: { amount: 100, cap: 200 }, botValue: 1.0 }),
  armorShard: def({ kind: 'armorShard', respawn: 20, initialDelay: 0, armor: { amount: 5, cap: 200 }, botValue: 0.15 }),
  armorLight: def({ kind: 'armorLight', respawn: 25, initialDelay: 0, armor: { amount: 50, cap: 200 }, botValue: 0.6 }),
  armorHeavy: def({ kind: 'armorHeavy', respawn: 35, initialDelay: 20, armor: { amount: 100, cap: 200 }, botValue: 0.9 }),
  weaponShotgun: def({ kind: 'weaponShotgun', respawn: 5, initialDelay: 0, weapon: 'shotgun', botValue: 0.7 }),
  weaponPlasma: def({ kind: 'weaponPlasma', respawn: 5, initialDelay: 0, weapon: 'plasma', botValue: 0.75 }),
  weaponRocket: def({ kind: 'weaponRocket', respawn: 5, initialDelay: 0, weapon: 'rocket', botValue: 0.85 }),
  weaponRail: def({ kind: 'weaponRail', respawn: 5, initialDelay: 0, weapon: 'rail', botValue: 0.8 }),
  ammoPulse: def({ kind: 'ammoPulse', respawn: 20, initialDelay: 0, ammo: 'pulse', botValue: 0.3 }),
  ammoShells: def({ kind: 'ammoShells', respawn: 20, initialDelay: 0, ammo: 'shotgun', botValue: 0.3 }),
  ammoCells: def({ kind: 'ammoCells', respawn: 20, initialDelay: 0, ammo: 'plasma', botValue: 0.3 }),
  ammoRockets: def({ kind: 'ammoRockets', respawn: 20, initialDelay: 0, ammo: 'rocket', botValue: 0.3 }),
  ammoSlugs: def({ kind: 'ammoSlugs', respawn: 20, initialDelay: 0, ammo: 'rail', botValue: 0.3 }),
  // They replace an ammo spot for a while (sim/powerups.ts); `respawn` is unused, the spot's own timer goes on.
  powerDamage: def({ kind: 'powerDamage', respawn: 0, initialDelay: 0, power: 12, botValue: 1.0 }),
  powerShield: def({ kind: 'powerShield', respawn: 0, initialDelay: 0, power: 6, botValue: 1.0 }),
  powerDrain: def({ kind: 'powerDrain', respawn: 0, initialDelay: 0, power: 15, botValue: 1.0 }),
  powerAmmo: def({ kind: 'powerAmmo', respawn: 0, initialDelay: 0, power: 12, botValue: 0.8 }),
};

/** Every kind a map can place (all but the random power-ups). */
export const ITEM_KINDS = (Object.keys(PICKUPS) as PickupKind[]).filter((k): k is ItemKind => PICKUPS[k].power === undefined);
