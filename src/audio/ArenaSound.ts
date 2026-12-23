// Plays the machines and hall events of an arena (arenaSounds.ts) on the ambience bus. Outside the voice pool, so a background
// can never cost a fighter a voice. A machine out of range has no source and no work; the running ones are panned by a plain
// StereoPanner that is corrected ten times a second, which is a fraction of the price of a PannerNode.
import type { ThemeId } from '../core/types';
import type { AudioEngine } from './AudioEngine';
import { ARENA_SCENES, MAX_MACHINES } from './arenaSounds';
import type { ArenaScene, HallEvent, Machine } from './arenaSounds';
import { airCutoff, attenuation, bearing, directionCutoff } from './spatial';
import type { Bearing } from './spatial';
import { RECIPES } from './synth/recipes';
import type { SfxId } from './synth/recipes';

interface Channel { readonly gain: GainNode; readonly filter: BiquadFilterNode; readonly pan: StereoPannerNode; readonly src: AudioBufferSourceNode }
/** On its way out: disconnected by update() once `at` has passed. No `onended`, so nothing holds on to a hall that is gone. */
interface Ending { readonly nodes: readonly AudioNode[]; readonly at: number }
interface Running { readonly machine: Machine; channel: Channel | null; level: number }
interface Pending { readonly event: HallEvent; at: number }

const REFRESH_S = 0.1;
const GLIDE_S = 0.12;
const FADE_S = 0.5;
const WIDTH = 0.72; // nothing in the background sits in one ear only

export class ArenaSound {
  private scene: ArenaScene | null = null;
  private master: GainNode | null = null;
  private machines: Running[] = [];
  private pending: Pending[] = [];
  private readonly ending: Ending[] = [];
  private nextRefresh = 0;
  private readonly b: Bearing = { side: 0, front: 1, up: 0, dist: 0 };
  private readonly order: Running[] = [];

  constructor(private readonly engine: AudioEngine) {}

  /** Machines with a running source (statistics, tests). */
  get active(): number {
    let n = 0;
    for (const m of this.machines) if (m.channel !== null) n++;
    return n;
  }

  setTheme(theme: ThemeId | null, fadeSec: number): void {
    const scene = theme === null ? null : ARENA_SCENES[theme] ?? null;
    if (scene === this.scene) return;
    this.clear(fadeSec);
    this.scene = scene;
  }

  update(): void {
    const engine = this.engine, ctx = engine.context, scene = this.scene;
    if (ctx === null) return;
    const now = ctx.currentTime;
    for (let i = this.ending.length - 1; i >= 0; i--) if (now >= this.ending[i]!.at) { for (const n of this.ending[i]!.nodes) n.disconnect(); this.ending.splice(i, 1); }
    if (scene === null || !engine.ready) return;
    if (this.master === null) this.start(ctx, scene, now);
    if (now < this.nextRefresh) return;
    this.nextRefresh = now + REFRESH_S;
    for (const m of this.machines) {
      const p = m.machine.at, b = bearing(engine.ear, p[0], p[1], p[2], this.b);
      const fade = Math.min(1, Math.max(0, (m.machine.range - b.dist) / (m.machine.range * 0.3)));
      m.level = Math.pow(10, m.machine.level / 20) * (RECIPES[m.machine.id].gain ?? 1) * attenuation(m.machine.ref, b.dist) * fade;
    }
    this.order.sort((a, b) => b.level - a.level);
    for (let i = 0; i < this.order.length; i++) {
      const m = this.order[i]!, wanted = i < MAX_MACHINES && m.level > 0;
      if (wanted && m.channel === null) m.channel = this.open(ctx, m.machine.id, m.machine.rate ?? 1, true, now, Math.random());
      else if (!wanted && m.channel !== null) { this.close(m.channel, now, FADE_S); m.channel = null; }
      if (m.channel !== null) this.aim(m.channel, m.machine.at, m.level, now, GLIDE_S);
    }
    for (const e of this.pending) {
      if (now < e.at) continue;
      e.at = now + pause(e.event);
      const at = e.event.at[Math.floor(Math.random() * e.event.at.length)]!;
      const c = this.open(ctx, e.event.id, (e.event.rate ?? 1) * (0.94 + Math.random() * 0.12), false, now, 0);
      if (c !== null) this.aim(c, at, Math.pow(10, e.event.level / 20) * (RECIPES[e.event.id].gain ?? 1) * attenuation(9, bearing(engine.ear, at[0], at[1], at[2], this.b).dist), now, 0);
    }
  }

  dispose(): void {
    this.clear(0);
    this.scene = null;
  }

  private start(ctx: AudioContext, scene: ArenaScene, now: number): void {
    const g = this.master = ctx.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(1, now + 2);
    g.connect(this.engine.busNode('ambience')!);
    this.machines = scene.machines.map((machine) => ({ machine, channel: null, level: 0 }));
    this.order.push(...this.machines);
    this.pending = scene.events.map((event) => ({ event, at: now + 1.5 + pause(event) * Math.random() }));
  }

  private open(ctx: AudioContext, id: SfxId, rate: number, loop: boolean, now: number, offset: number): Channel | null {
    const buffers = this.engine.bank.buffersFor(ctx, id);
    if (buffers.length === 0 || this.master === null) return null;
    const buffer = buffers[Math.floor(Math.random() * buffers.length)]!;
    const src = ctx.createBufferSource(), gain = ctx.createGain(), filter = ctx.createBiquadFilter(), pan = ctx.createStereoPanner();
    src.buffer = buffer;
    src.loop = loop;
    src.playbackRate.value = rate;
    filter.type = 'lowpass';
    filter.Q.value = 0;
    gain.gain.value = 0;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(pan);
    pan.connect(this.master);
    src.start(now, offset * buffer.duration); // two machines of a kind never run in step
    if (!loop) this.ending.push({ nodes: [src, filter, gain, pan], at: now + buffer.duration / rate + 0.1 });
    return { gain, filter, pan, src };
  }

  private aim(c: Channel, at: readonly [number, number, number], level: number, now: number, glide: number): void {
    const b = bearing(this.engine.ear, at[0], at[1], at[2], this.b);
    const hz = airCutoff(b.dist) * directionCutoff(b, false), side = b.side * WIDTH;
    if (glide > 0) {
      c.gain.gain.setTargetAtTime(level, now, glide);
      c.filter.frequency.setTargetAtTime(hz, now, glide);
      c.pan.pan.setTargetAtTime(side, now, glide);
    } else {
      c.gain.gain.setValueAtTime(level, now);
      c.filter.frequency.setValueAtTime(hz, now);
      c.pan.pan.setValueAtTime(side, now);
    }
  }

  private close(c: Channel, now: number, fadeSec: number): void {
    c.gain.gain.setTargetAtTime(0, now, Math.max(0.005, fadeSec / 4));
    c.src.stop(now + fadeSec + 0.05);
    this.ending.push({ nodes: [c.src, c.filter, c.gain, c.pan], at: now + fadeSec + 0.1 });
  }

  private clear(fadeSec: number): void {
    const ctx = this.engine.context, g = this.master;
    if (ctx !== null && g !== null) {
      const now = ctx.currentTime;
      g.gain.cancelScheduledValues(now);
      g.gain.setValueAtTime(g.gain.value, now);
      g.gain.linearRampToValueAtTime(0, now + Math.max(0.01, fadeSec));
      for (const m of this.machines) if (m.channel !== null) this.close(m.channel, now, fadeSec);
      this.ending.push({ nodes: [g], at: now + fadeSec + 0.1 });
    }
    this.master = null;
    this.machines = [];
    this.order.length = 0;
    this.pending = [];
    this.nextRefresh = 0;
  }
}

function pause(e: HallEvent): number {
  return e.every[0] + Math.random() * (e.every[1] - e.every[0]);
}
