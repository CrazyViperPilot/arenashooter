// Christmas mode: hat on the shared head mesh, snowballs instead of rockets / orbs / tracers, no fire. Looks only.
import { type InstancedMesh, Mesh, Object3D, PerspectiveCamera, Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { HULL_HEIGHT } from '../../src/config/constants';
import { WEAPONS } from '../../src/config/weapons';
import { EventBus } from '../../src/core/events';
import { WEAPON_ORDER } from '../../src/core/types';
import { buildBotParts } from '../../src/render/botArmor';
import { botPartTriangles } from '../../src/render/BotViews';
import { FxDirector } from '../../src/render/effects/FxDirector';
import { SNOWBALL_RADIUS, SNOWBALL_SPEED, SnowballTracers } from '../../src/render/effects/Snow';
import { weaponModelTriangles } from '../../src/render/viewmodels/weaponModels';
import type { GameEvent } from '../../src/sim/events';
import { makeWorld } from '../sim/testWorld';

describe('Santa hat', () => {
  it('sits on top of the head and keeps a bot with any weapon inside its triangle budget', () => {
    const plain = buildBotParts(), santa = buildBotParts(true);
    const top = (i: number, parts: typeof plain): number => { parts[i]!.computeBoundingBox(); return parts[i]!.boundingBox!.max.y; };
    expect(top(1, santa)).toBeGreaterThan(top(1, plain) + 0.1);
    for (const i of [0, 2, 3, 4]) expect(santa[i]!.index!.count).toBe(plain[i]!.index!.count);
    for (const w of WEAPON_ORDER) expect(botPartTriangles(true) + weaponModelTriangles(w)).toBeLessThanOrEqual(1500);
    expect(botPartTriangles(true)).toBeGreaterThan(botPartTriangles());
    expect(HULL_HEIGHT).toBe(1.7); // the hat is not part of the hit box
  });
});

describe('snowball tracers', () => {
  it('fly from the muzzle to the hit point and disappear there', () => {
    const root = new Object3D();
    const balls = new SnowballTracers(root);
    balls.spawn(0, 1, 0, 0, 1, -22, 'pulse');
    balls.update(0.1);
    expect(balls.mesh.count).toBe(1);
    const e = balls.mesh.instanceMatrix.array;
    expect(e[14]).toBeCloseTo(-0.1 * SNOWBALL_SPEED, 4);
    expect(e[0]).toBeCloseTo(SNOWBALL_RADIUS.pulse, 5);
    balls.update(0.11);
    expect(balls.mesh.count).toBe(0);
    for (let i = 0; i < 300; i++) balls.spawn(0, 1, 0, 0, 1, -50, 'shotgun'); // more than the pool holds
    balls.update(0.01);
    expect(balls.mesh.count).toBe(96);
    balls.dispose();
    expect(root.children).toHaveLength(0);
  });
});

describe('FxDirector in the Christmas mode', () => {
  const setup = (snow: boolean) => {
    const scene = new Scene(), camera = new PerspectiveCamera();
    scene.add(camera);
    scene.updateMatrixWorld(true);
    const bus = new EventBus<GameEvent>();
    const fx = new FxDirector(scene, camera, bus, snow);
    return { scene, bus, fx, world: makeWorld().world };
  };
  const meshes = (s: Scene): number => { let n = 0; s.traverse((o) => { if ((o as Mesh).isMesh) n++; }); return n; };

  it('draws one mesh more than without, creates none at runtime and drops no particles in a long fight', () => {
    const off = setup(false), on = setup(true);
    expect(meshes(on.scene)).toBe(meshes(off.scene) + 1);
    const n = meshes(on.scene);
    for (let i = 0; i < 90; i++) {
      for (const weapon of WEAPON_ORDER) {
        on.bus.emit({ type: 'fire', actor: 1, weapon, origin: [0, 1.6, 0], dir: [0, 0, -1] });
        if (WEAPONS[weapon].kind === 'hitscan') on.bus.emit({ type: 'hitscan', actor: 1, weapon, from: [0, 1.6, 0], to: [0, 1.6, -20], hitActor: i % 2 - 1, normal: [0, 0, 1], surface: 'concrete' });
        else if (i % 10 === 0) on.bus.emit({ type: 'projectileHit', id: i, weapon, owner: 1, pos: [1, 1, -5], normal: [0, 1, 0], hitActor: -1, radius: WEAPONS[weapon].splashRadius });
      }
      on.fx.sync(on.world, 0.5);
      on.fx.update(1 / 72);
    }
    expect(meshes(on.scene)).toBe(n);
    expect(on.fx.glow.dropped).toBe(0);
    off.fx.dispose();
    on.fx.dispose();
    expect(meshes(on.scene)).toBe(0);
  });

  it('draws rockets and plasma as balls of their own size at the simulated position', () => {
    const { fx, world } = setup(true);
    (['rocket', 'plasma'] as const).forEach((weapon, i) => {
      const p = world.projectiles[i]!;
      p.active = true; p.id = 100 + i; p.weapon = weapon; p.owner = 5; p.radius = 0.1;
      p.pos.set(i, 1, -12); p.prevPos.copy(p.pos); p.vel.copy(new Vector3(0, 0, -20));
    });
    fx.sync(world, 1);
    const mesh: InstancedMesh = fx.projectiles.rockets;
    expect([mesh.count, fx.projectiles.activeRockets, fx.projectiles.activePlasma]).toEqual([2, 1, 1]);
    const e = mesh.instanceMatrix.array;
    expect([e[0], e[14], e[16], e[28]].map((v) => Math.round(v! * 1000) / 1000)).toEqual([SNOWBALL_RADIUS.rocket, -12, SNOWBALL_RADIUS.plasma, 1]);
    fx.dispose();
  });
});
