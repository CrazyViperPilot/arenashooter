// World state and the fixed-order step (ARCHITECTURE §4.6). The sim is deterministic for a given seed and command stream.
import { Vector3 } from 'three';
import { GRAVITY, MAX_PROJECTILES, MOVE_SPEED, SIM_DT } from '../config/constants';
import type { MatchConfig, MatchState } from '../config/match';
import { VARIANTS, type VariantDef } from '../config/variants';
import { Rng } from '../core/rng';
import type { ActorId, PickupKind, WeaponId } from '../core/types';
import type { MapDef } from '../maps/MapDef';
import { Actor, type ActorKind } from './Actor';
import { clearEdges } from './ActorCommand';
import { addCore, createCampaignState, stepCampaign, type CampaignState } from './campaign';
import { createClimbState, moveClimb, startClimb, stepClimb, type ClimbState } from './climb';
import { addDrones } from './posts';
import type { CollisionWorld } from './collision/CollisionWorld';
import type { GameEvent } from './events';
import { createPadStates, updateJumpPads } from './jumpPads';
import { createMatchState, postStepMatch, updateMatch } from './match';
import { moveActor } from './movement';
import { createPickupStates, updatePickups } from './pickups';
import { createPowerupState, updatePowerups, type PowerupState } from './powerups';
import { updateProjectiles } from './projectiles';
import { respawnActor } from './spawns';
import { updateStatus } from './status';
import { createSurvivalState, respawnSurvivor, stepSurvival, type SurvivalState } from './survival';
import { resolveView } from './tracking';
import { updateWeapon } from './weapons';

export interface Projectile {
  active: boolean;
  id: number;
  weapon: WeaponId;
  owner: ActorId;
  readonly pos: Vector3;
  readonly prevPos: Vector3;
  readonly vel: Vector3;
  spawnTime: number;
  radius: number;
}
export interface PickupState {
  readonly index: number;
  kind: PickupKind; // changes while the spot holds a random power-up
  readonly pos: Vector3;
  available: boolean;
  respawnAt: number;
}
export interface JumpPadState {
  readonly index: number;
  readonly pos: Vector3;
  readonly radius: number;
  readonly launch: Vector3;
  readonly target: Vector3;
}

const PLAYER_COLOR = 0x3ef0ff;
const DUMMY_COLOR = 0xff8a3d;
const DEG = Math.PI / 180;

export class World {
  readonly map: MapDef;
  readonly col: CollisionWorld;
  readonly config: MatchConfig;
  readonly rng: Rng; // sim randomness (spread, spawns)
  readonly moveSpeed: number; // MOVE_SPEED[config.moveSpeed]
  readonly variant: Readonly<VariantDef>; // VARIANTS[config.variant]
  readonly gravity: number; // m/s², GRAVITY x variant.gravity
  tick = 0;
  time = 0;
  readonly actors: Actor[] = [];
  readonly projectiles: Projectile[];
  readonly pickups: PickupState[];
  readonly powerup: PowerupState;
  readonly pads: JumpPadState[];
  readonly match: MatchState;
  readonly survival: SurvivalState | null; // one against all: survival and campaign, null otherwise
  readonly campaign: CampaignState | null; // null unless the mode is the campaign
  readonly climb: ClimbState | null; // null unless the mode is a climb
  readonly events: GameEvent[] = []; // appended during step(); drained by the caller after each tick

  constructor(map: MapDef, col: CollisionWorld, config: MatchConfig) {
    this.map = map;
    this.col = col;
    this.config = config;
    this.rng = new Rng(config.seed);
    this.moveSpeed = MOVE_SPEED[config.moveSpeed];
    this.variant = VARIANTS[config.variant];
    this.gravity = GRAVITY * this.variant.gravity;
    this.projectiles = [];
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      this.projectiles.push({
        active: false, id: 0, weapon: 'pulse', owner: -1,
        pos: new Vector3(), prevPos: new Vector3(), vel: new Vector3(), spawnTime: 0, radius: 0,
      });
    }
    this.pickups = createPickupStates(map, this.variant);
    this.powerup = createPowerupState(config.seed, config.powerups, this.variant);
    this.pads = createPadStates(map, this.gravity);
    this.match = createMatchState();
    this.survival = createSurvivalState(config);
    this.campaign = createCampaignState(config);
    this.climb = createClimbState(map, col, config);
  }

  addActor(kind: ActorKind, name: string, color: number): Actor {
    const a = new Actor(this.actors.length, kind, name, color);
    this.actors.push(a);
    return a;
  }

  /**
   * Spawns everyone and enters the countdown. If no actors were added beforehand, creates them in id order:
   * the player (id 0, unless `config.spectate`), [bots: none yet, added by the bot task], then dummies at
   * `map.dummySpots` (up to `config.dummies`). Callers that add actors themselves must add the player first.
   */
  start(): void {
    if (this.actors.length === 0) {
      if (!this.config.spectate) this.addActor('player', 'YOU', PLAYER_COLOR);
      const spots = this.map.dummySpots ?? [];
      const n = Math.min(this.config.dummies, spots.length);
      for (let i = 0; i < n; i++) {
        const spot = spots[i]!;
        const d = this.addActor('dummy', `DUMMY ${i + 1}`, DUMMY_COLOR);
        d.home.set(spot.pos[0], spot.pos[1], spot.pos[2]);
        d.homeYaw = spot.yawDeg * DEG;
      }
    }
    if (this.campaign !== null) addCore(this, this.campaign);
    if (this.climb !== null && this.climb.posts !== null) addDrones(this, this.climb.posts);
    this.match.phase = 'countdown';
    this.match.phaseStart = this.time;
    if (this.climb !== null) startClimb(this, this.climb);
    else if (this.survival === null) for (const a of this.actors) respawnActor(this, a);
    else if (this.actors[0] !== undefined) respawnSurvivor(this, this.actors[0]); // the bots come with the first wave
    for (const a of this.actors) resolveView(this, a, true);
    this.emit({ type: 'matchPhase', phase: 'countdown' });
    this.emit({ type: 'countdown', seconds: 3 });
  }

  step(): void {
    this.tick++;
    this.time = this.tick * SIM_DT;
    // Indexed loops on purpose: `for...of` allocates an iterator + result objects per loop outside the optimising tier (T5.1).
    const actors = this.actors;
    const projectiles = this.projectiles;
    const n = actors.length;
    for (let i = 0; i < n; i++) actors[i]!.savePrev();
    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i]!;
      if (p.active) p.prevPos.copy(p.pos);
    }
    updateMatch(this);
    const frozen = this.match.phase === 'countdown' || this.match.phase === 'ended';
    if (this.climb !== null && !frozen) moveClimb(this, this.climb);
    for (let i = 0; i < n; i++) {
      const a = actors[i]!;
      resolveView(this, a, frozen);
      if (a.alive && !frozen && a.orb === 0) moveActor(this, a);
    }
    if (!frozen) {
      updateJumpPads(this);
      updatePowerups(this);
      updatePickups(this);
      for (let i = 0; i < n; i++) {
        const a = actors[i]!;
        if (a.alive && a.orb === 0) updateWeapon(this, a);
      }
      updateProjectiles(this);
    }
    updateStatus(this, frozen);
    if (this.climb !== null) stepClimb(this, this.climb);
    else if (this.campaign !== null) stepCampaign(this, this.campaign);
    else if (this.survival === null) postStepMatch(this);
    else stepSurvival(this);
    for (let i = 0; i < n; i++) clearEdges(actors[i]!.cmd);
  }

  emit(e: GameEvent): void {
    this.events.push(e);
  }

  drainEvents(out: GameEvent[]): void {
    const ev = this.events;
    for (let i = 0; i < ev.length; i++) out.push(ev[i]!);
    ev.length = 0;
  }

  player(): Actor | null {
    const a = this.actors[0];
    return a !== undefined && a.kind === 'player' ? a : null;
  }
}
