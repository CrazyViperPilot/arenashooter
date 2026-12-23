import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { EventBus } from '../../src/core/events';
import type { Hand, WeaponId } from '../../src/core/types';
import { PICKUPS } from '../../src/config/pickups';
import type { GameEvent } from '../../src/sim/events';
import type { World } from '../../src/sim/World';
import { WEAPONS } from '../../src/config/weapons';
import * as patterns from '../../src/xr/GameHaptics';
import { FIRE_HAPTICS, GameHaptics, PICKUP_HAPTICS } from '../../src/xr/GameHaptics';
import type { HapticPattern } from '../../src/xr/GameHaptics';
import { Haptics } from '../../src/xr/haptics';

interface Felt { hand: Hand; t: number; strength: number; ms: number }
function setup(gun: Hand = 'right', scale = 1): { felt: Felt[]; bus: EventBus<GameEvent>; h: GameHaptics; run(s: number): void; of(hand: Hand): Felt[] } {
  const felt: Felt[] = [];
  let now = 0;
  const pad = (hand: Hand): Gamepad => ({ hapticActuators: [{ pulse: (strength: number, ms: number) => { felt.push({ hand, t: now, strength, ms }); return Promise.resolve(true); } }] }) as unknown as Gamepad;
  const pads = { left: pad('left'), right: pad('right') };
  const actors = [
    { id: 0, pos: new Vector3(0, 0, 0), viewYaw: 0 }, { id: 1, pos: new Vector3(8, 0, 0), viewYaw: 0 }, { id: 2, pos: new Vector3(0, 0, -8), viewYaw: 0 },
  ];
  const world = { player: () => actors[0], actors } as unknown as World;
  const bus = new EventBus<GameEvent>();
  const h = new GameHaptics(new Haptics((hand) => pads[hand], () => ({ haptics: scale })), bus, world, () => gun);
  return { felt, bus, h, run(s) { for (let t = 0; t < s; t += 1 / 90) { now += 1 / 90; h.update(1 / 90); } }, of: (hand) => felt.filter((f) => f.hand === hand) };
}
const fire = (weapon: WeaponId, actor = 0): GameEvent => ({ type: 'fire', actor, weapon, origin: [0, 1, 0], dir: [0, 0, -1] });
const hit = (attacker: number, amount: number, armor = 0): GameEvent => ({ type: 'damage', victim: 0, attacker, cause: 'pulse', amount, health: 50, armor, dir: null, point: null });

describe('GameHaptics', () => {
  it('every weapon has its own pattern, in the hand that holds it', () => {
    const seen = new Set<string>();
    for (const w of Object.keys(FIRE_HAPTICS) as WeaponId[]) {
      const s = setup('left');
      s.bus.emit(fire(w));
      s.run(2);
      expect(s.of('right')).toEqual([]);
      seen.add(s.felt.map((f) => `${f.strength.toFixed(2)}/${f.ms}`).join());
    }
    expect(seen.size).toBe(5);
  });

  it('the breacher is felt as two barrels and two pump strokes', () => {
    const s = setup();
    s.bus.emit(fire('shotgun'));
    s.run(1);
    expect(s.felt.length).toBe(4);
    expect(s.felt[1]!.t).toBeCloseTo(0.068, 1);
    expect(s.felt[2]!.t).toBeGreaterThan(0.45);
  });

  it('is never a continuous buzz: patterns are short and automatic fire rests more than half the time', () => {
    const all: HapticPattern[] = [...Object.values(patterns).filter((p): p is HapticPattern => typeof p === 'object' && 'pulses' in p), ...Object.values(FIRE_HAPTICS), ...Object.values(PICKUP_HAPTICS).map((p) => p.pattern)];
    for (const p of all) for (const [at, strength, ms] of p.pulses) {
      expect(strength).toBeGreaterThan(0);
      expect(strength).toBeLessThanOrEqual(1);
      expect(ms).toBeLessThanOrEqual(130);
      expect(at).toBeLessThan(1.5);
    }
    for (const [id, p] of Object.entries(FIRE_HAPTICS)) {
      const on = p.pulses.reduce((n, [, , ms]) => n + ms, 0) / 1000;
      expect(on / WEAPONS[id as WeaponId].cooldown, id).toBeLessThan(0.5);
    }
  });

  it('a hit is stronger in the hand on the side it came from', () => {
    const s = setup();
    s.bus.emit(hit(1, 60)); // from the right
    expect(s.of('right')[0]!.strength).toBeGreaterThan(s.of('left')[0]!.strength * 1.5);
    const f = setup();
    f.bus.emit(hit(2, 60)); // from ahead
    expect(f.of('right')[0]!.strength).toBeCloseTo(f.of('left')[0]!.strength);
  });

  it('armour takes the edge off; a burst is thinned out, a heavy hit never', () => {
    const a = setup(), b = setup();
    a.bus.emit(hit(2, 40)); b.bus.emit(hit(2, 40, 50));
    expect(b.felt[0]!.strength).toBeLessThan(a.felt[0]!.strength);
    const s = setup();
    for (let i = 0; i < 5; i++) s.bus.emit(hit(2, 8));
    expect(s.felt.length).toBe(2);
    s.bus.emit(hit(2, 90));
    expect(s.felt.length).toBe(4);
  });

  it('small things wait behind big ones', () => {
    const s = setup();
    s.bus.emit(hit(2, 60));
    const n = s.felt.length;
    s.bus.emit({ type: 'dryFire', actor: 0, weapon: 'pulse' });
    expect(s.felt.length).toBe(n);
    s.run(0.3);
    s.bus.emit({ type: 'dryFire', actor: 0, weapon: 'pulse' });
    expect(s.felt.length).toBe(n + 1);
  });

  it('every item is covered; power items go to both hands', () => {
    for (const k of Object.keys(PICKUPS)) expect(PICKUP_HAPTICS[k as keyof typeof PICKUP_HAPTICS], k).toBeDefined();
    expect(PICKUP_HAPTICS.mega.to).toBe('both');
    expect(PICKUP_HAPTICS.armorHeavy.to).toBe('both');
    expect(PICKUP_HAPTICS.health.to).toBe('off');
    expect(PICKUP_HAPTICS.weaponRail.to).toBe('gun');
  });

  it('others do not shake the player, except a rocket next to them', () => {
    const s = setup();
    s.bus.emit(fire('rail', 1));
    s.bus.emit({ type: 'projectileHit', id: 1, owner: 1, weapon: 'rocket', pos: [30, 0, 0], normal: [0, 1, 0], hitActor: -1, radius: 4 });
    expect(s.felt).toEqual([]);
    s.bus.emit({ type: 'projectileHit', id: 1, owner: 1, weapon: 'rocket', pos: [2, 0, 0], normal: [0, 1, 0], hitActor: -1, radius: 4 });
    expect(s.felt.length).toBe(2);
  });

  it('death cancels the rest of a shot; pause cancels everything; dispose unsubscribes', () => {
    const s = setup();
    s.bus.emit(fire('rail'));
    s.bus.emit({ type: 'kill', victim: 0, killer: 1, cause: 'rocket', suicide: false });
    s.run(2);
    expect(s.of('right').length).toBe(3); // shot, then the two of the death pattern
    const p = setup();
    p.bus.emit(fire('shotgun'));
    p.h.clear();
    p.run(1);
    expect(p.felt.length).toBe(1);
    p.h.dispose();
    p.bus.emit(fire('shotgun'));
    expect(p.felt.length).toBe(1);
  });

  it('respects the strength setting and controllers without a motor', () => {
    const half = setup('right', 0.5), off = setup('right', 0);
    half.bus.emit(fire('rail')); off.bus.emit(fire('rail'));
    expect(half.felt[0]!.strength).toBeCloseTo(0.5);
    expect(off.felt).toEqual([]);
    const bus = new EventBus<GameEvent>();
    const world = { player: () => ({ id: 0, pos: new Vector3(), viewYaw: 0 }), actors: [] } as unknown as World;
    const h = new GameHaptics(new Haptics((hand) => (hand === 'left' ? null : ({} as Gamepad)), () => ({ haptics: 1 })), bus, world, () => 'right');
    expect(() => { bus.emit(fire('shotgun')); bus.emit(hit(-1, 30)); h.update(1); }).not.toThrow();
  });
});
