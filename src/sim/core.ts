// The Core (docs/campaign): the end of the campaign, a machine that floats through the open shaft of DEEP CALDERA. Three stages. While its
// anchors stand, nothing hurts it; when the last one falls it lies open until a third of it is gone, then it closes again and new anchors
// come up higher in the vent. Every attack shows itself before it hits: the eye glows, the beam stands still before it fires.
// It moves on rails of its own and never looks for a way, so it costs less than one bot. No allocations after `createCore`.
import { Vector3 } from 'three';
import {
  ANCHOR_RADIUS, ANCHORS, ANCHOR_SPOTS, BEAM_LOCK, CORE_COLOR, CORE_ORBIT, CORE_RADIUS, CORE_SPEED, CORE_STAGES, CORE_TUNING, CORE_WAKE,
  VOLLEY_GAP, WINDUP, type CoreAttack, type CoreTuning,
} from '../config/campaign';
import { SIM_DT } from '../config/constants';
import { WEAPONS } from '../config/weapons';
import { clamp, wrapAngle } from '../core/math';
import type { Rng } from '../core/rng';
import type { WeaponId } from '../core/types';
import type { Actor } from './Actor';
import { createTrace } from './collision/trace';
import { fireHitscan } from './hitscan';
import { spawnProjectile } from './projectiles';
import type { World } from './World';

/** rad/s the eye turns: at rest and while it aims, and how fast its beam follows somebody. */
const EYE_TURN = 3.2, BEAM_TURN = 0.62;
const CHEST = 1.0;
/** The rockets of a salvo land around the player, m. */
const LOB_SPREAD = 2.4;
/** Without a line to the player it looks again after this long. */
const BLIND_WAIT = 0.6;
/** A closed Core leaves the work to its guards more often. */
const CLOSED_REST = 1.5;
const FLOAT = 0.35; // m it sways up and down
const ATTACKS: readonly CoreAttack[] = ['fan', 'lobs', 'beam'];

export interface CoreState {
  readonly actor: Actor;
  readonly anchors: readonly Actor[];
  readonly tuning: CoreTuning;
  /** 0, 1, 2 */
  stage: number;
  open: boolean;
  /** Since when it has been open or closed. */
  since: number;
  /** Place on the circle (rad) and height of its middle. */
  angle: number;
  y: number;
  /** Where the eye looks, a unit vector. The beam goes exactly there. */
  readonly eye: Vector3;
  attack: CoreAttack | null;
  phase: 'rest' | 'windup' | 'lock' | 'volley';
  phaseSince: number;
  until: number;
  volley: number;
  /** Anchors standing at the last tick. */
  left: number;
}

const _to = new Vector3();
const _dir = new Vector3();
const _mid = new Vector3();
const _from = new Vector3();
const _side = new Vector3();
const _tr = createTrace();
const UP = new Vector3(0, 1, 0);

function place(a: Actor, x: number, y: number, z: number): void {
  a.pos.set(x, y - a.orb, z);
}

/** The Core and its anchors as actors: whatever hits a bot hits them too, but they neither walk nor carry a weapon. */
export function createCore(world: World): CoreState {
  const tuning = CORE_TUNING[world.config.difficulty], angle = Math.PI / 4;
  const ball = (name: string, radius: number, health: number): Actor => {
    const a = world.addActor('dummy', name, CORE_COLOR);
    a.orb = radius;
    a.maxHealth = a.health = health;
    a.trait = { level: 0, health, armor: 0, speed: 1, damage: tuning.damage, scale: 1, kit: null };
    return a;
  };
  const actor = ball('HALCYON', CORE_RADIUS, tuning.health);
  const core: CoreState = {
    actor, anchors: Array.from({ length: ANCHORS }, (_, i) => ball(`ANCHOR ${i + 1}`, ANCHOR_RADIUS, tuning.anchorHealth)), tuning,
    stage: 0, open: false, since: 0, angle, y: 12, eye: new Vector3(-Math.cos(angle), 0, -Math.sin(angle)), attack: null, phase: 'rest', phaseSince: 0, until: Infinity, volley: 0, left: ANCHORS,
  };
  move(core, 0);
  close(core, 0);
  for (const a of [actor, ...core.anchors]) { a.alive = true; a.prevPos.copy(a.pos); }
  return core;
}

export function openingCore(world: World, c: CoreState): void {
  c.since = world.time;
  c.until = world.time + CORE_WAKE;
  emit(world, c, 'closed');
}

function emit(world: World, c: CoreState, part: 'closed' | 'open' | 'dead'): void {
  const p = c.actor.pos;
  world.emit({ type: 'core', part, stage: c.stage, pos: [p.x, p.y + CORE_RADIUS, p.z] });
}

/** Shield up, anchors of this stage in place. */
function close(c: CoreState, stage: number): void {
  c.stage = stage;
  c.open = false;
  c.left = ANCHORS;
  c.actor.god = true;
  for (let i = 0; i < c.anchors.length; i++) {
    const a = c.anchors[i]!, [x, y, z] = ANCHOR_SPOTS[stage]![i]!;
    a.health = a.maxHealth;
    a.alive = true;
    place(a, x, y, z);
    a.prevPos.copy(a.pos);
  }
}

/** Health at which the open Core closes again. */
function floorOf(c: CoreState): number {
  return (c.actor.maxHealth * (CORE_STAGES - 1 - c.stage)) / CORE_STAGES;
}

export function anchorsLeft(c: CoreState): number {
  let n = 0;
  for (let i = 0; i < c.anchors.length; i++) if (c.anchors[i]!.alive) n++;
  return n;
}

export function stepCore(world: World, c: CoreState, rng: Rng): void {
  const now = world.time, a = c.actor;
  if (!a.alive && c.stage === CORE_STAGES - 1) {
    emit(world, c, 'dead');
    return;
  }
  a.alive = true; // no hit is strong enough to skip a stage
  if (!c.open) {
    let left = 0, fell: Actor | null = null;
    for (let i = 0; i < c.anchors.length; i++) {
      const o = c.anchors[i]!;
      o.vel.set(0, 0, 0);
      if (o.alive) left++;
      else if (fell === null || o.deathTime > fell.deathTime) fell = o;
    }
    if (fell !== null && left < c.left) world.emit({ type: 'anchor', actor: fell.id, left, pos: [fell.pos.x, fell.pos.y + ANCHOR_RADIUS, fell.pos.z] });
    c.left = left;
    if (left === 0) {
      c.open = true;
      c.since = now;
      a.god = false;
      rest(c, now, 1.2);
      emit(world, c, 'open');
    }
  } else if (a.health <= floorOf(c)) {
    a.health = floorOf(c);
    close(c, c.stage + 1);
    c.since = now;
    rest(c, now, 2);
    emit(world, c, 'closed');
  }
  const me = world.actors[0]!;
  fly(c, me, now);
  strike(world, c, me, now, rng);
}

/** Follows the player around the needle, a little ahead, and up and down the vent with them. */
function fly(c: CoreState, me: Actor, now: number): void {
  const o = CORE_ORBIT, sway = Math.sin(now * 0.31) * 0.7, want = Math.atan2(me.pos.z, me.pos.x) + sway;
  const top = CORE_SPEED[c.open ? 1 : 0]! * SIM_DT, bodyX = Math.abs(o.r * Math.cos(c.angle));
  let turn = clamp(wrapAngle(want - c.angle) * 0.05, -top, top);
  // Two ramps cross the circle below the crown: it passes under them or not at all.
  const next = Math.abs(o.r * Math.cos(c.angle + turn)), high = c.y > o.yBridge + 0.02;
  if (high && next < o.xBridge && next < bodyX) turn = 0;
  c.angle = wrapAngle(c.angle + turn);
  const under = Math.abs(o.r * Math.cos(c.angle)) < o.xBridge + 0.8;
  const y = clamp(me.pos.y + 3 + Math.sin(now * 0.9) * FLOAT, o.yMin, under ? o.yBridge : o.yMax);
  c.y += clamp((y - c.y) * 0.04, -o.climb * SIM_DT, o.climb * SIM_DT);
  move(c, SIM_DT);
}

function move(c: CoreState, dt: number): void {
  const a = c.actor, x = CORE_ORBIT.r * Math.cos(c.angle), z = CORE_ORBIT.r * Math.sin(c.angle), y = c.y - a.orb;
  if (dt > 0) a.vel.set((x - a.pos.x) / dt, (y - a.pos.y) / dt, (z - a.pos.z) / dt);
  a.pos.set(x, y, z);
}

function rest(c: CoreState, now: number, seconds: number): void {
  c.phase = 'rest';
  c.attack = null;
  c.phaseSince = now;
  c.until = now + seconds;
}

function enter(c: CoreState, phase: CoreState['phase'], now: number, seconds: number): void {
  c.phase = phase;
  c.phaseSince = now;
  c.until = now + seconds;
}

/** 0..1 while an attack builds up (render/BossView.ts). */
export function windup(c: CoreState, now: number): number {
  return c.phase === 'windup' ? clamp((now - c.phaseSince) / Math.max(1e-3, c.until - c.phaseSince), 0, 1) : c.phase === 'rest' ? 0 : 1;
}

/** Turns the eye towards `_to`, at most `rate` rad/s. */
function look(c: CoreState, rate: number): void {
  const e = c.eye, angle = Math.acos(clamp(e.dot(_to), -1, 1)), step = rate * SIM_DT;
  if (angle <= step || angle < 1e-4) { e.copy(_to); return; }
  _side.copy(_to).addScaledVector(e, -e.dot(_to));
  if (_side.lengthSq() < 1e-10) _side.set(e.z, 0, -e.x).addScaledVector(UP, 1e-3); // exactly behind it
  e.multiplyScalar(Math.cos(step)).addScaledVector(_side.normalize(), Math.sin(step)).normalize();
}

function strike(world: World, c: CoreState, me: Actor, now: number, rng: Rng): void {
  const a = c.actor;
  _mid.set(a.pos.x, a.pos.y + a.orb, a.pos.z);
  _to.set(me.pos.x, me.pos.y + CHEST, me.pos.z).sub(_mid);
  const dist = _to.length();
  _to.multiplyScalar(1 / Math.max(dist, 1e-6));
  if (c.phase !== 'lock') look(c, c.phase === 'windup' && c.attack === 'beam' ? BEAM_TURN + 2.4 * (1 - windup(c, now)) : EYE_TURN);
  if (now < c.until) return;
  const t = c.tuning, hard = (c.stage + (c.open ? 1 : 0)) / CORE_STAGES;
  const pause = (t.rest[0] + (t.rest[1] - t.rest[0]) * hard) * (c.open ? 1 : CLOSED_REST);
  if (c.phase === 'rest') {
    if (!me.alive || now < me.spawnProtectUntil || !sees(world, me)) { rest(c, now, BLIND_WAIT); return; }
    const pick = ATTACKS[rng.int(c.stage === 0 && !c.open ? 2 : 3)]!; // the beam comes with the first open stage
    c.attack = pick;
    c.volley = 0;
    enter(c, 'windup', now, pick === 'beam' ? t.aim : WINDUP);
    world.emit({ type: 'coreAttack', attack: pick, pos: [_mid.x, _mid.y, _mid.z] });
    return;
  }
  if (c.attack === 'beam') {
    if (c.phase === 'windup') { enter(c, 'lock', now, BEAM_LOCK); return; }
    a.aimOrigin.copy(_mid);
    a.aimDir.copy(c.eye);
    fired(world, a, 'rail', c.eye);
    fireHitscan(world, a, WEAPONS.rail);
    rest(c, now, pause);
    return;
  }
  if (c.attack === 'fan') {
    // Every second volley fills the gaps of the one before.
    const n = t.bolts - (c.volley % 2), gap = (2 * t.fan) / (t.bolts - 1);
    fired(world, a, 'plasma', _to);
    for (let i = 0; i < n; i++) bolt(world, a, 'plasma', _dir.copy(_to).applyAxisAngle(UP, (i - (n - 1) / 2) * gap));
    next(c, now, t.volleys, VOLLEY_GAP, pause);
    return;
  }
  // Rockets: the first one at the player, the others where they might run to.
  const way = rng.float() * Math.PI * 2, off = c.volley === 0 ? 0 : LOB_SPREAD;
  _dir.set(me.pos.x + Math.cos(way) * off, me.pos.y + 0.2, me.pos.z + Math.sin(way) * off).sub(_mid).normalize();
  fired(world, a, 'rocket', _dir);
  bolt(world, a, 'rocket', _dir);
  next(c, now, t.rockets + (c.stage === CORE_STAGES - 1 ? 1 : 0), VOLLEY_GAP * 0.8, pause);
}

function next(c: CoreState, now: number, volleys: number, gap: number, pause: number): void {
  c.volley++;
  if (c.volley < volleys) enter(c, 'volley', now, gap);
  else rest(c, now, pause);
}

function sees(world: World, me: Actor): boolean {
  world.col.traceRay(_mid, me.eyePos, _tr);
  return !_tr.startSolid && _tr.fraction >= 1;
}

function bolt(world: World, a: Actor, weapon: WeaponId, dir: Vector3): void {
  spawnProjectile(world, a, WEAPONS[weapon], _from.copy(_mid).addScaledVector(dir, a.orb), dir);
}

/** For the ears and the muzzle flash. */
function fired(world: World, a: Actor, weapon: WeaponId, dir: Vector3): void {
  _from.copy(_mid).addScaledVector(dir, a.orb);
  world.emit({ type: 'fire', actor: a.id, weapon, origin: [_from.x, _from.y, _from.z], dir: [dir.x, dir.y, dir.z] });
}
