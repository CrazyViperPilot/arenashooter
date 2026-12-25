// Random power-ups: when and where they appear, what they do, and that they stay rare.
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ITEM_KINDS, PICKUPS } from '../../src/config/pickups';
import {
  POWER_CLEAR_RADIUS, POWER_DRAIN_CAP, POWER_FIRST, POWER_GAP, POWER_KINDS, POWER_STAY,
} from '../../src/config/powerups';
import { WEAPONS } from '../../src/config/weapons';
import type { PowerKind } from '../../src/core/types';
import { MAPS } from '../../src/maps/registry';
import type { PickupSpot } from '../../src/maps/MapDef';
import type { Actor } from '../../src/sim/Actor';
import { applyDamage, createDamageInfo, type DamageInfo } from '../../src/sim/damage';
import type { GameEvent } from '../../src/sim/events';
import { respawnActor } from '../../src/sim/spawns';
import type { World } from '../../src/sim/World';
import { makeWorld, place, run } from './testWorld';

const SPOTS: PickupSpot[] = [
  { kind: 'ammoPulse', pos: [20, 0, 0] }, { kind: 'ammoCells', pos: [-20, 0, 0] }, { kind: 'ammoSlugs', pos: [0, 0, 20] },
  { kind: 'health', pos: [0, 0, -20] }, { kind: 'weaponRail', pos: [20, 0, 20] },
];
const setup = (seed = 1, pickups = SPOTS) => makeWorld([], { seed }, { pickups });
function drain(w: World): GameEvent[] {
  const out: GameEvent[] = [];
  w.drainEvents(out);
  return out;
}
/** Steps until a power-up is in the arena and returns its index. */
function untilUp(w: World): number {
  for (let i = 0; i < 60 * 200 && w.powerup.slot < 0; i++) w.step();
  expect(w.powerup.slot).toBeGreaterThanOrEqual(0);
  return w.powerup.slot;
}
function withBot(cfg = {}) {
  const { world, player } = makeWorld([], cfg);
  const bot = world.addActor('bot', 'B', 0xff0000);
  respawnActor(world, bot);
  bot.spawnProtectUntil = player.spawnProtectUntil = 0;
  return { world, player, bot };
}
function empower(w: World, a: Actor, kind: PowerKind): void {
  a.power = kind;
  a.powerUntil = w.time + PICKUPS[kind].power!;
}
const hit = (attacker: number, amount: number, more: Partial<DamageInfo> = {}): DamageInfo => ({ ...createDamageInfo(), attacker, cause: 'pulse', amount, ...more });

describe('appearance', () => {
  it('first after 40-60 s, on an ammo spot, one at a time, never the same kind twice in a row', () => {
    const { world } = setup(5);
    const ups: { t: number; index: number; kind: string }[] = [];
    run(world, 60 * 60 * 20, () => {
      for (const e of drain(world)) if (e.type === 'pickupRespawn' && e.kind.startsWith('power')) ups.push({ t: world.time, index: e.index, kind: e.kind });
      expect(world.pickups.filter((p) => PICKUPS[p.kind].power !== undefined).length).toBeLessThanOrEqual(1);
    });
    expect(ups[0]!.t).toBeGreaterThanOrEqual(POWER_FIRST[0]);
    expect(ups[0]!.t).toBeLessThanOrEqual(POWER_FIRST[1] + 0.1);
    for (const u of ups) expect(SPOTS[u.index]!.kind).toMatch(/^ammo/);
    for (let i = 1; i < ups.length; i++) {
      expect(ups[i]!.kind).not.toBe(ups[i - 1]!.kind);
      const gap = ups[i]!.t - ups[i - 1]!.t - POWER_STAY; // nobody takes them here
      expect(gap).toBeGreaterThanOrEqual(POWER_GAP[0] - 0.1);
      expect(gap).toBeLessThanOrEqual(POWER_GAP[1] + 0.1);
    }
    expect(new Set(ups.map((u) => u.kind)).size).toBe(POWER_KINDS.length);
    expect(new Set(ups.map((u) => u.index)).size).toBe(3);
  });

  it('is the same for the same seed and different for another one', () => {
    const plan = (seed: number): string => {
      const { world } = setup(seed);
      run(world, 60 * 60 * 6);
      return JSON.stringify(drain(world).filter((e) => e.type === 'pickupRespawn'));
    };
    expect(plan(7)).toBe(plan(7));
    expect(plan(7)).not.toBe(plan(8));
  });

  it('does not appear beside somebody, and waits while every spot is occupied', () => {
    const { world, player } = setup(1, [SPOTS[0]!]);
    place(player, 20 - POWER_CLEAR_RADIUS + 1, 0, 0);
    run(world, 60 * 90);
    expect(world.powerup.slot).toBe(-1);
    place(player, 0, 0, 0);
    run(world, 61);
    expect(world.powerup.slot).toBe(0);
  });

  it('leaves the ammo spot exactly as it was when nobody comes', () => {
    const { world } = setup(1, [SPOTS[0]!]);
    untilUp(world);
    run(world, 60 * POWER_STAY + 1);
    expect(world.powerup.slot).toBe(-1);
    expect(world.pickups[0]).toMatchObject({ kind: 'ammoPulse', available: true });
  });

  it('taking it starts the effect; the spot returns as ammo with its normal timer', () => {
    const { world, player } = setup(1, [SPOTS[0]!]);
    untilUp(world);
    const kind = world.pickups[0]!.kind;
    drain(world);
    place(player, 20, 0, 0);
    run(world, 1);
    expect(drain(world).filter((e) => e.type === 'pickup')).toEqual([{ type: 'pickup', actor: 0, index: 0, kind }]);
    expect(player.power).toBe(kind);
    expect(world.pickups[0]).toMatchObject({ kind: 'ammoPulse', available: false });
    expect(world.pickups[0]!.respawnAt).toBeCloseTo(world.time + PICKUPS.ammoPulse.respawn, 5);
    run(world, 60 * PICKUPS[kind].power! + 1);
    expect(player.power).toBeNull();
    expect(drain(world)).toContainEqual({ type: 'powerupEnd', actor: 0, kind });
  });

  it('can be switched off', () => {
    const { world } = makeWorld([], { powerups: false }, { pickups: SPOTS });
    run(world, 60 * 180);
    expect(drain(world).filter((e) => e.type === 'pickupRespawn')).toEqual([]);
  });

  it('every arena has ammo spots to choose from and places no power-up itself', () => {
    for (const m of Object.values(MAPS)) for (const p of m.pickups) expect(ITEM_KINDS, m.id).toContain(p.kind);
    for (const m of Object.values(MAPS).filter((map) => map.course === undefined)) expect(m.pickups.filter((p) => PICKUPS[p.kind].ammo !== undefined).length, m.id).toBeGreaterThanOrEqual(4);
  });
});

describe('effects', () => {
  it('double damage: twice as much to others, not to oneself', () => {
    const { world, player, bot } = withBot();
    empower(world, player, 'powerDamage');
    expect(applyDamage(world, bot, hit(0, 20))).toBe(40);
    expect(applyDamage(world, player, hit(0, 20, { cause: 'rocket' }))).toBe(20 * WEAPONS.rocket.selfDamageScale);
    expect(applyDamage(world, player, hit(1, 20))).toBe(20);
  });

  it('invulnerable: no damage from anybody, but the push and the credit for a fall remain', () => {
    const { world, player, bot } = withBot();
    bot.armor = 50;
    empower(world, bot, 'powerShield');
    drain(world);
    expect(applyDamage(world, bot, hit(0, 500, { dir: new Vector3(1, 0, 0), knockback: 5 }))).toBe(0);
    expect(applyDamage(world, bot, hit(1, 500, { cause: 'rocket' }))).toBe(0);
    expect(bot).toMatchObject({ alive: true, health: 100, armor: 50 });
    expect(bot.vel.x).toBeCloseTo(5);
    expect(drain(world)).toEqual([]);
    bot.pos.y = -50;
    run(world, 1);
    expect(bot.alive).toBe(false);
    expect(player.frags).toBe(1);
  });

  it('life drain: half of the damage dealt comes back, up to the cap', () => {
    const { world, player, bot } = withBot();
    empower(world, player, 'powerDrain');
    player.health = 40;
    applyDamage(world, bot, hit(0, 30));
    expect(player.health).toBe(55);
    player.health = POWER_DRAIN_CAP - 5;
    applyDamage(world, bot, hit(0, 30));
    expect(player.health).toBe(POWER_DRAIN_CAP);
    player.health = 180; // from a mega health: never taken away
    applyDamage(world, bot, hit(0, 30));
    expect(player.health).toBe(180);
  });

  it('endless ammo: shots cost nothing until it ends', () => {
    const { world, player } = withBot();
    empower(world, player, 'powerAmmo');
    const { mag, reserve } = player.weapons.pulse;
    run(world, 120, () => { player.cmd.fireHeld = true; });
    expect(player.shotsFired).toBeGreaterThan(5);
    expect(player.weapons.pulse).toMatchObject({ mag, reserve });
    player.powerUntil = 0;
    run(world, 60, () => { player.cmd.fireHeld = true; });
    expect(player.weapons.pulse.mag).toBeLessThan(mag);
  });

  it('ends with death; a new one replaces the old one', () => {
    const { world, player, bot } = withBot();
    empower(world, bot, 'powerDamage');
    applyDamage(world, bot, hit(0, 500));
    expect(bot.alive).toBe(false);
    expect(bot.power).toBeNull();
    empower(world, player, 'powerShield');
    empower(world, player, 'powerDrain');
    expect(applyDamage(world, player, hit(1, 10))).toBe(10);
  });
});
