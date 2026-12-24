// Bot combat decisions (ARCHITECTURE §8.5): weapon choice by range and ammo, the fire decision, reloads, and the
// strafe timer. Pure functions plus two tiny state objects; no world access, no allocations.
import type { DifficultyProfile } from '../config/difficulty';
import { WEAPONS, type WeaponDef } from '../config/weapons';
import { WEAPON_ORDER, type WeaponId } from '../core/types';
import type { Rng } from '../core/rng';
import type { Actor } from '../sim/Actor';

const DEG = Math.PI / 180;
/** A new weapon must score this much better than the current one ... */
export const WEAPON_SWITCH_GAIN = 1.25;
/** ... and the last switch must be this long ago (s). An empty current weapon switches at once. */
export const WEAPON_SWITCH_INTERVAL = 1.5;
/** Distance assumed when choosing a weapon without a target (holster the best all-rounder). */
export const IDLE_WEAPON_RANGE = 14;
const RANGE_FLOOR = 0.2;
const BEYOND_MAX = 1.3;

/**
 * §8.5 range score: 1 at idealRange, linear to 0.2 at minRange · 0.5 (and 0.2 below) and at maxRange, then linear
 * to 0 at maxRange · 1.3 and 0 beyond.
 */
export function rangeScore(def: WeaponDef, dist: number): number {
  const { minRange, idealRange, maxRange } = def.bot;
  if (dist >= maxRange * BEYOND_MAX) return 0;
  if (dist > maxRange) return RANGE_FLOOR * (1 - (dist - maxRange) / (maxRange * (BEYOND_MAX - 1)));
  if (dist >= idealRange) {
    const span = maxRange - idealRange;
    return span > 1e-6 ? 1 - (1 - RANGE_FLOOR) * ((dist - idealRange) / span) : 1;
  }
  const lo = minRange * 0.5;
  if (dist <= lo) return RANGE_FLOOR;
  const span = idealRange - lo;
  return span > 1e-6 ? RANGE_FLOOR + (1 - RANGE_FLOOR) * ((dist - lo) / span) : 1;
}

/** Owned and enough ammo (mag + reserve) for one shot. */
export function hasAmmoFor(actor: Actor, id: WeaponId): boolean {
  const s = actor.weapons[id];
  return s.owned && s.mag + s.reserve >= WEAPONS[id].ammoPerShot;
}

/** §8.5 score = preference · rangeScore · (has ammo) · (rocket inside minRange → 0), times a personal bias. */
export function weaponScore(actor: Actor, id: WeaponId, dist: number, bias = 1): number {
  if (!hasAmmoFor(actor, id)) return 0;
  const def = WEAPONS[id];
  if (id === 'rocket' && dist < def.bot.minRange) return 0;
  return def.bot.preference * rangeScore(def, dist) * bias;
}

/** Weapon selection with hysteresis (> 25 % better, ≥ 1.5 s since the last switch). */
export class WeaponChooser {
  lastSwitch = -Infinity;

  reset(): void {
    this.lastSwitch = -Infinity;
  }

  /**
   * Best weapon for `dist` (noise ± (1 − weaponChoiceSkill) · 0.3 per candidate when `rng` is given), or null to keep
   * the current one. `bias` (optional, per WEAPON_ORDER index) is the bot's personal preference multiplier.
   */
  choose(actor: Actor, dist: number, p: DifficultyProfile, rng: Rng | null, time: number, bias?: ArrayLike<number>): WeaponId | null {
    const current = actor.pendingWeapon ?? actor.weapon;
    const noiseAmp = (1 - p.weaponChoiceSkill) * 0.3;
    let best: WeaponId | null = null;
    let bestScore = 0;
    let currentScore = 0;
    for (let i = 0; i < WEAPON_ORDER.length; i++) {
      const id = WEAPON_ORDER[i]!;
      let s = weaponScore(actor, id, dist, bias !== undefined ? bias[i]! : 1);
      if (s > 0 && rng !== null && noiseAmp > 0) s = Math.max(0.01, s + (rng.float() * 2 - 1) * noiseAmp);
      if (id === current) currentScore = s;
      if (s > bestScore) {
        bestScore = s;
        best = id;
      }
    }
    if (best === null || best === current) return null;
    const currentEmpty = !hasAmmoFor(actor, current);
    if (!currentEmpty) {
      if (bestScore <= currentScore * WEAPON_SWITCH_GAIN) return null;
      if (time - this.lastSwitch < WEAPON_SWITCH_INTERVAL) return null;
    }
    this.lastSwitch = time;
    return best;
  }
}

/** Fire cone half-angle (rad): fireConeDeg, × 0.5 for the rail, × 2 for splash weapons. */
export function fireConeRad(def: WeaponDef, p: DifficultyProfile): number {
  let c = p.fireConeDeg;
  if (def.id === 'rail') c *= 0.5;
  else if (def.splashRadius > 0) c *= 2;
  return c * DEG;
}

/** Distance gate: [minRange · 0.5, maxRange · 1.2]; no lower end for the `only` weapon of a variant. */
export function inFireRange(def: WeaponDef, dist: number, only = false): boolean {
  return (only || dist >= def.bot.minRange * 0.5) && dist <= def.bot.maxRange * 1.2;
}

/**
 * §8.5 fire decision: target visible, reaction elapsed, weapon ready, distance in range, and the aim within the fire
 * cone of the true aim point.
 */
export function shouldFire(visible: boolean, reacted: boolean, ready: boolean, dist: number, offAngle: number, def: WeaponDef, p: DifficultyProfile, only = false): boolean {
  return visible && reacted && ready && inFireRange(def, dist, only) && offAngle < fireConeRad(def, p);
}

/** The weapon can shoot this tick or the next one (idle or finishing its cooldown). */
export function weaponReady(actor: Actor, dt: number): boolean {
  if (actor.weaponPhase === 'idle') return true;
  return actor.weaponPhase === 'cooldown' && actor.weaponTimer <= dt + 1e-9;
}

/** Reload when no target is in sight and the magazine is below half (an empty magazine reloads by itself). */
export function wantsReload(actor: Actor, hasTarget: boolean): boolean {
  const def = WEAPONS[actor.weapon];
  if (def.magSize <= 0 || hasTarget || actor.weaponPhase !== 'idle') return false;
  const s = actor.weapons[actor.weapon];
  return s.reserve > 0 && s.mag < def.magSize * 0.5;
}

/** Strafe direction (±1) that flips every U(strafeMin, strafeMax) seconds (or on demand, e.g. when blocked). */
export class StrafeState {
  sign: 1 | -1 = 1;
  flipAt = 0;

  reset(time: number, rng: Rng, p: DifficultyProfile): void {
    this.sign = rng.chance(0.5) ? 1 : -1;
    this.flipAt = time + rng.range(p.strafeMin, p.strafeMax);
  }

  update(time: number, rng: Rng, p: DifficultyProfile): void {
    if (time >= this.flipAt) this.flip(time, rng, p);
  }

  flip(time: number, rng: Rng, p: DifficultyProfile): void {
    this.sign = this.sign === 1 ? -1 : 1;
    this.flipAt = time + rng.range(p.strafeMin, p.strafeMax);
  }
}

/** Strafe input magnitude: strafeSkill, lifted so even easy bots move visibly (analog wish < 1 m/s barely moves). */
export function strafeMagnitude(p: DifficultyProfile): number {
  return 0.3 + 0.7 * p.strafeSkill;
}
