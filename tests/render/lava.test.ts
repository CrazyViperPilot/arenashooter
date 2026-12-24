// Arenas with `MapDef.lava`: nothing is drawn below the mirror, and a death in it throws embers instead of the usual burst.
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { WEAPONS } from '../../src/config/weapons';
import { EventBus } from '../../src/core/events';
import { FxDirector } from '../../src/render/effects/FxDirector';
import type { GameEvent } from '../../src/sim/events';
import { makeWorld, place } from '../sim/testWorld';

const DT = 1 / 72, LAVA = -1.2;
function scene(lava: number | undefined) {
  const root = new Scene(), camera = new PerspectiveCamera(), bus = new EventBus<GameEvent>();
  camera.position.set(0, 4, 0);
  root.add(camera);
  root.updateMatrixWorld(true);
  const fx = new FxDirector(root, camera, bus), { world, player } = makeWorld([], {}, lava === undefined ? { killY: -10 } : { killY: -1.4, lava });
  fx.sync(world, 1);
  fx.update(DT);
  return { fx, bus, world, player };
}
/** A rocket that flies straight down from 1 m above the floor level, past the edge of everything. */
function rocket(world: ReturnType<typeof makeWorld>['world']): void {
  const p = world.projectiles[0]!;
  p.active = true; p.id = 77; p.weapon = 'rocket'; p.owner = 0; p.radius = WEAPONS.rocket.projectileRadius ?? 0.1;
  p.vel.set(0, -20, 0);
  p.prevPos.set(40, 1, 0);
  p.pos.set(40, 1, 0);
}

it('a projectile vanishes at the mirror with one splash; without lava it flies on in sight', () => {
  for (const lava of [LAVA, undefined]) {
    const { fx, world } = scene(lava), at = new Vector3();
    rocket(world);
    let splash = 0, below = false;
    for (let i = 0; i < 20; i++) {
      const p = world.projectiles[0]!, count = fx.particles.additiveCount;
      p.prevPos.copy(p.pos);
      p.pos.y -= 20 / 60;
      fx.sync(world, 1);
      if (fx.particles.additiveCount > count + 4) splash++;
      if (fx.projectiles.getVisual(0, at) && at.y < LAVA) below = true;
    }
    expect(below, String(lava)).toBe(lava === undefined);
    expect(splash, String(lava)).toBe(lava === undefined ? 0 : 1);
    expect(world.projectiles[0]!.active, 'the simulation is not touched').toBe(true);
    fx.dispose();
  }
});

it('hits and blasts under the mirror are not drawn, a hitscan shot ends at it', () => {
  const { fx, bus } = scene(LAVA);
  const before = fx.particles.additiveCount + fx.particles.alphaCount;
  bus.emit({ type: 'projectileHit', id: 1, weapon: 'rocket', owner: 0, pos: [0, -1.3, -6], normal: [0, 1, 0], hitActor: -1, radius: 3.2 });
  expect(fx.particles.additiveCount + fx.particles.alphaCount).toBe(before);
  const spawn: number[][] = [];
  const beams = fx.beams as unknown as { spawn: (...a: number[]) => void }, real = beams.spawn;
  beams.spawn = (...a: number[]) => { spawn.push(a.slice(0, 6)); real.apply(fx.beams, a); };
  bus.emit({ type: 'hitscan', actor: 5, weapon: 'pulse', from: [0, 2, 0], to: [8, -6, 0], hitActor: -1, normal: [0, 0, 0], surface: null } as unknown as GameEvent);
  expect(spawn.length).toBeGreaterThan(0);
  for (const s of spawn) { expect(s[4]).toBeCloseTo(LAVA, 5); expect(s[3]).toBeCloseTo(3.2, 5); }
  fx.dispose();
});

it('a death in the lava bursts on the mirror, within the pools and gone after two seconds', () => {
  const { fx, bus, world, player } = scene(LAVA);
  place(player, 3, -1.5, 2);
  const idle = fx.particles.additiveCount + fx.particles.alphaCount;
  bus.emit({ type: 'kill', killer: -1, victim: player.id, cause: 'void', suicide: true });
  const burst = fx.particles.additiveCount + fx.particles.alphaCount - idle;
  expect(burst).toBeGreaterThan(15);
  expect(burst).toBeLessThan(80);
  for (let i = 0; i < 2 / DT; i++) { fx.sync(world, 1); fx.update(DT); }
  expect(fx.particles.additiveCount + fx.particles.alphaCount).toBeLessThanOrEqual(idle + 2);
  fx.dispose();
});
