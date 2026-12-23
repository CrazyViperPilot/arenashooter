import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Matrix4, Vector3 } from 'three';
import { Ambience } from '../../src/audio/Ambience';
import { AudioEngine, HRTF_VOICES } from '../../src/audio/AudioEngine';
import type { VoiceHandle } from '../../src/audio/AudioEngine';
import { ARENA_SCENES, MAX_MACHINES } from '../../src/audio/arenaSounds';
import { OCCLUDED_GAIN, OPEN_HZ } from '../../src/audio/spatial';
import type { SfxId } from '../../src/audio/synth/recipes';
import { FakeContext, installFakeAudio } from './fakeAudio';
import type { Filter, Gain, Panner } from './fakeAudio';

const FIGHT: SfxId[] = ['pulse_fire', 'explosion', 'explosion_near', 'explosion_far', 'rocket_flight', 'footstep_metal', 'hit_marker', 'ui_click'];
let engine: AudioEngine, ctx: FakeContext, restore: () => void;
const start = async (ids: SfxId[]): Promise<void> => {
  engine = new AudioEngine();
  await engine.prepare({ ids });
  await engine.init();
  ctx = FakeContext.last;
};
beforeEach(() => { restore = installFakeAudio(); });
afterEach(() => { engine.dispose(); restore(); });
const step = (s = 0.05): void => { ctx.currentTime += s; engine.update(s); };
const length = (): number => ctx.sources[ctx.sources.length - 1]!.buffer!.length;
/** Gain, filter and panner of the voice that plays at x = `x`. */
function voiceAt(x: number): { pan: Panner; filter: Filter; gain: Gain } {
  const pan = ctx.panners.find((p) => p.positionX.value === x)!;
  const filter = ctx.filters.find((f) => f.outs.includes(pan))!;
  return { pan, filter, gain: ctx.gains.find((g) => g.outs.includes(filter) || g.outs.includes(pan))! };
}

describe('AudioEngine: distance, direction, cover', () => {
  beforeEach(() => start(FIGHT));

  it('an explosion is a different recording near, in the hall and far away', () => {
    const seen = [3, 14, 35].map((d) => { engine.play('explosion', { pos: new Vector3(0, 0, -d) }); return length(); });
    expect(new Set(seen).size).toBe(3);
  });

  it('far voices are duller than near ones, voices behind a wall duller and quieter', () => {
    engine.play('pulse_fire', { pos: new Vector3(3, 0, 0), noJitter: true, priority: 30 });
    engine.play('pulse_fire', { pos: new Vector3(25, 0, 0), noJitter: true, priority: 30 });
    expect(voiceAt(25).filter.frequency.value).toBeLessThan(voiceAt(3).filter.frequency.value);
    engine.occlusion = (x): boolean => x === 25.5;
    engine.play('pulse_fire', { pos: new Vector3(25.5, 0, 0), noJitter: true, priority: 30 });
    expect(voiceAt(25.5).filter.frequency.value).toBeLessThan(voiceAt(25).filter.frequency.value * 0.5);
    expect(voiceAt(25.5).gain.gain.value).toBeCloseTo(voiceAt(25).gain.gain.value * OCCLUDED_GAIN);
  });

  it('own sounds keep their full range, take no HRTF voice and are never behind a wall', () => {
    let asked = 0;
    engine.occlusion = (): boolean => { asked++; return true; };
    engine.play('pulse_fire', { pos: new Vector3(4, 0, 0), own: true, priority: 90 });
    const v = voiceAt(4);
    expect(v.pan.panningModel).toBe('equalpower');
    expect(v.filter.frequency.value).toBe(OPEN_HZ);
    expect(asked).toBe(0);
  });

  it('distant shooters leave the HRTF voices to the near ones', () => {
    const far = engine.play('pulse_fire', { pos: new Vector3(0, 0, -50), priority: 75 });
    const near = engine.play('pulse_fire', { pos: new Vector3(0, 0, -10), priority: 75 });
    expect(far % 64).toBeGreaterThanOrEqual(HRTF_VOICES);
    expect(near % 64).toBeLessThan(HRTF_VOICES);
  });

  it('a static wall check costs one ray per sound, not one per frame', () => {
    let asked = 0;
    engine.occlusion = (): boolean => { asked++; return false; };
    engine.play('pulse_fire', { pos: new Vector3(9, 0, 0) });
    for (let i = 0; i < 10; i++) step(0.01);
    expect(asked).toBe(1);
  });
});

describe('AudioEngine: ducks and lifecycle', () => {
  beforeEach(() => start(FIGHT));

  it('steps back for the announcer and returns; not when the announcer is turned off', () => {
    const count = (): number => ctx.gains.reduce((n, g) => n + g.gain.targets.length, 0);
    engine.setVoiceOver(true);
    const moved = ctx.gains.filter((g) => g.gain.targets.length > 0), low = moved.map((g) => g.gain.value);
    engine.setVoiceOver(false);
    moved.forEach((g, i) => expect(low[i]!).toBeLessThan(g.gain.value * 0.7));
    expect(moved.length).toBe(2);
    engine.setVolumes({ masterVolume: 1, sfxVolume: 1, announcerVolume: 0, ambienceVolume: 0.5 });
    const before = count();
    engine.setVoiceOver(true);
    expect(count()).toBe(before);
  });

  it('stopFight ends the match sounds, keeps the menu, forgets the walls', () => {
    engine.occlusion = (): boolean => true;
    const shot = engine.play('pulse_fire', { pos: new Vector3(2, 0, 0) });
    const rocket = engine.play('rocket_flight', { pos: new Vector3(3, 0, 0) });
    const mark = engine.play('hit_marker', { bus: 'sfx' });
    const click = engine.play('ui_click', { bus: 'ui' });
    engine.stopFight(0.1);
    ctx.currentTime += 0.2;
    engine.update(0.2);
    expect([shot, rocket, mark].some((h) => engine.isPlaying(h))).toBe(false);
    expect(engine.occlusion).toBeNull();
    expect(ctx.sources[3]!.stopped).toBeNull();
    expect(click).toBeGreaterThanOrEqual(0);
  });

  it('resumes a context that something else suspended, but not one it suspended itself', () => {
    step();
    ctx.state = 'suspended'; // headset asleep, audio device changed
    step();
    expect(ctx.state).toBe('running');
    engine.setSuspended(true);
    const n = ctx.resumes;
    for (let i = 0; i < 5; i++) step();
    expect(ctx.state).toBe('suspended');
    expect(ctx.resumes).toBe(n);
  });

  it('a hundred matches leave no voice and no loop behind', () => {
    const hs: VoiceHandle[] = [];
    for (let m = 0; m < 100; m++) {
      for (let i = 0; i < 30; i++) hs.push(engine.play(i % 3 === 0 ? 'rocket_flight' : 'pulse_fire', { pos: new Vector3(i * 0.3, 0, 0) }));
      step();
      engine.stopFight(0.1);
      step(0.2);
      expect(engine.stats.active).toBe(0);
      expect(ctx.running.length).toBe(0);
    }
    expect(ctx.panners.length).toBe(24);
    expect(hs.some((h) => engine.isPlaying(h))).toBe(false);
  });
});

describe('AudioEngine: preparation', () => {
  it('fight sounds are ready before the beds and machines are rendered', async () => {
    engine = new AudioEngine();
    let early = false;
    const yields = async (): Promise<void> => { if (engine.bank.has('pulse_fire') && engine.ready && !engine.bank.has('arena_fan')) early = true; };
    let clock = 0;
    const done = engine.prepare({ ids: ['arena_slag', 'arena_fan', 'pulse_fire', 'ui_click'], budgetMs: 1, now: () => (clock += 5), yielder: yields });
    void engine.init();
    ctx = FakeContext.last;
    await done;
    expect(early).toBe(true);
    expect(engine.bank.has('arena_fan')).toBe(true);
  });
});

describe('arena machines', () => {
  const scene = ARENA_SCENES.foundry!;
  const ids = [...new Set([...scene.machines, ...scene.events].map((m) => m.id)), 'ambience_foundry' as const];
  let ambience: Ambience;
  beforeEach(async () => { await start(ids); ambience = new Ambience(engine); });
  const run = (seconds: number): void => { for (let t = 0; t < seconds; t += 0.05) { step(); ambience.update(0.05); } };
  const listen = (x: number, y: number, z: number): void => engine.setListenerFromMatrix(new Matrix4().makeTranslation(x, y, z));

  it('run while someone is near, within the limit, on the ambience bus and outside the voice pool', () => {
    listen(0, 1.6, 0);
    ambience.setTheme('foundry', 0);
    run(1);
    expect(ambience.arena.active).toBeGreaterThan(0);
    expect(ambience.arena.active).toBeLessThanOrEqual(MAX_MACHINES);
    expect(engine.stats.active).toBe(0);
    expect(ctx.gains.some((g) => g.outs.includes(engine.busNode('ambience') as unknown as Gain))).toBe(true);
  });

  it('a machine out of range stops its source and comes back', () => {
    listen(500, 0, 0);
    ambience.setTheme('foundry', 0);
    run(1);
    expect(ambience.arena.active).toBe(0);
    listen(0, 1.6, 0);
    run(1);
    expect(ambience.arena.active).toBeGreaterThan(0);
  });

  it('pan follows the head and never closes one ear', () => {
    ambience.setTheme('foundry', 0);
    const look = (yaw: number): void => engine.setListenerFromMatrix(new Matrix4().makeRotationY(yaw).setPosition(0, 1.6, 0));
    look(Math.PI / 2); // furnace and extractors stand north and south of the centre
    run(0.3);
    const before = ctx.pans.map((p) => p.pan.value);
    look(-Math.PI / 2);
    run(0.3);
    const after = ctx.pans.map((p) => p.pan.value);
    for (const p of [...before, ...after]) expect(Math.abs(p)).toBeLessThan(0.8);
    expect(before.some((p, i) => Math.abs(p) > 0.2 && Math.sign(p) !== Math.sign(after[i]!))).toBe(true);
  });

  it('events come at different times, once per pause', () => {
    listen(0, 1.6, 0);
    ambience.setTheme('foundry', 0);
    run(60);
    const single = ctx.sources.filter((s) => !s.loop);
    expect(single.length).toBeGreaterThan(6);
    expect(single.length).toBeLessThan(25);
  });

  it('leaves nothing running after the theme is gone, however often it changes', () => {
    listen(0, 1.6, 0);
    for (let i = 0; i < 20; i++) { ambience.setTheme('foundry', 0.2); run(0.5); ambience.setTheme(null, 0.2); run(0.5); }
    expect(ambience.arena.active).toBe(0);
    ctx.currentTime += 5;
    expect(ctx.running.filter((s) => s.loop).length).toBe(0);
    ambience.update(0.05);
    expect(ctx.pans.every((p) => p.outs.length === 0)).toBe(true); // disconnected, not only silent
    expect(ctx.sources.every((s) => s.onended === null)).toBe(true);
  });

  it('arenas without a scene simply have none', () => {
    ambience.setTheme('temple', 0);
    run(0.5);
    expect(ambience.arena.active).toBe(0);
  });
});
