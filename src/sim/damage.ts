// Damage application (ARCHITECTURE §4.10): god, spawn protection, self scaling, armor, knockback, stats, kill.
import { Vector3 } from 'three';
import { ARMOR_ABSORB } from '../config/constants';
import { POWER_DAMAGE_SCALE, POWER_DRAIN_CAP, POWER_DRAIN_SHARE } from '../config/powerups';
import { WEAPONS } from '../config/weapons';
import type { ActorId, DamageCause } from '../core/types';
import type { Actor } from './Actor';
import { killActor } from './match';
import { hostile } from './survival';
import type { World } from './World';

const ONE_HIT_DAMAGE = 10_000;

export interface DamageInfo {
  attacker: ActorId; // -1 = world
  cause: DamageCause;
  amount: number; // raw damage before armor / self scaling
  dir: Vector3 | null; // knockback direction (unit), null = none
  knockback: number; // m/s at this amount (before receiver scaling)
  point: Vector3 | null; // hit point (effects)
  splash: boolean;
}

export function createDamageInfo(): DamageInfo {
  return { attacker: -1, cause: 'world', amount: 0, dir: null, knockback: 0, point: null, splash: false };
}

/**
 * Applies damage. An invulnerable victim (`powerShield`) loses nothing, but is still pushed and the attacker still gets the
 * credit for a fall. Returns the health damage actually dealt (0 when ignored; never more than the victim's health).
 * Emits `damage` (its `dir` is the knockback direction of the hit, i.e. the direction the damage travelled).
 * Calls `killActor` on death. `damageDealt` counts health + armor absorbed (post-scaling, excluding overkill) and
 * `shotsHit` is incremented once per call, both only for damage dealt to someone else.
 */
export function applyDamage(world: World, victim: Actor, info: DamageInfo): number {
  if (!victim.alive || victim.god) return 0;
  const self = info.attacker === victim.id;
  const attacker = info.attacker >= 0 && !self ? world.actors[info.attacker] : undefined;
  if (attacker !== undefined && !hostile(world, info.attacker, victim.id)) return 0; // teammates: no damage, no push, no credit
  if (info.attacker >= 0 && !self && world.time < victim.spawnProtectUntil) return 0;

  let amount = info.amount;
  if (self && info.cause !== 'void' && info.cause !== 'world') amount *= WEAPONS[info.cause].selfDamageScale;
  if (attacker !== undefined && attacker.trait !== null) amount *= attacker.trait.damage;
  if (!(amount > 0)) return 0;
  if (attacker !== undefined && attacker.power === 'powerDamage') amount *= POWER_DAMAGE_SCALE;
  // Not by weapon damage alone: more than any health and armor, so that armor cannot save anybody either.
  if (attacker !== undefined && world.variant.oneHit && info.cause === world.variant.weapon) amount = ONE_HIT_DAMAGE;
  const shielded = victim.power === 'powerShield';

  const armorTake = shielded ? 0 : Math.min(victim.armor, Math.ceil(amount * ARMOR_ABSORB));
  const healthBefore = victim.health;
  const healthLoss = shielded ? 0 : Math.max(0, amount - armorTake); // a graze below 1 is all armor, it must not heal
  victim.armor -= armorTake;
  victim.health -= healthLoss;

  if (info.dir !== null && info.knockback > 0) {
    // On the climb no hit pushes the climber: a shot must never be the reason for a fall.
    const scale = world.climb !== null && victim.id === 0 && !self ? 0 : victim.kind === 'player' ? world.config.playerKnockbackScale : 1;
    const k = info.knockback * scale;
    if (k > 0) {
      victim.vel.x += info.dir.x * k;
      victim.vel.y += info.dir.y * k;
      victim.vel.z += info.dir.z * k;
      victim.takeoffSpeed = Math.hypot(victim.vel.x, victim.vel.z);
    }
  }

  if (attacker !== undefined) {
    victim.lastAttacker = attacker.id;
    victim.lastAttackerTime = world.time;
    attacker.shotsHit++;
    const dealt = armorTake + Math.min(healthLoss, healthBefore);
    attacker.damageDealt += dealt;
    if (attacker.power === 'powerDrain' && attacker.alive && attacker.health < POWER_DRAIN_CAP) {
      attacker.health = Math.min(POWER_DRAIN_CAP, attacker.health + dealt * POWER_DRAIN_SHARE);
    }
  }
  if (shielded) return 0;

  const dead = victim.health <= 0;
  if (dead) victim.health = 0;
  const d = info.dir;
  const p = info.point;
  world.emit({
    type: 'damage',
    victim: victim.id,
    attacker: info.attacker,
    cause: info.cause,
    amount: armorTake + Math.min(healthLoss, healthBefore),
    health: victim.health,
    armor: victim.armor,
    dir: d !== null ? [d.x, d.y, d.z] : null,
    point: p !== null ? [p.x, p.y, p.z] : null,
  });
  if (dead) killActor(world, victim, info.attacker, info.cause);
  return Math.min(healthLoss, healthBefore);
}
