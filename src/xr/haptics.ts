// Haptic pulse helper (ARCHITECTURE §6.6). Feature-detects every call; never throws.
import type { Hand } from '../core/types';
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

export class Haptics {
  constructor(
    private readonly getGamepad: GamepadLookup,
    private readonly getSettings: () => Pick<Settings, 'haptics'>,
  ) {}

  /** Pulse one hand. `intensity` 0..1 is scaled by Settings.haptics; `ms` is the duration. */
  pulse(hand: Hand, intensity: number, ms: number): void {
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
        void v.playEffect('dual-rumble', { duration: ms, strongMagnitude: scaled, weakMagnitude: scaled }).catch(noop);
      }
    } catch {
      /* haptics are best-effort */
    }
  }

  pulseBoth(intensity: number, ms: number): void {
    this.pulse('left', intensity, ms);
    this.pulse('right', intensity, ms);
  }

  /** Taking damage: both hands, intensity from damage. */
  damage(damage: number): void {
    this.pulseBoth(damageHapticIntensity(damage), 80);
  }

  /** Pickup: off-hand 0.2 / 30 ms (§6.6). */
  pickup(offHand: Hand): void {
    this.pulse(offHand, 0.2, 30);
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
