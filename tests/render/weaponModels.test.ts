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
import { Object3D, PerspectiveCamera, Scene, Vector3 } from 'three';
import { EventBus } from '../../src/core/events';
import { Viewmodel, XR_OFFSET, XR_PITCH } from '../../src/render/viewmodels/Viewmodel';
import { GRIP_RAKE } from '../../src/render/viewmodels/weaponModels';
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
      player: () => ({
        id: 0,
        alive: true,
        weapon,
        weaponPhase: 'idle',
        weapons: { pulse: slot, shotgun: slot, plasma: slot, rocket: slot, rail: slot },
      }),
    }) as unknown as World;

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
