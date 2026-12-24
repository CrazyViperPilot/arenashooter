import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { SPAWN_PROTECTION } from '../../src/config/constants';
import type { Actor } from '../../src/sim/Actor';
import { applyDamage, createDamageInfo, type DamageInfo } from '../../src/sim/damage';
import type { GameEvent } from '../../src/sim/events';
import { respawnActor } from '../../src/sim/spawns';
import type { World } from '../../src/sim/World';
import { makeWorld, place } from './testWorld';

function addBot(world: World, x: number, z: number): Actor {
  const b = world.addActor('bot', `B${world.actors.length}`, 0xff0000);
  respawnActor(world, b);
  b.spawnProtectUntil = 0;
  b.pos.set(x, 0, z);
  b.prevPos.copy(b.pos);
  return b;
}

function info(p: Partial<DamageInfo> & { amount: number }): DamageInfo {
  return { ...createDamageInfo(), ...p };
}

function events(world: World): GameEvent[] {
  const out: GameEvent[] = [];
  world.drainEvents(out);
  return out;
}

function setup(cfg: Parameters<typeof makeWorld>[1] = {}) {
  const { world, player } = makeWorld([], cfg);
  place(player, 20, 0, 20);
  player.spawnProtectUntil = 0;
  const a = addBot(world, 0, 0);
  const b = addBot(world, 5, 0);
  events(world);
  return { world, player, a, b };
}

describe('applyDamage: armor', () => {
  it('without armor all damage hits health', () => {
    const { world, a, b } = setup();
    expect(applyDamage(world, b, info({ attacker: a.id, cause: 'pulse', amount: 8 }))).toBe(8);
    expect(b.health).toBe(92);
  });

  it('armor absorbs ceil(amount * 0.66), capped by the armor left', () => {
    const { world, a, b } = setup();
    b.armor = 50;
    applyDamage(world, b, info({ attacker: a.id, cause: 'rocket', amount: 40 })); // ceil(26.4) = 27
    expect(b.armor).toBe(23);
    expect(b.health).toBe(87);
    b.armor = 10;
    b.health = 100;
    const dealt = applyDamage(world, b, info({ attacker: a.id, cause: 'rocket', amount: 100 })); // takes 10 only
    expect(b.armor).toBe(0);
    expect(b.health).toBe(10);
    expect(dealt).toBe(90);
  });

  it('a graze below 1 damage takes armor and does not heal', () => {
    const { world, a, b } = setup();
    b.armor = 100;
    applyDamage(world, b, info({ attacker: a.id, cause: 'rocket', amount: 0.3 }));
    expect([b.health, b.armor]).toEqual([100, 99]);
  });

  it('rounds the absorbed part up (8 dmg: 6 armor, 2 health)', () => {
    const { world, a, b } = setup();
    b.armor = 100;
    applyDamage(world, b, info({ attacker: a.id, cause: 'pulse', amount: 8 }));
    expect(b.armor).toBe(94);
    expect(b.health).toBe(98);
  });
});

describe('applyDamage: self damage', () => {
  it('scales amount by the weapon selfDamageScale but not the knockback', () => {
    const { world, a } = setup();
    const dir = new Vector3(1, 0, 0);
    const dealt = applyDamage(world, a, info({ attacker: a.id, cause: 'rocket', amount: 80, dir, knockback: 8 }));
    expect(dealt).toBe(40);
    expect(a.health).toBe(60);
    expect(a.vel.x).toBeCloseTo(8, 9);
  });

  it('is allowed during spawn protection and is not counted as a hit or last attacker', () => {
    const { world, a } = setup();
    a.spawnProtectUntil = world.time + 1;
    expect(applyDamage(world, a, info({ attacker: a.id, cause: 'rocket', amount: 40 }))).toBe(20);
    expect(a.shotsHit).toBe(0);
    expect(a.damageDealt).toBe(0);
    expect(a.lastAttacker).toBe(-1);
  });

  it('does not scale world / void damage', () => {
    const { world, a } = setup();
    expect(applyDamage(world, a, info({ attacker: -1, cause: 'world', amount: 30 }))).toBe(30);
  });
});

describe('applyDamage: knockback', () => {
  it('adds dir * knockback to vel and sets takeoffSpeed = |vel.xz|', () => {
    const { world, a, b } = setup();
    b.vel.set(1, 0, 0);
    const dir = new Vector3(0.6, 0.8, 0).normalize();
    applyDamage(world, b, info({ attacker: a.id, cause: 'rocket', amount: 10, dir, knockback: 10 }));
    expect(b.vel.x).toBeCloseTo(1 + 6, 9);
    expect(b.vel.y).toBeCloseTo(8, 9);
    expect(b.takeoffSpeed).toBeCloseTo(7, 9);
  });

  it('purely vertical knockback gives takeoffSpeed 0', () => {
    const { world, a, b } = setup();
    applyDamage(world, b, info({ attacker: a.id, cause: 'rocket', amount: 10, dir: new Vector3(0, 1, 0), knockback: 10 }));
    expect(b.vel.y).toBeCloseTo(10, 9);
    expect(b.takeoffSpeed).toBe(0);
  });

  it('the player receives config.playerKnockbackScale of it, bots always full', () => {
    for (const scale of [1, 0.5, 0]) {
      const { world, player, a } = setup({ playerKnockbackScale: scale });
      applyDamage(world, player, info({ attacker: a.id, cause: 'rocket', amount: 10, dir: new Vector3(1, 0, 0), knockback: 10 }));
      expect(player.vel.x).toBeCloseTo(10 * scale, 9);
      expect(player.takeoffSpeed).toBeCloseTo(10 * scale, 9);
    }
    const { world, a, b } = setup({ playerKnockbackScale: 0 });
    applyDamage(world, b, info({ attacker: a.id, cause: 'rocket', amount: 10, dir: new Vector3(1, 0, 0), knockback: 10 }));
    expect(b.vel.x).toBeCloseTo(10, 9);
  });

  it('null dir gives no knockback', () => {
    const { world, a, b } = setup();
    applyDamage(world, b, info({ attacker: a.id, cause: 'pulse', amount: 8, knockback: 5 }));
    expect(b.vel.lengthSq()).toBe(0);
  });
});

describe('applyDamage: protection and god', () => {
  it('spawn protection ignores damage from others (no event, no knockback) until it expires', () => {
    const { world, a, b } = setup();
    b.spawnProtectUntil = world.time + SPAWN_PROTECTION;
    const dir = new Vector3(1, 0, 0);
    expect(applyDamage(world, b, info({ attacker: a.id, cause: 'pulse', amount: 50, dir, knockback: 5 }))).toBe(0);
    expect(b.health).toBe(100);
    expect(b.vel.x).toBe(0);
    expect(events(world)).toEqual([]);
    b.spawnProtectUntil = world.time; // expired: time >= until
    expect(applyDamage(world, b, info({ attacker: a.id, cause: 'pulse', amount: 50 }))).toBe(50);
  });

  it('world damage ignores spawn protection', () => {
    const { world, b } = setup();
    b.spawnProtectUntil = world.time + 1;
    expect(applyDamage(world, b, info({ attacker: -1, cause: 'world', amount: 10 }))).toBe(10);
  });

  it('god mode ignores everything, dead victims are ignored', () => {
    const { world, a, b } = setup();
    b.god = true;
    expect(applyDamage(world, b, info({ attacker: a.id, cause: 'rail', amount: 500, dir: new Vector3(1, 0, 0), knockback: 9 }))).toBe(0);
    expect(b.health).toBe(100);
    expect(b.vel.x).toBe(0);
    b.god = false;
    b.alive = false;
    expect(applyDamage(world, b, info({ attacker: a.id, cause: 'rail', amount: 5 }))).toBe(0);
    expect(events(world)).toEqual([]);
  });
});

describe('applyDamage: events, stats and kills', () => {
  it('emits damage with post-damage health/armor and records stats', () => {
    const { world, a, b } = setup();
    b.armor = 20;
    const point = new Vector3(1, 1, 1);
    applyDamage(world, b, info({ attacker: a.id, cause: 'pulse', amount: 8, point, dir: new Vector3(0, 0, -1) }));
    expect(events(world)).toEqual([
      { type: 'damage', victim: b.id, attacker: a.id, cause: 'pulse', amount: 8, health: 98, armor: 14, dir: [0, 0, -1], point: [1, 1, 1] },
    ]);
    expect(a.shotsHit).toBe(1);
    expect(a.damageDealt).toBe(8); // 6 armor + 2 health
    expect(b.lastAttacker).toBe(a.id);
    expect(b.lastAttackerTime).toBe(world.time);
  });

  it('a lethal hit emits damage then kill, credits the killer and clamps the dealt health', () => {
    const { world, a, b } = setup();
    b.health = 20;
    const dealt = applyDamage(world, b, info({ attacker: a.id, cause: 'rail', amount: 100 }));
    expect(dealt).toBe(20);
    expect(b.health).toBe(0);
    expect(b.alive).toBe(false);
    expect(a.frags).toBe(1);
    expect(a.damageDealt).toBe(20);
    const ev = events(world);
    expect(ev.map((e) => e.type)).toEqual(['damage', 'kill', 'firstBlood']);
    expect(ev[1]).toMatchObject({ victim: b.id, killer: a.id, cause: 'rail', suicide: false });
  });

  it('a lethal self hit is a suicide', () => {
    const { world, a } = setup();
    a.health = 10;
    applyDamage(world, a, info({ attacker: a.id, cause: 'rocket', amount: 100 }));
    expect(a.alive).toBe(false);
    expect(a.suicides).toBe(1);
    expect(a.frags).toBe(-1);
  });

  it('void damage credits a recent attacker through killActor', () => {
    const { world, a, b } = setup();
    applyDamage(world, b, info({ attacker: a.id, cause: 'pulse', amount: 8 }));
    applyDamage(world, b, info({ attacker: -1, cause: 'void', amount: 1000 }));
    expect(b.alive).toBe(false);
    expect(a.frags).toBe(1);
  });
});
