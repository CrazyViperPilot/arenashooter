import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import type { Acoustics, Material } from '../../src/audio/acoustics';
import type { AudioEngine } from '../../src/audio/AudioEngine';
import { GameAudio } from '../../src/audio/GameAudio';
import type { SfxId } from '../../src/audio/synth/recipes';
import { EventBus } from '../../src/core/events';
import type { PickupKind } from '../../src/core/types';
import type { GameEvent } from '../../src/sim/events';
import type { World } from '../../src/sim/World';

interface Call { id: SfxId; pos: Vector3 | null; priority?: number; own?: boolean; variant?: number }
function setup(material: Material | null = null) {
  const calls: Call[] = [], stopped: number[] = [];
  let fights = 0;
  const engine = {
    now: 10, occlusion: null, ear: {},
    play(id: SfxId, o: { pos?: Vector3; followPos?: Vector3; priority?: number; own?: boolean; variant?: number } = {}): number {
      const p = o.pos ?? o.followPos;
      calls.push({ id, pos: p === undefined ? null : p.clone(), priority: o.priority, own: o.own, variant: o.variant });
      return calls.length;
    },
    stop(h: number): void { stopped.push(h); },
    stopFight(): void { fights++; },
    isPlaying: () => true,
  };
  const actor = (id: number, x: number, z: number) => ({ id, pos: new Vector3(x, 0, z), eyePos: new Vector3(x, 1.6, z), armor: 0, groundSurface: 'metal' });
  const actors = [actor(0, 0, 0), actor(1, 10, 0), actor(2, 40, 0)];
  const world = { player: () => actors[0], actors, projectiles: [], pickups: [{ pos: new Vector3(9, 0, 9) }], pads: [] } as unknown as World;
  const bus = new EventBus<GameEvent>();
  const acoustics = material === null ? null : ({ materialAt: () => material, occluded: () => false } as unknown as Acoustics);
  const ga = new GameAudio(engine as unknown as AudioEngine, bus, world, { getOwnMuzzle: null, acoustics });
  return { calls, stopped, bus, ga, engine, actors, fights: () => fights, ids: () => calls.map((c) => c.id) };
}
const shot = (): GameEvent => ({ type: 'hitscan', actor: 1, weapon: 'shotgun', from: [0, 1, 0], to: [5, 1, 5], normal: [1, 0, 0], hitActor: -1, surface: 'metal' }) as unknown as GameEvent;
const damage = (victim: number, attacker: number, armor: number): GameEvent => ({ type: 'damage', victim, attacker, cause: 'pulse', amount: 20, health: 60, armor, dir: null, point: null });

describe('GameAudio: what was hit', () => {
  it('walls answer with their material', () => {
    const want: [Material | null, SfxId][] = [['metal', 'impact_metal'], ['ceramic', 'impact_ceramic'], ['stone', 'impact_stone'], ['wood', 'impact_wood'], ['energy', 'impact_energy'], [null, 'impact_metal']];
    for (const [m, id] of want) { const s = setup(m); s.bus.emit(shot()); expect(s.ids(), `${m}`).toEqual([id]); }
  });

  it('steps and landings too', () => {
    const s = setup('ceramic');
    s.bus.emit({ type: 'footstep', actor: 1, surface: 'metal' });
    s.bus.emit({ type: 'land', actor: 1, speed: 8 });
    expect(s.ids()).toEqual(['footstep_ceramic', 'land_stone']);
  });

  it('armour and bare hits differ, dealt and taken', () => {
    const s = setup();
    s.bus.emit(damage(1, 0, 50)); s.ga.update(0);
    s.engine.now += 1;
    s.bus.emit(damage(1, 0, 0)); s.ga.update(0);
    s.bus.emit(damage(0, 1, 50));
    s.engine.now += 1;
    s.bus.emit(damage(0, 1, 0));
    expect(s.ids()).toEqual(['hit_armor', 'hit_marker', 'hurt_armor', 'hurt']);
  });
});

describe('GameAudio: where it is', () => {
  it('damage is heard on the side of the attacker, a metre away', () => {
    const s = setup();
    s.bus.emit(damage(0, 1, 0));
    expect(s.calls[0]!.pos!.x).toBeCloseTo(1);
    expect(s.calls[0]!.pos!.y).toBeCloseTo(1.6);
  });

  it('damage without an attacker has no direction', () => {
    const s = setup();
    s.bus.emit(damage(0, -1, 0));
    expect(s.calls[0]!.pos).toBeNull();
  });

  it('steps nearby matter more than steps across the hall', () => {
    const s = setup();
    s.bus.emit({ type: 'footstep', actor: 1, surface: 'metal' });
    s.bus.emit({ type: 'footstep', actor: 2, surface: 'metal' });
    expect(s.calls[0]!.priority).toBeGreaterThanOrEqual(50);
    expect(s.calls[1]!.priority).toBeUndefined();
  });
});

describe('GameAudio: items and lifecycle', () => {
  it('weapons and ammo sound like what was picked up', () => {
    const v = (kinds: PickupKind[]): (number | undefined)[] => {
      const s = setup();
      for (const kind of kinds) s.bus.emit({ type: 'pickup', actor: 0, index: 0, kind } as GameEvent);
      return s.calls.map((c) => c.variant);
    };
    expect(v(['weaponShotgun', 'weaponPlasma', 'weaponRocket', 'weaponRail'])).toEqual([0, 1, 2, 3]);
    expect(v(['ammoPulse', 'ammoShells', 'ammoCells', 'ammoRockets', 'ammoSlugs'])).toEqual([0, 1, 2, 3, 4]);
    expect(v(['armorLight', 'armorHeavy'])).toEqual([0, 1]);
  });

  it('a random power-up is announced louder than any item; only the own effect is heard to end', () => {
    const s = setup();
    s.bus.emit({ type: 'pickupRespawn', index: 0, kind: 'mega' });
    s.bus.emit({ type: 'pickupRespawn', index: 0, kind: 'powerDamage' });
    expect(s.calls[1]!.priority!).toBeGreaterThan(s.calls[0]!.priority!);
    s.bus.emit({ type: 'powerupEnd', actor: 1, kind: 'powerDamage' });
    expect(s.calls).toHaveLength(2);
    s.bus.emit({ type: 'powerupEnd', actor: 0, kind: 'powerDamage' });
    expect(s.calls).toHaveLength(3);
  });

  it('own death ends the pump and the charge of the last shot', () => {
    const s = setup();
    s.bus.emit({ type: 'fire', actor: 0, weapon: 'rail', origin: [0, 1.6, 0], dir: [0, 0, -1] });
    const charge = s.ids().indexOf('rail_charge') + 1;
    s.bus.emit({ type: 'kill', victim: 0, killer: 1, cause: 'rocket', suicide: false });
    expect(s.stopped).toContain(charge);
  });

  it('a disposed match is silent and takes its sounds with it', () => {
    const s = setup('metal');
    expect(s.engine.occlusion).not.toBeNull();
    s.ga.dispose();
    expect(s.fights()).toBe(1);
    s.bus.emit(shot());
    expect(s.calls).toEqual([]);
  });
});
