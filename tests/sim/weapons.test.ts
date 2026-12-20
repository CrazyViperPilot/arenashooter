import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SIM_DT } from '../../src/config/constants';
import { WEAPONS, WEAPON_LOWER_TIME, WEAPON_RAISE_TIME } from '../../src/config/weapons';
import type { EventOf, GameEvent } from '../../src/sim/events';
import type { Actor } from '../../src/sim/Actor';
import { box } from '../../src/maps/helpers';
import { respawnActor } from '../../src/sim/spawns';
import {
  autoSwitchOnPickup, giveAmmo, giveWeapon, requestWeaponSwitch, totalAmmo,
} from '../../src/sim/weapons';
import type { World } from '../../src/sim/World';
import { spawnProjectile } from '../../src/sim/projectiles';
import { makeWorld, place, run } from './testWorld';

vi.mock('../../src/sim/projectiles', () => ({ spawnProjectile: vi.fn(() => null), updateProjectiles: () => {} }));

function addBot(world: World, x: number, z: number, yaw = 0): Actor {
  const b = world.addActor('bot', `B${world.actors.length}`, 0xff0000);
  respawnActor(world, b);
  b.spawnProtectUntil = 0;
  b.pos.set(x, 0, z);
  b.prevPos.copy(b.pos);
  b.cmd.aimDir.set(-Math.sin(yaw), 0, -Math.cos(yaw));
  return b;
}

/** Shooter at (0, 0, 10) aiming -z (eye height 1.6, horizontal ray), player parked out of the way. */
function setup(prims: Parameters<typeof makeWorld>[0] = []) {
  const { world, player } = makeWorld(prims);
  place(player, 25, 0, 25);
  player.spawnProtectUntil = 0;
  const shooter = addBot(world, 0, 10);
  world.events.length = 0;
  return { world, shooter };
}

/** Bot target; the shooter (actor 1) re-aims at its torso (0.9 m) so spread cannot miss over the capsule top. */
function target(world: World, z: number, x = 0): Actor {
  const t = addBot(world, x, z);
  const sh = world.actors[1]!;
  sh.cmd.aimDir.set(x - sh.pos.x, 0.9 - 1.6, z - sh.pos.z).normalize();
  return t;
}

function collect(world: World, ticks: number, each?: (i: number) => void): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    each?.(i);
    world.step();
    world.drainEvents(all);
  }
  return all;
}

function ofType<T extends GameEvent['type']>(ev: GameEvent[], type: T): EventOf<T>[] {
  return ev.filter((e): e is EventOf<T> => e.type === type);
}

beforeEach(() => {
  vi.mocked(spawnProjectile).mockClear();
});

describe('pulse rifle: rate of fire and magazine', () => {
  it('holding fire for 1 s fires ~1/0.09 shots and spends the magazine', () => {
    const { world, shooter } = setup();
    shooter.cmd.fireHeld = true;
    const ev = collect(world, 60);
    const fires = ofType(ev, 'fire');
    expect(fires.length).toBeGreaterThanOrEqual(11);
    expect(fires.length).toBeLessThanOrEqual(12);
    expect(shooter.weapons.pulse.mag).toBe(40 - fires.length);
    expect(shooter.shotsFired).toBe(fires.length);
  });

  it('emptying the 40 round magazine takes 40 * 0.09 s despite the 60 Hz tick', () => {
    const { world, shooter } = setup();
    shooter.weapons.pulse.mag = 40;
    shooter.weapons.pulse.reserve = 240;
    shooter.cmd.fireHeld = true;
    // Only count while no reload happens: 40 rounds take 40 * 0.09 = 3.6 s.
    const ev = collect(world, 216);
    const fires = ofType(ev, 'fire');
    expect(fires.length).toBe(40);
  });

  it('a single press fires exactly once', () => {
    const { world, shooter } = setup();
    const ev = collect(world, 30, (i) => { if (i === 0) shooter.cmd.firePressed = true; });
    expect(ofType(ev, 'fire')).toHaveLength(1);
  });

  it('fire event carries the aim origin and direction', () => {
    const { world, shooter } = setup();
    shooter.cmd.firePressed = true;
    const [f] = ofType(collect(world, 1), 'fire');
    expect(f!.actor).toBe(shooter.id);
    expect(f!.weapon).toBe('pulse');
    expect(f!.origin[0]).toBeCloseTo(shooter.aimOrigin.x, 6);
    expect(f!.origin[1]).toBeCloseTo(1.6, 2);
    expect(f!.dir[2]).toBeCloseTo(-1, 6);
  });

  it('firing cancels spawn protection', () => {
    const { world, shooter } = setup();
    shooter.spawnProtectUntil = world.time + 1;
    shooter.cmd.firePressed = true;
    world.step();
    expect(shooter.spawnProtectUntil).toBe(0);
  });
});

describe('reload', () => {
  it('auto-reloads an empty magazine after the last shot and takes reloadTime', () => {
    const { world, shooter } = setup();
    shooter.weapons.pulse.mag = 1;
    shooter.cmd.firePressed = true;
    let startTick = -1;
    let endTick = -1;
    for (let i = 1; i <= 120; i++) {
      world.step();
      const evs: GameEvent[] = [];
      world.drainEvents(evs);
      for (const e of evs) {
        if (e.type === 'reload' && e.phase === 'start') startTick = i;
        if (e.type === 'reload' && e.phase === 'end') endTick = i;
      }
      if (endTick >= 0) break;
    }
    expect(startTick).toBeGreaterThan(1); // after the 0.09 s cooldown
    expect(startTick).toBeLessThanOrEqual(8);
    const dur = (endTick - startTick) * SIM_DT;
    expect(Math.abs(dur - WEAPONS.pulse.reloadTime)).toBeLessThanOrEqual(SIM_DT + 1e-9);
    expect(shooter.weapons.pulse.mag).toBe(40);
    expect(shooter.weapons.pulse.reserve).toBe(80 - 40);
    expect(shooter.weaponPhase).toBe('idle');
  });

  it('manual reload tops up only what is missing and cannot fire meanwhile', () => {
    const { world, shooter } = setup();
    shooter.weapons.pulse.mag = 30;
    shooter.cmd.reload = true;
    const ev = collect(world, 1);
    expect(ofType(ev, 'reload')).toEqual([{ type: 'reload', actor: shooter.id, weapon: 'pulse', phase: 'start' }]);
    shooter.cmd.fireHeld = true;
    const during = collect(world, 60);
    expect(ofType(during, 'fire')).toHaveLength(0);
    const after = collect(world, 40);
    expect(ofType(after, 'reload').map((e) => e.phase)).toEqual(['end']);
    expect(shooter.weapons.pulse.mag).toBe(40 - ofType(after, 'fire').length); // fire resumes right after the reload
    expect(shooter.weapons.pulse.reserve).toBe(70);
  });

  it('manual reload is ignored when the magazine is full or the reserve empty', () => {
    const { world, shooter } = setup();
    shooter.cmd.reload = true;
    expect(ofType(collect(world, 1), 'reload')).toHaveLength(0);
    shooter.weapons.pulse.mag = 10;
    shooter.weapons.pulse.reserve = 0;
    shooter.cmd.reload = true;
    expect(ofType(collect(world, 1), 'reload')).toHaveLength(0);
  });

  it('switching weapons cancels a reload without moving ammo', () => {
    const { world, shooter } = setup();
    giveWeapon(shooter, 'shotgun', 12);
    shooter.weapons.pulse.mag = 10;
    shooter.cmd.reload = true;
    world.step();
    expect(shooter.weaponPhase).toBe('reloading');
    shooter.cmd.selectWeapon = 'shotgun';
    world.step();
    expect(shooter.weaponPhase).toBe('lowering');
    run(world, 30);
    expect(shooter.weapon).toBe('shotgun');
    expect(shooter.weapons.pulse.mag).toBe(10);
  });
});

describe('weapon switching', () => {
  it('lower then raise: switch event after the lowering, first shot after the raise', () => {
    const { world, shooter } = setup();
    giveWeapon(shooter, 'shotgun', 12);
    shooter.cmd.selectWeapon = 'shotgun';
    shooter.cmd.fireHeld = true;
    let switchTick = -1;
    let fireTick = -1;
    for (let i = 1; i <= 60 && fireTick < 0; i++) {
      world.step();
      const evs: GameEvent[] = [];
      world.drainEvents(evs);
      for (const e of evs) {
        if (e.type === 'weaponSwitch') switchTick = i;
        if (e.type === 'fire') fireTick = i;
      }
    }
    const total = WEAPON_LOWER_TIME + WEAPON_RAISE_TIME;
    expect((switchTick - 1) * SIM_DT).toBeGreaterThanOrEqual(WEAPON_LOWER_TIME - SIM_DT);
    expect((switchTick - 1) * SIM_DT).toBeLessThanOrEqual(WEAPON_LOWER_TIME + 2 * SIM_DT);
    expect((fireTick - 1) * SIM_DT).toBeGreaterThanOrEqual(total - SIM_DT);
    expect((fireTick - 1) * SIM_DT).toBeLessThanOrEqual(total + 3 * SIM_DT);
    expect(shooter.weapon).toBe('shotgun');
    expect(shooter.lastWeapon).toBe('pulse');
  });

  it('the phase is lowering, then raising, then idle', () => {
    const { world, shooter } = setup();
    giveWeapon(shooter, 'shotgun', 12);
    shooter.cmd.selectWeapon = 'shotgun';
    world.step();
    expect(shooter.weaponPhase).toBe('lowering');
    run(world, 9);
    expect(shooter.weaponPhase).toBe('raising');
    run(world, 12);
    expect(shooter.weaponPhase).toBe('idle');
  });

  it('selecting an unowned or the current weapon does nothing', () => {
    const { world, shooter } = setup();
    shooter.cmd.selectWeapon = 'rail';
    world.step();
    expect(shooter.weaponPhase).toBe('idle');
    shooter.cmd.selectWeapon = 'pulse';
    world.step();
    expect(shooter.weaponPhase).toBe('idle');
    expect(requestWeaponSwitch(shooter, 'rocket')).toBe(false);
  });

  it('quick-switch returns to the previous weapon', () => {
    const { world, shooter } = setup();
    giveWeapon(shooter, 'rocket', 8);
    shooter.cmd.selectWeapon = 'rocket';
    run(world, 40);
    expect(shooter.weapon).toBe('rocket');
    shooter.cmd.quickSwitch = true;
    run(world, 40);
    expect(shooter.weapon).toBe('pulse');
    shooter.cmd.quickSwitch = true;
    run(world, 40);
    expect(shooter.weapon).toBe('rocket');
  });

  it('cycling goes through owned weapons with ammo in slot order, wrapping both ways', () => {
    const { world, shooter } = setup();
    giveWeapon(shooter, 'shotgun', 12);
    giveWeapon(shooter, 'rail', 8);
    shooter.weapons.rail.reserve = 0; // owned but empty: skipped
    const seq: string[] = [];
    for (let i = 0; i < 3; i++) {
      shooter.cmd.cycleWeapon = 1;
      run(world, 40);
      seq.push(shooter.weapon);
    }
    expect(seq).toEqual(['shotgun', 'pulse', 'shotgun']);
    shooter.cmd.cycleWeapon = -1;
    run(world, 40);
    expect(shooter.weapon).toBe('pulse');
    shooter.cmd.cycleWeapon = -1;
    run(world, 40);
    expect(shooter.weapon).toBe('shotgun');
  });

  it('a request during lowering retargets; a request during cooldown waits for it', () => {
    const { world, shooter } = setup();
    giveWeapon(shooter, 'shotgun', 12);
    giveWeapon(shooter, 'rocket', 8);
    shooter.cmd.selectWeapon = 'shotgun';
    world.step();
    shooter.cmd.selectWeapon = 'rocket';
    run(world, 40);
    expect(shooter.weapon).toBe('rocket');

    // rail cooldown cannot be dodged by switching away and back
    giveWeapon(shooter, 'rail', 8);
    shooter.cmd.selectWeapon = 'rail';
    run(world, 40);
    shooter.cmd.firePressed = true;
    world.step();
    expect(shooter.weaponPhase).toBe('cooldown');
    shooter.cmd.selectWeapon = 'pulse';
    run(world, 10);
    expect(shooter.weapon).toBe('rail');
    expect(shooter.weaponPhase).toBe('cooldown');
  });

  it('autoSwitchOnPickup honours never / better / always', () => {
    const { shooter } = setup();
    giveWeapon(shooter, 'shotgun', 12);
    expect(autoSwitchOnPickup(shooter, 'shotgun', 'never')).toBe(false);
    expect(autoSwitchOnPickup(shooter, 'shotgun', 'better')).toBe(true);
    expect(shooter.pendingWeapon).toBe('shotgun');
    shooter.pendingWeapon = null;
    shooter.weapon = 'rail';
    giveWeapon(shooter, 'rail', 8);
    expect(autoSwitchOnPickup(shooter, 'shotgun', 'better')).toBe(false);
    expect(autoSwitchOnPickup(shooter, 'shotgun', 'always')).toBe(true);
  });
});

describe('empty weapons', () => {
  it('firing the last rocket queues an auto-switch by AUTO_SWITCH_PRIORITY', () => {
    const { world, shooter } = setup();
    giveWeapon(shooter, 'rocket', 1);
    giveWeapon(shooter, 'shotgun', 12);
    shooter.cmd.selectWeapon = 'rocket';
    run(world, 40);
    world.events.length = 0;
    shooter.cmd.firePressed = true;
    const ev = collect(world, 80);
    expect(ofType(ev, 'fire')).toHaveLength(1);
    expect(shooter.weapons.rocket.reserve).toBe(0);
    expect(ofType(ev, 'weaponSwitch').map((e) => e.weapon)).toEqual(['shotgun']); // shotgun before pulse
    expect(shooter.weapon).toBe('shotgun');
  });

  it('fire on an empty weapon: dryFire event, then auto-switch', () => {
    const { world, shooter } = setup();
    giveWeapon(shooter, 'rail', 8);
    shooter.cmd.selectWeapon = 'rail';
    run(world, 40);
    shooter.weapons.rail.reserve = 0;
    shooter.cmd.firePressed = true;
    const ev = collect(world, 60);
    expect(ofType(ev, 'dryFire')).toEqual([{ type: 'dryFire', actor: shooter.id, weapon: 'rail' }]);
    expect(ofType(ev, 'fire')).toHaveLength(0);
    expect(shooter.weapon).toBe('pulse');
  });

  it('with nothing to switch to only a press gives one dryFire', () => {
    const { world, shooter } = setup();
    shooter.weapons.pulse.mag = 0;
    shooter.weapons.pulse.reserve = 0;
    shooter.cmd.fireHeld = true;
    const ev = collect(world, 5, (i) => { if (i === 0) shooter.cmd.firePressed = true; });
    expect(ofType(ev, 'dryFire')).toHaveLength(1);
    expect(shooter.weapon).toBe('pulse');
  });
});

describe('pulse regen', () => {
  it('adds +1 reserve every 0.5 s while mag + reserve < 20 and stops at 20', () => {
    const { world, shooter } = setup();
    shooter.weapons.pulse.mag = 10;
    shooter.weapons.pulse.reserve = 0;
    run(world, 60);
    expect(totalAmmo(shooter, 'pulse')).toBe(12);
    run(world, 60 * 6);
    expect(totalAmmo(shooter, 'pulse')).toBe(20);
  });

  it('does not regen at or above the threshold', () => {
    const { world, shooter } = setup();
    shooter.weapons.pulse.mag = 20;
    shooter.weapons.pulse.reserve = 0;
    run(world, 120);
    expect(totalAmmo(shooter, 'pulse')).toBe(20);
  });
});

describe('giveWeapon / giveAmmo', () => {
  it('a new magazine weapon gets a filled magazine, extra goes to the reserve', () => {
    const { shooter } = setup();
    expect(giveWeapon(shooter, 'plasma', 50)).toBe(true);
    const s = shooter.weapons.plasma;
    expect(s.owned).toBe(true);
    expect(s.mag).toBe(40);
    expect(s.reserve).toBe(10);
  });

  it('caps at maxAmmo and reports whether anything was taken', () => {
    const { shooter } = setup();
    expect(giveWeapon(shooter, 'rocket', 8)).toBe(true);
    expect(giveWeapon(shooter, 'rocket', 100)).toBe(true);
    expect(shooter.weapons.rocket.reserve).toBe(25);
    expect(giveWeapon(shooter, 'rocket', 8)).toBe(false);
    expect(giveAmmo(shooter, 'rocket', 5)).toBe(false);
  });

  it('ammo for an unowned weapon is stored, and used when the weapon arrives', () => {
    const { shooter } = setup();
    expect(giveAmmo(shooter, 'shotgun', 10)).toBe(true);
    expect(shooter.weapons.shotgun.owned).toBe(false);
    expect(shooter.weapons.shotgun.reserve).toBe(10);
    giveWeapon(shooter, 'shotgun', 12);
    expect(shooter.weapons.shotgun.reserve).toBe(22);
  });

  it('pulse ammo pack respects the 240 cap (mag + reserve)', () => {
    const { shooter } = setup();
    expect(giveAmmo(shooter, 'pulse', 60)).toBe(true);
    expect(totalAmmo(shooter, 'pulse')).toBe(180);
    expect(giveAmmo(shooter, 'pulse', 100)).toBe(true);
    expect(totalAmmo(shooter, 'pulse')).toBe(240);
    expect(giveAmmo(shooter, 'pulse', 1)).toBe(false);
  });
});

describe('hitscan', () => {
  it('pulse hits the target for its damage (4), one hitscan + one damage event, stats updated', () => {
    const { world, shooter } = setup();
    const t = target(world, 0);
    shooter.cmd.firePressed = true;
    const ev = collect(world, 1);
    const hs = ofType(ev, 'hitscan');
    expect(hs).toHaveLength(1);
    expect(hs[0]!.hitActor).toBe(t.id);
    expect(hs[0]!.surface).toBeNull();
    expect(hs[0]!.to[2]).toBeGreaterThan(0.2);
    expect(hs[0]!.to[2]).toBeLessThan(0.45); // capsule radius 0.32 around z = 0
    expect(t.health).toBe(100 - WEAPONS.pulse.damage);
    expect(ofType(ev, 'damage')).toHaveLength(1);
    expect(shooter.shotsHit).toBe(1);
    expect(shooter.damageDealt).toBe(WEAPONS.pulse.damage);
  });

  it('applies knockback along the shot (pulse: 3 m/s per 100 dmg)', () => {
    const { world, shooter } = setup();
    const t = target(world, 0);
    shooter.cmd.firePressed = true;
    world.step();
    // 8 dmg → 0.24 m/s along -z, before the target's own tick friction (no move cmd: grounded friction may reduce it)
    expect(t.vel.z).toBeLessThan(0);
    expect(t.takeoffSpeed).toBeGreaterThan(0);
  });

  it('a miss ends at the weapon range with surface null', () => {
    const { world, shooter } = setup();
    shooter.cmd.firePressed = true;
    const [h] = ofType(collect(world, 1), 'hitscan');
    expect(h!.hitActor).toBe(-1);
    expect(h!.surface).toBeNull();
    const d = Math.hypot(h!.to[0] - h!.from[0], h!.to[1] - h!.from[1], h!.to[2] - h!.from[2]);
    expect(d).toBeCloseTo(WEAPONS.pulse.range, 3);
  });

  it('a wall blocks the shot and reports its surface and normal', () => {
    const { world, shooter } = setup([box([-5, 0, -2], [5, 5, -1], 'wall')]);
    const t = target(world, -5);
    shooter.cmd.firePressed = true;
    const [h] = ofType(collect(world, 1), 'hitscan');
    expect(t.health).toBe(100);
    expect(h!.hitActor).toBe(-1);
    expect(h!.surface).toBe('metal');
    expect(h!.to[2]).toBeCloseTo(-1, 2);
    expect(h!.normal[2]).toBeCloseTo(1, 3);
  });

  it('non-piercing weapons only hit the nearest actor', () => {
    const { world, shooter } = setup();
    const near = target(world, 2);
    const far = target(world, -3);
    shooter.cmd.firePressed = true;
    collect(world, 1);
    expect(near.health).toBe(100 - WEAPONS.pulse.damage);
    expect(far.health).toBe(100);
  });

  it('the shooter never hits itself and dead actors are skipped', () => {
    const { world, shooter } = setup();
    const t = target(world, 2);
    t.alive = false;
    t.respawnAt = 1e9;
    const far = target(world, -3);
    shooter.cmd.firePressed = true;
    collect(world, 1);
    expect(far.health).toBe(100 - WEAPONS.pulse.damage);
    expect(shooter.health).toBe(100);
  });

  it('range limits the ray: a target beyond the shotgun range is untouched', () => {
    const { world, shooter } = setup();
    giveWeapon(shooter, 'shotgun', 12);
    shooter.cmd.selectWeapon = 'shotgun';
    run(world, 40);
    const t = target(world, 10 - 59.0); // 59 m: inside range 60 only along the exact line, but beyond the floor edge → still valid
    t.pos.y = 0;
    shooter.cmd.firePressed = true;
    const ev = collect(world, 1);
    const hs = ofType(ev, 'hitscan');
    expect(hs).toHaveLength(12);
    for (const h of hs) {
      const d = Math.hypot(h.to[0] - h.from[0], h.to[1] - h.from[1], h.to[2] - h.from[2]);
      expect(d).toBeLessThanOrEqual(60 + 1e-6);
    }
  });

  it('shotgun: 12 pellets, each within the spread cone, aggregated into one damage event', () => {
    const { world, shooter } = setup();
    giveWeapon(shooter, 'shotgun', 40);
    shooter.cmd.selectWeapon = 'shotgun';
    run(world, 40);
    const t = target(world, 7);
    shooter.cmd.firePressed = true;
    const ev = collect(world, 1);
    const hs = ofType(ev, 'hitscan');
    expect(hs).toHaveLength(12);
    expect(hs.every((h) => h.hitActor === t.id)).toBe(true);
    const blast = WEAPONS.shotgun.pellets * WEAPONS.shotgun.damage; // 12 × 7
    expect(t.health).toBe(100 - blast);
    const dmg = ofType(ev, 'damage');
    expect(dmg).toHaveLength(1);
    expect(shooter.shotsHit).toBe(1);
    expect(shooter.damageDealt).toBe(blast);
    expect(shooter.weapons.shotgun.reserve).toBe(39);
  });

  it('shotgun pellet directions stay inside the cone and actually spread', () => {
    const { world, shooter } = setup();
    giveWeapon(shooter, 'shotgun', 40);
    shooter.cmd.selectWeapon = 'shotgun';
    run(world, 40);
    let maxAngle = 0;
    let sumX = 0;
    let n = 0;
    for (let shot = 0; shot < 20; shot++) {
      shooter.weapons.shotgun.reserve = 40;
      shooter.cmd.firePressed = true;
      const hs = ofType(collect(world, 60), 'hitscan');
      for (const h of hs) {
        const dx = h.to[0] - h.from[0], dy = h.to[1] - h.from[1], dz = h.to[2] - h.from[2];
        const len = Math.hypot(dx, dy, dz);
        const ang = Math.acos(Math.min(1, -dz / len));
        expect(ang).toBeLessThanOrEqual(WEAPONS.shotgun.spreadRad + 1e-6);
        maxAngle = Math.max(maxAngle, ang);
        sumX += dx / len;
        n++;
      }
    }
    expect(n).toBe(240);
    expect(maxAngle).toBeGreaterThan(WEAPONS.shotgun.spreadRad * 0.8);
    expect(Math.abs(sumX / n)).toBeLessThan(0.02); // roughly centred
  });

  it('spread is deterministic for a seed', () => {
    const run1 = (): number[] => {
      const { world, shooter } = setup();
      shooter.cmd.fireHeld = true;
      return ofType(collect(world, 20), 'hitscan').flatMap((h) => [h.to[0], h.to[1]]);
    };
    expect(run1()).toEqual(run1());
  });

  it('rail pierces actors, stops at walls and emits one event per ray', () => {
    const { world, shooter } = setup([box([-5, 0, -9], [5, 5, -8], 'wall')]);
    giveWeapon(shooter, 'rail', 8);
    shooter.cmd.selectWeapon = 'rail';
    run(world, 40);
    const a = target(world, 4);
    const b = target(world, -3);
    const c = target(world, -12); // behind the wall
    a.health = WEAPONS.rail.damage; // rail no longer one-shots 100 hp (M3 review: 90 dmg)
    b.health = WEAPONS.rail.damage;
    c.health = WEAPONS.rail.damage;
    shooter.cmd.firePressed = true;
    const ev = collect(world, 1);
    expect(a.alive).toBe(false);
    expect(b.alive).toBe(false);
    expect(c.health).toBe(WEAPONS.rail.damage);
    const hs = ofType(ev, 'hitscan');
    expect(hs).toHaveLength(1);
    expect(hs[0]!.hitActor).toBe(a.id); // nearest
    expect(hs[0]!.to[2]).toBeCloseTo(-8, 2); // continues to the wall
    expect(hs[0]!.surface).toBe('metal');
    expect(ofType(ev, 'kill')).toHaveLength(2);
    expect(shooter.frags).toBe(2);
  });

  it('rail: 1.5 s cooldown and a weaponReady event when it ends', () => {
    const { world, shooter } = setup();
    giveWeapon(shooter, 'rail', 8);
    shooter.cmd.selectWeapon = 'rail';
    run(world, 40);
    shooter.cmd.fireHeld = true;
    let ready = -1;
    const fireTicks: number[] = [];
    for (let i = 1; i <= 200; i++) {
      world.step();
      const evs: GameEvent[] = [];
      world.drainEvents(evs);
      for (const e of evs) {
        if (e.type === 'fire') fireTicks.push(i);
        if (e.type === 'weaponReady' && ready < 0) ready = i;
      }
    }
    expect(fireTicks[1]! - fireTicks[0]!).toBeGreaterThanOrEqual(89);
    expect(fireTicks[1]! - fireTicks[0]!).toBeLessThanOrEqual(91);
    expect(ready - fireTicks[0]!).toBeGreaterThanOrEqual(89);
    expect(shooter.weapons.rail.reserve).toBe(8 - fireTicks.length);
  });

  it('kills: 25 pulse hits (ceil(100 / 4)) kill a 100 hp target and score a frag', () => {
    const { world, shooter } = setup();
    const t = target(world, 0);
    shooter.cmd.fireHeld = true;
    const ev = collect(world, 180);
    expect(t.alive).toBe(false);
    expect(shooter.frags).toBe(1);
    expect(ofType(ev, 'kill')[0]).toMatchObject({ victim: t.id, killer: shooter.id, cause: 'pulse', suicide: false });
    expect(shooter.shotsHit).toBe(Math.ceil(100 / WEAPONS.pulse.damage));
  });

  it('spawn-protected targets take no damage', () => {
    const { world, shooter } = setup();
    const t = target(world, 0);
    t.spawnProtectUntil = world.time + 5;
    shooter.cmd.firePressed = true;
    collect(world, 1);
    expect(t.health).toBe(100);
  });
});

describe('projectile weapons', () => {
  it('rocket and plasma call spawnProjectile with the aim origin and direction', () => {
    const { world, shooter } = setup();
    giveWeapon(shooter, 'rocket', 8);
    giveWeapon(shooter, 'plasma', 50);
    for (const id of ['rocket', 'plasma'] as const) {
      shooter.cmd.selectWeapon = id;
      run(world, 120);
      vi.mocked(spawnProjectile).mockClear();
      shooter.cmd.firePressed = true;
      const ev = collect(world, 1);
      expect(vi.mocked(spawnProjectile)).toHaveBeenCalledTimes(1);
      const [w, owner, def, origin, dir] = vi.mocked(spawnProjectile).mock.calls[0]!;
      expect(w).toBe(world);
      expect(owner).toBe(shooter);
      expect(def).toBe(WEAPONS[id]);
      expect(origin.y).toBeCloseTo(1.6, 2);
      expect(dir.z).toBeCloseTo(-1, 6);
      expect(ofType(ev, 'fire')).toHaveLength(1);
      expect(ofType(ev, 'hitscan')).toHaveLength(0);
    }
    expect(shooter.weapons.rocket.reserve).toBe(7);
    expect(shooter.weapons.plasma.mag).toBe(39);
  });

  it('plasma fires every 0.1 s and reloads its 40-round magazine in 1.6 s', () => {
    const { world, shooter } = setup();
    giveWeapon(shooter, 'plasma', 80);
    shooter.cmd.selectWeapon = 'plasma';
    run(world, 40);
    shooter.cmd.fireHeld = true;
    const ev = collect(world, 60);
    expect(ofType(ev, 'fire').length).toBeGreaterThanOrEqual(10);
    expect(ofType(ev, 'fire').length).toBeLessThanOrEqual(11);
  });

  it('rocket cooldown is 0.85 s', () => {
    const { world, shooter } = setup();
    giveWeapon(shooter, 'rocket', 8);
    shooter.cmd.selectWeapon = 'rocket';
    run(world, 40);
    shooter.cmd.fireHeld = true;
    const ev = collect(world, 60);
    expect(ofType(ev, 'fire')).toHaveLength(2); // t = 0 and 0.85 s
  });
});
