import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { MAX_BOTS, SIM_HZ } from '../../src/config/constants';
import { validateMatchConfig, type MatchConfig } from '../../src/config/match';
import { DEFAULT_LIVES, LIVES_BACK_MAX, WAVE_PAUSE } from '../../src/config/survival';
import { WEAPONS } from '../../src/config/weapons';
import { MAPS } from '../../src/maps/registry';
import { applyDamage, createDamageInfo } from '../../src/sim/damage';
import type { GameEvent } from '../../src/sim/events';
import { killActor } from '../../src/sim/match';
import { spawnProjectile } from '../../src/sim/projectiles';
import { enemiesLeft, hostile, lastEnemy } from '../../src/sim/survival';
import { BOT_SPAWN_MIN, inView, pickBotSpawn } from '../../src/sim/waveSpawns';
import { World } from '../../src/sim/World';
import { ARENAS, navFor } from '../balance/harness';

function run(c: Partial<MatchConfig> = {}): { w: World; step: (seconds: number) => GameEvent[] } {
  const cfg = validateMatchConfig({ mapId: 'foundry', mode: 'survival', difficulty: 'medium', seed: 3, ...c });
  const w = new World(MAPS[cfg.mapId], navFor(cfg.mapId).col, cfg);
  w.addActor('player', 'YOU', 1);
  for (let i = 0; i < MAX_BOTS; i++) w.addActor('bot', `B${i}`, 2);
  w.start();
  const step = (seconds: number): GameEvent[] => {
    const out: GameEvent[] = [];
    for (let i = 0; i < Math.round(seconds * SIM_HZ); i++) {
      w.step();
      w.drainEvents(out);
    }
    return out;
  };
  return { w, step };
}
const alive = (w: World): number => w.actors.filter((a) => a.id > 0 && a.alive).length;
/** Shoots every living bot down until the wave is over. */
function clearWave(w: World, step: (s: number) => GameEvent[]): GameEvent[] {
  const ev: GameEvent[] = [];
  for (let i = 0; i < 600 && w.survival!.phase === 'fight'; i++) {
    for (const a of w.actors) if (a.id > 0 && a.alive) killActor(w, a, 0, 'pulse');
    ev.push(...step(0.25));
  }
  return ev;
}
function nextWave(w: World, step: (s: number) => GameEvent[]): void {
  for (let i = 0; i < 200 && w.survival!.phase === 'pause'; i++) step(0.1);
}
function die(w: World, step: (s: number) => GameEvent[]): GameEvent[] {
  killActor(w, w.actors[0]!, -1, 'world');
  return step(0.05);
}

describe('survival waves', () => {
  it('begins with two easy bots, one after the other, and no bot before that', () => {
    const { w, step } = run();
    expect(alive(w)).toBe(0);
    step(3.9);
    expect(alive(w)).toBe(0);
    const ev = step(1.5);
    expect(ev.filter((e) => e.type === 'waveStart')).toEqual([{ type: 'waveStart', wave: 1, kind: 'normal', count: 2 }]);
    const spawns = ev.filter((e) => e.type === 'spawn');
    expect(spawns).toHaveLength(2);
    for (const a of w.actors.filter((b) => b.id > 0 && b.alive)) expect(a.trait).toMatchObject({ level: 0, health: 100, kit: null });
  });

  it('nobody comes back within a wave; eight seconds after the last kill the next one starts', () => {
    const { w, step } = run();
    nextWave(w, step);
    step(1.5);
    killActor(w, w.actors.find((a) => a.id > 0 && a.alive)!, 0, 'pulse');
    const one = step(15);
    expect(one.some((e) => e.type === 'spawn')).toBe(false);
    expect(one.filter((e) => e.type === 'lastEnemy')).toHaveLength(1);
    expect(enemiesLeft(w.survival!)).toBe(1);
    expect(w.actors[lastEnemy(w)]!.alive).toBe(true);
    clearWave(w, step);
    expect(w.survival).toMatchObject({ phase: 'pause', wave: 1 });
    expect(w.survival!.nextAt - w.time).toBeGreaterThan(WAVE_PAUSE - 0.3);
    step(WAVE_PAUSE - 0.5);
    expect(w.survival!.phase).toBe('pause');
    step(0.6);
    expect(w.survival).toMatchObject({ phase: 'fight', wave: 2 });
  });

  it('never more than ten at once; larger waves move up', () => {
    const { w, step } = run({ difficulty: 'nightmare' });
    let most = 0, larger = false;
    for (let wave = 1; wave <= 13; wave++) {
      nextWave(w, step);
      const s = w.survival!;
      for (let i = 0; i < 400 && s.phase === 'fight'; i++) {
        step(0.2);
        most = Math.max(most, alive(w));
        expect(alive(w)).toBeLessThanOrEqual(s.def.together);
        if (s.waiting > 0 && alive(w) < s.def.together) continue; // let them arrive
        const a = w.actors.find((b) => b.id > 0 && b.alive);
        if (a !== undefined) killActor(w, a, 0, 'pulse');
      }
      if (s.def.count > MAX_BOTS) larger = true;
      expect(s).toMatchObject({ phase: 'pause', wave, down: s.def.count });
    }
    expect(most).toBe(MAX_BOTS);
    expect(larger).toBe(true);
  }, 30000);

  it('an ordinary pause fills the arena again, except for the two big items', () => {
    const { w, step } = run();
    nextWave(w, step);
    step(1);
    for (const p of w.pickups) { p.available = false; p.respawnAt = w.time + 500; }
    clearWave(w, step);
    step(0.2);
    for (const p of w.pickups) expect(p.available, p.kind).toBe(p.kind !== 'mega' && p.kind !== 'armorHeavy');
  });
});

describe('survival lives', () => {
  it('lasts exactly as many lives as chosen and has no clock and no frag limit', () => {
    const { w, step } = run({ lives: 3, fragLimit: 1, timeLimitMin: 1 });
    step(70);
    w.actors[0]!.frags = 50;
    step(1);
    expect(w.match.phase).toBe('playing');
    const lives: number[] = [];
    for (let i = 0; i < 3; i++) {
      for (const e of die(w, step)) if (e.type === 'lifeLost') lives.push(e.lives);
      if (i < 2) { step(5.2); expect(w.actors[0]!.alive).toBe(true); }
    }
    expect(lives).toEqual([2, 1, 0]);
    expect(w.match).toMatchObject({ phase: 'ended', winner: -1, draw: false });
    step(8);
    expect(w.actors[0]!.alive).toBe(false);
  });

  it('defaults follow the difficulty', () => {
    for (const d of ['easy', 'medium', 'hard', 'nightmare'] as const) expect(run({ difficulty: d }).w.survival!.lives).toBe(DEFAULT_LIVES[d]);
    expect(DEFAULT_LIVES).toMatchObject({ easy: 10, medium: 5, hard: 3 });
  });

  it('every fifth wave gives a lost life back, three times in a run and never more than at the start', () => {
    const { w, step } = run({ lives: 7 });
    const back: number[] = [], s = w.survival!;
    for (let wave = 1; wave <= 25; wave++) {
      nextWave(w, step);
      step(0.1);
      if (wave >= 6 && s.lives > 2) { die(w, step); step(5.2); }
      for (const e of clearWave(w, step)) if (e.type === 'waveClear' && e.lifeBack) back.push(e.wave);
    }
    expect(back).toEqual([10, 15, 20]); // nothing was lost before wave 5
    expect(s.livesBack).toBe(LIVES_BACK_MAX);
    expect(s.lives).toBeLessThanOrEqual(7);
  }, 30000);

  it('a wave waits for a player who is down', () => {
    const { w, step } = run();
    nextWave(w, step);
    step(1);
    clearWave(w, step);
    step(WAVE_PAUSE - 1);
    die(w, step);
    step(2);
    expect(w.survival!.phase).toBe('pause');
    step(4);
    expect(w.survival).toMatchObject({ phase: 'fight', wave: 2 });
  });
});

describe('one team', () => {
  it('bots do not hurt or push each other, not even with rockets; the player they do', () => {
    const { w, step } = run({ playerKnockbackScale: 1 });
    nextWave(w, step);
    step(2.5);
    const [a, b] = w.actors.filter((x) => x.id > 0 && x.alive) as [typeof w.actors[0], typeof w.actors[0]], me = w.actors[0]!;
    const info = { ...createDamageInfo(), attacker: a.id, cause: 'rail' as const, amount: 90, dir: new Vector3(1, 0, 0), knockback: 5 };
    const vx = b.vel.x;
    expect(applyDamage(w, b, info)).toBe(0);
    expect([b.health, b.vel.x, b.lastAttacker]).toEqual([100, vx, -1]);
    me.spawnProtectUntil = 0;
    expect(applyDamage(w, me, info)).toBeGreaterThan(0);
    expect(hostile(w, a.id, b.id)).toBe(false);
    expect(hostile(w, a.id, 0) && hostile(w, 0, b.id)).toBe(true);
    // a rocket that explodes right at a teammate
    b.pos.set(a.pos.x + 6, a.pos.y, a.pos.z);
    b.spawnProtectUntil = 0;
    const from = new Vector3(b.pos.x - 1.5, b.pos.y + 1, b.pos.z);
    spawnProjectile(w, a, WEAPONS.rocket, from, new Vector3(1, 0, 0));
    const ev = step(0.2);
    expect(ev.some((e) => e.type === 'projectileHit')).toBe(true);
    expect(ev.some((e) => e.type === 'damage' && e.victim === b.id)).toBe(false);
  });
});

describe('where bots appear', () => {
  it.each(ARENAS)('%s: not next to the player and not in view while there is another place', (map) => {
    const { w, step } = run({ mapId: map });
    step(0.1);
    const me = w.actors[0]!, spawns = w.map.spawns;
    let found = 0, tried = 0;
    for (const s of spawns) for (let k = 0; k < 8; k++) {
      me.pos.set(s.pos[0], s.pos[1], s.pos[2]);
      me.eyePos.set(s.pos[0], s.pos[1] + 1.6, s.pos[2]);
      me.rigYaw = (k * Math.PI) / 4;
      tried++;
      const at = pickBotSpawn(w, me, w.rng, false);
      if (at === null) continue;
      found++;
      expect(Math.hypot(at.pos[0] - me.pos.x, (at.pos[1] - me.pos.y) * 1.5, at.pos[2] - me.pos.z)).toBeGreaterThanOrEqual(BOT_SPAWN_MIN);
      expect(inView(w, me, at.pos)).toBe(false);
    }
    expect(found / tried).toBeGreaterThan(0.9);
    expect(pickBotSpawn(w, me, w.rng, true)).not.toBeNull();
  });
});

describe('survival config', () => {
  it('unknown modes are a deathmatch, unfit variants the classic one, old configs stay what they were', () => {
    expect(validateMatchConfig({})).toMatchObject({ mode: 'deathmatch', lives: 0, variant: 'classic' });
    expect(validateMatchConfig({ mode: 'duel' as never }).mode).toBe('deathmatch');
    for (const v of ['oneHit', 'rockets'] as const) {
      expect(validateMatchConfig({ mode: 'survival', variant: v }).variant).toBe('classic');
      expect(validateMatchConfig({ variant: v }).variant).toBe(v);
    }
    expect(validateMatchConfig({ mode: 'survival', variant: 'lowGravity', lives: 99 })).toMatchObject({ variant: 'lowGravity', lives: 20 });
  });

  it('a deathmatch has no survival state', () => {
    expect(run({ mode: 'deathmatch' }).w.survival).toBeNull();
  });
});
