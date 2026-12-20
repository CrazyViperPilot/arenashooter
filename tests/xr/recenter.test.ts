// XR recenter (reference-space `reset`) handling, T5.3: the rig absorbs the head jump, the body does not move, the world
// heading is kept. Covers the pure `applyRecenter` math, the PlayerCommandBuilder hand-off (incl. across a pause) and the
// real sim on `proto` (compare: without the fix a 1 m head jump drags the body 1 m).
import { describe, expect, it } from 'vitest';
import { PlayerCommandBuilder } from '../../src/app/playerCommand';
import { DEFAULT_SETTINGS } from '../../src/config/settings';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { createInputActions } from '../../src/input/InputActions';
import { buildColliders } from '../../src/maps/builders/colliders';
import { proto } from '../../src/maps/proto';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { createCommand } from '../../src/sim/ActorCommand';
import { World } from '../../src/sim/World';
import { applyRecenter } from '../../src/xr/PlayerRig';
import { Quaternion, Vector3 } from 'three';
import { place } from '../sim/testWorld';

function worldHead(rigX: number, rigZ: number, rigYaw: number, hx: number, hz: number): [number, number] {
  const c = Math.cos(rigYaw), s = Math.sin(rigYaw);
  return [rigX + c * hx + s * hz, rigZ - s * hx + c * hz];
}

describe('applyRecenter', () => {
  it('keeps the world head position and the world heading', () => {
    const a = { rigOrigin: new Vector3(3, 1, -2), prevRigOrigin: new Vector3(), rigYaw: 0.7, prevRigYaw: 0, heightOffset: 0, grounded: true };
    const d = { oldX: 0.6, oldZ: -0.4, oldYaw: 1.1, newX: 0.05, newZ: 0.02, newYaw: 0.1 };
    const before = worldHead(a.rigOrigin.x, a.rigOrigin.z, a.rigYaw, d.oldX, d.oldZ);
    const headingBefore = a.rigYaw + d.oldYaw;
    applyRecenter(a, d);
    const after = worldHead(a.rigOrigin.x, a.rigOrigin.z, a.rigYaw, d.newX, d.newZ);
    expect(after[0]).toBeCloseTo(before[0], 9);
    expect(after[1]).toBeCloseTo(before[1], 9);
    expect(a.rigYaw + d.newYaw).toBeCloseTo(headingBefore, 9);
    expect(a.rigOrigin.y).toBe(1);
    expect(a.prevRigOrigin.x).toBe(a.rigOrigin.x);
    expect(a.prevRigYaw).toBe(a.rigYaw);
  });
  it('is a no-op for an identity recenter', () => {
    const a = { rigOrigin: new Vector3(1, 0, 1), prevRigOrigin: new Vector3(1, 0, 1), rigYaw: -2, prevRigYaw: -2, heightOffset: 0, grounded: true };
    applyRecenter(a, { oldX: 0.3, oldZ: 0.1, oldYaw: 0.5, newX: 0.3, newZ: 0.1, newYaw: 0.5 });
    expect(a.rigOrigin.x).toBeCloseTo(1, 9);
    expect(a.rigOrigin.z).toBeCloseTo(1, 9);
    expect(a.rigYaw).toBeCloseTo(-2, 9);
  });
});

function headFrame(a: ReturnType<typeof createInputActions>, x: number, z: number, yaw: number): void {
  a.head.valid = true;
  a.head.position.set(x, 1.6, z);
  a.head.quaternion.copy(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw));
}

describe('PlayerCommandBuilder recenter hand-off', () => {
  it('reports the head pose change once, after the first post-event head sample', () => {
    const b = new PlayerCommandBuilder(() => DEFAULT_SETTINGS);
    const a = createInputActions();
    const cmd = createCommand();
    headFrame(a, 0.5, 0.2, 0.4);
    b.accumulate(a);
    b.writeTo(cmd);
    expect(b.takeRecenter()).toBeNull();
    b.markRecenter();
    b.writeTo(cmd); // a tick before the next frame's sample: still the old pose
    expect(b.takeRecenter()).toBeNull();
    headFrame(a, 0, 0, 0);
    b.accumulate(a);
    b.writeTo(cmd);
    const d = b.takeRecenter()!;
    expect(d).not.toBeNull();
    expect(d.oldX).toBeCloseTo(0.5);
    expect(d.oldZ).toBeCloseTo(0.2);
    expect(d.oldYaw).toBeCloseTo(0.4);
    expect(d.newX).toBe(0);
    expect(d.newYaw).toBeCloseTo(0);
    b.writeTo(cmd);
    expect(b.takeRecenter()).toBeNull();
  });

  it('survives a pause (no accumulate while paused): applied on the first sample after resume', () => {
    const b = new PlayerCommandBuilder(() => DEFAULT_SETTINGS);
    const a = createInputActions();
    const cmd = createCommand();
    headFrame(a, 0.2, 0, 0);
    b.accumulate(a);
    b.writeTo(cmd);
    b.markRecenter();
    expect(b.takeRecenter()).toBeNull();
    headFrame(a, 0, 0, 0);
    b.accumulate(a);
    b.writeTo(cmd);
    expect(b.takeRecenter()).not.toBeNull();
  });
});

describe('recenter in the sim (proto)', () => {
  function setup() {
    const col = new CollisionWorld(buildColliders(proto));
    const world = new World(proto, col, validateMatchConfig({ ...DEFAULT_MATCH, mapId: 'proto', botCount: 0, dummies: 0 }));
    world.start();
    world.match.phase = 'playing';
    const p = world.player()!;
    place(p, -3, 0, 5, 0);
    return { world, p };
  }

  it('a 1 m head jump without the fix drags the body (documents the bug), with applyRecenter it does not', () => {
    for (const fix of [false, true]) {
      const { world, p } = setup();
      p.cmd.head.set(0, 1.6, 0);
      p.cmd.headYaw = 0;
      world.step();
      const x0 = p.pos.x, z0 = p.pos.z;
      const yawWorld0 = p.rigYaw + p.cmd.headYaw;
      // recenter: tracking origin moves 1 m, heading changes 0.8 rad
      const old = { x: p.cmd.head.x, z: p.cmd.head.z, yaw: p.cmd.headYaw };
      p.cmd.head.set(-1, 1.6, 0.3);
      p.cmd.headYaw = -0.8;
      if (fix) applyRecenter(p, { oldX: old.x, oldZ: old.z, oldYaw: old.yaw, newX: -1, newZ: 0.3, newYaw: -0.8 });
      world.step();
      const moved = Math.hypot(p.pos.x - x0, p.pos.z - z0);
      if (fix) {
        expect(moved).toBeLessThan(1e-6);
        expect(p.rigYaw + p.cmd.headYaw).toBeCloseTo(yawWorld0, 6); // same world heading
      } else {
        expect(moved).toBeGreaterThan(0.5);
      }
    }
  });
});
