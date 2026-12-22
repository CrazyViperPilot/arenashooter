// Effects: billboard orientation inside the yawed rig, own-flash follow, particle priority / LOD, atlas, FxDirector
// draw-call / material budget (T4.2), pickup respawn rings, light pool.
import { Group, InstancedMesh, Matrix4, Mesh, Object3D, PerspectiveCamera, Quaternion, Scene, Vector3, BatchedMesh, type Material } from 'three';
import { describe, expect, it } from 'vitest';
import { EventBus } from '../../src/core/events';
import type { GameEvent } from '../../src/sim/events';
import { FxDirector, grazeFade, nearFlashFade } from '../../src/render/effects/FxDirector';
import { makeFxAtlas, ATLAS_SIZE, ATLAS_TILES, T_FIRE, T_GLOW, T_SMOKE, T_STREAK, FIRE_FRAMES } from '../../src/render/effects/FxAtlas';
import { GlowSprites } from '../../src/render/effects/GlowSprites';
import { MuzzleFlash, SPRITES_PER_FLASH } from '../../src/render/effects/MuzzleFlash';
import { ALPHA_CAPACITY, Particles } from '../../src/render/effects/Particles';
import { makeWorld } from '../sim/testWorld';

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
  it('billboards the burst with the camera WORLD rotation (camera inside a yawed rig)', () => {
    const { scene, camera } = rigWithCamera(1.2);
    const glow = new GlowSprites(scene, makeFxAtlas());
    const mf = new MuzzleFlash(camera);
    mf.spawn(1, 1, 1, 0, 0, -1, 0xffffff, 0.2);
    glow.begin();
    mf.update(0.001, null, glow);
    glow.end();
    expect(glow.count).toBe(SPRITES_PER_FLASH);
    const m = new Matrix4();
    const q = new Quaternion();
    glow.mesh.getMatrixAt(1, m); // instance 1 = soft halo (camera-facing, no roll)
    m.decompose(new Vector3(), q, new Vector3());
    const want = camera.getWorldQuaternion(new Quaternion());
    expect(Math.abs(q.dot(want))).toBeGreaterThan(0.9999);
    glow.dispose();
  });

  it('own flashes follow the moving muzzle; others stay world-fixed', () => {
    const { scene, camera } = rigWithCamera(0);
    const glow = new GlowSprites(scene, makeFxAtlas());
    const mf = new MuzzleFlash(camera);
    mf.spawn(0, 1, 0, 0, 0, -1, 0xffffff, 0.2, true);
    mf.spawn(5, 1, 0, 0, 0, -1, 0xffffff, 0.2, false);
    const muzzle = new Vector3(0.3, 1.1, -0.2);
    glow.begin();
    mf.update(0.01, (out) => { out.copy(muzzle); return true; }, glow);
    glow.end();
    const m = new Matrix4();
    const p = new Vector3();
    glow.mesh.getMatrixAt(0, m); // own flash, burst sprite
    p.setFromMatrixPosition(m);
    expect(p.distanceTo(muzzle)).toBeLessThan(1e-6);
    glow.mesh.getMatrixAt(SPRITES_PER_FLASH, m); // other flash, burst sprite
    p.setFromMatrixPosition(m);
    expect(p.distanceTo(new Vector3(5, 1, 0))).toBeLessThan(1e-6);
    glow.dispose();
  });
});

describe('Particles', () => {
  it('drops low-priority emits when full, recycles slots for stealing emits, tracks the peak', () => {
    const parent = new Object3D();
    const P = new Particles(parent);
    for (let i = 0; i < ALPHA_CAPACITY; i++) P.emitAlpha(0, 0, 0, 0, 0, 0, 1, 0.1, 0.1, 1, 1, 1);
    expect(P.alphaCount).toBe(ALPHA_CAPACITY);
    expect(P.alphaPeak).toBe(ALPHA_CAPACITY);
    P.emitAlpha(0, 0, 0, 0, 0, 0, 1, 0.1, 0.1, 1, 1, 1);
    expect(P.alphaDropped).toBe(1);
    P.emitAlpha(0, 0, 0, 0, 0, 0, 1, 0.1, 0.1, 1, 1, 1, 0.5, 0, 0, true);
    expect(P.alphaStolen).toBe(1);
    expect(P.alphaCount).toBe(ALPHA_CAPACITY);
    P.update(2);
    expect(P.alphaCount).toBe(0);
    expect(P.alphaPeak).toBe(ALPHA_CAPACITY);
    P.dispose();
  });
});

describe('FxAtlas', () => {
  const atlas = makeFxAtlas();
  const data = atlas.image.data as Uint8Array;
  const TILE = ATLAS_SIZE / ATLAS_TILES;
  const alphaAt = (tile: number, u: number, v: number): number => {
    const tx = tile % ATLAS_TILES, ty = Math.floor(tile / ATLAS_TILES);
    const x = tx * TILE + Math.floor(u * (TILE - 1)), y = ty * TILE + Math.floor(v * (TILE - 1));
    return data[(y * ATLAS_SIZE + x) * 4 + 3]!;
  };
  const mean = (tile: number): number => {
    let s = 0;
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) s += alphaAt(tile, x / (TILE - 1), y / (TILE - 1));
    return s / (TILE * TILE);
  };
  it('glow peaks in the centre and is empty at the corners', () => {
    expect(alphaAt(T_GLOW, 0.5, 0.5)).toBeGreaterThan(220);
    expect(alphaAt(T_GLOW, 0, 0)).toBe(0);
  });
  it('fire flipbook frames erode (coverage decreases) and every frame has a hot core', () => {
    let prev = Infinity;
    for (let k = 0; k < FIRE_FRAMES; k++) {
      const mn = mean(T_FIRE + k);
      expect(mn).toBeLessThan(prev);
      prev = mn;
      expect(alphaAt(T_FIRE + k, 0.5, 0.5)).toBeGreaterThan(100);
    }
  });
  it('smoke is soft (never fully opaque) and the streak is long along X', () => {
    expect(alphaAt(T_SMOKE, 0.5, 0.5)).toBeLessThan(230);
    expect(alphaAt(T_STREAK, 0.8, 0.5)).toBeGreaterThan(alphaAt(T_STREAK, 0.5, 0.9));
  });
});

function drawables(root: Object3D): Mesh[] {
  const out: Mesh[] = [];
  root.traverse((o) => {
    const m = o as Mesh;
    if (m.isMesh === true && m.visible) out.push(m);
  });
  return out;
}

function rig(): { scene: Scene; camera: PerspectiveCamera; bus: EventBus<GameEvent>; fx: FxDirector } {
  const scene = new Scene();
  const camera = new PerspectiveCamera();
  scene.add(camera);
  scene.updateMatrixWorld(true);
  const bus = new EventBus<GameEvent>();
  const fx = new FxDirector(scene, camera, bus);
  return { scene, camera, bus, fx };
}

describe('FxDirector budget', () => {
  it('adds at most 10 draw objects (7 today), no materials are created at runtime', () => {
    const { scene, bus, fx } = rig();
    const objs = drawables(scene);
    expect(objs.length).toBeLessThanOrEqual(10);
    const materials = (): Set<Material> => new Set(drawables(scene).flatMap((m) => (Array.isArray(m.material) ? m.material : [m.material])));
    const before = materials();
    const { world } = makeWorld([], {}, { pickups: [{ kind: 'weaponRocket', pos: [3, 0, -3] }, { kind: 'health', pos: [-3, 0, -3] }] });
    for (let i = 0; i < 40; i++) {
      bus.emit({ type: 'fire', actor: 1, weapon: 'rocket', origin: [0, 1.6, 0], dir: [0, 0, -1] });
      bus.emit({ type: 'hitscan', actor: 1, weapon: 'rail', from: [0, 1.6, 0], to: [0, 1.6, -20], hitActor: -1, normal: [0, 0, 1], surface: 'concrete' });
      bus.emit({ type: 'projectileHit', id: i, weapon: 'rocket', owner: 1, pos: [1, 0, -5], normal: [0, 1, 0], hitActor: -1, radius: 3.2 });
      bus.emit({ type: 'projectileHit', id: i, weapon: 'plasma', owner: 1, pos: [-1, 1, -5], normal: [1, 0, 0], hitActor: -1, radius: 0.8 });
      fx.sync(world, 0.5);
      fx.update(1 / 72);
    }
    fx.debugSpawnAll(new Vector3(0, 1.6, 0), new Vector3(0, 0, -1));
    fx.update(1 / 72);
    expect(drawables(scene).length).toBe(objs.length);
    const after = materials();
    expect(after.size).toBe(before.size);
    for (const m of after) expect(before.has(m)).toBe(true);
    expect(fx.glow.dropped).toBe(0);
    const pk = fx.peaks();
    expect(pk.additive).toBeGreaterThan(20);
    expect(pk.glow).toBeGreaterThan(5);
    fx.dispose();
  });

  it('quality preset adds the pooled light (intensity 0 when idle), others remove it', () => {
    const { scene, bus, fx, camera } = rig();
    expect(scene.children.includes(fx.light)).toBe(false);
    fx.setQuality('quality');
    expect(scene.children.includes(fx.light)).toBe(true);
    fx.update(0.016);
    expect(fx.light.intensity).toBe(0);
    bus.emit({ type: 'projectileHit', id: 1, weapon: 'rocket', owner: 1, pos: [0, 1, -4], normal: [0, 1, 0], hitActor: -1, radius: 3.2 });
    fx.update(0.016);
    expect(fx.light.intensity).toBeGreaterThan(10);
    expect(fx.light.position.z).toBeCloseTo(-4, 3);
    for (let i = 0; i < 40; i++) fx.update(0.016);
    expect(fx.light.intensity).toBe(0);
    fx.setQuality('balanced');
    expect(scene.children.includes(fx.light)).toBe(false);
    void camera;
    fx.dispose();
  });

  it('pedestal ring appears for an unavailable pickup and fills with the respawn timer', () => {
    const { fx } = rig();
    const { world } = makeWorld([], {}, { pickups: [{ kind: 'weaponRail', pos: [3, 0, -3] }] });
    const pk = world.pickups[0]!;
    pk.available = false;
    pk.respawnAt = world.time + 2.5; // 5 s respawn: half way
    fx.sync(world, 0);
    fx.update(0.016);
    expect(fx.discs.count).toBe(1);
    const batch = fx.pickups.batchMesh as BatchedMesh;
    expect(batch.getVisibleAt(0)).toBe(false);
    pk.available = true;
    fx.sync(world, 0);
    fx.update(0.016);
    expect(batch.getVisibleAt(0)).toBe(true);
    expect(fx.discs.count).toBe(0);
    expect(fx.glow.count).toBeGreaterThan(0); // halo + shaft
    fx.dispose();
  });

  it('keeps InstancedMesh counts within capacity under event spam', () => {
    const { scene, bus, fx } = rig();
    const { world } = makeWorld();
    for (let i = 0; i < 200; i++) {
      bus.emit({ type: 'hitscan', actor: 1, weapon: 'shotgun', from: [0, 1, 0], to: [0, 1, -5], hitActor: -1, normal: [0, 0, 1], surface: 'metal' });
      bus.emit({ type: 'fire', actor: 1, weapon: 'shotgun', origin: [0, 1, 0], dir: [0, 0, -1] });
    }
    fx.sync(world, 0);
    fx.update(0.016);
    for (const m of drawables(scene)) {
      if ((m as InstancedMesh).isInstancedMesh === true) expect((m as InstancedMesh).count).toBeLessThanOrEqual((m as InstancedMesh).instanceMatrix.count);
    }
    expect(fx.glow.count).toBeLessThanOrEqual(fx.glow.capacity);
    fx.dispose();
  });
});

describe('T5.4 explosion comfort helpers', () => {
  it('nearFlashFade dims sprites that would cover the view and leaves distant ones alone', () => {
    expect(nearFlashFade(3, 10)).toBe(1);
    expect(nearFlashFade(5.4, 3)).toBeCloseTo(0.4, 5);
    expect(nearFlashFade(5.4, 0.5)).toBeCloseTo(0.4, 5);
    const mid = nearFlashFade(5.4, 7);
    expect(mid).toBeGreaterThan(0.4);
    expect(mid).toBeLessThan(1);
  });
  it('grazeFade removes edge-on quads and keeps face-on ones', () => {
    expect(grazeFade(0)).toBe(0);
    expect(grazeFade(0.1)).toBe(0);
    expect(grazeFade(0.4)).toBe(1);
    expect(grazeFade(1)).toBe(1);
    expect(grazeFade(0.27)).toBeGreaterThan(0.4);
    expect(grazeFade(0.27)).toBeLessThan(0.8);
  });
});
