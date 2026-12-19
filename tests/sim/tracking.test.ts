import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { forwardFromYaw } from '../../src/core/math';
import { box } from '../../src/maps/helpers';
import { followRig, placeRigAtSpawn, resolveView } from '../../src/sim/tracking';
import { makeWorld, place, run } from './testWorld';

/** World position of the tracked head for the actor's current rig and `cmd.head`. */
function headWorld(a: { rigOrigin: Vector3; rigYaw: number; cmd: { head: Vector3 } }): Vector3 {
  const c = Math.cos(a.rigYaw), s = Math.sin(a.rigYaw);
  const h = a.cmd.head;
  return new Vector3(a.rigOrigin.x + c * h.x + s * h.z, 0, a.rigOrigin.z - s * h.x + c * h.z);
}

describe('snap and smooth turn', () => {
  it('snap turn pivots around the head and does not interpolate', () => {
    const { world, player } = makeWorld();
    place(player, 0, 0, 0);
    player.cmd.head.set(0.4, 1.6, -0.3); // standing away from the tracking origin
    player.cmd.headYaw = 0;
    run(world, 2);
    const before = headWorld(player);
    const yawBefore = player.rigYaw;
    player.cmd.turnDelta = -Math.PI / 4;
    player.cmd.snapTurn = true;
    world.step();
    const after = headWorld(player);
    expect(player.rigYaw).toBeCloseTo(yawBefore - Math.PI / 4, 9);
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(after.z).toBeCloseTo(before.z, 9);
    expect(player.prevRigYaw).toBe(player.rigYaw);
    expect(player.prevRigOrigin.distanceTo(player.rigOrigin)).toBe(0);
    // the body stays under the head
    expect(player.pos.x).toBeCloseTo(after.x, 3);
    expect(player.pos.z).toBeCloseTo(after.z, 3);
  });

  it('smooth turn keeps the previous rig state for interpolation', () => {
    const { world, player } = makeWorld();
    place(player, 0, 0, 0);
    player.cmd.head.set(0.4, 1.6, 0);
    run(world, 2);
    const yawBefore = player.rigYaw;
    player.cmd.turnDelta = 0.05;
    player.cmd.snapTurn = false;
    world.step();
    expect(player.prevRigYaw).toBeCloseTo(yawBefore, 12);
    expect(player.rigYaw).toBeCloseTo(yawBefore + 0.05, 12);
  });

  it('turning is allowed in the countdown (frozen) phase', () => {
    const { world, player } = makeWorld();
    world.match.phase = 'countdown';
    place(player, 0, 0, 0);
    player.cmd.turnDelta = 0.3;
    world.step();
    expect(player.rigYaw).toBeCloseTo(0.3, 9);
  });
});

describe('roomscale', () => {
  it('the body follows physical walking (head offset from the body)', () => {
    const { world, player } = makeWorld();
    place(player, 0, 0, 0);
    run(world, 2);
    player.cmd.head.set(0.5, 1.6, 0);
    world.step();
    expect(player.pos.x).toBeCloseTo(0.5, 6);
    expect(player.eyePos.x).toBeCloseTo(0.5, 6);
    // rig follows the body: head stays above it
    expect(player.rigOrigin.x).toBeCloseTo(0, 6);
  });

  it('is blocked by a wall: the body stops and the rig is pushed so the head stays out of the wall', () => {
    const { world, player } = makeWorld([box([2, 0, -10], [3, 3, 10], 'wall')]);
    place(player, 0, 0, 0);
    run(world, 2);
    // Head walks 2.5 m toward +x (physically), in steps below the 2 m recenter limit.
    for (let i = 1; i <= 25; i++) {
      player.cmd.head.set(0.1 * i, 1.6, 0);
      world.step();
    }
    expect(player.pos.x).toBeLessThanOrEqual(2 - 0.3 + 1e-6);
    expect(player.pos.x).toBeGreaterThan(1.6);
    const head = headWorld(player);
    expect(head.x).toBeCloseTo(player.pos.x, 5); // head held back above the body
    expect(player.eyePos.x).toBeCloseTo(player.pos.x, 5);
    // rig moved backwards by the part the body could not follow
    expect(player.rigOrigin.x).toBeLessThan(-0.5);
  });

  it('a head jump larger than 2 m moves the rig, not the body', () => {
    const { world, player } = makeWorld();
    place(player, 0, 0, 0);
    run(world, 2);
    const posBefore = player.pos.clone();
    player.cmd.head.set(3.0, 1.6, 0);
    world.step();
    expect(player.pos.distanceTo(posBefore)).toBeLessThan(1e-6);
    expect(player.rigOrigin.x).toBeCloseTo(-3.0, 6);
    expect(player.prevRigOrigin.x).toBeCloseTo(player.rigOrigin.x, 9); // no interpolation smear
    expect(headWorld(player).x).toBeCloseTo(0, 6);
  });

  it('a dead player does not drag the body', () => {
    const { world, player } = makeWorld();
    place(player, 0, 0, 0);
    run(world, 2);
    player.alive = false;
    player.respawnAt = 1e9;
    player.cmd.head.set(1.0, 1.6, 0);
    world.step();
    expect(player.pos.x).toBe(0);
    expect(player.eyePos.x).toBeCloseTo(1.0, 6); // the view still follows the head
  });
});

describe('view resolution', () => {
  it('aim transform: rig yaw rotates tracking-space aim into world space', () => {
    const { world, player } = makeWorld();
    place(player, 2, 0, 3, Math.PI / 2);
    run(world, 1);
    player.cmd.aimOrigin.set(0.2, 1.3, -0.1);
    player.cmd.aimDir.set(0, 0, -1);
    world.step();
    const f = forwardFromYaw(player.rigYaw, new Vector3());
    expect(player.aimDir.x).toBeCloseTo(f.x, 9);
    expect(player.aimDir.z).toBeCloseTo(f.z, 9);
    expect(player.viewYaw).toBeCloseTo(Math.PI / 2, 9);
    expect(player.viewPitch).toBeCloseTo(0, 9);
    // aimOrigin = rigOrigin + R * (aimOrigin) with y from the rig floor
    const c = Math.cos(player.rigYaw), s = Math.sin(player.rigYaw);
    expect(player.aimOrigin.x).toBeCloseTo(player.rigOrigin.x + c * 0.2 + s * -0.1, 9);
    expect(player.aimOrigin.z).toBeCloseTo(player.rigOrigin.z - s * 0.2 + c * -0.1, 9);
    expect(player.aimOrigin.y).toBeCloseTo(player.pos.y + 1.3, 9);
  });

  it('pitch is read from the aim direction and height offset lifts eye and aim', () => {
    const { world, player } = makeWorld();
    place(player, 0, 0, 0);
    run(world, 1);
    player.cmd.aimDir.set(0, Math.sin(0.5), -Math.cos(0.5));
    player.cmd.heightOffset = 0.2;
    player.cmd.head.set(0, 1.6, 0);
    player.cmd.aimOrigin.set(0, 1.6, 0);
    world.step();
    expect(player.viewPitch).toBeCloseTo(0.5, 9);
    expect(player.eyeHeight).toBeCloseTo(1.8, 9);
    expect(player.eyePos.y).toBeCloseTo(player.pos.y + 1.8, 9);
    expect(player.aimOrigin.y).toBeCloseTo(player.pos.y + 1.8, 9);
    expect(player.heightOffset).toBeCloseTo(0.2, 12);
  });

  it('clamps the tracked eye height to the player range', () => {
    const { world, player } = makeWorld();
    place(player, 0, 0, 0);
    player.cmd.head.set(0, 0.3, 0);
    world.step();
    expect(player.eyeHeight).toBeCloseTo(0.9, 9);
    player.cmd.head.set(0, 5, 0);
    world.step();
    expect(player.eyeHeight).toBeCloseTo(2.0, 9);
  });

  it('bots and dummies: eye at 1.6 m, aim from the world-space command', () => {
    const { world } = makeWorld([], { dummies: 1 });
    const dummy = world.actors[1]!;
    expect(dummy.kind).toBe('dummy');
    dummy.cmd.aimDir.set(0, 2, 0); // not unit, pointing up
    resolveView(world, dummy, false);
    expect(dummy.eyePos.y).toBeCloseTo(dummy.pos.y + 1.6, 9);
    expect(dummy.aimOrigin.distanceTo(dummy.eyePos)).toBe(0);
    expect(dummy.aimDir.length()).toBeCloseTo(1, 9);
    expect(dummy.viewPitch).toBeCloseTo(Math.PI / 2, 9);
  });
});

describe('spawn placement', () => {
  it('puts the current head above the spawn point, facing the spawn yaw', () => {
    const { player } = makeWorld();
    player.cmd.head.set(0.7, 1.6, -0.4);
    player.cmd.headYaw = 0.3;
    placeRigAtSpawn(player, new Vector3(4, 1, -2), Math.PI / 3);
    const head = headWorld(player);
    expect(head.x).toBeCloseTo(4, 9);
    expect(head.z).toBeCloseTo(-2, 9);
    expect(player.rigOrigin.y).toBe(1);
    expect(player.rigYaw + player.cmd.headYaw).toBeCloseTo(Math.PI / 3, 9);
    expect(player.prevRigOrigin.distanceTo(player.rigOrigin)).toBe(0);
    expect(player.prevRigYaw).toBe(player.rigYaw);
  });

  it('followRig adds the displacement', () => {
    const { player } = makeWorld();
    player.rigOrigin.set(1, 2, 3);
    followRig(player, new Vector3(0.5, 0, -0.25));
    expect(player.rigOrigin.toArray()).toEqual([1.5, 2, 2.75]);
  });
});
