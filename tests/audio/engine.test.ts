import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Matrix4, Vector3 } from 'three';
import { EventBus } from '../../src/core/events';
import { AudioEngine, FLAT_VOICES, HRTF_VOICES, SPATIAL_VOICES, volumeTaper } from '../../src/audio/AudioEngine';
import { GameAudio } from '../../src/audio/GameAudio';
import type { GameEvent } from '../../src/sim/events';
import type { World } from '../../src/sim/World';
import type { SfxId } from '../../src/audio/synth/recipes';

// ---- minimal WebAudio fake -----------------------------------------------------------------------------------
class FParam {
  value: number;
  targets: number[] = [];
  constructor(v = 0) { this.value = v; }
  setValueAtTime(v: number): this { this.value = v; return this; }
  linearRampToValueAtTime(v: number): this { this.value = v; return this; }
  setTargetAtTime(v: number): this { this.targets.push(v); this.value = v; return this; }
  cancelScheduledValues(): this { return this; }
}
class FNode {
  connect(): void {}
  disconnect(): void {}
}
class FGain extends FNode { gain = new FParam(1); }
class FPanner extends FNode {
  panningModel = 'equalpower'; distanceModel = ''; refDistance = 1; rolloffFactor = 1; maxDistance = 0;
  coneInnerAngle = 0; coneOuterAngle = 0;
  positionX = new FParam(); positionY = new FParam(); positionZ = new FParam();
}
class FSource extends FNode {
  buffer: unknown = null; loop = false; playbackRate = new FParam(1); onended: ((e: Event) => void) | null = null;
  started: number | null = null; stopped: number | null = null;
  start(t = 0): void { this.started = t; }
  stop(t = 0): void { this.stopped = t; }
}
class FComp extends FNode { threshold = new FParam(); knee = new FParam(); ratio = new FParam(); attack = new FParam(); release = new FParam(); }
class FBuffer { constructor(readonly channels: number, readonly length: number, readonly sampleRate: number) {} get duration(): number { return this.length / this.sampleRate; } copyToChannel(): void {} }
class FListener { positionX = new FParam(); positionY = new FParam(); positionZ = new FParam(); forwardX = new FParam(); forwardY = new FParam(); forwardZ = new FParam(); upX = new FParam(); upY = new FParam(); upZ = new FParam(); }
class FCtx {
  static last: FCtx | null = null;
  currentTime = 0; state = 'suspended'; destination = new FNode(); listener = new FListener();
  gains: FGain[] = []; panners: FPanner[] = []; sources: FSource[] = [];
  constructor() { FCtx.last = this; }
  createGain(): FGain { const g = new FGain(); this.gains.push(g); return g; }
  createPanner(): FPanner { const p = new FPanner(); this.panners.push(p); return p; }
  createBufferSource(): FSource { const s = new FSource(); this.sources.push(s); return s; }
  createDynamicsCompressor(): FComp { return new FComp(); }
  createBuffer(c: number, l: number, sr: number): FBuffer { return new FBuffer(c, l, sr); }
  resume(): Promise<void> { this.state = 'running'; return Promise.resolve(); }
  suspend(): Promise<void> { this.state = 'suspended'; return Promise.resolve(); }
  close(): Promise<void> { this.state = 'closed'; return Promise.resolve(); }
}

const SUBSET: SfxId[] = ['pulse_fire', 'footstep_metal', 'explosion', 'rocket_flight', 'ui_click', 'hit_marker', 'kill_confirm', 'impact_metal', 'jump'];
let engine: AudioEngine;
let ctx: FCtx;

beforeEach(async () => {
  (globalThis as unknown as { AudioContext: unknown }).AudioContext = FCtx;
  engine = new AudioEngine();
  await engine.prepare({ ids: SUBSET });
  await engine.init();
  ctx = FCtx.last!;
});
afterEach(() => {
  engine.dispose();
  delete (globalThis as unknown as { AudioContext?: unknown }).AudioContext;
});

describe('AudioEngine voice pool', () => {
  it('builds 24 spatial voices (10 HRTF) and runs after init', () => {
    expect(engine.ready).toBe(true);
    expect(ctx.state).toBe('running');
    expect(ctx.panners.length).toBe(SPATIAL_VOICES);
    expect(ctx.panners.filter((p) => p.panningModel === 'HRTF').length).toBe(HRTF_VOICES);
    expect(ctx.panners.every((p) => p.distanceModel === 'inverse')).toBe(true);
    expect(FLAT_VOICES).toBeGreaterThan(0);
  });

  it('spatial play sets panner position; unknown ids / no position are handled', () => {
    const h = engine.play('footstep_metal', { pos: new Vector3(3, 1, -2) });
    expect(h).toBeGreaterThanOrEqual(0);
    expect(engine.isPlaying(h)).toBe(true);
    const used = ctx.panners.find((p) => p.positionX.value === 3)!;
    expect(used.positionY.value).toBe(1);
    expect(used.positionZ.value).toBe(-2);
    expect(engine.play('pickup_health', { pos: new Vector3() })).toBe(-1); // not in the rendered subset
    const f = engine.play('ui_click', { bus: 'ui' });
    expect(f).toBeGreaterThanOrEqual(0);
  });

  it('stop() and stale handles are safe', () => {
    const h = engine.play('footstep_metal', { pos: new Vector3(1, 0, 1) });
    engine.stop(h);
    engine.stop(h);
    engine.stop(-1);
    expect(engine.play('footstep_metal', { pos: new Vector3(1, 0, 1) })).not.toBe(h);
  });

  it('caps loops at maxVoices (rocket_flight ≤ 4)', () => {
    const handles: number[] = [];
    for (let i = 0; i < 7; i++) handles.push(engine.play('rocket_flight', { pos: new Vector3(i, 1, 0), priority: 65 }));
    engine.update(0.016);
    expect(handles.filter((h) => engine.isPlaying(h)).length).toBe(4);
    expect(engine.stats.active).toBe(4);
  });

  it('per-id cap never moves a sound into the other pool (flat stays flat, spatial stays spatial)', () => {
    // jump: maxVoices 3. Three spatial jumps, then a flat one (e.g. the player's own body sound) and vice versa.
    const spatial = [0, 1, 2].map((i) => engine.play('jump', { pos: new Vector3(i, 0, 1) }));
    expect(spatial.every((h) => h >= 0 && h % 64 < 32)).toBe(true);
    const flat = engine.play('jump', { bus: 'sfx' });
    expect(flat).toBeGreaterThanOrEqual(0);
    expect(flat % 64).toBeGreaterThanOrEqual(32); // a flat voice, not one of the panned spatial ones
    expect(spatial.every((h) => engine.isPlaying(h))).toBe(true);
    // the cap now holds 4 (3 spatial + 1 flat): a new spatial jump replaces the oldest spatial one, never the flat one
    const s4 = engine.play('jump', { pos: new Vector3(5, 0, 1) });
    expect(s4 % 64).toBeLessThan(32);
    expect(engine.isPlaying(flat)).toBe(true);
    expect(engine.isPlaying(spatial[0]!)).toBe(false);
  });

  /** Fills the 24 spatial voices using ids whose per-id caps add up to ≥ 24 (footstep 6, impact 6, pulse 8, jump 3, explosion 1). */
  function fillPool(priority: number): number[] {
    const plan: [SfxId, number][] = [['footstep_metal', 6], ['impact_metal', 6], ['pulse_fire', 8], ['jump', 3], ['explosion', 1]];
    const hs: number[] = [];
    let n = 0;
    for (const [id, count] of plan) for (let i = 0; i < count; i++) hs.push(engine.play(id, { pos: new Vector3(3 + n++ * 0.1, 0, 0), priority }));
    engine.update(0.016);
    return hs;
  }

  it('steals the weakest voice for an important sound when the pool is full', () => {
    const hs = fillPool(20);
    expect(hs.every((h) => h >= 0)).toBe(true);
    expect(engine.stats.active).toBe(SPATIAL_VOICES);
    const stolenBefore = engine.stats.stolen;
    const rocket = engine.play('rocket_flight', { pos: new Vector3(2, 0, 0), priority: 65 });
    expect(rocket).toBeGreaterThanOrEqual(0);
    expect(engine.isPlaying(rocket)).toBe(true);
    expect(engine.stats.stolen).toBe(stolenBefore + 1);
    expect(hs.filter((h) => engine.isPlaying(h)).length).toBe(SPATIAL_VOICES - 1);
  });

  it('a full pool of high-priority sounds rejects a low-priority newcomer', () => {
    const hs = fillPool(95);
    expect(hs.every((h) => h >= 0)).toBe(true);
    const dropped = engine.stats.dropped;
    expect(engine.play('rocket_flight', { pos: new Vector3(2, 0, 0), priority: 30 })).toBe(-1);
    expect(engine.stats.dropped).toBe(dropped + 1);
    expect(hs.every((h) => engine.isPlaying(h))).toBe(true);
  });

  it('HRTF slots go to important sounds first', () => {
    const imp = engine.play('explosion', { pos: new Vector3(2, 0, 0), priority: 80 });
    const low = engine.play('footstep_metal', { pos: new Vector3(2.5, 0, 0), priority: 20 });
    expect(imp).toBeGreaterThanOrEqual(0);
    const slot = (h: number): number => h % 64;
    expect(slot(imp)).toBeLessThan(HRTF_VOICES);
    expect(slot(low)).toBeGreaterThanOrEqual(HRTF_VOICES);
  });

  it('culls inaudible far sounds and respects hard distance', () => {
    const m = new Matrix4();
    engine.setListenerFromMatrix(m);
    expect(engine.play('footstep_metal', { pos: new Vector3(0, 0, -200) })).toBe(-1);
    expect(engine.stats.culled).toBeGreaterThan(0);
  });

  it('follow targets update the panner every frame', () => {
    const p = new Vector3(0, 1, -5);
    const h = engine.play('rocket_flight', { followPos: p });
    expect(h).toBeGreaterThanOrEqual(0);
    p.set(7, 2, -9);
    engine.update(0.016);
    const panner = ctx.panners.find((q) => q.positionX.value === 7)!;
    expect(panner.positionZ.value).toBe(-9);
  });

  it('setListenerFromMatrix writes position and orientation (forward −Z)', () => {
    const m = new Matrix4().makeTranslation(1, 2, 3);
    engine.setListenerFromMatrix(m);
    expect(ctx.listener.positionX.value).toBe(1);
    expect(ctx.listener.forwardZ.value).toBeCloseTo(-1);
    expect(ctx.listener.upY.value).toBeCloseTo(1);
  });

  it('volumes use a squared taper; pause ducks the sfx bus', () => {
    expect(volumeTaper(0.5)).toBeCloseTo(0.25);
    expect(volumeTaper(2)).toBe(1);
    engine.setVolumes({ masterVolume: 1, sfxVolume: 1, announcerVolume: 1, ambienceVolume: 0.5 });
    const sfx = engine.busNode('sfx')!.gain as unknown as FParam;
    expect(sfx.value).toBeCloseTo(1);
    engine.setPaused(true);
    expect(sfx.value).toBeLessThan(0.5);
    engine.setPaused(false);
    expect(sfx.value).toBeCloseTo(1);
  });

  it('suspend / resume follow visibility', async () => {
    engine.setSuspended(true);
    expect(ctx.state).toBe('suspended');
    expect(engine.play('ui_click', { bus: 'ui' })).toBe(-1);
    engine.setSuspended(false);
    expect(ctx.state).toBe('running');
  });

  it('ignores document.hidden while an XR session is presenting', async () => {
    const g = globalThis as unknown as { document?: unknown };
    const prev = g.document;
    let hidden = false;
    let handler: (() => void) | null = null;
    g.document = {
      get hidden() { return hidden; },
      addEventListener: (_: string, h: () => void) => { handler = h; },
      removeEventListener: () => {},
    };
    try {
      const e2 = new AudioEngine();
      await e2.prepare({ ids: SUBSET });
      await e2.init(); // registers the visibilitychange handler
      {
        const c2 = FCtx.last!;
        expect(handler).not.toBeNull();
        e2.setXrActive(true);
        expect(c2.state).toBe('running');
        hidden = true;
        handler!();
        expect(c2.state).toBe('running'); // Quest reports hidden in VR: stay audible
        e2.setSuspended(true); // XR visibilityState != visible still suspends
        expect(c2.state).toBe('suspended');
        e2.setSuspended(false);
        expect(c2.state).toBe('running');
        e2.setXrActive(false); // leaving VR with a hidden tab follows the document again
        expect(c2.state).toBe('suspended');
        hidden = false;
        handler!();
        expect(c2.state).toBe('running');
        e2.dispose();
      }
    } finally {
      g.document = prev;
    }
  });
});

// ---- GameAudio mapping ---------------------------------------------------------------------------------------
interface Call { id: SfxId; opts: Record<string, unknown> }
function makeHarness(playerId = 0, lava?: number): { calls: Call[]; bus: EventBus<GameEvent>; ga: GameAudio; engineStub: { now: number } } {
  const calls: Call[] = [];
  const stub = {
    now: 10,
    // GameAudio reuses one scratch options object (consumed synchronously by the engine): snapshot it like the engine does.
    play(id: SfxId, opts: Record<string, unknown> = {}): number { calls.push({ id, opts: { ...opts } }); return calls.length; },
    stop(): void {},
    isPlaying(): boolean { return true; },
  };
  const actors = [
    { id: 0, kind: 'player', pos: new Vector3(0, 0, 0), eyePos: new Vector3(0, 1.6, 0) },
    { id: 1, kind: 'bot', pos: new Vector3(4, 0, 4), eyePos: new Vector3(4, 1.6, 4) },
  ];
  const proj = { active: true, id: 7, pos: new Vector3(1, 1, 1) };
  const world = {
    player: () => (playerId >= 0 ? actors[0] : null),
    actors,
    projectiles: [proj],
    pickups: [{ pos: new Vector3(9, 0, 9) }],
    pads: [{ pos: new Vector3(-3, 0, 3) }],
    map: { lava },
  } as unknown as World;
  const bus = new EventBus<GameEvent>();
  const ga = new GameAudio(stub as unknown as AudioEngine, bus, world, { getOwnMuzzle: (out) => { out.set(0.3, 1.2, -0.4); return true; } });
  return { calls, bus, ga, engineStub: stub };
}

describe('GameAudio event mapping', () => {
  it('own weapon sounds follow the muzzle, enemy fire is positional', () => {
    const { calls, bus } = makeHarness();
    bus.emit({ type: 'fire', actor: 0, weapon: 'rail', origin: [0, 1.6, 0], dir: [0, 0, -1] });
    expect(calls.map((c) => c.id)).toEqual(['rail_fire', 'rail_charge']);
    expect(calls[0]!.opts.followPos).toBeDefined();
    calls.length = 0;
    bus.emit({ type: 'fire', actor: 1, weapon: 'shotgun', origin: [4, 1.6, 4], dir: [0, 0, 1] });
    expect(calls.map((c) => c.id)).toEqual(['shotgun_fire']);
    expect(calls[0]!.opts.pos).toBeDefined();
    expect(calls[0]!.opts.followPos).toBeUndefined();
  });

  it('shotgun adds a delayed pump for the player only', () => {
    const { calls, bus } = makeHarness();
    bus.emit({ type: 'fire', actor: 0, weapon: 'shotgun', origin: [0, 1.6, 0], dir: [0, 0, -1] });
    expect(calls.map((c) => c.id)).toEqual(['shotgun_fire', 'shotgun_pump']);
    expect(calls[1]!.opts.delay).toBeGreaterThan(0.3);
  });

  it('footsteps: per surface, player at −12 dB', () => {
    const { calls, bus } = makeHarness();
    bus.emit({ type: 'footstep', actor: 0, surface: 'grate' });
    bus.emit({ type: 'footstep', actor: 1, surface: 'concrete' });
    bus.emit({ type: 'footstep', actor: 1, surface: 'metal' });
    expect(calls.map((c) => c.id)).toEqual(['footstep_grate', 'footstep_concrete', 'footstep_metal']);
    expect(calls[0]!.opts.volume).toBeCloseTo(0.25);
    expect(calls[1]!.opts.volume).toBe(1);
  });

  it('hit marker / kill confirm are decided per frame; a kill replaces the hit marker', () => {
    const { calls, bus, ga } = makeHarness();
    bus.emit({ type: 'damage', victim: 1, attacker: 0, cause: 'pulse', amount: 8, health: 90, armor: 0, dir: null, point: null });
    ga.update(0.016);
    expect(calls.map((c) => c.id)).toEqual(['hit_marker']);
    calls.length = 0;
    bus.emit({ type: 'damage', victim: 1, attacker: 0, cause: 'rail', amount: 90, health: 0, armor: 0, dir: null, point: null });
    bus.emit({ type: 'kill', victim: 1, killer: 0, cause: 'rail', suicide: false });
    ga.update(0.016);
    expect(calls.map((c) => c.id)).toEqual(['death_bot', 'kill_confirm']);
  });

  it('a death in the lava hisses, in every other abyss it sounds as before', () => {
    for (const lava of [-1.2, undefined]) {
      const { calls, bus } = makeHarness(0, lava);
      bus.emit({ type: 'kill', victim: 1, killer: -1, cause: 'void', suicide: true });
      bus.emit({ type: 'kill', victim: 1, killer: 0, cause: 'rail', suicide: false });
      bus.emit({ type: 'kill', victim: 0, killer: 1, cause: 'void', suicide: false });
      const pit = lava === undefined ? 'death_bot' : 'death_lava';
      expect(calls.map((c) => c.id)).toEqual([pit, 'death_bot', pit]);
      expect(calls[0]!.opts.pos).toBeDefined();
    }
  });

  it('hurt for the player (throttled), none for bot-vs-bot damage', () => {
    const { calls, bus, engineStub } = makeHarness();
    const dmg = (victim: number, attacker: number): GameEvent => ({ type: 'damage', victim, attacker, cause: 'pulse', amount: 10, health: 80, armor: 0, dir: null, point: null });
    bus.emit(dmg(0, 1));
    bus.emit(dmg(0, 1)); // same instant: throttled
    expect(calls.filter((c) => c.id === 'hurt').length).toBe(1);
    engineStub.now += 0.5;
    bus.emit(dmg(0, 1));
    expect(calls.filter((c) => c.id === 'hurt').length).toBe(2);
    calls.length = 0;
    bus.emit({ type: 'damage', victim: 1, attacker: 1, cause: 'pulse', amount: 10, health: 80, armor: 0, dir: null, point: null });
    expect(calls.length).toBe(0);
  });

  it('rocket: flight loop follows the projectile, explosion at impact', () => {
    const { calls, bus } = makeHarness();
    bus.emit({ type: 'projectileFired', id: 7, weapon: 'rocket', owner: 1, pos: [1, 1, 1] });
    expect(calls[0]!.id).toBe('rocket_flight');
    expect(calls[0]!.opts.followPos).toBeDefined();
    bus.emit({ type: 'projectileHit', id: 7, weapon: 'rocket', owner: 1, pos: [5, 0, 5], normal: [0, 1, 0], hitActor: -1, radius: 3.2 });
    expect(calls[1]!.id).toBe('explosion');
  });

  it('pickups, pads, countdown and impacts', () => {
    const { calls, bus } = makeHarness();
    bus.emit({ type: 'pickup', actor: 0, index: 0, kind: 'mega' });
    bus.emit({ type: 'pickup', actor: 1, index: 0, kind: 'armorHeavy' });
    bus.emit({ type: 'jumpPad', actor: 1, index: 0 });
    bus.emit({ type: 'countdown', seconds: 3 });
    bus.emit({ type: 'countdown', seconds: 0 });
    bus.emit({ type: 'hitscan', actor: 1, weapon: 'pulse', from: [0, 0, 0], to: [1, 1, 1], hitActor: -1, normal: [0, 1, 0], surface: 'metal' });
    const ids = calls.map((c) => c.id);
    expect(ids.slice(0, 5)).toEqual(['pickup_mega', 'pickup_armor', 'jumppad', 'countdown_beep', 'match_start']);
    expect(ids[5]).toBe('impact_metal');
  });

  it('impacts are rate limited (shotgun pellets)', () => {
    const { calls, bus } = makeHarness();
    for (let i = 0; i < 12; i++) bus.emit({ type: 'hitscan', actor: 0, weapon: 'shotgun', from: [0, 0, 0], to: [i, 1, 1], hitActor: -1, normal: [0, 1, 0], surface: 'concrete' });
    expect(calls.length).toBe(3);
  });

  it('dispose unsubscribes', () => {
    const { calls, bus, ga } = makeHarness();
    ga.dispose();
    bus.emit({ type: 'jump', actor: 1 });
    expect(calls.length).toBe(0);
  });
});
