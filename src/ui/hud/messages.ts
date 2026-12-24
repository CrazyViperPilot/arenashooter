// Message lanes (pure): short events never overlap. Two lanes exist, a headline and a ticker line below it. Each shows one
// message at a time; everything else waits in a small priority queue or is dropped when it is no longer news.
import { POWER_COLORS } from '../../config/powerups';
import type { PowerKind } from '../../core/types';
import type { IconId } from './icons';

export type MessageTone = 'neutral' | 'self' | 'warn' | 'danger';

export interface MessageMeta {
  tone: MessageTone;
  icon: IconId | null;
  /** Higher wins. From `URGENT` upwards a message replaces the current one at once. */
  priority: number;
  /** Messages of one group replace each other at once (countdown digits, kill chain, lead changes). */
  group: string;
  /** Own colour instead of the one of the tone (hex), e.g. of a power-up. */
  tint?: number | null;
}

export const URGENT = 9;
/** A message stays at least this long before a waiting one takes over. */
export const MIN_SHOW = 0.9;
/** Waiting messages older than this are dropped. */
export const MAX_WAIT = 3.5;
export const QUEUE_SIZE = 3;
export const MESSAGE_FADE = 0.3;

const DEFAULT_META: MessageMeta = { tone: 'neutral', icon: null, priority: 3, group: 'info' };
type MetaEvent = { type: string; [k: string]: unknown };

/** Look and priority for a sim event that has a text (Announcements.announcementFor). */
export function messageMeta(e: MetaEvent, playerId: number): MessageMeta {
  switch (e.type) {
    case 'countdown': return { tone: 'self', icon: null, priority: URGENT, group: 'countdown' };
    case 'matchPhase': return { tone: 'danger', icon: 'hazard', priority: URGENT, group: 'phase' };
    case 'matchEnd': {
      const won = e['winner'] === playerId && e['draw'] !== true;
      if ((e['winner'] as number) < 0 && e['draw'] !== true) return { tone: 'self', icon: 'wave', priority: URGENT + 1, group: 'end' }; // end of a survival run
      return { tone: won ? 'self' : e['draw'] === true ? 'neutral' : 'warn', icon: won ? 'lead' : null, priority: URGENT + 1, group: 'end' };
    }
    case 'waveStart': return { tone: e['kind'] === 'normal' ? 'self' : 'warn', icon: e['kind'] === 'normal' ? 'wave' : 'hazard', priority: URGENT, group: 'wave' };
    case 'waveClear': return { tone: 'self', icon: 'wave', priority: 8, group: 'wave' };
    case 'lastEnemy': return { tone: 'warn', icon: 'target', priority: 8, group: 'last' };
    case 'lifeLost': return { tone: 'danger', icon: 'life', priority: 8, group: 'life' };
    case 'multiKill': return { tone: 'self', icon: 'eliminate', priority: 7, group: 'chain' };
    case 'spree': return { tone: 'self', icon: 'streak', priority: 6, group: 'spree' };
    case 'firstBlood': return { tone: e['actor'] === playerId ? 'self' : 'neutral', icon: 'eliminate', priority: 5, group: 'first' };
    case 'timeWarning': return { tone: 'warn', icon: 'clock', priority: 6, group: 'time' };
    case 'fragsLeft': return { tone: 'warn', icon: 'target', priority: 6, group: 'frags' };
    case 'leadChange': return { tone: e['leader'] === playerId && e['tied'] !== true ? 'self' : 'neutral', icon: e['tied'] === true ? 'tied' : 'lead', priority: 5, group: 'lead' };
    case 'kill': return { tone: e['killer'] === playerId ? 'self' : 'danger', icon: 'eliminate', priority: e['victim'] === playerId ? 7 : 2, group: e['victim'] === playerId ? 'death' : 'kill' };
    case 'pickupRespawn': return { tone: 'neutral', icon: e['kind'] as PowerKind, priority: 4, group: 'power', tint: POWER_COLORS[e['kind'] as PowerKind] };
    case 'pickup': {
      const mine = e['actor'] === playerId;
      return { tone: mine ? 'self' : 'warn', icon: e['kind'] as PowerKind, priority: mine ? 6 : 4, group: 'power', tint: mine ? POWER_COLORS[e['kind'] as PowerKind] : null };
    }
    default: return DEFAULT_META;
  }
}

/** Alpha 0..1: in over 0.1 s, out during the last MESSAGE_FADE seconds. */
export function messageAlpha(elapsed: number, total: number): number {
  const left = total - elapsed;
  return left <= 0 ? 0 : Math.min(1, elapsed / 0.1, left / MESSAGE_FADE);
}

interface Entry extends MessageMeta { text: string; seconds: number; wait: number }

const blank = (): Entry => ({ text: '', seconds: 0, wait: 0, tone: 'neutral', icon: null, priority: 0, group: '', tint: null });

function fill(e: Entry, text: string, seconds: number, m: MessageMeta): void {
  e.text = text; e.seconds = seconds; e.wait = 0; e.tone = m.tone; e.icon = m.icon; e.priority = m.priority; e.group = m.group; e.tint = m.tint ?? null;
}

export class MessageLane {
  readonly current = blank();
  elapsed = 0;
  /** Alpha in tenths (redraw trigger). */
  step = 0;
  private readonly queue: Entry[] = [];
  private readonly pool: Entry[] = Array.from({ length: QUEUE_SIZE }, blank);

  get active(): boolean {
    return this.current.seconds > 0;
  }

  get waiting(): number {
    return this.queue.length;
  }

  alpha(): number {
    return this.active ? messageAlpha(this.elapsed, this.current.seconds) : 0;
  }

  push(text: string, seconds: number, meta: MessageMeta = DEFAULT_META): void {
    if (seconds <= 0 || text === '') return;
    if (meta.priority >= URGENT) this.dropQueue(); // whatever waited belongs to the time before
    const c = this.current;
    if (!this.active || c.group === meta.group || meta.priority >= URGENT) {
      if (this.active && c.priority > meta.priority && c.priority >= URGENT) return; // nothing replaces the result
      this.start(text, seconds, meta);
      return;
    }
    if (c.priority >= URGENT + 1) return;
    for (const q of this.queue) {
      if (q.group === meta.group) { // only the newest state of a group is news
        fill(q, text, seconds, meta);
        return;
      }
    }
    if (this.queue.length >= QUEUE_SIZE) {
      let low = 0;
      for (let i = 1; i < this.queue.length; i++) if (this.queue[i]!.priority <= this.queue[low]!.priority) low = i;
      if (this.queue[low]!.priority >= meta.priority) return;
      this.pool.push(this.queue.splice(low, 1)[0]!);
    }
    const e = this.pool.pop()!;
    fill(e, text, seconds, meta);
    let at = this.queue.length;
    while (at > 0 && this.queue[at - 1]!.priority < meta.priority) at--;
    this.queue.splice(at, 0, e);
  }

  /** Returns true when the picture changed. */
  tick(dt: number): boolean {
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const q = this.queue[i]!;
      q.wait += dt;
      if (q.wait > MAX_WAIT) this.pool.push(this.queue.splice(i, 1)[0]!);
    }
    if (!this.active) return this.setStep(0);
    this.elapsed += dt;
    const over = this.elapsed >= this.current.seconds;
    if (this.queue.length > 0 && (over || (this.elapsed >= MIN_SHOW && this.current.priority < URGENT))) {
      const q = this.queue.shift()!;
      this.start(q.text, q.seconds, q);
      this.pool.push(q);
      this.setStep(1);
      return true;
    }
    if (over) {
      this.current.seconds = 0;
      this.current.text = '';
      return this.setStep(0);
    }
    return this.setStep(Math.round(this.alpha() * 10));
  }

  clear(): void {
    this.dropQueue();
    this.current.seconds = 0;
    this.current.text = '';
    this.elapsed = 0;
  }

  private start(text: string, seconds: number, meta: MessageMeta): void {
    fill(this.current, text, seconds, meta);
    this.elapsed = 0;
  }

  private dropQueue(): void {
    while (this.queue.length > 0) this.pool.push(this.queue.pop()!);
  }

  private setStep(s: number): boolean {
    if (s === this.step) return false;
    this.step = s;
    return true;
  }
}
