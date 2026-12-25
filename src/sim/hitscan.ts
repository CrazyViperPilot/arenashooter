// Hitscan weapons (pulse, shotgun, rail): spread, pellets, range, pierce. One `hitscan` event per ray; damage is
// aggregated per victim per shot (one `damage` event, one knockback impulse, one `shotsHit`).
import { Vector3 } from 'three';
import { MAX_ACTORS } from '../config/constants';
import type { WeaponDef } from '../config/weapons';
import { closestPointOnSegment, rayCapsule } from './collision/capsule';
import { createTrace } from './collision/trace';
import { hitTarget } from './climb';
import { applyDamage, createDamageInfo } from './damage';
import type { Actor } from './Actor';
import type { World } from './World';

const _trace = createTrace();
const _aim = new Vector3();
const _right = new Vector3();
const _up = new Vector3();
const _dir = new Vector3();
const _end = new Vector3();
const _a = new Vector3();
const _b = new Vector3();
const _p = new Vector3();
const _c = new Vector3();
const _normal = new Vector3();
const _info = createDamageInfo();
const _hitDamage = new Float64Array(MAX_ACTORS * 2);
const _hitDir = Array.from({ length: MAX_ACTORS * 2 }, () => new Vector3());
const _hitPoint = Array.from({ length: MAX_ACTORS * 2 }, () => new Vector3());
const _hitDist = new Float64Array(MAX_ACTORS * 2);
const _hitOrder = new Int32Array(MAX_ACTORS * 2);

/** Fires `def.pellets` rays from `actor.aimOrigin` along `actor.aimDir` with uniform-disk spread (world.rng). */
export function fireHitscan(world: World, actor: Actor, def: WeaponDef): void {
  const origin = actor.aimOrigin;
  _aim.copy(actor.aimDir);
  const len = _aim.length();
  if (len < 1e-9) _aim.set(0, 0, -1);
  else _aim.multiplyScalar(1 / len);
  if (Math.abs(_aim.y) > 0.999) _right.set(1, 0, 0);
  else _right.set(0, 1, 0);
  _right.cross(_aim).normalize();
  _up.crossVectors(_aim, _right);

  const actors = world.actors;
  const n = Math.min(actors.length, _hitDamage.length);
  for (let i = 0; i < n; i++) {
    _hitDamage[i] = 0;
    _hitDir[i]!.set(0, 0, 0);
    _hitDist[i] = Infinity;
  }
  const tanSpread = Math.tan(def.spreadRad);

  for (let pellet = 0; pellet < def.pellets; pellet++) {
    _dir.copy(_aim);
    if (tanSpread > 0) {
      const r = tanSpread * Math.sqrt(world.rng.float());
      const th = world.rng.float() * Math.PI * 2;
      const rx = r * Math.cos(th), ry = r * Math.sin(th);
      _dir.x += _right.x * rx + _up.x * ry;
      _dir.y += _right.y * rx + _up.y * ry;
      _dir.z += _right.z * rx + _up.z * ry;
      _dir.normalize();
    }

    // World
    _end.set(origin.x + _dir.x * def.range, origin.y + _dir.y * def.range, origin.z + _dir.z * def.range);
    world.col.traceRay(origin, _end, _trace);
    const worldHit = _trace.fraction < 1;
    let worldDist = worldHit ? _trace.fraction * def.range : def.range;
    let worldSurface = worldHit ? _trace.surface : null;
    if (worldHit) _normal.copy(_trace.normal);
    else _normal.copy(_dir).negate();
    if (world.climb !== null) {
      const d = hitTarget(world, origin, _dir, worldDist);
      if (d >= 0) {
        worldDist = d;
        worldSurface = 'energy';
        _normal.copy(_dir).negate();
      }
    }

    // Actors: collect hits within worldDist
    let hits = 0;
    for (let i = 0; i < n; i++) {
      const v = actors[i]!;
      if (!v.alive || v === actor) continue;
      v.capsule(_a, _b);
      const d = rayCapsule(origin, _dir, worldDist, _a, _b, v.hitRadius);
      if (d < 0) continue;
      _hitOrder[hits++] = i;
      _hitDist[i] = d;
    }
    // Nearest first (insertion sort, tiny n)
    for (let i = 1; i < hits; i++) {
      const k = _hitOrder[i]!;
      let j = i - 1;
      while (j >= 0 && _hitDist[_hitOrder[j]!]! > _hitDist[k]!) {
        _hitOrder[j + 1] = _hitOrder[j]!;
        j--;
      }
      _hitOrder[j + 1] = k;
    }
    const used = def.pierce ? hits : Math.min(hits, 1);
    for (let h = 0; h < used; h++) {
      const i = _hitOrder[h]!;
      const v = actors[i]!;
      const d = _hitDist[i]!;
      _hitDamage[i] = _hitDamage[i]! + def.damage;
      _hitDir[i]!.add(_dir);
      _p.set(origin.x + _dir.x * d, origin.y + _dir.y * d, origin.z + _dir.z * d);
      if (_hitDamage[i] === def.damage) _hitPoint[i]!.copy(_p); // first pellet's point
      if (h === 0 && !def.pierce) {
        v.capsule(_a, _b);
        closestPointOnSegment(_a, _b, _p, _c);
        _normal.subVectors(_p, _c);
        if (_normal.lengthSq() < 1e-12) _normal.copy(_dir).negate();
        else _normal.normalize();
      }
    }

    // Event: one per ray
    let toDist = worldDist;
    let hitActor = -1;
    let surface = worldSurface;
    if (hits > 0) {
      hitActor = actors[_hitOrder[0]!]!.id;
      if (!def.pierce) {
        toDist = _hitDist[_hitOrder[0]!]!;
        surface = null;
      }
    }
    world.emit({
      type: 'hitscan',
      actor: actor.id,
      weapon: def.id,
      from: [origin.x, origin.y, origin.z],
      to: [origin.x + _dir.x * toDist, origin.y + _dir.y * toDist, origin.z + _dir.z * toDist],
      hitActor,
      normal: [_normal.x, _normal.y, _normal.z],
      surface,
    });
  }

  // Aggregated damage per victim
  for (let i = 0; i < n; i++) {
    const total = _hitDamage[i]!;
    if (total <= 0) continue;
    const dir = _hitDir[i]!.normalize();
    _info.attacker = actor.id;
    _info.cause = def.id;
    _info.amount = total;
    _info.dir = dir;
    _info.knockback = (def.knockback * total) / 100;
    _info.point = _hitPoint[i]!;
    _info.splash = false;
    applyDamage(world, actors[i]!, _info);
  }
}
