// A full match (player + MAX_BOTS) in every arena: everyone gets a spawn, a name and a colour of their own.
import { afterEach, expect, it } from 'vitest';
import { BotManager } from '../../src/ai/BotManager';
import { setBotPalette } from '../../src/config/botNames';
import { MAX_ACTORS, MAX_BOTS } from '../../src/config/constants';
import { validateMatchConfig } from '../../src/config/match';
import { MAPS } from '../../src/maps/registry';
import { validateMap } from '../../src/maps/validate';
import { World } from '../../src/sim/World';
import { ARENAS, navFor } from '../balance/harness';

afterEach(() => setBotPalette('standard', 'grey'));

it.each(ARENAS)('%s starts player and ten bots on eleven different spawns', (mapId) => {
  const map = MAPS[mapId], { col, nav } = navFor(mapId);
  expect(map.spawns.length).toBeGreaterThan(MAX_ACTORS);
  expect(validateMap(map)).toEqual([]);
  for (const palette of ['standard', 'colorblind'] as const) for (let seed = 1; seed <= 20; seed++) {
    setBotPalette(palette, map.theme);
    const config = validateMatchConfig({ mapId, botCount: MAX_BOTS, seed });
    const world = new World(map, col, config);
    world.addActor('player', 'You', 0xffffff);
    new BotManager(world, nav, 'medium', seed).addBots(config.botCount);
    world.start();
    expect(world.actors).toHaveLength(MAX_ACTORS);
    expect(new Set(world.actors.map((a) => a.lastSpawn)).size, `seed ${seed}`).toBe(MAX_ACTORS);
    expect(new Set(world.actors.map((a) => a.name)).size).toBe(MAX_ACTORS);
    expect(new Set(world.actors.map((a) => a.color)).size).toBe(MAX_ACTORS);
  }
});
