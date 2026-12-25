// Arena announcer (ARCHITECTURE §10.4): priority queue + event mapping + WebAudio/speech playback.
// Pure logic (Announcer, announcerLineFor) is testable with a fake clock and fake player.
// Does not import AudioEngine: the WebAudio player takes a plain AudioContext + destination node.
import {
  ANNOUNCER_CUT_FADE_S, ANNOUNCER_FALLBACK_PITCH, ANNOUNCER_FALLBACK_RATE, ANNOUNCER_LINES, ANNOUNCER_LINE_IDS,
  ANNOUNCER_MAX_AGE_S, ANNOUNCER_MAX_LOAD_S, ANNOUNCER_MAX_QUEUE, ANNOUNCER_MIN_GAP_S, type AnnouncerLineId,
} from '../config/announcer';
import { announcerFile, announcerVoice } from '../config/announcerLocales';
import type { Language } from '../config/language';
import type { GameEvent } from '../sim/events';

export interface AnnouncerPlayer {
  /** Start playing a line; must call `onEnded` exactly once when finished (or failed). */
  play(id: AnnouncerLineId, onEnded: () => void): void;
  stop(): void;
}

export interface AnnouncerOptions {
  /** Seconds, monotonic. Default: performance.now()/1000. */
  clock?: () => number;
  /** Called when a line starts playing (subtitle text, id). */
  onSubtitle?: (text: string, id: AnnouncerLineId) => void;
  minGap?: number;
  maxAge?: number;
  maxQueue?: number;
  /** Language of the subtitles, matching the player's voice. */
  language?: () => Language;
  /** Safety: force-finish a line whose player never reported the end (seconds). */
  maxPlay?: number;
}

interface QueueEntry { id: AnnouncerLineId; priority: number; t: number; seq: number }

const defaultClock = (): number => performance.now() / 1000;

/** Map a sim event to a line for the local player; null = not announced. Stateless part of §10.4. */
export function announcerLineFor(e: GameEvent, playerId: number): AnnouncerLineId | null {
  switch (e.type) {
    case 'countdown':
      return e.seconds === 3 ? 'three' : e.seconds === 2 ? 'two' : e.seconds === 1 ? 'one' : e.seconds === 0 ? 'engage' : null;
    case 'firstBlood':
      return e.actor === playerId ? 'first_blood' : null;
    case 'multiKill':
      if (e.actor !== playerId) return null;
      return e.count >= 5 ? 'massacre' : e.count === 4 ? 'quad_kill' : e.count === 3 ? 'triple_kill' : e.count === 2 ? 'double_kill' : null;
    case 'spree':
      if (e.actor !== playerId) return null;
      return e.count === 15 ? 'streak_15' : e.count === 10 ? 'streak_10' : e.count === 5 ? 'streak_5' : null;
    case 'leadChange':
      return e.tied ? 'lead_tied' : e.leader === playerId ? 'lead_taken' : 'lead_lost';
    case 'fragsLeft':
      return e.frags === 3 ? 'frags_3' : e.frags === 2 ? 'frags_2' : e.frags === 1 ? 'frags_1' : null;
    case 'timeWarning':
      return e.secondsLeft === 300 ? 'time_5min' : e.secondsLeft === 60 ? 'time_1min' : e.secondsLeft === 10 ? 'time_10s' : null;
    case 'matchPhase':
      return e.phase === 'overtime' ? 'sudden_death' : null;
    case 'matchEnd':
      return e.draw ? 'draw' : e.winner < 0 ? 'run_over' : e.winner === playerId ? 'victory' : 'defeat';
    case 'waveStart':
      return e.kind === 'normal' ? 'wave_new' : e.kind === 'boss' ? 'wave_boss' : 'wave_special';
    case 'waveClear':
      return 'wave_clear';
    case 'lastEnemy':
      return 'last_enemy';
    case 'lifeLost':
      return e.lives === 1 ? 'last_life' : null;
    default:
      return null;
  }
}

export class Announcer {
  private readonly clock: () => number;
  private readonly minGap: number;
  private readonly maxAge: number;
  private readonly maxQueue: number;
  private readonly maxPlay: number;
  private readonly language: () => Language;
  private readonly queue: QueueEntry[] = [];
  private seq = 0;
  private token = 0;
  private playing: AnnouncerLineId | null = null;
  private playStart = -Infinity;
  private lastStart = -Infinity;
  private playerHadLead = false;
  private disposed = false;
  muted = false;
  onSubtitle: ((text: string, id: AnnouncerLineId) => void) | null;

  constructor(private readonly player: AnnouncerPlayer, opts: AnnouncerOptions = {}) {
    this.clock = opts.clock ?? defaultClock;
    this.minGap = opts.minGap ?? ANNOUNCER_MIN_GAP_S;
    this.maxAge = opts.maxAge ?? ANNOUNCER_MAX_AGE_S;
    this.maxQueue = opts.maxQueue ?? ANNOUNCER_MAX_QUEUE;
    this.maxPlay = opts.maxPlay ?? 6;
    this.language = opts.language ?? ((): Language => 'en');
    this.onSubtitle = opts.onSubtitle ?? null;
  }

  get currentLine(): AnnouncerLineId | null { return this.playing; }
  get queued(): readonly AnnouncerLineId[] { return this.queue.map((q) => q.id); }

  /**
   * Queue a line. Duplicate queued ids are ignored; an outdated line of the same group goes; overflow drops the lowest priority
   * (oldest first).
   */
  enqueue(id: AnnouncerLineId): void {
    if (this.disposed || this.muted) return;
    if (this.queue.some((q) => q.id === id)) return;
    this.supersede(id);
    this.queue.push({ id, priority: ANNOUNCER_LINES[id].priority, t: this.clock(), seq: this.seq++ });
    while (this.queue.length > this.maxQueue) {
      let worst = 0;
      for (let i = 1; i < this.queue.length; i++) {
        const a = this.queue[i]!, b = this.queue[worst]!;
        if (a.priority < b.priority || (a.priority === b.priority && a.seq < b.seq)) worst = i;
      }
      this.queue.splice(worst, 1);
    }
    this.pump();
  }

  private supersede(id: AnnouncerLineId): void {
    const { group, rank = 0 } = ANNOUNCER_LINES[id];
    if (group === undefined) return;
    for (let i = this.queue.length - 1; i >= 0; i--) if (ANNOUNCER_LINES[this.queue[i]!.id].group === group) this.queue.splice(i, 1);
    const cur = this.playing === null ? null : ANNOUNCER_LINES[this.playing];
    if (group === 'kills' && cur?.group === 'kills' && rank > (cur.rank ?? 0)) this.cut();
  }

  private cut(): void {
    this.token++;
    this.playing = null;
    this.player.stop();
  }

  /** Feed a sim event (any event; irrelevant ones are ignored). */
  onEvent(e: GameEvent, playerId: number): void {
    if (e.type === 'matchPhase' && e.phase === 'countdown') {
      this.reset();
      this.playerHadLead = false; // new match: lead tracking starts over (reset() alone keeps it, see there)
    }
    if (e.type === 'matchEnd') this.queue.length = 0; // the result is the only news left
    let line = announcerLineFor(e, playerId);
    if (e.type === 'leadChange') {
      // Only announce losing/tying the lead if the player actually had it.
      const had = this.playerHadLead;
      this.playerHadLead = e.tied ? had : e.leader === playerId;
      if (line === 'lead_lost' && !had) line = null;
      if (line === 'lead_tied' && !had) line = null;
    }
    if (line !== null) this.enqueue(line);
    if (e.type === 'waveClear' && e.lifeBack) this.enqueue('life_back'); // after the wave itself
  }

  /** Call every frame (or at least every ~100 ms): drops stale lines, starts the next one. */
  update(): void {
    if (!this.disposed) this.pump();
  }

  /**
   * Clear queue and stop the current line (match start/end, pause). Keeps the lead state: a pause mid-match must not
   * make a later "Lead lost" silent; the next match's countdown clears it.
   */
  reset(): void {
    this.queue.length = 0;
    if (this.playing !== null) this.cut();
  }

  dispose(): void {
    this.reset();
    this.disposed = true;
    this.onSubtitle = null;
  }

  private pump(): void {
    const now = this.clock();
    if (this.playing !== null && now - this.playStart > this.maxPlay) {
      this.cut();
    }
    for (let i = this.queue.length - 1; i >= 0; i--) {
      if (now - this.queue[i]!.t > Math.min(this.maxAge, ANNOUNCER_LINES[this.queue[i]!.id].maxAge ?? Infinity)) this.queue.splice(i, 1);
    }
    if (this.playing !== null || this.queue.length === 0 || now - this.lastStart < this.minGap) return;
    let best = 0;
    for (let i = 1; i < this.queue.length; i++) {
      const a = this.queue[i]!, b = this.queue[best]!;
      if (a.priority > b.priority || (a.priority === b.priority && a.seq < b.seq)) best = i;
    }
    const next = this.queue.splice(best, 1)[0]!;
    this.playing = next.id;
    this.playStart = now;
    this.lastStart = now;
    const tok = ++this.token;
    this.onSubtitle?.(announcerVoice(this.language(), next.id).text, next.id);
    this.player.play(next.id, () => {
      if (tok !== this.token) return; // stale end callback
      this.playing = null;
      this.pump();
    });
  }
}

// ---------------------------------------------------------------------------
// WebAudio player (browser only)

export interface WebAudioPlayerOptions {
  /** Defaults to import.meta.env.BASE_URL ('./' in production). */
  baseUrl?: string;
  fetchFn?: (url: string) => Promise<{ ok: boolean; arrayBuffer(): Promise<ArrayBuffer> }>;
  /** Pass null to disable the speechSynthesis fallback. */
  speech?: SpeechSynthesis | null;
  /** Volume 0..1 of that fallback. It does not pass through the audio graph, so it has to be told; 0 = silent. */
  speechVolume?: () => number;
  language?: Language;
}

export class WebAudioAnnouncerPlayer implements AnnouncerPlayer {
  /** Clips of the current language. */
  private readonly buffers = new Map<AnnouncerLineId, Promise<AudioBuffer | null>>();
  private language: Language;
  private readonly baseUrl: string;
  private readonly fetchFn: NonNullable<WebAudioPlayerOptions['fetchFn']>;
  private readonly speech: SpeechSynthesis | null;
  private readonly speechVolume: () => number;
  private readonly input: AudioNode;
  private source: AudioBufferSourceNode | null = null;
  private level: GainNode | null = null;
  private token = 0;

  constructor(
    private readonly ctx: AudioContext,
    destination: AudioNode,
    opts: WebAudioPlayerOptions = {},
  ) {
    this.baseUrl = opts.baseUrl ?? import.meta.env.BASE_URL;
    this.fetchFn = opts.fetchFn ?? ((u) => fetch(u));
    this.speech = opts.speech !== undefined ? opts.speech : (typeof speechSynthesis !== 'undefined' ? speechSynthesis : null);
    this.speechVolume = opts.speechVolume ?? ((): number => 1);
    this.language = opts.language ?? 'en';
    this.input = presence(ctx, destination);
  }

  /** Start fetching + decoding every clip (call after the AudioContext exists; safe before a gesture). */
  preload(): Promise<void> {
    return Promise.all(ANNOUNCER_LINE_IDS.map((id) => this.load(id))).then(() => undefined);
  }

  /** Changes the voice: the clips of the old language go, those of the new one load at once. A running line ends normally. */
  setLanguage(language: Language): void {
    if (language === this.language) return;
    this.language = language;
    this.buffers.clear();
    void this.preload();
  }

  play(id: AnnouncerLineId, onEnded: () => void): void {
    const tok = ++this.token;
    this.stopSource();
    const asked = this.ctx.currentTime, gainDb = announcerVoice(this.language, id).gainDb;
    void this.load(id).then((buf) => {
      if (tok !== this.token) return; // stopped or superseded while loading
      if (this.ctx.currentTime - asked > ANNOUNCER_MAX_LOAD_S) { onEnded(); return; }
      if (buf === null) { this.speak(id, onEnded); return; }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const level = this.ctx.createGain();
      level.gain.value = Math.pow(10, gainDb / 20);
      src.connect(level);
      level.connect(this.input);
      let done = false;
      src.onended = () => {
        if (done) return;
        done = true;
        src.disconnect();
        level.disconnect();
        if (this.source === src) { this.source = null; this.level = null; }
        if (tok === this.token) onEnded();
      };
      this.source = src;
      this.level = level;
      src.start();
    });
  }

  stop(): void {
    this.token++;
    this.stopSource();
    this.speech?.cancel();
  }

  private stopSource(): void {
    const s = this.source, level = this.level;
    this.source = null;
    this.level = null;
    if (s === null || level === null) return;
    const now = this.ctx.currentTime; // a cut line fades instead of clicking
    level.gain.setValueAtTime(level.gain.value, now);
    level.gain.linearRampToValueAtTime(0, now + ANNOUNCER_CUT_FADE_S);
    s.onended = (): void => { s.disconnect(); level.disconnect(); };
    try { s.stop(now + ANNOUNCER_CUT_FADE_S); } catch { /* not started */ }
  }

  private load(id: AnnouncerLineId): Promise<AudioBuffer | null> {
    let p = this.buffers.get(id);
    if (p === undefined) {
      const url = this.baseUrl + announcerFile(this.language, id);
      p = this.fetchFn(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP error for ${url}`))))
        .then((ab) => this.ctx.decodeAudioData(ab))
        .catch((): null => null);
      this.buffers.set(id, p);
    }
    return p;
  }

  private speak(id: AnnouncerLineId, onEnded: () => void): void {
    const sp = this.speech;
    const volume = Math.min(1, Math.max(0, this.speechVolume()));
    if (sp === null || typeof SpeechSynthesisUtterance === 'undefined' || volume <= 0) { onEnded(); return; }
    const u = new SpeechSynthesisUtterance(announcerVoice(this.language, id).text);
    u.lang = this.language;
    u.volume = volume;
    u.rate = ANNOUNCER_FALLBACK_RATE;
    u.pitch = ANNOUNCER_FALLBACK_PITCH;
    u.onend = () => onEnded();
    u.onerror = () => onEnded();
    sp.speak(u);
  }
}

/** Playback chain of the clips: rumble out, consonants up a little. They have to be read through explosions, not beside them. */
export function presence(ctx: AudioContext, destination: AudioNode): AudioNode {
  if (typeof ctx.createBiquadFilter !== 'function') return destination;
  const cut = ctx.createBiquadFilter(), lift = ctx.createBiquadFilter();
  cut.type = 'highpass';
  cut.frequency.value = 120;
  lift.type = 'peaking';
  lift.frequency.value = 2700;
  lift.Q.value = 0.8;
  lift.gain.value = 3;
  cut.connect(lift);
  lift.connect(destination);
  return cut;
}
