// Voices on the radio of the campaign (docs/campaign): one clip at a time on the bus of the announcer. Only the lines of the running
// chapter are fetched. A missing clip is no fault: the text stands on the radio panel in any case.
import type { Language } from '../config/language';
import { radioFile, type RadioId } from '../config/radio';
import { presence } from './Announcer';

const CUT_FADE = 0.12;

export interface RadioOptions {
  baseUrl?: string;
  fetchFn?: (url: string) => Promise<{ ok: boolean; arrayBuffer(): Promise<ArrayBuffer> }>;
}

export class RadioPlayer {
  private readonly clips = new Map<RadioId, AudioBuffer>();
  private readonly baseUrl: string;
  private readonly fetchFn: NonNullable<RadioOptions['fetchFn']>;
  private readonly input: AudioNode;
  private source: AudioBufferSourceNode | null = null;
  private level: GainNode | null = null;
  /** Counts the sets of clips: what arrives for an old one is thrown away. */
  private set = 0;

  constructor(private readonly ctx: AudioContext, destination: AudioNode, opts: RadioOptions = {}) {
    this.baseUrl = opts.baseUrl ?? import.meta.env.BASE_URL;
    this.fetchFn = opts.fetchFn ?? ((u) => fetch(u));
    this.input = presence(ctx, destination);
  }

  get playing(): boolean {
    return this.source !== null;
  }

  /** Keeps exactly these lines in this language. */
  prepare(ids: readonly RadioId[], language: Language): Promise<void> {
    const set = ++this.set;
    this.clips.clear();
    return Promise.all(ids.map((id) => this.fetchFn(this.baseUrl + radioFile(id, language))
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('missing clip'))))
      .then((data) => this.ctx.decodeAudioData(data))
      .then((buffer) => { if (set === this.set) this.clips.set(id, buffer); })
      .catch(() => undefined))).then(() => undefined);
  }

  /** Starts a line and returns its length in seconds, 0 when there is no clip (yet). A running line ends. */
  play(id: RadioId): number {
    this.stop();
    const buffer = this.clips.get(id);
    if (buffer === undefined) return 0;
    const src = this.ctx.createBufferSource(), level = this.ctx.createGain();
    src.buffer = buffer;
    src.connect(level);
    level.connect(this.input);
    src.onended = (): void => {
      src.disconnect();
      level.disconnect();
      if (this.source === src) this.source = this.level = null;
    };
    this.source = src;
    this.level = level;
    src.start();
    return buffer.duration;
  }

  stop(): void {
    const s = this.source, level = this.level;
    this.source = this.level = null;
    if (s === null || level === null) return;
    const now = this.ctx.currentTime;
    level.gain.setValueAtTime(level.gain.value, now);
    level.gain.linearRampToValueAtTime(0, now + CUT_FADE);
    try { s.stop(now + CUT_FADE); } catch { /* not started */ }
  }
}
