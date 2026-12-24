import { describe, expect, it } from 'vitest';
import { WEAPON_ORDER } from '../../src/core/types';
import { Beams, type BeamStyle } from '../../src/render/effects/Beams';
import {
  buildBotWeapon,
  buildPickupModel,
  buildViewmodel,
  WEAPON_MUZZLE,
  weaponModelTriangles,
} from '../../src/render/viewmodels/weaponModels';
import { Object3D, PerspectiveCamera, Raycaster, Scene, Vector3 } from 'three';
import { EventBus } from '../../src/core/events';
import { Viewmodel, XR_OFFSET, XR_PITCH } from '../../src/render/viewmodels/Viewmodel';
import { GRIP_RAKE } from '../../src/render/viewmodels/weaponModels';
import { VARIANTS } from '../../src/config/variants';
import type { World } from '../../src/sim/World';

describe('weaponModels', () => {
  it('viewmodels stay within 4k tris, pickup/bot LOD within 600', () => {
    for (const id of WEAPON_ORDER) {
      const full = weaponModelTriangles(id, 'full');
      const lod = weaponModelTriangles(id);
      expect(full).toBeGreaterThan(lod);
      expect(full).toBeLessThanOrEqual(4000);
      expect(lod).toBeGreaterThan(0);
      expect(lod).toBeLessThanOrEqual(600);
      expect(full).toBeLessThanOrEqual(1500); // detailed, but far under the 4k budget
      // split viewmodel parts add up to the full model
      const sum = (['body', 'glow', 'pump', 'mag', 'charge'] as const).reduce((a, w) => a + weaponModelTriangles(id, w), 0);
      expect(sum).toBe(full);
      expect(buildPickupModel(id).geometry.getAttribute('color')).toBeDefined();
      expect(buildBotWeapon(id).geometry).toBe(buildPickupModel(id).geometry);
    }
  });

  it('keeps the launcher bore open through all three collars in both meshes', () => {
    const [, height, tip] = WEAPON_MUZZLE.rocket;
    for (const model of [buildViewmodel('rocket').root, buildPickupModel('rocket')]) {
      const probe = (x: number) => {
        const ray = new Raycaster(new Vector3(x, height, tip - 0.1), new Vector3(0, 0, 1));
        return ray.intersectObject(model, true)[0].point.z - tip;
      };
      expect(probe(0.064)).toBeCloseTo(0, 5);
      expect(probe(0.006)).toBeGreaterThan(0.15);
      expect(probe(0.006)).toBeLessThan(0.17);
    }
  });

  it('marks both sliding pieces and keeps the shotgun barrels fixed in the shared LOD', () => {
    const g = buildBotWeapon('shotgun').geometry;
    const pos = g.getAttribute('position'), mask = g.getAttribute('forend');
    const sliding = new Set<number>();
    for (let i = 0; i < pos.count; i++) {
      if (mask.getX(i)) sliding.add(Math.round(pos.getZ(i) * 1000));
      if (pos.getZ(i) < -0.4) expect(mask.getX(i)).toBe(0);
    }
    expect(sliding).toEqual(new Set([-390, -230, -387, -375]));
  });

  it('builds distinct viewmodels with muzzle and per-weapon animated parts', () => {
    const tris = new Set<number>();
    for (const id of WEAPON_ORDER) {
      const vm = buildViewmodel(id);
      expect(vm.muzzle.position.z).toBe(WEAPON_MUZZLE[id][2]);
      expect(vm.root.children).toContain(vm.muzzle);
      expect(!!vm.pump).toBe(id === 'shotgun');
      expect(!!vm.mag).toBe(id === 'pulse');
      expect(!!vm.charge).toBe(id === 'rail');
      tris.add(weaponModelTriangles(id, 'full'));
    }
    expect(tris.size).toBe(WEAPON_ORDER.length);
  });
});

describe('viewmodel grip / aim', () => {
  const slot = { mag: 10, reserve: 10 };
  const fakeWorld = (weapon: string): World =>
    ({
      variant: VARIANTS.classic,
      player: () => ({
        id: 0,
        alive: true,
        weapon,
        weaponPhase: 'idle',
        weapons: { pulse: slot, shotgun: slot, plasma: slot, rocket: slot, rail: slot },
      }),
    }) as unknown as World;

  it('reattaches between independently posed rays without changing the local muzzle', () => {
    const vm = new Viewmodel(new EventBus());
    const rays = [new Object3D(), new Object3D()];
    const muzzle = new Vector3();
    for (const id of WEAPON_ORDER) {
      vm.sync(fakeWorld(id), 1);
      for (const [i, ray] of rays.entries()) {
        ray.position.set(i ? -0.24 : 0.24, 1.21, -0.23);
        ray.rotation.set(0.26, i ? 0.31 : -0.31, -0.14);
        vm.detach();
        vm.attachToController(ray);
        vm.update(1 / 60);
        expect(vm.getMuzzleWorld(muzzle)).toBe(true);
        ray.worldToLocal(muzzle);
        expect(muzzle.length()).toBeCloseTo(-WEAPON_MUZZLE[id][2] - XR_OFFSET[2], 6);
        expect(muzzle.z).toBeCloseTo(-muzzle.length(), 6);
        expect(rays[1-i].children).toHaveLength(0);
      }
    }
    vm.dispose();
  });

  it('XR: grip raked ~30 deg, no barrel pitch, muzzle lies exactly on the controller ray', () => {
    expect(XR_PITCH).toBe(0);
    expect(GRIP_RAKE).toBeLessThan(-0.4);
    expect(GRIP_RAKE).toBeGreaterThan(-0.7);
    const ray = new Object3D();
    const vm = new Viewmodel(new EventBus());
    vm.attachToController(ray);
    const out = new Vector3();
    for (const id of WEAPON_ORDER) {
      vm.sync(fakeWorld(id), 0);
      vm.update(0);
      ray.updateMatrixWorld(true);
      expect(vm.getMuzzleWorld(out)).toBe(true);
      expect(Math.abs(out.x)).toBeLessThan(1e-6);
      expect(Math.abs(out.y)).toBeLessThan(1e-6);
      expect(out.z).toBeLessThan(-0.3);
      expect(out.z).toBeGreaterThan(-0.9 + XR_OFFSET[2]);
    }
    vm.dispose();
  });
});

describe('Beams', () => {
  const style: BeamStyle = { color: 0xffffff, width: 0.05, life: 0.2, speed: 0, streakLen: 0, alpha: 1 };
  it('expires entries, never exceeds capacity', () => {
    const scene = new Scene();
    const cam = new PerspectiveCamera();
    cam.updateMatrixWorld(true);
    const b = new Beams(scene as unknown as Object3D, cam);
    for (let i = 0; i < 40; i++) b.spawn(0, 0, 0, 0, 0, -10, style);
    expect(b.activeCount).toBe(32);
    b.update(0.1);
    expect(b.activeCount).toBe(32);
    b.update(0.15);
    expect(b.activeCount).toBe(0);
    b.dispose();
  });
});
