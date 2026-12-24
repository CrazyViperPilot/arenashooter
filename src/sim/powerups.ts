// Random power-ups (ARCHITECTURE §4.9): now and then one ammo spot of the arena turns into a power-up for a while. The spot
// keeps its index and place, so navigation, bot goals and the pedestal need no extra data in the maps.
import { PICKUPS } from '../config/pickups';
import {
  POWER_CLEAR_RADIUS, POWER_FIRST, POWER_GAP, POWER_KINDS, POWER_RUSH_FIRST, POWER_RUSH_GAP, POWER_STAY,
} from '../config/powerups';
import { offersItem, type VariantDef } from '../config/variants';
import { Rng } from '../core/rng';
import type { PickupKind, PowerKind } from '../core/types';
import type { Actor } from './Actor';
import type { PickupState, World } from './World';

const RNG_SALT = 0x706f77; // own stream: spread and spawns do not depend on power-ups
const RETRY = 1; // s, when somebody stands near every spot

export interface PowerupState {
  readonly rng: Rng;
  /** What may appear, and how long the arena stays without one. */
  readonly kinds: readonly PowerKind[];
  readonly gap: readonly [number, number];
  /** Pickup index that currently holds the power-up, -1 = none in the arena. */
  slot: number;
  /** While one waits: when it leaves again. Otherwise: when the next one appears. */
  changeAt: number;
  last: PowerKind | null;
  // What the spot was before.
  homeKind: PickupKind;
  homeAvailable: boolean;
  homeRespawnAt: number;
}

const KINDS_WITH_ENDLESS_WEAPON = POWER_KINDS.filter((k) => k !== 'powerAmmo');

export function createPowerupState(seed: number, enabled: boolean, variant: VariantDef): PowerupState {
  const rng = new Rng(seed).fork(RNG_SALT), rush = variant.powerups === 'often', from = rush ? POWER_RUSH_FIRST : POWER_FIRST;
  const first = enabled && variant.powerups !== 'none' ? rng.range(from[0], from[1]) : Infinity;
  const kinds = variant.weapon === null ? POWER_KINDS : KINDS_WITH_ENDLESS_WEAPON;
  return { rng, kinds, gap: rush ? POWER_RUSH_GAP : POWER_GAP, slot: -1, changeAt: first, last: null, homeKind: 'ammoPulse', homeAvailable: true, homeRespawnAt: 0 };
}

function isClear(world: World, p: PickupState): boolean {
  const actors = world.actors;
  for (let i = 0; i < actors.length; i++) {
    const a = actors[i]!;
    if (a.alive && a.pos.distanceToSquared(p.pos) < POWER_CLEAR_RADIUS * POWER_CLEAR_RADIUS) return false;
  }
  return true;
}

/** A random ammo spot with nobody near it (-1 = none). */
function chooseSlot(world: World, rng: Rng): number {
  const pickups = world.pickups;
  let slot = -1, seen = 0;
  for (let i = 0; i < pickups.length; i++) {
    const p = pickups[i]!;
    if (PICKUPS[p.kind].ammo === undefined || !isClear(world, p)) continue;
    if (rng.int(++seen) === 0) slot = i;
  }
  return slot;
}

/** Any kind but the last one. */
function chooseKind(s: PowerupState): PowerKind {
  const kinds = s.kinds, n = kinds.length;
  if (s.last === null) return kinds[s.rng.int(n)]!;
  return kinds[(kinds.indexOf(s.last) + 1 + s.rng.int(n - 1)) % n]!;
}

function leaveSlot(world: World, s: PowerupState): void {
  const p = world.pickups[s.slot]!;
  p.kind = s.homeKind;
  p.available = s.homeAvailable;
  p.respawnAt = s.homeRespawnAt;
  s.slot = -1;
  s.changeAt = world.time + s.rng.range(s.gap[0], s.gap[1]);
}

/** Lets power-ups appear and leave. Runs before `updatePickups`. */
export function updatePowerups(world: World): void {
  const s = world.powerup;
  if (world.time < s.changeAt) return;
  if (s.slot >= 0) {
    leaveSlot(world, s);
    return;
  }
  const slot = chooseSlot(world, s.rng);
  if (slot < 0) {
    s.changeAt = world.time + RETRY;
    return;
  }
  const p = world.pickups[slot]!;
  const kind = chooseKind(s);
  s.homeKind = p.kind;
  s.homeAvailable = p.available;
  s.homeRespawnAt = p.respawnAt;
  s.slot = slot;
  s.last = kind;
  s.changeAt = world.time + POWER_STAY;
  p.kind = kind;
  p.available = true;
  world.emit({ type: 'pickupRespawn', index: slot, kind });
}

/** `actor` took the power-up at `p`: the effect starts (replacing another one) and the spot goes back to its ammo timer. */
export function takePowerup(world: World, actor: Actor, p: PickupState, kind: PowerKind): void {
  actor.power = kind;
  actor.powerUntil = world.time + PICKUPS[kind].power!;
  const s = world.powerup;
  if (s.slot !== p.index) return;
  s.homeAvailable = false;
  if (offersItem(world.variant, s.homeKind)) s.homeRespawnAt = world.time + PICKUPS[s.homeKind].respawn;
  leaveSlot(world, s);
}

/** Ends an effect whose time is over. */
export function expirePower(world: World, a: Actor): void {
  if (a.power === null || world.time < a.powerUntil) return;
  world.emit({ type: 'powerupEnd', actor: a.id, kind: a.power });
  a.power = null;
}
