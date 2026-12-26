// Short match events (ARCHITECTURE §6.7): one headline and one ticker line below it, each a priority queue
// (hud/messages.ts), so messages never overlap. Redraws only when a text or a quantized fade step changes.
import type { AnnouncerLineId } from '../config/announcer';
import { announcerVoice } from '../config/announcerLocales';
import { LAST_CHAPTER } from '../config/campaign';
import { KILL_BONUS, TARGET_BONUS } from '../config/climb';
import { WAVE_PAUSE, type WaveKind } from '../config/survival';
import type { DamageCause, PowerKind } from '../core/types';
import { decimal, getLanguage, t } from '../i18n/i18n';
import { chapterStory } from '../i18n/story';
import { drawIcon } from './hud/icons';
import { HUD_SIZES } from './hud/layout';
import { MESSAGE_FADE, MessageLane, messageMeta, type MessageMeta, type MessageTone } from './hud/messages';
import { powerName } from './hud/power';
import { blade, plate } from './hud/shapes';
import { createHudStyle, HUD_COLORS, LEAN, weaponTint, type HudStyle } from './hud/tokens';
import { drawText, fitText, textWidth } from './hud/type';
import { WAVE_TITLE } from './hud/survival';
import { formatTime } from './theme';
import { causeGlyph } from './KillFeed';
import { Panel } from './Panel';

export type AnnounceStyle = 'big' | 'small';
export const ANNOUNCE_FADE = MESSAGE_FADE;

export interface AnnounceSpec { text: string; style: AnnounceStyle; seconds: number }

/**
 * Announcer lines that have NO on-screen text of their own (every other line is covered by `announcementFor`: countdown,
 * first blood, multi kills, sprees, lead, frags / time warnings, sudden death, match end). `Settings.subtitles` shows exactly these as a
 * small line when the announcer starts them, so a muted or hard-of-hearing player misses no information.
 */
export const SUBTITLE_ONLY: ReadonlySet<AnnouncerLineId> = new Set<AnnouncerLineId>(['prepare', 'respawn_ready']);
export const SUBTITLE_SECONDS = 2.5;

/** Subtitle for an announcer line that just started (null when subtitles are off or the line has on-screen text already). */
export function subtitleFor(id: AnnouncerLineId, text: string, enabled: boolean): AnnounceSpec | null {
  return enabled && SUBTITLE_ONLY.has(id) ? { text, style: 'small', seconds: SUBTITLE_SECONDS } : null;
}

// The bonus lines on screen are the ones the announcer speaks (config/announcer.ts, announcerLocales.ts).
const line = (id: AnnouncerLineId): string => announcerVoice(getLanguage(), id).text.toUpperCase();
const MULTI: readonly AnnouncerLineId[] = ['double_kill', 'double_kill', 'double_kill', 'triple_kill', 'quad_kill', 'massacre'];

const messageColor = (m: MessageMeta): string => (m.tint == null ? TONE[m.tone] : weaponTint(m.tint));
const isPower = (kind: unknown): kind is PowerKind => typeof kind === 'string' && kind.startsWith('power');

/** Map a sim event to an announcement (null = nothing to show). `nameOf` resolves actor names; `playerId` is the local player. */
export function announcementFor(
  e: { type: string; [k: string]: unknown },
  nameOf: (id: number) => string,
  playerId: number,
): AnnounceSpec | null {
  switch (e.type) {
    case 'countdown': {
      const s = e['seconds'] as number;
      return s > 0 ? { text: String(s), style: 'big', seconds: 0.9 } : { text: t('FIGHT!'), style: 'big', seconds: 1.5 };
    }
    case 'firstBlood': {
      const id = e['actor'] as number;
      return id === playerId ? { text: line('first_blood'), style: 'big', seconds: 2.2 } : { text: t('FIRST BLOOD: {name}', { name: nameOf(id) }), style: 'small', seconds: 2.5 };
    }
    case 'multiKill': {
      if (e['actor'] !== playerId) return null;
      const c = Math.max(2, Math.min(5, e['count'] as number));
      return { text: line(MULTI[c]!), style: 'big', seconds: 2.0 };
    }
    case 'spree': {
      if (e['actor'] !== playerId) return null;
      const c = e['count'] as number;
      return { text: line(c >= 15 ? 'streak_15' : c >= 10 ? 'streak_10' : 'streak_5'), style: 'big', seconds: 2.4 };
    }
    case 'leadChange': {
      if (e['tied'] === true) return { text: t('TIED FOR THE LEAD'), style: 'small', seconds: 2.5 };
      const id = e['leader'] as number;
      return { text: id === playerId ? t('YOU TAKE THE LEAD') : t('{name} TAKES THE LEAD', { name: nameOf(id) }), style: 'small', seconds: 2.5 };
    }
    case 'fragsLeft': {
      const f = e['frags'] as number;
      return { text: t('{n} FRAG LEFT|{n} FRAGS LEFT', { n: f }), style: 'small', seconds: 2.5 };
    }
    case 'timeWarning': {
      const s = e['secondsLeft'] as number;
      return { text: s >= 60 ? t('{n} MINUTE REMAINING|{n} MINUTES REMAINING', { n: s / 60 }) : t('{n} SECONDS', { n: s }), style: 'small', seconds: 2.5 };
    }
    case 'pickupRespawn':
      return isPower(e['kind']) ? { text: t('POWER-UP: {power}', { power: powerName(e['kind']) }), style: 'small', seconds: 3 } : null;
    case 'pickup': {
      if (!isPower(e['kind'])) return null;
      const id = e['actor'] as number, power = powerName(e['kind']);
      return id === playerId ? { text: power, style: 'big', seconds: 1.8 } : { text: `${nameOf(id)}: ${power}`, style: 'small', seconds: 2.5 };
    }
    case 'matchPhase':
      return e['phase'] === 'overtime' ? { text: line('sudden_death'), style: 'big', seconds: 2.6 } : null;
    case 'matchEnd': {
      if (e['draw'] === true) return { text: t('DRAW'), style: 'big', seconds: 4 };
      const id = e['winner'] as number;
      if (id < 0) return { text: t('RUN OVER'), style: 'big', seconds: 4 }; // only survival ends without a winner and without a draw
      return { text: id === playerId ? t('YOU WIN') : t('{name} WINS', { name: nameOf(id) }), style: 'big', seconds: 4 };
    }
    case 'waveStart': {
      const kind = e['kind'] as WaveKind;
      return { text: kind === 'normal' ? t('WAVE {n}', { n: e['wave'] as number }) : t(WAVE_TITLE[kind]), style: 'big', seconds: kind === 'normal' ? 2.2 : 3 };
    }
    case 'waveClear':
      return { text: t('WAVE {n} CLEARED', { n: e['wave'] as number }), style: 'big', seconds: 2.4 };
    case 'lastEnemy':
      return { text: t('LAST ENEMY, FOLLOW THE ARROW'), style: 'small', seconds: 3 };
    case 'lifeLost': {
      const n = e['lives'] as number;
      return n <= 0 ? null : { text: n === 1 ? t('LAST LIFE') : t('{n} LIFE LEFT|{n} LIVES LEFT', { n }), style: 'big', seconds: 2.4 };
    }
    default:
      return null;
  }
}

/** Second line under the headline of a wave: what it brings, or what the pause is for. */
export function waveTicker(e: { type: string; [k: string]: unknown }): AnnounceSpec | null {
  if (e.type === 'waveStart') {
    const n = e['count'] as number, wave = e['wave'] as number;
    const foes = t('{n} ENEMY|{n} ENEMIES', { n });
    return { text: e['kind'] === 'normal' ? foes : `${t('SPECIAL WAVE {n}', { n: wave })}: ${foes}`, style: 'small', seconds: 3 };
  }
  if (e.type !== 'waveClear') return null;
  return { text: e['lifeBack'] === true ? t('YOU GET A LIFE BACK') : t('{n} SECONDS TO STOCK UP', { n: WAVE_PAUSE }), style: 'small', seconds: 3.5 };
}

/** Ticker line for a kill the local player is part of: confirmation for the shooter, information for the victim. */
export function killMessage(e: { type: string; [k: string]: unknown }, nameOf: (id: number) => string, playerId: number, lava = false): AnnounceSpec | null {
  if (e.type !== 'kill') return null;
  const killer = e['killer'] as number, victim = e['victim'] as number;
  if (killer === playerId && victim !== playerId) return { text: t('ELIMINATED {name}', { name: nameOf(victim) }), style: 'small', seconds: 1.4 };
  if (victim === playerId && killer !== playerId && killer >= 0) return { text: t('ELIMINATED BY {name} ({cause})', { name: nameOf(killer), cause: causeGlyph(e['cause'] as DamageCause, lava) }), style: 'small', seconds: 2.6 };
  return null;
}

/** What the campaign says in its own words; null = nothing, undefined = the same as in survival. `orbs`: first actor that is no robot. */
export function campaignMessage(e: { type: string; [k: string]: unknown }, run: { readonly chapter: number; readonly orbs: number }): ClimbMessage | null | undefined {
  const meta = (tone: MessageTone, icon: MessageMeta['icon'], priority: number, group: string): MessageMeta => ({ tone, icon, priority, group });
  switch (e.type) {
    case 'chapter':
      if (e['part'] === 'start') return { text: chapterStory(run.chapter).goal, style: 'small', seconds: 4, meta: meta('warn', 'target', 8, 'goal') };
      return e['part'] === 'commander' ? { text: t('THE COMMANDER'), style: 'big', seconds: 3, ticker: t('THE LAST ROBOT OF THE SECTOR'), meta: meta('warn', 'hazard', 9, 'boss') } : null;
    case 'core':
      if (e['part'] === 'open') return { text: t('THE SHELL IS OPEN'), style: 'big', seconds: 1.6, ticker: t('HIT THE CORE'), meta: meta('danger', 'hazard', 9, 'boss') };
      return e['part'] === 'closed' && (e['stage'] as number) > 0 ? { text: t('THE CORE CLOSES'), style: 'big', seconds: 2.6, ticker: t('THREE NEW ANCHORS, FURTHER UP'), meta: meta('warn', 'target', 9, 'boss') } : null;
    case 'anchor': return e['left'] === 0 ? null : { text: t('{n} ANCHOR LEFT|{n} ANCHORS LEFT', { n: e['left'] as number }), style: 'small', seconds: 2, meta: meta('self', 'target', 8, 'anchor') };
    case 'coreAttack': return e['attack'] === 'beam' ? { text: t('THE BEAM: STEP ASIDE'), style: 'small', seconds: 1.6, meta: meta('danger', 'hazard', 8, 'beam') } : null;
    case 'kill': return (e['victim'] as number) >= run.orbs ? null : undefined;
    case 'firstBlood': return null; // everybody here is against one
    case 'matchEnd': return e['winner'] === 0 ? { text: run.chapter === LAST_CHAPTER ? t('THE CORE IS SILENT') : t('SECTOR CLEAR'), style: 'big', seconds: 4, meta: meta('self', 'lead', 10, 'end') }
      : { text: t('MISSION FAILED'), style: 'big', seconds: 4, meta: meta('danger', null, 10, 'end') };
    default: return undefined;
  }
}

interface ClimbMessage extends AnnounceSpec { ticker?: string; meta: MessageMeta }

/** What the climb shows for an event; null = nothing, undefined = the same as in a match. */
export function climbMessage(e: { type: string; [k: string]: unknown }, run: { readonly splits: readonly number[]; readonly clock: boolean; readonly targets: number }): ClimbMessage | null | undefined {
  const meta = (tone: MessageTone, icon: MessageMeta['icon'], priority: number, group: string): MessageMeta => ({ tone, icon, priority, group });
  switch (e.type) {
    case 'countdown': return e['seconds'] === 0 ? { text: t('UP YOU GO!'), style: 'big', seconds: 1.5, meta: meta('self', null, 9, 'countdown') } : undefined;
    case 'courseStart': return run.clock ? { text: t('THE CLOCK IS RUNNING'), style: 'small', seconds: 1.8, meta: meta('self', 'clock', 6, 'time') } : null;
    case 'checkpoint': {
      const best = run.splits[e['index'] as number] ?? -1, gap = (e['time'] as number) - best;
      if (!run.clock || best < 0) return { text: t('CHECKPOINT'), style: 'small', seconds: 1.6, meta: meta('self', 'lead', 7, 'checkpoint') };
      return { text: `${t('CHECKPOINT')} ${gapTime(gap)}`, style: 'small', seconds: 2, meta: meta(gap <= 0 ? 'self' : 'warn', gap <= 0 ? 'up' : 'down', 7, 'checkpoint') };
    }
    case 'target': return { text: run.clock ? t('TARGET: {n} S LESS', { n: TARGET_BONUS }) : t('TARGET {n} OF {all}', { n: run.targets - (e['left'] as number), all: run.targets }), style: 'small', seconds: 1.4, meta: meta('warn', 'target', 6, 'target') };
    // seconds off the clock are worth more here than the name; without a clock it is the same line as in a match
    case 'kill': return run.clock && e['killer'] === 0 && e['victim'] !== 0 ? { text: t('ENEMY DOWN: {n} S LESS', { n: KILL_BONUS }), style: 'small', seconds: 1.6, meta: meta('self', 'target', 6, 'kill') } : undefined;
    case 'courseEnd': return run.clock ? { text: formatTime(e['time'] as number), style: 'big', seconds: 4, ticker: t('YOU MADE IT'), meta: meta('self', 'clock', 10, 'end') }
      : { text: t('YOU MADE IT'), style: 'big', seconds: 3, ticker: t('UP AGAIN ANY TIME'), meta: meta('self', 'lead', 10, 'end') };
    case 'matchEnd': return null;
    default: return undefined;
  }
}

/** "+1.4" or "-0.8" */
export function gapTime(seconds: number): string {
  return `${seconds < 0 ? '-' : '+'}${decimal(Math.abs(seconds), 1)}`;
}

const TONE: Readonly<Record<MessageTone, string>> = {
  neutral: HUD_COLORS.ink, self: HUD_COLORS.self, warn: HUD_COLORS.warn, danger: HUD_COLORS.danger,
};

export class Announcements extends Panel {
  readonly big = new MessageLane();
  readonly small = new MessageLane();
  /** On the climb: clock of the best run at each checkpoint, to show how far this one is ahead or behind. */
  climb: { readonly splits: readonly number[]; readonly clock: boolean; readonly targets: number } | null = null;
  /** In the campaign: the chapter, and the first actor id that is no robot. */
  campaign: { readonly chapter: number; readonly orbs: number } | null = null;
  private readonly ss: number;

  constructor(private readonly style: HudStyle = createHudStyle(), ss = 1, private readonly lava = false) {
    const s = HUD_SIZES.announce;
    super({ widthPx: s.w * ss, heightPx: s.h * ss, widthM: s.w / 1000, maxHz: 20, transparent: true });
    this.ss = ss;
    this.mesh.name = 'announcements';
  }

  /** Something is on screen (the panel costs no draw call while empty). */
  get active(): boolean {
    return this.big.active || this.small.active;
  }

  show(text: string, style: AnnounceStyle, seconds: number, meta?: MessageMeta): void {
    (style === 'big' ? this.big : this.small).push(text, seconds, meta);
    this.markDirty();
  }

  /** Routes a sim event through `announcementFor` / `killMessage` into its lane. */
  onEvent(e: { type: string; [k: string]: unknown }, nameOf: (id: number) => string, playerId: number): void {
    if (this.climb !== null && this.own(climbMessage(e, this.climb))) return;
    if (this.campaign !== null && this.own(campaignMessage(e, this.campaign))) return;
    const a = announcementFor(e, nameOf, playerId) ?? killMessage(e, nameOf, playerId, this.lava);
    if (a === null) return;
    // The countdown, sudden death and the result stand alone: nothing from before stays next to them.
    if (e.type === 'countdown' || e.type === 'matchPhase' || e.type === 'matchEnd' || e.type === 'waveStart') this.small.clear();
    const meta = messageMeta(e, playerId), second = waveTicker(e);
    (a.style === 'big' ? this.big : this.small).push(a.text, a.seconds, meta);
    if (second !== null) this.small.push(second.text, second.seconds, { ...meta, priority: 8 });
    this.markDirty();
  }

  /** The climb and the campaign have words of their own. True = the event is dealt with. */
  private own(m: ClimbMessage | null | undefined): boolean {
    if (m === undefined) return false;
    if (m === null) return true;
    if (m.style === 'big') this.small.clear();
    this.show(m.text, m.style, m.seconds, m.meta);
    if (m.ticker !== undefined) this.show(m.ticker, 'small', m.seconds, m.meta);
    return true;
  }

  clear(): void {
    this.big.clear();
    this.small.clear();
    this.markDirty();
  }

  override update(dt: number): boolean {
    const a = this.big.tick(dt), b = this.small.tick(dt);
    if (a || b) this.markDirty();
    return super.update(dt);
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    ctx.scale(this.ss, this.ss);
    if (this.big.active) this.drawHeadline(ctx);
    if (this.small.active) this.drawTicker(ctx);
    ctx.globalAlpha = 1;
  }

  private drawHeadline(ctx: CanvasRenderingContext2D): void {
    const W = HUD_SIZES.announce.w, m = this.big.current, color = messageColor(m);
    ctx.globalAlpha = this.big.alpha();
    if (m.text.length === 1) { // countdown digit: a solid blade, readable from the corner of the eye
      const w = 104, h = 100;
      blade(ctx, (W - w - LEAN * h) / 2, 4, w, h, color, { notch: 20 });
      drawText(ctx, m.text, W / 2 - 3, 87, 66, HUD_COLORS.inkDark, { lean: LEAN, weight: 0.19, align: 'center' });
      return;
    }
    const icon = m.icon === null ? 0 : 58, room = W - 80 - icon * 2;
    const cap = Math.min(60, (60 * room) / textWidth(m.text, 60, 0.17));
    const tw = textWidth(m.text, cap, 0.17), base = 82, x = (W - tw) / 2;
    if (m.icon !== null) {
      drawIcon(ctx, m.icon, x - 62, base - cap / 2 - 21, 42, color, 5);
      drawIcon(ctx, m.icon, x + tw + 20 + LEAN * cap, base - cap / 2 - 21, 42, color, 5);
    }
    drawText(ctx, m.text, x, base, cap, color, { lean: LEAN, weight: 0.19, track: 0.17, outline: this.style.outline });
  }

  private drawTicker(ctx: CanvasRenderingContext2D): void {
    const W = HUD_SIZES.announce.w, m = this.small.current, color = messageColor(m);
    ctx.globalAlpha = this.small.alpha();
    const cap = 23, h = 48, y = 122, tab = m.icon === null ? 8 : 46;
    const text = fitText(m.text, cap, W - 190), tw = textWidth(text, cap);
    const w = tab + 22 + tw + 26, x = (W - w - LEAN * h) / 2;
    plate(ctx, this.style, x, y, w, h, 'none', { notch: 12 });
    blade(ctx, x, y, tab, h, color);
    if (m.icon !== null) drawIcon(ctx, m.icon, x + LEAN * h * 0.5 + (tab - 26) / 2, y + (h - 26) / 2, 26, HUD_COLORS.inkDark);
    drawText(ctx, text, x + tab + 20 + LEAN * 12, y + h - 13, cap, HUD_COLORS.ink, { lean: LEAN, weight: 0.16 });
  }
}
