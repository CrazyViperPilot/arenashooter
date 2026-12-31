import { describe, expect, it } from 'vitest';
import { Group, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { EventBus } from '../../src/core/events';
import { WEAPON_ORDER } from '../../src/core/types';
import { buildColliders } from '../../src/maps/builders/colliders';
import { box } from '../../src/maps/helpers';
import { MAPS } from '../../src/maps/registry';
import { BotAnimation } from '../../src/render/BotAnimation';
import { BotGround, Contact } from '../../src/render/BotGround';
import { ANKLE, BotLegIK, KNEE, SHIN, SOLE, THIGH } from '../../src/render/BotLegIK';
import { BotShadows } from '../../src/render/BotShadows';
import { BotViews } from '../../src/render/BotViews';
import { Actor } from '../../src/sim/Actor';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import type { GameEvent } from '../../src/sim/events';
import type { World } from '../../src/sim/World';

function runner(id = 1) {
  const a = new Actor(id, 'bot', 'Test', 1);
  a.alive = a.grounded = true;
  const pose = new BotAnimation(id);
  pose.pose(a, a.pos, 0, 0);
  function step(dt: number) {
    a.pos.addScaledVector(a.vel, dt);
    pose.update(dt);
    pose.pose(a, a.pos, dt, 0);
  }
  return { a, pose, step };
}

// Reconstruct the vertex shader's nested rigid transforms independently.
function ankle(ik: BotLegIK) {
  return ANKLE.clone().sub(KNEE).applyQuaternion(ik.knee).add(KNEE).applyQuaternion(ik.upper);
}

describe('articulated locomotion', () => {
  it('reaches lateral and staggered targets with forward knees, fixed lengths and level soles', () => {
    const ik = new BotLegIK();
    const hip = new Vector3(1, 0.8, 2);
    const boot = new Quaternion();
    for (const yaw of [-3.1, 0, 1.5, 3.1]) for (const z of [-0.28, 0, 0.28]) {
      const target = new Vector3(1.13, 0.22, 2 + z);
      ik.solve(hip, target, yaw, boot);
      const knee = KNEE.clone().applyQuaternion(ik.upper).add(hip);
      expect(knee.distanceTo(hip)).toBeCloseTo(THIGH, 6);
      expect(knee.distanceTo(target)).toBeCloseTo(SHIN, 6);
      expect(ankle(ik).add(hip).distanceTo(target)).toBeLessThan(1e-6);
      expect(ik.upper.clone().multiply(ik.knee).multiply(ik.ankle).angleTo(boot)).toBeLessThan(1e-6);
      expect(knee.clone().sub(hip.clone().lerp(target, 0.5)).dot(new Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)))).toBeGreaterThan(0);
    }
    for (const p of [hip, new Vector3(0, -40, 4), new Vector3(1, 0.81, 2)]) {
      ik.solve(hip, p, 0, boot);
      expect(ik.bend).toBeGreaterThan(0);
      expect(ik.bend).toBeLessThan(2.4);
      expect(ankle(ik).toArray().every(Number.isFinite)).toBe(true);
    }
  });

  it('tracks distance and elapsed time at 60/72/90/120 Hz with different deterministic starts', () => {
    const starts = [0, 1, 2, 3, 4, 5, 6].map(i => runner(i).pose.phase);
    expect(new Set(starts).size).toBe(7);
    const samples = [60, 72, 90, 120].map(hz => {
      const { a, pose, step } = runner();
      a.vel.set(3, 0, -4);
      for (let i = 0; i < hz * 2; i++) step(1 / hz);
      return pose;
    });
    for (const p of samples) {
      expect(p.phase).toBeCloseTo(samples[0].phase, 6);
      expect(p.pelvis.distanceTo(samples[0].pelvis)).toBeLessThan(0.005);
      expect(p.feet[0].target.distanceTo(samples[0].feet[0].target)).toBeLessThan(0.005);
    }
  });

  it('plants each sole in world space, lifts it in swing and settles after a stop', () => {
    const { a, pose, step } = runner();
    a.vel.z = -5;
    const locked = [0, 0], lifted = [0, 0];
    for (let i = 0; i < 180; i++) {
      const prev = pose.feet.map(f => f.locked ? f.target.clone() : null);
      step(1 / 90);
      pose.feet.forEach((f, j) => {
        if (i > 30 && f.locked && prev[j]) {
          expect(f.target.distanceTo(prev[j]!)).toBeLessThan(0.002);
          expect(f.target.y).toBeCloseTo(SOLE);
          locked[j]++;
        }
        if (f.lift > 0.16) lifted[j]++;
      });
    }
    expect(Math.min(...locked, ...lifted)).toBeGreaterThan(10);
    a.vel.z = 0;
    for (let i = 0; i < 50; i++) step(1 / 90);
    expect(pose.speed).toBeLessThan(0.001);
    expect(pose.feet[0].lift).toBeLessThan(0.001);
  });

  it('does not flip the hinge plane across sideways or backward travel', () => {
    const { a, pose, step } = runner();
    for (let i = 0; i < 360; i++) {
      const angle = i * Math.PI / 90;
      a.vel.set(5 * Math.sin(angle), 0, -5 * Math.cos(angle));
      const prev = pose.feet[0].boot.clone();
      step(1 / 90);
      expect(pose.feet[0].boot.angleTo(prev)).toBeLessThan(0.3);
      expect(pose.feet[0].ik.upper.toArray().every(Number.isFinite)).toBe(true);
    }
  });

  it('keeps the boot sole and toe on a ramp during stance at all four presentation rates', () => {
    const grid = new BotGround(MAPS.foundry, new CollisionWorld(buildColliders(MAPS.foundry)));
    for (const hz of [60, 72, 90, 120]) {
      const { a, pose } = runner();
      a.groundNormal.set(0, 1, 0.5).normalize();
      let plants = 0;
      for (let k = 0; k < hz; k++) {
        const run = 1 + 4 * k / hz;
        a.pos.set(-14, 0.5 * run + 0.151, -9 - run);
        pose.update(1 / hz);
        pose.pose(a, a.pos, 1 / hz, 0, grid);
        for (const f of pose.feet) {
          if (!f.locked) continue;
          const boot = f.ik.upper.clone().multiply(f.ik.knee).multiply(f.ik.ankle);
          const joint = ankle(f.ik).add(f.hip);
          for (const toe of [-0.217, 0.109]) {
            const v = new Vector3(0, -SOLE, toe).applyQuaternion(boot).add(joint);
            expect(v.y).toBeCloseTo((-9 - v.z) * 0.5, 5);
          }
          plants++;
        }
      }
      expect(plants).toBeGreaterThan(hz / 4);
    }
  });

  it('pauses stride on takeoff, tucks more on pads, extends before impact and absorbs actual fall speed', () => {
    const jump = (speed: number, pad = false) => {
      const { a, pose, step } = runner();
      const phase = pose.phase;
      a.grounded = false;
      a.vel.set(4, 5, 0);
      if (pad) pose.event({ type: 'jumpPad', actor: a.id, index: 0 });
      for (let i = 0; i < 20; i++) step(0.01);
      const lift = pose.feet[0].lift;
      a.vel.y = -speed;
      for (let i = 0; i < 20; i++) step(0.01);
      expect(pose.phase).toBe(phase);
      expect(pose.feet[0].lift).toBeLessThan(lift);
      a.grounded = true;
      a.vel.set(0, 0, 0);
      step(0.01);
      for (let i = 0; i < 7; i++) step(0.01);
      const impact = pose.compression;
      for (let i = 0; i < 36; i++) step(0.01);
      expect(pose.compression).toBe(0);
      return { lift, impact };
    };
    expect(jump(2).impact).toBeLessThan(jump(5).impact);
    expect(jump(5).impact).toBeLessThan(jump(18).impact);
    expect(jump(8, true).lift).toBeGreaterThan(jump(5).lift);
  });
});

describe('combat impulses', () => {
  it('responds only to shots with independent recovery and pump travel', () => {
    const kicks = WEAPON_ORDER.map(weapon => {
      const { a, step, pose } = runner();
      a.weapon = weapon;
      a.cmd.fireHeld = true;
      step(0.02);
      expect(pose.kick).toBe(0);
      pose.event({ type: 'fire', actor: a.id, weapon, origin: [0, 0, 0], dir: [0, 0, -1] });
      step(0.025);
      const peak = pose.kick;
      expect(peak).toBeGreaterThan(0);
      step(0.215);
      expect(pose.pump > 0).toBe(weapon === 'shotgun');
      expect(pose.kick > 0).toBe(weapon === 'rocket');
      step(0.25);
      expect(pose.kick + pose.pump).toBe(0);
      return peak;
    });
    expect(new Set(kicks).size).toBe(5);
    expect(kicks[1]).toBeGreaterThan(kicks[0]);
  });

  it('scales and caps directional hits, clearing accumulated impulses on respawn', () => {
    const hit = (amount: number, x: number, times = 1) => {
      const { a, pose, step } = runner();
      for (let i = 0; i < times; i++) pose.event({ type: 'damage', victim: 1, attacker: 0, cause: 'pulse',
        amount, health: 1, armor: 0, dir: [x, 0, 0], point: null });
      step(0.03);
      const roll = pose.roll;
      expect(pose.flash).toBeGreaterThan(0);
      pose.event({ type: 'spawn', actor: a.id, pos: [0, 0, 0] });
      pose.pose(a, a.pos, 0, 0);
      expect(pose.flash + pose.kick + pose.compression).toBe(0);
      expect(Math.abs(pose.roll)).toBeLessThanOrEqual(0.01);
      return roll;
    };
    expect(hit(8, 1)).toBeGreaterThan(hit(50, 1));
    expect(hit(50, -1)).toBeGreaterThan(0);
    expect(hit(100, 1, 80)).toBeCloseTo(hit(100, 1));
  });
});

describe('ground receivers and session ownership', () => {
  it('ignores invisible clips, solid starts and voids, selects the nearest deck and fades out with height', () => {
    const map = { ...MAPS.spire, prims: [
      box([-1, -1, -1], [1, 0, 1], 'floor'),
      box([-1, 0, -1], [1, 0.2, 1], 'wall', { visible: false }),
      box([-1, 1.3, -1], [1, 1.6, 1], 'metal'),
    ] };
    const grid = new BotGround(map, new CollisionWorld(buildColliders(map)));
    const shadows = new BotShadows(new Group()), hit = new Contact();
    grid.sample(0, 0, 0, hit);
    expect(hit.point.y).toBeCloseTo(0);
    shadows.add(hit, 0, 1);
    shadows.add(hit, 1, 1);
    shadows.add(hit, 3, 1);
    shadows.add(hit, 0, 0);
    expect(shadows.mesh.count).toBe(2);
    const alpha = shadows.mesh.geometry.attributes.strength;
    expect(alpha.getX(1)).toBeLessThan(alpha.getX(0));
    grid.sample(0, 1.05, 0, hit);
    expect(hit.brush).toBeNull();
    grid.sample(0, 1.7, 0, hit);
    expect(hit.point.y).toBeCloseTo(1.6);
    grid.sample(2, 0, 0, hit);
    expect(hit.brush).toBeNull();
    shadows.add(hit, 0, 1);
    expect(shadows.mesh.count).toBe(2);
    expect(shadows.mesh.material.depthWrite).toBe(false);
    expect(shadows.mesh.material.depthTest).toBe(true);
    shadows.dispose();
  });

  it('follows Slagworks incline and treads, and bounds the contact at the Void Spire edge', () => {
    const map = MAPS.foundry;
    const grid = new BotGround(map, new CollisionWorld(buildColliders(map)));
    const hit = new Contact(), shadows = new BotShadows(new Group());
    grid.sample(-14, 2, -13, hit);
    expect(hit.point.y).toBeCloseTo(2);
    shadows.add(hit, 2, 1);
    const m = new Matrix4();
    shadows.mesh.getMatrixAt(0, m);
    expect(new Vector3(0, 0.5, 0).applyMatrix4(m).y).toBeCloseTo(2.2465);
    grid.sample(-15.9, 3.7, 0, hit);
    expect(hit.stair).toBe(true);
    expect(hit.point.y).toBeCloseTo(3.75);
    grid.sample(-15.5, 3.9, 0, hit);
    expect(hit.point.y).toBeCloseTo(4);
    const spire = new BotGround(MAPS.spire, new CollisionWorld(buildColliders(MAPS.spire)));
    spire.place(23.6, 14, new Vector3(23.38, 0, 14), true, 0, 0, hit);
    expect(hit.point.x).toBeLessThanOrEqual(23.4);
    shadows.add(hit, 0, 1);
    expect(shadows.mesh.geometry.attributes.bounds.getZ(1)).toBeLessThan(1);
    shadows.dispose();
  });

  it('drops an airborne wreck onto the deck without moving the actor, then sinks and resets', () => {
    const { pose, a } = runner();
    const grid = new BotGround(MAPS.spire, new CollisionWorld(buildColliders(MAPS.spire)));
    a.pos.set(22, 1, 13);
    a.vel.y = -4;
    a.alive = a.grounded = false;
    pose.pose(a, a.pos, 1 / 90, 0.8, grid);
    const top = pose.pelvis.y;
    pose.pose(a, a.pos, 1 / 90, 0.32, grid);
    expect(pose.pelvis.y).toBeCloseTo(0.22, 4);
    expect(top).toBeGreaterThan(1.5);
    expect(pose.shadow).toBeLessThan(0.5);
    pose.pose(a, a.pos, 1 / 90, 0.01, grid);
    expect(pose.pelvis.y).toBeLessThan(0);
    expect(pose.shadow).toBe(0);
    expect(a.pos.toArray()).toEqual([22, 1, 13]);
    expect(a.vel.y).toBe(-4);
    pose.reset();
    a.grounded = a.alive = true;
    a.pos.y = 0;
    pose.pose(a, a.pos, 0, 0, grid);
    expect(pose.shadow).toBe(1);
    expect(pose.pelvis.y).toBeGreaterThan(0.8);
  });

  it('batches seven bots with five weapons and frees session buffers on each map', () => {
    const parent = new Group();
    const actors = Array.from({ length: 7 }, (_, i) => {
      const a = runner(i).a;
      a.weapon = WEAPON_ORDER[i % 5];
      return a;
    });
    for (const map of [MAPS.foundry, MAPS.reactor, MAPS.spire, MAPS.temple, MAPS.district, MAPS.archive, MAPS.caravan, MAPS.caldera, MAPS.meridian, MAPS.canyon, MAPS.academy]) {
      const world = { actors, map, col: new CollisionWorld(buildColliders(map)) } as World;
      const views = new BotViews(parent, new EventBus<GameEvent>(), world);
      for (const a of actors) a.pos.fromArray(map.spawns[a.id].pos);
      views.sync(world, 1);
      const meshes = parent.children as InstancedMesh[];
      expect(meshes.length).toBeLessThanOrEqual(12);
      expect(meshes.filter(m => m.count > 0).length).toBe(11);
      let disposed = 0;
      const blob = meshes.find(m => m.name === 'bot.contacts')!;
      for (const m of meshes) {
        expect(Array.from(m.instanceMatrix.array).every(Number.isFinite)).toBe(true);
        m.addEventListener('dispose', () => disposed++);
      }
      blob.geometry.addEventListener('dispose', () => disposed++);
      views.dispose();
      expect(parent.children).toHaveLength(0);
      expect(disposed).toBe(12);
    }
  });
});
