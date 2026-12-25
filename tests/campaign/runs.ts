// Simulated chapters: a bot brain sits in the player's place (actor 0), everything else is the real mode.
import { BotManager } from '../../src/ai/BotManager';
import { chapterDef } from '../../src/config/campaign';
import { validateMatchConfig } from '../../src/config/match';
import type { DifficultyId } from '../../src/core/types';
import { MAPS } from '../../src/maps/registry';
import { botSlots } from '../../src/sim/campaign';
import type { GameEvent } from '../../src/sim/events';
import { World } from '../../src/sim/World';
import { navFor } from '../balance/harness';

export interface ChapterRun { chapter: number; won: boolean; ended: boolean; lives: number; minutes: number; kills: number; stage: number; mostAlive: number; events: Record<string, number> }

export function chapterWorld(chapter: number, difficulty: DifficultyId, seed: number, survivor: DifficultyId = difficulty): { world: World; bots: BotManager } {
  const { col, nav } = navFor(chapterDef(chapter).map), config = validateMatchConfig({ mode: 'campaign', chapter, difficulty, seed });
  const world = new World(MAPS[config.mapId], col, config);
  const me = world.addActor('bot', 'YOU', 0xffffff);
  const bots = new BotManager(world, nav, difficulty, seed);
  bots.addBot(me, survivor);
  bots.addBots(botSlots(config));
  world.start();
  return { world, bots };
}

export function chapterRun(chapter: number, difficulty: DifficultyId, seed: number, survivor: DifficultyId = difficulty, maxMinutes = 20): ChapterRun {
  const { world, bots } = chapterWorld(chapter, difficulty, seed, survivor), events: GameEvent[] = [], seen: Record<string, number> = {};
  let most = 0;
  for (let t = 0; t < maxMinutes * 3600 && world.match.phase !== 'ended'; t++) {
    bots.update();
    world.step();
    events.length = 0;
    world.drainEvents(events);
    bots.onEvents(events);
    for (const e of events) {
      const key = e.type === 'chapter' || e.type === 'core' ? `${e.type}:${e.part}` : e.type === 'coreAttack' ? e.attack : e.type;
      seen[key] = (seen[key] ?? 0) + 1;
    }
    let alive = 0;
    for (let i = 1; i < world.actors.length; i++) if (world.actors[i]!.alive && world.actors[i]!.orb === 0) alive++;
    most = Math.max(most, alive);
  }
  return {
    chapter, won: world.match.winner === 0, ended: world.match.phase === 'ended', lives: world.survival!.lives, minutes: world.match.playTime / 60,
    kills: world.actors[0]!.kills, stage: world.campaign!.core?.stage ?? -1, mostAlive: most, events: seen,
  };
}
