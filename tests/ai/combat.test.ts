// T3.9 combat decisions: range score shape, weapon choice by range / ammo with hysteresis, fire cone and range gate,
// reload and strafe timing.
import { describe, expect, it } from 'vitest';
import {
  StrafeState, WEAPON_SWITCH_GAIN, WEAPON_SWITCH_INTERVAL, WeaponChooser, fireConeRad, hasAmmoFor, inFireRange,
  rangeScore, shouldFire, strafeMagnitude, wantsReload, weaponReady, weaponScore,
} from '../../src/ai/combat';
import { DIFFICULTY } from '../../src/config/difficulty';
import { WEAPONS } from '../../src/config/weapons';
import { Rng } from '../../src/core/rng';
import { WEAPON_ORDER, type WeaponId } from '../../src/core/types';
import { Actor } from '../../src/sim/Actor';

const DEG = Math.PI / 180;
const P = { ...DIFFICULTY.nightmare }; // weaponChoiceSkill 1: no choice noise

function armed(ids: readonly WeaponId[] = WEAPON_ORDER): Actor {
  const a = new Actor(1, 'bot', 'T', 0);
  a.resetLoadout();
  for (const id of ids) {
    const s = a.weapons[id];
    s.owned = true;
    s.mag = Math.max(WEAPONS[id].magSize, WEAPONS[id].ammoPerShot);
    s.reserve = WEAPONS[id].maxAmmo;
  }
  return a;
}

describe('rangeScore', () => {
  it('peaks at idealRange and falls off as documented', () => {
    for (const id of WEAPON_ORDER) {
      const def = WEAPONS[id];
      const { minRange, idealRange, maxRange } = def.bot;
      expect(rangeScore(def, idealRange)).toBeCloseTo(1, 9);
      expect(rangeScore(def, maxRange)).toBeCloseTo(0.2, 9);
      expect(rangeScore(def, maxRange * 1.3)).toBe(0);
      expect(rangeScore(def, maxRange * 2)).toBe(0);
      if (minRange > 0) {
        expect(rangeScore(def, minRange * 0.5)).toBeCloseTo(0.2, 9);
        expect(rangeScore(def, minRange * 0.25)).toBeCloseTo(0.2, 9);
      }
      // Monotone up to the ideal range, monotone down after it.
      let prev = -1;
      for (let d = minRange * 0.5; d <= idealRange; d += 0.25) {
        const s = rangeScore(def, d);
        expect(s).toBeGreaterThanOrEqual(prev - 1e-12);
        prev = s;
      }
      for (let d = idealRange; d <= maxRange * 1.4; d += 0.5) {
        const s = rangeScore(def, d);
        expect(s).toBeLessThanOrEqual(prev + 1e-12);
        prev = s;
      }
    }
  });
});

describe('weapon choice by range', () => {
  const pick = (a: Actor, dist: number): WeaponId => new WeaponChooser().choose(a, dist, P, null, 100) ?? a.weapon;

  it('shotgun up close, rockets at mid range, the Lancer far away', () => {
    const a = armed();
    expect(pick(a, 3)).toBe('shotgun');
    expect(pick(a, 12)).toBe('rocket');
    expect(pick(a, 40)).toBe('rail');
    expect(pick(a, 80)).toBe('rail');
  });

  it('never picks rockets inside their minimum range', () => {
    const a = armed(['pulse', 'rocket']);
    for (const d of [0.5, 1, 2, 3.9]) {
      expect(weaponScore(a, 'rocket', d)).toBe(0);
      expect(pick(a, d)).toBe('pulse');
    }
    expect(pick(a, 10)).toBe('rocket');
  });

  it('plasma covers mid range without rockets, pulse is the fallback', () => {
    expect(pick(armed(['pulse', 'plasma']), 9)).toBe('plasma');
    expect(pick(armed(['pulse', 'shotgun', 'plasma', 'rocket']), 45)).toBe('pulse');
    expect(new WeaponChooser().choose(armed(['pulse']), 20, P, null, 0)).toBeNull();
  });

  it('ignores weapons without ammo and leaves an empty weapon at once', () => {
    const a = armed(['pulse', 'rocket']);
    a.weapons.rocket.mag = 0;
    a.weapons.rocket.reserve = 0;
    expect(hasAmmoFor(a, 'rocket')).toBe(false);
    expect(pick(a, 12)).toBe('pulse');
    // Empty current weapon: switch even right after a switch.
    const b = armed(['pulse', 'shotgun']);
    b.weapon = 'shotgun';
    b.weapons.shotgun.mag = 0;
    b.weapons.shotgun.reserve = 0;
    const c = new WeaponChooser();
    c.lastSwitch = 99.9;
    expect(c.choose(b, 3, P, null, 100)).toBe('pulse');
  });

  it('hysteresis: needs > 25 % better and 1.5 s since the last switch', () => {
    const a = armed(['pulse', 'plasma']);
    a.weapon = 'pulse';
    const c = new WeaponChooser();
    // Find a distance where plasma is better but by less than the switch gain.
    let close = -1;
    for (let d = 15; d < 40; d += 0.25) {
      const r = weaponScore(a, 'plasma', d) / weaponScore(a, 'pulse', d);
      if (r > 1.02 && r < WEAPON_SWITCH_GAIN * 0.98) {
        close = d;
        break;
      }
    }
    expect(close).toBeGreaterThan(0);
    expect(c.choose(a, close, P, null, 10)).toBeNull();
    // Clearly better, but a switch happened 1 s ago.
    c.lastSwitch = 9;
    expect(c.choose(a, 10, P, null, 10)).toBeNull();
    expect(c.choose(a, 10, P, null, 9 + WEAPON_SWITCH_INTERVAL)).toBe('plasma');
    expect(c.lastSwitch).toBe(9 + WEAPON_SWITCH_INTERVAL);
  });

  it('low weaponChoiceSkill adds noise (sometimes a worse pick)', () => {
    const a = armed(['pulse', 'plasma', 'rocket']);
    const rng = new Rng(4);
    const seen = new Set<WeaponId>();
    for (let i = 0; i < 300; i++) seen.add(new WeaponChooser().choose(a, 11, DIFFICULTY.easy, rng, 100) ?? a.weapon);
    expect(seen.size).toBeGreaterThan(1);
    const sure = new Set<WeaponId>();
    for (let i = 0; i < 100; i++) sure.add(new WeaponChooser().choose(a, 11, P, rng, 100) ?? a.weapon);
    const best = [...WEAPON_ORDER].filter((id) => hasAmmoFor(a, id)).sort((x, y) => weaponScore(a, y, 11) - weaponScore(a, x, 11))[0]!;
    expect([...sure]).toEqual([best]); // one deterministic pick (the best-scoring owned weapon at 11 m)
  });
});

describe('fire decision', () => {
  it('fire cone: base, rail × 0.5, splash × 2', () => {
    for (const p of Object.values(DIFFICULTY)) {
      expect(fireConeRad(WEAPONS.pulse, p)).toBeCloseTo(p.fireConeDeg * DEG, 12);
      expect(fireConeRad(WEAPONS.shotgun, p)).toBeCloseTo(p.fireConeDeg * DEG, 12);
      expect(fireConeRad(WEAPONS.rail, p)).toBeCloseTo(p.fireConeDeg * 0.5 * DEG, 12);
      expect(fireConeRad(WEAPONS.rocket, p)).toBeCloseTo(p.fireConeDeg * 2 * DEG, 12);
      expect(fireConeRad(WEAPONS.plasma, p)).toBeCloseTo(p.fireConeDeg * 2 * DEG, 12);
    }
  });

  it('range gate [minRange · 0.5, maxRange · 1.2]', () => {
    expect(inFireRange(WEAPONS.rail, 2.9)).toBe(false);
    expect(inFireRange(WEAPONS.rail, 3)).toBe(true);
    expect(inFireRange(WEAPONS.shotgun, 17.9)).toBe(true);
    expect(inFireRange(WEAPONS.shotgun, 18.1)).toBe(false);
    expect(inFireRange(WEAPONS.rocket, 1.9)).toBe(false);
  });

  it('needs visibility, reaction, a ready weapon, range and aim inside the cone', () => {
    const p = DIFFICULTY.medium;
    const def = WEAPONS.pulse;
    const inCone = fireConeRad(def, p) * 0.9, outCone = fireConeRad(def, p) * 1.1;
    expect(shouldFire(true, true, true, 15, inCone, def, p)).toBe(true);
    expect(shouldFire(false, true, true, 15, inCone, def, p)).toBe(false);
    expect(shouldFire(true, false, true, 15, inCone, def, p)).toBe(false);
    expect(shouldFire(true, true, false, 15, inCone, def, p)).toBe(false);
    expect(shouldFire(true, true, true, 60, inCone, def, p)).toBe(false);
    expect(shouldFire(true, true, true, 15, outCone, def, p)).toBe(false);
  });

  it('weaponReady: idle, or the cooldown ends within the tick', () => {
    const a = armed(['pulse']);
    a.weaponPhase = 'idle';
    expect(weaponReady(a, 1 / 60)).toBe(true);
    a.weaponPhase = 'cooldown';
    a.weaponTimer = 0.01;
    expect(weaponReady(a, 1 / 60)).toBe(true);
    a.weaponTimer = 0.05;
    expect(weaponReady(a, 1 / 60)).toBe(false);
    a.weaponPhase = 'reloading';
    expect(weaponReady(a, 1 / 60)).toBe(false);
  });

  it('reloads only without a target and below half a magazine', () => {
    const a = armed(['pulse']);
    const mag = WEAPONS.pulse.magSize;
    a.weapons.pulse.mag = Math.floor(mag * 0.4);
    expect(wantsReload(a, false)).toBe(true);
    expect(wantsReload(a, true)).toBe(false);
    a.weapons.pulse.mag = mag;
    expect(wantsReload(a, false)).toBe(false);
    a.weapons.pulse.mag = 1;
    a.weapons.pulse.reserve = 0;
    expect(wantsReload(a, false)).toBe(false);
  });
});

describe('strafing', () => {
  it('flips within [strafeMin, strafeMax] and harder bots strafe harder', () => {
    const rng = new Rng(2);
    for (const p of Object.values(DIFFICULTY)) {
      const s = new StrafeState();
      s.reset(0, rng, p);
      let t = 0, flips = 0, last = 0, sign = s.sign;
      while (t < 30) {
        t += 1 / 60;
        s.update(t, rng, p);
        if (s.sign !== sign) {
          const gap = t - last;
          if (flips > 0) {
            expect(gap).toBeGreaterThanOrEqual(p.strafeMin - 1 / 60);
            expect(gap).toBeLessThanOrEqual(p.strafeMax + 1 / 60);
          }
          flips++;
          last = t;
          sign = s.sign;
        }
      }
      expect(flips).toBeGreaterThan(30 / p.strafeMax - 2);
    }
    const mags = (['easy', 'medium', 'hard', 'nightmare'] as const).map((id) => strafeMagnitude(DIFFICULTY[id]));
    for (let i = 1; i < mags.length; i++) expect(mags[i]!).toBeGreaterThan(mags[i - 1]!);
    expect(mags[0]!).toBeGreaterThanOrEqual(0.3);
    expect(mags[3]!).toBeLessThanOrEqual(1);
  });
});
