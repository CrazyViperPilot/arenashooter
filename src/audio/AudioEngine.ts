// WebAudio engine (ARCHITECTURE §4.17, §10.1): context + buses + compressor/limiter, a 24-voice spatial pool
// (10 HRTF + 14 equalpower panners) with priority stealing, 6 flat (non-spatial) voices for UI / announcer / own-body
// feedback, listener updates, follow targets and volume control from Settings.
import type { Matrix4, Object3D, Vector3 } from 'three';
import type { Settings } from '../config/settings';
import { RECIPES, SFX_IDS } from './synth/recipes';
import type { SfxId } from './synth/recipes';
import { SfxBank } from './synth/sfxBank';
import type { RenderOptions } from './synth/sfxBank';

export type Bus = 'sfx' | 'ui' | 'announcer' | 'ambience';
export interface PlayOptions {
  /** Static world position (spatialised). */
  pos?: Vector3;
  /** Object whose world position the voice follows every `update()` (spatialised). */
  follow?: Object3D;
  /** Live position reference followed every `update()` (e.g. `Projectile.pos`; spatialised, never mutated). */
  followPos?: Vector3;
  /** Linear volume multiplier (default 1). */
  volume?: number;
  /** Playback-rate multiplier (default 1); ±4 % jitter is added unless `noJitter`. */
  rate?: number;
  /** Voice priority 0..100 (default: recipe priority). */
  priority?: number;
  /** Destination bus (default: 'sfx'; `playBuffer` defaults to 'announcer'). */
  bus?: Bus;
  /** Force looping on / off (default: the recipe's `loop`). */
  loop?: boolean;
  /** Start after this many seconds (scheduled on the audio clock). */
  delay?: number;
  /** Fixed variant index (default: random, never the same twice in a row). */
  variant?: number;
  /** Panner refDistance override in metres. */
  ref?: number;
  /** Skip rate / gain randomisation. */
  noJitter?: boolean;
}
export type VoiceHandle = number; // -1 = not played

export const SPATIAL_VOICES = 24;
export const HRTF_VOICES = 10;
export const FLAT_VOICES = 6;

const ROLLOFF = 1.1;
const MAX_DISTANCE = 60;
const HARD_CULL_DISTANCE = 90;
const CULL_GAIN = 0.004; // below this effective linear gain (≈ −48 dB) a sound is not worth a voice
const STEAL_FADE = 0.006;
const HANDLE_SLOTS = 64;

/** Taper from a 0..1 slider to a linear gain (≈ perceptual). */
export function volumeTaper(v: number): number {
  const c = v < 0 ? 0 : v > 1 ? 1 : v;
  return c * c;
}

/** Per-bus trim before the user volume. */
const BUS_BASE: Record<Bus, number> = { sfx: 1, ui: 0.9, announcer: 1, ambience: 1 };

interface Voice {
  readonly index: number;
  readonly spatial: boolean;
  readonly hrtf: boolean;
  readonly gain: GainNode;
  readonly panner: PannerNode | null;
  src: AudioBufferSourceNode | null;
  active: boolean;
  gen: number;
  id: SfxId | null;
  priority: number;
  startTime: number;
  endTime: number;
  loop: boolean;
  follow: Object3D | null;
  followPos: Vector3 | null;
  x: number; y: number; z: number;
  dist: number;
  bus: Bus | null;
  readonly onEnded: (ev: Event) => void;
}

export interface AudioStats {
  active: number;
  activeHrtf: number;
  activeFlat: number;
  played: number;
  stolen: number;
  dropped: number;
  culled: number;
}

export class AudioEngine {
  readonly bank: SfxBank;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private comp: DynamicsCompressorNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private readonly busNodes: Partial<Record<Bus, GainNode>> = {};
  private readonly spatial: Voice[] = [];
  private readonly flat: Voice[] = [];
  private bankReady = false;
  private preparing: Promise<void> | null = null;
  private genCounter = 0;
  private readonly lastVariant: Record<string, number> = {};
  // volumes
  private vol = { master: 0.8, sfx: 1, announcer: 1, ambience: 0.5 };
  private paused = false;
  private suspended = false;
  private wasRunningBeforeSuspend = false;
  private visHandler: (() => void) | null = null;
  /** True while an immersive XR session is presenting: `document.hidden` is then meaningless (Quest Browser may report it). */
  private xrActive = false;
  // listener cache (for distance scoring)
  private lx = 0; private ly = 0; private lz = 0;
  readonly stats: AudioStats = { active: 0, activeHrtf: 0, activeFlat: 0, played: 0, stolen: 0, dropped: 0, culled: 0 };
  private playAllToken = 0;
  private playAllRunning = false;

  constructor(bank: SfxBank = new SfxBank()) {
    this.bank = bank;
  }

  // -------------------------------------------------------------------------------------------------------------
  // Lifecycle

  /** True once the context exists, is not closed and the SFX bank is rendered. */
  get ready(): boolean {
    return this.ctx !== null && this.ctx.state !== 'closed' && this.bankReady;
  }

  get context(): AudioContext | null {
    return this.ctx;
  }

  /** Audio clock (0 before init). */
  get now(): number {
    return this.ctx !== null ? this.ctx.currentTime : 0;
  }

  busNode(b: Bus): GainNode | null {
    return this.busNodes[b] ?? null;
  }

  /**
   * Renders the SFX bank (pure DSP, no AudioContext, so it can run at boot behind the loading screen, before any user
   * gesture). Time-sliced; safe to call repeatedly.
   */
  prepare(opts: RenderOptions = {}): Promise<void> {
    if (this.bankReady) return Promise.resolve();
    if (this.preparing === null) {
      this.preparing = this.bank.renderAll(opts).then(() => {
        this.bankReady = true;
        if (this.ctx !== null) this.prewarmBuffers();
      });
    }
    return this.preparing;
  }

  /**
   * Creates (or resumes) the AudioContext. MUST be called from a user gesture handler (desktop click, Enter VR); the
   * synchronous part creates/resumes the context before the first await so browsers accept it. Idempotent.
   */
  async init(): Promise<void> {
    if (this.ctx === null) {
      try { this.createContext(); } catch { this.ctx = null; } // blocked / unsupported WebAudio: the game stays silent
    }
    const ctx = this.ctx;
    if (ctx === null) return; // no WebAudio at all
    const resumed = this.resume();
    await this.prepare();
    this.prewarmBuffers();
    await resumed;
  }

  /** Resumes a suspended context (call from any user gesture; harmless otherwise). */
  resume(): Promise<void> {
    const ctx = this.ctx;
    if (ctx === null || ctx.state === 'closed' || this.suspended) return Promise.resolve();
    if (ctx.state === 'running') return Promise.resolve();
    return ctx.resume().catch(() => undefined);
  }

  /**
   * Visibility / system-menu suspend (XR `visibilitychange`, tab hidden): true suspends the context, false resumes it.
   */
  setSuspended(s: boolean): void {
    const ctx = this.ctx;
    this.suspended = s;
    if (ctx === null || ctx.state === 'closed') return;
    if (s) {
      this.wasRunningBeforeSuspend = ctx.state === 'running';
      void ctx.suspend().catch(() => undefined);
    } else if (this.wasRunningBeforeSuspend || ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
  }

  /**
   * Immersive XR session start/end. While presenting, tab visibility (`document.hidden`) is ignored and only the XR session's
   * `visibilityState` (via `setSuspended`) decides; on leaving, the suspend state is re-synced to the document.
   */
  setXrActive(active: boolean): void {
    if (this.xrActive === active) return;
    this.xrActive = active;
    // Entering: the tab may have been flagged hidden (stale suspend) -> resume; leaving: follow the document again.
    this.setSuspended(active ? false : typeof document !== 'undefined' && document.hidden);
  }

  /** Match pause: ducks sfx and ambience (rendering and the context keep running). */
  setPaused(p: boolean): void {
    this.paused = p;
    this.applyVolumes();
  }

  dispose(): void {
    this.playAllToken++;
    if (this.visHandler !== null && typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.visHandler);
    this.visHandler = null;
    for (const v of [...this.spatial, ...this.flat]) this.killVoice(v, 0);
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx !== null && ctx.state !== 'closed') void ctx.close().catch(() => undefined);
    this.bank.resetBuffers();
  }

  private createContext(): void {
    const Ctor: typeof AudioContext | undefined =
      typeof AudioContext !== 'undefined'
        ? AudioContext
        : (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctor === undefined) return;
    const ctx = new Ctor({ latencyHint: 'interactive' });
    this.ctx = ctx;

    // master → compressor → limiter → destination
    const master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 10;
    comp.ratio.value = 4;
    comp.attack.value = 0.005;
    comp.release.value = 0.2;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -2;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.08;
    master.connect(comp);
    comp.connect(limiter);
    limiter.connect(ctx.destination);
    this.master = master;
    this.comp = comp;
    this.limiter = limiter;
    for (const b of ['sfx', 'ui', 'announcer', 'ambience'] as const) {
      const g = ctx.createGain();
      g.connect(master);
      this.busNodes[b] = g;
    }

    // voices
    for (let i = 0; i < SPATIAL_VOICES; i++) {
      const hrtf = i < HRTF_VOICES;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const panner = ctx.createPanner();
      panner.panningModel = hrtf ? 'HRTF' : 'equalpower';
      panner.distanceModel = 'inverse';
      panner.refDistance = 2;
      panner.rolloffFactor = ROLLOFF;
      panner.maxDistance = MAX_DISTANCE;
      panner.coneInnerAngle = 360;
      panner.coneOuterAngle = 360;
      gain.connect(panner);
      panner.connect(this.busNodes.sfx!);
      this.spatial.push(this.makeVoice(i, true, hrtf, gain, panner));
    }
    for (let i = 0; i < FLAT_VOICES; i++) {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      this.flat.push(this.makeVoice(i + SPATIAL_VOICES, false, false, gain, null));
    }
    this.applyVolumes(true);
    if (this.bankReady) this.prewarmBuffers();

    if (typeof document !== 'undefined') {
      this.visHandler = (): void => {
        if (!this.xrActive) this.setSuspended(document.hidden);
      };
      document.addEventListener('visibilitychange', this.visHandler);
    }
  }

  private makeVoice(index: number, spatial: boolean, hrtf: boolean, gain: GainNode, panner: PannerNode | null): Voice {
    const v: Voice = {
      index, spatial, hrtf, gain, panner, src: null, active: false, gen: 0, id: null, priority: 0, startTime: 0,
      endTime: 0, loop: false, follow: null, followPos: null, x: 0, y: 0, z: 0, dist: 0, bus: null,
      onEnded: (ev: Event): void => {
        if (v.src !== null && ev.target === v.src) this.freeVoice(v);
      },
    };
    return v;
  }

  private prewarmBuffers(): void {
    const ctx = this.ctx;
    if (ctx === null) return;
    for (const id of SFX_IDS) this.bank.buffersFor(ctx, id);
  }

  // -------------------------------------------------------------------------------------------------------------
  // Volumes

  /** Applies `masterVolume`, `sfxVolume` (sfx + ui buses), `announcerVolume`, `ambienceVolume`. */
  setVolumes(s: Pick<Settings, 'masterVolume' | 'sfxVolume' | 'announcerVolume' | 'ambienceVolume'>): void {
    this.vol.master = s.masterVolume;
    this.vol.sfx = s.sfxVolume;
    this.vol.announcer = s.announcerVolume;
    this.vol.ambience = s.ambienceVolume;
    this.applyVolumes();
  }

  private applyVolumes(immediate = false): void {
    const ctx = this.ctx;
    if (ctx === null || this.master === null) return;
    const t = ctx.currentTime;
    const set = (p: AudioParam, v: number): void => {
      if (immediate) p.setValueAtTime(v, t);
      else p.setTargetAtTime(v, t, 0.04);
    };
    set(this.master.gain, volumeTaper(this.vol.master));
    const duck = this.paused ? 0.2 : 1;
    set(this.busNodes.sfx!.gain, volumeTaper(this.vol.sfx) * BUS_BASE.sfx * duck);
    set(this.busNodes.ui!.gain, volumeTaper(this.vol.sfx) * BUS_BASE.ui);
    set(this.busNodes.announcer!.gain, volumeTaper(this.vol.announcer) * BUS_BASE.announcer);
    set(this.busNodes.ambience!.gain, volumeTaper(this.vol.ambience) * BUS_BASE.ambience * (this.paused ? 0.4 : 1));
  }

  // -------------------------------------------------------------------------------------------------------------
  // Listener

  /** Every frame from `camera.matrixWorld` (position, forward −Z, up +Y). */
  setListenerFromMatrix(m: Matrix4): void {
    const ctx = this.ctx;
    if (ctx === null) return;
    const e = m.elements;
    const px = e[12]!, py = e[13]!, pz = e[14]!;
    let fx = -e[8]!, fy = -e[9]!, fz = -e[10]!;
    let ux = e[4]!, uy = e[5]!, uz = e[6]!;
    const fl = Math.hypot(fx, fy, fz) || 1;
    const ul = Math.hypot(ux, uy, uz) || 1;
    fx /= fl; fy /= fl; fz /= fl; ux /= ul; uy /= ul; uz /= ul;
    this.lx = px; this.ly = py; this.lz = pz;
    const l = ctx.listener;
    if (l.positionX !== undefined) {
      l.positionX.value = px; l.positionY.value = py; l.positionZ.value = pz;
      l.forwardX.value = fx; l.forwardY.value = fy; l.forwardZ.value = fz;
      l.upX.value = ux; l.upY.value = uy; l.upZ.value = uz;
    } else {
      l.setPosition(px, py, pz);
      l.setOrientation(fx, fy, fz, ux, uy, uz);
    }
  }

  // -------------------------------------------------------------------------------------------------------------
  // Playing

  play(id: SfxId, opts: PlayOptions = {}): VoiceHandle {
    const ctx = this.ctx;
    if (ctx === null || !this.bankReady || this.suspended) return -1;
    const recipe = RECIPES[id];
    const buffers = this.bank.buffersFor(ctx, id);
    if (buffers.length === 0) return -1;
    let vi = opts.variant ?? -1;
    if (vi < 0 || vi >= buffers.length) {
      vi = Math.floor(Math.random() * buffers.length);
      if (buffers.length > 1 && vi === this.lastVariant[id]) vi = (vi + 1) % buffers.length;
    }
    this.lastVariant[id] = vi;
    const buffer = buffers[vi]!;
    const vol = (opts.volume ?? 1) * (recipe.gain ?? 1) * (opts.noJitter === true ? 1 : Math.pow(10, (Math.random() * 3 - 1.5) / 20));
    const rate = (opts.rate ?? 1) * (opts.noJitter === true ? 1 : 1 + (Math.random() * 0.08 - 0.04));
    return this.launch(buffer, id, vol, rate, opts.priority ?? recipe.priority ?? 50, opts.ref ?? recipe.ref ?? 2,
      opts.bus ?? 'sfx', opts.loop ?? recipe.loop === true, recipe.maxVoices ?? 99, opts);
  }

  /** Plays a decoded buffer (announcer clips): non-spatial unless a position is given; default bus 'announcer'. */
  playBuffer(buf: AudioBuffer, opts: PlayOptions = {}): VoiceHandle {
    if (this.ctx === null || this.suspended) return -1;
    return this.launch(buf, null, opts.volume ?? 1, opts.rate ?? 1, opts.priority ?? 100, opts.ref ?? 2,
      opts.bus ?? 'announcer', opts.loop === true, 99, opts);
  }

  private launch(
    buffer: AudioBuffer, id: SfxId | null, vol: number, rate: number, priority: number, ref: number, bus: Bus,
    loop: boolean, maxVoices: number, opts: PlayOptions,
  ): VoiceHandle {
    const ctx = this.ctx!;
    const spatial = opts.pos !== undefined || opts.follow !== undefined || opts.followPos !== undefined;
    let x = 0, y = 0, z = 0;
    if (opts.followPos !== undefined) { x = opts.followPos.x; y = opts.followPos.y; z = opts.followPos.z; }
    else if (opts.follow !== undefined) { const e = opts.follow.matrixWorld.elements; x = e[12]!; y = e[13]!; z = e[14]!; }
    else if (opts.pos !== undefined) { x = opts.pos.x; y = opts.pos.y; z = opts.pos.z; }
    let dist = 0;
    if (spatial) {
      dist = Math.hypot(x - this.lx, y - this.ly, z - this.lz);
      if (dist > HARD_CULL_DISTANCE) { this.stats.culled++; return -1; }
      const att = ref / (ref + ROLLOFF * Math.max(0, dist - ref));
      if (priority < 80 && vol * att < CULL_GAIN) { this.stats.culled++; return -1; }
    }
    const now = ctx.currentTime;
    const delay = opts.delay !== undefined && opts.delay > 0 ? opts.delay : 0;
    const voice = this.allocate(spatial, id, priority, dist, maxVoices, now);
    if (voice === null) { this.stats.dropped++; return -1; }

    // A stolen voice needs a few ms to fade before the new sound takes over its gain node.
    const stolen = voice.active;
    if (stolen) this.silenceVoice(voice, now);
    const when = now + delay + (stolen ? STEAL_FADE + 0.002 : 0);

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    src.loop = loop;
    src.onended = voice.onEnded;
    src.connect(voice.gain);

    voice.gen = ++this.genCounter;
    voice.src = src;
    voice.active = true;
    voice.id = id;
    voice.priority = priority;
    voice.startTime = when;
    voice.loop = loop;
    voice.endTime = loop ? Infinity : when + buffer.duration / rate;
    voice.follow = opts.follow ?? null;
    voice.followPos = opts.followPos ?? null;
    voice.x = x; voice.y = y; voice.z = z;
    voice.dist = dist;

    const g = voice.gain.gain;
    if (loop) {
      g.setValueAtTime(0, when);
      g.linearRampToValueAtTime(vol, when + 0.03);
    } else {
      g.setValueAtTime(vol, when);
    }
    if (voice.panner !== null) {
      voice.panner.refDistance = ref;
      this.setPannerPos(voice.panner, x, y, z);
    } else if (voice.bus !== bus) {
      voice.gain.disconnect();
      voice.gain.connect(this.busNodes[bus]!);
      voice.bus = bus;
    }
    src.start(when);
    this.stats.played++;
    return voice.gen * HANDLE_SLOTS + (voice.spatial ? voice.index : 32 + voice.index - SPATIAL_VOICES);
  }

  /** Handle layout: gen * 64 + slot, slot = spatial index (0..23) or 32 + flat index (0..5). */
  private voiceFor(h: VoiceHandle): Voice | null {
    if (h < 0) return null;
    const slot = h % HANDLE_SLOTS;
    const gen = Math.floor(h / HANDLE_SLOTS);
    const v = slot >= 32 ? this.flat[slot - 32] : this.spatial[slot];
    return v !== undefined && v.active && v.gen === gen ? v : null;
  }

  /** True while the voice behind `h` is still playing. */
  isPlaying(h: VoiceHandle): boolean {
    return this.voiceFor(h) !== null;
  }

  /** Fades out and stops a voice (default 20 ms). Safe with stale / -1 handles. */
  stop(h: VoiceHandle, fadeSec = 0.02): void {
    const v = this.voiceFor(h);
    if (v !== null) this.killVoice(v, fadeSec);
  }

  /** Stops every voice with this id. */
  stopId(id: SfxId, fadeSec = 0.03): void {
    for (const v of this.spatial) if (v.active && v.id === id) this.killVoice(v, fadeSec);
    for (const v of this.flat) if (v.active && v.id === id) this.killVoice(v, fadeSec);
  }

  /** Moves a live voice (static positions). */
  setVoicePosition(h: VoiceHandle, p: Vector3): void {
    const v = this.voiceFor(h);
    if (v === null || v.panner === null) return;
    v.x = p.x; v.y = p.y; v.z = p.z;
    this.setPannerPos(v.panner, p.x, p.y, p.z);
  }

  /** Per frame: follow targets, recycle voices that ended (suspended contexts never fire `onended`). */
  update(_dt: number): void {
    const ctx = this.ctx;
    if (ctx === null) return;
    const now = ctx.currentTime;
    let active = 0, hrtf = 0, flat = 0;
    const sp = this.spatial;
    for (let i = 0; i < sp.length; i++) {
      const v = sp[i]!;
      if (!v.active) continue;
      if (!v.loop && now > v.endTime + 0.05) { this.freeVoice(v); continue; }
      active++;
      if (v.hrtf) hrtf++;
      if (v.follow !== null) {
        const e = v.follow.matrixWorld.elements;
        v.x = e[12]!; v.y = e[13]!; v.z = e[14]!;
        this.setPannerPos(v.panner!, v.x, v.y, v.z);
      } else if (v.followPos !== null) {
        v.x = v.followPos.x; v.y = v.followPos.y; v.z = v.followPos.z;
        this.setPannerPos(v.panner!, v.x, v.y, v.z);
      }
      if (v.follow !== null || v.followPos !== null) v.dist = Math.hypot(v.x - this.lx, v.y - this.ly, v.z - this.lz);
    }
    for (let i = 0; i < this.flat.length; i++) {
      const v = this.flat[i]!;
      if (!v.active) continue;
      if (!v.loop && now > v.endTime + 0.05) { this.freeVoice(v); continue; }
      active++;
      flat++;
    }
    this.stats.active = active;
    this.stats.activeHrtf = hrtf;
    this.stats.activeFlat = flat;
  }

  // -------------------------------------------------------------------------------------------------------------
  // Voice pool internals

  private setPannerPos(p: PannerNode, x: number, y: number, z: number): void {
    if (p.positionX !== undefined) {
      p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z;
    } else {
      p.setPosition(x, y, z);
    }
  }

  private score(v: Voice, now: number): number {
    const prox = 9 * Math.max(0, 1 - v.dist / 30);
    const age = Math.min(1, Math.max(0, now - v.startTime));
    return v.priority + prox - age * 3;
  }

  private allocate(spatial: boolean, id: SfxId | null, priority: number, dist: number, maxVoices: number, now: number): Voice | null {
    const pool = spatial ? this.spatial : this.flat;
    // 1. per-id cap: replace the oldest voice of the same id (if it is not more important). The cap counts both pools,
    //    but the replaced voice must come from the requested pool: a flat voice has no panner (a spatial sound on it
    //    would play non-spatial) and a spatial voice would pan a flat sound (own respawn / pickup / death) to its last
    //    position. With no same-id voice in this pool the newcomer allocates normally (cap exceeded by one at most).
    if (id !== null && maxVoices < 99) {
      let count = 0;
      let oldest: Voice | null = null;
      for (let i = 0; i < this.spatial.length; i++) {
        const v = this.spatial[i]!;
        if (v.active && v.id === id) { count++; if (spatial && (oldest === null || v.startTime < oldest.startTime)) oldest = v; }
      }
      for (let i = 0; i < this.flat.length; i++) {
        const v = this.flat[i]!;
        if (v.active && v.id === id) { count++; if (!spatial && (oldest === null || v.startTime < oldest.startTime)) oldest = v; }
      }
      if (count >= maxVoices && oldest !== null) {
        if (oldest.priority > priority) return null;
        this.stats.stolen++;
        return oldest;
      }
    }
    // 2. free voice (spatial: HRTF first for priority ≥ 40, equalpower first for low priority)
    let freeHrtf: Voice | null = null;
    let freeEq: Voice | null = null;
    for (let i = 0; i < pool.length; i++) {
      const v = pool[i]!;
      if (v.active) continue;
      if (v.hrtf) { if (freeHrtf === null) freeHrtf = v; } else if (freeEq === null) freeEq = v;
    }
    if (freeHrtf !== null || freeEq !== null) {
      if (!spatial) return freeEq ?? freeHrtf;
      if (priority >= 40) return freeHrtf ?? freeEq;
      return freeEq ?? freeHrtf;
    }
    // 3. steal the lowest-scoring voice that is not more important than the newcomer
    const newScore = priority + 9 * Math.max(0, 1 - dist / 30) + 1;
    let victim: Voice | null = null;
    let victimScore = Infinity;
    for (let i = 0; i < pool.length; i++) {
      const v = pool[i]!;
      const s = this.score(v, now);
      if (s < victimScore) { victimScore = s; victim = v; }
    }
    if (victim !== null && victimScore <= newScore) {
      this.stats.stolen++;
      return victim;
    }
    return null;
  }

  /** Quick fade of the current sound on a voice that is about to be reused. */
  private silenceVoice(v: Voice, now: number): void {
    const src = v.src;
    const g = v.gain.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(0, now + STEAL_FADE);
    if (src !== null) {
      src.onended = null;
      try { src.stop(now + STEAL_FADE + 0.001); } catch { /* already stopped */ }
    }
    v.src = null;
  }

  private killVoice(v: Voice, fadeSec: number): void {
    const ctx = this.ctx;
    if (!v.active) return;
    const src = v.src;
    if (ctx !== null && src !== null && fadeSec > 0) {
      const now = ctx.currentTime;
      const g = v.gain.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(0, now + fadeSec);
      try { src.stop(now + fadeSec + 0.002); } catch { /* already stopped */ }
      // keep `src` attached so onended frees the voice; recycle early if it is stolen meanwhile
      v.loop = false;
      v.endTime = now + fadeSec;
      v.priority = -1;
    } else {
      if (src !== null) { src.onended = null; try { src.stop(); } catch { /* ignore */ } }
      this.freeVoice(v);
    }
  }

  private freeVoice(v: Voice): void {
    v.active = false;
    v.src = null;
    v.id = null;
    v.follow = null;
    v.followPos = null;
    v.priority = 0;
  }

  // -------------------------------------------------------------------------------------------------------------
  // Debug

  /**
   * `?debug=1` key G: plays every SFX id (all variants) one after another, flat (non-spatial). Loops play for 1.5 s
   * (ambience 3 s). Calling it again while running cancels the run. Resolves when finished or cancelled.
   */
  playAll(opts: { gapSec?: number; onEach?: (id: SfxId, variant: number) => void } = {}): Promise<void> {
    if (this.playAllRunning) {
      this.cancelPlayAll();
      return Promise.resolve();
    }
    const token = ++this.playAllToken;
    this.playAllRunning = true;
    const gap = opts.gapSec ?? 0.18;
    const items: { id: SfxId; v: number }[] = [];
    for (const id of SFX_IDS) for (let v = 0; v < RECIPES[id].variants; v++) items.push({ id, v });
    return (async (): Promise<void> => {
      for (const it of items) {
        if (token !== this.playAllToken) return;
        const r = RECIPES[it.id];
        opts.onEach?.(it.id, it.v);
        const bus: Bus = it.id.startsWith('ui_') ? 'ui' : it.id.startsWith('ambience_') ? 'ambience' : 'sfx';
        const h = this.play(it.id, { variant: it.v, noJitter: true, bus });
        const len = r.loop === true ? (it.id.startsWith('ambience_') ? 3 : 1.5) : r.duration;
        await new Promise<void>((res) => setTimeout(res, (len + gap) * 1000));
        if (r.loop === true) this.stop(h, 0.1);
      }
      if (token === this.playAllToken) this.playAllRunning = false;
    })();
  }

  /** Cancels a running `playAll`. */
  cancelPlayAll(): void {
    this.playAllToken++;
    this.playAllRunning = false;
  }

  /** Test / debug accessor for the limiter / compressor existence (graph built). */
  get graphBuilt(): boolean {
    return this.master !== null && this.comp !== null && this.limiter !== null;
  }
}
