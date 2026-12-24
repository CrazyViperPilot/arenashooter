import { describe, expect, it } from 'vitest';
import { BufferGeometry, Group, InstancedMesh, Matrix4, Ray, Triangle, Vector3 } from 'three';
import { EventBus } from '../../src/core/events';
import { WEAPON_ORDER, type WeaponId } from '../../src/core/types';
import type { GameEvent } from '../../src/sim/events';
import type { World } from '../../src/sim/World';
import { botPartTriangles, BotViews, HIT_FLASH_TIME } from '../../src/render/BotViews';
import { buildBotWeapon, weaponModelTriangles } from '../../src/render/viewmodels/weaponModels';

function fixture() {
  const parent = new Group();
  const bus = new EventBus<GameEvent>();
  const views = new BotViews(parent, bus);
  const pos = new Vector3();
  const actor = {
    id: 1, kind: 'bot', alive: true, scale: 1, pos, prevPos: pos, vel: pos, viewYaw: 0, viewPitch: 0,
    weapon: 'pulse' as WeaponId, color: 0xff0000,
  };
  const sync = () => views.sync({ actors: [actor] } as unknown as World, 1);
  sync();
  return { sync, actor, bus, views, batches: parent.children as InstancedMesh[] };
}

function triangles(g: BufferGeometry, transform = new Matrix4(), stroke = 0): Triangle[] {
  const at = (i: number) => {
    const j = g.index!.getX(i);
    const v = new Vector3().fromBufferAttribute(g.attributes.position, j);
    if (stroke) v.z += stroke * g.attributes.forend.getX(j);
    return v.applyMatrix4(transform);
  };
  const out: Triangle[] = [];
  for (let i = 0; i < g.index!.count; i += 3) out.push(new Triangle(at(i), at(i + 1), at(i + 2)));
  return out;
}

// True surface contact, not just overlapping AABBs. Transform the weapon's
// edges into arm space and intersect the triangles at the end of the glove.
function touchesHand(arms: InstancedMesh, side: number, gun: InstancedMesh, stroke = 0): boolean {
  const hand = new Matrix4(), weapon = new Matrix4();
  arms.getMatrixAt(side, hand);
  gun.getMatrixAt(0, weapon);
  const palm = triangles(arms.geometry).filter(t => Math.max(t.a.z, t.b.z, t.c.z) < -0.42);
  const ray = new Ray(), hit = new Vector3();
  function crosses(a: Vector3, b: Vector3): boolean {
    ray.origin.copy(a);
    ray.direction.subVectors(b, a).normalize();
    return palm.some(t => ray.intersectTriangle(t.a, t.b, t.c, false, hit) && hit.distanceToSquared(a) <= a.distanceToSquared(b));
  }
  return triangles(gun.geometry, hand.invert().multiply(weapon), stroke).some(t =>
    crosses(t.a, t.b) || crosses(t.b, t.c) || crosses(t.c, t.a));
}

describe('instanced bot armour', () => {
  it('counts uploaded indices, including both limbs, with separate steel and paint on every lit part', () => {
    const { views, batches } = fixture();
    let count = 0;
    for (const batch of batches.slice(0, 5)) {
      const g = batch.geometry;
      count += g.index!.count / 3 * batch.count;
      expect(triangles(g).every(t => t.getArea() > 0)).toBe(true);
      if (g.attributes.normal) {
        const { finish, position, normal, uv } = g.attributes;
        const mask = new Set<number>();
        for (let i = 0; i < position.count; i++) {
          mask.add(finish.getX(i));
          expect(new Vector3().fromBufferAttribute(normal, i).length()).toBeCloseTo(1, 1);
        }
        expect(uv.count).toBe(position.count);
        expect(mask).toEqual(new Set([0, 1]));
      }
    }
    expect(count).toBe(botPartTriangles());
    expect(count).toBeLessThanOrEqual(900);
    views.dispose();
  });

  it.each(WEAPON_ORDER)('keeps both gloves on the %s and tracks aim through sudden turns', weapon => {
    const { actor, sync, views, batches } = fixture();
    actor.weapon = weapon;
    const gun = batches.find(m => m.geometry === buildBotWeapon(weapon).geometry)!;
    for (const pitch of [-0.9, 0, 0.9]) {
      actor.viewPitch = pitch;
      actor.viewYaw += 1.1;
      sync();
      expect(gun.count).toBe(1);
      const bore = new Matrix4();
      gun.getMatrixAt(0, bore);
      const yaw = actor.viewYaw;
      const aim = new Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
      expect(new Vector3(0, 0, -1).transformDirection(bore).dot(aim)).toBeCloseTo(1, 6);
      expect(touchesHand(batches[3], 0, gun)).toBe(true);
      expect(touchesHand(batches[3], 1, gun)).toBe(true);
    }
    expect(botPartTriangles() + weaponModelTriangles(weapon)).toBeLessThanOrEqual(1500);
    views.dispose();
  });

  it.each(WEAPON_ORDER)('holds both grips and bore through %s recoil, hit and recovery', weapon => {
    const { actor, sync, views, batches, bus } = fixture();
    actor.weapon = weapon;
    const gun = batches.find(m => m.geometry === buildBotWeapon(weapon).geometry)!;
    bus.emit({ type: 'fire', actor: actor.id, weapon, origin: [0, 0, 0], dir: [0, 0, -1] });
    bus.emit({ type: 'damage', victim: actor.id, attacker: 0, cause: 'pulse', amount: 25, health: 75, armor: 0, dir: [1, 0, 0], point: null });
    for (const dt of [0.026, 0.214, 0.25]) {
      actor.viewPitch += 0.23;
      actor.viewYaw -= 0.33;
      views.update(dt);
      sync();
      const stroke = weapon === 'shotgun' ? (views as unknown as { pump: Float32Array }).pump[0] : 0;
      if (weapon === 'shotgun' && dt === 0.214) expect(stroke).toBeCloseTo(0.064, 5);
      const m = new Matrix4();
      gun.getMatrixAt(0, m);
      const yaw = actor.viewYaw, pitch = actor.viewPitch;
      const aim = new Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
      expect(new Vector3(0, 0, -1).transformDirection(m).dot(aim)).toBeCloseTo(1, 6);
      expect(touchesHand(batches[3], 0, gun, stroke)).toBe(true);
      expect(touchesHand(batches[3], 1, gun, stroke)).toBe(true);
    }
    views.dispose();
  });

  it('flashes and darkens neutral steel and painted limbs together', () => {
    const { actor, sync, views, bus, batches } = fixture();
    const response = batches[0].geometry.attributes.response;
    const limbs = batches[3].geometry.attributes.response;
    bus.emit({ type: 'damage', victim: actor.id, attacker: 0, cause: 'pulse', amount: 1, health: 99, armor: 0, dir: null, point: null });
    sync();
    expect(response.getX(0)).toBeCloseTo(1);
    expect(limbs.getX(0)).toBeCloseTo(1);
    actor.alive = false;
    sync();
    views.update(HIT_FLASH_TIME + 0.3);
    sync();
    expect(response.getX(0)).toBe(0);
    expect(response.getY(0)).toBeCloseTo(0.25);
    expect(limbs.getY(0)).toBeCloseTo(0.25);
    views.dispose();
  });

  it('a giant is the same fighter scaled about the feet, weapon and muzzle included, and red', () => {
    const { actor, sync, views, batches } = fixture();
    actor.pos.set(3, 1, -2);
    sync();
    const small = batches.filter((b) => b.count > 0).map((b) => { const m = new Matrix4(); b.getMatrixAt(0, m); return m; });
    const muzzle = new Vector3(), grown = new Vector3();
    expect(views.getMuzzleWorld(1, muzzle)).toBe(true);
    actor.scale = 1.25;
    sync();
    batches.filter((b) => b.count > 0).forEach((b, i) => {
      const m = new Matrix4(), want = small[i]!.clone().premultiply(new Matrix4().makeTranslation(-3, -1, 2)).premultiply(new Matrix4().makeScale(1.25, 1.25, 1.25)).premultiply(new Matrix4().makeTranslation(3, 1, -2));
      b.getMatrixAt(0, m);
      m.elements.forEach((v, k) => expect(v).toBeCloseTo(want.elements[k]!, 4));
    });
    views.getMuzzleWorld(1, grown);
    expect(grown.sub(actor.pos).length()).toBeCloseTo(muzzle.sub(actor.pos).length() * 1.25, 4);
    views.dispose();
  });
});
