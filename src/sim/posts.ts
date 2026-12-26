// Enemies on the climb (docs/highline): guards are bots that keep to their roof, drones hang beside the course and follow the climber on
// a line of their own. A drone shows every salvo before it comes and aims at where the climber goes only halfway, so whoever keeps
// moving is mostly missed. Drones neither walk nor look for a way: they are balls like the Core. No allocations after `createPosts`.
import { Vector3 } from 'three';
import { DRONE, GUARD_DAMAGE, GUARD_HEALTH } from '../config/climb';
import { SIM_DT } from '../config/constants';
import type { BotTrait } from '../config/survival';
import { WEAPONS } from '../config/weapons';
import { clamp } from '../core/math';
import { Rng } from '../core/rng';
import type { PostDef, SpawnDef } from '../maps/MapDef';
import type { Actor } from './Actor';
import { createTrace } from './collision/trace';
import { spawnProjectile } from './projectiles';
import { respawnActor } from './spawns';
import type { World } from './World';

const RNG_SALT = 0xd407;
const DRONE_COLOR = 0xff2f9e; // the colour of its bolts; the balloons are red
const DEG = Math.PI / 180, CHEST = 1.1;
const TRAIT: BotTrait = { level: 0, health: GUARD_HEALTH, armor: 0, speed: 1, damage: GUARD_DAMAGE, scale: 1, kit: null };
const DRONE_TRAIT: BotTrait = { ...TRAIT, health: DRONE.health, damage: 1 };
const _mid = new Vector3();
const _to = new Vector3();
const _from = new Vector3();
const _tr = createTrace();

export interface Post {
  readonly def: PostDef;
  /** Who stands there; null = no bots in this world (a test without them). */
  actor: Actor | null;
  down: boolean;
  /** Drones: place on the line from its middle (m), and what the next salvo is up to. */
  at: number;
  phase: 'rest' | 'windup' | 'salvo';
  phaseSince: number;
  until: number;
  shots: number;
}

export interface PostsState {
  readonly list: readonly Post[];
  readonly rng: Rng;
  kills: number;
}

export function createPosts(defs: readonly PostDef[], seed: number): PostsState {
  return {
    list: defs.map((def) => ({ def, actor: null, down: false, at: 0, phase: 'rest', phaseSince: 0, until: 0, shots: 0 })),
    rng: new Rng(seed).fork(RNG_SALT), kills: 0,
  };
}

/** The guards take the bots that are there, the drones join after everybody else. Once per world, before the views are built. */
export function addDrones(world: World, s: PostsState): void {
  let bot = 1, n = 0;
  for (const p of s.list) {
    if (p.actor !== null) continue;
    if (p.def.kind === 'guard') {
      while (bot < world.actors.length && world.actors[bot]!.kind !== 'bot') bot++;
      p.actor = world.actors[bot++] ?? null;
      if (p.actor !== null) p.actor.trait = TRAIT;
      continue;
    }
    const a = world.addActor('dummy', `DRONE ${++n}`, DRONE_COLOR);
    a.orb = DRONE.radius;
    a.trait = DRONE_TRAIT;
    p.actor = a;
  }
}

/** Everybody at their post, fresh. */
export function placePosts(world: World, s: PostsState): void {
  s.kills = 0;
  for (const p of s.list) {
    const a = p.actor;
    if (a === null) continue;
    p.down = false;
    if (p.def.kind === 'guard') {
      const at: SpawnDef = { pos: p.def.pos, yawDeg: p.def.yawDeg };
      respawnActor(world, a, at);
      a.spawnProtectUntil = 0;
      a.home.copy(a.pos);
      continue;
    }
    a.alive = true;
    a.maxHealth = a.health = DRONE.health;
    p.at = 0;
    p.phase = 'rest';
    p.until = p.phaseSince = world.time;
    hover(p, a, world.time, 0);
    a.prevPos.copy(a.pos);
  }
}

/** It may shoot: its stretch is being climbed, or somebody shot at it first. */
export function awake(p: Post, checkpoint: number): boolean {
  const a = p.actor;
  return a !== null && a.alive && ((checkpoint >= p.def.from && checkpoint <= p.def.to) || a.health < a.maxHealth);
}

export function postOf(s: PostsState, actor: number): Post | null {
  for (let i = 0; i < s.list.length; i++) if (s.list[i]!.actor?.id === actor) return s.list[i]!;
  return null;
}

/** 0..1 while a drone builds up its salvo (render/course/DroneView.ts). */
export function charge(p: Post, now: number): number {
  return p.phase === 'windup' ? clamp((now - p.phaseSince) / DRONE.windup, 0, 1) : p.phase === 'salvo' ? 1 : 0;
}

function hover(p: Post, a: Actor, now: number, dt: number): void {
  if (p.def.kind !== 'drone') return;
  const { pos, along } = p.def, bob = Math.sin(now * 1.7 + a.id) * DRONE.bob;
  const x = pos[0] + (along === 'x' ? p.at : 0), y = pos[1] + (along === 'y' ? p.at : 0) + bob - a.orb, z = pos[2] + (along === 'z' ? p.at : 0);
  if (dt > 0) a.vel.set((x - a.pos.x) / dt, (y - a.pos.y) / dt, (z - a.pos.z) / dt);
  else a.vel.set(0, 0, 0);
  a.pos.set(x, y, z);
}

/** Once per tick while the match runs: drones fly and shoot, whoever fell is counted. */
export function stepPosts(world: World, s: PostsState, checkpoint: number): void {
  const now = world.time, me = world.actors[0]!;
  let busy = false;
  for (let i = 0; i < s.list.length; i++) if (s.list[i]!.phase !== 'rest') busy = true;
  for (let i = 0; i < s.list.length; i++) {
    const p = s.list[i]!, a = p.actor;
    if (a === null) continue;
    if (!a.alive) {
      if (p.down) continue;
      p.down = true;
      p.phase = 'rest';
      a.vel.set(0, 0, 0);
      s.kills++;
      continue;
    }
    if (p.def.kind !== 'drone') continue;
    const { along, pos, reach } = p.def, up = awake(p, checkpoint);
    const mine = along === 'x' ? me.pos.x - pos[0] : along === 'y' ? me.pos.y + DRONE.above - pos[1] : me.pos.z - pos[2];
    const want = up ? clamp(mine + Math.sin(now * 0.8 + a.id * 2) * DRONE.sway, -reach, reach) : Math.sin(now * 0.4 + a.id * 2) * reach * 0.5;
    p.at += clamp((want - p.at) * 0.05, -DRONE.speed * SIM_DT, DRONE.speed * SIM_DT);
    hover(p, a, now, SIM_DT);
    if (salvo(world, s, p, a, me, up, busy)) busy = true;
  }
}

/** Returns true when it begins one: never two at a time. */
function salvo(world: World, s: PostsState, p: Post, a: Actor, me: Actor, up: boolean, busy: boolean): boolean {
  const now = world.time;
  if (now < p.until) return false;
  if (p.phase === 'rest') {
    if (!up || busy || !me.alive || now < me.spawnProtectUntil || !sees(world, a, me)) {
      p.until = now + DRONE.blind;
      return false;
    }
    enter(p, 'windup', now, DRONE.windup);
    p.shots = 0;
    world.emit({ type: 'droneAim', actor: a.id, pos: [_mid.x, _mid.y, _mid.z] });
    return true;
  }
  if (!me.alive) { rest(s, p, now); return false; }
  _mid.set(a.pos.x, a.pos.y + a.orb, a.pos.z);
  _to.set(me.pos.x, me.pos.y + CHEST, me.pos.z).sub(_mid);
  const lead = (_to.length() / WEAPONS.plasma.projectileSpeed) * DRONE.lead;
  _to.addScaledVector(me.vel, lead);
  const wide = s.rng.range(-1, 1) * DRONE.spread * DEG, high = s.rng.range(-1, 1) * DRONE.spread * DEG, c = Math.cos(wide), n = Math.sin(wide);
  _to.set(_to.x * c - _to.z * n, _to.y + Math.hypot(_to.x, _to.z) * high, _to.x * n + _to.z * c).normalize();
  _from.copy(_mid).addScaledVector(_to, a.orb);
  world.emit({ type: 'fire', actor: a.id, weapon: 'plasma', origin: [_from.x, _from.y, _from.z], dir: [_to.x, _to.y, _to.z] });
  spawnProjectile(world, a, WEAPONS.plasma, _from, _to);
  if (++p.shots < DRONE.shots) enter(p, 'salvo', now, DRONE.gap);
  else rest(s, p, now);
  return false;
}

function enter(p: Post, phase: Post['phase'], now: number, seconds: number): void {
  p.phase = phase;
  p.phaseSince = now;
  p.until = now + seconds;
}

function rest(s: PostsState, p: Post, now: number): void {
  enter(p, 'rest', now, s.rng.range(DRONE.rest[0], DRONE.rest[1]));
}

function sees(world: World, a: Actor, me: Actor): boolean {
  _mid.set(a.pos.x, a.pos.y + a.orb, a.pos.z);
  if (_mid.distanceToSquared(me.eyePos) > DRONE.sight * DRONE.sight) return false;
  world.col.traceRay(_mid, me.eyePos, _tr);
  return !_tr.startSolid && _tr.fraction >= 1;
}
