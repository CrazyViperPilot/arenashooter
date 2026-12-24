// Pickup instances, touch detection, give rules and respawn timers (ARCHITECTURE §4.9).
import { Vector3 } from 'three';
import { PICKUP_FLOAT_HEIGHT, PICKUPS, type PickupDef } from '../config/pickups';
import { offersItem, VARIANTS, type VariantDef } from '../config/variants';
import { WEAPONS } from '../config/weapons';
import type { PowerKind } from '../core/types';
import type { MapDef } from '../maps/MapDef';
import type { Actor } from './Actor';
import { closestPointOnSegment } from './collision/capsule';
import { takePowerup } from './powerups';
import { autoSwitchOnPickup, giveAmmo, giveWeapon, totalAmmo } from './weapons';
import type { PickupState, World } from './World';

const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();

/**
 * One state per `map.pickups` entry. `pos` is the item centre (floor spot + PICKUP_FLOAT_HEIGHT). Kinds with an initial delay
 * start unavailable; kinds the variant leaves out stay so for good, and their spots keep their index.
 */
export function createPickupStates(map: MapDef, variant: VariantDef = VARIANTS.classic): PickupState[] {
  return map.pickups.map((p, index) => {
    const d = PICKUPS[p.kind], offered = offersItem(variant, p.kind);
    return {
      index,
      kind: p.kind,
      pos: new Vector3(p.pos[0], p.pos[1] + PICKUP_FLOAT_HEIGHT, p.pos[2]),
      available: offered && d.initialDelay <= 0,
      respawnAt: offered ? d.initialDelay : Infinity,
    };
  });
}

/** In survival bots heal up to what they came with and no further, so the mega health stays for the player. */
function healthCap(actor: Actor, cap: number): number {
  return actor.trait === null ? cap : Math.min(cap, actor.maxHealth);
}

/** Whether `actor` would gain anything from `d` (the "can take" rule). */
export function canTakePickup(actor: Actor, d: PickupDef): boolean {
  if ((d.weapon !== undefined || d.ammo !== undefined) && actor.trait !== null && actor.trait.kit !== null) return false;
  if (d.health !== undefined) return actor.health < healthCap(actor, d.health.cap);
  if (d.armor !== undefined) return actor.armor < d.armor.cap;
  if (d.weapon !== undefined) {
    const s = actor.weapons[d.weapon];
    return !s.owned || totalAmmo(actor, d.weapon) < WEAPONS[d.weapon].maxAmmo;
  }
  if (d.ammo !== undefined) return totalAmmo(actor, d.ammo) < WEAPONS[d.ammo].maxAmmo;
  return d.power !== undefined;
}

/**
 * Gives the pickup's contents. Weapon pickups call giveWeapon; bots apply the 'better' auto-switch here, the player's
 * auto-switch (Settings.autoSwitch) is applied by the integration from the `pickup` event (weapon = PICKUPS[kind].weapon).
 */
function give(actor: Actor, d: PickupDef): void {
  if (d.health !== undefined) actor.health = Math.min(healthCap(actor, d.health.cap), actor.health + d.health.amount);
  else if (d.armor !== undefined) actor.armor = Math.min(d.armor.cap, actor.armor + d.armor.amount);
  else if (d.weapon !== undefined) {
    giveWeapon(actor, d.weapon, WEAPONS[d.weapon].pickupWeaponAmmo);
    if (actor.kind === 'bot') autoSwitchOnPickup(actor, d.weapon, 'better');
  } else if (d.ammo !== undefined) giveAmmo(actor, d.ammo, WEAPONS[d.ammo].pickupAmmo);
}

export function updatePickups(world: World): void {
  const time = world.time;
  const pickups = world.pickups;
  const actors = world.actors;
  for (let i = 0; i < pickups.length; i++) {
    const p = pickups[i]!;
    const d = PICKUPS[p.kind];
    if (!p.available) {
      if (time < p.respawnAt) continue;
      p.available = true;
      world.emit({ type: 'pickupRespawn', index: p.index, kind: p.kind });
    }
    const r2 = d.radius * d.radius;
    for (let j = 0; j < actors.length; j++) {
      const a = actors[j]!;
      if (!a.alive || a.kind === 'dummy') continue;
      a.capsule(_a, _b);
      closestPointOnSegment(_a, _b, p.pos, _c);
      if (_c.distanceToSquared(p.pos) > r2) continue;
      if (!canTakePickup(a, d)) continue;
      if (d.power !== undefined) takePowerup(world, a, p, d.kind as PowerKind);
      else {
        give(a, d);
        p.available = false;
        p.respawnAt = time + d.respawn;
      }
      world.emit({ type: 'pickup', actor: a.id, index: p.index, kind: d.kind });
      break;
    }
  }
}
