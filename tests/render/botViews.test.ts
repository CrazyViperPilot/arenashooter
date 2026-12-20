import { describe, expect, it } from 'vitest';
import { Group, Vector3 } from 'three';
import { BotAnimation } from '../../src/render/BotAnimation';
import { Actor } from '../../src/sim/Actor';
import { EventBus } from '../../src/core/events';
import type { World } from '../../src/sim/World';
import { BotViews, DEATH_TIME, deathFall, deathSink } from '../../src/render/BotViews';
import { weaponModelTriangles } from '../../src/render/viewmodels/weaponModels';
import { WEAPON_ORDER } from '../../src/core/types';
import {
  STRIDE_LENGTH, advancePhase, botPartTriangles, smoothFactor,
} from '../../src/render/BotViews';

describe('bot animation math', () => {
  it('phase advances one cycle per stride length and wraps', () => {
    const p = advancePhase(0, STRIDE_LENGTH, 0.5);
    expect(p).toBeCloseTo(Math.PI, 5);
    const w = advancePhase(6, 4, 1);
    expect(w).toBeGreaterThanOrEqual(0);
    expect(w).toBeLessThan(Math.PI * 2);
    expect(advancePhase(1, 0, 1)).toBe(1);
  });
  it('keeps staggered soles still at idle with flexed knees and a stationary phase', () => {
    const a = new Actor(3, 'bot', 'Idle', 1);
    a.grounded = true;
    const pose = new BotAnimation(a.id);
    pose.pose(a, a.pos, 0, 0);
    const phase = pose.phase;
    const targets = pose.feet.map(f => f.target.clone());
    expect(targets[0].z).toBeLessThan(targets[1].z);
    for (let i = 0; i < 120; i++) {
      pose.update(1 / 60);
      pose.pose(a, a.pos, 1 / 60, 0);
      expect(pose.phase).toBe(phase);
      pose.feet.forEach((f, j) => {
        expect(f.target.distanceTo(targets[j])).toBeLessThan(1e-6);
        expect(f.ik.bend).toBeGreaterThan(0.1);
        expect(f.lift).toBe(0);
      });
    }
  });
  it.each([[0, -5], [0, 5], [-5, 0], [5, 0], [3, -4]])('leans into movement (%i,%i) without turning aim', (x, z) => {
    const a = new Actor(0, 'bot', 'Mover', 1);
    a.grounded = true;
    const pose = new BotAnimation(a.id);
    pose.pose(a, a.pos, 0, 0);
    const v = new Vector3(x, 0, z);
    for (let i = 0; i < 90; i++) {
      a.pos.addScaledVector(v, 1 / 90);
      pose.pose(a, a.pos, 1 / 90, 0);
    }
    expect(pose.yaw).toBe(0);
    if (z) expect(pose.pitch * z).toBeGreaterThan(0);
    if (x) expect(pose.roll * x).toBeLessThan(0);
    expect(pose.feet[0].target.x).toBeGreaterThan(pose.feet[1].target.x);
  });
  it('smooth factor in [0,1) and budget holds', () => {
    expect(smoothFactor(30, 0)).toBe(0);
    expect(smoothFactor(30, 1)).toBeLessThan(1);
    expect(botPartTriangles()).toBeLessThanOrEqual(1500 - 600);
  });
});

describe('bot budgets and death collapse', () => {
  it('bot (parts + biggest held weapon) stays within the 1.5k target', () => {
    const worst = Math.max(...WEAPON_ORDER.map((id) => weaponModelTriangles(id)));
    expect(botPartTriangles() + worst).toBeLessThanOrEqual(1500);
  });
  it('collapse curves: fall eases 0 to 1, sink starts late and reaches depth', () => {
    expect(deathFall(DEATH_TIME)).toBe(0);
    expect(deathFall(0)).toBe(1);
    expect(deathFall(DEATH_TIME * 0.9)).toBeGreaterThan(0);
    expect(deathSink(DEATH_TIME * 0.5)).toBe(0);
    expect(deathSink(0)).toBeGreaterThan(0.5);
  });
  it('a dying bot is drawn for DEATH_TIME, onDeath fires once, respawn draws again', () => {
    const v = (x: number, y: number, z: number) => ({ x, y, z });
    const a = { id: 3, kind: 'bot', alive: true, prevPos: v(1, 0, 1), pos: v(1, 0, 1), vel: v(0, 0, 0), viewYaw: 0, viewPitch: 0, weapon: 'pulse', color: 0xff0000 };
    const world = { actors: [a] } as unknown as World;
    const parent = new Group();
    const views = new BotViews(parent, new EventBus());
    let deaths = 0;
    views.onDeath = () => deaths++;
    const count = (): number => (views as unknown as { torso: { count: number } }).torso.count;
    views.sync(world, 1);
    expect(count()).toBe(1);
    a.alive = false;
    views.sync(world, 1);
    expect(deaths).toBe(1);
    expect(count()).toBe(1); // collapsing
    for (let i = 0; i < 30; i++) { views.update(1 / 60); views.sync(world, 1); }
    expect(count()).toBe(1);
    for (let i = 0; i < 40; i++) { views.update(1 / 60); views.sync(world, 1); }
    expect(count()).toBe(0);
    expect(deaths).toBe(1);
    a.alive = true;
    views.sync(world, 1);
    expect(count()).toBe(1);
    views.dispose();
  });
});
