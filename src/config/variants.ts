// Match variants (ARCHITECTURE §4.9a): the same arenas and bots under one changed rule. Everything a variant changes is in
// this table, so the simulation, the bots and the navigation read the rule instead of asking for the variant's name.
import type { PickupKind, WeaponId } from '../core/types';
import { PICKUPS } from './pickups';

export type VariantId = 'classic' | 'oneHit' | 'rockets' | 'lowGravity' | 'powerRush';
export const VARIANT_IDS: readonly VariantId[] = ['classic', 'oneHit', 'rockets', 'lowGravity', 'powerRush'];

export interface VariantDef {
  /** Everyone carries this weapon and nothing else, and it never runs dry. */
  weapon: WeaponId | null;
  /** A hit with that weapon ends the fight, whatever health is left. */
  oneHit: boolean;
  /** Factor on GRAVITY. Jumps keep their speed and get higher; jump pads keep their curve and take longer. */
  gravity: number;
  /** Fixed items lying in the arena. */
  items: 'all' | 'healthOnly' | 'none';
  /** Random power-ups: as usual, one after the other, or none. */
  powerups: 'rare' | 'often' | 'none';
}

const CLASSIC: VariantDef = { weapon: null, oneHit: false, gravity: 1, items: 'all', powerups: 'rare' };

export const VARIANTS: Readonly<Record<VariantId, Readonly<VariantDef>>> = {
  classic: CLASSIC,
  oneHit: { ...CLASSIC, weapon: 'rail', oneHit: true, items: 'none', powerups: 'none' },
  rockets: { ...CLASSIC, weapon: 'rocket', items: 'healthOnly' },
  lowGravity: { ...CLASSIC, gravity: 0.5 },
  powerRush: { ...CLASSIC, powerups: 'often' },
};

/** Whether the arena offers `kind` under this variant. */
export function offersItem(v: VariantDef, kind: PickupKind): boolean {
  if (v.items === 'all') return true;
  const d = PICKUPS[kind];
  return v.items === 'healthOnly' && (d.health !== undefined || d.armor !== undefined);
}
