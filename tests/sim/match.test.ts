import { describe, expect, it } from 'vitest';
import { OVERTIME_MAX, SIM_HZ, VOID_CREDIT_WINDOW } from '../../src/config/constants';
import type { GameEvent } from '../../src/sim/events';
import { killActor, standings } from '../../src/sim/match';
import { makeWorld, run } from './testWorld';

function setup(cfg = {}) {
  const t = makeWorld([], { dummies: 0, ...cfg });
  const a = t.player;
  const b = t.world.addActor('bot', 'B', 0xff0000);
  const c = t.world.addActor('bot', 'C', 0x00ff00);
  b.alive = true; c.alive = true;
  return { ...t, a, b, c };
}
const types = (w: { events: GameEvent[] }, t: GameEvent['type']) => w.events.filter((e) => e.type === t);
const revive = (...xs: { alive: boolean; health: number }[]) => xs.forEach((x) => { x.alive = true; x.health = 100; });

describe('match phases', () => {
  it('countdown freezes, then plays with events 2,1,0', () => {
    const { world } = makeWorld([], { dummies: 0 });
    world.match.phase = 'countdown'; world.match.phaseStart = world.time;
    world.events.length = 0;
    run(world, SIM_HZ * 3 + 2);
    expect(types(world, 'countdown').map((e) => (e as { seconds: number }).seconds)).toEqual([2, 1, 0]);
    expect(world.match.phase).toBe('playing');
  });

  it('frag limit ends the match with winner and matchEnd event', () => {
    const { world, a, b } = setup({ fragLimit: 5, timeLimitMin: 0 });
    world.events.length = 0;
    for (let i = 0; i < 5; i++) { revive(b); killActor(world, b, a.id, 'pulse'); world.step(); }
    expect(world.match.phase).toBe('ended');
    expect(world.match.winner).toBe(a.id);
    expect(types(world, 'matchEnd')).toEqual([{ type: 'matchEnd', winner: a.id, draw: false }]);
    expect(types(world, 'fragsLeft').map((e) => (e as { frags: number }).frags)).toEqual([3, 2, 1]);
  });

  it('time limit ends with the unique leader; ties go to overtime, then sudden death', () => {
    const { world, a, b } = setup({ fragLimit: 0, timeLimitMin: 1 });
    world.events.length = 0;
    run(world, SIM_HZ * 60 + 2);
    expect(world.match.phase).toBe('overtime');
    expect(types(world, 'timeWarning').map((e) => (e as { secondsLeft: number }).secondsLeft)).toEqual([10]);
    revive(b); killActor(world, b, a.id, 'pulse'); world.step();
    expect(world.match.phase).toBe('ended');
    expect(world.match.winner).toBe(a.id);
  });

  it('time limit with a unique leader ends directly', () => {
    const { world, a, b } = setup({ fragLimit: 0, timeLimitMin: 1 });
    killActor(world, b, a.id, 'pulse');
    run(world, SIM_HZ * 60 + 2);
    expect(world.match.phase).toBe('ended');
    expect(world.match.winner).toBe(a.id);
  });

  it('overtime without a decisive frag ends in a draw after OVERTIME_MAX', () => {
    const { world } = setup({ fragLimit: 0, timeLimitMin: 1 });
    world.events.length = 0;
    run(world, SIM_HZ * (60 + OVERTIME_MAX) + 5);
    expect(world.match.phase).toBe('ended');
    expect(world.match.draw).toBe(true);
    expect(types(world, 'matchEnd')).toEqual([{ type: 'matchEnd', winner: -1, draw: true }]);
  });

  it('time warnings at 300/60/10 only for long enough limits', () => {
    const { world } = setup({ fragLimit: 0, timeLimitMin: 10 });
    world.events.length = 0;
    run(world, SIM_HZ * 600 - 5);
    expect(types(world, 'timeWarning').map((e) => (e as { secondsLeft: number }).secondsLeft)).toEqual([300, 60, 10]);
    const s = setup({ fragLimit: 0, timeLimitMin: 3 });
    s.world.events.length = 0;
    run(s.world, SIM_HZ * 175);
    expect(types(s.world, 'timeWarning').map((e) => (e as { secondsLeft: number }).secondsLeft)).toEqual([60, 10]);
  });

  it('frozen once ended: no further scoring', () => {
    const { world, a, b } = setup({ fragLimit: 1, timeLimitMin: 0 });
    killActor(world, b, a.id, 'pulse'); world.step();
    revive(b); killActor(world, b, a.id, 'pulse');
    expect(a.frags).toBe(1);
  });
});

describe('kill rules', () => {
  it('suicide costs a frag; world death too', () => {
    const { world, a, b } = setup();
    killActor(world, a, a.id, 'rocket');
    expect(a.frags).toBe(-1);
    killActor(world, b, -1, 'void');
    expect(b.frags).toBe(-1);
    const k = types(world, 'kill') as Extract<GameEvent, { type: 'kill' }>[];
    expect(k.map((e) => e.suicide)).toEqual([true, true]);
  });

  it('void death credits the last attacker inside the window only', () => {
    const { world, a, b, c } = setup();
    b.lastAttacker = a.id; b.lastAttackerTime = world.time - 1;
    killActor(world, b, -1, 'void');
    expect(a.frags).toBe(1); expect(b.frags).toBe(0);
    c.lastAttacker = a.id; c.lastAttackerTime = world.time - VOID_CREDIT_WINDOW - 1;
    killActor(world, c, -1, 'void');
    expect(a.frags).toBe(1); expect(c.frags).toBe(-1);
  });

  it('first blood once; multi-kill within window; spree at 5/10/15; death resets', () => {
    const { world, a, b, c } = setup({ fragLimit: 0, timeLimitMin: 20 });
    world.events.length = 0;
    revive(b); killActor(world, b, a.id, 'pulse');
    revive(c); killActor(world, c, a.id, 'pulse');
    expect(types(world, 'firstBlood')).toHaveLength(1);
    expect(types(world, 'multiKill')).toEqual([{ type: 'multiKill', actor: a.id, count: 2 }]);
    run(world, SIM_HZ * 4);
    revive(b); killActor(world, b, a.id, 'pulse'); // outside window: count restarts
    expect(a.multiKill).toBe(1);
    revive(c); killActor(world, c, a.id, 'pulse');
    revive(b); killActor(world, b, a.id, 'pulse');
    expect(types(world, 'spree')).toEqual([{ type: 'spree', actor: a.id, count: 5 }]);
    expect(types(world, 'firstBlood')).toHaveLength(1);
    killActor(world, a, b.id, 'pulse');
    expect(a.spree).toBe(0);
  });

  it('lead changes are emitted, not repeated', () => {
    const { world, a, b } = setup({ fragLimit: 0, timeLimitMin: 20 });
    world.events.length = 0;
    revive(b); killActor(world, b, a.id, 'pulse'); world.step();
    revive(b); killActor(world, b, a.id, 'pulse'); world.step();
    revive(a); killActor(world, a, b.id, 'pulse'); killActor(world, a, b.id, 'pulse'); world.step();
    expect(types(world, 'leadChange')).toEqual([
      { type: 'leadChange', leader: a.id, tied: false },
    ]);
    revive(a); killActor(world, a, b.id, 'pulse'); world.step();
    expect(types(world, 'leadChange').length).toBe(2); // 2:1 -> still a; then b? a=2,b=1 -> a=2,b=2 tie
    expect(world.match.tied).toBe(true);
  });

  it('standings sorts by frags desc, deaths asc, id asc', () => {
    const { world, a, b, c } = setup();
    a.frags = 2; b.frags = 2; b.deaths = 1; c.frags = 3;
    expect(standings(world).map((x) => x.id)).toEqual([c.id, a.id, b.id]);
  });
});
