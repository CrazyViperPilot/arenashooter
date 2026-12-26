// Bot manager (ARCHITECTURE §4.14, §8.3): owns the brains, perception, path service and goal tables of one match and
// time-slices their work. Construct one per match (rematch = new World → new BotManager); the nav graph is generated
// once per map load and can be shared across rematches.
//
// Wiring (T3.10, per match):
//   const world = new World(map, col, config);
//   if (!config.spectate) world.addActor('player', 'YOU', PLAYER_COLOR);   // player first (id 0)
//   const bots = new BotManager(world, nav, config.difficulty, config.seed);
//   bots.addBots(config.botCount);                                         // before world.start()
//   world.start();
//   per sim tick:  builder.writeTo(player.cmd); bots.update(); world.step();
//                  world.drainEvents(tickEvents); for (e of tickEvents) bus.emit(e); bots.onEvents(tickEvents);
//
// update() per tick: perception.process(MAX_LOS_CHECKS_PER_TICK) → think() for at most MAX_THINKS_PER_TICK bots whose
// time has come (round robin, staggered, interval 1 / thinkHz) → path searches (MAX_PATHS_PER_TICK) → tick() for every
// bot (writes actor.cmd). Deterministic for a given seed: every brain draws from its own Rng fork.
import { MAX_ACTORS, MAX_LOS_CHECKS_PER_TICK, MAX_PATHS_PER_TICK, MAX_THINKS_PER_TICK, SIM_DT } from '../config/constants';
import { botIdentity } from '../config/botNames';
import { CLIMB_SHOOTERS, GUARD_LEASH } from '../config/climb';
import { DIFFICULTY, type DifficultyProfile } from '../config/difficulty';
import { levelProfile } from '../config/survival';
import { Rng } from '../core/rng';
import type { ActorId, DifficultyId, WeaponId } from '../core/types';
import type { Actor } from '../sim/Actor';
import type { GameEvent } from '../sim/events';
import { awake, postOf } from '../sim/posts';
import type { World } from '../sim/World';
import { BotBrain, type BotContext, type BotMetrics, type BotPathService, type BotState, type GoalKind, type MoveMode } from './BotBrain';
import { GoalTables } from './goals';
import type { NavGraph } from './navgraph/NavGraph';
import { Perception } from './perception';
import { PressureGate } from './pressure';

const BOT_RNG_SALT = 0x5b07;
const BRAIN_SALT = 0x1d00;
const START_MAX_UP = 0.8; // m, just below the jump apex
const WEDGED_STEP = 0.01; // m per tick: an airborne actor slower than this hangs in a gap

/** Queued A* requests, at most `maxPaths` searches per process() call. One pending request per actor (latest wins). */
export class PathQueue implements BotPathService {
  /** Searches run / failed in total, expansions of the last search (profiling). */
  searches = 0;
  failures = 0;
  lastExpansions = 0;
  private readonly world: World;
  private readonly nav: NavGraph;
  private readonly goal = new Int32Array(MAX_ACTORS).fill(-1);
  private readonly isPending = new Uint8Array(MAX_ACTORS);
  private readonly ok = new Uint8Array(MAX_ACTORS);
  private readonly ver = new Uint32Array(MAX_ACTORS);
  private readonly nodes: number[][] = [];
  private readonly links: number[][] = [];
  private readonly queue = new Int32Array(MAX_ACTORS);
  private head = 0;
  private count = 0;

  constructor(world: World, nav: NavGraph) {
    this.world = world;
    this.nav = nav;
    for (let i = 0; i < MAX_ACTORS; i++) {
      this.nodes.push([]);
      this.links.push([]);
    }
  }

  request(actor: ActorId, goalNode: number): void {
    if (actor < 0 || actor >= MAX_ACTORS) return;
    this.goal[actor] = goalNode;
    if (this.isPending[actor] === 1) return;
    this.isPending[actor] = 1;
    this.queue[(this.head + this.count) % MAX_ACTORS] = actor;
    this.count++;
  }

  /** Runs up to `maxPaths` searches. Requests of airborne actors wait (their start node is unknown), except
   *  wedged ones: in a gap between steep faces an actor hangs still without ever being grounded. */
  process(maxPaths: number): number {
    let done = 0;
    let scanned = 0;
    const n = this.count;
    while (done < maxPaths && scanned < n && this.count > 0) {
      scanned++;
      const actor = this.queue[this.head]!;
      this.head = (this.head + 1) % MAX_ACTORS;
      this.count--;
      const a = this.world.actors[actor];
      if (a !== undefined && a.alive && !a.grounded && a.pos.distanceToSquared(a.prevPos) > WEDGED_STEP * WEDGED_STEP) {
        // re-queue at the back
        this.queue[(this.head + this.count) % MAX_ACTORS] = actor;
        this.count++;
        continue;
      }
      this.isPending[actor] = 0;
      const out = this.nodes[actor]!, outLinks = this.links[actor]!;
      let found = false;
      if (a !== undefined && a.alive) {
        // First a node the actor can get to: one on a ledge higher than a jump would start a path it can never enter.
        let start = this.nav.nearest(a.pos, 6, true, START_MAX_UP);
        if (start < 0) start = this.nav.nearest(a.pos, 6, true);
        if (start < 0) start = this.nav.nearest(a.pos, 12, false);
        const goal = this.goal[actor]!;
        if (start >= 0 && goal >= 0) found = this.nav.findPath(start, goal, out, outLinks);
        this.lastExpansions = this.nav.lastExpansions;
        this.searches++;
        if (!found) this.failures++;
      }
      if (!found) {
        out.length = 0;
        outLinks.length = 0;
      }
      this.ok[actor] = found ? 1 : 0;
      this.ver[actor]!++;
      done++;
    }
    return done;
  }

  result(actor: ActorId): readonly number[] | null {
    return actor >= 0 && actor < MAX_ACTORS && this.ok[actor] === 1 ? this.nodes[actor]! : null;
  }

  resultLinks(actor: ActorId): readonly number[] | null {
    return actor >= 0 && actor < MAX_ACTORS && this.ok[actor] === 1 ? this.links[actor]! : null;
  }

  version(actor: ActorId): number {
    return actor >= 0 && actor < MAX_ACTORS ? this.ver[actor]! : 0;
  }

  pending(actor: ActorId): boolean {
    return actor >= 0 && actor < MAX_ACTORS && this.isPending[actor] === 1;
  }

  /** Requests waiting in the queue. */
  get queued(): number {
    return this.count;
  }
}

/** §4.14 debug entry (plus a few extras for the review traces). */
export interface BotDebugInfo {
  actor: ActorId;
  name: string;
  state: BotState;
  target: ActorId;
  goal: number; // goal nav node (-1 none)
  goalKind: GoalKind;
  goalItem: string | null; // pickup kind of an item goal
  moveMode: MoveMode;
  path: readonly number[]; // remaining path node ids (copy)
  weapon: WeaponId;
  health: number;
  armor: number;
  stuckFor: number; // s without 0.5 m of progress while wanting to move
  metrics: Readonly<BotMetrics>;
}

export class BotManager {
  readonly world: World;
  readonly nav: NavGraph;
  readonly difficulty: DifficultyId;
  readonly profile: DifficultyProfile;
  readonly perception: Perception;
  readonly paths: PathQueue;
  readonly goals: GoalTables;
  /** Survival and climb: who may shoot. */
  readonly pressure: PressureGate | null;
  readonly brains: BotBrain[] = [];
  /** Thinks run by the last update() (profiling). */
  thinksLastTick = 0;
  private readonly byActor: (BotBrain | null)[] = [];
  private readonly rng: Rng;
  private readonly ctx: BotContext;
  private cursor = 0;

  constructor(world: World, nav: NavGraph, difficulty: DifficultyId, seed: number) {
    this.world = world;
    this.nav = nav;
    this.difficulty = difficulty;
    this.profile = DIFFICULTY[difficulty];
    this.rng = new Rng(seed).fork(BOT_RNG_SALT);
    this.perception = new Perception(world);
    this.paths = new PathQueue(world, nav);
    this.goals = new GoalTables(nav, world.pickups.length);
    this.pressure = world.survival === null && world.climb === null ? null : new PressureGate();
    for (let i = 0; i < MAX_ACTORS; i++) this.byActor.push(null);
    this.ctx = {
      world, nav, perception: this.perception, paths: this.paths, rng: this.rng, dt: SIM_DT, goals: this.goals, pressure: this.pressure,
    };
  }

  /**
   * Adds AI to an existing bot actor (kind 'bot'). `difficulty` overrides the match difficulty for this bot (tests,
   * mixed lobbies). Sets `actor.moveSpeedScale` from the profile.
   */
  addBot(actor: Actor, difficulty?: DifficultyId): BotBrain {
    const existing = this.byActor[actor.id];
    if (existing !== null && existing !== undefined) return existing;
    const profile = difficulty !== undefined ? DIFFICULTY[difficulty] : this.profile;
    const brain = new BotBrain(actor, profile, this.rng.fork(BRAIN_SALT + actor.id));
    actor.moveSpeedScale = profile.moveSpeedScale;
    this.perception.addObserver(actor.id, profile);
    // Staggered think start so the bots do not all think in the same tick.
    const k = this.brains.length;
    brain.nextThink = this.world.time + (k / Math.max(1, MAX_ACTORS - 1)) / Math.max(1, profile.thinkHz);
    brain.reset();
    this.brains.push(brain);
    this.byActor[actor.id] = brain;
    return brain;
  }

  /**
   * Creates `count` bot actors with names / colours from BOT_ROSTER (`world.addActor('bot', …)`) and adds their AI.
   * Call before `world.start()` and after the player actor was added.
   */
  addBots(count: number, difficulty?: DifficultyId): Actor[] {
    const out: Actor[] = [];
    const room = MAX_ACTORS - this.world.actors.length;
    const n = Math.max(0, Math.min(count, room));
    for (let i = 0; i < n; i++) {
      const id = botIdentity(this.brains.length);
      const a = this.world.addActor('bot', id.name, id.color);
      this.addBot(a, difficulty);
      out.push(a);
    }
    return out;
  }

  brainOf(actor: ActorId): BotBrain | null {
    return actor >= 0 && actor < this.byActor.length ? this.byActor[actor]! : null;
  }

  /** Before world.step(): perception budget, think slices, path searches, then every bot's command. */
  update(): void {
    const brains = this.brains;
    const n = brains.length;
    if (n === 0) return;
    const now = this.world.time;
    const ctx = this.ctx;
    this.perception.process(MAX_LOS_CHECKS_PER_TICK);
    let thinks = 0;
    let k = 0;
    for (; k < n && thinks < MAX_THINKS_PER_TICK; k++) {
      const b = brains[(this.cursor + k) % n]!;
      if (b.nextThink > now + 1e-9) continue;
      b.think(ctx);
      const interval = 1 / Math.max(1, b.profile.thinkHz);
      b.nextThink = Math.max(b.nextThink + interval, now + interval * 0.5);
      thinks++;
    }
    this.cursor = (this.cursor + k) % n;
    this.thinksLastTick = thinks;
    this.paths.process(MAX_PATHS_PER_TICK);
    if (this.pressure !== null) this.sharePressure(this.pressure, now);
    for (let i = 0; i < n; i++) {
      const b = brains[i]!;
      b.tick(ctx, b.actor.cmd);
      if (this.world.climb !== null) this.keepPost(b.actor);
    }
  }

  /** A guard on the climb stays on its roof: no step further away from its post than the leash. */
  private keepPost(a: Actor): void {
    const c = a.cmd, dx = a.pos.x - a.home.x, dz = a.pos.z - a.home.z;
    if (c.moveForward !== 0 && dx * dx + dz * dz > GUARD_LEASH * GUARD_LEASH && -Math.sin(c.moveYaw) * dx - Math.cos(c.moveYaw) * dz > 0) c.moveForward = 0;
  }

  /** Hands out the turns to shoot at the survivor, or at the climber. A brain that stands in for the player (tests) needs none. */
  private sharePressure(gate: PressureGate, now: number): void {
    const { climb, survival } = this.world, me = this.world.actors[0], limit = survival?.def.shooters ?? CLIMB_SHOOTERS;
    for (let i = 0; i < this.brains.length; i++) {
      const b = this.brains[i]!, id = b.actor.id;
      if (id === 0 || me === undefined) continue;
      const post = climb === null || climb.posts === null ? null : postOf(climb.posts, id), on = post === null || awake(post, climb!.checkpoint);
      gate.report(id, on && b.actor.alive && b.target === 0 && this.perception.canSee(id, 0), b.actor.pos.distanceTo(me.pos), now);
    }
    gate.update(this.world.actors.length, limit, now);
  }

  /** Survival: the bot that appears may be another one than the one that fell, stronger, faster, tougher. */
  private takeTrait(id: ActorId): void {
    const b = this.byActor[id], trait = b?.actor.trait;
    if (b === null || b === undefined || trait === null || trait === undefined) return;
    const p = levelProfile(trait.level);
    b.setProfile(p);
    b.actor.moveSpeedScale = p.moveSpeedScale * trait.speed;
    this.perception.addObserver(id, p);
  }

  /** After world.step(): feed the tick's events (hearing, damage, deaths, spawns, items). */
  onEvents(events: readonly GameEvent[]): void {
    const brains = this.brains;
    const n = brains.length;
    if (n === 0) return;
    const ctx = this.ctx;
    const now = this.world.time;
    for (let i = 0; i < events.length; i++) {
      const e = events[i]!;
      if (e.type === 'kill') {
        this.perception.forget(e.victim);
        this.pressure?.drop(e.victim);
      } else if (e.type === 'spawn') {
        this.takeTrait(e.actor);
        this.perception.resetObserver(e.actor);
      } else if (e.type === 'damage' && e.attacker >= 0 && e.attacker !== e.victim) {
        if (this.byActor[e.victim] !== null) this.perception.noteDamage(e.victim, e.attacker, now);
      }
      for (let j = 0; j < n; j++) brains[j]!.onEvent(e, ctx);
    }
  }

  /** Per-bot state for debug overlays and the review traces (allocates: debug only). */
  debug(): BotDebugInfo[] {
    const now = this.world.time;
    return this.brains.map((b) => {
      const f = b.follower;
      const path = f.active ? f.nodes.slice(Math.min(f.index, f.nodes.length)) : [];
      const a = b.actor;
      return {
        actor: a.id, name: a.name, state: b.state, target: b.target, goal: b.goalNode, goalKind: b.goalKind,
        goalItem: b.goalItemKind(this.world), moveMode: b.moveMode, path, weapon: a.weapon,
        health: Math.round(a.health), armor: Math.round(a.armor), stuckFor: b.stuck.stuckFor(now),
        metrics: b.metrics,
      };
    });
  }
}
