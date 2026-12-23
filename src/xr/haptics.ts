// Haptic pulse helper (ARCHITECTURE §6.6). Feature-detects every call; never throws.
import type { Hand, WeaponId } from '../core/types';
import type { Settings } from '../config/settings';

interface PulseActuator {
  pulse?: (value: number, duration: number) => Promise<boolean> | boolean;
}
interface EffectActuator {
  playEffect?: (type: string, params: { duration: number; strongMagnitude: number; weakMagnitude: number }) => Promise<unknown>;
}
interface HapticGamepad {
  hapticActuators?: ArrayLike<PulseActuator>;
  vibrationActuator?: EffectActuator | null;
}

export type GamepadLookup = (hand: Hand) => Gamepad | null;

/** First pulse of each weapon; what follows it (second barrel, pump, motor, coils) is in GameHaptics.ts. `weak` = share of the dual-rumble fallback driven by the weak (high-frequency) motor. */
export interface FirePattern {
  readonly intensity: number;
  readonly ms: number;
  readonly weak: number;
}
export const FIRE_PATTERNS: Readonly<Record<WeaponId, FirePattern>> = {
  pulse: { intensity: 0.17, ms: 14, weak: 1 }, // light tick, eleven a second
  shotgun: { intensity: 0.95, ms: 38, weak: 0 }, // first barrel
  plasma: { intensity: 0.3, ms: 24, weak: 1 }, // sizzle; at ten a second the motor rests three quarters of the time
  rocket: { intensity: 0.9, ms: 55, weak: 0.2 }, // tube
  rail: { intensity: 1.0, ms: 24, weak: 0.5 }, // sharp crack
};
export const RAIL_READY_TICK: FirePattern = { intensity: 0.35, ms: 12, weak: 1 };
export const WHEEL_DETENT: FirePattern = { intensity: 0.2, ms: 8, weak: 1 };
export const PICKUP_TICK: FirePattern = { intensity: 0.2, ms: 30, weak: 1 };

export class Haptics {
  constructor(
    private readonly getGamepad: GamepadLookup,
    private readonly getSettings: () => Pick<Settings, 'haptics'>,
  ) {}

  /** Pulse one hand. `intensity` 0..1 is scaled by Settings.haptics; `ms` is the duration. */
  pulse(hand: Hand, intensity: number, ms: number, weak = 0.5): void {
    const scaled = Math.min(1, Math.max(0, intensity)) * this.getSettings().haptics;
    if (scaled <= 0.001 || ms <= 0) return;
    const gp = this.getGamepad(hand) as (Gamepad & HapticGamepad) | null;
    if (!gp) return;
    try {
      const act = gp.hapticActuators?.[0];
      if (act && typeof act.pulse === 'function') {
        void Promise.resolve(act.pulse(scaled, ms)).catch(noop);
        return;
      }
      const v = gp.vibrationActuator;
      if (v && typeof v.playEffect === 'function') {
        void v.playEffect('dual-rumble', { duration: ms, strongMagnitude: scaled * (1 - weak), weakMagnitude: scaled * Math.max(weak, 0.3) }).catch(noop);
      }
    } catch {
      /* haptics are best-effort */
    }
  }

  pulseBoth(intensity: number, ms: number): void {
    this.pulse('left', intensity, ms);
    this.pulse('right', intensity, ms);
  }

  /** Weapon fire in the firing hand; distinct feel per weapon (FIRE_PATTERNS). */
  fire(hand: Hand, weapon: WeaponId): void {
    const p = FIRE_PATTERNS[weapon];
    this.pulse(hand, p.intensity, p.ms, p.weak);
  }

  /** Rail charge-ready tick (call when the rail reload / cooldown ends). */
  railReady(hand: Hand): void {
    this.pulse(hand, RAIL_READY_TICK.intensity, RAIL_READY_TICK.ms, RAIL_READY_TICK.weak);
  }

  /** Weapon-wheel sector change detent (call once per sector change). */
  wheelDetent(hand: Hand): void {
    this.pulse(hand, WHEEL_DETENT.intensity, WHEEL_DETENT.ms, WHEEL_DETENT.weak);
  }

  /** Taking damage: both hands, strength and length scale with the amount (health + armor lost). */
  damage(damage: number): void {
    this.pulseBoth(damageHapticIntensity(damage), damageHapticMs(damage));
  }

  /** Pickup: off-hand 0.2 / 30 ms (§6.6). */
  pickup(offHand: Hand): void {
    this.pulse(offHand, PICKUP_TICK.intensity, PICKUP_TICK.ms, PICKUP_TICK.weak);
  }

  /** UI hover tick 0.1 / 10 ms. */
  uiHover(hand: Hand): void {
    this.pulse(hand, 0.1, 10);
  }
}

function noop(): void {}

/** Damage-taken pulse strength: 0.2 at 10 damage up to 1 at 60+. */
export function damageHapticIntensity(damage: number): number {
  return Math.min(1, Math.max(0.2, damage / 60));
}

/** Damage-taken pulse length: 40 ms at 10 damage up to 120 ms at 60+. */
export function damageHapticMs(damage: number): number {
  return 40 + 80 * Math.min(1, Math.max(0, (damage - 10) / 50));
}
