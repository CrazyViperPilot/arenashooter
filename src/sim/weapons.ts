// Weapon state machine (ARCHITECTURE §4.6 / §4.8): switching, cooldown, magazines and reload, auto-switch, pulse regen.
// Phases live on the actor: idle | cooldown | lowering | raising | reloading, `weaponTimer` = seconds left in the phase
// (while idle it holds a small non-positive overflow so continuous fire keeps the exact rate of fire).
import { Vector3 } from 'three';
import { SIM_DT } from '../config/constants';
import {
  AUTO_SWITCH_PRIORITY, PULSE_REGEN_INTERVAL, PULSE_REGEN_THRESHOLD, WEAPON_LOWER_TIME, WEAPON_RAISE_TIME, WEAPONS,
} from '../config/weapons';
import { WEAPON_ORDER, type WeaponId } from '../core/types';
import type { Actor } from './Actor';
import { fireHitscan } from './hitscan';
import { spawnProjectile } from './projectiles';
import type { World } from './World';

/** Weapons in slot order (cycling); single source of truth is core/types (re-exported for existing importers). */
export { WEAPON_ORDER };

const _origin = new Vector3();
const _dir = new Vector3();

/** mag + reserve. */
export function totalAmmo(actor: Actor, id: WeaponId): number {
  const s = actor.weapons[id];
  return s.mag + s.reserve;
}

function hasAmmo(actor: Actor, id: WeaponId): boolean {
  const s = actor.weapons[id];
  const def = WEAPONS[id];
  return s.owned && s.mag + s.reserve >= def.ammoPerShot;
}

/** Ammo currently usable for firing without reloading. */
function loaded(actor: Actor, id: WeaponId): number {
  const s = actor.weapons[id];
  return WEAPONS[id].magSize > 0 ? s.mag : s.reserve;
}

/**
 * Requests a switch to `id` (must be owned). Takes effect when the current phase allows: cooldown / raising finish first,
 * a reload is cancelled, a lowering is retargeted. Returns false when the request is ignored.
 */
export function requestWeaponSwitch(actor: Actor, id: WeaponId): boolean {
  if (!actor.weapons[id].owned) return false;
  if (actor.weaponPhase === 'lowering') {
    actor.pendingWeapon = id;
    return true;
  }
  if (id === actor.weapon && actor.pendingWeapon === null) return false;
  actor.pendingWeapon = id === actor.weapon ? null : id;
  if (actor.weaponPhase === 'reloading' && actor.pendingWeapon !== null) {
    actor.weaponPhase = 'idle';
    actor.weaponTimer = 0;
  }
  return true;
}

/** Applies the autoSwitch setting for a newly picked up weapon: 'better' = higher slot than the current one. */
export function autoSwitchOnPickup(actor: Actor, id: WeaponId, mode: 'never' | 'better' | 'always'): boolean {
  if (mode === 'never' || id === actor.weapon || !hasAmmo(actor, id)) return false;
  if (mode === 'better' && WEAPONS[id].slot <= WEAPONS[actor.pendingWeapon ?? actor.weapon].slot) return false;
  return requestWeaponSwitch(actor, id);
}

/** Adds ammo to the reserve (stored even for unowned weapons), capped by maxAmmo. Returns true if anything was added. */
export function giveAmmo(actor: Actor, id: WeaponId, amount: number): boolean {
  const def = WEAPONS[id];
  const s = actor.weapons[id];
  const add = Math.min(amount, def.maxAmmo - s.mag - s.reserve);
  if (!(add > 0)) return false;
  s.reserve += add;
  return true;
}

/**
 * Grants a weapon plus `ammo`. A newly owned magazine weapon starts with a full(er) magazine. Returns true when the
 * weapon was new or ammo was added.
 */
export function giveWeapon(actor: Actor, id: WeaponId, ammo: number): boolean {
  const s = actor.weapons[id];
  const wasOwned = s.owned;
  s.owned = true;
  const added = giveAmmo(actor, id, ammo);
  const def = WEAPONS[id];
  if (!wasOwned && def.magSize > 0) {
    const move = Math.min(def.magSize - s.mag, s.reserve);
    s.mag += move;
    s.reserve -= move;
  }
  return !wasOwned || added;
}

function bestAlternative(actor: Actor): WeaponId | null {
  for (let i = 0; i < AUTO_SWITCH_PRIORITY.length; i++) {
    const id = AUTO_SWITCH_PRIORITY[i]!;
    if (id !== actor.weapon && hasAmmo(actor, id)) return id;
  }
  return null;
}

function cycleTarget(actor: Actor, dir: 1 | -1): WeaponId | null {
  const ref = actor.pendingWeapon ?? actor.weapon;
  const start = WEAPON_ORDER.indexOf(ref);
  const n = WEAPON_ORDER.length;
  for (let k = 1; k < n; k++) {
    const id = WEAPON_ORDER[(start + dir * k + n * 2) % n]!;
    if (hasAmmo(actor, id)) return id;
  }
  return null;
}

function startReload(world: World, actor: Actor): void {
  actor.weaponPhase = 'reloading';
  actor.weaponTimer = WEAPONS[actor.weapon].reloadTime;
  world.emit({ type: 'reload', actor: actor.id, weapon: actor.weapon, phase: 'start' });
}

function fire(world: World, actor: Actor): void {
  const def = WEAPONS[actor.weapon];
  const slot = actor.weapons[actor.weapon];
  if (actor.power === 'powerAmmo' || world.variant.weapon !== null || (actor.trait !== null && actor.trait.kit !== null)) { /* endless ammo: the shot costs nothing */ }
  else if (def.magSize > 0) slot.mag -= def.ammoPerShot;
  else slot.reserve -= def.ammoPerShot;
  actor.shotsFired++;
  actor.spawnProtectUntil = 0;
  _origin.copy(actor.aimOrigin);
  _dir.copy(actor.aimDir);
  const l = _dir.length();
  if (l > 1e-9) _dir.multiplyScalar(1 / l);
  else _dir.set(0, 0, -1);
  world.emit({
    type: 'fire', actor: actor.id, weapon: def.id,
    origin: [_origin.x, _origin.y, _origin.z], dir: [_dir.x, _dir.y, _dir.z],
  });
  actor.weaponPhase = 'cooldown';
  actor.weaponTimer = Math.max(actor.weaponTimer, -SIM_DT) + def.cooldown;
  if (def.kind === 'hitscan') fireHitscan(world, actor, def);
  else spawnProjectile(world, actor, def, _origin, _dir);
  // Ran dry: queue a switch to the best weapon that still has ammo.
  if (slot.mag + slot.reserve < def.ammoPerShot && actor.pendingWeapon === null) {
    const alt = bestAlternative(actor);
    if (alt !== null) actor.pendingWeapon = alt;
  }
}

export function updateWeapon(world: World, actor: Actor): void {
  const cmd = actor.cmd;

  // Pulse regen: keeps the player from being locked out.
  const pulse = actor.weapons.pulse;
  if (pulse.mag + pulse.reserve < PULSE_REGEN_THRESHOLD) {
    actor.ammoRegenTimer += SIM_DT;
    if (actor.ammoRegenTimer >= PULSE_REGEN_INTERVAL - 1e-9) {
      actor.ammoRegenTimer -= PULSE_REGEN_INTERVAL;
      pulse.reserve += 1;
    }
  } else {
    actor.ammoRegenTimer = 0;
  }

  // Phase timer
  if (actor.weaponPhase !== 'idle') {
    actor.weaponTimer -= SIM_DT;
    if (actor.weaponTimer <= 0) {
      const phase = actor.weaponPhase;
      if (phase === 'cooldown') {
        actor.weaponPhase = 'idle';
        if (WEAPONS[actor.weapon].cooldown >= 1) world.emit({ type: 'weaponReady', actor: actor.id, weapon: actor.weapon });
      } else if (phase === 'reloading') {
        const def = WEAPONS[actor.weapon];
        const s = actor.weapons[actor.weapon];
        const move = Math.min(def.magSize - s.mag, s.reserve);
        s.mag += move;
        s.reserve -= move;
        actor.weaponPhase = 'idle';
        actor.weaponTimer = 0;
        world.emit({ type: 'reload', actor: actor.id, weapon: actor.weapon, phase: 'end' });
      } else if (phase === 'lowering') {
        const next = actor.pendingWeapon ?? actor.weapon;
        actor.pendingWeapon = null;
        if (next !== actor.weapon) {
          actor.weapon = next;
          world.emit({ type: 'weaponSwitch', actor: actor.id, weapon: next });
        }
        actor.weaponPhase = 'raising';
        actor.weaponTimer = WEAPON_RAISE_TIME;
      } else {
        actor.weaponPhase = 'idle';
        actor.weaponTimer = 0;
      }
    }
  }

  // Switch requests
  if (cmd.selectWeapon !== null) requestWeaponSwitch(actor, cmd.selectWeapon);
  else if (cmd.cycleWeapon !== 0) {
    const t = cycleTarget(actor, cmd.cycleWeapon);
    if (t !== null) requestWeaponSwitch(actor, t);
  } else if (cmd.quickSwitch && actor.lastWeapon !== actor.weapon) {
    requestWeaponSwitch(actor, actor.lastWeapon);
  }

  if (actor.weaponPhase === 'idle' && actor.pendingWeapon !== null) {
    if (actor.pendingWeapon !== actor.weapon) actor.lastWeapon = actor.weapon;
    actor.weaponPhase = 'lowering';
    actor.weaponTimer = WEAPON_LOWER_TIME;
    return;
  }
  if (actor.weaponPhase !== 'idle') return;

  const def = WEAPONS[actor.weapon];
  const slot = actor.weapons[actor.weapon];

  // Reload (manual or automatic on an empty magazine)
  if (def.magSize > 0 && slot.reserve > 0 && (slot.mag < def.ammoPerShot || (cmd.reload && slot.mag < def.magSize))) {
    startReload(world, actor);
    return;
  }

  if (cmd.fireHeld || cmd.firePressed) {
    if (loaded(actor, actor.weapon) >= def.ammoPerShot) {
      fire(world, actor);
      return;
    }
    // Fully empty
    const alt = bestAlternative(actor);
    if (alt !== null) {
      world.emit({ type: 'dryFire', actor: actor.id, weapon: actor.weapon });
      requestWeaponSwitch(actor, alt);
    } else if (cmd.firePressed) {
      world.emit({ type: 'dryFire', actor: actor.id, weapon: actor.weapon });
    }
    return;
  }

  actor.weaponTimer = 0; // no banked overflow while not firing
}
