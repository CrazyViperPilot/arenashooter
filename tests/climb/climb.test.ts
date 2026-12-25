// The climb: both ways to the top work at every speed, a fall costs seconds only, lift, targets, clock and the walk without one.
import { describe, expect, it } from 'vitest';
import { FALL_DEPTH, MEDAL_TIMES, TARGET_BONUS, medalOf } from '../../src/config/climb';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { MOVE_SPEED_IDS } from '../../src/core/types';
import { CHECKPOINTS, JIB_Y, TARGETS, highline } from '../../src/maps/highline';
import { MENU_MAPS } from '../../src/maps/registry';
import { validateMap } from '../../src/maps/validate';
import { climbTime } from '../../src/sim/climb';
import { respawnActor } from '../../src/sim/spawns';
import { BROAD, FAST, Pilot, type Way } from './pilot';

/** A climber at checkpoint `i` who then follows `way`. */
function at(i: number, way: readonly Way[] = [], config = {}, kind: 'player' | 'bot' = 'player'): Pilot {
  const p = new Pilot([], config, kind);
  while (p.world.match.phase !== 'playing') p.step();
  p.way.push(...way);
  p.world.climb!.checkpoint = i;
  respawnActor(p.world, p.me, CHECKPOINTS[i]!.spawn);
  return p;
}
const count = (p: Pilot, type: string): number => p.events.filter((e) => e.type === type).length;

describe('the course', () => {
  it('is a valid map outside the list of arenas', () => {
    expect(validateMap(highline)).toEqual([]);
    expect(MENU_MAPS).not.toContain('highline');
  });

  for (const [name, way] of [['narrow', FAST], ['broad', BROAD]] as const) {
    it(`can be climbed the ${name} way at every speed without a fall`, () => {
      for (const moveSpeed of MOVE_SPEED_IDS) {
        const p = new Pilot(way, { moveSpeed }).run(), s = p.world.climb!, id = `${name} ${moveSpeed}`;
        expect([s.phase, s.falls, p.me.deaths], id).toEqual(['done', 0, 0]);
        expect([...s.splits].every((v, i, a) => v >= 0 && (i === 0 || v > a[i - 1]!)), id).toBe(true); // every checkpoint, in order
        expect(s.seconds, id).toBeLessThan(MEDAL_TIMES[moveSpeed].gold); // somebody who never hesitates has time to spare
        expect(s.seconds, id).toBeGreaterThan(MEDAL_TIMES[moveSpeed].gold * 0.6);
        expect(p.world.match.phase).toBe('ended');
      }
    });
  }

  it('runs the same way twice', () => {
    const [a, b] = [new Pilot(FAST).run(), new Pilot(FAST).run()];
    expect(a.world.climb!.seconds).toBe(b.world.climb!.seconds);
    expect(a.me.pos.toArray()).toEqual(b.me.pos.toArray());
  });

  it('brings the climber down softly in the middle of the cushion', () => {
    const p = at(14, [[0, 24]]);
    let fastest = 0, touch = 0;
    for (let i = 0; i < 60 * 10 && !(p.me.pos.y < 1 && p.me.grounded); i++) {
      if (!p.me.grounded) touch = -p.me.vel.y;
      p.step();
      if (p.me.pos.y < JIB_Y - 12) fastest = Math.max(fastest, -p.me.vel.y);
    }
    expect(p.me.grounded).toBe(true);
    expect(Math.hypot(p.me.pos.x, p.me.pos.z - 25)).toBeLessThan(0.5);
    expect(fastest).toBeLessThan(13.5);
    expect(touch).toBeLessThan(6);
    expect(p.world.climb!.falls).toBe(0);
  });
});

describe('a fall', () => {
  it('ends at the last checkpoint after a moment, without a death', () => {
    for (let i = 1; i < CHECKPOINTS.length - 2; i++) {
      const p = at(i), { spawn } = CHECKPOINTS[i]!;
      for (let k = 0; k < 5; k++) p.step();
      p.me.pos.set(20, spawn.pos[1], 5); // beside everything
      p.me.rigOrigin.copy(p.me.pos);
      let ticks = 0;
      for (; ticks < 180 && p.world.climb!.falls + (p.world.climb!.backAt < 0 ? 0 : -1) < 1; ticks++) p.step();
      expect(ticks, `checkpoint ${i}`).toBeLessThan(75); // 1.25 s
      expect(p.me.pos.distanceTo({ x: spawn.pos[0], y: spawn.pos[1], z: spawn.pos[2] } as never), `checkpoint ${i}`).toBeLessThan(0.1);
      expect([p.me.deaths, p.me.health, count(p, 'fall'), count(p, 'kill')]).toEqual([0, 100, 1, 0]);
      for (let k = 0; k < 60; k++) p.step();
      expect(p.world.climb!.falls, 'stands safely').toBe(1);
      expect(p.me.grounded).toBe(true);
    }
  });

  it('is not counted for a jump down between two decks', () => {
    const p = at(4, [[-31, -4], [-26, -4]]).run(4);
    expect(p.me.pos.y).toBeCloseTo(6, 1);
    expect(9 - 6).toBeLessThan(FALL_DEPTH);
    expect(p.world.climb!.falls).toBe(0);
  });
});

describe('the hoist', () => {
  it('waits, carries the climber up and comes back empty', () => {
    const p = at(6, [[4, -14], [7.5, -14, 'l'], [7.7, -11.5], [7.7, -9]]), lift = p.world.climb!.lifts[0]!;
    let gap = 0, step = 0, y = p.me.pos.y;
    while (lift.phase !== 'up') {
      p.step();
      if (lift.phase === 'rising') gap = Math.max(gap, Math.abs(p.me.pos.y - 20 - lift.y));
      step = Math.max(step, Math.abs(p.me.pos.y - y));
      y = p.me.pos.y;
      expect(p.me.rigOrigin.y).toBe(p.me.pos.y);
    }
    expect(gap).toBeLessThan(0.02); // feet on the plate
    expect(step * 60).toBeLessThan(5);
    p.run(8);
    expect([p.world.climb!.checkpoint, lift.phase, lift.y]).toEqual([7, 'down', 0]);
    expect(p.world.climb!.falls).toBe(0);
  });

  it('stands at the bottom again in the next run on the same collision world', () => {
    const p = at(6, [[4, -14], [7.5, -14, 'l']]).run(6), brush = p.world.climb!.lifts[0]!.movers[0]!.brush;
    expect(brush.max.y).toBeGreaterThan(22);
    const before = [...brush.planes];
    const next = new Pilot([]);
    expect(next.world.climb!.lifts[0]!.y).toBe(0);
    new (p.world.constructor as typeof import('../../src/sim/World').World)(highline, p.world.col, p.world.config);
    expect(brush.max.y).toBeCloseTo(20, 6);
    expect([...brush.planes]).not.toEqual(before);
  });
});

describe('clock and targets', () => {
  it('starts when the climber leaves the terrace', () => {
    const p = new Pilot([]).run(3);
    expect([p.world.climb!.phase, p.world.climb!.seconds]).toEqual(['ready', 0]);
    const q = new Pilot(FAST).run(7);
    expect(q.world.climb!.phase).toBe('run');
    expect(count(q, 'courseStart')).toBe(1);
  });

  it('takes seconds off for each target, once', () => {
    const p = at(6, [], {}, 'bot'), s = p.world.climb!, t = TARGETS[6]!, me = p.me;
    s.seconds = 30;
    const eye = me.eyePos;
    for (let i = 0; i < 90; i++) {
      p.step();
      const dx = t[0] - eye.x, dy = t[1] - eye.y, dz = t[2] - eye.z;
      me.cmd.aimDir.set(dx, dy, dz).normalize();
      me.cmd.fireHeld = i > 40;
    }
    expect([s.hits, count(p, 'target')]).toEqual([1, 1]);
    expect(climbTime(s)).toBeCloseTo(s.seconds - TARGET_BONUS, 6);
  });

  it('starts over without an end when there is no clock', () => {
    const p = new Pilot(BROAD, { clock: false }).run(120), s = p.world.climb!;
    expect(p.world.match.phase).toBe('playing');
    expect(count(p, 'courseEnd')).toBe(1);
    expect([s.phase, s.checkpoint, s.hits]).toEqual(['ready', 0, 0]);
  });

  it('hands out medals by speed', () => {
    for (const id of MOVE_SPEED_IDS) {
      const { gold, silver, bronze } = MEDAL_TIMES[id];
      expect([gold, silver, bronze, bronze + 0.1].map((s) => medalOf(id, s))).toEqual(['gold', 'silver', 'bronze', null]);
    }
  });
});

describe('the match config', () => {
  it('ties the climb to its map and its map to the climb', () => {
    expect(validateMatchConfig({ mode: 'climb', mapId: 'foundry', variant: 'rockets' })).toMatchObject({ mapId: 'highline', variant: 'classic', clock: true });
    expect(validateMatchConfig({ mode: 'deathmatch', mapId: 'highline' }).mapId).toBe(DEFAULT_MATCH.mapId);
    expect(validateMatchConfig({ mode: 'survival', mapId: 'highline' }).mapId).toBe(DEFAULT_MATCH.mapId);
  });
});
