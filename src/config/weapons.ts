// Weapon definitions (ARCHITECTURE §4.8).
import { SELF_DAMAGE_SCALE } from './constants';
import type { WeaponId } from '../core/types';

export interface WeaponDef {
  readonly id: WeaponId;
  readonly name: string;
  readonly shortName: string;
  readonly slot: 1 | 2 | 3 | 4 | 5;
  readonly color: number; // identity colour: viewmodel accents, pickup hologram, HUD, kill feed
  readonly kind: 'hitscan' | 'projectile';
  readonly damage: number; // per pellet / direct hit
  readonly pellets: number;
  readonly spreadRad: number; // cone half-angle; uniform-disk sampling with world.rng
  readonly range: number; // hitscan max distance (0 for projectile weapons)
  readonly cooldown: number; // s between shots
  readonly magSize: number; // 0 = no magazine (fires from reserve)
  readonly reloadTime: number; // 0 when magSize = 0
  readonly ammoPerShot: number;
  readonly spawnAmmo: number; // reserve given on spawn (pulse only; others 0)
  readonly pickupWeaponAmmo: number; // ammo granted with the weapon pickup
  readonly pickupAmmo: number; // ammo pack amount
  readonly maxAmmo: number; // cap for mag + reserve
  readonly projectileSpeed: number;
  readonly projectileRadius: number;
  readonly projectileLifetime: number;
  readonly splashRadius: number;
  readonly splashDamage: number;
  readonly selfDamageScale: number;
  readonly knockback: number; // m/s impulse per 100 damage
  readonly pierce: boolean; // passes through actors (rail)
  readonly bot: { readonly minRange: number; readonly idealRange: number; readonly maxRange: number; readonly preference: number };
  readonly haptic: { readonly intensity: number; readonly ms: number };
  readonly recoil: number; // viewmodel kick (rad), cosmetic only
}

export const WEAPON_LOWER_TIME = 0.12;
export const WEAPON_RAISE_TIME = 0.18;
export const PULSE_REGEN_THRESHOLD = 20; // if pulse mag + reserve < 20: +1 reserve every interval
export const PULSE_REGEN_INTERVAL = 0.5;
export const AUTO_SWITCH_PRIORITY: readonly WeaponId[] = ['rocket', 'plasma', 'shotgun', 'rail', 'pulse']; // when empty

export const WEAPONS: Readonly<Record<WeaponId, WeaponDef>> = {
  pulse: {
    id: 'pulse', name: 'VX-9 Pulse Rifle', shortName: 'PULSE', slot: 1, color: 0x3ef0ff,
    kind: 'hitscan', damage: 4, pellets: 1, spreadRad: 0.012, range: 120, cooldown: 0.09, // T5.2: damage 8 → 4 (44 DPS sidearm; 5 tested: nightmare bot pulse share 48 %; headset feel check pending; power weapons are within ~5 m of every spawn)
    magSize: 40, reloadTime: 1.3, ammoPerShot: 1,
    spawnAmmo: 80, pickupWeaponAmmo: 0, pickupAmmo: 60, maxAmmo: 240,
    projectileSpeed: 0, projectileRadius: 0, projectileLifetime: 0,
    splashRadius: 0, splashDamage: 0, selfDamageScale: SELF_DAMAGE_SCALE,
    knockback: 3, pierce: false,
    bot: { minRange: 0, idealRange: 12, maxRange: 40, preference: 0.25 }, // T5.2: 0.45 → 0.25 (bots use any owned power weapon first)
    haptic: { intensity: 0.15, ms: 20 }, recoil: 0.02, // M3 review: 0.25 numbed the hand at 11 Hz
  },
  shotgun: {
    id: 'shotgun', name: 'Breacher Shotgun', shortName: 'BREACHER', slot: 2, color: 0xffa630,
    kind: 'hitscan', damage: 7, pellets: 12, spreadRad: 0.07, range: 60, cooldown: 0.95, // T5.2: 6 → 7 (84 per blast point-blank)
    magSize: 0, reloadTime: 0, ammoPerShot: 1,
    spawnAmmo: 0, pickupWeaponAmmo: 12, pickupAmmo: 10, maxAmmo: 40,
    projectileSpeed: 0, projectileRadius: 0, projectileLifetime: 0,
    splashRadius: 0, splashDamage: 0, selfDamageScale: SELF_DAMAGE_SCALE,
    knockback: 6, pierce: false,
    bot: { minRange: 0, idealRange: 6, maxRange: 15, preference: 0.8 }, // T5.2: 5 / 12 / 0.7 (bots fight at 9-20 m)
    haptic: { intensity: 0.9, ms: 60 }, recoil: 0.12,
  },
  plasma: {
    id: 'plasma', name: 'Ion Plasma Gun', shortName: 'ION', slot: 3, color: 0xa65bff,
    kind: 'projectile', damage: 12, pellets: 1, spreadRad: 0, range: 0, cooldown: 0.1, // M3 review: 14 → 12 (120 DPS + splash)
    magSize: 40, reloadTime: 1.6, ammoPerShot: 1,
    spawnAmmo: 0, pickupWeaponAmmo: 50, pickupAmmo: 40, maxAmmo: 200,
    projectileSpeed: 38, projectileRadius: 0.1, projectileLifetime: 3.0,
    splashRadius: 0.8, splashDamage: 10, selfDamageScale: 0.5,
    knockback: 3, pierce: false,
    bot: { minRange: 2, idealRange: 10, maxRange: 25, preference: 0.8 }, // T5.2: 0.7 → 0.8
    haptic: { intensity: 0.3, ms: 25 }, recoil: 0.03,
  },
  rocket: {
    id: 'rocket', name: 'Hammerhead Rocket Launcher', shortName: 'HAMMERHEAD', slot: 4, color: 0xff4a3d,
    kind: 'projectile', damage: 85, pellets: 1, spreadRad: 0, range: 0, cooldown: 0.95, // T5.2: 100 / 0.85 → 85 / 0.95 (no one-shot)
    magSize: 0, reloadTime: 0, ammoPerShot: 1,
    spawnAmmo: 0, pickupWeaponAmmo: 8, pickupAmmo: 5, maxAmmo: 25,
    projectileSpeed: 22, projectileRadius: 0.12, projectileLifetime: 6.0,
    splashRadius: 3.2, splashDamage: 50, selfDamageScale: 0.5, // T5.2: splash 85 → 50
    knockback: 16, pierce: false, // T5.2: 10 → 16 (splash 85 → 50 keeps the rocket-jump impulse)
    bot: { minRange: 4, idealRange: 12, maxRange: 30, preference: 0.75 }, // T5.2: 0.85 → 0.75
    haptic: { intensity: 0.7, ms: 80 }, recoil: 0.1,
  },
  rail: {
    id: 'rail', name: 'Lancer Railgun', shortName: 'LANCER', slot: 5, color: 0x6dff7a,
    kind: 'hitscan', damage: 90, pellets: 1, spreadRad: 0, range: 200, cooldown: 1.5, // M3 review: no one-shot on a fresh spawn
    magSize: 0, reloadTime: 0, ammoPerShot: 1,
    spawnAmmo: 0, pickupWeaponAmmo: 8, pickupAmmo: 5, maxAmmo: 20,
    projectileSpeed: 0, projectileRadius: 0, projectileLifetime: 0,
    splashRadius: 0, splashDamage: 0, selfDamageScale: SELF_DAMAGE_SCALE,
    knockback: 4, pierce: true,
    bot: { minRange: 6, idealRange: 22, maxRange: 200, preference: 0.8 }, // T5.2: 10 / 30 → 6 / 22
    haptic: { intensity: 1.0, ms: 90 }, recoil: 0.15,
  },
};
