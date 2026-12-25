// Match events → controller pulses. Every pattern is a handful of short pulses timed like the sound that goes with it (pump,
// coils, magazine); nothing runs on. A hand feels one thing at a time: a pulse that comes due while a more important one is
// still running is left out, and the rest of its pattern goes on. Strength, hand assignment and controllers without a motor are
// handled in haptics.ts.
import type { EventBus } from '../core/events';
import type { Hand, PickupKind, WeaponId } from '../core/types';
import type { GameEvent } from '../sim/events';
import type { World } from '../sim/World';
import { FIRE_PATTERNS, PICKUP_TICK, RAIL_READY_TICK, damageHapticIntensity, damageHapticMs } from './haptics';
import type { FirePattern, Haptics } from './haptics';

/** [seconds after the event, strength 0..1, milliseconds] */
export type Pulse = readonly [number, number, number];
export interface HapticPattern { readonly pulses: readonly Pulse[]; readonly priority: number; /** Fallback motor: 0 heavy .. 1 light. */ readonly weak: number }
const pattern = (priority: number, weak: number, ...pulses: Pulse[]): HapticPattern => ({ pulses, priority, weak });

const tick = (t: FirePattern): Pulse => [0, t.intensity, t.ms];

const shot = (id: WeaponId, priority: number, ...then: Pulse[]): HapticPattern => pattern(priority, FIRE_PATTERNS[id].weak, tick(FIRE_PATTERNS[id]), ...then);
export const FIRE_HAPTICS: Readonly<Record<WeaponId, HapticPattern>> = {
  pulse: shot('pulse', 1),
  shotgun: shot('shotgun', 3, [0.068, 1, 58], [0.52, 0.3, 14], [0.658, 0.5, 22]), // both barrels, pump back, pump forward
  plasma: shot('plasma', 1),
  rocket: shot('rocket', 3, [0.075, 0.42, 110]), // tube, then the motor
  rail: shot('rail', 3, [0.045, 0.4, 36], ...[0, 1, 2, 3, 4].map((k): Pulse => [0.2 + k * 0.264, 0.08 + k * 0.03, 8])), // crack, then the coils
};
export const RAIL_READY = pattern(1, RAIL_READY_TICK.weak, tick(RAIL_READY_TICK), [0.03, 0.28, 10]);
export const DRY_FIRE = pattern(1, 1, [0, 0.18, 8]);
export const RELOAD_START = pattern(1, 0.8, [0, 0.25, 14], [0.1, 0.15, 10]);
export const RELOAD_END = pattern(1, 0.4, [0.12, 0.45, 20], [0.2, 0.25, 10]);
export const KILL = pattern(2, 0.6, [0, 0.5, 18], [0.085, 0.7, 26]);
export const DEATH = pattern(4, 0.1, [0, 1, 90], [0.14, 0.5, 130]);
export const RESPAWN = pattern(1, 0.8, [0, 0.15, 18], [0.12, 0.3, 28]);
export const JUMP_PAD = pattern(2, 0.2, [0, 0.6, 42], [0.055, 0.28, 60]);
export const POWER_END = pattern(2, 0.5, [0, 0.5, 30], [0.12, 0.25, 24]);
export const COUNTDOWN = pattern(1, 1, [0, 0.14, 12]);
export const MATCH_START = pattern(2, 0.4, [0, 0.45, 40]);
export const MATCH_END = pattern(2, 0.5, [0, 0.35, 28], [0.14, 0.35, 28], [0.28, 0.5, 60]);

const WEAPON_UP = pattern(1, 0.4, [0, 0.45, 18], [0.085, 0.25, 10]);
const AMMO = pattern(0, 1, [0, 0.18, 12]);
const MEGA = pattern(2, 0.3, [0, 0.3, 26], [0.09, 0.5, 32], [0.18, 0.8, 48]);
export const PICKUP_HAPTICS: Readonly<Record<PickupKind, { readonly to: 'gun' | 'off' | 'both'; readonly pattern: HapticPattern }>> = {
  health: { to: 'off', pattern: pattern(1, PICKUP_TICK.weak, tick(PICKUP_TICK)) },
  mega: { to: 'both', pattern: MEGA },
  armorShard: { to: 'off', pattern: pattern(0, 1, [0, 0.12, 10]) },
  armorLight: { to: 'off', pattern: pattern(1, 0.6, [0, 0.28, 14], [0.075, 0.34, 18]) },
  armorHeavy: { to: 'both', pattern: pattern(2, 0.3, [0, 0.35, 18], [0.075, 0.45, 22], [0.155, 0.6, 32]) },
  weaponShotgun: { to: 'gun', pattern: WEAPON_UP }, weaponPlasma: { to: 'gun', pattern: WEAPON_UP },
  weaponRocket: { to: 'gun', pattern: WEAPON_UP }, weaponRail: { to: 'gun', pattern: WEAPON_UP },
  ammoPulse: { to: 'off', pattern: AMMO }, ammoShells: { to: 'off', pattern: AMMO }, ammoCells: { to: 'off', pattern: AMMO },
  ammoRockets: { to: 'off', pattern: AMMO }, ammoSlugs: { to: 'off', pattern: AMMO },
  powerDamage: { to: 'both', pattern: MEGA }, powerShield: { to: 'both', pattern: MEGA }, powerDrain: { to: 'both', pattern: MEGA }, powerAmmo: { to: 'both', pattern: MEGA },
};

const DAMAGE_PRIORITY = 3;
const DAMAGE_GAP_S = 0.09; // a burst is felt as a burst, not as a buzz
const FAR_SIDE = 0.4;
const HARD_LANDING = 8; // m/s, a drop of about two metres
const BLAST_RANGE = 8;

interface Slot { live: boolean; hand: Hand; at: number; strength: number; ms: number; weak: number; priority: number; tag: number }
interface Lane { until: number; priority: number }

const TAG_SHOT = 1;

export class GameHaptics {
  private readonly slots: Slot[] = Array.from({ length: 24 }, () => ({ live: false, hand: 'left', at: 0, strength: 0, ms: 0, weak: 0, priority: 0, tag: 0 }));
  private readonly lanes: Record<Hand, Lane> = { left: { until: 0, priority: 0 }, right: { until: 0, priority: 0 } };
  private readonly unsubs: (() => void)[] = [];
  private now = 0;
  private lastDamage = -1;

  constructor(private readonly out: Haptics, bus: EventBus<GameEvent>, private readonly world: World, private readonly gunHand: () => Hand) {
    const me = (id: number): boolean => { const p = world.player(); return p !== null && p.id === id; };
    this.unsubs.push(
      bus.on('fire', (e) => { if (me(e.actor)) this.play(FIRE_HAPTICS[e.weapon], 'gun', 1, TAG_SHOT); }),
      bus.on('weaponReady', (e) => { if (me(e.actor) && e.weapon === 'rail') this.play(RAIL_READY, 'gun'); }),
      bus.on('dryFire', (e) => { if (me(e.actor)) this.play(DRY_FIRE, 'gun'); }),
      bus.on('reload', (e) => { if (me(e.actor)) this.play(e.phase === 'start' ? RELOAD_START : RELOAD_END, 'gun', 1, TAG_SHOT); }),
      bus.on('pickup', (e) => { if (me(e.actor)) { const p = PICKUP_HAPTICS[e.kind]; this.play(p.pattern, p.to); } }),
      bus.on('powerupEnd', (e) => { if (me(e.actor)) this.play(POWER_END, 'both'); }),
      bus.on('damage', (e) => { if (me(e.victim)) this.damage(Math.max(10, e.amount), e.attacker, e.armor > 0); }),
      bus.on('kill', (e) => {
        if (me(e.victim)) { this.drop(TAG_SHOT); this.play(DEATH, 'both'); }
        else if (me(e.killer) && !e.suicide) this.play(KILL, 'gun');
      }),
      bus.on('spawn', (e) => { if (me(e.actor)) this.play(RESPAWN, 'both'); }),
      bus.on('jumpPad', (e) => { if (me(e.actor)) this.play(JUMP_PAD, 'both'); }),
      bus.on('land', (e) => { if (me(e.actor) && e.speed > HARD_LANDING) this.both(0, Math.min(0.4, 0.12 + (e.speed - HARD_LANDING) * 0.04), 26, 0.3, 1); }),
      bus.on('projectileHit', (e) => { if (e.weapon === 'rocket') this.blast(e.pos[0], e.pos[1], e.pos[2]); }),
      bus.on('countdown', (e) => this.play(e.seconds > 0 ? COUNTDOWN : MATCH_START, 'both')),
      bus.on('waveStart', () => this.play(MATCH_START, 'both')),
      bus.on('checkpoint', () => this.play(KILL, 'both')),
      bus.on('target', () => this.play(KILL, 'gun')),
      bus.on('lift', (e) => { if (e.moving && world.actors[0]?.grounded === true) this.both(0, 0.3, 40, 0.2, 1); }),
      bus.on('matchEnd', () => this.play(MATCH_END, 'both')),
    );
  }

  /** Per frame while the match runs: sends the pulses that are due. */
  update(dt: number): void {
    this.now += dt;
    for (const s of this.slots) if (s.live && s.at <= this.now) { s.live = false; this.send(s.hand, s.strength, s.ms, s.weak, s.priority); }
  }

  /** Pause, session end: what is still to come does not happen. */
  clear(): void {
    for (const s of this.slots) s.live = false;
    this.lanes.left.until = this.lanes.right.until = 0;
  }

  dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs.length = 0;
    this.clear();
  }

  play(p: HapticPattern, to: 'gun' | 'off' | 'both', scale = 1, tag = 0): void {
    const gun = this.gunHand(), off: Hand = gun === 'left' ? 'right' : 'left';
    if (tag !== 0) this.drop(tag); // the next shot replaces the rest of the last one
    for (const [at, strength, ms] of p.pulses) {
      if (to !== 'off') this.queue(gun, at, strength * scale, ms, p.weak, p.priority, tag);
      if (to !== 'gun') this.queue(off, at, strength * scale, ms, p.weak, p.priority, tag);
    }
  }

  /** The hand on the attacker's side feels the hit at full strength, the other one less; from ahead or behind both the same. */
  private damage(amount: number, attacker: number, plated: boolean): void {
    if (this.now - this.lastDamage < DAMAGE_GAP_S && amount < 30) return;
    this.lastDamage = this.now;
    const strength = damageHapticIntensity(amount) * (plated ? 0.8 : 1), ms = damageHapticMs(amount) * (plated ? 0.6 : 1);
    const side = this.sideOf(attacker);
    this.queue('left', 0, strength * (1 - (1 - FAR_SIDE) * Math.max(0, side)), ms, 0.4, DAMAGE_PRIORITY, 0);
    this.queue('right', 0, strength * (1 - (1 - FAR_SIDE) * Math.max(0, -side)), ms, 0.4, DAMAGE_PRIORITY, 0);
  }

  /** −1 = left .. 1 = right of where the player looks. */
  private sideOf(attacker: number): number {
    const p = this.world.player(), a = this.world.actors[attacker];
    if (p === null || a === undefined || a.id === p.id) return 0;
    const dx = a.pos.x - p.pos.x, dz = a.pos.z - p.pos.z, d = Math.hypot(dx, dz);
    return d < 0.01 ? 0 : (dx * Math.cos(p.viewYaw) - dz * Math.sin(p.viewYaw)) / d;
  }

  private blast(x: number, y: number, z: number): void {
    const p = this.world.player();
    if (p === null) return;
    const k = 1 - Math.hypot(x - p.pos.x, y - p.pos.y - 1, z - p.pos.z) / BLAST_RANGE;
    if (k > 0) this.both(0, 0.55 * k, 60, 0.1, 1);
  }

  private both(at: number, strength: number, ms: number, weak: number, priority: number): void {
    this.queue('left', at, strength, ms, weak, priority, 0);
    this.queue('right', at, strength, ms, weak, priority, 0);
  }

  private queue(hand: Hand, at: number, strength: number, ms: number, weak: number, priority: number, tag: number): void {
    if (at <= 0) { this.send(hand, strength, ms, weak, priority); return; }
    for (const s of this.slots) {
      if (s.live) continue;
      s.live = true; s.hand = hand; s.at = this.now + at; s.strength = strength; s.ms = ms; s.weak = weak; s.priority = priority; s.tag = tag;
      return;
    }
  }

  private send(hand: Hand, strength: number, ms: number, weak: number, priority: number): void {
    const lane = this.lanes[hand];
    if (this.now < lane.until && priority < lane.priority) return;
    lane.until = this.now + ms / 1000;
    lane.priority = priority;
    this.out.pulse(hand, strength, ms, weak);
  }

  private drop(tag: number): void {
    for (const s of this.slots) if (s.tag === tag) s.live = false;
  }
}
