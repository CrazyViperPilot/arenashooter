// Random power-ups (ARCHITECTURE §4.9): rare, short, never more than one in the arena. How long each one lasts is in the
// pickup table (`PickupDef.power`). No speed boost on purpose: sudden faster movement is a comfort problem in VR.
import type { PowerKind } from '../core/types';

export const POWER_KINDS: readonly PowerKind[] = ['powerDamage', 'powerShield', 'powerDrain', 'powerAmmo'];

/** Seconds after the match start until the first one appears (uniform between both values). */
export const POWER_FIRST = [40, 60] as const;
/** Seconds from the end of one (taken or gone) until the next one appears. */
export const POWER_GAP = [60, 90] as const;
/** Both for a match in which they come one after the other (`VariantDef.powerups` 'often'). */
export const POWER_RUSH_FIRST = [5, 8] as const;
export const POWER_RUSH_GAP = [4, 8] as const;
/** Seconds a power-up waits to be taken; then the ammo spot is itself again. */
export const POWER_STAY = 25;
/** It never appears closer than this (m) to somebody alive: everyone has to go and get it. */
export const POWER_CLEAR_RADIUS = 8;

export const POWER_DAMAGE_SCALE = 2; // damage to others; the own splash stays as it is
export const POWER_DRAIN_SHARE = 0.5; // part of the damage dealt that comes back as health
export const POWER_DRAIN_CAP = 150; // decays to 100 like any surplus

/** Identity colour of the hologram, the glow around its owner and the HUD. Each kind also has its own shape. */
export const POWER_COLORS: Readonly<Record<PowerKind, number>> = {
  powerDamage: 0x4d6bff, powerShield: 0xffdc78, powerDrain: 0xff2a4a, powerAmmo: 0xc8ff3a,
};
