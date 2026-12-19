// M2 review: effect pools — billboard orientation inside the yawed rig, own-flash follow, particle priority / LOD.
import { Group, Matrix4, Object3D, PerspectiveCamera, Quaternion, Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { MuzzleFlash } from '../../src/render/effects/MuzzleFlash';
import { ALPHA_CAPACITY, makeGlowTexture, Particles } from '../../src/render/effects/Particles';

function rigWithCamera(yaw: number): { scene: Scene; camera: PerspectiveCamera } {
  const scene = new Scene();
  const root = new Group();
  root.rotation.y = yaw;
  const offset = new Group();
  const camera = new PerspectiveCamera();
  camera.rotation.x = -0.2;
  scene.add(root);
  root.add(offset);
  offset.add(camera);
  scene.updateMatrixWorld(true);
  return { scene, camera };
}

describe('MuzzleFlash', () => {
  it('billboards the star with the camera WORLD rotation (camera inside a yawed rig)', () => {
    const { scene, camera } = rigWithCamera(1.2);
    const mf = new MuzzleFlash(scene, camera, makeGlowTexture(4));
    mf.spawn(1, 1, 1, 0, 0, -1, 0xffffff, 0.2);
    mf.update(0.001);
    const m = new Matrix4();
    mf.mesh.getMatrixAt(0, m);
    const q = new Quaternion();
    m.decompose(new Vector3(), q, new Vector3());
    const want = camera.getWorldQuaternion(new Quaternion());
    expect(Math.abs(q.dot(want))).toBeGreaterThan(0.9999);
    mf.dispose();
  });

  it('own flashes follow the moving muzzle; others stay world-fixed', () => {
    const { scene, camera } = rigWithCamera(0);
    const mf = new MuzzleFlash(scene, camera, makeGlowTexture(4));
    mf.spawn(0, 1, 0, 0, 0, -1, 0xffffff, 0.2, true);
    mf.spawn(5, 1, 0, 0, 0, -1, 0xffffff, 0.2, false);
    const muzzle = new Vector3(0.3, 1.1, -0.2);
    mf.update(0.01, (out) => { out.copy(muzzle); return true; });
    const m = new Matrix4();
    const p = new Vector3();
    mf.mesh.getMatrixAt(0, m); // own flash, star instance
    p.setFromMatrixPosition(m);
    expect(p.distanceTo(muzzle)).toBeLessThan(1e-6);
    mf.mesh.getMatrixAt(3, m); // other flash, star instance
    p.setFromMatrixPosition(m);
    expect(p.distanceTo(new Vector3(5, 1, 0))).toBeLessThan(1e-6);
    mf.dispose();
  });
});

describe('Particles', () => {
  it('drops low-priority emits when full, recycles slots for stealing emits', () => {
    const parent = new Object3D();
    const P = new Particles(parent);
    for (let i = 0; i < ALPHA_CAPACITY; i++) P.emitAlpha(0, 0, 0, 0, 0, 0, 1, 0.1, 0.1, 1, 1, 1);
    expect(P.alphaCount).toBe(ALPHA_CAPACITY);
    P.emitAlpha(0, 0, 0, 0, 0, 0, 1, 0.1, 0.1, 1, 1, 1);
    expect(P.alphaDropped).toBe(1);
    P.emitAlpha(0, 0, 0, 0, 0, 0, 1, 0.1, 0.1, 1, 1, 1, 0.5, 0, 0, true);
    expect(P.alphaStolen).toBe(1);
    expect(P.alphaCount).toBe(ALPHA_CAPACITY);
    P.update(2);
    expect(P.alphaCount).toBe(0);
    P.dispose();
  });
});
