// Projectile pool, swept movement, impact and splash (ARCHITECTURE §7.3). Allocation-free after module load.
// Per tick a projectile moves from `pos` to `pos + vel·dt`: the world is swept with `traceBox(half = radius)`, actors
// with `rayCapsule(…, HIT_RADIUS + radius)` (the owner is skipped during the first OWNER_GRACE seconds); the nearest
// hit wins. Explosions deal `damage` to the directly hit actor and falloff splash (LOS-checked) to everyone else.
import { Vector3 } from 'three';
import { HIT_RADIUS, SIM_DT } from '../config/constants';
import type { WeaponDef } from '../config/weapons';
import { WEAPONS } from '../config/weapons';
import type { Actor } from './Actor';
import { closestPointOnSegment, rayCapsule } from './collision/capsule';
import { createTrace } from './collision/trace';
import { applyDamage, createDamageInfo } from './damage';
import type { Projectile, World } from './World';

/** Seconds after firing during which a projectile cannot hit its owner. */
export const PROJECTILE_OWNER_GRACE = 0.1;
/** Distance in front of the aim origin where projectiles appear (§6.6). */
export const PROJECTILE_SPAWN_OFFSET = 0.25;
/** Upward bias added to the knockback direction (§7.3). */
export const KNOCKBACK_UP_BIAS = 0.3;
/** The LOS ray of a splash starts this far off the impact surface. */
const LOS_OFFSET = 0.05;

const _trace = createTrace();
const _los = createTrace();
const _half = new Vector3();
const _start = new Vector3();
const _end = new Vector3();
const _dir = new Vector3();
const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();
const _hull = new Vector3();
const _normal = new Vector3();
const _explosion = new Vector3();
const _losStart = new Vector3();
const _kbDir = new Vector3();
const _info = createDamageInfo();
const nextIds = new WeakMap<World, number>();

function allocId(world: World): number {
  const id = nextIds.get(world) ?? 1;
  nextIds.set(world, id + 1);
  return id;
}

/**
 * Spawns a projectile for a projectile weapon at `origin + dir·0.25` (at `origin` when that point or the path to it is
 * blocked by geometry). `dir` must be a unit vector. Returns null when the pool is exhausted.
 */
export function spawnProjectile(world: World, owner: Actor, def: WeaponDef, origin: Vector3, dir: Vector3): Projectile | null {
  let slot: Projectile | null = null;
  const pool = world.projectiles;
  for (let i = 0; i < pool.length; i++) {
    const p = pool[i]!;
    if (!p.active) { slot = p; break; }
  }
  if (slot === null) return null;

  const r = def.projectileRadius;
  _half.set(r, r, r);
  _start.copy(origin);
  _end.set(origin.x + dir.x * PROJECTILE_SPAWN_OFFSET, origin.y + dir.y * PROJECTILE_SPAWN_OFFSET, origin.z + dir.z * PROJECTILE_SPAWN_OFFSET);
  world.col.traceBox(_start, _end, _half, _trace);
  if (_trace.fraction >= 1) slot.pos.copy(_end);
  else slot.pos.copy(origin);

  slot.active = true;
  slot.id = allocId(world);
  slot.weapon = def.id;
  slot.owner = owner.id;
  slot.prevPos.copy(slot.pos);
  slot.vel.set(dir.x * def.projectileSpeed, dir.y * def.projectileSpeed, dir.z * def.projectileSpeed);
  slot.spawnTime = world.time;
  slot.radius = r;
  world.emit({ type: 'projectileFired', id: slot.id, weapon: def.id, owner: owner.id, pos: [slot.pos.x, slot.pos.y, slot.pos.z] });
  return slot;
}

/**
 * Explodes `p` at `_explosion` with surface normal `_normal` (both module scratch, set by the caller). `direct` is the
 * actor hit by the projectile body (null for world impacts / expiry); it takes `damage` instead of splash.
 */
function explode(world: World, p: Projectile, def: WeaponDef, direct: Actor | null): void {
  world.emit({
    type: 'projectileHit', id: p.id, weapon: p.weapon, owner: p.owner,
    pos: [_explosion.x, _explosion.y, _explosion.z], normal: [_normal.x, _normal.y, _normal.z],
    hitActor: direct !== null ? direct.id : -1, radius: def.splashRadius,
  });

  _info.attacker = p.owner;
  _info.cause = def.id;
  _info.point = _explosion;
  _losStart.set(_explosion.x + _normal.x * LOS_OFFSET, _explosion.y + _normal.y * LOS_OFFSET, _explosion.z + _normal.z * LOS_OFFSET);

  const actors = world.actors;
  // Direct hit first (full damage, no splash for the victim).
  if (direct !== null && direct.alive && def.damage > 0) {
    if (knockbackDir(direct, p)) {
      _info.dir = _kbDir;
      _info.knockback = (def.knockback * def.damage) / 100;
    } else {
      _info.dir = null;
      _info.knockback = 0;
    }
    _info.amount = def.damage;
    _info.splash = false;
    applyDamage(world, direct, _info);
  }

  if (def.splashRadius <= 0 || def.splashDamage <= 0) return;
  for (let i = 0; i < actors.length; i++) {
    const v = actors[i]!;
    if (!v.alive || v === direct) continue;
    v.capsule(_a, _b);
    closestPointOnSegment(_a, _b, _explosion, _c);
    const dist = Math.max(0, _c.distanceTo(_explosion) - HIT_RADIUS);
    if (dist >= def.splashRadius) continue;
    v.hullCenter(_hull);
    world.col.traceRay(_losStart, _hull, _los);
    if (_los.fraction < 1) continue;
    const dmg = def.splashDamage * (1 - dist / def.splashRadius);
    if (!(dmg > 0)) continue;
    if (knockbackDir(v, p)) {
      _info.dir = _kbDir;
      _info.knockback = (def.knockback * dmg) / 100;
    } else {
      _info.dir = null;
      _info.knockback = 0;
    }
    _info.amount = dmg;
    _info.splash = true;
    applyDamage(world, v, _info);
  }
}

/** Writes normalize(hullCentre − explosion + (0, 0.3, 0)) to `_kbDir`; falls back to the projectile heading. */
function knockbackDir(v: Actor, p: Projectile): boolean {
  v.hullCenter(_hull);
  _kbDir.set(_hull.x - _explosion.x, _hull.y - _explosion.y + KNOCKBACK_UP_BIAS, _hull.z - _explosion.z);
  let l = _kbDir.length();
  if (l < 1e-6) {
    _kbDir.copy(p.vel);
    l = _kbDir.length();
    if (l < 1e-6) return false;
  }
  _kbDir.multiplyScalar(1 / l);
  return true;
}

/** Advances every active projectile by one tick; handles impacts, splash and lifetime expiry. */
export function updateProjectiles(world: World): void {
  const projectiles = world.projectiles;
  const actors = world.actors;
  const time = world.time;
  for (let pi = 0; pi < projectiles.length; pi++) {
    const p = projectiles[pi]!;
    if (!p.active) continue;
    const def = WEAPONS[p.weapon];
    const speed = p.vel.length();
    if (speed < 1e-9) { p.active = false; continue; }
    _dir.copy(p.vel).multiplyScalar(1 / speed);

    // Lifetime: rockets explode in place, plasma just vanishes.
    if (time - p.spawnTime >= def.projectileLifetime) {
      p.active = false;
      if (def.id === 'rocket') {
        _explosion.copy(p.pos);
        _normal.copy(_dir).negate();
        explode(world, p, def, null);
      }
      continue;
    }

    const dist = speed * SIM_DT;
    _start.copy(p.pos);
    _end.set(p.pos.x + _dir.x * dist, p.pos.y + _dir.y * dist, p.pos.z + _dir.z * dist);
    _half.set(p.radius, p.radius, p.radius);
    world.col.traceBox(_start, _end, _half, _trace);
    const worldHit = _trace.fraction < 1;
    const worldDist = worldHit ? _trace.fraction * dist : dist;

    // Actors: nearest capsule hit before the world hit.
    let hitActor: Actor | null = null;
    let hitDist = worldDist;
    const graceOver = time - p.spawnTime >= PROJECTILE_OWNER_GRACE;
    for (let i = 0; i < actors.length; i++) {
      const v = actors[i]!;
      if (!v.alive || (v.id === p.owner && !graceOver)) continue;
      v.capsule(_a, _b);
      const d = rayCapsule(_start, _dir, hitDist, _a, _b, HIT_RADIUS + p.radius);
      if (d >= 0 && d <= hitDist) {
        hitDist = d;
        hitActor = v;
      }
    }

    if (hitActor !== null) {
      _explosion.set(_start.x + _dir.x * hitDist, _start.y + _dir.y * hitDist, _start.z + _dir.z * hitDist);
      hitActor.capsule(_a, _b);
      closestPointOnSegment(_a, _b, _explosion, _c);
      _normal.subVectors(_explosion, _c);
      if (_normal.lengthSq() < 1e-12) _normal.copy(_dir).negate();
      else _normal.normalize();
      p.pos.copy(_explosion);
      p.active = false;
      explode(world, p, def, hitActor);
    } else if (worldHit) {
      _explosion.copy(_trace.endPos);
      if (_trace.startSolid || _trace.normal.lengthSq() < 1e-12) _normal.copy(_dir).negate();
      else _normal.copy(_trace.normal);
      p.pos.copy(_explosion);
      p.active = false;
      explode(world, p, def, null);
    } else {
      p.pos.copy(_end);
    }
  }
}
