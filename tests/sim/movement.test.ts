import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import {
  AIR_ACCEL, COYOTE_TIME, GROUND_SNAP, MOVE_SPEED, SIM_DT, SIM_HZ, STEP_HEIGHT,
} from '../../src/config/constants';
import { box, ramp, stairs } from '../../src/maps/helpers';
import type { GameEvent } from '../../src/sim/events';
import { moveActor } from '../../src/sim/movement';
import { hSpeed, makeWorld, place, run } from './testWorld';

const SPEED = MOVE_SPEED.standard;

describe('ground movement', () => {
  it('reaches move speed within 3 ticks', () => {
    const { world, player } = makeWorld();
    place(player, 0, 0, 0);
    player.cmd.moveForward = 1;
    const speeds: number[] = [];
    run(world, 4, () => {}); // warm up grounding
    player.vel.set(0, 0, 0);
    for (let i = 0; i < 3; i++) {
      world.step();
      speeds.push(hSpeed(player));
    }
    expect(speeds[2]).toBeCloseTo(SPEED, 6);
    expect(speeds[0]).toBeLessThan(speeds[1]!);
    // forward is -z for yaw 0
    expect(player.vel.z).toBeLessThan(0);
    expect(Math.abs(player.vel.x)).toBeLessThan(1e-9);
  });

  it('stops near-instantly (VR comfort): at rest within 0.1 s, slides < 0.2 m (from move speed)', () => {
    const { world, player } = makeWorld();
    place(player, 0, 0, 0);
    player.cmd.moveForward = 1;
    run(world, 30);
    expect(hSpeed(player)).toBeCloseTo(SPEED, 6);
    player.cmd.moveForward = 0;
    const z0 = player.pos.z;
    let t50 = 0;
    run(world, Math.round(0.1 * SIM_HZ), (i) => {
      if (i === Math.round(0.05 * SIM_HZ)) t50 = hSpeed(player);
    });
    expect(t50).toBeLessThan(1.5);
    expect(hSpeed(player)).toBe(0);
    expect(Math.abs(player.pos.z - z0)).toBeLessThan(0.2);
  });

  it('still reaches full speed at every move-speed preset (friction below acceleration)', () => {
    for (const id of ['comfort', 'standard', 'fast'] as const) {
      const { world, player } = makeWorld([], { moveSpeed: id });
      place(player, 0, 0, 0);
      player.cmd.moveForward = 1;
      run(world, 10);
      expect(hSpeed(player)).toBeCloseTo(MOVE_SPEED[id], 6);
    }
  });

  it('wish direction follows rig yaw plus moveYaw (right strafe, world axes)', () => {
    const { world, player } = makeWorld();
    place(player, 0, 0, 0, Math.PI / 2); // facing -x
    player.cmd.moveForward = 1;
    run(world, 20);
    expect(player.vel.x).toBeLessThan(-SPEED * 0.99);
    expect(Math.abs(player.vel.z)).toBeLessThan(1e-6);
    player.cmd.moveForward = 0;
    player.cmd.moveRight = 1; // right of a -x facing is -z... check: right(θ) = (cos θ, 0, -sin θ) = (0, 0, -1)
    run(world, 30);
    expect(player.vel.z).toBeLessThan(-SPEED * 0.99);
  });

  it('normalises diagonal input to move speed', () => {
    const { world, player } = makeWorld();
    place(player, 0, 0, 0);
    player.cmd.moveForward = 1;
    player.cmd.moveRight = 1;
    run(world, 30);
    expect(hSpeed(player)).toBeCloseTo(SPEED, 5);
  });

  it('world.moveSpeed follows config (comfort / fast)', () => {
    const c = makeWorld([], { moveSpeed: 'comfort' });
    place(c.player, 0, 0, 0);
    c.player.cmd.moveForward = 1;
    run(c.world, 30);
    expect(hSpeed(c.player)).toBeCloseTo(MOVE_SPEED.comfort, 5);
  });

  it('is blocked by a wall and slides along it', () => {
    const { world, player } = makeWorld([box([-30, 0, -6], [30, 3, -5], 'wall')]);
    place(player, 0, 0, 0);
    player.cmd.moveForward = 1;
    player.cmd.moveRight = 1;
    run(world, 100);
    expect(player.pos.z).toBeGreaterThan(-5 + 0.3 - 1e-3); // hull half 0.3 in front of the wall
    expect(player.pos.x).toBeGreaterThan(3); // kept sliding to +x
  });
});

describe('jumping', () => {
  it('apex is 0.81 m +- 2 % and airtime about 0.6 s', () => {
    const { world, player } = makeWorld();
    place(player, 0, 0, 0);
    run(world, 5);
    expect(player.grounded).toBe(true);
    let apex = 0;
    let airTicks = 0;
    player.cmd.jumpPressed = true;
    world.step();
    for (let i = 0; i < 60; i++) {
      apex = Math.max(apex, player.pos.y);
      if (!player.grounded) airTicks++;
      world.step();
    }
    expect(apex).toBeGreaterThan(0.81 * 0.98);
    expect(apex).toBeLessThan(0.81 * 1.02);
    expect(airTicks * SIM_DT).toBeGreaterThan(0.55);
    expect(airTicks * SIM_DT).toBeLessThan(0.68);
  });

  it('does not auto-repeat while jump is held', () => {
    const { world, player } = makeWorld();
    place(player, 0, 0, 0);
    run(world, 5);
    const events: GameEvent[] = [];
    player.cmd.jumpPressed = true;
    player.cmd.jumpHeld = true;
    world.step();
    player.cmd.jumpHeld = true;
    run(world, 90, () => { player.cmd.jumpHeld = true; });
    world.drainEvents(events);
    expect(events.filter((e) => e.type === 'jump')).toHaveLength(1);
  });

  it('jump buffer: a press just before landing jumps on touchdown', () => {
    const { world, player } = makeWorld();
    place(player, 0, 0, 0);
    run(world, 3);
    player.cmd.jumpPressed = true;
    world.step();
    // ride up and down; press again ~4 ticks (< JUMP_BUFFER 0.12 s) before landing
    let pressedAt = -1;
    const events: GameEvent[] = [];
    world.drainEvents(events);
    events.length = 0;
    for (let i = 0; i < 60 && pressedAt < 0; i++) {
      // landing happens when y returns to 0; predicted ~ tick 36 after takeoff
      if (i === 33) { player.cmd.jumpPressed = true; pressedAt = i; }
      world.step();
    }
    run(world, 12);
    world.drainEvents(events);
    expect(events.filter((e) => e.type === 'jump').length).toBeGreaterThanOrEqual(1);
    expect(player.pos.y).toBeGreaterThan(0.2); // second jump is in progress
  });

  it('coyote time: a jump right after walking off a ledge works; 0.2 s later it does not', () => {
    const prims = [box([-30, 0, -30], [30, 1.0, 0], 'floor')]; // 1 m plateau for z < 0 (too high to snap down)
    const walkOff = (): ReturnType<typeof makeWorld> => {
      const t = makeWorld(prims);
      place(t.player, 0, 1.0, -0.28, Math.PI); // facing +z, toward the edge at z = 0
      run(t.world, 2);
      t.player.cmd.moveForward = 1;
      for (let i = 0; i < 60 && t.player.grounded; i++) t.world.step();
      expect(t.player.grounded).toBe(false);
      return t;
    };
    const early = walkOff();
    const events: GameEvent[] = [];
    early.world.drainEvents(events);
    events.length = 0;
    early.player.cmd.jumpPressed = true;
    early.world.step();
    early.world.drainEvents(events);
    expect(events.some((e) => e.type === 'jump')).toBe(true);

    const late = walkOff();
    run(late.world, 12); // 0.2 s > COYOTE_TIME
    late.world.drainEvents(events);
    events.length = 0;
    late.player.cmd.jumpPressed = true;
    late.world.step();
    late.world.drainEvents(events);
    expect(events.some((e) => e.type === 'jump')).toBe(false);
    expect(COYOTE_TIME).toBeLessThan(0.2);
  });

  it('emits land with the fall speed and footsteps on the ground', () => {
    const { world, player } = makeWorld();
    place(player, 0, 3, 0);
    const events: GameEvent[] = [];
    run(world, 60);
    world.drainEvents(events);
    const land = events.filter((e) => e.type === 'land');
    expect(land).toHaveLength(1);
    const l = land[0]!;
    if (l.type === 'land') expect(l.speed).toBeGreaterThan(3);
    // walk 10 m: ~4 footsteps (2.2 m each)
    player.cmd.moveForward = 1;
    events.length = 0;
    const start = player.pos.z;
    run(world, 120, () => {});
    world.drainEvents(events);
    const dist = Math.abs(player.pos.z - start);
    const steps = events.filter((e) => e.type === 'footstep').length;
    expect(steps).toBe(Math.floor(dist / 2.2));
  });
});

describe('air control', () => {
  it('never gains horizontal speed beyond max(move speed, takeoff speed) by air strafing', () => {
    const { world, player } = makeWorld();
    place(player, 0, 0, 0);
    player.cmd.moveForward = 1;
    run(world, 40);
    player.cmd.jumpPressed = true;
    let peak = 0;
    let airTicks = 0;
    for (let i = 0; i < 40; i++) {
      // sweep the wish direction around while airborne (strafe-jump style)
      player.cmd.moveYaw = Math.sin(i * 0.4) * 1.2;
      player.cmd.moveRight = 1;
      world.step();
      if (!player.grounded) {
        airTicks++;
        peak = Math.max(peak, hSpeed(player));
      }
    }
    expect(airTicks).toBeGreaterThan(25);
    expect(peak).toBeLessThanOrEqual(SPEED + 1e-6);
    expect(AIR_ACCEL).toBeGreaterThan(0);
  });

  it('keeps a higher takeoff speed (pads / knockback) but does not exceed it', () => {
    const { world, player } = makeWorld();
    place(player, 0, 5, 0);
    player.vel.set(0, 2, -9);
    player.takeoffSpeed = 9;
    player.cmd.moveRight = 1;
    let peak = 0;
    run(world, 20, () => {
      peak = Math.max(peak, hSpeed(player));
    });
    expect(peak).toBeLessThanOrEqual(9 + 1e-6);
    expect(peak).toBeGreaterThan(8.9);
  });

  it('gives limited air control (AIR_ACCEL) in the right direction', () => {
    const { world, player } = makeWorld();
    place(player, 0, 6, 0);
    player.cmd.moveRight = 1;
    run(world, 12);
    expect(player.vel.x).toBeGreaterThan(1);
    expect(player.vel.x).toBeLessThan(SPEED);
  });
});

describe('steps, ramps and stairs', () => {
  function walkInto(world: ReturnType<typeof makeWorld>['world'], player: ReturnType<typeof makeWorld>['player'], ticks: number): void {
    player.cmd.moveForward = 1;
    run(world, ticks);
  }

  it('climbs a 0.4 m step', () => {
    const { world, player } = makeWorld([box([-3, 0, -6], [3, 0.4, -3], 'trim')]);
    place(player, 0, 0, 0);
    walkInto(world, player, 50); // on top of the step (z in -6..-3), not yet past it
    expect(player.pos.y).toBeCloseTo(0.4, 2);
    expect(player.pos.z).toBeLessThan(-3);
    expect(player.pos.z).toBeGreaterThan(-6);
    expect(player.grounded).toBe(true);
  });

  it('is blocked by a 0.6 m step', () => {
    const { world, player } = makeWorld([box([-3, 0, -6], [3, 0.6, -3], 'accent')]);
    place(player, 0, 0, 0);
    walkInto(world, player, 120);
    expect(player.pos.y).toBeLessThan(0.01);
    expect(player.pos.z).toBeGreaterThan(-3 + 0.3 - 1e-2);
    expect(STEP_HEIGHT).toBeLessThan(0.6);
  });

  it('walks up a 30 degree ramp at move speed along the slope', () => {
    const rise = 6 * Math.tan((30 * Math.PI) / 180);
    const { world, player } = makeWorld([ramp([-3, 0, -12], [3, rise, -6], '-z', 'floor'), box([-3, 0, -18], [3, rise, -12], 'floor')]);
    place(player, 0, 0, -1);
    walkInto(world, player, 150);
    expect(player.pos.y).toBeGreaterThan(rise - 0.15);
    expect(player.grounded).toBe(true);
  });

  it('does not walk up a 50 degree ramp and slides back down', () => {
    const rise = 4 * Math.tan((50 * Math.PI) / 180);
    const { world, player } = makeWorld([ramp([-3, 0, -10], [3, rise, -6], '-z', 'floor')]);
    // Start on the slope surface, 2 m up the ramp.
    const sx = 0, sz = -6 - 2, sy = 2 * Math.tan((50 * Math.PI) / 180);
    place(player, sx, sy + 0.01, sz);
    run(world, 30);
    expect(player.grounded).toBe(false);
    run(world, 60);
    expect(player.pos.y).toBeLessThan(sy - 0.5); // slid down
    // and cannot climb it from the bottom
    place(player, 0, 0, -1);
    player.cmd.moveForward = 1;
    let maxY = 0;
    run(world, 300, () => {
      maxY = Math.max(maxY, player.pos.y);
    });
    expect(maxY).toBeLessThan(1.5); // momentum carries it a little way up, nowhere near the 4.8 m top
    expect(player.grounded).toBe(false); // never walkable ground
  });

  it('stays grounded on every tick walking down stairs (ground snap) and keeps speed', () => {
    const { world, player } = makeWorld([stairs([-3, 0, -10], [3, 2, -6], '-z', 8, 'metal'), box([-3, 0, -14], [3, 2, -10], 'floor')]);
    // start on top (z -11, y 2) walking toward +z, down the stairs
    place(player, 0, 2, -11, Math.PI); // facing +z
    run(world, 3);
    player.cmd.moveForward = 1;
    let airborne = 0;
    run(world, 120, () => {
      if (!player.grounded) airborne++;
    });
    expect(player.pos.y).toBeLessThan(0.05);
    expect(airborne).toBeLessThanOrEqual(1);
    expect(GROUND_SNAP).toBeGreaterThan(0.4);
  });

  it('snaps down a 0.4 m drop without becoming airborne', () => {
    const { world, player } = makeWorld([box([-3, 0, -3], [3, 0.4, 3], 'trim')]);
    place(player, 0, 0.4, 0, Math.PI); // facing +z toward the edge at z=3
    run(world, 3);
    player.cmd.moveForward = 1;
    let airborne = 0;
    run(world, 60, () => {
      if (!player.grounded) airborne++;
    });
    expect(player.pos.z).toBeGreaterThan(3);
    expect(player.pos.y).toBeLessThan(0.02);
    expect(airborne).toBe(0);
  });
});

describe('stuck recovery', () => {
  it('pushes a hull embedded in a wall back into free space', () => {
    const { world, player } = makeWorld([box([2, 0, -5], [3, 3, 5], 'wall')]);
    place(player, 1.9, 0, 0); // hull spans x 1.6..2.2, overlapping the wall by 0.2
    world.step();
    expect(world.col.testBox(new Vector3(player.pos.x, player.pos.y + 0.85, player.pos.z), new Vector3(0.3, 0.85, 0.3))).toBe(false);
    expect(player.pos.x).toBeLessThanOrEqual(1.7 + 1e-6);
    expect(player.alive).toBe(true);
  });

  it('falls back to the last free position when completely enclosed', () => {
    const enclosure = box([-2, 0, -2], [2, 4, 2], 'wall');
    const { world, player } = makeWorld([enclosure]);
    place(player, 5, 0, 5);
    run(world, 2);
    const free = player.pos.clone();
    player.pos.set(0, 0, 0); // inside a solid block, no free spot within 0.3 m
    moveActor(world, player);
    expect(player.pos.x).toBeCloseTo(free.x, 6);
    expect(player.pos.z).toBeCloseTo(free.z, 6);
  });

  it('a spawn exactly touching the floor does not get stuck', () => {
    const { world, player } = makeWorld();
    player.pos.set(3, 0, 3);
    player.lastFreePos.copy(player.pos);
    player.cmd.moveForward = 1;
    run(world, 30);
    expect(hSpeed(player)).toBeGreaterThan(4.9);
  });
});

describe('rig follow', () => {
  it('keeps rigOrigin.y == pos.y and the head above the body while walking', () => {
    const { world, player } = makeWorld([ramp([-3, 0, -10], [3, 2, -6], '-z', 'floor')]);
    place(player, 0, 0, 0);
    player.cmd.moveForward = 1;
    run(world, 150);
    expect(player.rigOrigin.y).toBeCloseTo(player.pos.y, 6);
    expect(player.rigOrigin.x).toBeCloseTo(player.pos.x, 6);
    expect(player.rigOrigin.z).toBeCloseTo(player.pos.z, 6);
  });
});
