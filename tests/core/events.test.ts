import { describe, expect, it } from 'vitest';
import { EventBus } from '../../src/core/events';
import type { GameEvent } from '../../src/sim/events';

describe('EventBus', () => {
  it('dispatches typed events to matching listeners only', () => {
    const bus = new EventBus<GameEvent>();
    const kills: number[] = [];
    const jumps: number[] = [];
    bus.on('kill', (e) => kills.push(e.victim)); // e is narrowed: has victim
    bus.on('jump', (e) => jumps.push(e.actor));
    bus.emit({ type: 'kill', victim: 3, killer: 1, cause: 'rail', suicide: false });
    bus.emit({ type: 'jump', actor: 2 });
    expect(kills).toEqual([3]);
    expect(jumps).toEqual([2]);
  });
  it('onAny sees everything and unsubscribe works', () => {
    const bus = new EventBus<GameEvent>();
    const seen: string[] = [];
    const off = bus.onAny((e) => seen.push(e.type));
    bus.emit({ type: 'jump', actor: 0 });
    off();
    bus.emit({ type: 'jump', actor: 0 });
    expect(seen).toEqual(['jump']);
  });
  it('allows unsubscribing inside a handler and clear()', () => {
    const bus = new EventBus<GameEvent>();
    let n = 0;
    const off = bus.on('jump', () => { n++; off(); });
    bus.on('jump', () => { n += 10; });
    bus.emit({ type: 'jump', actor: 0 });
    bus.emit({ type: 'jump', actor: 0 });
    expect(n).toBe(21);
    bus.clear();
    bus.emit({ type: 'jump', actor: 0 });
    expect(n).toBe(21);
  });
});
