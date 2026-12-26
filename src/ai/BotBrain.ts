// Bot brain (ARCHITECTURE §8.4–8.5): states roam / seekItem / engage / chase / retreat / dead, target selection with
// reaction times, item goals, path requests, combat movement (strafe, range keeping, jump dodges), aim and fire.
//
// think() runs at profile.thinkHz (scheduled and budgeted by BotManager): perception results → target, weapon choice,
// item scores (every GOAL_EVAL_INTERVAL), state transition, movement goal and path request, skip-ahead, reload.
// tick() runs every sim tick and writes the full ActorCommand: path steering (+ strafe overlay when a target is in
// sight), ledge safety, air control after unplanned falls, stuck escalation, aim (BotAim) and the fire decision.
// onEvent() handles hearing, damage, deaths, spawns and item changes. All per-tick work is allocation-free; randomness
// comes from the bot's own Rng.
//
// Ledge safety: voluntary movement (walking, strafing, hold, jump dodges) treats drops deeper than LEDGE_WALK_DEPTH
// as edges (real drops are drop links); airborne off a link, a bot whose landing point has no floor steers back to
// the last floor it stood on. Engaged bots fetch weapons they do not own on the move (ENGAGE_WEAPON_MIN).
//
// Movement modes: 'path' (follow the PathFollower; roam, seekItem, chase, retreat and engage-push / engage-item),
// 'hold' (engage: strafe perpendicular to the target and keep the weapon's ideal range), 'pace' (wait near a timed
// power item, walking small loops), 'idle' (nothing to do; short).
import { Vector3 } from 'three';
import { JUMP_VELOCITY, MAX_HEALTH } from '../config/constants';
import type { DifficultyProfile } from '../config/difficulty';
import { PICKUP_FLOAT_HEIGHT } from '../config/pickups';
import { WEAPONS } from '../config/weapons';
import { wrapAngle, yawOf } from '../core/math';
import type { Rng } from '../core/rng';
import { WEAPON_ORDER, type ActorId, type WeaponId } from '../core/types';
import type { Actor } from '../sim/Actor';
import type { ActorCommand } from '../sim/ActorCommand';
import type { CollisionWorld } from '../sim/collision/CollisionWorld';
import { createTrace } from '../sim/collision/trace';
import { rayCapsule } from '../sim/collision/capsule';
import type { GameEvent } from '../sim/events';
import { enemiesLeft, hostile } from '../sim/survival';
import type { World } from '../sim/World';
import { BotAim, shotJitter } from './aim';
import {
  IDLE_WEAPON_RANGE, StrafeState, WeaponChooser, shouldFire, strafeMagnitude, wantsReload, weaponReady,
} from './combat';
import { SEEK_ITEM_THRESHOLD, bestItem, createItemChoice, type GoalTables, type ItemChoice, type ItemFilter } from './goals';
import type { NavGraph } from './navgraph/NavGraph';
import type { Perception } from './perception';
import type { PressureGate } from './pressure';
import {
  ARRIVE_RADIUS, PICKUP_ARRIVE_RADIUS, PathFollower, STUCK_JUMP, STUCK_NEW_GOAL, STUCK_NONE, STUCK_REPATH, StuckDetector,
  LEDGE_PROBE_DIST, LEDGE_PROBE_NEAR, LEDGE_WALK_DEPTH, createSteerOut, floorBelow, ledgeSafe,
} from './steering';

export type BotState = 'roam' | 'seekItem' | 'engage' | 'chase' | 'retreat' | 'dead';
export const BOT_STATES: readonly BotState[] = ['roam', 'seekItem', 'engage', 'chase', 'retreat', 'dead'];

/** §4.14 path service (BotManager queues requests and runs at most MAX_PATHS_PER_TICK searches per tick). */
export interface PathService {
  request(actor: ActorId, goalNode: number): void;
  result(actor: ActorId): readonly number[] | null;
}

/** What brains actually use: §4.14 plus link ids and a completion counter. */
export interface BotPathService extends PathService {
  resultLinks(actor: ActorId): readonly number[] | null;
  /** Incremented every time a request of this actor completes (found or not). */
  version(actor: ActorId): number;
  pending(actor: ActorId): boolean;
}

export interface BotContext {
  readonly world: World;
  readonly nav: NavGraph;
  readonly perception: Perception;
  readonly paths: BotPathService;
  readonly rng: Rng;
  readonly dt: number;
  readonly goals: GoalTables;
  /** Survival and climb: who may shoot at the player right now; null in a deathmatch. */
  readonly pressure: PressureGate | null;
}

export type GoalKind = 'none' | 'item' | 'roam' | 'chase' | 'push' | 'flee' | 'flank';
export type MoveMode = 'path' | 'hold' | 'pace' | 'idle';

export interface BotMetrics {
  travel: number; // horizontal metres moved while alive
  stateTime: Record<BotState, number>;
  pathRequests: number;
  pathFails: number;
  stuckNewGoals: number;
  stuckWorst: number; // longest stuck stretch (s) seen by the stuck detector
  voidDeaths: number;
  padLaunches: number;
  airSaves: number; // unplanned falls toward the void caught by air control (counted once per fall)
}

const DEG = Math.PI / 180;
const GOAL_EVAL_INTERVAL = 0.45; // s between item re-scorings (plus on item events)
const ROAM_ITEM_MIN = 0.02; // roam toward the best item above this score, else a random distant node
const ROAM_NODE_MIN_DIST = 12;
const ROAM_TIMEOUT = 20;
const ITEM_SWITCH_GAIN = 1.25; // a different item must score this much better than the current goal
const DIVERT_RANGE = 6; // §8.4: engage may divert to items within 6 m
const ENGAGE_WEAPON_RANGE = 30; // m of path: weapons the bot does not own are fetched mid-fight (on the move) ...
const ENGAGE_WEAPON_MIN = 0.3; // ... when they score this much (nightmare: a rocket launcher ≤ ~27 m, medium ≤ ~10 m)
const RETREAT_FILTER: ItemFilter = { healthOnly: true };
const DIVERT_FILTER: ItemFilter = { maxCost: DIVERT_RANGE };
const WEAPON_FILTER: ItemFilter = { weaponsOnly: true, maxCost: ENGAGE_WEAPON_RANGE };
const HOLD_RELOCATE_STUCK = 2; // s of strafing without 0.5 m of progress after which an engaged bot relocates (§8.5 waits 4 s)
const HOLD_NARROW_RADIUS = 1; // m, and
const HOLD_NARROW_RADIUS_ONLY = 1.8; // m: with a single weapon nobody leaves to fetch another one, so duels last longer
const HOLD_NARROW_TIME_ONLY = 2;
const HOLD_NARROW_TIME = 3; // s: an engaged bot that dodges within this radius for this long relocates, too
const WEDGED_TIME = 1; // s without progress after which a bot hanging in a gap tries other directions, each for
const UNWEDGE_TIME = 0.4; // s
const RELOCATE_TIME = 1.5; // s an engaged bot keeps walking away from the spot where it was stuck, also over later thinks
const OPEN_SIDE_PROBES = 8;
const HOLD_BACKOFF_STUCK = 0.6; // s without progress after which an engaged bot stops backing away from a target that is too close
const TARGET_SWITCH_HOLD = 0.5; // §8.4 hysteresis
const ENGAGE_GRACE = 0.9; // s: an engaging bot that just lost sight of its target keeps the engage state (T5.4: engage<->chase flicker at long range)
const REACQUIRE_WINDOW = 0.8; // s: a target lost this recently is re-acquired with a shorter reaction
const PATH_RETRY = 0.35; // s between path requests for the same goal
const PUSH_REPATH_DIST = 4; // m the push target must move before the push path is renewed
const PACE_RADIUS = 1.8;
const LOOK_AHEAD = 4;
const HEAR_SHOT_SCALE = 1.0;
const HEAR_STEP_SCALE = 0.55; // footsteps carry less far than gunfire
const HEAR_EXPLOSION_SCALE = 1.4;
const ROCKET_SAFE_WALL = 2.6; // m: no rocket when a wall is this close along the aim
const AIR_LOOKAHEAD = 0.3; // s of horizontal drift checked for floor while airborne
const HOLD_RECENTRE_TIME = 0.8; // s: after an edge forced a strafe flip, drift back toward the nearest node ...
const HOLD_RECENTRE_WEIGHT = 0.8; // ... with this weight (relative to the strafe vector)
const _tr = createTrace();
const _v1 = new Vector3();
const _v2 = new Vector3();
const _look = new Vector3();
const _toNode = new Vector3();
const _capA = new Vector3();
const _capB = new Vector3();
// Survival
const HUNT_ITEM_MIN = 0.15; // items worth less than this do not keep a bot from the player
const HUNT_STALE = 9; // m the player must have moved, and
const HUNT_RETHINK = 2.5; // s since the last choice, for a new way to them
const HUNT_SAMPLES = 24;
const FLANK_MIN = 6; // m from the player
const FLANK_MAX = 22;
const FLANK_SAMPLES = 12;
const FLANK_TIMEOUT = 6; // s
const MATE_MARGIN = 0.12; // m

/** Ledge probe for voluntary movement: drops deeper than LEDGE_WALK_DEPTH count as edges. */
function walkSafe(col: CollisionWorld, pos: Vector3, dx: number, dz: number): boolean {
  return ledgeSafe(col, pos, dx, dz, LEDGE_PROBE_DIST, LEDGE_WALK_DEPTH, LEDGE_PROBE_NEAR);
}

function horizontalDist(a: Vector3, b: Vector3): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export class BotBrain {
  readonly actor: Actor;
  profile: DifficultyProfile;
  readonly rng: Rng;
  state: BotState = 'dead';
  /** Next think time (scheduled by BotManager). */
  nextThink = 0;
  /** Current target (visible, being fought) or -1. */
  target: ActorId = -1;
  readonly metrics: BotMetrics;

  readonly aim = new BotAim();
  readonly follower = new PathFollower();
  readonly stuck = new StuckDetector();
  private readonly chooser = new WeaponChooser();
  private readonly strafe = new StrafeState();
  private readonly steerOut = createSteerOut();
  private readonly item: ItemChoice = createItemChoice();
  private readonly retreatItem: ItemChoice = createItemChoice();
  private readonly divertItem: ItemChoice = createItemChoice();
  private readonly weaponItem: ItemChoice = createItemChoice();
  private readonly itemFilter: ItemFilter = { exclude: -1 };

  // Personality (per bot, from its rng): small spreads around the profile.
  private aggression: number;
  private readonly aggressionBias: number;
  private readonly rangeBias: number;
  private readonly weaponBias = new Float64Array(WEAPON_ORDER.length);
  private readonly scanAmp: number;
  private readonly scanFreq: number;
  private readonly scanPhase: number;

  // Targeting.
  private reactAt = Infinity;
  private noticeAt = Infinity;
  private candidate: ActorId = -1;
  private candidateSince = 0;
  private lostTarget: ActorId = -1;
  private lostAt = -Infinity;
  private readonly lostPos = new Vector3();
  private lastDamagedAt = -Infinity;
  private lastAttacker: ActorId = -1;
  private readonly attackerPos = new Vector3(); // where the attacker stood when it hit us (no live tracking)
  private attackerChasedAt = -Infinity;
  private investigatedAt = -Infinity;
  private chaseSource: 'lost' | 'attacker' | 'sound' | 'none' = 'none';
  private readonly chasePos = new Vector3();
  private chaseSoundTime = -Infinity;

  // Goals and paths.
  goalKind: GoalKind = 'none';
  goalNode = -1;
  goalPickup = -1;
  private readonly goalPos = new Vector3();
  private goalSince = 0;
  private requestedNode = -1;
  private requestAt = -Infinity;
  private pathVer = 0;
  private badPickup = -1;
  private badNode = -1;
  private badSince = -Infinity;
  private goalScore = 0;
  private nextGoalEval = 0;
  private itemsDirty = true;
  private currentNode = -1;
  moveMode: MoveMode = 'idle';
  private readonly paceTarget = new Vector3();
  private paceUntil = 0;
  private lookAroundUntil = 0;

  // Combat / commands.
  private wantWeapon: WeaponId | null = null;
  private wantReload = false;
  private jumpQueued = false;
  private dodgeAt = Infinity;
  private dodgeJump = false;
  private lastPadLock = -1;
  private readonly lastPos = new Vector3();
  private inFlight = false; // between a pad and its landing, on maps with nav.holdFlight
  private readonly safePos = new Vector3(); // last grounded position (air-control target after an unplanned fall)
  private airSaving = false;
  private recentreUntil = -Infinity;
  private relocateUntil = -Infinity;
  private unwedgeUntil = -Infinity;
  private unwedgeTurn = 0;
  private unwedgeX = 0;
  private unwedgeZ = 0;
  private readonly holdAnchor = new Vector3(); // where the current stretch of dodging within HOLD_NARROW_RADIUS began
  private holdAnchorAt = 0;
  private stateSince = 0;
  private lastTick = -1;

  constructor(actor: Actor, profile: DifficultyProfile, rng: Rng) {
    this.actor = actor;
    this.profile = profile;
    this.rng = rng;
    this.aggressionBias = rng.range(0.85, 1.15);
    this.aggression = Math.min(1, Math.max(0.05, profile.aggression * this.aggressionBias));
    this.rangeBias = rng.range(0.85, 1.2);
    const fav = rng.int(WEAPON_ORDER.length);
    for (let i = 0; i < WEAPON_ORDER.length; i++) this.weaponBias[i] = i === fav ? 1.15 : rng.range(0.95, 1.05);
    this.scanAmp = rng.range(0.2, 0.45);
    this.scanFreq = rng.range(0.12, 0.25);
    this.scanPhase = rng.range(0, Math.PI * 2);
    this.metrics = {
      travel: 0,
      stateTime: { roam: 0, seekItem: 0, engage: 0, chase: 0, retreat: 0, dead: 0 },
      pathRequests: 0, pathFails: 0, stuckNewGoals: 0, stuckWorst: 0, voidDeaths: 0, padLaunches: 0, airSaves: 0,
    };
  }

  /** Clears all transient state (spawn / match start). */
  reset(): void {
    const a = this.actor;
    this.target = -1;
    this.reactAt = Infinity;
    this.noticeAt = Infinity;
    this.candidate = -1;
    this.lostTarget = -1;
    this.lostAt = -Infinity;
    this.lastDamagedAt = -Infinity;
    this.lastAttacker = -1;
    this.attackerChasedAt = -Infinity;
    this.investigatedAt = -Infinity;
    this.chaseSource = 'none';
    this.goalKind = 'none';
    this.goalNode = -1;
    this.goalPickup = -1;
    this.requestedNode = -1;
    this.requestAt = -Infinity;
    this.badPickup = -1;
    this.badNode = -1;
    this.nextGoalEval = 0;
    this.itemsDirty = true;
    this.currentNode = -1;
    this.moveMode = 'idle';
    this.wantWeapon = null;
    this.wantReload = false;
    this.jumpQueued = false;
    this.dodgeAt = Infinity;
    this.follower.clear();
    this.chooser.reset();
    this.lastPos.copy(a.pos);
    this.safePos.copy(a.pos);
    this.airSaving = false;
    this.recentreUntil = -Infinity;
    this.relocateUntil = -Infinity;
    this.unwedgeUntil = -Infinity;
    this.unwedgeTurn = 0;
    this.lastPadLock = a.padLockUntil;
    this.aim.reset(a.viewYaw, 0, this.rng);
    this.state = a.alive ? 'roam' : 'dead';
  }

  // -------------------------------------------------------------------------------------------------------------
  // think

  think(ctx: BotContext): void {
    const a = this.actor;
    const world = ctx.world;
    const now = world.time;
    const p = this.profile;
    if (!a.alive) {
      this.setState('dead', now);
      return;
    }
    if (this.state === 'dead') this.reset();
    if (now - this.badSince > 8) {
      this.badPickup = -1;
      this.badNode = -1;
    }
    const nav = ctx.nav;
    if (a.grounded || this.currentNode < 0) {
      const n = nav.nearest(a.pos, 6, false);
      if (n >= 0) this.currentNode = n;
    }

    // 1. Target.
    this.selectTarget(ctx, now);
    const retreatBelow = this.retreatBelow;
    const tgt = this.target >= 0 ? world.actors[this.target]! : null;
    const dist = tgt !== null ? a.eyePos.distanceTo(tgt.pos) : IDLE_WEAPON_RANGE;

    // 2. Weapon.
    const pick = this.chooser.choose(a, dist, p, tgt !== null ? this.rng : null, now, this.weaponBias);
    if (pick !== null) this.wantWeapon = pick;
    this.wantReload = wantsReload(a, tgt !== null);

    // 3. Items.
    const speed = world.moveSpeed * a.moveSpeedScale * 0.85;
    if (this.itemsDirty || now >= this.nextGoalEval) {
      this.itemsDirty = false;
      this.nextGoalEval = now + GOAL_EVAL_INTERVAL * this.rng.range(0.8, 1.2);
      this.itemFilter.exclude = this.badPickup;
      bestItem(a, p, world.pickups, now, ctx.goals, this.currentNode, speed, this.item, this.itemFilter, world.variant.powerups === 'often');
      if (a.health < retreatBelow + 15) {
        bestItem(a, p, world.pickups, now, ctx.goals, this.currentNode, speed, this.retreatItem, RETREAT_FILTER);
      } else {
        this.retreatItem.pickup = -1;
      }
      if (tgt !== null) bestItem(a, p, world.pickups, now, ctx.goals, this.currentNode, speed, this.weaponItem, WEAPON_FILTER);
      else this.weaponItem.pickup = -1;
    }

    // 4. State.
    const visible = tgt !== null;
    const reacted = visible && now >= this.reactAt;
    // A retreat outlives the lost view: the way out usually breaks the line of sight, and a goal on the other side
    // (seekItem) would lead straight back into it. It ends once the enemy is forgotten or dead, the bot recovered or
    // its way is over: whoever got there without the item decides afresh instead of holding on to the flight.
    const underWay = this.moveMode !== 'path' || !this.steerOut.done || ctx.paths.pending(a.id);
    const fleeing = this.state === 'retreat' && underWay && this.lostTarget >= 0 && now - this.lostAt < p.memoryTime &&
      world.actors[this.lostTarget]!.alive;
    let next: BotState;
    if ((visible || fleeing) && a.health < retreatBelow && this.retreatItem.pickup >= 0) next = 'retreat';
    else if (reacted) next = 'engage';
    else if (visible && this.state !== 'dead' && !this.nowhereToGo(now)) next = this.state; // noticing: keep going for a moment
    else if (visible) next = 'roam';
    else if (this.state === 'engage' && this.lostTarget >= 0 && now - this.lostAt < ENGAGE_GRACE && ctx.world.actors[this.lostTarget]!.alive) next = 'engage';
    else if (this.wantsChase(ctx, now)) next = 'chase';
    else if (this.item.pickup >= 0 && this.item.score >= SEEK_ITEM_THRESHOLD) next = 'seekItem';
    else next = 'roam';
    if (next === 'chase' && this.state !== 'chase') this.lookAroundUntil = 0;
    this.setState(next, now);

    // 5. Movement goal.
    this.chooseMovement(ctx, now, tgt, dist);

    // 6. Path smoothing.
    if (this.moveMode === 'path') this.follower.trySkipAhead(a, world.col, nav);
  }

  private setState(s: BotState, now: number): void {
    if (s === this.state) return;
    this.state = s;
    this.stateSince = now;
  }

  /** §8.4 target selection among visible enemies: 1/distance + recently damaged me + low health, 0.5 s hysteresis. */
  private selectTarget(ctx: BotContext, now: number): void {
    const a = this.actor;
    const per = ctx.perception;
    const actors = ctx.world.actors;
    let best: ActorId = -1, bestScore = -Infinity, curScore = -Infinity;
    for (let i = 0; i < actors.length; i++) {
      const o = actors[i]!;
      if (o === a || !o.alive || !per.canSee(a.id, i) || !hostile(ctx.world, a.id, i) || (o.orb > 0 && o.god)) continue; // nothing hurts the closed Core
      const d = Math.max(1, a.pos.distanceTo(o.pos));
      let s = 10 / d;
      if (per.sinceDamage(a.id, i, now) < 2) s += 1.2;
      s += Math.max(0, 100 - o.health) / 300;
      if (i === this.target) curScore = s;
      if (s > bestScore) {
        bestScore = s;
        best = i;
      }
    }
    const cur = this.target;
    if (best < 0) {
      if (cur >= 0) this.loseTarget(ctx, now);
      this.candidate = -1;
      return;
    }
    if (cur >= 0 && curScore > -Infinity && best !== cur) {
      // Hysteresis: the new one must stay best for TARGET_SWITCH_HOLD.
      if (this.candidate !== best) {
        this.candidate = best;
        this.candidateSince = now;
      }
      if (now - this.candidateSince < TARGET_SWITCH_HOLD && bestScore < curScore * 2) return;
    }
    this.candidate = -1;
    if (best !== cur) this.acquire(best, ctx, now);
  }

  private acquire(id: ActorId, ctx: BotContext, now: number): void {
    const p = this.profile;
    const jitter = this.rng.range(0.8, 1.2);
    let reaction = p.reactionTime * jitter;
    if (id === this.lostTarget && now - this.lostAt < REACQUIRE_WINDOW) reaction *= 0.4; // tracked through cover
    else if (ctx.perception.sinceDamage(this.actor.id, id, now) < 2) reaction *= 0.7; // already turning to the hit
    this.target = id;
    this.reactAt = now + reaction;
    this.noticeAt = now + reaction * 0.35;
    this.strafe.reset(now, this.rng, p);
    ctx.perception.request(this.actor.id, id);
  }

  private loseTarget(ctx: BotContext, now: number): void {
    const t = this.target;
    this.target = -1;
    this.reactAt = Infinity;
    this.noticeAt = Infinity;
    const seen = ctx.perception.lastSeen(this.actor.id, t);
    if (seen !== null && ctx.world.actors[t]!.alive) {
      this.lostTarget = t;
      this.lostAt = seen.time;
      this.lostPos.copy(seen.pos);
    }
  }

  /**
   * Chase the last seen target (memoryTime scaled by aggression), go where an unseen attacker shot from, or
   * investigate a sound. A finished chase (arrived and looked around) consumes its source.
   */
  private wantsChase(ctx: BotContext, now: number): boolean {
    const a = this.actor;
    const p = this.profile;
    if (this.state === 'chase' && this.chaseArrived(now)) {
      this.consumeChase();
      return false;
    }
    // Weak bots that know where health is go for it instead.
    if (a.health < this.retreatBelow + 10 && this.retreatItem.pickup >= 0) return false;
    if (this.lostTarget >= 0) {
      const lt = ctx.world.actors[this.lostTarget]!;
      if (lt.alive && now - this.lostAt < p.memoryTime * (0.5 + this.aggression)) {
        this.chaseSource = 'lost';
        this.chasePos.copy(this.lostPos);
        return true;
      }
      this.lostTarget = -1;
    }
    if (this.lastAttacker >= 0 && now - this.lastDamagedAt < p.memoryTime && this.lastDamagedAt > this.attackerChasedAt) {
      if (ctx.world.actors[this.lastAttacker]!.alive) {
        this.chaseSource = 'attacker';
        this.chasePos.copy(this.attackerPos);
        return true;
      }
    }
    const heard = ctx.perception.lastHeard(a.id);
    if (heard !== null && now - heard.time < p.memoryTime && heard.time > this.investigatedAt && this.item.score < SEEK_ITEM_THRESHOLD) {
      const d = horizontalDist(heard.pos, a.pos);
      if (d > 4 && (this.aggression >= 0.5 || d < p.hearingRange * 0.6)) {
        this.chaseSource = 'sound';
        this.chaseSoundTime = heard.time;
        this.chasePos.copy(heard.pos);
        return true;
      }
      this.investigatedAt = heard.time;
    }
    return false;
  }

  /** The state has no way left and would stand still: a retreat whose item is gone, a chase that is over. */
  private nowhereToGo(now: number): boolean {
    if (this.state === 'retreat') return this.retreatItem.pickup < 0;
    return this.state === 'chase' && this.chaseArrived(now);
  }

  /** The current chase is over (arrived or unreachable): do not chase the same source again. */
  private consumeChase(): void {
    if (this.chaseSource === 'lost') this.lostTarget = -1;
    else if (this.chaseSource === 'attacker') this.attackerChasedAt = this.lastDamagedAt;
    else if (this.chaseSource === 'sound') this.investigatedAt = this.chaseSoundTime;
    this.chaseSource = 'none';
  }

  private chaseArrived(now: number): boolean {
    const done = horizontalDist(this.chasePos, this.actor.pos) < 2.5 ||
      (this.follower.active && this.follower.remaining === 0) || now - this.stateSince > 12;
    if (!done) return false;
    if (this.lookAroundUntil === 0) this.lookAroundUntil = now + 0.6;
    return now >= this.lookAroundUntil;
  }

  /** Movement mode and path goal for the current state. */
  private chooseMovement(ctx: BotContext, now: number, tgt: Actor | null, dist: number): void {
    const a = this.actor;
    const p = this.profile;
    const nav = ctx.nav;
    switch (this.state) {
      case 'retreat': {
        this.goItem(ctx, this.retreatItem.pickup, now, this.retreatItem.score);
        return;
      }
      case 'engage': {
        const def = WEAPONS[a.weapon];
        // Strong items win over the fight for less aggressive bots (fight on the move).
        if (this.item.pickup >= 0 && this.item.score >= SEEK_ITEM_THRESHOLD && this.item.score * (1.3 - this.aggression) >= 0.3) {
          this.goItem(ctx, this.item.pickup, now, this.item.score);
          return;
        }
        // A weapon the bot does not own yet, close to the fight: fetch it on the move (strafing and shooting).
        const w = this.weaponItem;
        if (w.pickup >= 0 && w.wait === 0 && w.score >= ENGAGE_WEAPON_MIN && ctx.world.pickups[w.pickup]!.available) {
          this.goItem(ctx, w.pickup, now, w.score);
          return;
        }
        // Items right next to the fight.
        bestItem(a, p, ctx.world.pickups, now, ctx.goals, this.currentNode, 4, this.divertItem, DIVERT_FILTER);
        if (this.divertItem.pickup >= 0 && this.divertItem.score > 0.04 && ctx.world.pickups[this.divertItem.pickup]!.available) {
          this.goItem(ctx, this.divertItem.pickup, now, this.divertItem.score);
          return;
        }
        if (tgt === null) return;
        if (!this.mayFire(ctx)) {
          this.flank(ctx, tgt, now);
          return;
        }
        const ideal = def.bot.idealRange * this.rangeBias;
        const pushRange = ideal * (1.3 + (1 - this.aggression) * 0.8);
        const dy = tgt.pos.y - a.pos.y;
        if (dist > pushRange || (Math.abs(dy) > 2.5 && dist > 5 && this.aggression > 0.4)) {
          const moved = this.goalKind !== 'push' || horizontalDist(this.goalPos, tgt.pos) > PUSH_REPATH_DIST;
          if (moved) {
            this.goalPos.copy(tgt.pos);
            const n = nav.nearest(tgt.pos, 6, false);
            this.setGoal(ctx, 'push', n, -1, now, ARRIVE_RADIUS);
          }
          this.moveMode = this.follower.active ? 'path' : 'hold';
          return;
        }
        if (now < this.relocateUntil && this.goalKind === 'roam' && !this.follower.finished) {
          this.moveMode = 'path'; // still on the way out of the spot where it was stuck
          return;
        }
        this.goalKind = 'none';
        this.moveMode = 'hold';
        return;
      }
      case 'chase': {
        if (this.goalKind !== 'chase' || horizontalDist(this.goalPos, this.chasePos) > 3) {
          this.goalPos.copy(this.chasePos);
          this.setGoal(ctx, 'chase', nav.nearest(this.chasePos, 6, false), -1, now, ARRIVE_RADIUS);
        }
        this.moveMode = 'path';
        return;
      }
      case 'seekItem': {
        this.goItem(ctx, this.item.pickup, now, this.item.score);
        return;
      }
      default: {
        if (ctx.world.survival !== null && a.id !== 0 && this.item.score < HUNT_ITEM_MIN) {
          this.hunt(ctx, now);
          return;
        }
        // roam: the item circuit (best item worth anything), else a random distant node
        const curItemOk = this.goalKind === 'item' && this.goalPickup >= 0 && this.itemStillWorth(ctx, this.goalPickup, now);
        if (this.item.pickup >= 0 && this.item.score >= ROAM_ITEM_MIN) {
          const keep = curItemOk && this.item.pickup !== this.goalPickup && this.item.score < this.goalScore * ITEM_SWITCH_GAIN;
          this.goItem(ctx, keep ? this.goalPickup : this.item.pickup, now, keep ? this.goalScore : this.item.score);
          return;
        }
        if (curItemOk) {
          this.goItem(ctx, this.goalPickup, now, this.goalScore);
          return;
        }
        const roamDone = this.goalKind !== 'roam' || now - this.goalSince > ROAM_TIMEOUT ||
          (this.follower.remaining === 0 && !ctx.paths.pending(a.id));
        if (roamDone) this.setGoal(ctx, 'roam', this.randomRoamNode(ctx), -1, now, ARRIVE_RADIUS);
        this.moveMode = 'path';
      }
    }
  }

  /** Below this health the bot looks for more; a boss never does, a weak one later. */
  private get retreatBelow(): number {
    const most = this.actor.maxHealth;
    return most > MAX_HEALTH ? -100 : (this.profile.retreatHealth * most) / MAX_HEALTH;
  }

  /** Survival: only a few bots shoot at the player at the same time. */
  private mayFire(ctx: BotContext): boolean {
    return ctx.pressure === null || this.actor.id === 0 || ctx.pressure.has(this.actor.id);
  }

  /** Survival, player in sight, not its turn to shoot: walk to a place at the player's side or behind something. */
  private flank(ctx: BotContext, tgt: Actor, now: number): void {
    const done = this.goalKind !== 'flank' || this.follower.finished || now - this.goalSince > FLANK_TIMEOUT || horizontalDist(this.goalPos, tgt.pos) > FLANK_MAX;
    if (done) {
      const n = this.flankNode(ctx, tgt);
      if (n >= 0) {
        this.goalPos.copy(ctx.nav.nodes[n]!.pos);
        this.setGoal(ctx, 'flank', n, -1, now, ARRIVE_RADIUS);
      }
    } else this.setGoal(ctx, 'flank', this.goalNode, -1, now, ARRIVE_RADIUS);
    this.moveMode = this.goalKind === 'flank' && this.follower.active ? 'path' : 'hold';
  }

  private flankNode(ctx: BotContext, tgt: Actor): number {
    const nodes = ctx.nav.mainNodes, a = this.actor;
    if (nodes.length === 0) return -1;
    const here = Math.atan2(a.pos.x - tgt.pos.x, a.pos.z - tgt.pos.z);
    let pick = -1, best = -Infinity;
    for (let k = 0; k < FLANK_SAMPLES; k++) {
      const id = nodes[this.rng.int(nodes.length)]!, nd = ctx.nav.nodes[id]!;
      if (nd.pad >= 0 || id === this.badNode) continue;
      const d = horizontalDist(nd.pos, tgt.pos), walk = horizontalDist(nd.pos, a.pos);
      if (d < FLANK_MIN || d > FLANK_MAX || walk < 3) continue;
      const turn = Math.abs(wrapAngle(Math.atan2(nd.pos.x - tgt.pos.x, nd.pos.z - tgt.pos.z) - here));
      // A quarter turn around the player is best, cover on the way there a plus, a long march a minus.
      let s = 1 - Math.abs(turn - Math.PI / 2) / Math.PI - walk / 40;
      if (s + 0.5 <= best) continue;
      _look.set(nd.pos.x, nd.pos.y + 1.2, nd.pos.z);
      ctx.world.col.traceRay(tgt.eyePos, _look, _tr);
      if (_tr.fraction < 1) s += 0.5;
      if (s > best) {
        best = s;
        pick = id;
      }
    }
    return pick;
  }

  /**
   * Survival, nobody in sight: the bots know roughly where the player is and close in, so nobody has to search the arena for
   * them. The last ones come all the way.
   */
  private hunt(ctx: BotContext, now: number): void {
    const me = ctx.world.actors[0]!, moved = horizontalDist(this.goalPos, me.pos) > HUNT_STALE && now - this.goalSince > HUNT_RETHINK;
    const arrived = this.follower.remaining === 0 && !ctx.paths.pending(this.actor.id);
    if (this.goalKind !== 'roam' || moved || arrived || now - this.goalSince > ROAM_TIMEOUT) {
      const nodes = ctx.nav.mainNodes, few = enemiesLeft(ctx.world.survival!) <= 2, want = few ? 0 : this.rng.range(2, 12);
      let pick = -1, best = Infinity;
      for (let k = 0; k < HUNT_SAMPLES && nodes.length > 0; k++) {
        const id = nodes[this.rng.int(nodes.length)]!, nd = ctx.nav.nodes[id]!;
        if (nd.pad >= 0 || id === this.badNode) continue;
        const off = Math.abs(horizontalDist(nd.pos, me.pos) + 1.5 * Math.abs(nd.pos.y - me.pos.y) - want);
        if (off < best) {
          best = off;
          pick = id;
        }
      }
      this.goalPos.copy(me.pos);
      this.goalKind = 'none'; // also a new way when chance picks the same node
      this.setGoal(ctx, 'roam', pick, -1, now, ARRIVE_RADIUS);
    }
    this.moveMode = 'path';
  }

  /** Survival: the bot that appears next may have other skills. */
  setProfile(p: DifficultyProfile): void {
    this.profile = p;
    this.aggression = Math.min(1, Math.max(0.05, p.aggression * this.aggressionBias));
  }

  private itemStillWorth(ctx: BotContext, pickup: number, now: number): boolean {
    const st = ctx.world.pickups[pickup];
    if (st === undefined) return false;
    if (!st.available) {
      if (!this.profile.tracksItemTimers) return false;
      if (st.respawnAt - now > 12) return false;
    }
    return pickup !== this.badPickup;
  }

  /** Path to pickup `i` (or pace next to it while a tracked timer runs down). */
  private goItem(ctx: BotContext, i: number, now: number, score = 0): void {
    if (i < 0) {
      this.moveMode = 'idle';
      return;
    }
    const st = ctx.world.pickups[i]!;
    const node = ctx.nav.pickupNode[i] ?? -1;
    const a = this.actor;
    if (!st.available && horizontalDist(st.pos, a.pos) < 3.5 && Math.abs(st.pos.y - 0.6 - a.pos.y) < 1.5) {
      // Timed item, arrived early: pace around it.
      this.goalKind = 'item';
      this.goalPickup = i;
      this.goalNode = node;
      this.moveMode = 'pace';
      return;
    }
    if (i !== this.goalPickup || score > this.goalScore) this.goalScore = score;
    this.setGoal(ctx, 'item', node, i, now, PICKUP_ARRIVE_RADIUS);
    this.moveMode = 'path';
  }

  private setGoal(ctx: BotContext, kind: GoalKind, node: number, pickup: number, now: number, finalRadius: number): void {
    const same = kind === this.goalKind && node === this.goalNode && pickup === this.goalPickup;
    if (!same) {
      this.goalKind = kind;
      this.goalNode = node;
      this.goalPickup = pickup;
      this.goalSince = now;
      this.follower.finalRadius = finalRadius;
    }
    if (node < 0) return;
    // A finished path to an item that is still the goal did not get it (flew over it, knocked away): plan again.
    const following = this.follower.active && this.follower.goalNode === node && !(pickup >= 0 && this.follower.finished);
    if (same && (following || ctx.paths.pending(this.actor.id))) return;
    if (same && now - this.requestAt < PATH_RETRY) return;
    this.requestPath(ctx, node, now);
  }

  private requestPath(ctx: BotContext, node: number, now: number): void {
    if (node < 0) return;
    this.requestedNode = node;
    this.requestAt = now;
    this.metrics.pathRequests++;
    ctx.paths.request(this.actor.id, node);
  }

  private randomRoamNode(ctx: BotContext): number {
    const nav = ctx.nav;
    const nodes = nav.mainNodes;
    if (nodes.length === 0) return -1;
    const a = this.actor;
    let pick = -1, bestD = -1;
    for (let k = 0; k < 8; k++) {
      const id = nodes[this.rng.int(nodes.length)]!;
      const nd = nav.nodes[id]!;
      if (nd.pad >= 0 || id === this.badNode) continue;
      const d = horizontalDist(nd.pos, a.pos) + Math.abs(nd.pos.y - a.pos.y);
      if (d >= ROAM_NODE_MIN_DIST) return id;
      if (d > bestD) {
        bestD = d;
        pick = id;
      }
    }
    return pick;
  }

  /** Forget the current goal (stuck / failed path) and pick another one at the next think. */
  private abandonGoal(now: number): void {
    if (this.goalKind === 'chase') this.consumeChase();
    if (this.goalPickup >= 0) this.badPickup = this.goalPickup;
    else if (this.goalNode >= 0) this.badNode = this.goalNode;
    this.badSince = now;
    this.goalKind = 'none';
    this.goalNode = -1;
    this.goalPickup = -1;
    this.follower.clear();
    this.itemsDirty = true;
    this.nextThink = Math.min(this.nextThink, now);
  }

  // -------------------------------------------------------------------------------------------------------------
  // tick

  tick(ctx: BotContext, out: ActorCommand): void {
    const a = this.actor;
    const world = ctx.world;
    const now = world.time;
    const dt = ctx.dt;
    const p = this.profile;
    out.tracked = false;
    out.moveForward = 0;
    out.moveRight = 0;
    out.jumpHeld = false;
    out.jumpPressed = false;
    out.fireHeld = false;
    out.firePressed = false;
    out.selectWeapon = null;
    out.cycleWeapon = 0;
    out.quickSwitch = false;
    out.reload = false;
    this.metrics.stateTime[this.state] += dt;
    if (!a.alive) {
      this.lastTick = now;
      return;
    }
    if (this.state === 'dead') this.reset();
    this.metrics.travel += horizontalDist(a.pos, this.lastPos);
    this.lastPos.copy(a.pos);
    if (a.grounded) {
      this.safePos.copy(a.pos);
      this.airSaving = false;
      this.inFlight = false;
    }
    if (a.padLockUntil > this.lastPadLock) {
      this.lastPadLock = a.padLockUntil;
      this.metrics.padLaunches++;
      // Survival: on every map. A bot that crossed a pad by chance steers back for fear of the void and lands on the pad again,
      // on and on; in a deathmatch somebody shoots it down, here everybody would wait for it.
      this.inFlight = world.map.nav?.holdFlight === true || world.survival !== null;
    }

    // Path results.
    const ver = ctx.paths.version(a.id);
    if (ver !== this.pathVer) {
      this.pathVer = ver;
      const nodes = ctx.paths.result(a.id);
      const links = ctx.paths.resultLinks(a.id);
      if (nodes !== null && links !== null && nodes.length > 0 && nodes[nodes.length - 1] === this.requestedNode) {
        this.follower.set(nodes, links, now, this.follower.finalRadius, a.grounded && !this.steerOut.lost);
        const gp = this.goalPickup >= 0 ? ctx.world.pickups[this.goalPickup] : undefined;
        if (gp !== undefined && this.goalKind === 'item') this.follower.setFinalPoint(gp.pos.x, gp.pos.y - PICKUP_FLOAT_HEIGHT, gp.pos.z);
      } else if (nodes === null && !ctx.paths.pending(a.id)) {
        this.metrics.pathFails++;
        this.abandonGoal(now);
      }
    }

    const phase = world.match.phase;
    const frozen = phase === 'countdown' || phase === 'ended';
    const tgt = this.target >= 0 ? world.actors[this.target]! : null;
    const tgtVisible = tgt !== null && tgt.alive && ctx.perception.canSee(a.id, this.target);

    // --- Movement ------------------------------------------------------------------------------------------
    const st = this.steerOut;
    let mx = 0, mz = 0, mag = 0, jump = false, safetyOff = false, hold = false, committed = false;
    if (this.moveMode === 'path') {
      this.follower.steer(a, world, ctx.nav, st);
      if (st.lost && now - this.requestAt > PATH_RETRY && this.requestedNode >= 0) this.requestPath(ctx, this.requestedNode, now);
      mx = st.dirX;
      mz = st.dirZ;
      mag = st.speed;
      jump = st.jump;
      safetyOff = st.safetyOff;
      hold = st.hold;
      committed = st.committed;
      if (st.done && this.goalKind === 'roam') this.nextThink = Math.min(this.nextThink, now);
      if (st.done && this.goalKind === 'item') {
        this.itemsDirty = true;
        this.nextThink = Math.min(this.nextThink, now);
      }
      // Fighting on the move: strafe overlay perpendicular to the target.
      if (tgtVisible && now >= this.reactAt && !committed && !safetyOff && a.grounded) {
        this.strafe.update(now, this.rng, p);
        const tx = tgt.pos.x - a.pos.x, tz = tgt.pos.z - a.pos.z;
        const tl = Math.hypot(tx, tz) || 1;
        const k = strafeMagnitude(p) * 0.6 * this.strafe.sign;
        const sx = mx * mag + (-tz / tl) * k, sz = mz * mag + (tx / tl) * k;
        const sl = Math.hypot(sx, sz);
        if (sl > 1e-6 && walkSafe(world.col, a.pos, sx / sl, sz / sl)) {
          mx = sx / sl;
          mz = sz / sl;
          mag = Math.min(1, sl);
        }
      }
    } else if (this.moveMode === 'hold' && tgt !== null) {
      this.strafe.update(now, this.rng, p);
      this.holdVector(ctx, tgt, now);
      mx = _v1.x;
      mz = _v1.z;
      mag = _v1.y;
    } else if (this.moveMode === 'pace') {
      if (now >= this.paceUntil || horizontalDist(this.paceTarget, a.pos) < 0.4) this.newPaceTarget(ctx, now);
      mx = this.paceTarget.x - a.pos.x;
      mz = this.paceTarget.z - a.pos.z;
      const l = Math.hypot(mx, mz);
      if (l > 1e-6) {
        mx /= l;
        mz /= l;
        mag = 0.55;
      }
    }

    if (this.inFlight) mag = 0; // a dodge or the way back to the pad would end in the gap below
    const wantMag = mag; // before ledge safety: a bot held back by an edge still counts as trying to move (stuck)
    // Ledge safety (§8.5): never walk off an edge except along drop / jump / pad links.
    if (mag > 0.05 && a.grounded && !safetyOff && !walkSafe(world.col, a.pos, mx, mz)) {
      mag = 0;
      if (this.moveMode === 'hold') {
        this.strafe.flip(now, this.rng, p);
        this.recentreUntil = now + HOLD_RECENTRE_TIME;
      } else if (this.moveMode === 'path' && !this.follower.active) {
        // nothing
      } else if (this.moveMode === 'path') {
        // Leaving a spot where it was stuck: hop over the gap now, not after another second of waiting (STUCK_JUMP).
        if (now < this.relocateUntil && this.landingSafe(ctx)) jump = true;
        // Off the path line (strafing): head back toward the current link's start node.
        const link = this.follower.currentLink(ctx.nav);
        if (link !== null) {
          const f = ctx.nav.nodes[link.from]!.pos;
          const bx = f.x - a.pos.x, bz = f.z - a.pos.z;
          const bl = Math.hypot(bx, bz);
          if (bl > 0.2 && walkSafe(world.col, a.pos, bx / bl, bz / bl)) {
            mx = bx / bl;
            mz = bz / bl;
            mag = 0.6;
          }
        }
      } else if (this.moveMode === 'pace') {
        this.paceUntil = 0;
      }
    }

    // Air control after an unplanned fall (knockback, a dodge or a slip off an edge): when the landing point ahead
    // has no floor at all, steer back toward the last floor stood on.
    if (!a.grounded && !safetyOff && !committed && !this.inFlight && this.overVoid(ctx)) {
      const bx = this.safePos.x - a.pos.x, bz = this.safePos.z - a.pos.z;
      const bl = Math.hypot(bx, bz);
      if (bl > 0.05) {
        mx = bx / bl;
        mz = bz / bl;
        mag = 1;
      }
      if (!this.airSaving) this.metrics.airSaves++;
      this.airSaving = true;
    }

    // Jump dodges while fighting (only where the landing is safe).
    if (tgtVisible && now >= this.reactAt && a.grounded && !committed && !jump && p.jumpDodgeChance > 0) {
      if (this.rng.chance(p.jumpDodgeChance * dt) && this.landingSafe(ctx)) jump = true;
    }
    if (now >= this.dodgeAt) {
      this.dodgeAt = Infinity;
      if (this.moveMode === 'hold') this.strafe.flip(now, this.rng, p);
      if (this.dodgeJump && a.grounded && !committed && this.landingSafe(ctx)) jump = true;
    }
    if (this.jumpQueued) {
      this.jumpQueued = false;
      if (a.grounded && (safetyOff || this.landingSafe(ctx))) jump = true;
    }

    // Stuck escalation (§8.5).
    if (!frozen && !hold) {
      // Holding always means strafing: a bot that finds no way to do so is stuck as well.
      let action = this.stuck.update(a.pos, now, wantMag > 0.2 || this.moveMode === 'hold', a.grounded);
      if (action === STUCK_NONE && this.moveMode === 'hold' && this.stuck.stuckFor(now) >= HOLD_RELOCATE_STUCK) {
        // Strafing in place (a ledge keeps flipping the strafe, a crate pins one side): walk somewhere else, shooting.
        action = STUCK_NEW_GOAL;
        this.stuck.reset(a.pos, now);
      }
      // Dodging to and fro in a spot too narrow for it.
      const only = this.oneWeapon(world), narrow = only ? HOLD_NARROW_RADIUS_ONLY : HOLD_NARROW_RADIUS;
      const patience = only ? HOLD_NARROW_TIME_ONLY : HOLD_NARROW_TIME;
      const dodging = this.moveMode === 'hold' || (only && this.moveMode === 'path'); // the short walks between two duels count there
      if (!dodging || horizontalDist(a.pos, this.holdAnchor) > narrow) {
        this.holdAnchor.copy(a.pos);
        this.holdAnchorAt = now;
      } else if (action === STUCK_NONE && now - this.holdAnchorAt >= patience) {
        action = STUCK_NEW_GOAL;
        this.holdAnchorAt = now;
      }
      if (action === STUCK_JUMP) {
        if (a.grounded && (safetyOff || this.landingSafe(ctx))) jump = true;
        if (this.moveMode === 'hold') this.strafe.flip(now, this.rng, p);
      } else if (action === STUCK_REPATH) {
        if (this.requestedNode >= 0) this.requestPath(ctx, this.requestedNode, now);
        if (this.moveMode === 'hold') this.strafe.flip(now, this.rng, p);
      } else if (action === STUCK_NEW_GOAL) {
        this.metrics.stuckNewGoals++;
        this.abandonGoal(now);
        if (this.state === 'engage') {
          // Walk somewhere else for a moment while still shooting.
          this.state = 'roam';
          this.setGoal(ctx, 'roam', this.randomRoamNode(ctx), -1, now, ARRIVE_RADIUS);
          this.moveMode = 'path';
          this.relocateUntil = now + RELOCATE_TIME;
          // On top of something the nav graph does not cover, the only way out leads over an edge: jump off right away.
          if (this.currentNode < 0 && a.grounded && this.landingSafe(ctx)) jump = true;
        }
      }
      if (this.stuck.worst > this.metrics.stuckWorst) this.metrics.stuckWorst = this.stuck.worst;
    } else {
      this.stuck.reset(a.pos, now);
    }

    // Hanging in a gap, neither on the ground nor falling: whatever it wants pushes it deeper in. Back out, then to either side.
    if (!a.grounded && now >= this.unwedgeUntil && mag > 0 && this.stuck.stuckFor(now) >= WEDGED_TIME && a.pos.distanceToSquared(a.prevPos) < 1e-8) {
      const turn = this.unwedgeTurn++ % 3;
      this.unwedgeX = turn === 0 ? -mx : turn === 1 ? -mz : mz;
      this.unwedgeZ = turn === 0 ? -mz : turn === 1 ? mx : -mx;
      this.unwedgeUntil = now + UNWEDGE_TIME;
    }
    if (!a.grounded && now < this.unwedgeUntil) {
      mx = this.unwedgeX;
      mz = this.unwedgeZ;
      mag = 1;
    } else if (a.grounded) this.unwedgeTurn = 0;

    if (!frozen) {
      if (mag > 1e-4) {
        out.moveYaw = yawOf(mx, mz);
        out.moveForward = Math.min(1, mag);
      }
      out.jumpPressed = jump;
    }

    // --- Aim ------------------------------------------------------------------------------------------------
    const eye = a.eyePos;
    const def = WEAPONS[a.weapon];
    const tracking = tgtVisible && now >= this.noticeAt;
    if (tracking) {
      this.aim.gravity = ctx.world.gravity;
      this.aim.track(dt, this.rng, p, eye, a.vel, this.target, tgt, def);
    } else {
      this.lookPoint(ctx, now, mx, mz, mag);
    }

    // --- Fire -----------------------------------------------------------------------------------------------
    let jitter = 0;
    if (tracking && !frozen) {
      const dist = eye.distanceTo(this.aim.point);
      const ready = weaponReady(a, dt);
      if (shouldFire(true, now >= this.reactAt, ready, dist, this.aim.offAngle(), def, p, this.oneWeapon(ctx.world)) && this.splashSafe(ctx, def.id) && this.mayFire(ctx) && !this.mateInWay(ctx, dist)) {
        out.fireHeld = true;
        jitter = shotJitter(def, p);
      }
    }
    this.aim.writeDir(out.aimDir, jitter, jitter > 0 ? this.rng : null);

    // --- Weapons --------------------------------------------------------------------------------------------
    if (this.wantWeapon !== null) {
      if (this.wantWeapon !== a.weapon || a.pendingWeapon !== null) out.selectWeapon = this.wantWeapon;
      this.wantWeapon = null;
    }
    if (this.wantReload && !tracking) {
      out.reload = true;
      this.wantReload = false;
    }
    this.lastTick = now;
  }

  /** Engage 'hold' movement into _v1: x/z = unit direction, y = magnitude. */
  private holdVector(ctx: BotContext, tgt: Actor, now: number): void {
    const a = this.actor;
    const p = this.profile;
    const tx = tgt.pos.x - a.pos.x, tz = tgt.pos.z - a.pos.z;
    const dist = Math.hypot(tx, tz);
    const ux = dist > 1e-6 ? tx / dist : 1, uz = dist > 1e-6 ? tz / dist : 0;
    const ideal = WEAPONS[a.weapon].bot.idealRange * this.rangeBias;
    let fwd = 0;
    if (dist > 1.3 * ideal) fwd = 0.45 + 0.45 * this.aggression;
    else if (dist < 0.7 * ideal && this.stuck.stuckFor(now) < HOLD_BACKOFF_STUCK) fwd = -0.8; // backing into a wall: stop backing
    const s = strafeMagnitude(p) * this.strafe.sign;
    let vx = -uz * s + ux * fwd, vz = ux * s + uz * fwd;
    // After an edge forced a strafe flip: drift back toward the nearest node for a moment (no wiggling on the edge).
    if (now < this.recentreUntil && this.dirToNode(ctx)) {
      vx += _toNode.x * HOLD_RECENTRE_WEIGHT;
      vz += _toNode.z * HOLD_RECENTRE_WEIGHT;
    }
    let l = Math.hypot(vx, vz);
    if (l < 1e-6) {
      _v1.set(0, 0, 0);
      return;
    }
    vx /= l;
    vz /= l;
    l = Math.min(1, l);
    // Prefer a safe variant before the generic ledge filter zeroes the move: drop the range part, then flip strafe.
    if (a.grounded && !walkSafe(ctx.world.col, a.pos, vx, vz)) {
      const sx = -uz * s, sz = ux * s;
      const sl = Math.hypot(sx, sz);
      if (sl > 1e-6 && walkSafe(ctx.world.col, a.pos, sx / sl, sz / sl)) {
        vx = sx / sl;
        vz = sz / sl;
        l = Math.min(1, sl);
      } else {
        this.strafe.flip(now, this.rng, p);
        this.recentreUntil = now + HOLD_RECENTRE_TIME;
        const fx = uz * s, fz = -ux * s;
        const fl = Math.hypot(fx, fz);
        if (fl > 1e-6 && walkSafe(ctx.world.col, a.pos, fx / fl, fz / fl)) {
          vx = fx / fl;
          vz = fz / fl;
          l = Math.min(1, fl);
        } else {
          // Cornered by edges: step back toward the nearest nav node (nodes sit inside the walkable area), or if that way
          // leads over an edge too, to the open side.
          l = 0;
          if ((this.dirToNode(ctx) && walkSafe(ctx.world.col, a.pos, _toNode.x, _toNode.z)) || this.dirToOpenSide(ctx)) {
            vx = _toNode.x;
            vz = _toNode.z;
            l = 0.6;
          }
        }
      }
    }
    _v1.set(vx, l, vz);
  }

  /** Unit horizontal direction to the nearest nav node into _toNode; false when there or on another level. */
  private dirToNode(ctx: BotContext): boolean {
    const n = this.currentNode >= 0 ? ctx.nav.nodes[this.currentNode] : undefined;
    if (n === undefined) return false;
    const a = this.actor;
    const nx = n.pos.x - a.pos.x, nz = n.pos.z - a.pos.z;
    const nl = Math.hypot(nx, nz);
    if (nl <= 0.4 || Math.abs(n.pos.y - a.pos.y) >= 1.2) return false;
    _toNode.set(nx / nl, 0, nz / nl);
    return true;
  }

  /** The middle of the directions without an edge into _toNode; false when there is none. */
  private dirToOpenSide(ctx: BotContext): boolean {
    const col = ctx.world.col, pos = this.actor.pos;
    let sx = 0, sz = 0, safe = 0;
    for (let i = 0; i < OPEN_SIDE_PROBES; i++) {
      const ang = (i * 2 * Math.PI) / OPEN_SIDE_PROBES, x = Math.cos(ang), z = Math.sin(ang);
      if (!walkSafe(col, pos, x, z)) continue;
      safe |= 1 << i;
      sx += x;
      sz += z;
    }
    // The safe direction closest to that middle (the middle itself may point over an edge between two safe sides).
    let best = -Infinity;
    for (let i = 0; i < OPEN_SIDE_PROBES; i++) {
      if ((safe & (1 << i)) === 0) continue;
      const ang = (i * 2 * Math.PI) / OPEN_SIDE_PROBES, x = Math.cos(ang), z = Math.sin(ang), d = x * sx + z * sz;
      if (d > best + 1e-9) {
        best = d;
        _toNode.set(x, 0, z);
      }
    }
    return safe !== 0;
  }

  private newPaceTarget(ctx: BotContext, now: number): void {
    const a = this.actor;
    const st = this.goalPickup >= 0 ? ctx.world.pickups[this.goalPickup] : undefined;
    const cx = st !== undefined ? st.pos.x : a.pos.x, cz = st !== undefined ? st.pos.z : a.pos.z;
    const ang = this.rng.range(0, Math.PI * 2);
    const r = this.rng.range(0.6, PACE_RADIUS);
    this.paceTarget.set(cx + Math.cos(ang) * r, a.pos.y, cz + Math.sin(ang) * r);
    this.paceUntil = now + this.rng.range(1.0, 2.2);
  }

  /** A jump now lands on floor (no void within the jump's horizontal travel). */
  private landingSafe(ctx: BotContext): boolean {
    const a = this.actor;
    const hs = Math.hypot(a.vel.x, a.vel.z);
    if (hs < 0.3) return true;
    const air = (2 * JUMP_VELOCITY) / ctx.world.gravity;
    const reach = hs * air + 0.4;
    return ledgeSafe(ctx.world.col, a.pos, a.vel.x / hs, a.vel.z / hs, reach, LEDGE_WALK_DEPTH, reach * 0.5);
  }

  /** Airborne: no floor at all (down to the kill height) under the point the bot drifts to in AIR_LOOKAHEAD s. */
  private overVoid(ctx: BotContext): boolean {
    const a = this.actor;
    const x = a.pos.x + a.vel.x * AIR_LOOKAHEAD, z = a.pos.z + a.vel.z * AIR_LOOKAHEAD;
    return !floorBelow(ctx.world.col, x, a.pos.y + 0.2, z, ctx.world.map.killY);
  }

  /** Nothing to swap to: neither the variant nor its kit leaves a choice. */
  private oneWeapon(world: World): boolean {
    const kit = this.actor.trait === null ? null : this.actor.trait.kit;
    return world.variant.weapon !== null || (kit !== null && kit.length === 1);
  }

  /** Survival: a teammate stands between the bot and the player. Its shot would only be swallowed. */
  private mateInWay(ctx: BotContext, dist: number): boolean {
    if (ctx.pressure === null || this.actor.id === 0) return false;
    const a = this.actor, actors = ctx.world.actors;
    this.aim.writeDir(_v2, 0, null);
    for (let i = 1; i < actors.length; i++) {
      const o = actors[i]!;
      if (o === a || !o.alive) continue;
      o.capsule(_capA, _capB);
      if (rayCapsule(a.eyePos, _v2, dist, _capA, _capB, o.hitRadius + MATE_MARGIN) >= 0) return true;
    }
    return false;
  }

  /** Rockets / plasma: not into a wall right in front (self damage). */
  private splashSafe(ctx: BotContext, id: WeaponId): boolean {
    const def = WEAPONS[id];
    if (def.splashRadius <= 0 || this.actor.weaponPhase !== 'idle') return true;
    const a = this.actor;
    const reach = id === 'rocket' ? ROCKET_SAFE_WALL : 1.2;
    this.aim.writeDir(_v2, 0, null);
    _look.copy(a.eyePos).addScaledVector(_v2, reach);
    ctx.world.col.traceRay(a.eyePos, _look, _tr);
    return !_tr.startSolid && _tr.fraction >= 1;
  }

  /** Look target without a (noticed) target: lost target, attacker direction, sounds, the path ahead + a slow scan. */
  private lookPoint(ctx: BotContext, now: number, mx: number, mz: number, mag: number): void {
    const a = this.actor;
    const p = this.profile;
    const eye = a.eyePos;
    if (this.target >= 0 && now < this.noticeAt) {
      // Noticed something: the head starts turning before the aim locks on.
      const t = ctx.world.actors[this.target]!;
      _look.set(t.pos.x, t.pos.y + 1.1, t.pos.z);
      this.aim.lookAt(ctx.dt, this.rng, p, eye, _look);
      return;
    }
    if (this.lostTarget >= 0 && now - this.lostAt < p.memoryTime) {
      _look.set(this.lostPos.x, this.lostPos.y + 1.1, this.lostPos.z);
      this.aim.lookAt(ctx.dt, this.rng, p, eye, _look);
      return;
    }
    if (this.lastAttacker >= 0 && now - this.lastDamagedAt < 1.5) {
      _look.set(this.attackerPos.x, this.attackerPos.y + 1.1, this.attackerPos.z);
      this.aim.lookAt(ctx.dt, this.rng, p, eye, _look);
      return;
    }
    const heard = ctx.perception.lastHeard(a.id);
    if (heard !== null && now - heard.time < 1.2 && horizontalDist(heard.pos, a.pos) > 1.5) {
      _look.set(heard.pos.x, heard.pos.y + 1.1, heard.pos.z);
      this.aim.lookAt(ctx.dt, this.rng, p, eye, _look);
      return;
    }
    // Along the path (a few metres ahead), with a slow head scan.
    let yaw = this.aim.ctl.yaw;
    let pitch = 0;
    const nn = this.follower.nextNode();
    if (this.moveMode === 'path' && nn >= 0) {
      const np = ctx.nav.nodes[nn]!.pos;
      const dx = np.x - a.pos.x, dz = np.z - a.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.3) {
        yaw = yawOf(dx, dz);
        pitch = Math.atan2(np.y - a.pos.y, Math.max(d, LOOK_AHEAD)) * 0.6;
      } else if (mag > 0.05) {
        yaw = yawOf(mx, mz);
      }
    } else if (mag > 0.05) {
      yaw = yawOf(mx, mz);
    }
    yaw += this.scanAmp * Math.sin(now * this.scanFreq * Math.PI * 2 + this.scanPhase);
    this.aim.lookAngles(ctx.dt, this.rng, p, yaw, pitch);
  }

  // -------------------------------------------------------------------------------------------------------------
  // events

  onEvent(e: GameEvent, ctx: BotContext): void {
    const a = this.actor;
    const id = a.id;
    const now = ctx.world.time;
    switch (e.type) {
      case 'spawn':
        if (e.actor === id) {
          this.reset();
          this.stuck.reset(a.pos, now);
          this.nextThink = Math.min(this.nextThink, now);
        }
        return;
      case 'kill':
        if (e.victim === id) {
          if (e.cause === 'void') this.metrics.voidDeaths++;
          this.state = 'dead';
          this.target = -1;
          this.follower.clear();
          this.goalKind = 'none';
        } else {
          if (e.victim === this.target) {
            this.target = -1;
            this.reactAt = Infinity;
            this.noticeAt = Infinity;
          }
          if (e.victim === this.lostTarget) this.lostTarget = -1;
          if (e.victim === this.lastAttacker) this.lastAttacker = -1;
        }
        return;
      case 'damage':
        if (e.victim === id && e.attacker >= 0 && e.attacker !== id) {
          this.lastDamagedAt = now;
          this.lastAttacker = e.attacker;
          const att = ctx.world.actors[e.attacker];
          if (att !== undefined) this.attackerPos.copy(att.pos);
          this.aim.ctl.onDamaged();
          // Getting hit: jink (skilled bots) and think soon.
          if (this.rng.chance(this.profile.strafeSkill * 0.6)) {
            this.dodgeAt = now + this.profile.reactionTime * 0.5;
            this.dodgeJump = this.rng.chance(this.profile.jumpDodgeChance);
          }
          this.nextThink = Math.min(this.nextThink, now + this.profile.reactionTime * 0.3);
        }
        return;
      case 'fire': {
        if (e.actor === id) return;
        this.hearAt(ctx, e.origin[0], e.origin[1], e.origin[2], e.actor, HEAR_SHOT_SCALE, now);
        // Incoming shot from the target I am fighting: skilled bots sidestep rockets / rails.
        if (e.actor === this.target && (e.weapon === 'rocket' || e.weapon === 'rail') && this.dodgeAt === Infinity) {
          const dx = a.pos.x - e.origin[0], dz = a.pos.z - e.origin[2];
          const d = Math.hypot(dx, dz);
          if (d > 1e-3 && (dx * e.dir[0] + dz * e.dir[2]) / (d * Math.hypot(e.dir[0], e.dir[2]) + 1e-9) > Math.cos(10 * DEG)) {
            if (this.rng.chance(this.profile.strafeSkill * 0.5)) {
              this.dodgeAt = now + this.profile.reactionTime * 0.6;
              this.dodgeJump = e.weapon === 'rocket' && this.rng.chance(this.profile.jumpDodgeChance * 1.5);
            }
          }
        }
        return;
      }
      case 'projectileHit':
        if (e.owner !== id && e.weapon === 'rocket') this.hearAt(ctx, e.pos[0], e.pos[1], e.pos[2], e.owner, HEAR_EXPLOSION_SCALE, now);
        return;
      case 'footstep':
      case 'jumpPad': {
        if (e.actor === id) return;
        const o = ctx.world.actors[e.actor];
        if (o !== undefined) this.hearAt(ctx, o.pos.x, o.pos.y, o.pos.z, e.actor, e.type === 'footstep' ? HEAR_STEP_SCALE : HEAR_SHOT_SCALE, now);
        return;
      }
      case 'pickup':
        if (e.index === this.goalPickup || e.actor === id) this.itemsDirty = true;
        if (e.actor === id) {
          this.badPickup = -1;
          if (e.index === this.goalPickup) { // got it: the old score must not hold the bot at the empty spot
            this.goalKind = 'none';
            this.goalNode = -1;
            this.goalPickup = -1;
          }
        }
        return;
      case 'pickupRespawn':
        this.itemsDirty = true;
        return;
      default:
        return;
    }
  }

  private hearAt(ctx: BotContext, x: number, y: number, z: number, source: ActorId, scale: number, now: number): void {
    const a = this.actor;
    if (!a.alive || source === a.id || !hostile(ctx.world, a.id, source)) return;
    const r = this.profile.hearingRange * scale;
    const dx = x - a.pos.x, dy = y - a.pos.y, dz = z - a.pos.z;
    if (dx * dx + dy * dy + dz * dz > r * r) return;
    _v2.set(x, y, z);
    ctx.perception.hear(a.id, _v2, now, source);
  }

  /** Snapshot for BotManager.debug(). */
  debugGoal(): number {
    return this.goalNode;
  }

  /** Time in the current state (s). */
  stateAge(now: number): number {
    return now - this.stateSince;
  }

  /** Seconds since tick() last ran (diagnostics). */
  sinceTick(now: number): number {
    return this.lastTick < 0 ? Infinity : now - this.lastTick;
  }

  /** Pickup kind of the current item goal (debug), or null. */
  goalItemKind(world: World): string | null {
    const st = this.goalPickup >= 0 ? world.pickups[this.goalPickup] : undefined;
    return st !== undefined ? st.kind : null;
  }
}
