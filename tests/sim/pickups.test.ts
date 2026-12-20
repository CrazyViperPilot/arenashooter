import { describe, expect, it } from 'vitest';
import { PICKUPS, PICKUP_FLOAT_HEIGHT } from '../../src/config/pickups';
import { WEAPONS } from '../../src/config/weapons';
import type { PickupKind } from '../../src/core/types';
import type { GameEvent } from '../../src/sim/events';
import { applyDamage, createDamageInfo } from '../../src/sim/damage';
import { respawnActor } from '../../src/sim/spawns';
import { totalAmmo } from '../../src/sim/weapons';
import { makeWorld, place, run } from './testWorld';

function setup(kind: PickupKind, at: [number, number, number] = [10, 0, 0]) {
  const t = makeWorld([], {}, { pickups: [{ kind, pos: at }] });
  place(t.player, 0, 0, 0);
  t.player.spawnProtectUntil = 0;
  return t;
}
function events(world: { drainEvents(o: GameEvent[]): void }): GameEvent[] {
  const out: GameEvent[] = [];
  world.drainEvents(out);
  return out;
}
function touch(t: ReturnType<typeof setup>, x = 10): void {
  place(t.player, x, 0, 0);
}

describe('pickup table', () => {
  it('matches §4.9 (+ M3 review weapon respawn)', () => {
    expect(PICKUPS.mega.initialDelay).toBe(20);
    expect(PICKUPS.armorHeavy.initialDelay).toBe(20);
    expect(PICKUPS.health.respawn).toBe(20);
    expect(PICKUPS.weaponRail.respawn).toBe(5); // M3 review: 12 → 5 (Q3-style weapon respawn)
    expect(PICKUPS.ammoSlugs.ammo).toBe('rail');
  });
});

describe('updatePickups', () => {
  it('places the item centre above the floor spot', () => {
    const t = setup('health');
    expect(t.world.pickups[0]!.pos.y).toBeCloseTo(PICKUP_FLOAT_HEIGHT);
  });

  it('health: only when hp < 100, +25 capped, emits pickup, respawns after 20 s', () => {
    const t = setup('health');
    touch(t);
    run(t.world, 2);
    expect(t.world.pickups[0]!.available).toBe(true); // hp 100: not taken
    t.player.health = 90;
    run(t.world, 2);
    expect(t.player.health).toBe(100);
    expect(t.world.pickups[0]!.available).toBe(false);
    const ev = events(t.world);
    expect(ev.filter((e) => e.type === 'pickup')).toEqual([{ type: 'pickup', actor: 0, index: 0, kind: 'health' }]);
    run(t.world, 60 * 19);
    expect(t.world.pickups[0]!.available).toBe(false);
    run(t.world, 60 * 1 + 2);
    expect(t.world.pickups[0]!.available).toBe(true);
    expect(events(t.world).some((e) => e.type === 'pickupRespawn' && e.kind === 'health')).toBe(true);
  });

  it('health +25 from 50', () => {
    const t = setup('health');
    t.player.health = 50;
    touch(t);
    run(t.world, 2);
    expect(t.player.health).toBe(75);
  });

  it('mega: initial delay 20 s, then +100 capped at 200', () => {
    const t = setup('mega');
    const p = t.world.pickups[0]!;
    expect(p.available).toBe(false);
    touch(t);
    run(t.world, 60 * 19);
    expect(p.available).toBe(false);
    expect(t.player.health).toBeLessThanOrEqual(100);
    run(t.world, 60 * 1 + 5);
    expect(p.available).toBe(false); // taken
    expect(t.player.health).toBeGreaterThan(190);
    expect(t.player.health).toBeLessThanOrEqual(200);
    expect(p.respawnAt).toBeGreaterThan(64); // 20 + 45 s (T5.2: mega respawn 60 → 45)
  });

  it('armor: shard / light / heavy amounts and 200 cap', () => {
    for (const [kind, amount] of [['armorShard', 5], ['armorLight', 50]] as const) {
      const t = setup(kind);
      touch(t);
      run(t.world, 2);
      expect(t.player.armor).toBe(amount);
    }
    const t = setup('armorLight');
    t.player.armor = 190;
    touch(t);
    run(t.world, 2);
    expect(t.player.armor).toBeGreaterThan(199);
    expect(t.player.armor).toBeLessThanOrEqual(200);
    const full = setup('armorShard');
    full.player.armor = 200;
    touch(full);
    run(full.world, 1); // one tick: decay (199.98) would make it takeable on the next
    expect(full.world.pickups[0]!.available).toBe(true);
  });

  it('weapon pickup grants weapon + ammo; refused only when owned and full', () => {
    const t = setup('weaponRocket');
    touch(t);
    run(t.world, 2);
    expect(t.player.weapons.rocket.owned).toBe(true);
    expect(totalAmmo(t.player, 'rocket')).toBe(WEAPONS.rocket.pickupWeaponAmmo);
    const full = setup('weaponRocket');
    full.player.weapons.rocket.owned = true;
    full.player.weapons.rocket.reserve = WEAPONS.rocket.maxAmmo;
    touch(full);
    run(full.world, 2);
    expect(full.world.pickups[0]!.available).toBe(true);
  });

  it('ammo is stored without the weapon and capped by maxAmmo', () => {
    const t = setup('ammoSlugs');
    touch(t);
    run(t.world, 2);
    expect(t.player.weapons.rail.owned).toBe(false);
    expect(t.player.weapons.rail.reserve).toBe(WEAPONS.rail.pickupAmmo);
    const full = setup('ammoCells');
    full.player.weapons.plasma.reserve = WEAPONS.plasma.maxAmmo;
    touch(full);
    run(full.world, 2);
    expect(full.world.pickups[0]!.available).toBe(true);
  });

  it('touch uses distance to the capsule segment (radius 0.8)', () => {
    const t = setup('ammoPulse', [10, 0, 0]);
    t.player.weapons.pulse.reserve = 0;
    place(t.player, 10.9, 0, 0);
    run(t.world, 2);
    expect(t.world.pickups[0]!.available).toBe(true);
    place(t.player, 10.5, 0, 0);
    run(t.world, 2);
    expect(t.world.pickups[0]!.available).toBe(false);
  });

  it('dead actors do not pick up; bots auto-switch to a better weapon', () => {
    const t = setup('weaponRail');
    t.player.alive = false;
    touch(t);
    run(t.world, 2);
    expect(t.world.pickups[0]!.available).toBe(true);
    const bot = t.world.addActor('bot', 'B', 0xff0000);
    respawnActor(t.world, bot);
    place(bot, 10, 0, 0);
    t.world.step();
    expect(bot.weapons.rail.owned).toBe(true);
    expect(bot.pendingWeapon === 'rail' || bot.weapon === 'rail').toBe(true);
  });
});

describe('status', () => {
  it('overcap health and armor decay toward 100 at 1/s', () => {
    const { world, player } = makeWorld();
    player.health = 150;
    player.armor = 120;
    run(world, 60 * 10);
    expect(player.health).toBeCloseTo(140, 0);
    expect(player.armor).toBeCloseTo(110, 0);
    run(world, 60 * 60);
    expect(player.health).toBe(100);
    expect(player.armor).toBe(100);
  });

  it('armor below 100 does not decay', () => {
    const { world, player } = makeWorld();
    player.armor = 60;
    run(world, 120);
    expect(player.armor).toBe(60);
  });

  it('spawn protection blocks foreign damage but not world / self', () => {
    const { world, player } = makeWorld();
    const bot = world.addActor('bot', 'B', 0xff0000);
    respawnActor(world, bot);
    const info = { ...createDamageInfo(), attacker: 0, cause: 'pulse' as const, amount: 30 };
    expect(applyDamage(world, bot, info)).toBe(0);
    run(world, 61);
    expect(applyDamage(world, bot, info)).toBe(30);
    expect(player.alive).toBe(true);
  });

  it('void kill is credited to the last attacker within the window, else a suicide', () => {
    const { world, player } = makeWorld();
    const bot = world.addActor('bot', 'B', 0xff0000);
    respawnActor(world, bot);
    run(world, 61);
    applyDamage(world, bot, { ...createDamageInfo(), attacker: 0, cause: 'pulse', amount: 10 });
    bot.pos.y = -50;
    run(world, 2);
    expect(bot.alive).toBe(false);
    expect(player.frags).toBe(1);

    respawnActor(world, bot);
    bot.lastAttacker = 0;
    bot.lastAttackerTime = world.time - 10;
    bot.pos.y = -50;
    run(world, 2);
    expect(player.frags).toBe(1);
    expect(bot.suicides).toBe(1);
  });
});
