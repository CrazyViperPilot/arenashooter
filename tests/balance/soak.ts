// Long headless soak (T5.4): continuous matches of 7 bots on one arena with per-tick invariant checks (NaN, stuck
// bots, entity / projectile / event counts, match rules). Deterministic for (arena, difficulty, config, seed).
import { MAX_ACTORS, MAX_PROJECTILES, OVERTIME_MAX, SIM_DT, SIM_HZ } from '../../src/config/constants';
import type { VariantId } from '../../src/config/variants';
import { validateMatchConfig, type MatchConfig } from '../../src/config/match';
import type { DifficultyId, MapId } from '../../src/core/types';
import { BotManager } from '../../src/ai/BotManager';
import { MAPS } from '../../src/maps/registry';
import { standings } from '../../src/sim/match';
import type { GameEvent } from '../../src/sim/events';
import { World } from '../../src/sim/World';
import { navFor } from './harness';

export interface SoakOptions {
  mapId: MapId;
  difficulty?: DifficultyId; // default nightmare
  bots?: number; // default 7
  seconds: number; // sim seconds to run in total (matches restart after they end)
  seed?: number;
  variant?: VariantId;
  fragLimit?: number;
  timeLimitMin?: number;
  /** Rotate through these (fragLimit, timeLimitMin) pairs on every new match instead of the fixed limits. */
  limits?: readonly (readonly [number, number])[];
  /** Keep stepping this long after a match ended (rules: nothing may score any more). */
  afterEndSeconds?: number;
  /** Called once per sim second (leak sampling). */
  onSecond?: (world: World, bots: BotManager, second: number) => void;
  /** Called after every sim tick (debugging). */
  onTick?: (world: World, bots: BotManager) => void;
}

export interface MatchRecord {
  config: { fragLimit: number; timeLimitMin: number };
  seed: number;
  endedAt: number; // playTime at the end (s), -1 = not ended within the run
  overtime: boolean;
  draw: boolean;
  winner: number;
  topFrags: number;
  problems: string[];
}

export interface SoakResult {
  mapId: MapId;
  seconds: number;
  ticks: number;
  matches: MatchRecord[];
  nan: string[];
  stuck: { bot: number; start: number; seconds: number; mode: string; trace?: string[] }[]; // > STUCK_LIMIT s without 1 m of travel while alive and playing
  stuckPathMax: number; // longest path-following stretch (s) without 0.5 m of progress
  brainStuckMax: number;
  kills: number;
  suicides: number;
  maxProjectiles: number;
  maxEvents: number; // events drained in one tick
  maxPendingEvents: number;
  maxActors: number;
  inconsistencies: string[];
  pickups: number;
  heapMB: number[]; // sampled once per sim minute (forced gc first when available)
}

/** The brain escalates a stuck bot at 1 s (jump), 2 s (repath) and 4 s (new goal); only a stretch longer than that is a real stuck. */
export const STUCK_LIMIT = 4.5;
const STUCK_RADIUS = 1.0;
const PATH_RADIUS = 0.5;

const gc = (): void => {
  const f = (globalThis as unknown as { gc?: () => void }).gc;
  if (f !== undefined) f();
};
export function heapMB(): number {
  gc();
  const p = (globalThis as unknown as { process?: { memoryUsage?: () => { heapUsed: number } } }).process;
  return p?.memoryUsage !== undefined ? p.memoryUsage().heapUsed / 1048576 : 0;
}

function finite3(v: { x: number; y: number; z: number }): boolean {
  return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

export function runSoak(o: SoakOptions): SoakResult {
  const mapId = o.mapId;
  const map = MAPS[mapId];
  const { col, nav } = navFor(mapId, o.variant);
  const difficulty = o.difficulty ?? 'nightmare';
  const nBots = o.bots ?? 7;
  const baseSeed = o.seed ?? 1;
  const afterEnd = o.afterEndSeconds ?? 3;
  const totalTicks = Math.round(o.seconds * SIM_HZ);
  const res: SoakResult = {
    mapId, seconds: o.seconds, ticks: 0, matches: [], nan: [], stuck: [], stuckPathMax: 0, brainStuckMax: 0, kills: 0, suicides: 0,
    maxProjectiles: 0, maxEvents: 0, maxPendingEvents: 0, maxActors: 0, inconsistencies: [], pickups: 0, heapMB: [],
  };

  const trace: string[][] = [];
  let matchNo = 0;
  let world!: World;
  let bots!: BotManager;
  let rec!: MatchRecord;
  let cfg!: MatchConfig;
  let sinceEnd = 0;
  let endSeen = false;
  let overtimeSeen = false;
  let tiedAtOvertime = false;
  let lastMaxFrags = 0;
  let warned: number[] = [];
  let fragAtEnd: number[] = [];
  const anchor = { x: new Float64Array(MAX_ACTORS), y: new Float64Array(MAX_ACTORS), z: new Float64Array(MAX_ACTORS), t: new Float64Array(MAX_ACTORS), reported: new Uint8Array(MAX_ACTORS) };
  const pAnchor = { x: new Float64Array(MAX_ACTORS), y: new Float64Array(MAX_ACTORS), z: new Float64Array(MAX_ACTORS), t: new Float64Array(MAX_ACTORS) };
  const wasAlive = new Uint8Array(MAX_ACTORS);
  const events: GameEvent[] = [];
  let killsSeen = 0, suicidesSeen = 0;

  const begin = (): void => {
    const lim = o.limits !== undefined && o.limits.length > 0 ? o.limits[matchNo % o.limits.length]! : ([o.fragLimit ?? 0, o.timeLimitMin ?? 120] as const);
    cfg = validateMatchConfig({
      mapId, botCount: nBots, difficulty, spectate: true, seed: baseSeed + matchNo, fragLimit: lim[0], timeLimitMin: lim[1], dummies: 0, variant: o.variant ?? 'classic',
    });
    world = new World(map, col, cfg);
    bots = new BotManager(world, nav, difficulty, cfg.seed);
    bots.addBots(nBots);
    world.start();
    rec = { config: { fragLimit: cfg.fragLimit, timeLimitMin: cfg.timeLimitMin }, seed: cfg.seed, endedAt: -1, overtime: false, draw: false, winner: -2, topFrags: 0, problems: [] };
    res.matches.push(rec);
    matchNo++;
    sinceEnd = 0; endSeen = false; overtimeSeen = false; tiedAtOvertime = false; lastMaxFrags = 0; warned = []; fragAtEnd = [];
    anchor.reported.fill(0); wasAlive.fill(0);
    killsSeen = 0; suicidesSeen = 0;
  };

  const finishMatch = (): void => {
    // Rules audit of the finished (or interrupted) match.
    const m = world.match;
    if (m.phase === 'ended') {
      rec.draw = m.draw; rec.winner = m.winner;
      const st = standings(world);
      rec.topFrags = st[0]!.frags;
      if (!m.draw) {
        if (m.winner < 0) rec.problems.push('ended without winner and without draw');
        else if (world.actors[m.winner]!.frags !== st[0]!.frags) rec.problems.push(`winner ${m.winner} has ${world.actors[m.winner]!.frags} frags, top is ${st[0]!.frags}`);
      }
    }
    const sumDeaths = world.actors.reduce((s, a) => s + a.deaths, 0);
    const sumFrags = world.actors.reduce((s, a) => s + a.frags, 0);
    const sumKills = world.actors.reduce((s, a) => s + a.kills, 0);
    const sumSuic = world.actors.reduce((s, a) => s + a.suicides, 0);
    if (sumFrags !== sumKills - sumSuic) rec.problems.push(`frags ${sumFrags} != kills ${sumKills} - suicides ${sumSuic}`);
    // Every death is either a frag for another actor or a suicide; a death still pending at the end is already counted.
    if (sumDeaths !== sumKills + sumSuic) rec.problems.push(`deaths ${sumDeaths} != kills ${sumKills} + suicides ${sumSuic}`);
    if (sumKills !== killsSeen - suicidesSeen) rec.problems.push(`kill events ${killsSeen} (suicides ${suicidesSeen}) disagree with actor kills ${sumKills}`);
  };

  begin();
  let nextSecond = 1;
  for (let t = 0; t < totalTicks; t++) {
    bots.update();
    world.step();
    events.length = 0;
    world.drainEvents(events);
    bots.onEvents(events);
    res.ticks++;
    if (events.length > res.maxEvents) res.maxEvents = events.length;
    if (world.events.length > res.maxPendingEvents) res.maxPendingEvents = world.events.length;
    if (world.actors.length > res.maxActors) res.maxActors = world.actors.length;

    for (let k = 0; k < events.length; k++) {
      const e = events[k]!;
      if (e.type === 'kill') {
        killsSeen++;
        res.kills++;
        if (e.suicide) { suicidesSeen++; res.suicides++; }
        if (endSeen) rec.problems.push(`kill after match end (t=${world.time.toFixed(2)})`);
      } else if (e.type === 'pickup') res.pickups++;
      else if (e.type === 'timeWarning') {
        if (warned.includes(e.secondsLeft)) rec.problems.push(`timeWarning ${e.secondsLeft} sent twice`);
        warned.push(e.secondsLeft);
        const left = cfg.timeLimitMin * 60 - world.match.playTime;
        if (Math.abs(left - e.secondsLeft) > 0.5) rec.problems.push(`timeWarning ${e.secondsLeft} at ${left.toFixed(1)} s left`);
      } else if (e.type === 'matchPhase' && e.phase === 'overtime') {
        overtimeSeen = true;
        rec.overtime = true;
        const fr = world.actors.map((a) => a.frags);
        const top = Math.max(...fr);
        tiedAtOvertime = fr.filter((f) => f === top).length > 1;
        if (!tiedAtOvertime) rec.problems.push('overtime entered without a tie');
        if (cfg.timeLimitMin * 60 - world.match.playTime > 0.1) rec.problems.push('overtime entered before the time limit');
      } else if (e.type === 'matchEnd') {
        if (endSeen) rec.problems.push('matchEnd emitted twice');
        endSeen = true;
        rec.endedAt = world.match.playTime;
        fragAtEnd = world.actors.map((a) => a.frags);
        const top = Math.max(...fragAtEnd);
        if (cfg.fragLimit > 0 && top >= cfg.fragLimit) { /* frag limit */ }
        else if (e.draw) {
          if (!overtimeSeen) rec.problems.push('draw without overtime');
          else if (world.time - world.match.phaseStart < 0) rec.problems.push('bad phaseStart');
        } else if (cfg.timeLimitMin > 0 && world.match.playTime + 1e-6 >= cfg.timeLimitMin * 60) { /* time limit */ }
        else if (overtimeSeen) { /* sudden death */ }
        else rec.problems.push(`match ended early: top ${top} / limit ${cfg.fragLimit}, playTime ${world.match.playTime.toFixed(1)} / ${cfg.timeLimitMin * 60}`);
      }
    }
    // Frag limit / time limit must end the match on the tick they are reached.
    const maxFrags = Math.max(...world.actors.map((a) => a.frags));
    if (world.match.phase === 'ended') {
      if (!endSeen) rec.problems.push('phase ended without a matchEnd event');
      const now = world.actors.map((a) => a.frags);
      if (fragAtEnd.length === now.length && now.some((f, i) => f !== fragAtEnd[i])) rec.problems.push('frags changed after match end');
    } else if (cfg.fragLimit > 0 && maxFrags >= cfg.fragLimit) rec.problems.push('frag limit reached but match still running');
    lastMaxFrags = maxFrags;
    if (cfg.timeLimitMin > 0 && world.match.phase === 'playing' && world.match.playTime > cfg.timeLimitMin * 60 + 1e-6) rec.problems.push('playing past the time limit');
    if (world.match.phase === 'overtime' && world.time - world.match.phaseStart > OVERTIME_MAX + 0.1) rec.problems.push('overtime past OVERTIME_MAX');

    // Per-actor invariants.
    let active = 0;
    for (const p of world.projectiles) {
      if (!p.active) continue;
      active++;
      if (!finite3(p.pos) || !finite3(p.vel)) res.nan.push(`projectile @${world.time.toFixed(2)}`);
    }
    if (active > res.maxProjectiles) res.maxProjectiles = active;
    if (world.projectiles.length !== MAX_PROJECTILES) res.inconsistencies.push('projectile pool resized');
    const playing = world.match.phase === 'playing' || world.match.phase === 'overtime';
    for (let i = 0; i < world.actors.length; i++) {
      const a = world.actors[i]!;
      if (!finite3(a.pos) || !finite3(a.vel) || !finite3(a.aimDir) || !finite3(a.eyePos) || !Number.isFinite(a.health) || !Number.isFinite(a.armor) || !Number.isFinite(a.viewYaw) || !Number.isFinite(a.viewPitch)) {
        if (res.nan.length < 20) res.nan.push(`actor ${i} @${world.time.toFixed(2)} pos ${a.pos.x},${a.pos.y},${a.pos.z}`);
      }
      for (const w of Object.values(a.weapons)) if (!Number.isFinite(w.mag) || !Number.isFinite(w.reserve) || w.mag < 0 || w.reserve < 0) res.nan.push(`ammo actor ${i}`);
      if (a.alive && (a.health <= 0 || a.health > 200 || a.armor < 0 || a.armor > 200)) res.inconsistencies.push(`actor ${i} health ${a.health} armor ${a.armor}`);
      if (!a.alive || !playing || a.kind !== 'bot') { wasAlive[i] = 0; continue; }
      const brain = bots.brainOf(a.id)!;
      if (world.tick % 15 === 0) {
        const ring = (trace[i] ??= []);
        ring.push(`t=${world.time.toFixed(2)} ${a.pos.x.toFixed(1)},${a.pos.y.toFixed(1)},${a.pos.z.toFixed(1)} v ${a.vel.x.toFixed(1)},${a.vel.z.toFixed(1)} ${brain.state}/${brain.moveMode}`);
        if (ring.length > 40) ring.shift();
      }
      if (wasAlive[i] === 0) {
        anchor.x[i] = pAnchor.x[i] = a.pos.x; anchor.y[i] = pAnchor.y[i] = a.pos.y; anchor.z[i] = pAnchor.z[i] = a.pos.z;
        anchor.t[i] = pAnchor.t[i] = world.time; anchor.reported[i] = 0; wasAlive[i] = 1;
        continue;
      }
      const d = Math.hypot(a.pos.x - anchor.x[i]!, a.pos.y - anchor.y[i]!, a.pos.z - anchor.z[i]!);
      if (d >= STUCK_RADIUS) { anchor.x[i] = a.pos.x; anchor.y[i] = a.pos.y; anchor.z[i] = a.pos.z; anchor.t[i] = world.time; anchor.reported[i] = 0; }
      else if (world.time - anchor.t[i]! > STUCK_LIMIT && anchor.reported[i] === 0) {
        anchor.reported[i] = 1;
        res.stuck.push({ bot: i, start: anchor.t[i]!, seconds: world.time - anchor.t[i]!, mode: `${brain.moveMode}/${brain.state}`, trace: (trace[i] ?? []).slice(-28) });
      }
      const dp = Math.hypot(a.pos.x - pAnchor.x[i]!, a.pos.y - pAnchor.y[i]!, a.pos.z - pAnchor.z[i]!);
      if (dp >= PATH_RADIUS || brain.moveMode !== 'path') { pAnchor.x[i] = a.pos.x; pAnchor.y[i] = a.pos.y; pAnchor.z[i] = a.pos.z; pAnchor.t[i] = world.time; }
      else res.stuckPathMax = Math.max(res.stuckPathMax, world.time - pAnchor.t[i]!);
    }

    o.onTick?.(world, bots);
    if (endSeen) {
      sinceEnd += SIM_DT;
      if (sinceEnd >= afterEnd) { finishMatch(); begin(); }
    }
    if (world.tick >= nextSecond * SIM_HZ) {
      const sec = res.ticks / SIM_HZ;
      if (Math.round(sec) % 60 === 0) res.heapMB.push(heapMB());
      o.onSecond?.(world, bots, sec);
      nextSecond = Math.floor(world.tick / SIM_HZ) + 1;
    }
  }
  finishMatch();
  for (const b of bots.brains) res.brainStuckMax = Math.max(res.brainStuckMax, b.metrics.stuckWorst);
  void lastMaxFrags;
  return res;
}
