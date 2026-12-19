import { describe, expect, it } from 'vitest';
import { WEAPON_ORDER } from '../../src/core/types';
import { Beams, type BeamStyle } from '../../src/render/effects/Beams';
import { buildBotWeapon, buildPickupModel, buildViewmodel, weaponModelTriangles } from '../../src/render/viewmodels/weaponModels';
import { Object3D, PerspectiveCamera, Scene } from 'three';

describe('weaponModels (greybox)', () => {
  it('builds all three variants for every weapon within budget', () => {
    for (const id of WEAPON_ORDER) {
      const vm = buildViewmodel(id);
      expect(vm.root.children.length).toBe(3);
      expect(weaponModelTriangles(id)).toBeGreaterThan(0);
      expect(weaponModelTriangles(id)).toBeLessThanOrEqual(600);
      expect(buildPickupModel(id).geometry.getAttribute('color')).toBeDefined();
      expect(buildBotWeapon(id).geometry).toBe(buildPickupModel(id).geometry);
    }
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
