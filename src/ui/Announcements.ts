// Short match events (ARCHITECTURE §6.7): one headline and one ticker line below it, each a priority queue
// (hud/messages.ts), so messages never overlap. Redraws only when a text or a quantized fade step changes.
import type { AnnouncerLineId } from '../config/announcer';
import { announcerVoice } from '../config/announcerLocales';
import { WAVE_PAUSE, type WaveKind } from '../config/survival';
import type { DamageCause, PowerKind } from '../core/types';
import { getLanguage, t } from '../i18n/i18n';
import { drawIcon } from './hud/icons';
import { HUD_SIZES } from './hud/layout';
import { MESSAGE_FADE, MessageLane, messageMeta, type MessageMeta, type MessageTone } from './hud/messages';
import { powerName } from './hud/power';
import { blade, plate } from './hud/shapes';
import { createHudStyle, HUD_COLORS, LEAN, weaponTint, type HudStyle } from './hud/tokens';
import { drawText, fitText, textWidth } from './hud/type';
import { WAVE_TITLE } from './hud/survival';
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

const TONE: Readonly<Record<MessageTone, string>> = {
  neutral: HUD_COLORS.ink, self: HUD_COLORS.self, warn: HUD_COLORS.warn, danger: HUD_COLORS.danger,
};

export class Announcements extends Panel {
  readonly big = new MessageLane();
  readonly small = new MessageLane();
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

  show(text: string, style: AnnounceStyle, seconds: number): void {
    (style === 'big' ? this.big : this.small).push(text, seconds);
    this.markDirty();
  }

  /** Routes a sim event through `announcementFor` / `killMessage` into its lane. */
  onEvent(e: { type: string; [k: string]: unknown }, nameOf: (id: number) => string, playerId: number): void {
    const a = announcementFor(e, nameOf, playerId) ?? killMessage(e, nameOf, playerId, this.lava);
    if (a === null) return;
    // The countdown, sudden death and the result stand alone: nothing from before stays next to them.
    if (e.type === 'countdown' || e.type === 'matchPhase' || e.type === 'matchEnd' || e.type === 'waveStart') this.small.clear();
    const meta = messageMeta(e, playerId), second = waveTicker(e);
    (a.style === 'big' ? this.big : this.small).push(a.text, a.seconds, meta);
    if (second !== null) this.small.push(second.text, second.seconds, { ...meta, priority: 8 });
    this.markDirty();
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
