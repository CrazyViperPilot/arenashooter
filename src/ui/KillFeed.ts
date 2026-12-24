// Kill feed (ARCHITECTURE §6.7: near-field panel at 2.0 m above the announcements). Last 5 entries, 6 s lifetime.
import { WEAPONS } from '../config/weapons';
import type { DamageCause } from '../core/types';
import { t } from '../i18n/i18n';
import { drawIcon, drawWeapon, WEAPON_ICON_RATIO } from './hud/icons';
import { HUD_SIZES } from './hud/layout';
import { blade, plate } from './hud/shapes';
import { createHudStyle, HUD_COLORS, LEAN, weaponTint, type HudStyle } from './hud/tokens';
import { drawText, fitText, textWidth } from './hud/type';
import { Panel } from './Panel';

export const KILLFEED_MAX = 5;
export const KILLFEED_LIFETIME = 6;
export const KILLFEED_FADE = 0.6;
/** Each step of the fade redraws and uploads the canvas, so there are only a few. */
const FADE_STEPS = 4;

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

/** Short glyph label for a cause; `lava`: this arena has lava below its killing depth. */
export function causeGlyph(cause: DamageCause, lava = false): string {
  if (cause === 'void') return t(lava ? 'LAVA' : 'VOID');
  if (cause === 'world') return t('HAZARD');
  return WEAPONS[cause].shortName;
}

/** Text of the verb phrase for entries without a normal killer/victim shape. */
export function killPhrase(e: Pick<KillEntry, 'cause' | 'suicide'>, lava = false): string | null {
  if (e.cause === 'void') return t(lava ? 'sank into the lava' : 'fell into the void');
  if (e.suicide) return t(e.cause === 'world' ? 'died' : 'self-destructed');
  if (e.cause === 'world') return t('was killed');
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
    // the fade changes the picture only in FADE_STEPS
    let step = 0;
    for (let i = 0; i < this.count; i++) step += Math.round(fadeAlpha(this.entries[i]!.age) * FADE_STEPS);
    if (step !== this.lastAlphaStep) { this.lastAlphaStep = step; changed = true; }
    return changed;
  }
  clear(): void { this.count = 0; this.lastAlphaStep = 0; }
}

const ROW_H = HUD_SIZES.feed.h / KILLFEED_MAX;
const CAP = 14;
const NAME_MAX = 190;

interface Named { id: number; name: string }

export class KillFeed extends Panel {
  readonly model = new KillFeedModel();

  /** `lava`: the arena has lava instead of a void (`MapDef.lava`). */
  constructor(private readonly style: HudStyle = createHudStyle(), private readonly ss = 1, private readonly lava = false) {
    const s = HUD_SIZES.feed;
    super({ widthPx: s.w * ss, heightPx: s.h * ss, widthM: s.w / 1000, maxHz: 10, transparent: true });
    this.mesh.name = 'killFeed';
  }

  /** Something is on screen (the panel costs no draw call while empty). */
  get active(): boolean {
    return this.model.count > 0;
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
    ctx.scale(this.ss, this.ss);
    for (let i = 0; i < this.model.count; i++) this.drawEntry(ctx, this.model.entries[i]!, i * ROW_H);
    ctx.globalAlpha = 1;
  }

  /** Killer, weapon silhouette (pointing at the victim), victim; the player is "you" in the current language. Own kills: lit tab; own deaths: filled plate. */
  private drawEntry(ctx: CanvasRenderingContext2D, e: KillEntry, y: number): void {
    const phrase = killPhrase(e, this.lava), h = ROW_H - 5, base = y + h - 11, right = HUD_SIZES.feed.w - LEAN * h - 4;
    const single = phrase !== null, icon = e.cause === 'void' ? 'void' : e.cause === 'world' ? 'hazard' : null;
    const victim = e.victimIsPlayer ? t('YOU') : e.victim, killer = e.killerIsPlayer ? t('YOU') : e.killer;
    const first = fitText(single ? victim : killer, CAP, NAME_MAX), last = fitText(single ? phrase : victim, CAP, NAME_MAX);
    const w1 = textWidth(first, CAP), w2 = textWidth(last, CAP), iw = icon === null ? 54 : 24;
    const w = 24 + w1 + 14 + iw + 14 + w2 + 16, x = right - w;
    const ownKill = e.killerIsPlayer && !e.victimIsPlayer && !single, ownDeath = e.victimIsPlayer;
    ctx.globalAlpha = fadeAlpha(e.age);
    if (ownDeath) blade(ctx, x, y, w, h, HUD_COLORS.danger, { notch: 10 });
    else plate(ctx, this.style, x, y, w, h, 'none', { notch: 10 });
    if (ownKill) blade(ctx, x, y, 12, h, HUD_COLORS.self);
    const dark = HUD_COLORS.inkDark;
    let cx = x + 24 + LEAN * 10;
    drawText(ctx, first, cx, base, CAP, ownDeath ? dark : ownKill ? HUD_COLORS.self : HUD_COLORS.ink, { weight: 0.16 });
    cx += w1 + 14;
    if (e.cause === 'void' || e.cause === 'world') drawIcon(ctx, icon ?? 'hazard', cx, y + (h - 22) / 2, 22, ownDeath ? dark : HUD_COLORS.warn);
    else drawWeapon(ctx, e.cause, cx, y + (h - iw * WEAPON_ICON_RATIO) / 2, iw, ownDeath ? dark : weaponTint(causeColor(e.cause)));
    cx += iw + 14;
    drawText(ctx, last, cx, base, CAP, ownDeath ? dark : single ? HUD_COLORS.inkDim : HUD_COLORS.ink, { weight: 0.16 });
  }
}
