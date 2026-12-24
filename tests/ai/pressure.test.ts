import { describe, expect, it } from 'vitest';
import { PressureGate, TURN_TIME } from '../../src/ai/pressure';
import { ARENAS } from '../balance/harness';
import { survivalWorld } from '../survival/runs';
import type { GameEvent } from '../../src/sim/events';

describe('turns to shoot', () => {
  it('gives out no more than the limit, the near ones first, and passes them on', () => {
    const g = new PressureGate(), had = new Set<number>();
    let now = 0;
    for (; now < TURN_TIME * 6; now += 1 / 60) {
      for (let i = 1; i <= 6; i++) g.report(i, true, i * 3, now);
      g.update(7, 2, now);
      expect(g.holders).toBe(2);
      if (now === 0) expect([1, 2, 3, 4, 5, 6].filter((i) => g.has(i))).toEqual([1, 2]);
      for (let i = 1; i <= 6; i++) if (g.has(i)) had.add(i);
    }
    expect(had.size).toBe(6);
  });

  it('a bot that lost sight of the player gives its turn away; alone it keeps it', () => {
    const g = new PressureGate();
    g.report(1, true, 5, 0);
    g.update(3, 1, 0);
    for (let t = 0; t < 10; t += 0.1) { g.report(1, true, 5, t); g.update(3, 1, t); expect(g.has(1)).toBe(true); }
    // Another one wants to shoot: the turn is long over and is passed on at once.
    g.report(2, true, 9, 10);
    g.update(3, 1, 10);
    expect([g.has(1), g.has(2)]).toEqual([false, true]);
    // Bot 2 steps behind a pillar: for a moment the turn stays with it, then bot 1 gets it.
    g.report(1, true, 5, 10.5);
    g.report(2, false, 9, 10.5);
    g.update(3, 1, 10.5);
    expect([g.has(1), g.has(2)]).toEqual([false, true]);
    g.report(1, true, 5, 11);
    g.update(3, 1, 11);
    expect([g.has(1), g.has(2)]).toEqual([true, false]);
  });
});

describe('ten bots against one', () => {
  it.each(ARENAS)('%s: they hunt only the player, shoot in turns and never hit each other', (map) => {
    const { world, bots } = survivalWorld(map, 'hard', 5, { lives: 20 }), ev: GameEvent[] = [];
    const s = world.survival!;
    s.wave = 8; // the next one is wave 9
    let shooting = 0, fights = 0;
    for (let t = 0; t < 60 * 60; t++) {
      bots.update();
      expect(bots.pressure!.holders).toBeLessThanOrEqual(s.def.shooters);
      for (const b of bots.brains) if (b.actor.id > 0 && b.actor.cmd.fireHeld) { shooting++; expect(bots.pressure!.has(b.actor.id)).toBe(true); }
      for (const b of bots.brains) if (b.actor.id > 0) expect(b.target === -1 || b.target === 0).toBe(true);
      world.step();
      ev.length = 0;
      world.drainEvents(ev);
      bots.onEvents(ev);
      for (const e of ev) if (e.type === 'damage' && e.attacker > 0 && e.attacker !== e.victim) { fights++; expect(e.victim).toBe(0); }
    }
    expect(shooting).toBeGreaterThan(100);
    expect(fights).toBeGreaterThan(3);
  }, 30000);
});
