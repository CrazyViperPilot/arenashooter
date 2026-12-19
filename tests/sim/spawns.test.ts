import { describe, expect, it } from 'vitest';
import { makeWorld } from './testWorld';
import { pickSpawn } from '../../src/sim/spawns';
import type { SpawnDef } from '../../src/maps/MapDef';

const spawnsAt = (pts: [number, number][]): SpawnDef[] => pts.map(([x, z]) => ({ pos: [x, 0, z], yawDeg: 0 }));

describe('spawn selection', () => {
  const pts: [number, number][] = [[-20, 0], [-10, 0], [0, 0], [10, 0], [20, 0], [25, 10]];
  it('prefers spawns far from enemies (best 3 of 6)', () => {
    const { world, player } = makeWorld([], {}, { spawns: spawnsAt(pts) });
    const bot = world.addActor('bot', 'B', 1);
    bot.alive = true; bot.pos.set(-20, 0, 0);
    player.alive = false;
    const farthest = new Set([4, 5, 3]);
    for (let i = 0; i < 40; i++) {
      bot.lastSpawn = -1;
      player.lastSpawn = -1;
      const s = pickSpawn(world, player);
      expect(farthest.has(world.map.spawns.indexOf(s))).toBe(true);
    }
  });
  it('never picks an occupied spawn', () => {
    const { world, player } = makeWorld([], {}, { spawns: spawnsAt(pts) });
    player.alive = false;
    for (let i = 0; i < pts.length - 1; i++) {
      const o = world.addActor('bot', 'B' + i, 1);
      o.alive = true; o.pos.set(pts[i]![0], 0, pts[i]![1]);
    }
    for (let i = 0; i < 20; i++) {
      player.lastSpawn = -1;
      expect(world.map.spawns.indexOf(pickSpawn(world, player))).toBe(5);
    }
  });
  it('never repeats the previous spawn', () => {
    const { world, player } = makeWorld([], {}, { spawns: spawnsAt(pts) });
    player.alive = false;
    let prev = -1;
    for (let i = 0; i < 100; i++) {
      const idx = world.map.spawns.indexOf(pickSpawn(world, player));
      expect(idx).not.toBe(prev);
      prev = idx;
    }
  });
});
