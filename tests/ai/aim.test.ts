// T3.9 bot aim: projectile lead, the aim spring (overshoot, turn-rate limit), error statistics per difficulty and the
// VR-fairness hit-rate bands (src/config/difficulty.ts header) measured against synthetic targets.
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  AIM_SETTLE_MIN, AimController, BotAim, angleBetween, dirFromAngles, leadPoint, losRates, shotJitter,
} from '../../src/ai/aim';
import { shouldFire } from '../../src/ai/combat';
import { GRAVITY, HIT_RADIUS } from '../../src/config/constants';
import { DIFFICULTY, type DifficultyProfile } from '../../src/config/difficulty';
import { WEAPONS } from '../../src/config/weapons';
import { angleDiff } from '../../src/core/math';
import { Rng } from '../../src/core/rng';
import type { DifficultyId, WeaponId } from '../../src/core/types';

const DT = 1 / 60;
const DEG = Math.PI / 180;
const LEVELS: readonly DifficultyId[] = ['easy', 'medium', 'hard', 'nightmare'];

/** Ray from `o` along unit `d` against the hit capsule of a target standing at `feet` (feet → 1.7 m, HIT_RADIUS). */
function rayHitsCapsule(o: Vector3, d: Vector3, feet: Vector3): boolean {
  const r = HIT_RADIUS, y0 = feet.y + r, y1 = feet.y + 1.7 - r;
  const hl = d.x * d.x + d.z * d.z;
  const t = hl > 1e-9 ? ((feet.x - o.x) * d.x + (feet.z - o.z) * d.z) / hl : 0;
  for (let k = -8; k <= 8; k++) {
    const tt = t + k * 0.04;
    const x = o.x + d.x * tt, y = o.y + d.y * tt, z = o.z + d.z * tt;
    const cy = Math.min(y1, Math.max(y0, y));
    if (Math.hypot(x - feet.x, y - cy, z - feet.z) <= r) return true;
  }
  return false;
}

/**
 * Hit rate of a stationary bot (eye 1.6 m) firing `weapon` at a target `dist` m away that strafes at `speed` m/s
 * (accelerating at 30 m/s², reversing every U(flipMin, flipMax) s). Engagements of 2.5 s from a fresh sighting (aim
 * starts up to ±14° off, fire after the reaction time), the bot's own fire decision, flinch and weapon spread.
 */
function hitRate(p: DifficultyProfile, weapon: WeaponId, dist: number, speed: number, flipMin = 0.8, flipMax = 2, seed = 1): number {
  const def = WEAPONS[weapon];
  const rng = new Rng(seed);
  const aim = new BotAim();
  const eye = new Vector3(0, 1.6, 0), still = new Vector3();
  const target = { pos: new Vector3(), vel: new Vector3(), grounded: true, eyeHeight: 1.6 };
  const dir = new Vector3();
  let shots = 0, hits = 0;
  for (let e = 0; e < 160; e++) {
    target.pos.set(rng.range(-2, 2), 0, -dist);
    let want = speed * (rng.chance(0.5) ? 1 : -1);
    target.vel.set(want, 0, 0);
    let flipAt = rng.range(flipMin, flipMax);
    aim.reset(rng.range(-0.25, 0.25), 0, rng);
    const react = p.reactionTime * rng.range(0.8, 1.2);
    let cooldown = 0;
    for (let t = 0; t < 2.5; t += DT) {
      if (t >= flipAt) {
        want = -want;
        flipAt = t + rng.range(flipMin, flipMax);
      }
      target.vel.x += Math.max(-30 * DT, Math.min(30 * DT, want - target.vel.x));
      target.pos.x += target.vel.x * DT;
      aim.track(DT, rng, p, eye, still, e + 1, target, def);
      cooldown -= DT;
      if (cooldown > 0 || !shouldFire(true, t >= react, true, dist, aim.offAngle(), def, p)) continue;
      cooldown = def.cooldown;
      shots++;
      aim.writeDir(dir, shotJitter(def, p), rng);
      if (def.spreadRad > 0) {
        const a = rng.range(0, Math.PI * 2), rr = Math.sqrt(rng.float()) * def.spreadRad;
        dirFromAngles(Math.atan2(-dir.x, -dir.z) + Math.cos(a) * rr, Math.asin(dir.y) + Math.sin(a) * rr, dir);
      }
      if (rayHitsCapsule(eye, dir, target.pos)) hits++;
    }
  }
  return hits / Math.max(1, shots);
}

describe('leadPoint', () => {
  const origin = new Vector3(0, 1.6, 0);
  const out = new Vector3();

  it('aims straight at a stationary target', () => {
    const tgt = new Vector3(0, 1.1, -20);
    const t = leadPoint(origin, tgt, new Vector3(), 22, 1, false, out);
    expect(out.distanceTo(tgt)).toBeLessThan(1e-9);
    expect(t).toBeCloseTo(origin.distanceTo(tgt) / 22, 9);
  });

  it('full accuracy solves the exact intercept', () => {
    const tgt = new Vector3(4, 1.1, -18);
    const vel = new Vector3(-5, 0, 2);
    for (const speed of [22, 38]) {
      const t = leadPoint(origin, tgt, vel, speed, 1, false, out);
      // The target is at the aim point after t, and a projectile of `speed` covers that distance in t.
      const there = tgt.clone().addScaledVector(vel, t);
      expect(out.distanceTo(there)).toBeLessThan(1e-6);
      expect(out.distanceTo(origin)).toBeCloseTo(speed * t, 6);
    }
  });

  it('applies only leadAccuracy of the lead', () => {
    const tgt = new Vector3(0, 1.1, -20);
    const vel = new Vector3(5, 0, 0);
    const full = new Vector3();
    leadPoint(origin, tgt, vel, 22, 1, false, full);
    const t = leadPoint(origin, tgt, vel, 22, 0.5, false, out);
    expect(out.x).toBeCloseTo(tgt.x + vel.x * t * 0.5, 9);
    expect(out.x).toBeLessThan(full.x);
    expect(out.x).toBeGreaterThan(tgt.x);
  });

  it('adds the fall of an airborne target (capped at 3 m)', () => {
    const tgt = new Vector3(0, 3, -15);
    const t = leadPoint(origin, tgt, new Vector3(), 22, 1, true, out);
    expect(out.y).toBeCloseTo(3 - Math.min(3, 0.5 * GRAVITY * t * t), 9);
    leadPoint(origin, new Vector3(0, 3, -150), new Vector3(), 22, 1, true, out);
    expect(out.y).toBeCloseTo(0, 9);
  });

  it('target faster than the projectile still yields a finite aim point', () => {
    const t = leadPoint(origin, new Vector3(0, 1, -10), new Vector3(0, 0, -50), 22, 1, false, out);
    expect(Number.isFinite(t) && Number.isFinite(out.z)).toBe(true);
  });
});

describe('losRates', () => {
  it('matches a finite difference of the line-of-sight angles', () => {
    const d = new Vector3(3, -0.5, -12), v = new Vector3(4, 0.3, 1.5);
    const r = { yaw: 0, pitch: 0 };
    losRates(d.x, d.y, d.z, v.x, v.y, v.z, r);
    const h = 1e-4;
    const yawAt = (q: Vector3): number => Math.atan2(-q.x, -q.z);
    const pitchAt = (q: Vector3): number => Math.atan2(q.y, Math.hypot(q.x, q.z));
    const d2 = d.clone().addScaledVector(v, h);
    expect(r.yaw).toBeCloseTo(angleDiff(yawAt(d), yawAt(d2)) / h, 3);
    expect(r.pitch).toBeCloseTo((pitchAt(d2) - pitchAt(d)) / h, 3);
  });
});

describe('AimController spring', () => {
  it('overshoots a flick, then settles; the turn rate is limited', () => {
    for (const id of LEVELS) {
      const p: DifficultyProfile = { ...DIFFICULTY[id], aimErrorDeg: 0 };
      const c = new AimController();
      c.reset(0, 0);
      const goal = -60 * DEG; // yaw convention: negative = to the right
      let peak = 0, maxStep = 0, prev = 0;
      for (let i = 0; i < 180; i++) {
        c.update(DT, new Rng(1), p, goal, 0, 0, 0, 0, 'track');
        peak = Math.max(peak, -c.yaw);
        maxStep = Math.max(maxStep, Math.abs(angleDiff(prev, c.yaw)));
        prev = c.yaw;
      }
      expect(peak, `${id} overshoot`).toBeGreaterThan(60 * DEG);
      expect(peak, `${id} overshoot bounded`).toBeLessThan(80 * DEG);
      expect(Math.abs(angleDiff(c.yaw, goal)), `${id} settled after 3 s`).toBeLessThan(0.5 * DEG);
      expect(maxStep, `${id} turn rate`).toBeLessThanOrEqual(p.aimTurnSpeedDeg * DEG * DT + 1e-9);
    }
  });

  it('harder bots reach a flick target sooner', () => {
    const times = LEVELS.map((id) => {
      const c = new AimController();
      c.reset(0, 0);
      const p: DifficultyProfile = { ...DIFFICULTY[id], aimErrorDeg: 0 };
      for (let i = 1; i < 600; i++) {
        c.update(DT, new Rng(1), p, 45 * DEG, 0, 0, 0, 0, 'track');
        if (Math.abs(angleDiff(c.yaw, 45 * DEG)) < 3 * DEG) return i * DT;
      }
      return Infinity;
    });
    for (let i = 1; i < times.length; i++) expect(times[i]!).toBeLessThan(times[i - 1]!);
  });
});

describe('aim error statistics', () => {
  /** RMS of the aim error (rad) while tracking a still target for 30 s, after the settle phase, and its minimum σ. */
  function errorStats(id: DifficultyId): { rms: number; sigmaMin: number; early: number } {
    const p = DIFFICULTY[id];
    const rng = new Rng(7);
    const aim = new BotAim();
    aim.reset(0, 0, rng);
    const eye = new Vector3(0, 1.6, 0), zero = new Vector3();
    const target = { pos: new Vector3(0, 0, -15), vel: new Vector3(), grounded: true, eyeHeight: 1.6 };
    let sum = 0, n = 0, sigmaMin = Infinity, early = 0, earlyN = 0;
    for (let i = 0; i < 1800; i++) {
      aim.track(DT, rng, p, eye, zero, 1, target, WEAPONS.pulse);
      const off = aim.offAngle();
      if (i * DT < 0.3) {
        early += off * off;
        earlyN++;
      } else if (i * DT > p.aimSettleTime + 0.5) {
        sum += off * off;
        n++;
        sigmaMin = Math.min(sigmaMin, aim.ctl.sigma);
      }
    }
    return { rms: Math.sqrt(sum / n), sigmaMin, early: Math.sqrt(early / earlyN) };
  }

  it('is ordered by difficulty, converges while tracking and never vanishes', () => {
    const stats = LEVELS.map(errorStats);
    for (let i = 0; i < LEVELS.length; i++) {
      const p = DIFFICULTY[LEVELS[i]!];
      const s = stats[i]!;
      // σ settles to AIM_SETTLE_MIN · aimErrorDeg (still target) and stays there: never perfect.
      expect(s.sigmaMin).toBeCloseTo(AIM_SETTLE_MIN * p.aimErrorDeg * DEG, 6);
      expect(s.rms, `${p.id} rms`).toBeGreaterThan(0.15 * AIM_SETTLE_MIN * p.aimErrorDeg * DEG);
      expect(s.rms, `${p.id} rms`).toBeLessThan(2.5 * AIM_SETTLE_MIN * p.aimErrorDeg * DEG);
      if (i > 0) expect(s.rms, `${p.id} better than ${LEVELS[i - 1]}`).toBeLessThan(stats[i - 1]!.rms);
    }
  });

  it('a moving target and taking damage both widen the error', () => {
    const p = DIFFICULTY.medium;
    const c = new AimController();
    c.reset(0, 0);
    const rng = new Rng(3);
    for (let i = 0; i < 120; i++) c.update(DT, rng, p, 0, 0, 0, 0, 0, 'track');
    const settled = c.sigma;
    c.update(DT, rng, p, 0, 0, 0, 0, 5, 'track');
    expect(c.sigma).toBeGreaterThan(settled * 1.5);
    c.onDamaged();
    c.update(DT, rng, p, 0, 0, 0, 0, 0, 'track');
    expect(c.sigma).toBeGreaterThan(settled * 1.5);
    // A new target restarts the settle phase.
    for (let i = 0; i < 200; i++) c.update(DT, rng, p, 0, 0, 0, 0, 0, 'track');
    c.setTarget(5);
    c.update(DT, rng, p, 0, 0, 0, 0, 0, 'track');
    expect(c.settle).toBeGreaterThan(0.95);
  });

  it('look-around mode has no error', () => {
    const aim = new BotAim();
    aim.reset(0, 0, new Rng(1));
    for (let i = 0; i < 120; i++) aim.lookAngles(DT, new Rng(i), DIFFICULTY.easy, 0.5, 0.1);
    expect(aim.ctl.sigma).toBe(0);
    expect(angleBetween(aim.ctl.yaw, aim.ctl.pitch, 0.5, 0.1)).toBeLessThan(1 * DEG);
  });
});

describe('per-shot flinch', () => {
  it('rail uses railJitterDeg, other hitscan shotJitterDeg, projectiles none', () => {
    for (const id of LEVELS) {
      const p = DIFFICULTY[id];
      expect(shotJitter(WEAPONS.rail, p)).toBeCloseTo(p.railJitterDeg * DEG, 12);
      expect(shotJitter(WEAPONS.pulse, p)).toBeCloseTo(p.shotJitterDeg * DEG, 12);
      expect(shotJitter(WEAPONS.shotgun, p)).toBeCloseTo(p.shotJitterDeg * DEG, 12);
      expect(shotJitter(WEAPONS.rocket, p)).toBe(0);
      expect(shotJitter(WEAPONS.plasma, p)).toBe(0);
    }
  });
});

describe('VR-fairness hit rates (synthetic targets)', () => {
  // Bands around the measured values in the src/config/difficulty.ts header (VR-like target: 3.5 m/s strafe,
  // reversing every 0.8-2 s). Rail one-shots stay well short of certain even against a target standing still.
  const PULSE_15: Record<DifficultyId, [number, number]> = {
    easy: [0.05, 0.18], medium: [0.17, 0.33], hard: [0.3, 0.48], nightmare: [0.42, 0.6],
  };
  const RAIL_25: Record<DifficultyId, [number, number]> = {
    easy: [0, 0.1], medium: [0.06, 0.17], hard: [0.13, 0.27], nightmare: [0.2, 0.35],
  };

  it('pulse at 15 m and Lancer at 25 m stay in their bands and rise with difficulty', () => {
    let prevPulse = 0, prevRail = 0;
    for (const id of LEVELS) {
      const p = DIFFICULTY[id];
      const pulse = hitRate(p, 'pulse', 15, 3.5);
      const rail = hitRate(p, 'rail', 25, 3.5);
      expect(pulse, `${id} pulse`).toBeGreaterThanOrEqual(PULSE_15[id][0]);
      expect(pulse, `${id} pulse`).toBeLessThanOrEqual(PULSE_15[id][1]);
      expect(rail, `${id} rail`).toBeGreaterThanOrEqual(RAIL_25[id][0]);
      expect(rail, `${id} rail`).toBeLessThanOrEqual(RAIL_25[id][1]);
      expect(pulse).toBeGreaterThan(prevPulse);
      expect(rail).toBeGreaterThan(prevRail);
      prevPulse = pulse;
      prevRail = rail;
    }
  });

  it('nightmare is strong but never a sure thing, even against a target standing still', () => {
    const p = DIFFICULTY.nightmare;
    expect(hitRate(p, 'pulse', 15, 0, 9, 9)).toBeLessThan(0.7);
    expect(hitRate(p, 'rail', 25, 0, 9, 9)).toBeLessThan(0.45);
    expect(hitRate(p, 'pulse', 8, 3.5)).toBeGreaterThan(0.6); // close range is where nightmare shines
  });

  it('is deterministic for a seed', () => {
    expect(hitRate(DIFFICULTY.hard, 'pulse', 15, 3.5, 0.8, 2, 9)).toBe(hitRate(DIFFICULTY.hard, 'pulse', 15, 3.5, 0.8, 2, 9));
  });
});
