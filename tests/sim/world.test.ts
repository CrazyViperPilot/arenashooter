import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import {
  BOT_RESPAWN_DELAY, DUMMY_RESPAWN_DELAY, PLAYER_RESPAWN_AUTO, PLAYER_RESPAWN_MIN, SIM_HZ, SPAWN_PROTECTION, VOID_CREDIT_WINDOW,
} from '../../src/config/constants';
import { DEFAULT_MATCH, validateMatchConfig, type MatchConfig } from '../../src/config/match';
import { Rng } from '../../src/core/rng';
import { buildColliders } from '../../src/maps/builders/colliders';
import { MAPS } from '../../src/maps/registry';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import type { GameEvent } from '../../src/sim/events';
import { createMatchState, killActor, standings } from '../../src/sim/match';
import { respawnActor } from '../../src/sim/spawns';
import { World } from '../../src/sim/World';
import { computeLaunch, createPadStates } from '../../src/sim/jumpPads';
import { createPickupStates } from '../../src/sim/pickups';
import { giveAmmo, giveWeapon } from '../../src/sim/weapons';
import { makeWorld, place, run } from './testWorld';

function protoWorld(cfg: Partial<MatchConfig> = {}): World {
  const map = MAPS.proto;
  const col = new CollisionWorld(buildColliders(map));
  const config = validateMatchConfig({ ...DEFAULT_MATCH, mapId: 'proto', botCount: 0, dummies: 2, ...cfg });
  const w = new World(map, col, config);
  w.start();
  return w;
}

function drain(w: World): GameEvent[] {
  const out: GameEvent[] = [];
  w.drainEvents(out);
  return out;
}

describe('World.start', () => {
  it('creates the player (id 0) and dummies at the map dummy spots, all alive in the countdown', () => {
    const w = protoWorld();
    expect(w.actors.map((a) => a.kind)).toEqual(['player', 'dummy', 'dummy']);
    expect(w.player()).toBe(w.actors[0]);
    expect(w.match.phase).toBe('countdown');
    expect(w.actors.every((a) => a.alive)).toBe(true);
    const spots = MAPS.proto.dummySpots!;
    expect(w.actors[1]!.pos.x).toBeCloseTo(spots[0]!.pos[0], 9);
    expect(w.actors[2]!.pos.z).toBeCloseTo(spots[1]!.pos[2], 9);
    expect(w.actors[1]!.home.x).toBeCloseTo(spots[0]!.pos[0], 9);
    const ev = drain(w);
    expect(ev.filter((e) => e.type === 'spawn')).toHaveLength(3);
    expect(ev.some((e) => e.type === 'matchPhase' && e.phase === 'countdown')).toBe(true);
    expect(ev.some((e) => e.type === 'countdown' && e.seconds === 3)).toBe(true);
  });

  it('spectate: no player; dummies = 0: no dummies; player() is null without a player', () => {
    const w = protoWorld({ spectate: true, dummies: 0 });
    expect(w.actors).toHaveLength(0);
    expect(w.player()).toBeNull();
    const w2 = protoWorld({ dummies: 0 });
    expect(w2.actors).toHaveLength(1);
  });

  it('loadout and view are valid right after start()', () => {
    const w = protoWorld();
    const p = w.actors[0]!;
    expect(p.health).toBe(100);
    expect(p.weapons.pulse).toEqual({ owned: true, mag: 40, reserve: 80 });
    expect(p.weapons.rocket.owned).toBe(false);
    expect(p.spawnProtectUntil).toBeCloseTo(SPAWN_PROTECTION, 9);
    expect(Number.isFinite(p.eyePos.y)).toBe(true);
    expect(p.eyePos.y).toBeGreaterThan(1.5);
    expect(p.rigOrigin.y).toBeCloseTo(p.pos.y, 9);
  });

  it('uses pre-added actors as they are (player first)', () => {
    const map = MAPS.proto;
    const w = new World(map, new CollisionWorld(buildColliders(map)), validateMatchConfig({ ...DEFAULT_MATCH, mapId: 'proto' }));
    w.addActor('player', 'P', 1);
    w.addActor('bot', 'B', 2);
    w.start();
    expect(w.actors).toHaveLength(2);
    expect(w.actors.map((a) => a.id)).toEqual([0, 1]);
    expect(w.actors[1]!.alive).toBe(true);
  });
});

describe('countdown and phases', () => {
  it('freezes movement for 3 s, then plays; countdown events 3 (start), 2, 1, 0', () => {
    const w = protoWorld({ dummies: 0 });
    const p = w.actors[0]!;
    const start = p.pos.clone();
    p.cmd.moveForward = 1;
    const events = drain(w);
    run(w, 3 * SIM_HZ - 1);
    expect(w.match.phase).toBe('countdown');
    expect(p.pos.distanceTo(start)).toBeLessThan(1e-9);
    w.step();
    expect(w.match.phase).toBe('playing');
    w.drainEvents(events);
    expect(events.filter((e) => e.type === 'countdown').map((e) => (e.type === 'countdown' ? e.seconds : -1))).toEqual([3, 2, 1, 0]);
    expect(events.some((e) => e.type === 'matchPhase' && e.phase === 'playing')).toBe(true);
    run(w, 30);
    expect(p.pos.distanceTo(start)).toBeGreaterThan(1);
  });

  it('playTime advances only while playing; the world is frozen when ended', () => {
    const w = protoWorld({ dummies: 0 });
    run(w, 3 * SIM_HZ);
    run(w, SIM_HZ);
    expect(w.match.playTime).toBeCloseTo(1, 6);
    const p = w.actors[0]!;
    w.match.phase = 'ended';
    const pos = p.pos.clone();
    p.cmd.moveForward = 1;
    run(w, 30);
    expect(p.pos.distanceTo(pos)).toBeLessThan(1e-9);
  });
});

describe('determinism', () => {
  function script(w: World): { positions: number[][]; nan: boolean } {
    const p = w.actors[0]!;
    const positions: number[][] = [];
    const rng = new Rng(99);
    let nan = false;
    run(w, 1000, (t) => {
      p.cmd.tracked = true;
      p.cmd.moveForward = Math.sin(t * 0.021);
      p.cmd.moveRight = Math.cos(t * 0.017) * 0.8;
      p.cmd.jumpPressed = t % 47 === 0;
      p.cmd.jumpHeld = p.cmd.jumpPressed;
      p.cmd.turnDelta = (rng.float() - 0.5) * 0.05;
      p.cmd.snapTurn = t % 211 === 0;
      p.cmd.head.set(Math.sin(t * 0.01) * 0.2, 1.6, Math.cos(t * 0.013) * 0.2);
      p.cmd.fireHeld = t % 5 === 0;
      if (t % 100 === 0) positions.push(p.pos.toArray());
      for (const a of w.actors) {
        if (!Number.isFinite(a.pos.x + a.pos.y + a.pos.z + a.vel.x + a.vel.y + a.vel.z + a.rigOrigin.x + a.eyePos.y)) nan = true;
      }
    });
    positions.push(p.pos.toArray(), p.rigOrigin.toArray(), [p.rigYaw]);
    return { positions, nan };
  }

  it('1000 scripted ticks: no NaN and identical positions for the same seed', () => {
    const a = script(protoWorld({ seed: 7 }));
    const b = script(protoWorld({ seed: 7 }));
    expect(a.nan).toBe(false);
    expect(b.nan).toBe(false);
    expect(b.positions).toEqual(a.positions);
    // the player really moved around
    const first = a.positions[0]!, last = a.positions[a.positions.length - 3]!;
    expect(Math.hypot(last[0]! - first[0]!, last[2]! - first[2]!)).toBeGreaterThan(0.1);
  });

  it('the player stays inside the proto bounds', () => {
    const w = protoWorld({ seed: 3 });
    const p = w.actors[0]!;
    run(w, 1200, (t) => {
      p.cmd.moveForward = 1;
      p.cmd.turnDelta = t % 90 === 0 ? 1.1 : 0;
      p.cmd.jumpPressed = t % 61 === 0;
    });
    expect(Math.abs(p.pos.x)).toBeLessThan(15);
    expect(Math.abs(p.pos.z)).toBeLessThan(15);
    expect(p.pos.y).toBeGreaterThan(-0.1);
    expect(p.alive).toBe(true);
  });
});

describe('killActor and standings', () => {
  function threeActors(): { w: World; a: ReturnType<typeof makeWorld>['player']; b: ReturnType<typeof makeWorld>['player']; c: ReturnType<typeof makeWorld>['player'] } {
    const { world } = makeWorld([], { dummies: 0 });
    const b = world.addActor('bot', 'B', 2);
    const c = world.addActor('bot', 'C', 3);
    respawnActor(world, b);
    respawnActor(world, c);
    return { w: world, a: world.actors[0]!, b, c };
  }

  it('credits the killer, counts the death and emits kill', () => {
    const { w, a, b } = threeActors();
    drain(w);
    killActor(w, b, a.id, 'rocket');
    expect(a.frags).toBe(1);
    expect(a.kills).toBe(1);
    expect(b.deaths).toBe(1);
    expect(b.alive).toBe(false);
    expect(b.respawnAt).toBeCloseTo(w.time + BOT_RESPAWN_DELAY, 9);
    const ev = drain(w);
    expect(ev).toEqual([
      { type: 'kill', victim: b.id, killer: a.id, cause: 'rocket', suicide: false },
      { type: 'firstBlood', actor: a.id },
    ]);
    killActor(w, b, a.id, 'rocket'); // already dead: ignored
    expect(a.frags).toBe(1);
    expect(b.deaths).toBe(1);
  });

  it('suicide and world deaths cost a frag', () => {
    const { w, a, b } = threeActors();
    killActor(w, a, a.id, 'rocket');
    expect(a.frags).toBe(-1);
    expect(a.suicides).toBe(1);
    expect(a.deaths).toBe(1);
    killActor(w, b, -1, 'world');
    expect(b.frags).toBe(-1);
    const ev = drain(w).filter((e) => e.type === 'kill');
    expect(ev.map((e) => (e.type === 'kill' ? e.suicide : null))).toEqual([true, true]);
  });

  it('a void death shortly after being hurt by someone credits them; later it does not', () => {
    const { w, a, b } = threeActors();
    b.lastAttacker = a.id;
    b.lastAttackerTime = w.time - 1;
    killActor(w, b, -1, 'void');
    expect(a.frags).toBe(1);
    expect(b.frags).toBe(0);
    expect(drain(w).filter((e) => e.type === 'kill')[0]).toMatchObject({ killer: a.id, suicide: false, cause: 'void' });
    const c = w.actors[2]!;
    c.lastAttacker = a.id;
    c.lastAttackerTime = w.time - VOID_CREDIT_WINDOW - 0.5;
    killActor(w, c, -1, 'void');
    expect(a.frags).toBe(1);
    expect(c.frags).toBe(-1);
  });

  it('standings sort by frags desc, deaths asc, id asc and skip dummies', () => {
    const { world } = makeWorld([], { dummies: 1 });
    const b = world.addActor('bot', 'B', 2);
    const c = world.addActor('bot', 'C', 3);
    const a = world.actors[0]!;
    a.frags = 3; a.deaths = 2;
    b.frags = 3; b.deaths = 1;
    c.frags = 5; c.deaths = 9;
    expect(standings(world).map((x) => x.id)).toEqual([c.id, b.id, a.id]);
    expect(createMatchState().phase).toBe('countdown');
  });
});

describe('status: kill volume and respawns', () => {
  it('falling below killY kills with cause void', () => {
    const { world, player } = makeWorld([], { dummies: 0 });
    place(player, 40, 0, 40); // off the 60 m floor
    player.cmd.moveForward = 0;
    drain(world);
    let guard = 0;
    while (player.alive && guard++ < 400) world.step();
    expect(player.alive).toBe(false);
    const k = drain(world).find((e) => e.type === 'kill');
    expect(k).toMatchObject({ type: 'kill', victim: 0, cause: 'void', suicide: true });
    expect(player.frags).toBe(-1);
  });

  it('dummies respawn at home after DUMMY_RESPAWN_DELAY with a fresh loadout', () => {
    const w = protoWorld();
    run(w, 3 * SIM_HZ);
    const d = w.actors[1]!;
    d.pos.add(new Vector3(1, 0, 0)); // wandered off
    d.health = 3;
    killActor(w, d, 0, 'pulse');
    run(w, Math.round(DUMMY_RESPAWN_DELAY * SIM_HZ) - 2);
    expect(d.alive).toBe(false);
    run(w, 4);
    expect(d.alive).toBe(true);
    expect(d.health).toBe(100);
    expect(d.pos.x).toBeCloseTo(d.home.x, 9);
    expect(d.pos.z).toBeCloseTo(d.home.z, 9);
    expect(drain(w).some((e) => e.type === 'spawn' && e.actor === d.id)).toBe(true);
    expect(d.spawnProtectUntil).toBeGreaterThan(w.time);
  });

  it('player: fire respawns only after PLAYER_RESPAWN_MIN, otherwise automatically after PLAYER_RESPAWN_AUTO', () => {
    const w = protoWorld({ dummies: 0 });
    const p = w.actors[0]!;
    run(w, 3 * SIM_HZ);
    killActor(w, p, -1, 'world');
    p.cmd.firePressed = true;
    w.step(); // too early
    expect(p.alive).toBe(false);
    run(w, Math.round(PLAYER_RESPAWN_MIN * SIM_HZ));
    expect(p.alive).toBe(false);
    p.cmd.firePressed = true;
    w.step();
    expect(p.alive).toBe(true);
    expect(p.health).toBe(100);
    expect(p.rigOrigin.y).toBeCloseTo(p.pos.y, 9);
    expect(p.prevRigOrigin.distanceTo(p.rigOrigin)).toBe(0);

    killActor(w, p, -1, 'world');
    run(w, Math.round(PLAYER_RESPAWN_AUTO * SIM_HZ) - 2);
    expect(p.alive).toBe(false);
    run(w, 4);
    expect(p.alive).toBe(true);
  });

  it('nobody respawns while the match is frozen (ended)', () => {
    const w = protoWorld({ dummies: 0 });
    const p = w.actors[0]!;
    run(w, 3 * SIM_HZ);
    killActor(w, p, -1, 'world');
    w.match.phase = 'ended';
    run(w, 8 * SIM_HZ);
    expect(p.alive).toBe(false);
  });
});

describe('spawns', () => {
  it('never spawns on top of a living actor and never repeats the previous spawn', () => {
    const { world } = makeWorld([], { dummies: 0 }, {
      spawns: [
        { pos: [0, 0, 0], yawDeg: 0 }, { pos: [10, 0, 0], yawDeg: 0 }, { pos: [-10, 0, 0], yawDeg: 0 }, { pos: [0, 0, 10], yawDeg: 0 },
      ],
    });
    const blocker = world.addActor('bot', 'X', 1);
    respawnActor(world, blocker);
    const p = world.actors[0]!;
    const seen = new Set<number>();
    let prev = p.lastSpawn;
    for (let i = 0; i < 40; i++) {
      respawnActor(world, p);
      expect(p.lastSpawn).not.toBe(prev);
      prev = p.lastSpawn;
      seen.add(p.lastSpawn);
      expect(Math.hypot(p.pos.x - blocker.pos.x, p.pos.z - blocker.pos.z)).toBeGreaterThan(1.5);
    }
    expect(seen.size).toBeGreaterThanOrEqual(2);
  });

  it('faces the spawn yaw (player rig yaw + head yaw, bots aim)', () => {
    const { world, player } = makeWorld([], { dummies: 0 }, { spawns: [{ pos: [0, 0, 0], yawDeg: 90 }] });
    respawnActor(world, player);
    expect(player.rigYaw + player.cmd.headYaw).toBeCloseTo(Math.PI / 2, 9);
    const bot = world.addActor('bot', 'B', 1);
    respawnActor(world, bot);
    expect(bot.cmd.aimDir.x).toBeCloseTo(-1, 9);
    expect(bot.viewYaw).toBeCloseTo(Math.PI / 2, 9);
  });
});

describe('events and stubs', () => {
  it('drainEvents moves events out and clears the queue', () => {
    const w = protoWorld({ dummies: 0 });
    const out: GameEvent[] = [];
    w.drainEvents(out);
    expect(out.length).toBeGreaterThan(0);
    expect(w.events).toHaveLength(0);
    w.drainEvents(out);
  });

  it('subsystem entry points exist with their final signatures', () => {
    const { world, player } = makeWorld([], { dummies: 0 });
    expect(createPickupStates(world.map)).toEqual([]);
    expect(createPadStates(world.map)).toEqual([]);
    // weapons.ts is real since T1.7: giving a new weapon / ammo changes state
    expect(giveWeapon(player, 'rail', 5)).toBe(true);
    expect(giveAmmo(player, 'rail', 5)).toBe(true);
    expect(world.projectiles).toHaveLength(64);
    expect(world.projectiles.every((p) => !p.active)).toBe(true);
    // computeLaunch is the real formula: lands at the target (analytic check)
    const from = new Vector3(0, 0, 0), to = new Vector3(8, 3, -4);
    const v = computeLaunch(from, to, 1.5, 18, new Vector3());
    const T = v.y / 18 + Math.sqrt(2 * (3 + 1.5 - 3) / 18);
    expect(from.x + v.x * T).toBeCloseTo(8, 6);
    expect(from.z + v.z * T).toBeCloseTo(-4, 6);
    expect(from.y + v.y * T - 0.5 * 18 * T * T).toBeCloseTo(3, 6);
  });
});
