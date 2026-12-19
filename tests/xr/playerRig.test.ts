import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { PlayerRig, type RigActorLike } from '../../src/xr/PlayerRig';

function makeRig(): PlayerRig {
  return new PlayerRig(new PerspectiveCamera());
}

function actor(over: Partial<RigActorLike> = {}): RigActorLike {
  return {
    rigOrigin: new Vector3(),
    prevRigOrigin: new Vector3(),
    rigYaw: 0,
    prevRigYaw: 0,
    heightOffset: 0,
    grounded: true,
    ...over,
  };
}

describe('PlayerRig.trackingToWorld', () => {
  it('is identity for a default rig', () => {
    const rig = makeRig();
    const out = rig.trackingToWorld(new Vector3(1, 2, 3), new Vector3());
    expect(out.toArray()).toEqual([1, 2, 3]);
  });

  it('applies yaw, position and height offset', () => {
    const rig = makeRig();
    rig.setFree(new Vector3(10, 0, 5), Math.PI / 2);
    rig.setHeightOffset(0.5);
    // yaw +90 deg about Y: tracking (0,0,-1) (forward) -> world (-1,0,0)
    const out = rig.trackingToWorld(new Vector3(0, 1, -1), new Vector3());
    expect(out.x).toBeCloseTo(10 - 1, 6);
    expect(out.y).toBeCloseTo(1.5, 6);
    expect(out.z).toBeCloseTo(5, 6);
  });

  it('matches root.matrixWorld x translate(0, heightOffset, 0)', () => {
    const rig = makeRig();
    rig.setFree(new Vector3(-3, 1, 4), 0.7);
    rig.setHeightOffset(-0.2);
    rig.root.updateMatrixWorld(true);
    const p = new Vector3(0.3, 1.1, -0.4);
    const expected = p.clone().add(new Vector3(0, -0.2, 0)).applyMatrix4(rig.root.matrixWorld);
    const out = rig.trackingToWorld(p, new Vector3());
    expect(out.distanceTo(expected)).toBeLessThan(1e-6);
  });

  it('trackingDirToWorld rotates only, and may alias', () => {
    const rig = makeRig();
    rig.setFree(new Vector3(7, 0, 7), Math.PI);
    rig.setHeightOffset(1);
    const d = new Vector3(0, 0, -1);
    rig.trackingDirToWorld(d, d);
    expect(d.x).toBeCloseTo(0, 6);
    expect(d.y).toBeCloseTo(0, 6);
    expect(d.z).toBeCloseTo(1, 6);
  });

  it('worldDirToTracking inverts trackingDirToWorld', () => {
    const rig = makeRig();
    rig.setFree(new Vector3(), 1.1);
    const d = new Vector3(0.3, 0.2, -0.9).normalize();
    const w = rig.trackingDirToWorld(d, new Vector3());
    const back = rig.worldDirToTracking(w, new Vector3());
    expect(back.distanceTo(d)).toBeLessThan(1e-6);
  });
});

describe('PlayerRig.followActor', () => {
  it('interpolates position and takes the short way around in yaw', () => {
    const rig = makeRig();
    const a = actor({ prevRigYaw: Math.PI - 0.1, rigYaw: -Math.PI + 0.1 });
    a.prevRigOrigin.set(0, 0, 0);
    a.rigOrigin.set(2, 0, -4);
    rig.followActor(a, 0.5, 1 / 72);
    expect(rig.root.position.x).toBeCloseTo(1, 6);
    expect(rig.root.position.z).toBeCloseTo(-2, 6);
    expect(Math.abs(Math.abs(rig.root.rotation.y) - Math.PI)).toBeLessThan(1e-6);
  });

  it('smooths small vertical steps when grounded but snaps big jumps and airborne', () => {
    const rig = makeRig();
    const a = actor();
    rig.followActor(a, 1, 1 / 72);
    a.prevRigOrigin.y = 0;
    a.rigOrigin.y = 0.3;
    rig.followActor(a, 1, 1 / 72);
    expect(rig.root.position.y).toBeGreaterThan(0);
    expect(rig.root.position.y).toBeLessThan(0.3);
    for (let i = 0; i < 60; i++) rig.followActor(a, 1, 1 / 72);
    expect(rig.root.position.y).toBeCloseTo(0.3, 3);

    a.rigOrigin.y = 5; // > 0.6 m: snap
    rig.followActor(a, 1, 1 / 72);
    expect(rig.root.position.y).toBe(5);

    a.grounded = false;
    a.rigOrigin.y = 5.2;
    rig.followActor(a, 1, 1 / 72);
    expect(rig.root.position.y).toBeCloseTo(5.2, 9);
  });

  it('applies actor.heightOffset to the offset group', () => {
    const rig = makeRig();
    rig.followActor(actor({ heightOffset: 0.4 }), 0, 0.01);
    expect(rig.offset.position.y).toBeCloseTo(0.4, 9);
  });
});

describe('PlayerRig desktop mode and free turn', () => {
  it('desktop camera sits at 1.6 m with clamped pitch', () => {
    const rig = makeRig();
    expect(rig.camera.position.y).toBeCloseTo(1.6, 9);
    rig.setPitch(10);
    expect(rig.camera.rotation.x).toBeLessThan(Math.PI / 2);
    rig.setPitch(-0.3);
    expect(rig.camera.rotation.x).toBeCloseTo(-0.3, 9);
  });

  it('applyFreeTurn pivots around the head', () => {
    const rig = makeRig();
    rig.setDesktopMode(false);
    rig.camera.position.set(0.5, 1.6, 0);
    rig.setFree(new Vector3(), 0);
    const before = rig.trackingToWorld(rig.camera.position, new Vector3());
    rig.applyFreeTurn(Math.PI / 2);
    const after = rig.trackingToWorld(rig.camera.position, new Vector3());
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.z).toBeCloseTo(before.z, 6);
    expect(rig.root.rotation.y).toBeCloseTo(Math.PI / 2, 6);
  });
});
