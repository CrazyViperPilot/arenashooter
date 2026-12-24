import { describe, expect, it } from 'vitest';
import { GRAVITY, MAX_HEALTH } from '../../src/config/constants';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { PICKUPS } from '../../src/config/pickups';
import { POWER_STAY } from '../../src/config/powerups';
import { VARIANT_IDS, type VariantId } from '../../src/config/variants';
import { WEAPONS } from '../../src/config/weapons';
import { MAPS, MENU_MAPS } from '../../src/maps/registry';
import { applyDamage, createDamageInfo } from '../../src/sim/damage';
import { World } from '../../src/sim/World';
import { navFor } from '../balance/harness';
import { makeWorld, place, run } from './testWorld';

const PICKUP_MAP = { pickups: [
  { kind: 'health', pos: [10, 0, 0] }, { kind: 'armorHeavy', pos: [12, 0, 0] }, { kind: 'weaponRail', pos: [14, 0, 0] }, { kind: 'ammoRockets', pos: [16, 0, 0] },
] } as Parameters<typeof makeWorld>[2];
const hit = (world: World, cause: 'rail' | 'pulse', attacker = 0, victim = 1): void => {
  applyDamage(world, world.actors[victim]!, { ...createDamageInfo(), attacker, cause, amount: 5 });
};

describe('match variants', () => {
  it('the classic one is the default, and an unknown one falls back to it', () => {
    expect(DEFAULT_MATCH.variant).toBe('classic');
    expect(validateMatchConfig({ variant: 'nonsense' as VariantId }).variant).toBe('classic');
    const { world, player } = makeWorld();
    expect(world.gravity).toBe(GRAVITY);
    expect(player.weapon).toBe('pulse');
  });

  it('one hit: railgun only, any hit kills through full armor, nothing lies around', () => {
    const { world, player } = makeWorld([], { variant: 'oneHit', dummies: 1 }, PICKUP_MAP);
    const victim = world.actors[1]!;
    expect(Object.entries(player.weapons).filter(([, w]) => w.owned).map(([id]) => id)).toEqual(['rail']);
    expect(player.weapon).toBe('rail');
    run(world, 60 * 200);
    expect(world.pickups.some((p) => p.available)).toBe(false);
    victim.health = 200;
    victim.armor = 200;
    hit(world, 'rail');
    expect(victim.alive).toBe(false);
    expect(player.frags).toBe(1);
  });

  it('one hit: spawn protection still counts', () => {
    const { world } = makeWorld([], { variant: 'oneHit', dummies: 1 });
    const victim = world.actors[1]!;
    victim.spawnProtectUntil = world.time + 1;
    hit(world, 'rail');
    expect(victim.alive).toBe(true);
  });

  it('outside of it a rail hit stays a rail hit', () => {
    const { world } = makeWorld([], { dummies: 1 });
    world.actors[1]!.spawnProtectUntil = 0;
    hit(world, 'rail');
    expect(world.actors[1]!.health).toBeGreaterThan(MAX_HEALTH - 6);
  });

  it('rockets: never run out, health and armor lie there, weapons and ammo do not', () => {
    const { world, player } = makeWorld([], { variant: 'rockets' }, PICKUP_MAP);
    place(player, 0, 0, 0);
    player.god = true;
    let shots = 0;
    run(world, 60 * 60, () => {
      player.cmd.fireHeld = true;
      shots += world.events.filter((e) => e.type === 'fire').length;
      world.events.length = 0;
    });
    expect(shots).toBeGreaterThan(WEAPONS.rocket.maxAmmo * 2);
    expect(player.weapon).toBe('rocket');
    const there = world.pickups.filter((p) => p.available).map((p) => p.kind);
    expect(there).toContain('health');
    expect(there.filter((k) => PICKUPS[k].weapon !== undefined || PICKUPS[k].ammo !== undefined)).toEqual([]);
  });

  it('rockets: a power-up on an ammo spot leaves the spot empty again, and never is endless ammo', () => {
    const { world, player } = makeWorld([], { variant: 'rockets' }, PICKUP_MAP);
    const spot = world.pickups[3]!;
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      place(player, 0, 0, 0);
      world.powerup.changeAt = world.time;
      run(world, 2);
      expect(world.powerup.slot).toBe(3);
      seen.add(spot.kind);
      place(player, 16, 0, 0);
      run(world, 3);
      expect(world.powerup.slot).toBe(-1);
      expect([spot.kind, spot.available, spot.respawnAt]).toEqual(['ammoRockets', false, Infinity]);
    }
    expect([...seen].sort()).toEqual(['powerDamage', 'powerDrain', 'powerShield']);
  });

  it('moon jump: twice as high, the pads throw along the same curve', () => {
    const apex = (variant: VariantId): number => {
      const { world, player } = makeWorld([], { variant });
      place(player, 0, 0, 0);
      let top = 0;
      run(world, 120, (i) => {
        if (i === 30) player.cmd.jumpPressed = true;
        top = Math.max(top, player.pos.y);
      });
      return top;
    };
    expect(apex('lowGravity') / apex('classic')).toBeCloseTo(2, 1);
    for (const mapId of MENU_MAPS) {
      const { col } = navFor(mapId);
      const pads = (variant: VariantId): World['pads'] => new World(MAPS[mapId], col, validateMatchConfig({ mapId, variant })).pads;
      const a = pads('classic'), b = pads('lowGravity');
      a.forEach((p, i) => expect(b[i]!.launch.y ** 2 * 2).toBeCloseTo(p.launch.y ** 2, 6)); // same apex under half the gravity
    }
  });

  it('power rush: a power-up nearly all the time, but still only one', () => {
    const { world } = makeWorld([], { variant: 'powerRush' }, PICKUP_MAP);
    let there = 0;
    const ticks = 60 * 180;
    run(world, ticks, () => {
      const n = world.pickups.filter((p) => p.available && PICKUPS[p.kind].power !== undefined).length;
      expect(n).toBeLessThanOrEqual(1);
      there += n;
    });
    expect(there / ticks).toBeGreaterThan(0.7);
    expect(POWER_STAY).toBeGreaterThan(0);
  });

  it('every variant is deterministic', () => {
    for (const variant of VARIANT_IDS) {
      const end = (): number[] => {
        const { world, player } = makeWorld([], { variant, seed: 5 }, PICKUP_MAP);
        run(world, 600, (i) => { player.cmd.moveForward = 1; player.cmd.fireHeld = i % 7 < 4; });
        return [...player.pos.toArray(), world.rng.float(), world.powerup.changeAt];
      };
      expect(end(), variant).toEqual(end());
    }
  });
});
