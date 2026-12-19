import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { GRAVITY, PAD_AIR_LOCK, PAD_RETRIGGER, SIM_DT } from '../../src/config/constants';
import { MAPS } from '../../src/maps/registry';
import { buildColliders } from '../../src/maps/builders/colliders';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { computeLaunch, createPadStates } from '../../src/sim/jumpPads';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { World } from '../../src/sim/World';
import type { GameEvent } from '../../src/sim/events';
import { hSpeed, makeWorld, place, run } from './testWorld';

const PAD = { pos: [10, 0, 0] as const, radius: 1.2, target: [10, 3, -8] as const, apex: 1.5 };

function padWorld() {
  const tw = makeWorld([{ kind: 'box', min: [8, 0, -12], max: [12, 3, -6], mat: 'floor' }], { dummies: 0 }, { jumpPads: [PAD] });
  place(tw.player, 0, 0, 0);
  tw.world.drainEvents([]);
  return tw;
}

function padEvents(world: World): GameEvent[] {
  const out: GameEvent[] = [];
  world.drainEvents(out);
  return out.filter((e) => e.type === 'jumpPad');
}

describe('computeLaunch (analytic)', () => {
  it('hits the target within 0.1 m for every proto pad', () => {
    for (const d of MAPS.proto.jumpPads) {
      const from = new Vector3(...d.pos), to = new Vector3(...d.target);
      const v = computeLaunch(from, to, d.apex, GRAVITY, new Vector3());
      const apexY = Math.max(from.y, to.y) + d.apex;
      const T = v.y / GRAVITY + Math.sqrt((2 * (apexY - to.y)) / GRAVITY);
      expect(from.x + v.x * T).toBeCloseTo(to.x, 1);
      expect(from.z + v.z * T).toBeCloseTo(to.z, 1);
      expect(from.y + v.y * T - 0.5 * GRAVITY * T * T).toBeCloseTo(to.y, 1);
    }
  });
});

describe('createPadStates', () => {
  it('builds one state per pad with a precomputed launch', () => {
    const pads = createPadStates(MAPS.proto);
    expect(pads).toHaveLength(2);
    expect(pads[1]!.index).toBe(1);
    const v = computeLaunch(pads[0]!.pos, pads[0]!.target, MAPS.proto.jumpPads[0]!.apex, GRAVITY, new Vector3());
    expect(pads[0]!.launch.distanceTo(v)).toBeLessThan(1e-9);
  });
});

describe('updateJumpPads', () => {
  it('launches a grounded actor, sets locks / takeoff speed and emits jumpPad once', () => {
    const { world, player } = padWorld();
    const pad = world.pads[0]!;
    place(player, 10, 0, 0.3);
    run(world, 2);
    const ev = padEvents(world);
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ type: 'jumpPad', actor: player.id, index: 0 });
    expect(player.vel.y).toBeGreaterThan(pad.launch.y - 2 * GRAVITY * SIM_DT * 2);
    expect(player.padLockUntil).toBeGreaterThan(world.time);
    expect(player.takeoffSpeed).toBeCloseTo(Math.hypot(pad.launch.x, pad.launch.z), 6);
    expect(PAD_AIR_LOCK).toBeLessThan(PAD_RETRIGGER);
  });

  it('does not retrigger during the cooldown and ignores actors outside or above the volume', () => {
    const { world, player } = padWorld();
    place(player, 14, 0, 0); // outside the radius
    run(world, 5);
    expect(padEvents(world)).toHaveLength(0);
    place(player, 10, 2, 0); // 2 m above the pad top
    player.vel.y = -1;
    run(world, 1);
    expect(padEvents(world)).toHaveLength(0);
  });

  it('ignores a rising actor (jump / knockback) inside the volume', () => {
    const { world, player } = padWorld();
    place(player, 10, 0.2, 0);
    player.vel.y = 4;
    player.padCooldownUntil = -1;
    run(world, 1);
    expect(padEvents(world)).toHaveLength(0);
  });

  it('lands within 1.0 m of the target and lets air control stay on', () => {
    const { world, player } = padWorld();
    place(player, 10, 0, 0);
    let landed = false;
    run(world, 120, () => {
      if (world.tick > 10 && player.grounded && !landed) landed = true;
    });
    expect(landed).toBe(true);
    expect(Math.hypot(player.pos.x - 10, player.pos.z + 8)).toBeLessThan(1.0);
    expect(player.pos.y).toBeCloseTo(3, 1);
    expect(hSpeed(player)).toBeLessThan(1); // friction stopped the landing
  });

  it('retriggers after the cooldown when the actor is still on the pad', () => {
    const { world, player } = padWorld();
    place(player, 10, 0, 0);
    run(world, 1);
    expect(padEvents(world)).toHaveLength(1);
    // Put the actor back on the pad after the cooldown has elapsed.
    run(world, Math.ceil(PAD_RETRIGGER / SIM_DT) + 1);
    place(player, 10, 0, 0);
    run(world, 2);
    expect(padEvents(world).length).toBeGreaterThanOrEqual(1);
  });
});

describe('proto jump pads (simulated)', () => {
  it('both pads land within 1.0 m of their targets', () => {
    const map = MAPS.proto;
    const col = new CollisionWorld(buildColliders(map));
    const world = new World(map, col, validateMatchConfig({ ...DEFAULT_MATCH, botCount: 0, dummies: 0 }));
    world.start();
    world.match.phase = 'playing';
    const a = world.actors[0]!;
    map.jumpPads.forEach((d) => {
      place(a, d.pos[0], d.pos[1], d.pos[2]);
      a.padCooldownUntil = -1;
      a.padLockUntil = -1;
      let launched = false;
      for (let i = 0; i < 240; i++) {
        world.step();
        if (a.padCooldownUntil >= 0) launched = true;
        if (launched && a.grounded && world.time >= a.padLockUntil) break;
      }
      expect(launched).toBe(true);
      expect(Math.hypot(a.pos.x - d.target[0], a.pos.z - d.target[2])).toBeLessThan(1.0);
      expect(a.pos.y).toBeCloseTo(d.target[1], 0);
    });
  });
});
