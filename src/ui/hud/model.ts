// HUD state logic (pure, Node-safe): what the panels show and which short reactions run. Panels only draw this.
import { getLanguage } from '../../i18n/i18n';
import { MAX_HEALTH, OVERTIME_MAX } from '../../config/constants';
import { WEAPONS } from '../../config/weapons';
import { WEAPON_ORDER, type WeaponId } from '../../core/types';
import type { World } from '../../sim/World';

export const CRITICAL_HEALTH = 25;
/** Share of the magazine (or of the maximum for weapons without one) from which ammo counts as low. */
export const LOW_MAG = 0.25;
export const LOW_STOCK = 0.15;

export type AmmoState = 'ok' | 'low' | 'empty';

/** Low = the current magazine (or the whole stock) runs out soon, empty = the weapon cannot fire any more. */
export function ammoState(weapon: WeaponId, mag: number, reserve: number): AmmoState {
  const d = WEAPONS[weapon];
  if (mag + reserve <= 0) return 'empty';
  if (d.magSize > 0) return mag <= d.magSize * LOW_MAG ? 'low' : 'ok';
  return reserve <= Math.max(1, Math.floor(d.maxAmmo * LOW_STOCK)) ? 'low' : 'ok';
}

// ---------------------------------------------------------------------------------------------------------------
// Reactions of a value: loss trail and pickup delta

export const TRAIL_HOLD = 0.35;
export const TRAIL_STEPS = 5;
const TRAIL_STEP_S = 0.06;
export const DELTA_SECONDS = 1.1;

/**
 * Tracks one displayed value. A loss leaves a trail that waits, then drains in a few steps; a gain adds up in `delta` for a
 * moment. The one-point decay of overheal and surplus armour is neither: the number just counts down.
 */
export class ValueReaction {
  value = 0;
  /** Upper end of the visible loss (>= value). */
  trail = 0;
  /** Points gained by recent pickups (0 = nothing to show). */
  delta = 0;
  private trailT = 0;
  private trailFrom = 0;
  private deltaT = 0;
  private first = true;

  /** @param decayAbove values above this limit decay by themselves. Returns true when the value changed. */
  set(v: number, decayAbove: number): boolean {
    if (this.first) {
      this.first = false;
      this.reset(v);
      return true;
    }
    if (v === this.value) return false;
    const lost = this.value - v;
    if (lost > 0) {
      if (!(lost <= 1 && this.value > decayAbove)) {
        this.trailFrom = Math.max(this.trail, this.value);
        this.trail = this.trailFrom;
        this.trailT = TRAIL_HOLD + TRAIL_STEPS * TRAIL_STEP_S;
      } else if (this.trailT <= 0) {
        this.trail = v;
      }
      this.delta = 0;
    } else {
      this.delta += -lost;
      this.deltaT = DELTA_SECONDS;
      this.trail = Math.max(v, this.trailT > 0 ? this.trail : v);
    }
    this.value = v;
    return true;
  }

  /** New life / new match: no reactions. */
  reset(v: number): void {
    this.value = this.trail = v;
    this.delta = this.trailT = this.deltaT = 0;
  }

  /** Returns true when the picture changed. */
  tick(dt: number, reducedMotion: boolean): boolean {
    let changed = false;
    if (this.trailT > 0) {
      this.trailT -= dt;
      const left = reducedMotion ? (this.trailT > 0 ? 1 : 0) : Math.min(1, Math.max(0, Math.ceil(this.trailT / TRAIL_STEP_S)) / TRAIL_STEPS);
      const t = this.trailT <= 0 ? this.value : this.value + (this.trailFrom - this.value) * left;
      if (t !== this.trail) {
        this.trail = t;
        changed = true;
      }
    }
    if (this.deltaT > 0) {
      this.deltaT -= dt;
      if (this.deltaT <= 0) {
        this.delta = 0;
        changed = true;
      }
    }
    return changed;
  }
}

/** One-shot emphasis (0..1) that decays in a few steps and never repeats by itself: no permanent blinking. */
export class Pulse {
  level = 0;
  private t = 0;
  constructor(private readonly seconds: number, private readonly steps = 4) {}
  fire(): void {
    this.t = this.seconds;
    this.level = 1;
  }
  clear(): void {
    this.t = this.level = 0;
  }
  tick(dt: number): boolean {
    if (this.t <= 0) return false;
    this.t -= dt;
    const l = this.t <= 0 ? 0 : Math.ceil((this.t / this.seconds) * this.steps) / this.steps;
    if (l === this.level) return false;
    this.level = l;
    return true;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Match standing

export interface Rival { id: number; name: string; color: number; frags: number }
export interface Standing {
  /** Own place as on the scoreboard (frags, then deaths; 1-based, 0 = no own actor), `shared` when others are level. */
  rank: number;
  shared: boolean;
  players: number;
  frags: number;
  /** Leader, or the runner-up while leading alone; id -1 without opponents. */
  rival: Rival;
  /** Own frags minus the rival's. */
  gap: number;
}

export function createStanding(): Standing {
  return { rank: 0, shared: false, players: 0, frags: 0, rival: { id: -1, name: '', color: 0xffffff, frags: 0 }, gap: 0 };
}

interface StandingActor { id: number; name: string; color: number; kind: string; frags: number; deaths: number }

/** Same order as `sim/match.standings` (frags desc, deaths asc, id asc). No allocation. */
function before(a: StandingActor, b: StandingActor): boolean {
  return a.frags !== b.frags ? a.frags > b.frags : a.deaths !== b.deaths ? a.deaths < b.deaths : a.id < b.id;
}

/** Own place and the most relevant opponent. Without an own actor (spectator) `rival` is the leader. */
export function readStanding(actors: readonly StandingActor[], ownId: number, out: Standing): void {
  let me: StandingActor | null = null, best: StandingActor | null = null;
  let players = 0, rank = 1, shared = false;
  for (let i = 0; i < actors.length; i++) {
    const a = actors[i]!;
    if (a.kind === 'dummy') continue;
    players++;
    if (a.id === ownId) me = a;
    else if (best === null || before(a, best)) best = a;
  }
  if (me !== null) {
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i]!;
      if (a === me || a.kind === 'dummy') continue;
      if (a.frags > me.frags || (a.frags === me.frags && a.deaths < me.deaths)) rank++;
      else if (a.frags === me.frags && a.deaths === me.deaths) shared = true;
    }
  }
  out.rank = me === null ? 0 : rank;
  out.shared = shared;
  out.players = players;
  out.frags = me?.frags ?? 0;
  const r = out.rival;
  r.id = best?.id ?? -1;
  r.name = best?.name ?? '';
  r.color = best?.color ?? 0xffffff;
  r.frags = best?.frags ?? 0;
  out.gap = me === null || best === null ? 0 : me.frags - best.frags;
}

/** Place in capitals: 1ST, 2ND, 3RD, 4TH ... 11TH; German and Polish write 1., 2., 3. */
export function ordinal(n: number): string {
  if (getLanguage() !== 'en') return `${n}.`;
  const t = n % 100;
  return `${n}${t >= 11 && t <= 13 ? 'TH' : n % 10 === 1 ? 'ST' : n % 10 === 2 ? 'ND' : n % 10 === 3 ? 'RD' : 'TH'}`;
}

/** Signed gap as text; colour is only an addition to the sign and the arrow. */
export function gapText(gap: number): string {
  return gap > 0 ? `+${gap}` : String(gap);
}

export type ClockMode = 'countdown' | 'elapsed' | 'remaining' | 'minute' | 'final' | 'overtime' | 'ended';
export interface ClockState { mode: ClockMode; seconds: number }

/** Clock of the match header: remaining time, elapsed time without a limit, time left until a draw in overtime. */
export function readClock(world: Pick<World, 'match' | 'config' | 'time'>, out: ClockState): void {
  const m = world.match, limit = world.config.mode === 'survival' || world.config.mode === 'climb' || world.config.mode === 'campaign' ? 0 : world.config.timeLimitMin * 60;
  if (m.phase === 'overtime') {
    out.mode = 'overtime';
    out.seconds = Math.max(0, Math.ceil(OVERTIME_MAX - (world.time - m.phaseStart) - 1e-6));
    return;
  }
  const left = Math.max(0, Math.ceil(limit - m.playTime - 1e-6));
  out.seconds = limit > 0 ? left : Math.floor(m.playTime);
  if (m.phase === 'countdown') out.mode = 'countdown';
  else if (m.phase === 'ended') out.mode = 'ended';
  else if (limit <= 0) out.mode = 'elapsed';
  else out.mode = left <= 10 ? 'final' : left <= 60 ? 'minute' : 'remaining';
}

// ---------------------------------------------------------------------------------------------------------------
// Weapon rack

export interface RackSlot { owned: boolean; ammo: number; state: AmmoState }

export function createRack(): RackSlot[] {
  return WEAPON_ORDER.map(() => ({ owned: false, ammo: 0, state: 'empty' as AmmoState }));
}

interface RackActor { weapons: Readonly<Record<WeaponId, { owned: boolean; mag: number; reserve: number }>> }

/** Refreshes `rack`; returns true when a displayed value changed. */
export function readRack(actor: RackActor, rack: RackSlot[]): boolean {
  let changed = false;
  for (let i = 0; i < WEAPON_ORDER.length; i++) {
    const id = WEAPON_ORDER[i]!, s = actor.weapons[id], r = rack[i]!;
    const ammo = s.mag + s.reserve, state = ammoState(id, s.mag, s.reserve);
    if (r.owned !== s.owned || r.ammo !== ammo || r.state !== state) changed = true;
    r.owned = s.owned;
    r.ammo = ammo;
    r.state = state;
  }
  return changed;
}

/** Progress of the current reload or of a slow weapon's recharge in `steps` steps; -1 = nothing runs. */
export function actionStep(phase: string, timer: number, weapon: WeaponId, steps: number): number {
  const d = WEAPONS[weapon];
  const total = phase === 'reloading' ? d.reloadTime : phase === 'cooldown' && d.cooldown >= 1 ? d.cooldown : 0;
  if (total <= 0) return -1;
  return Math.min(steps, Math.max(0, Math.floor((1 - timer / total) * steps + 1e-6)));
}

export function isCritical(health: number): boolean {
  return health > 0 && health <= CRITICAL_HEALTH;
}

/** Health above the normal maximum. */
export function overhealOf(health: number): number {
  return Math.max(0, health - MAX_HEALTH);
}
