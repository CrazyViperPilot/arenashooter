import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { HIT_RADIUS, MAX_PROJECTILES, SIM_DT } from '../../src/config/constants';
import { WEAPONS } from '../../src/config/weapons';
import { box } from '../../src/maps/helpers';
import type { Actor } from '../../src/sim/Actor';
import type { EventOf, GameEvent } from '../../src/sim/events';
import { PROJECTILE_OWNER_GRACE, spawnProjectile, updateProjectiles } from '../../src/sim/projectiles';
import { respawnActor } from '../../src/sim/spawns';
import { giveWeapon } from '../../src/sim/weapons';
import type { World } from '../../src/sim/World';
import { makeWorld, place, run } from './testWorld';

function addBot(world: World, x: number, z: number, y = 0): Actor {
  const b = world.addActor('bot', `B${world.actors.length}`, 0xff0000);
  respawnActor(world, b);
  b.spawnProtectUntil = 0;
  b.pos.set(x, y, z);
  b.prevPos.copy(b.pos);
  b.lastFreePos.copy(b.pos);
  b.cmd.aimDir.set(0, 0, -1);
  return b;
}

/** Shooter bot at (0, 0, 10) aiming -z with the given weapon selected; player parked far away. */
function setup(prims: Parameters<typeof makeWorld>[0] = [], weapon: 'rocket' | 'plasma' = 'rocket') {
  const { world, player } = makeWorld(prims);
  place(player, 25, 0, 25);
  player.spawnProtectUntil = 0;
  const shooter = addBot(world, 0, 10);
  giveWeapon(shooter, weapon, 100);
  shooter.cmd.selectWeapon = weapon;
  run(world, 40); // lower + raise
  shooter.cmd.selectWeapon = null;
  world.events.length = 0;
  return { world, shooter };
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

/** Wall across the arena at z in [-14, -12], 6 m high. */
const WALL = box([-12, 0, -14], [12, 6, -12], 'wall');
const ROCKET = WEAPONS.rocket;
const PLASMA = WEAPONS.plasma;

/** Expected splash damage for an actor standing at (x, z) with the explosion at `e` (vertical hit capsule). */
function expectedSplash(e: Vector3, x: number, z: number, y = 0): number {
  const segLo = y + HIT_RADIUS;
  const segHi = y + 1.6 + 0.1 - HIT_RADIUS;
  const cy = Math.min(Math.max(e.y, segLo), segHi);
  const d = Math.max(0, Math.hypot(e.x - x, e.y - cy, e.z - z) - HIT_RADIUS);
  return d >= ROCKET.splashRadius ? 0 : ROCKET.splashDamage * (1 - d / ROCKET.splashRadius);
}

describe('spawnProjectile', () => {
  it('spawns 0.25 m in front of the origin, with speed along dir, and emits projectileFired', () => {
    const { world, shooter } = setup();
    const o = new Vector3(1, 1.6, 5);
    const p = spawnProjectile(world, shooter, ROCKET, o, new Vector3(0, 0, -1))!;
    expect(p).not.toBeNull();
    expect(p.active).toBe(true);
    expect(p.pos.x).toBeCloseTo(1, 6);
    expect(p.pos.z).toBeCloseTo(5 - 0.25, 6);
    expect(p.prevPos.equals(p.pos)).toBe(true);
    expect(p.vel.z).toBeCloseTo(-22, 6);
    expect(p.radius).toBe(0.12);
    expect(p.owner).toBe(shooter.id);
    const out: GameEvent[] = [];
    world.drainEvents(out);
    const fired = ofType(out, 'projectileFired');
    expect(fired).toHaveLength(1);
    expect(fired[0]).toMatchObject({ id: p.id, weapon: 'rocket', owner: shooter.id });
    expect(fired[0]!.pos[2]).toBeCloseTo(4.75, 6);
  });

  it('spawns at the aim origin when geometry is directly in front', () => {
    const { world, shooter } = setup([box([-5, 0, 4.8], [5, 4, 5.0], 'wall')]);
    const o = new Vector3(0, 1.6, 5.1);
    const p = spawnProjectile(world, shooter, ROCKET, o, new Vector3(0, 0, -1))!;
    expect(p.pos.z).toBeCloseTo(5.1, 6);
  });

  it('ids are unique and increasing; the pool returns null when exhausted and frees slots on impact', () => {
    const { world, shooter } = setup();
    const o = new Vector3(0, 1.6, 5);
    const d = new Vector3(0, 0, -1);
    const ids = new Set<number>();
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const p = spawnProjectile(world, shooter, PLASMA, o, d);
      expect(p).not.toBeNull();
      ids.add(p!.id);
    }
    expect(ids.size).toBe(MAX_PROJECTILES);
    expect(spawnProjectile(world, shooter, PLASMA, o, d)).toBeNull();
    world.projectiles[3]!.active = false;
    expect(spawnProjectile(world, shooter, PLASMA, o, d)).not.toBeNull();
  });
});

describe('rocket flight', () => {
  it('travels at 22 m/s: reaching a wall 21.6 m away takes ~0.98 s', () => {
    const { world, shooter } = setup([WALL]);
    shooter.cmd.firePressed = true;
    let hitTick = -1;
    let fireTick = -1;
    const ev: GameEvent[] = [];
    for (let i = 0; i < 120 && hitTick < 0; i++) {
      world.step();
      world.drainEvents(ev);
      if (fireTick < 0 && ofType(ev, 'projectileFired').length > 0) fireTick = world.tick;
      if (ofType(ev, 'projectileHit').length > 0) hitTick = world.tick;
    }
    expect(fireTick).toBeGreaterThan(0);
    const t = (hitTick - fireTick) * SIM_DT;
    // from z = 9.75 to the wall face at z = -11.88 (centre stops one radius short)
    expect(t).toBeGreaterThan(21.63 / 22 - 2 * SIM_DT);
    expect(t).toBeLessThan(21.63 / 22 + 2 * SIM_DT);
    const hit = ofType(ev, 'projectileHit')[0]!;
    expect(hit.hitActor).toBe(-1);
    expect(hit.weapon).toBe('rocket');
    expect(hit.owner).toBe(shooter.id);
    expect(hit.pos[2]).toBeCloseTo(-11.88, 2);
    expect(hit.normal[2]).toBeCloseTo(1, 3);
    expect(hit.radius).toBe(3.2);
    expect(world.projectiles.some((p) => p.active)).toBe(false);
  });

  it('moves in a straight line without gravity and interpolation state follows prevPos', () => {
    const { world, shooter } = setup();
    shooter.cmd.firePressed = true;
    run(world, 1);
    const p = world.projectiles.find((q) => q.active)!;
    const y0 = p.pos.y;
    const z0 = p.pos.z;
    run(world, 10);
    expect(p.pos.y).toBeCloseTo(y0, 6);
    expect(z0 - p.pos.z).toBeCloseTo(22 * 10 * SIM_DT, 4);
    expect(p.prevPos.z - p.pos.z).toBeCloseTo(22 * SIM_DT, 4);
  });

  it('explodes in place when its lifetime ends (6 s) in open space', () => {
    const { world, shooter } = setup();
    shooter.cmd.firePressed = true;
    const ev = collect(world, 60 * 6 + 10);
    const hits = ofType(ev, 'projectileHit');
    expect(hits).toHaveLength(1);
    expect(hits[0]!.hitActor).toBe(-1);
    expect(hits[0]!.pos[2]).toBeCloseTo(9.75 - 22 * 6, 0);
    expect(world.projectiles.some((p) => p.active)).toBe(false);
  });
});

describe('splash', () => {
  it('damage falls off linearly with the distance to the hit capsule (matches splashDamage * (1 - d / splashRadius))', () => {
    const { world, shooter } = setup([WALL]);
    const xs = [0.9, 1.6, 2.4];
    const bots = xs.map((x) => addBot(world, x, -10.5));
    const far = addBot(world, 6, -10.5);
    shooter.cmd.firePressed = true;
    const ev = collect(world, 80);
    const hit = ofType(ev, 'projectileHit')[0]!;
    const e = new Vector3(...hit.pos);
    const dmgs = bots.map((b) => 100 - b.health);
    for (let i = 0; i < bots.length; i++) {
      const want = expectedSplash(e, xs[i]!, -10.5);
      expect(want).toBeGreaterThan(0);
      expect(dmgs[i]).toBeCloseTo(want, 1);
    }
    expect(dmgs[0]!).toBeGreaterThan(dmgs[1]!);
    expect(dmgs[1]!).toBeGreaterThan(dmgs[2]!);
    expect(far.health).toBe(100);
    // one damage event per affected victim, none for the far bot, cause = rocket, splash
    const dm = ofType(ev, 'damage');
    expect(dm).toHaveLength(3);
    expect(dm.every((d) => d.cause === 'rocket' && d.attacker === shooter.id)).toBe(true);
  });

  it('is blocked by an intervening wall (line of sight)', () => {
    const pillar = box([0.8, 0, -12], [1.0, 6, -9], 'wall');
    const { world, shooter } = setup([WALL, pillar]);
    const shielded = addBot(world, 1.6, -11);
    const open = addBot(world, -1.6, -11);
    shooter.cmd.firePressed = true;
    collect(world, 80);
    expect(shielded.health).toBe(100);
    expect(open.health).toBeLessThan(100);
  });

  it('a direct hit deals the full rocket damage (no extra splash on the victim); bystanders still get splash', () => {
    const { world, shooter } = setup();
    const victim = addBot(world, 0, -5);
    const bystander = addBot(world, 1.2, -5);
    shooter.cmd.firePressed = true;
    const ev = collect(world, 80);
    const hit = ofType(ev, 'projectileHit')[0]!;
    expect(hit.hitActor).toBe(victim.id);
    expect(victim.alive).toBe(true); // T5.2: 85 direct is no longer a one-shot on a fresh 100 hp spawn
    expect(victim.health).toBe(100 - WEAPONS.rocket.damage);
    const dmgToVictim = ofType(ev, 'damage').filter((d) => d.victim === victim.id);
    expect(dmgToVictim).toHaveLength(1);
    expect(dmgToVictim[0]!.amount).toBe(WEAPONS.rocket.damage);
    expect(bystander.health).toBeLessThan(100);
    expect(shooter.frags).toBe(0);
  });

  it('direct hit through armor: armor absorbs 66 % of the rocket damage', () => {
    const { world, shooter } = setup();
    const victim = addBot(world, 0, -5);
    victim.armor = 100;
    shooter.cmd.firePressed = true;
    collect(world, 80);
    const absorbed = Math.ceil(WEAPONS.rocket.damage * 0.66); // 57 of 85
    expect(victim.armor).toBe(100 - absorbed);
    expect(victim.health).toBe(100 - (WEAPONS.rocket.damage - absorbed));
  });

  it('knockback pushes away from the explosion with an upward bias and sets takeoffSpeed', () => {
    const { world, shooter } = setup([WALL]);
    const b = addBot(world, 1.2, -10.8);
    b.vel.set(0, 0, 0);
    shooter.cmd.firePressed = true;
    // check right after the impact tick
    let hit = false;
    for (let i = 0; i < 100 && !hit; i++) {
      world.step();
      const out: GameEvent[] = [];
      world.drainEvents(out);
      hit = ofType(out, 'projectileHit').length > 0;
    }
    expect(hit).toBe(true);
    expect(b.vel.x).toBeGreaterThan(0.3); // away from x = 0
    expect(b.vel.z).toBeGreaterThan(0); // away from the wall
    expect(b.takeoffSpeed).toBeCloseTo(Math.hypot(b.vel.x, b.vel.z), 6);
    expect(b.takeoffSpeed).toBeGreaterThan(0.5);
  });

  it('dead actors take no splash', () => {
    const { world, shooter } = setup([WALL]);
    const b = addBot(world, 1.2, -11);
    b.alive = false;
    shooter.cmd.firePressed = true;
    const ev = collect(world, 80);
    expect(ofType(ev, 'damage')).toHaveLength(0);
  });

  it('a spawn-protected victim takes nothing', () => {
    const { world, shooter } = setup([WALL]);
    const b = addBot(world, 1.2, -11);
    b.spawnProtectUntil = world.time + 10;
    shooter.cmd.firePressed = true;
    collect(world, 80);
    expect(b.health).toBe(100);
  });
});

describe('self damage and rocket jumping', () => {
  it('firing at your own feet costs half the splash (splashDamage * 0.5) and ignores armor-less scaling of knockback', () => {
    const { world, shooter } = setup();
    shooter.cmd.aimDir.set(0, -1, 0);
    shooter.cmd.firePressed = true;
    const ev = collect(world, 20);
    const dm = ofType(ev, 'damage').filter((d) => d.victim === shooter.id);
    expect(dm).toHaveLength(1);
    expect(dm[0]!.cause).toBe('rocket');
    expect(dm[0]!.attacker).toBe(shooter.id);
    expect(shooter.health).toBeCloseTo(100 - WEAPONS.rocket.splashDamage * 0.5, 1);
  });

  it('a rocket at the feet launches the shooter at least 1.5 m (full knockback: 8.5 m/s up, apex ~2 m)', () => {
    const { world, shooter } = setup();
    shooter.cmd.aimDir.set(0, -1, 0);
    shooter.cmd.firePressed = true;
    let maxY = 0;
    run(world, 120, (i) => {
      maxY = Math.max(maxY, shooter.pos.y);
      if (i > 0) shooter.cmd.firePressed = false; // single shot
    });
    maxY = Math.max(maxY, shooter.pos.y);
    expect(maxY).toBeGreaterThanOrEqual(1.5);
    expect(maxY).toBeLessThan(2.6);
  });

  it('a diagonal rocket jump adds horizontal speed and sets takeoffSpeed (not eaten by the air clamp)', () => {
    const { world, shooter } = setup([WALL]);
    // aim down-forward so the rocket lands ~1.2 m in front of the feet
    shooter.cmd.aimDir.set(0, -1, -0.8).normalize();
    shooter.cmd.firePressed = true;
    let hit = false;
    for (let i = 0; i < 30 && !hit; i++) {
      world.step();
      const out: GameEvent[] = [];
      world.drainEvents(out);
      hit = ofType(out, 'projectileHit').length > 0;
      shooter.cmd.firePressed = false;
    }
    expect(hit).toBe(true);
    expect(shooter.vel.y).toBeGreaterThan(3);
    expect(shooter.vel.z).toBeGreaterThan(1); // pushed backwards (+z, away from the target point)
    expect(shooter.takeoffSpeed).toBeGreaterThan(1);
  });

  it('the owner is immune to its own rocket body during the first 0.1 s, a later pass-through hurts (x0.5)', () => {
    const { world, shooter } = setup();
    // 1) spawned inside the owner's capsule and flying away: no self damage
    shooter.cmd.firePressed = true;
    collect(world, 3);
    shooter.cmd.firePressed = false;
    expect(shooter.health).toBe(100);
    // 2) a projectile of the same owner heading back into it after the grace period
    const p = spawnProjectile(world, shooter, ROCKET, new Vector3(0, 1.0, 6), new Vector3(0, 0, 1))!;
    expect(world.time - p.spawnTime).toBeLessThan(PROJECTILE_OWNER_GRACE);
    const ev = collect(world, 40);
    const hit = ofType(ev, 'projectileHit').find((h) => h.id === p.id)!;
    expect(hit.hitActor).toBe(shooter.id);
    expect(shooter.health).toBeCloseTo(100 - WEAPONS.rocket.damage * 0.5, 1); // direct * 0.5
  });
});

describe('plasma', () => {
  it('fires every 0.1 s: ~10 projectiles per second, bolts move at 38 m/s', () => {
    const { world, shooter } = setup([], 'plasma');
    shooter.cmd.fireHeld = true;
    const ev = collect(world, 60);
    const fired = ofType(ev, 'projectileFired').length;
    expect(fired).toBeGreaterThanOrEqual(10);
    expect(fired).toBeLessThanOrEqual(11);
    const p = world.projectiles.find((q) => q.active)!;
    expect(p.vel.length()).toBeCloseTo(38, 4);
    expect(p.radius).toBe(0.1);
  });

  it('a direct hit deals 12 and has no splash on the victim', () => {
    const { world, shooter } = setup([], 'plasma');
    const b = addBot(world, 0, -5);
    shooter.cmd.firePressed = true;
    const ev = collect(world, 40);
    expect(b.health).toBe(88);
    expect(ofType(ev, 'damage').filter((d) => d.victim === b.id)).toHaveLength(1);
    expect(ofType(ev, 'projectileHit')[0]!.hitActor).toBe(b.id);
  });

  it('9 direct hits kill a 100 hp target', () => {
    const { world, shooter } = setup([], 'plasma');
    const b = addBot(world, 0, -5);
    shooter.cmd.fireHeld = true;
    collect(world, 120);
    expect(b.alive).toBe(false);
    expect(shooter.frags).toBe(1);
  });

  it('plasma hitting a wall splashes 10 * falloff in a 0.8 m radius', () => {
    const { world, shooter } = setup([WALL], 'plasma');
    const near = addBot(world, 0.7, -11.4);
    const far = addBot(world, 3, -11.4);
    shooter.cmd.firePressed = true;
    const ev = collect(world, 60);
    const hit = ofType(ev, 'projectileHit')[0]!;
    expect(hit.radius).toBe(0.8);
    expect(near.health).toBeLessThan(100);
    expect(100 - near.health).toBeLessThanOrEqual(10);
    expect(far.health).toBe(100);
  });

  it('expires silently after 3 s (no projectileHit event)', () => {
    const { world, shooter } = setup([], 'plasma');
    shooter.cmd.firePressed = true;
    const ev = collect(world, 60 * 3 + 30);
    expect(ofType(ev, 'projectileFired')).toHaveLength(1);
    expect(ofType(ev, 'projectileHit')).toHaveLength(0);
    expect(world.projectiles.some((p) => p.active)).toBe(false);
  });
});

describe('updateProjectiles edge cases', () => {
  it('a projectile that starts inside geometry explodes immediately with a usable normal', () => {
    const { world, shooter } = setup([box([-5, 0, 4.0], [5, 4, 6.0], 'wall')]);
    const p = spawnProjectile(world, shooter, ROCKET, new Vector3(0, 1.6, 5), new Vector3(0, 0, -1))!;
    const out: GameEvent[] = [];
    world.drainEvents(out);
    updateProjectiles(world);
    world.drainEvents(out);
    expect(p.active).toBe(false);
    const hit = ofType(out, 'projectileHit')[0]!;
    expect(Number.isFinite(hit.normal[0] + hit.normal[1] + hit.normal[2])).toBe(true);
    expect(Math.hypot(...hit.normal)).toBeCloseTo(1, 5);
  });

  it('is deterministic for the same setup', () => {
    const run1 = (): number[] => {
      const { world, shooter } = setup([WALL]);
      const b = addBot(world, 1.5, -10.5);
      shooter.cmd.firePressed = true;
      collect(world, 80);
      return [b.health, b.vel.x, b.vel.y, b.vel.z];
    };
    expect(run1()).toEqual(run1());
  });
});
