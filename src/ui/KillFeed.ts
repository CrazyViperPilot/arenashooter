// Kill feed (ARCHITECTURE §6.7: near-field panel at 2.0 m above the announcements). Last 5 entries, 6 s lifetime.
import { WEAPONS } from '../config/weapons';
import type { DamageCause } from '../core/types';
import { Panel } from './Panel';
import { PANEL_SIZES, UI_COLORS, font, hexCss } from './theme';

export const KILLFEED_MAX = 5;
export const KILLFEED_LIFETIME = 6;
export const KILLFEED_FADE = 1;

export interface KillEntry {
  killer: string;
  victim: string;
  killerIsPlayer: boolean;
  victimIsPlayer: boolean;
  cause: DamageCause;
  suicide: boolean;
  age: number;
}

/** Colour for a damage cause (weapon colour; void/world = danger/dim). */
export function causeColor(cause: DamageCause): number {
  if (cause === 'void') return 0xff3a3a;
  if (cause === 'world') return 0x8ea4bf;
  return WEAPONS[cause].color;
}

/** Short glyph label for a cause. */
export function causeGlyph(cause: DamageCause): string {
  if (cause === 'void') return 'VOID';
  if (cause === 'world') return 'HAZARD';
  return WEAPONS[cause].shortName;
}

/** Text of the verb phrase for entries without a normal killer/victim shape. */
export function killPhrase(e: Pick<KillEntry, 'cause' | 'suicide'>): string | null {
  if (e.cause === 'void') return 'fell into the void';
  if (e.suicide) return e.cause === 'world' ? 'died' : 'self-destructed';
  if (e.cause === 'world') return 'was killed';
  return null;
}

export function fadeAlpha(age: number): number {
  const left = KILLFEED_LIFETIME - age;
  return left >= KILLFEED_FADE ? 1 : Math.max(0, left / KILLFEED_FADE);
}

/** Pure model: ring of KILLFEED_MAX entries, newest last. No allocation after construction (entries are recycled). */
export class KillFeedModel {
  readonly entries: KillEntry[] = [];
  count = 0;
  private lastAlphaStep = 0;
  constructor() {
    for (let i = 0; i < KILLFEED_MAX; i++) {
      this.entries.push({ killer: '', victim: '', killerIsPlayer: false, victimIsPlayer: false, cause: 'pulse', suicide: false, age: 0 });
    }
  }
  push(killer: string, killerIsPlayer: boolean, victim: string, victimIsPlayer: boolean, cause: DamageCause, suicide: boolean): void {
    if (this.count === KILLFEED_MAX) {
      const oldest = this.entries[0]!;
      for (let i = 0; i < KILLFEED_MAX - 1; i++) this.entries[i] = this.entries[i + 1]!;
      this.entries[KILLFEED_MAX - 1] = oldest;
      this.count--;
    }
    const e = this.entries[this.count++]!;
    e.killer = killer; e.killerIsPlayer = killerIsPlayer; e.victim = victim; e.victimIsPlayer = victimIsPlayer;
    e.cause = cause; e.suicide = suicide; e.age = 0;
  }
  /** Advance ages, drop expired entries. Returns true when the visible output changed (expiry or fade step). */
  tick(dt: number): boolean {
    let changed = false;
    for (let i = 0; i < this.count; i++) this.entries[i]!.age += dt;
    while (this.count > 0 && this.entries[0]!.age >= KILLFEED_LIFETIME) {
      const first = this.entries[0]!;
      for (let i = 0; i < KILLFEED_MAX - 1; i++) this.entries[i] = this.entries[i + 1]!;
      this.entries[KILLFEED_MAX - 1] = first;
      this.count--;
      changed = true;
    }
    // fade only changes the picture in 0.1 steps
    let step = 0;
    for (let i = 0; i < this.count; i++) step += Math.round(fadeAlpha(this.entries[i]!.age) * 10);
    if (step !== this.lastAlphaStep) { this.lastAlphaStep = step; changed = true; }
    return changed;
  }
  clear(): void { this.count = 0; this.lastAlphaStep = 0; }
}

interface Named { id: number; name: string }

export class KillFeed extends Panel {
  readonly model = new KillFeedModel();

  constructor() {
    const s = PANEL_SIZES.killFeed;
    super({ widthPx: s.w, heightPx: s.h, widthM: s.widthM, maxHz: 10, transparent: true });
    this.mesh.name = 'killFeed';
  }

  push(killer: string, killerIsPlayer: boolean, victim: string, victimIsPlayer: boolean, cause: DamageCause, suicide: boolean): void {
    this.model.push(killer, killerIsPlayer, victim, victimIsPlayer, cause, suicide);
    this.markDirty();
  }

  /** Feed a sim `kill` event directly; names resolved from the actor list (no allocation). */
  pushKill(e: { killer: number; victim: number; cause: DamageCause; suicide: boolean }, actors: readonly Named[], playerId: number): void {
    let kn = '?'; let vn = '?';
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i]!;
      if (a.id === e.killer) kn = a.name;
      if (a.id === e.victim) vn = a.name;
    }
    this.push(kn, e.killer === playerId, vn, e.victim === playerId, e.cause, e.suicide || e.killer === e.victim || e.killer < 0);
  }

  clear(): void { this.model.clear(); this.markDirty(); }

  override update(dt: number): boolean {
    if (this.model.tick(dt)) this.markDirty();
    return super.update(dt);
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    const m = this.model;
    const rowH = this.heightPx / KILLFEED_MAX;
    const fs = 38;
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (let i = 0; i < m.count; i++) {
      const e = m.entries[i]!;
      const yy = rowH * i + rowH / 2;
      const a = fadeAlpha(e.age);
      ctx.globalAlpha = a;
      const phrase = killPhrase(e);
      const text1 = e.suicide || phrase !== null ? e.victim : e.killer;
      const col1 = (e.suicide || phrase !== null ? e.victimIsPlayer : e.killerIsPlayer) ? UI_COLORS.accent : UI_COLORS.text;
      ctx.font = font(fs);
      const w1 = ctx.measureText(text1).width;
      const glyph = causeGlyph(e.cause);
      ctx.font = font(26);
      const gw = ctx.measureText(glyph).width + 28;
      let tail = phrase !== null ? ` ${phrase}` : e.victim;
      ctx.font = font(fs);
      const w3 = ctx.measureText(tail).width;
      const total = w1 + (phrase !== null && e.cause === 'void' ? 0 : gw + 24) + w3 + 24;
      const x0 = this.widthPx - total - 20;
      ctx.fillStyle = 'rgba(8,12,20,0.78)';
      ctx.fillRect(x0 - 12, yy - rowH / 2 + 3, total + 24, rowH - 6);
      if (e.killerIsPlayer || e.victimIsPlayer) {
        ctx.strokeStyle = UI_COLORS.accent; ctx.lineWidth = 3;
        ctx.strokeRect(x0 - 12, yy - rowH / 2 + 3, total + 24, rowH - 6);
      }
      let x = x0;
      ctx.textAlign = 'left';
      ctx.fillStyle = col1; ctx.font = font(fs);
      ctx.fillText(text1, x, yy); x += w1 + 12;
      if (!(phrase !== null && e.cause === 'void')) {
        const c = hexCss(causeColor(e.cause));
        ctx.fillStyle = c;
        ctx.fillRect(x, yy - 20, gw, 40);
        ctx.fillStyle = UI_COLORS.bgSolid; ctx.font = font(26);
        ctx.textAlign = 'center';
        ctx.fillText(glyph, x + gw / 2, yy + 1);
        ctx.textAlign = 'left';
        x += gw + 12;
      }
      ctx.font = font(fs);
      ctx.fillStyle = phrase !== null ? UI_COLORS.textDim : e.victimIsPlayer ? UI_COLORS.accent : UI_COLORS.text;
      if (phrase !== null) tail = tail.trimStart();
      ctx.fillText(tail, x, yy);
    }
    ctx.globalAlpha = 1;
  }
}
