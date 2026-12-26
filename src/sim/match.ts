// Match rules (ARCHITECTURE §4.13): countdown, kill bookkeeping (frags, void credit, first blood, multi-kill, spree),
// lead changes, frag/time limits, overtime, draw and match end.
import { BOT_RESPAWN_DELAY, COUNTDOWN_SECONDS, DUMMY_RESPAWN_DELAY, MULTIKILL_WINDOW, OVERTIME_MAX, PLAYER_RESPAWN_AUTO, SIM_DT, SIM_HZ, VOID_CREDIT_WINDOW } from '../config/constants';
import type { MatchState } from '../config/match';
import type { ActorId, DamageCause } from '../core/types';
import type { Actor } from './Actor';
import type { World } from './World';

const TIME_WARNINGS = [300, 60, 10] as const;

export function createMatchState(): MatchState {
  return {
    phase: 'countdown',
    phaseStart: 0,
    playTime: 0,
    leader: -1,
    tied: true,
    firstBlood: false,
    winner: -1,
    draw: false,
    warnedMask: 0,
    fragsLeftSent: 4,
  };
}

/** Phase timers and countdown events. `start()` already emitted the `3`; this emits 2, 1, then 0 + `playing`. */
export function updateMatch(world: World): void {
  const m = world.match;
  if (m.phase === 'countdown') {
    const ticks = Math.round((world.time - m.phaseStart) / SIM_DT);
    if (ticks > 0 && ticks % SIM_HZ === 0) {
      const left = COUNTDOWN_SECONDS - ticks / SIM_HZ;
      world.emit({ type: 'countdown', seconds: left });
      if (left <= 0) {
        m.phase = 'playing';
        m.phaseStart = world.time;
        m.playTime = 0;
        world.emit({ type: 'matchPhase', phase: 'playing' });
      }
    }
  } else if (m.phase === 'playing' || m.phase === 'overtime') {
    m.playTime += SIM_DT;
  }
}

/** Leader / lead-change tracking, frag and time limits, overtime, warnings and match end. Runs after the tick's kills. */
export function postStepMatch(world: World): void {
  const m = world.match;
  if (m.phase === 'ended') return;
  let best = -1;
  let tied = true;
  let bestFrags = -Infinity;
  const actors = world.actors;
  for (let i = 0; i < actors.length; i++) {
    const a = actors[i]!;
    if (a.kind === 'dummy') continue;
    if (a.frags > bestFrags) {
      bestFrags = a.frags;
      best = a.id;
      tied = false;
    } else if (a.frags === bestFrags) {
      tied = true;
    }
  }
  const live = m.phase === 'playing' || m.phase === 'overtime';
  if (live && (tied !== m.tied || (!tied && best !== m.leader))) {
    m.leader = best;
    m.tied = tied;
    world.emit({ type: 'leadChange', leader: best, tied });
  } else {
    m.leader = best;
    m.tied = tied;
  }
  if (!live) return;

  const cfg = world.config;
  // Frag limit.
  if (cfg.fragLimit > 0 && bestFrags >= cfg.fragLimit) {
    endMatch(world, standings(world)[0]!.id, false);
    return;
  }
  if (cfg.fragLimit > 0 && best >= 0) {
    const left = cfg.fragLimit - bestFrags;
    if (left >= 1 && left <= 3 && left < m.fragsLeftSent) {
      m.fragsLeftSent = left;
      world.emit({ type: 'fragsLeft', frags: left as 1 | 2 | 3 });
    }
  }
  // Time limit / overtime.
  const limit = cfg.timeLimitMin * 60;
  if (m.phase === 'overtime') {
    if (!tied) endMatch(world, best, false);
    else if (world.time - m.phaseStart >= OVERTIME_MAX) endMatch(world, -1, true);
    return;
  }
  if (limit > 0) {
    const left = limit - m.playTime;
    for (let i = 0; i < TIME_WARNINGS.length; i++) {
      const w = TIME_WARNINGS[i]!;
      if (limit > w && left <= w && (m.warnedMask & (1 << i)) === 0) {
        m.warnedMask |= 1 << i;
        world.emit({ type: 'timeWarning', secondsLeft: w });
      }
    }
    if (left <= 0) {
      if (!tied) endMatch(world, best, false);
      else {
        m.phase = 'overtime';
        m.phaseStart = world.time;
        world.emit({ type: 'matchPhase', phase: 'overtime' });
      }
    }
  }
}

export function endMatch(world: World, winner: ActorId, draw: boolean): void {
  const m = world.match;
  m.phase = 'ended';
  m.phaseStart = world.time;
  m.winner = draw ? -1 : winner;
  m.draw = draw;
  world.emit({ type: 'matchPhase', phase: 'ended' });
  world.emit({ type: 'matchEnd', winner: m.winner, draw });
}

/**
 * Kill bookkeeping: victim dies (deaths +1, respawn timer set), killer +1 frag; a suicide or world death costs the
 * victim a frag, except a `void` death within VOID_CREDIT_WINDOW of damage from another actor credits that actor.
 * Emits `kill`. No-op if the victim is already dead.
 */
export function killActor(world: World, victim: Actor, killer: number, cause: DamageCause): void {
  if (!victim.alive || world.match.phase === 'ended') return;
  const time = world.time;
  let k = killer;
  if (
    cause === 'void' && victim.lastAttacker >= 0 && victim.lastAttacker !== victim.id &&
    time - victim.lastAttackerTime <= VOID_CREDIT_WINDOW
  ) {
    k = victim.lastAttacker;
  }
  const killerActor = k >= 0 && k !== victim.id ? world.actors[k] : undefined;
  const suicide = killerActor === undefined;

  victim.alive = false;
  victim.power = null;
  victim.deathTime = time;
  victim.deaths++;
  victim.spree = 0;
  victim.multiKill = 0;
  victim.weaponPhase = 'idle';
  victim.pendingWeapon = null;
  victim.respawnAt = time + (victim.kind === 'player' ? PLAYER_RESPAWN_AUTO : victim.kind === 'dummy' ? DUMMY_RESPAWN_DELAY : BOT_RESPAWN_DELAY);

  if (killerActor !== undefined) {
    killerActor.frags++;
    killerActor.kills++;
    killerActor.multiKill = killerActor.lastKillTime >= 0 && time - killerActor.lastKillTime <= MULTIKILL_WINDOW ? killerActor.multiKill + 1 : 1;
    killerActor.lastKillTime = time;
    killerActor.spree++;
  } else {
    victim.frags--;
    victim.suicides++;
  }
  world.emit({ type: 'kill', victim: victim.id, killer: killerActor !== undefined ? killerActor.id : -1, cause, suicide });
  if (killerActor !== undefined) {
    const m = world.match;
    if (!m.firstBlood && world.survival === null && world.climb === null) {
      m.firstBlood = true;
      world.emit({ type: 'firstBlood', actor: killerActor.id });
    }
    if (killerActor.multiKill >= 2) world.emit({ type: 'multiKill', actor: killerActor.id, count: killerActor.multiKill });
    const sp = killerActor.spree;
    if (sp === 5 || sp === 10 || sp === 15) world.emit({ type: 'spree', actor: killerActor.id, count: sp });
  }
}

/** Non-dummy actors sorted by frags desc, deaths asc, id asc. Allocates (UI / end-of-match use only). */
export function standings(world: World): Actor[] {
  return world.actors.filter((a) => a.kind !== 'dummy').sort((a, b) => b.frags - a.frags || a.deaths - b.deaths || a.id - b.id);
}
