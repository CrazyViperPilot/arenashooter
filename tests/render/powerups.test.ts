// Random power-ups on screen: hologram swap in the one pickup batch, glow of opponents, models.
import { PerspectiveCamera, Scene, type BatchedMesh } from 'three';
import { describe, expect, it } from 'vitest';
import { POWER_COLORS, POWER_KINDS } from '../../src/config/powerups';
import { EventBus } from '../../src/core/events';
import { FxDirector } from '../../src/render/effects/FxDirector';
import { buildPowerModel } from '../../src/render/powerModels';
import type { GameEvent } from '../../src/sim/events';
import { respawnActor } from '../../src/sim/spawns';
import { makeWorld, place, run } from '../sim/testWorld';

function rig() {
  const scene = new Scene(), camera = new PerspectiveCamera();
  scene.add(camera);
  return new FxDirector(scene, camera, new EventBus<GameEvent>());
}

describe('power-up holograms', () => {
  it('are small, centred, shaded and all different', () => {
    const sizes = new Set<string>();
    for (const k of POWER_KINDS) {
      const g = buildPowerModel(k);
      g.computeBoundingBox();
      const b = g.boundingBox!;
      expect(g.getAttribute('position').count / 3, k).toBeLessThanOrEqual(400);
      for (const axis of ['x', 'y', 'z'] as const) {
        expect(b.max[axis] - b.min[axis], k).toBeLessThan(0.8);
        expect(Math.abs(b.max[axis] + b.min[axis]) / 2, k).toBeLessThan(0.06);
      }
      const c = g.getAttribute('color').array as Float32Array;
      expect(Math.max(...c) - Math.min(...c), k).toBeGreaterThan(0.2);
      sizes.add(`${b.max.x.toFixed(2)} ${b.max.y.toFixed(2)}`);
      g.dispose();
    }
    expect(sizes.size).toBe(POWER_KINDS.length);
    expect(new Set(Object.values(POWER_COLORS)).size).toBe(POWER_KINDS.length);
  });

  it('take the place of the ammo box and give it back, without new instances', () => {
    const fx = rig();
    const { world, player } = makeWorld([], {}, { pickups: [{ kind: 'health', pos: [-20, 0, 0] }, { kind: 'ammoCells', pos: [20, 0, 0] }] });
    place(player, 0, 0, 0);
    const batch: BatchedMesh = fx.pickups.batchMesh;
    fx.sync(world, 0);
    const ammo = batch.getGeometryIdAt(1), count = batch.instanceCount;
    run(world, 60 * 61);
    expect(world.powerup.slot).toBe(1);
    fx.sync(world, 0);
    fx.update(0.016);
    expect(batch.getGeometryIdAt(1)).not.toBe(ammo);
    expect(fx.discs.count).toBe(1); // the ring that shows how long it stays
    run(world, 60 * 26);
    fx.sync(world, 0);
    fx.update(0.016);
    expect(batch.getGeometryIdAt(1)).toBe(ammo);
    expect(batch.instanceCount).toBe(count);
    expect(fx.discs.count).toBe(0);
    fx.dispose();
  });
});

describe('PowerAura', () => {
  it('surrounds opponents with an effect, not the player and not the dead', () => {
    const fx = rig();
    const { world, player } = makeWorld();
    const bot = world.addActor('bot', 'B', 0xff0000);
    respawnActor(world, bot);
    const quads = (): number => { fx.sync(world, 1); fx.update(0.016); return fx.glow.count; };
    const none = quads();
    player.power = 'powerDamage';
    player.powerUntil = world.time + 10;
    expect(quads()).toBe(none);
    bot.power = 'powerDamage';
    bot.powerUntil = world.time + 10;
    const some = quads();
    expect(some).toBeGreaterThan(none);
    bot.power = 'powerShield';
    expect(quads()).toBe(some + 1); // the closed ring
    bot.alive = false;
    expect(quads()).toBe(none);
    fx.dispose();
  });

  it('no countdown ring at a spot the variant leaves empty', () => {
    const fx = rig();
    const { world, player } = makeWorld([], { variant: 'oneHit' }, { pickups: [{ kind: 'health', pos: [-20, 0, 0] }, { kind: 'ammoCells', pos: [20, 0, 0] }] });
    place(player, 0, 0, 0);
    fx.sync(world, 0);
    fx.update(0.016);
    expect(fx.discs.count).toBe(0);
    fx.dispose();
  });
});
