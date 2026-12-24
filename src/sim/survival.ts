// Survival (docs/survival): waves, reinforcements, lives and the end of a run. `actors[0]` is the survivor, everybody else is on
// the other team. All bots are created before the match, a wave only brings them to life, so its start costs no more than a respawn.
import { MAX_ACTORS } from '../config/constants';
import type { MatchConfig } from '../config/match';
import { PICKUPS } from '../config/pickups';
import {
  botTrait, LIVES_BACK_MAX, REINFORCE_DELAY, SPAWN_GAP, SPAWN_PATIENCE, SPECIAL_EVERY, startLives, SURVIVOR_PROTECTION, WAVE_PAUSE, waveDef,
  type WaveDef,
} from '../config/survival';
import { Rng } from '../core/rng';
import type { Actor } from './Actor';
import { endMatch } from './match';
import { respawnActor } from './spawns';
import { pickBotSpawn, pickSurvivorSpawn } from './waveSpawns';
import type { World } from './World';

const RNG_SALT = 0x5a7e;
const FIRST_WAVE_DELAY = 1; // s after the countdown
/** A body lies for a moment before its bot may come back as reinforcement. */
const BODY_TIME = 1;

export interface SurvivalState {
  phase: 'pause' | 'fight';
  /** Current wave, or the last one while its pause runs; 0 before the first. */
  wave: number;
  def: WaveDef;
  /** Bots of this wave that have not appeared yet, and those that are down. */
  waiting: number;
  down: number;
  lives: number;
  readonly livesAtStart: number;
  livesBack: number;
  /** Time of the next wave (pause) or of the next bot that may appear (fight). */
  nextAt: number;
  /** Since when a bot has been waiting for a place out of the player's sight. */
  waitingSince: number;
  lastSent: boolean;
  readonly alive: Uint8Array; // per actor, as of the last tick
  readonly rng: Rng;
}

export function createSurvivalState(c: MatchConfig): SurvivalState | null {
  if (c.mode !== 'survival') return null;
  const lives = startLives(c);
  return {
    phase: 'pause', wave: 0, def: waveDef(1, c.difficulty, c.seed), waiting: 0, down: 0, lives, livesAtStart: lives, livesBack: 0,
    nextAt: FIRST_WAVE_DELAY, waitingSince: -1, lastSent: false, alive: new Uint8Array(MAX_ACTORS), rng: new Rng(c.seed).fork(RNG_SALT),
  };
}

/** Whether these two may hurt and hunt each other: everybody in a deathmatch, only the survivor and the bots in survival. */
export function hostile(world: Pick<World, 'survival'>, a: number, b: number): boolean {
  return world.survival === null || (a === 0) !== (b === 0);
}

/** Opponents left in this wave, on the way or alive. */
export function enemiesLeft(s: SurvivalState): number {
  return s.phase === 'fight' ? s.def.count - s.down : 0;
}

/** Seconds until the next wave, 0 during a fight. */
export function pauseLeft(world: World): number {
  const s = world.survival;
  return s === null || s.phase !== 'pause' ? 0 : Math.max(0, s.nextAt - world.time);
}

/** The only bot left in the wave, -1 while there are more (or none). */
export function lastEnemy(world: World): number {
  const s = world.survival;
  if (s === null || enemiesLeft(s) !== 1) return -1;
  for (let i = 1; i < world.actors.length; i++) if (world.actors[i]!.alive) return i;
  return -1;
}

/** Brings the survivor to life, at the start and after a lost life. */
export function respawnSurvivor(world: World, a: Actor): void {
  respawnActor(world, a, pickSurvivorSpawn(world, a));
  a.spawnProtectUntil = world.time + SURVIVOR_PROTECTION;
}

/** After the tick's kills: counts who fell, sends reinforcements, starts and ends waves. */
export function stepSurvival(world: World): void {
  const s = world.survival, m = world.match, actors = world.actors, me = actors[0];
  if (s === null || me === undefined || m.phase !== 'playing') return;
  const now = world.time;
  let lost = false, standing = 0;
  for (let i = 0; i < actors.length; i++) {
    const a = actors[i]!, was = s.alive[i] === 1;
    if (was && !a.alive) {
      if (i === 0) lost = true;
      else s.down++;
    }
    if (i > 0 && a.alive) standing++;
    s.alive[i] = a.alive ? 1 : 0;
  }
  if (lost) {
    s.lives--;
    world.emit({ type: 'lifeLost', lives: s.lives });
    if (s.lives <= 0) {
      me.respawnAt = Infinity; // nobody comes back, and the HUD does not count down to it
      endMatch(world, -1, false);
      return;
    }
  }
  if (s.phase === 'pause') {
    // Nobody misses the start of a wave because of a death in the last second.
    if (now >= (s.wave === 0 ? m.phaseStart + s.nextAt : s.nextAt) && me.alive) startWave(world, s);
    return;
  }
  if (s.waiting > 0 && standing < s.def.together && now >= s.nextAt && me.alive) sendBot(world, s, me, standing);
  const left = enemiesLeft(s);
  if (left === 1 && s.def.count > 1 && !s.lastSent && s.waiting === 0) {
    s.lastSent = true;
    world.emit({ type: 'lastEnemy', actor: lastEnemy(world) });
  }
  if (left <= 0) clearWave(world, s);
}

function startWave(world: World, s: SurvivalState): void {
  s.wave++;
  s.def = waveDef(s.wave, world.config.difficulty, world.config.seed);
  s.phase = 'fight';
  s.waiting = s.def.count;
  s.down = 0;
  s.lastSent = false;
  s.nextAt = world.time;
  s.waitingSince = -1;
  world.emit({ type: 'waveStart', wave: s.wave, kind: s.def.kind, count: s.def.count });
}

/** Longest dead first, so a body is not whisked away under the player's eyes. */
function freeBot(world: World): Actor | null {
  let best: Actor | null = null;
  for (let i = 1; i < world.actors.length; i++) {
    const a = world.actors[i]!;
    if (a.kind !== 'bot' || a.alive || (a.deaths > 0 && world.time - a.deathTime < BODY_TIME)) continue;
    if (best === null || a.deathTime < best.deathTime) best = a;
  }
  return best;
}

function sendBot(world: World, s: SurvivalState, me: Actor, standing: number): void {
  const bot = freeBot(world);
  if (bot === null) return;
  if (s.waitingSince < 0) s.waitingSince = world.time;
  const at = pickBotSpawn(world, me, s.rng, world.time - s.waitingSince >= SPAWN_PATIENCE);
  if (at === null) return; // all free places are in sight: try again next tick
  bot.trait = botTrait(s.def, world.config.difficulty, s.def.count - s.waiting, s.rng.float());
  respawnActor(world, bot, at);
  s.alive[bot.id] = 1;
  s.waiting--;
  s.waitingSince = -1;
  // The first ones come quickly, later ones step into the places of the fallen after a moment.
  s.nextAt = world.time + (s.down === 0 && standing + 1 < s.def.together ? SPAWN_GAP : REINFORCE_DELAY);
}

function clearWave(world: World, s: SurvivalState): void {
  s.phase = 'pause';
  s.nextAt = world.time + WAVE_PAUSE;
  let back = false;
  if (s.wave % SPECIAL_EVERY === 0 && s.livesBack < LIVES_BACK_MAX && s.lives < s.livesAtStart) {
    s.lives++;
    s.livesBack++;
    back = true;
  }
  // The pause is for picking things up: everything but the two big items lies there again.
  for (let i = 0; i < world.pickups.length; i++) {
    const p = world.pickups[i]!;
    if (p.available || p.kind === 'mega' || p.kind === 'armorHeavy' || PICKUPS[p.kind].power !== undefined || p.respawnAt === Infinity) continue;
    p.respawnAt = Math.min(p.respawnAt, world.time);
  }
  world.emit({ type: 'waveClear', wave: s.wave, lifeBack: back, lives: s.lives });
}
