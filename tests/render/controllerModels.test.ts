import { describe, expect, it } from 'vitest';
import { Mesh, Object3D, type BufferGeometry } from 'three';
import { ControllerModels } from '../../src/xr/ControllerModels';
import type { PlayerRig } from '../../src/xr/PlayerRig';

describe('ControllerModels', () => {
  it('shows a small 2-draw-call model only on the off-hand grip; dispose is clean', () => {
    const grips = [new Object3D(), new Object3D()];
    const rig = { controllerGrip: grips } as unknown as PlayerRig;
    const cm = new ControllerModels(rig, 'right');
    const model = (i: number): Object3D => grips[i]!.children[0]!;
    expect(model(0).visible).toBe(false);
    grips[0]!.dispatchEvent({ type: 'connected', data: { handedness: 'left' } } as never);
    grips[1]!.dispatchEvent({ type: 'connected', data: { handedness: 'right' } } as never);
    expect(model(0).visible).toBe(true);
    expect(model(1).visible).toBe(false);
    const meshes = model(0).children.filter((c): c is Mesh => (c as Mesh).isMesh);
    expect(meshes.length).toBe(2);
    let tris = 0;
    for (const m of meshes) tris += ((m.geometry as BufferGeometry).index?.count ?? 0) / 3;
    expect(tris).toBeLessThan(700);
    // geometry and materials are shared between the hands (2 + 2 GPU objects total)
    expect((model(0).children[0] as Mesh).geometry).toBe((model(1).children[0] as Mesh).geometry);
    cm.setDominantHand('left');
    expect(model(0).visible).toBe(false);
    expect(model(1).visible).toBe(true);
    cm.dispose();
  });

  it('the emblem for open menus replaces the accents on both hands and costs no draw call', () => {
    const grips = [new Object3D(), new Object3D()];
    const cm = new ControllerModels({ controllerGrip: grips } as unknown as PlayerRig, 'right');
    const accents = (): BufferGeometry[] => grips.map((g) => (g.children[0]!.children[1] as Mesh).geometry);
    const plain = accents();
    cm.setBadge(true);
    const menu = accents();
    expect(menu[0]).toBe(menu[1]);
    expect(menu[0]).not.toBe(plain[0]);
    expect(menu[0]!.getAttribute('position').count).toBeGreaterThan(plain[0]!.index!.count);
    expect(grips[0]!.children[0]!.children.length).toBe(2);
    cm.setBadge(false);
    expect(accents()).toEqual(plain);
    cm.dispose();
  });
});
