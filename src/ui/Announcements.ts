// Announcement panel (ARCHITECTURE §6.7: near-field panel at 2.0 m, below the kill feed). One big line + one small
// subtitle line, each with its own lifetime and fade. Redraws only when text or the quantized fade step changes.
import type { AnnouncerLineId } from '../config/announcer';
import { Panel } from './Panel';
import { PANEL_SIZES, UI_COLORS, font } from './theme';

export type AnnounceStyle = 'big' | 'small';
export const ANNOUNCE_FADE = 0.35;

export interface AnnounceSpec { text: string; style: AnnounceStyle; seconds: number }

/** Alpha 0..1: pops in over 0.1 s, fades during the last ANNOUNCE_FADE seconds. */
export function announceAlpha(elapsed: number, total: number): number {
  const left = total - elapsed;
  if (left <= 0) return 0;
  const inA = Math.min(1, elapsed / 0.1);
  const outA = Math.min(1, left / ANNOUNCE_FADE);
  return Math.min(inA, outA);
}

/** Slot state, pure and testable. `step` is the alpha quantized to tenths (redraw trigger). */
export class AnnounceSlot {
  text = '';
  total = 0;
  elapsed = 0;
  step = 0;
  show(text: string, seconds: number): void { this.text = text; this.total = seconds; this.elapsed = 0; }
  /** Returns true when text visibility or alpha step changed. */
  tick(dt: number): boolean {
    if (this.total <= 0) return false;
    this.elapsed += dt;
    if (this.elapsed >= this.total) { this.text = ''; this.total = 0; this.elapsed = 0; const c = this.step !== 0; this.step = 0; return c; }
    const s = Math.round(announceAlpha(this.elapsed, this.total) * 10);
    const c = s !== this.step; this.step = s; return c;
  }
  get active(): boolean { return this.total > 0; }
  alpha(): number { return this.total > 0 ? announceAlpha(this.elapsed, this.total) : 0; }
}

/**
 * Announcer lines that have NO on-screen text of their own (every other line is covered by `announcementFor`: countdown,
 * first blood, multi kills, sprees, lead, frags / time warnings, match end). `Settings.subtitles` shows exactly these as a
 * small line when the announcer starts them, so a muted or hard-of-hearing player misses no information.
 */
export const SUBTITLE_ONLY: ReadonlySet<AnnouncerLineId> = new Set<AnnouncerLineId>(['sudden_death', 'prepare', 'respawn_ready']);
export const SUBTITLE_SECONDS = 2.5;

/** Subtitle for an announcer line that just started (null when subtitles are off or the line has on-screen text already). */
export function subtitleFor(id: AnnouncerLineId, text: string, enabled: boolean): AnnounceSpec | null {
  return enabled && SUBTITLE_ONLY.has(id) ? { text, style: 'small', seconds: SUBTITLE_SECONDS } : null;
}

const MULTI = ['', '', 'DOUBLE KILL', 'TRIPLE KILL', 'ULTRA KILL', 'MONSTER KILL'];

/** Map a sim event to an announcement (null = nothing to show). `nameOf` resolves actor names; `playerId` is the local player. */
export function announcementFor(
  e: { type: string; [k: string]: unknown },
  nameOf: (id: number) => string,
  playerId: number,
): AnnounceSpec | null {
  switch (e.type) {
    case 'countdown': {
      const s = e['seconds'] as number;
      return s > 0 ? { text: String(s), style: 'big', seconds: 0.9 } : { text: 'FIGHT!', style: 'big', seconds: 1.5 };
    }
    case 'firstBlood': {
      const id = e['actor'] as number;
      return id === playerId ? { text: 'FIRST BLOOD', style: 'big', seconds: 2.2 } : { text: `FIRST BLOOD: ${nameOf(id)}`, style: 'small', seconds: 2.5 };
    }
    case 'multiKill': {
      if (e['actor'] !== playerId) return null;
      const c = Math.max(2, Math.min(5, e['count'] as number));
      return { text: MULTI[c]!, style: 'big', seconds: 2.0 };
    }
    case 'spree': {
      if (e['actor'] !== playerId) return null;
      const c = e['count'] as number;
      return { text: c >= 15 ? 'UNSTOPPABLE' : c >= 10 ? 'RAMPAGE' : 'KILLING SPREE', style: 'big', seconds: 2.4 };
    }
    case 'leadChange': {
      if (e['tied'] === true) return { text: 'TIED FOR THE LEAD', style: 'small', seconds: 2.5 };
      const id = e['leader'] as number;
      return { text: id === playerId ? 'YOU TAKE THE LEAD' : `${nameOf(id)} TAKES THE LEAD`, style: 'small', seconds: 2.5 };
    }
    case 'fragsLeft': {
      const f = e['frags'] as number;
      return { text: `${f} FRAG${f === 1 ? '' : 'S'} LEFT`, style: 'small', seconds: 2.5 };
    }
    case 'timeWarning': {
      const s = e['secondsLeft'] as number;
      return { text: s >= 60 ? `${s / 60} MINUTE${s === 60 ? '' : 'S'} REMAINING` : `${s} SECONDS`, style: 'small', seconds: 2.5 };
    }
    case 'matchEnd': {
      if (e['draw'] === true) return { text: 'DRAW', style: 'big', seconds: 4 };
      const id = e['winner'] as number;
      return { text: id === playerId ? 'YOU WIN' : `${nameOf(id)} WINS`, style: 'big', seconds: 4 };
    }
    default:
      return null;
  }
}

export class Announcements extends Panel {
  readonly big = new AnnounceSlot();
  readonly small = new AnnounceSlot();

  constructor() {
    const s = PANEL_SIZES.announce;
    super({ widthPx: s.w, heightPx: s.h, widthM: s.widthM, maxHz: 20, transparent: true });
    this.mesh.name = 'announcements';
  }

  show(text: string, style: AnnounceStyle, seconds: number): void {
    (style === 'big' ? this.big : this.small).show(text, seconds);
    this.markDirty();
  }

  /** Convenience: route a sim event through `announcementFor`. */
  onEvent(e: { type: string; [k: string]: unknown }, nameOf: (id: number) => string, playerId: number): void {
    const a = announcementFor(e, nameOf, playerId);
    if (a !== null) this.show(a.text, a.style, a.seconds);
  }

  clear(): void { this.big.show('', 0); this.small.show('', 0); this.markDirty(); }

  override update(dt: number): boolean {
    const a = this.big.tick(dt);
    const b = this.small.tick(dt);
    if (a || b) this.markDirty();
    return super.update(dt);
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    const W = this.widthPx;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    if (this.big.active) {
      ctx.globalAlpha = this.big.alpha();
      const t = this.big.text;
      const px = t.length <= 2 ? 190 : t.length > 14 ? 96 : 120;
      ctx.font = font(px);
      ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(8,12,20,0.95)';
      ctx.strokeText(t, W / 2, 100);
      ctx.fillStyle = UI_COLORS.accent;
      ctx.fillText(t, W / 2, 100);
    }
    if (this.small.active) {
      ctx.globalAlpha = this.small.alpha();
      ctx.font = font(56);
      ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(8,12,20,0.95)';
      ctx.strokeText(this.small.text, W / 2, 205);
      ctx.fillStyle = UI_COLORS.text;
      ctx.fillText(this.small.text, W / 2, 205);
    }
    ctx.globalAlpha = 1;
  }
}
