// Simulated survival runs: a bot brain sits in the player's place (actor 0), everything else is the real mode.
import { BotManager } from '../../src/ai/BotManager';
import { MAX_BOTS } from '../../src/config/constants';
import { validateMatchConfig } from '../../src/config/match';
import type { VariantId } from '../../src/config/variants';
import type { DifficultyId, MapId } from '../../src/core/types';
import { MAPS } from '../../src/maps/registry';
import type { GameEvent } from '../../src/sim/events';
import { World } from '../../src/sim/World';
import { navFor } from '../balance/harness';

export interface RunOptions {
  /** Skill of the bot in the player's place; default: the difficulty of the run. */
  survivor?: DifficultyId;
  lives?: number;
  variant?: VariantId;
  maxMinutes?: number;
  tick?: (world: World, bots: BotManager, events: readonly GameEvent[]) => void;
}

export interface RunResult {
  map: MapId;
  seed: number;
  wave: number; // wave the run ended in
  ended: boolean;
  minutes: number;
  kills: number;
  livesBack: number;
  deathsInWave: number[]; // index = wave
  waveSeconds: number[]; // seconds from the start to the clearing of each finished wave
  mostAlive: number;
}

export function survivalWorld(mapId: MapId, difficulty: DifficultyId, seed: number, o: RunOptions = {}): { world: World; bots: BotManager } {
  const { col, nav } = navFor(mapId, o.variant ?? 'classic');
  const world = new World(MAPS[mapId], col, validateMatchConfig({ mapId, mode: 'survival', difficulty, seed, lives: o.lives ?? 0, variant: o.variant ?? 'classic' }));
  const me = world.addActor('bot', 'YOU', 0xffffff);
  const bots = new BotManager(world, nav, difficulty, seed);
  bots.addBot(me, o.survivor ?? difficulty);
  bots.addBots(MAX_BOTS);
  world.start();
  return { world, bots };
}

export function survivalRun(mapId: MapId, difficulty: DifficultyId, seed: number, o: RunOptions = {}): RunResult {
  const { world, bots } = survivalWorld(mapId, difficulty, seed, o), s = world.survival!;
  const events: GameEvent[] = [], ticks = (o.maxMinutes ?? 30) * 3600;
  const r: RunResult = { map: mapId, seed, wave: 0, ended: false, minutes: 0, kills: 0, livesBack: 0, deathsInWave: [], waveSeconds: [], mostAlive: 0 };
  let from = 0;
  for (let t = 0; t < ticks && world.match.phase !== 'ended'; t++) {
    bots.update();
    world.step();
    events.length = 0;
    world.drainEvents(events);
    bots.onEvents(events);
    o.tick?.(world, bots, events);
    for (const e of events) {
      if (e.type === 'waveStart') from = world.time;
      else if (e.type === 'waveClear') r.waveSeconds[e.wave] = world.time - from;
      else if (e.type === 'lifeLost') r.deathsInWave[s.wave] = (r.deathsInWave[s.wave] ?? 0) + 1;
    }
    let alive = 0;
    for (let i = 1; i < world.actors.length; i++) if (world.actors[i]!.alive) alive++;
    r.mostAlive = Math.max(r.mostAlive, alive);
  }
  r.wave = s.wave;
  r.ended = world.match.phase === 'ended';
  r.minutes = world.match.playTime / 60;
  r.kills = world.actors[0]!.kills;
  r.livesBack = s.livesBack;
  return r;
}

export function median(v: readonly number[]): number {
  const s = [...v].sort((a, b) => a - b), n = s.length;
  return n === 0 ? 0 : n % 2 === 1 ? s[(n - 1) / 2]! : (s[n / 2 - 1]! + s[n / 2]!) / 2;
}
