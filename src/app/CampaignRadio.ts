// Who says what on the radio, and when (docs/campaign): turns the events of a chapter into lines, waits for the announcer, and shows
// the text for as long as the voice is on.
import type { EventBus } from '../core/events';
import type { Language } from '../config/language';
import { radioLine, RADIO_LINES, radioText, type RadioCue, type RadioId } from '../config/radio';
import type { GameEvent } from '../sim/events';

export interface RadioVoice {
  /** Seconds the clip takes, 0 without one. */
  play(id: RadioId): number;
  stop(): void;
}
export interface RadioText { say(who: 'mara' | 'halcyon', text: string, seconds: number): void; clear(): void }
export interface CampaignRadioDeps {
  /** Null before the first gesture and without sound. */
  voice: () => RadioVoice | null;
  text: RadioText;
  language: () => Language;
  /** The announcer speaks: the radio waits. */
  busy: () => boolean;
}

/** What cannot wait for the line before it. */
const URGENT: ReadonlySet<RadioCue> = new Set<RadioCue>(['won', 'lost', 'open', 'closed_2', 'closed_3', 'commander']);
/** s after the event, so that the announcer can go first. */
const DELAY = 0.7;
/** s a line waits at most before it is no news any more. */
const MAX_WAIT = 8;
const GAP = 0.4;

/** Time to read a line. */
export function readingTime(text: string): number {
  return 1.6 + text.length * 0.055;
}

export class CampaignRadio {
  private next: RadioId | null = null;
  private waited = 0;
  private until = 0;
  private time = 0;
  /** The line on the air. */
  current: RadioId | null = null;
  private readonly unsubs: (() => void)[];

  constructor(bus: EventBus<GameEvent>, private readonly chapter: number, private readonly deps: CampaignRadioDeps) {
    this.unsubs = [
      bus.on('chapter', (e) => this.cue(e.part)),
      bus.on('core', (e) => { if (e.part === 'open' && e.stage === 0) this.cue('open'); else if (e.part === 'closed' && e.stage > 0) this.cue(e.stage === 1 ? 'closed_2' : 'closed_3'); }),
    ];
  }

  private cue(cue: RadioCue): void {
    const id = radioLine(this.chapter, cue);
    if (id === null) return;
    this.next = id;
    this.waited = 0;
    if (URGENT.has(cue) && this.current !== null) this.silence();
  }

  private silence(): void {
    this.deps.voice()?.stop();
    this.deps.text.clear();
    this.current = null;
    this.until = this.time;
  }

  /** Real time, also while the results are on screen. */
  update(dt: number): void {
    this.time += dt;
    if (this.current !== null && this.time >= this.until) this.current = null;
    if (this.next === null) return;
    this.waited += dt;
    if (this.waited > MAX_WAIT) { this.next = null; return; }
    if (this.waited < DELAY || this.time < this.until + GAP || this.deps.busy()) return;
    const id = this.next, text = radioText(id, this.deps.language()), clip = this.deps.voice()?.play(id) ?? 0, seconds = Math.max(clip + 0.5, readingTime(text));
    this.next = null;
    this.current = id;
    this.until = this.time + seconds;
    this.deps.text.say(RADIO_LINES[id].who, text, seconds);
  }

  dispose(): void {
    for (const off of this.unsubs) off();
    this.deps.voice()?.stop();
    this.next = this.current = null;
  }
}
