// Ambience loops per theme with crossfade (ARCHITECTURE §10.1 / §10.3). Each layer plays the mono loop twice (left /
// right, 5 s apart, panned ±0.7) through a lowpass whose cutoff and a gain wander slowly at random, so the bed never
// sounds static. Not part of the voice pool; goes straight to the ambience bus. The machines that stand in the first three
// arenas belong to the theme as well (ArenaSound).
import type { ThemeId } from '../core/types';
import type { AudioEngine } from './AudioEngine';
import { ArenaSound } from './ArenaSound';
import { RECIPES } from './synth/recipes';
import type { SfxId } from './synth/recipes';

const THEME_SFX: Record<ThemeId, SfxId> = {
  foundry: 'ambience_foundry',
  reactor: 'ambience_reactor',
  spire: 'ambience_spire',
  temple: 'ambience_temple',
  district: 'ambience_district',
  archive: 'ambience_archive',
  caravan: 'ambience_caravan',
  caldera: 'ambience_caldera',
  meridian: 'ambience_meridian',
  canyon: 'ambience_canyon',
  academy: 'ambience_academy',
  highline: 'ambience_highline',
  lobby: 'ambience_lobby',
  grey: 'ambience_lobby',
};

/** Lowpass range per theme (Hz) and gain wander depth. */
const THEME_MOD: Record<string, { fMin: number; fMax: number; gMin: number }> = {
  ambience_foundry: { fMin: 700, fMax: 2400, gMin: 0.75 },
  ambience_reactor: { fMin: 1200, fMax: 4500, gMin: 0.78 },
  ambience_spire: { fMin: 600, fMax: 2800, gMin: 0.68 },
  ambience_temple: { fMin: 900, fMax: 4200, gMin: 0.7 },
  ambience_district: { fMin: 1100, fMax: 5200, gMin: 0.75 },
  ambience_archive: { fMin: 420, fMax: 2600, gMin: 0.72 },
  ambience_caravan: { fMin: 700, fMax: 4400, gMin: 0.62 },
  ambience_caldera: { fMin: 380, fMax: 3400, gMin: 0.7 },
  ambience_meridian: { fMin: 600, fMax: 5000, gMin: 0.66 },
  ambience_canyon: { fMin: 900, fMax: 6200, gMin: 0.72 },
  ambience_academy: { fMin: 600, fMax: 4600, gMin: 0.72 },
  ambience_highline: { fMin: 700, fMax: 5200, gMin: 0.72 },
  ambience_lobby: { fMin: 1500, fMax: 3500, gMin: 0.85 },
};

const SIDE_GAIN = 0.62; // two sources per layer sum to ≈ 1.2×

interface Layer {
  readonly id: SfxId;
  readonly fade: GainNode;
  readonly mod: GainNode;
  readonly lp: BiquadFilterNode;
  readonly sources: AudioBufferSourceNode[];
  readonly nodes: AudioNode[];
  modTimer: number;
  stopAt: number; // audio time at which a fading-out layer is torn down (0 = live)
}

export class Ambience {
  private current: Layer | null = null;
  private readonly fading: Layer[] = [];
  readonly arena: ArenaSound;
  private wanted: ThemeId | null = null;
  private wantedFade = 2;
  /** 0..1, the wind of a climb: low down it is dull and quiet. 1 everywhere else. */
  private level = 1;
  private startedFor: ThemeId | null = null;

  constructor(private readonly engine: AudioEngine) {
    this.arena = new ArenaSound(engine);
  }

  /** Theme currently requested (null = silence). */
  get theme(): ThemeId | null {
    return this.wanted;
  }

  /** Crossfades to the theme's loop (`null` fades everything out). Safe before the engine is ready. */
  setTheme(theme: ThemeId | null, fadeSec = 2.0): void {
    this.wanted = theme;
    this.wantedFade = fadeSec;
    this.level = 1;
    this.arena.setTheme(theme, fadeSec);
    this.sync();
  }

  /** How much of the bed is heard; small steps are left out, so it costs nothing per frame. */
  setLevel(level: number): void {
    if (Math.abs(level - this.level) < 0.04) return;
    this.level = level;
    const ctx = this.engine.context;
    if (ctx !== null && this.current !== null) this.retarget(this.current, ctx.currentTime);
  }

  /** Per frame: starts a pending theme once the engine is ready, wanders the modulation, retires old layers. */
  update(dt: number): void {
    this.sync();
    this.arena.update();
    const ctx = this.engine.context;
    if (ctx === null) return;
    const now = ctx.currentTime;
    const cur = this.current;
    if (cur !== null) {
      cur.modTimer -= dt;
      if (cur.modTimer <= 0) this.retarget(cur, now);
    }
    for (let i = this.fading.length - 1; i >= 0; i--) {
      const l = this.fading[i]!;
      if (now >= l.stopAt) {
        this.teardown(l);
        this.fading.splice(i, 1);
      }
    }
  }

  dispose(): void {
    this.setTheme(null, 0);
    this.arena.dispose();
    for (const l of this.fading) this.teardown(l);
    this.fading.length = 0;
  }

  private sync(): void {
    const ctx = this.engine.context;
    if (ctx === null || !this.engine.ready) return;
    const want = this.wanted;
    if (want === this.startedFor && (want === null || this.current !== null)) return;
    const now = ctx.currentTime;
    const id = want === null ? null : THEME_SFX[want];
    if (this.current !== null && id !== null && this.current.id === id) {
      this.startedFor = want;
      return; // grey → lobby etc. map to the same loop
    }
    if (id !== null) {
      const buffers = this.engine.bank.buffersFor(ctx, id);
      if (buffers.length === 0) return; // not rendered yet: retry next update
    }
    const fade = Math.max(0, this.wantedFade);
    if (this.current !== null) this.retire(this.current, now, fade);
    this.current = id === null ? null : this.startLayer(id, now, fade);
    this.startedFor = want;
  }

  private startLayer(id: SfxId, now: number, fadeSec: number): Layer {
    const engine = this.engine;
    const ctx = engine.context!;
    const buffer = engine.bank.buffersFor(ctx, id)[0]!;
    const bus = engine.busNode('ambience')!;
    const fade = ctx.createGain();
    fade.gain.setValueAtTime(0, now);
    fade.gain.linearRampToValueAtTime(1, now + Math.max(0.01, fadeSec));
    const mod = ctx.createGain();
    mod.gain.value = 1;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.5;
    lp.frequency.value = THEME_MOD[id]!.fMax;
    mod.connect(fade);
    lp.connect(mod);
    fade.connect(bus);
    const sources: AudioBufferSourceNode[] = [];
    const nodes: AudioNode[] = [fade, mod, lp];
    for (let side = 0; side < 2; side++) {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const pan = ctx.createStereoPanner();
      pan.pan.value = side === 0 ? -0.7 : 0.7;
      const g = ctx.createGain();
      g.gain.value = SIDE_GAIN * (RECIPES[id].gain ?? 1);
      src.connect(g);
      g.connect(pan);
      pan.connect(lp);
      src.start(now, side === 0 ? 0 : buffer.duration * 0.5);
      sources.push(src);
      nodes.push(pan, g);
    }
    const layer: Layer = { id, fade, mod, lp, sources, nodes, modTimer: 1 + Math.random() * 2, stopAt: 0 };
    return layer;
  }

  private retarget(l: Layer, now: number): void {
    const m = THEME_MOD[l.id]!;
    const f = m.fMin + (m.fMax - m.fMin) * Math.random();
    const g = m.gMin + (1 - m.gMin) * Math.random();
    l.lp.frequency.setTargetAtTime(f * (0.35 + 0.65 * this.level), now, 1.6);
    l.mod.gain.setTargetAtTime(g * (0.3 + 0.7 * this.level), now, 1.4);
    l.modTimer = 2 + Math.random() * 3.5;
  }

  private retire(l: Layer, now: number, fadeSec: number): void {
    const g = l.fade.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(0, now + Math.max(0.01, fadeSec));
    l.stopAt = now + Math.max(0.01, fadeSec) + 0.1;
    this.fading.push(l);
  }

  private teardown(l: Layer): void {
    for (const s of l.sources) {
      try { s.stop(); } catch { /* already stopped */ }
      s.disconnect();
    }
    for (const n of l.nodes) n.disconnect();
  }
}
