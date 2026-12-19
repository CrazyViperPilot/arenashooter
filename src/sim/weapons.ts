// STUB (T1.6): replaced by T1.7 with the weapon state machine. Exact signatures per ARCHITECTURE §4.6.
import type { WeaponId } from '../core/types';
import type { Actor } from './Actor';
import type { World } from './World';

export function updateWeapon(_world: World, _actor: Actor): void {}

export function giveWeapon(_actor: Actor, _id: WeaponId, _ammo: number): boolean {
  return false;
}

export function giveAmmo(_actor: Actor, _id: WeaponId, _amount: number): boolean {
  return false;
}
