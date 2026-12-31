// Package 8 (combat effects): launch path of the own projectile, muzzle-bound flashes in either hand, clean atlas borders,
// staged particles, beam widths, impact finishes, surface-bound explosion marks and the pool budget of a full fight.
import { InstancedMesh, Matrix4, Object3D, PerspectiveCamera, Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { WEAPONS } from '../../src/config/weapons';
import { EventBus } from '../../src/core/events';
import { WEAPON_ORDER } from '../../src/core/types';
import { box } from '../../src/maps/helpers';
import { MAPS } from '../../src/maps/registry';
import type { MapDef } from '../../src/maps/MapDef';
import { buildColliders } from '../../src/maps/builders/colliders';
import { BotViews } from '../../src/render/BotViews';
import { exhaustView, launchBlend, MERGE_DISTANCE, ProjectileViews } from '../../src/render/ProjectileViews';
import { buildMarkerGeometry, ReticleGeometry } from '../../src/render/reticleShapes';
import { axialFade, composeAxial } from '../../src/render/effects/axial';
import { BEAM_TAPER_DIST, beamWidthScale, MIN_BEAM_ANGLE } from '../../src/render/effects/Beams';
import { ATLAS_GLSL, ATLAS_SIZE, ATLAS_TILES, makeFxAtlas, T_ARC, T_JET, T_RING, T_SCORCH, T_WAVE } from '../../src/render/effects/FxAtlas';
import { FxDirector, nearLightScale } from '../../src/render/effects/FxDirector';
import { GlowSprites } from '../../src/render/effects/GlowSprites';
import { impactMaterialAt } from '../../src/render/effects/impactMaterial';
import { FLASH_LIFE, MuzzleFlash } from '../../src/render/effects/MuzzleFlash';
import { Particles } from '../../src/render/effects/Particles';
import { Viewmodel } from '../../src/render/viewmodels/Viewmodel';
import type { GameEvent } from '../../src/sim/events';
import type { World } from '../../src/sim/World';
import { CollisionWorld } from '../../src/sim/collision/CollisionWorld';
import { createTrace } from '../../src/sim/collision/trace';
import { makeWorld } from '../sim/testWorld';

const DT = 1 / 60;

/** Puts a live projectile into slot 0 (the pool is fixed) and returns it. */
function launch(world: World, weapon: 'rocket' | 'plasma', from: Vector3, dir: Vector3, owner = 0) {
  const p = world.projectiles[0]!;
  p.active = true; p.id++; p.weapon = weapon; p.owner = owner;
  p.pos.copy(from); p.prevPos.copy(from);
  p.vel.copy(dir).multiplyScalar(WEAPONS[weapon].projectileSpeed);
  p.radius = 0.12;
  return p;
}

interface Quad { tile: number; pos: Vector3; x: Vector3; y: Vector3 }
function quads(glow: GlowSprites): Quad[] {
  const col = glow.mesh.geometry.getAttribute('aCol');
  const m = new Matrix4();
  return Array.from({ length: glow.count }, (_, i) => {
    glow.mesh.getMatrixAt(i, m);
    const x = new Vector3(), y = new Vector3();
    m.extractBasis(x, y, new Vector3());
    return { tile: col.getW(i), pos: new Vector3().setFromMatrixPosition(m), x, y };
  });
}

describe('launch path of the own projectile', () => {
  // desktop pose: the viewmodel muzzle sits right of, below and 0.47 m in front of the eye and is drawn at 0.45 scale
  const eye = new Vector3(0, 1.6, 0), dir = new Vector3(0, 0, -1), muzzle = new Vector3(0.16, 1.48, -0.47);
  const setup = (offset = muzzle) => {
    const { world, player } = makeWorld();
    const root = new Object3D();
    const views = new ProjectileViews(root, new Particles(root));
    views.muzzleOf = (_a, out) => { out.copy(offset); return 0.45; };
    return { world, player, views };
  };

  it('blends from the muzzle onto the simulated path', () => {
    expect(launchBlend(0)).toBe(1);
    expect(launchBlend(MERGE_DISTANCE / 2)).toBeCloseTo(0.5);
    expect(launchBlend(MERGE_DISTANCE)).toBe(0);
    expect(launchBlend(100)).toBe(0);
  });

  it.each(['rocket', 'plasma'] as const)('%s: never on the line of sight while it is close, exactly on it once merged', (weapon) => {
    const { world, views } = setup();
    const p = launch(world, weapon, eye.clone().addScaledVector(dir, 0.25), dir);
    const start = p.pos.clone(), v = new Vector3();
    let first = true;
    for (let i = 0; i < 60; i++) {
      views.sync(world, 1, 0);
      const flown = p.pos.distanceTo(start);
      if (views.getVisual(0, v)) {
        if (first) { // appears at the muzzle, not at the eye
          expect(v.z).toBeLessThanOrEqual(muzzle.z);
          first = false;
        }
        const side = Math.hypot(v.x, v.y - eye.y);
        // a 0.45-scale rocket (fins 0.09 m) must leave the aim point free for the first metres
        if (flown < 2.5) expect(side).toBeGreaterThan(0.09);
        if (flown > MERGE_DISTANCE + 0.5) expect(side).toBeLessThan(1e-5);
        expect(v.z).toBeCloseTo(p.pos.z, 5); // progress along the path is the simulation's
      } else expect(flown).toBeLessThan(0.23);
      p.prevPos.copy(p.pos);
      p.pos.addScaledVector(p.vel, DT);
    }
    expect(first).toBe(false);
    expect(p.pos.x).toBe(0);
    expect(p.pos.y).toBe(1.6);
    views.dispose();
  });

  it('ignores a muzzle that cannot belong to the shot', () => {
    const { world, views } = setup(new Vector3(6, 1, 0));
    launch(world, 'rocket', eye, dir);
    views.sync(world, 1, 0);
    const v = new Vector3();
    expect(views.getVisual(0, v)).toBe(true);
    expect(v.distanceTo(eye)).toBeLessThan(1e-6);
    views.dispose();
  });

  it('dims the exhaust only for a rocket flying straight away', () => {
    expect(exhaustView(-1)).toBe(1);
    expect(exhaustView(0)).toBe(1);
    expect(exhaustView(1)).toBeLessThan(0.35);
  });
});

describe('muzzle flashes', () => {
  it.each(['left', 'right'] as const)('sit on the drawn muzzle of a VR weapon in the %s hand, for all five weapons', (hand) => {
    const scene = new Scene(), camera = new PerspectiveCamera();
    camera.position.set(0, 1.6, 0);
    const ray = new Object3D();
    ray.position.set(hand === 'left' ? -0.25 : 0.25, 1.3, -0.35);
    ray.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), hand === 'left' ? -0.3 : 0.3);
    scene.add(camera, ray);
    const vm = new Viewmodel(new EventBus<GameEvent>());
    vm.attachToController(ray);
    scene.updateMatrixWorld(true);
    const glow = new GlowSprites(scene, makeFxAtlas());
    const seen = new Set<string>();
    const { world, player } = makeWorld();
    for (const id of WEAPON_ORDER) {
      player.weapon = id;
      for (let i = 0; i < 60; i++) { vm.sync(world, 1); vm.update(DT); }
      expect(vm.currentWeapon).toBe(id);
      const at = new Vector3(), frame = new Matrix4();
      expect(vm.getMuzzleWorld(at, frame)).toBe(true);
      const fwd = new Vector3(0, 0, -1).transformDirection(frame);
      const mf = new MuzzleFlash(camera);
      mf.spawn(0, 0, 0, fwd.x, fwd.y, fwd.z, WEAPONS[id].color, 1, true, id);
      glow.begin();
      mf.update(0.001, (o, f) => vm.getMuzzleWorld(o, f), glow);
      glow.end();
      const q = quads(glow);
      expect(q.length).toBeGreaterThan(0);
      for (const s of q) {
        // everything starts at the muzzle: at most half its own length ahead, or on the rails / prongs right behind it
        expect(s.pos.distanceTo(at)).toBeLessThan(0.36);
        expect(Math.max(s.x.length(), s.y.length())).toBeLessThan(0.7);
      }
      seen.add(q.map((s) => s.tile).join());
      glow.begin();
      mf.update(FLASH_LIFE[id], null, glow);
      glow.end();
      expect(glow.count).toBe(0);
    }
    expect(seen.size).toBe(5); // five different constructions
    vm.dispose();
    glow.dispose();
  });

  it('are all shorter than 0.16 s; the Pulse is the shortest', () => {
    for (const id of WEAPON_ORDER) {
      expect(FLASH_LIFE[id]).toBeLessThan(0.16);
      expect(FLASH_LIFE[id]).toBeGreaterThanOrEqual(FLASH_LIFE.pulse);
    }
  });

  it('bots report the muzzle of the weapon they hold, and none once they are down', () => {
    const { world } = makeWorld([], { dummies: 1 });
    const bot = world.actors.find((a) => a.kind === 'dummy')!;
    const scene = new Scene();
    const views = new BotViews(scene, new EventBus<GameEvent>());
    views.sync(world, 1, DT);
    const at = new Vector3(), frame = new Matrix4();
    expect(views.getMuzzleWorld(bot.id, at, frame)).toBe(true);
    const aim = new Vector3(-Math.sin(bot.viewYaw), 0, -Math.cos(bot.viewYaw));
    expect(new Vector3(at.x - bot.pos.x, 0, at.z - bot.pos.z).dot(aim)).toBeGreaterThan(0.4);
    expect(at.y - bot.pos.y).toBeGreaterThan(0.9);
    expect(at.y - bot.pos.y).toBeLessThan(1.9);
    expect(new Vector3().setFromMatrixPosition(frame).distanceTo(at)).toBeLessThan(1e-6);
    expect(views.getMuzzleWorld(99, at)).toBe(false);
    bot.alive = false;
    views.sync(world, 1, DT);
    expect(views.getMuzzleWorld(bot.id, at)).toBe(false);
    views.dispose();
  });
});

describe('atlas and shader inputs', () => {
  it('no tile touches its border (no visible sprite rectangles, no bleeding into the mips)', () => {
    const data = makeFxAtlas().image.data as Uint8Array, n = ATLAS_SIZE / ATLAS_TILES;
    for (let t = 0; t < ATLAS_TILES ** 2; t++) {
      const ox = (t % ATLAS_TILES) * n, oy = Math.floor(t / ATLAS_TILES) * n;
      const a = (x: number, y: number): number => data[((oy + y) * ATLAS_SIZE + ox + x) * 4 + 3]!;
      let sum = 0;
      for (let i = 0; i < n; i++) {
        expect(a(i, 0) + a(i, n - 1) + a(0, i) + a(n - 1, i)).toBe(0);
        for (let j = 0; j < n; j++) sum += a(i, j);
      }
      expect(sum).toBeGreaterThan(0);
    }
  });

  it('rounds the interpolated tile index before splitting it into row and column', () => {
    expect(ATLAS_GLSL.indexOf('floor(tile + 0.5)')).toBeGreaterThan(-1);
    expect(ATLAS_GLSL.indexOf('floor(tile + 0.5)')).toBeLessThan(ATLAS_GLSL.indexOf('mod(tile'));
  });

  it('delayed particles hold their slot unseen and unmoved until their stage begins', () => {
    const P = new Particles(new Object3D());
    P.emitAdditive(1, 2, 3, 5, 0, 0, 0.5, 1, 1, 1, 1, 1, 1, 0, 0, false, 0, 0, 0, 0, 0.1);
    const size = (): number => (P as unknown as { add: { posSize: Float32Array } }).add.posSize[3]!;
    P.update(0.05);
    expect(P.additiveCount).toBe(1);
    expect(size()).toBe(0);
    P.update(0.06);
    expect(size()).toBeGreaterThan(0);
    P.update(0.6);
    expect(P.additiveCount).toBe(0);
    P.dispose();
  });

  it('axial quads keep their axis, face the eye and vanish end-on', () => {
    const m = new Matrix4(), eye = new Vector3(3, 2, 5);
    const sin = composeAxial(m, 0, 1, 0, 0, 0, -1, 2, 0.2, eye);
    const x = new Vector3(), y = new Vector3(), z = new Vector3();
    m.extractBasis(x, y, z);
    expect(x.toArray()).toEqual([0, 0, -2]);
    expect(y.length()).toBeCloseTo(0.2);
    expect(Math.abs(x.dot(y))).toBeLessThan(1e-9);
    expect(z.dot(new Vector3(3, 1, 6))).toBeGreaterThan(0);
    expect(axialFade(sin)).toBe(1);
    expect(axialFade(composeAxial(m, 0, 0, 0, 0, 0, -1, 2, 0.2, new Vector3(0, 0, 4)))).toBe(0);
    expect(m.elements.every(Number.isFinite)).toBe(true);
  });

  it('beams taper towards the own gun and never get thinner than the minimum angle', () => {
    expect(beamWidthScale(0.05, BEAM_TAPER_DIST)).toBe(1);
    expect(beamWidthScale(0.05, 0.6)).toBeCloseTo(0.2);
    expect(0.012 * beamWidthScale(0.012, 40)).toBeCloseTo(MIN_BEAM_ANGLE * 40);
  });

  it('the hit marker keeps its centre open and shares the reticle attribute layout', () => {
    const g = buildMarkerGeometry(), p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) expect(Math.hypot(p.getX(i), p.getY(i))).toBeGreaterThan(0.25);
    // position + RGBA colour, as in the reticle, the beams and the damage wedges: one shader program for all of them
    expect(Object.keys(g.attributes).sort()).toEqual(['color', 'position']);
    expect(Object.keys(new ReticleGeometry().geometry.attributes).sort()).toEqual(Object.keys(g.attributes).sort());
    expect(g.getAttribute('color').itemSize).toBe(4);
  });
});

describe('impact finishes', () => {
  it('finds the primitive under a hit, including rotated boxes', () => {
    const map: MapDef = makeWorld([
      box([4, 0, -1], [5, 3, 1], 'trim'),
      { kind: 'obb', center: [0, 1.5, -6], half: [3, 1.5, 0.2], yawDeg: 35, mat: 'accent' },
    ]).world.map;
    const col = new CollisionWorld(buildColliders(map)), t = createTrace();
    let hits = 0;
    for (let i = -8; i <= 8; i++) { // rays across the slanted wall; the lookup must agree with the collider
      col.traceRay(new Vector3(i * 0.3, 1.5, 0), new Vector3(i * 0.3, 1.5, -12), t);
      if (t.fraction >= 1) continue;
      hits++;
      expect(impactMaterialAt(map, t.endPos.x, t.endPos.y, t.endPos.z, t.normal.y, null)).toBe('energy');
    }
    expect(hits).toBeGreaterThan(10);
    expect(impactMaterialAt(map, 3.99, 1, 0, 0, null)).toBe('energy');
    expect(impactMaterialAt(map, -10, 0, 10, 1, null)).toBe('concrete'); // grey test floor
    expect(impactMaterialAt(null, 0, 0, 0, 1, 'grate')).toBe('deck');
    expect(impactMaterialAt(null, 0, 0, 0, 1, 'energy')).toBe('energy');
  });

  it('foundry and spire answer with metal and technical floor plates, the clad reactor with ceramic, temple stone, library stone and shelves and basalt with concrete, the district with wet asphalt and tiled fronts', () => {
    for (const id of ['foundry', 'reactor', 'spire', 'temple', 'district', 'archive', 'caravan', 'caldera', 'meridian', 'canyon', 'academy'] as const) {
      const map = MAPS[id], col = new CollisionWorld(buildColliders(map)), t = createTrace();
      const found = new Map<string, number>();
      for (const s of map.spawns) for (let k = 0; k < 24; k++) for (const pitch of [-0.5, 0, 0.25]) {
        const a = (k * Math.PI) / 12, from = new Vector3(s.pos[0], s.pos[1] + 1.6, s.pos[2]);
        col.traceRay(from, new Vector3(Math.sin(a) * 40, pitch * 40, Math.cos(a) * 40).add(from), t);
        if (t.fraction >= 1) continue;
        const m = impactMaterialAt(map, t.endPos.x, t.endPos.y, t.endPos.z, t.normal.y, t.surface);
        found.set(m, (found.get(m) ?? 0) + 1);
      }
      if (id === 'reactor') expect(found.get('ceramic') ?? 0, id).toBeGreaterThan(100);
      else if (id === 'temple' || id === 'archive' || id === 'caravan' || id === 'caldera' || id === 'meridian' || id === 'canyon' || id === 'academy') expect(found.get('concrete') ?? 0, id).toBeGreaterThan(100);
      else if (id === 'district') {
        expect(found.get('concrete') ?? 0, id).toBeGreaterThan(50);
        expect(found.get('ceramic') ?? 0, id).toBeGreaterThan(100);
      }
      else {
        expect(found.get('metal') ?? 0, id).toBeGreaterThan(100);
        expect(found.get('deck') ?? 0, id).toBeGreaterThan(50);
      }
    }
  });
});

function director(prims: Parameters<typeof makeWorld>[0] = [], cfg: Parameters<typeof makeWorld>[1] = {}) {
  const scene = new Scene(), camera = new PerspectiveCamera();
  camera.position.set(0, 4, 0);
  scene.add(camera);
  scene.updateMatrixWorld(true);
  const bus = new EventBus<GameEvent>();
  const fx = new FxDirector(scene, camera, bus);
  const { world } = makeWorld(prims, cfg);
  fx.sync(world, 0);
  fx.update(DT);
  return { scene, camera, bus, fx, world };
}

describe('explosions and hits', () => {
  it('shock ring and burn mark lie on the surface and end at its edge', () => {
    const { bus, fx } = director([box([-1, 0, -7], [1, 2, -5], 'floor')]);
    bus.emit({ type: 'projectileHit', id: 1, weapon: 'rocket', owner: 0, pos: [0, 2.12, -6], normal: [0, 1, 0], hitActor: -1, radius: 3.2 });
    for (let i = 0; i < 12; i++) {
      fx.update(DT);
      for (const q of quads(fx.glow)) {
        if (q.tile !== T_WAVE && q.tile !== T_SCORCH) continue;
        expect(q.pos.y).toBeGreaterThan(2);
        expect(q.pos.y).toBeLessThan(2.06);
        expect(Math.abs(q.x.y)).toBeLessThan(1e-6);
        expect(q.x.length() / 2).toBeLessThan(1.3); // the crate is 2 m wide, the free blast ring 3 m in radius
      }
    }
    expect(quads(fx.glow).some((q) => q.tile === T_SCORCH)).toBe(true);
    fx.dispose();
  });

  it('a rocket that bursts on an actor in mid-air leaves no mark in the air', () => {
    const { bus, fx } = director();
    const blast = (y: number) => {
      fx.clear();
      bus.emit({ type: 'projectileHit', id: 1, weapon: 'rocket', owner: 0, pos: [0, y, -6], normal: [0, 0, 0], hitActor: 3, radius: 3.2 });
      fx.update(DT);
      return quads(fx.glow).filter((q) => q.tile === T_SCORCH || q.tile === T_WAVE);
    };
    expect(blast(8)).toHaveLength(0);
    const low = blast(1);
    expect(low.length).toBeGreaterThan(0);
    for (const q of low) expect(q.pos.y).toBeLessThan(0.06);
    fx.dispose();
  });

  it('armour answers with a ripple and an arc, the bare hull does not', () => {
    const { bus, fx, world } = director([], { dummies: 1 });
    const bot = world.actors.find((a) => a.kind === 'dummy')!;
    const tiles = (armor: number): number[] => {
      bot.armor = armor;
      fx.sync(world, 0);
      fx.clear();
      bot.armor = 0; // handlers run after the damage: the shot that breaks the armour still hits armour
      bus.emit({ type: 'hitscan', actor: 0, weapon: 'pulse', from: [0, 1.5, 0], to: [0, 1.2, -5], hitActor: bot.id, normal: [0, 0, 1], surface: null });
      fx.update(DT);
      return quads(fx.glow).map((q) => q.tile);
    };
    expect(tiles(50)).toEqual(expect.arrayContaining([T_RING, T_ARC]));
    const hull = tiles(0);
    expect(hull).not.toContain(T_RING);
    expect(hull).not.toContain(T_ARC);
    fx.dispose();
  });

  it('two seconds of eight actors firing everything: nothing dropped, no pool full', () => {
    const { bus, fx, world, scene } = director();
    const every = { pulse: 6, shotgun: 54, plasma: 6, rocket: 48, rail: 90 } as const;
    for (let i = 0; i < 120; i++) {
      for (let a = 1; a <= 8; a++) {
        const w = WEAPON_ORDER[a % 5]!;
        if ((i + a * 7) % every[w] !== 0) continue;
        const z = -4 - a;
        bus.emit({ type: 'fire', actor: a, weapon: w, origin: [a, 1.6, 0], dir: [0, 0, -1] });
        if (w === 'rocket' || w === 'plasma') bus.emit({ type: 'projectileHit', id: i, weapon: w, owner: a, pos: [a - 4, 0.1, z], normal: [0, 1, 0], hitActor: -1, radius: 3.2 });
        else for (let k = 0; k < (w === 'shotgun' ? 8 : 1); k++) bus.emit({ type: 'hitscan', actor: a, weapon: w, from: [a, 1.6, 0], to: [a - 4 + k * 0.1, 1, z], hitActor: -1, normal: [0, 0, 1], surface: 'metal' });
      }
      fx.sync(world, 0);
      fx.update(DT);
    }
    expect(fx.particles.additiveDropped).toBe(0);
    expect(fx.particles.alphaDropped).toBe(0);
    expect(fx.glow.dropped).toBe(0);
    expect(fx.particles.additivePeak).toBeLessThan(512);
    expect(fx.particles.alphaPeak).toBeLessThan(64);
    scene.traverse((o) => { if (o instanceof InstancedMesh) expect(o.count).toBeLessThanOrEqual(o.instanceMatrix.count); });
    fx.dispose();
  });

  it('jet and arc tiles are only ever drawn at finite poses', () => {
    const { fx, bus } = director();
    bus.emit({ type: 'fire', actor: 0, weapon: 'plasma', origin: [0, 1.6, 0], dir: [0, -1, 0] }); // straight down: degenerate frame
    bus.emit({ type: 'fire', actor: 0, weapon: 'rocket', origin: [0, 1.6, 0], dir: [0, 1, 0] });
    fx.update(DT);
    const q = quads(fx.glow);
    expect(q.map((s) => s.tile)).toEqual(expect.arrayContaining([T_ARC, T_JET]));
    for (const s of q) expect([...s.pos.toArray(), ...s.x.toArray(), ...s.y.toArray()].every(Number.isFinite)).toBe(true);
    fx.dispose();
  });

  it('the explosion light of the quality preset is dimmed close to the eye only', () => {
    expect(nearLightScale(20)).toBe(1);
    expect(nearLightScale(2.4)).toBeLessThanOrEqual(0.2);
    expect(nearLightScale(0)).toBeGreaterThan(0);
  });
});
