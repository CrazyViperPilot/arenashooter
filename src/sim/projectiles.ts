// STUB (T1.6): replaced by T2.1 with the projectile pool, swept movement, impact and splash.
import type { Vector3 } from 'three';
import type { WeaponDef } from '../config/weapons';
import type { Actor } from './Actor';
import type { Projectile, World } from './World';

export function spawnProjectile(_world: World, _owner: Actor, _def: WeaponDef, _origin: Vector3, _dir: Vector3): Projectile | null {
  return null;
}

export function updateProjectiles(_world: World): void {}
