// M1 review feel check (TASKS T1.R): the tracked player on the real `proto` map — wall, ramp, stairs, 0.4 m / 0.6 m
// steps and a jump onto the 0.6 m step. Positions are checked against the map geometry (ARCHITECTURE §9.6, §7.2).
import { describe, expect, it } from 'vitest';
import { HULL_HALF_WIDTH, MOVE_SPEED, SIM_HZ } from '../../src/config/constants';
import { DEFAULT_MATCH, validateMatchConfig } from '../../src/config/match';
import { buildColliders } from '../../src/maps/builders/colliders';
import { proto } from '../../src/maps/proto';
import type { Actor } from '../../src/sim/Actor';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { World } from '../../src/sim/World';
import { place } from './testWorld';

// Yaw convention: 0 faces -Z, +PI/2 faces -X, -PI/2 faces +X, PI faces +Z.
const FACE_PLUS_X = -Math.PI / 2;
const FACE_MINUS_X = Math.PI / 2;
const FACE_PLUS_Z = Math.PI;

function protoWorld(): { world: World; player: Actor } {
  const col = new CollisionWorld(buildColliders(proto));
  const config = validateMatchConfig({ ...DEFAULT_MATCH, mapId: 'proto', botCount: 0, dummies: 0 });
  const world = new World(proto, col, config);
  world.start();
  world.match.phase = 'playing';
  const player = world.player();
  if (player === null) throw new Error('no player');
  return { world, player };
}

/** Steps until `done` or `maxTicks`; checks the rig invariants every tick. Returns the ticks run. */
function walk(world: World, p: Actor, maxTicks: number, done: () => boolean = () => false, each?: () => void): number {
  let i = 0;
  for (; i < maxTicks && !done(); i++) {
    p.cmd.moveForward = 1;
    each?.();
    world.step();
    // §6.3 invariant: the rig floor is the body's feet; with the head at the rig centre, rig xz == body xz.
    expect(p.rigOrigin.y).toBeCloseTo(p.pos.y, 9);
    expect(Math.hypot(p.rigOrigin.x - p.pos.x, p.rigOrigin.z - p.pos.z)).toBeLessThan(1e-6);
    expect(Number.isFinite(p.pos.x + p.pos.y + p.pos.z)).toBe(true);
  }
  return i;
}

describe('proto scenario (M1 feel check)', () => {
  it('walks into the south wall and stops flush against it', () => {
    const { world, player } = protoWorld();
    place(player, -3, 0, 12, FACE_PLUS_Z);
    walk(world, player, 2 * SIM_HZ);
    const wallZ = 14.5 - HULL_HALF_WIDTH;
    expect(player.pos.z).toBeLessThanOrEqual(wallZ);
    expect(player.pos.z).toBeGreaterThan(wallZ - 0.01);
    expect(player.pos.x).toBeCloseTo(-3, 6);
    expect(player.pos.y).toBeLessThan(0.02);
    expect(player.grounded).toBe(true);
    expect(Math.abs(player.vel.z)).toBeLessThan(0.1);
  });

  it('walks up the 26.6 degree ramp onto the 3 m platform without leaving the ground', () => {
    const { world, player } = protoWorld();
    place(player, -2, 0, -9, FACE_PLUS_X);
    walk(world, player, 30); // settle and reach speed on the floor
    let airborne = 0;
    let lastY = player.pos.y;
    const ticks = walk(world, player, 6 * SIM_HZ, () => player.pos.x >= 9, () => {
      if (!player.grounded) airborne++;
      // On the slope, the AABB rests on its leading bottom edge: feet y = slope height at x + half width.
      const x = player.pos.x;
      if (x > 0.5 && x < 5) expect(Math.abs(player.pos.y - (x + HULL_HALF_WIDTH) * 0.5)).toBeLessThan(0.05);
      expect(player.pos.y).toBeGreaterThanOrEqual(lastY - 1e-6);
      lastY = player.pos.y;
    });
    expect(ticks).toBeLessThan(6 * SIM_HZ);
    expect(airborne).toBe(0);
    expect(player.pos.y).toBeCloseTo(3, 1);
    expect(player.grounded).toBe(true);
    // Horizontal progress at (about) the walk speed projected onto the slope: 11 m in well under 3.5 s.
    expect(ticks / SIM_HZ).toBeLessThan(3.5);
    expect(Math.abs(player.pos.z + 9)).toBeLessThan(1e-6);
  });

  it('climbs the stairs (smooth ramp collider) to the 2 m ledge, grounded on every tick', () => {
    const { world, player } = protoWorld();
    place(player, -3, 0, 0, FACE_MINUS_X);
    walk(world, player, 5);
    let airborne = 0;
    walk(world, player, 5 * SIM_HZ, () => player.pos.x <= -10.5, () => {
      if (!player.grounded) airborne++;
    });
    expect(player.pos.x).toBeLessThanOrEqual(-10.5);
    expect(airborne).toBe(0);
    expect(player.pos.y).toBeCloseTo(2, 2);
    expect(player.grounded).toBe(true);
  });

  it('steps up onto the 0.4 m block but is blocked by the 0.6 m block', () => {
    const low = protoWorld();
    place(low.player, 3, 0, 8, FACE_PLUS_Z);
    walk(low.world, low.player, 2 * SIM_HZ, () => low.player.pos.z >= 11.5); // block spans z 10..13
    expect(low.player.pos.z).toBeGreaterThanOrEqual(11.5);
    expect(low.player.pos.y).toBeCloseTo(0.4, 2);
    expect(low.player.grounded).toBe(true);

    const high = protoWorld();
    place(high.player, 6, 0, 8, FACE_PLUS_Z);
    walk(high.world, high.player, 1.2 * SIM_HZ);
    expect(high.player.pos.y).toBeLessThan(0.02);
    expect(high.player.pos.z).toBeLessThanOrEqual(10 - HULL_HALF_WIDTH);
    expect(high.player.pos.z).toBeGreaterThan(10 - HULL_HALF_WIDTH - 0.01);
  });

  it('jumps onto the 0.6 m block from a run-up', () => {
    const { world, player } = protoWorld();
    place(player, 6, 0, 7, FACE_PLUS_Z);
    let jumped = false;
    let peak = 0;
    walk(world, player, 2 * SIM_HZ, () => player.grounded && player.pos.z >= 11.5, () => {
      if (!jumped && player.pos.z >= 8.6) {
        player.cmd.jumpPressed = true;
        player.cmd.jumpHeld = true;
        jumped = true;
      }
      peak = Math.max(peak, player.pos.y);
    });
    expect(jumped).toBe(true);
    expect(peak).toBeGreaterThan(0.6);
    expect(peak).toBeLessThan(0.6 + 0.82);
    expect(player.grounded).toBe(true);
    expect(player.pos.y).toBeCloseTo(0.6, 2);
    expect(player.pos.z).toBeGreaterThanOrEqual(11.5);
    expect(player.pos.z).toBeLessThan(13 - HULL_HALF_WIDTH);
    // Never faster than the move speed in the air (no jump speed gain).
    expect(Math.hypot(player.vel.x, player.vel.z)).toBeLessThanOrEqual(MOVE_SPEED.standard + 1e-6);
  });
});
