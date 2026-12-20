// Bot difficulty profiles (ARCHITECTURE §8.6). The first block of fields is the §8.6 table verbatim; the second block
// (T3.9 additions) shapes the human-like aim dynamics and the VR-fairness accuracy caps:
//  - The aim is a damped spring (aimDamping < 1 → it overshoots on flicks, then settles) with a turn-rate limit; the
//    share of the target's angular velocity that is fed forward (aimFeedForward) decides how well a moving target is
//    tracked. Perceived target velocity is smoothed (velEstimateTime), so direction changes fool the lead for a moment.
//  - Every hitscan shot gets an independent "trigger flinch" (shotJitterDeg; railJitterDeg for the Lancer). A VR player
//    aims with a hand-held controller and moves less sharply than a mouse-and-keyboard player, so hitscan accuracy is
//    capped this way (VR fairness). Measured against a VR-like target (strafing 3.5 m/s, reversing every 0.8-2 s):
//    pulse at 15 m ≈ 11 / 25 / 40 / 50 %, Lancer at 25 m ≈ 5 / 9 / 20 / 27 % (easy / medium / hard / nightmare);
//    tests/ai/aim.test.ts pins these bands.
import type { DifficultyId } from '../core/types';

export interface DifficultyProfile {
  id: DifficultyId;
  label: string;
  reactionTime: number; // s, ±20 % jitter per sighting
  aimErrorDeg: number; // σ of the wandering aim error (Ornstein-Uhlenbeck, θ = 2/s)
  aimMovingPenalty: number; // σ × (1 + this · target lateral speed m/s)
  aimTurnSpeedDeg: number; // max aim angular speed (°/s)
  aimSmoothing: number; // s, time constant of the aim spring (ω = 1 / aimSmoothing)
  aimSettleTime: number; // s, error multiplier decays 1 → 0.35 while tracking the same target
  leadAccuracy: number; // 0..1 share of the projectile lead applied
  fireConeDeg: number; // fire only when aim is this close to the true aim point (rail × 0.5, splash × 2)
  fovDeg: number;
  visionRange: number; // m
  hearingRange: number; // m
  memoryTime: number; // s, last-seen positions are forgotten after this
  thinkHz: number;
  strafeSkill: number; // 0..1 strafe magnitude
  strafeMin: number; // s, strafe direction flips every U(min, max)
  strafeMax: number;
  jumpDodgeChance: number; // per second while engaged
  aggression: number; // 0..1: chase duration, pushing into range, fight-vs-item priority
  retreatHealth: number; // retreat to health / armor below this health while an enemy is visible
  itemAwareness: number; // 0..1 multiplier on item goal scores (easy: health + weapons within 25 m only)
  tracksItemTimers: boolean; // items that respawn before the bot can arrive count as available; power items are timed
  splashAimAtFeet: boolean; // rockets / plasma at the feet of grounded targets
  weaponChoiceSkill: number; // weapon-choice noise ±(1 − skill) · 0.3
  moveSpeedScale: number; // multiplies world.moveSpeed (Actor.moveSpeedScale)
  // --- T3.9 additions --------------------------------------------------------------------------------------------
  aimDamping: number; // damping ratio ζ of the aim spring (< 1 overshoots)
  aimFeedForward: number; // 0..1 share of the line-of-sight angular velocity fed forward while tracking
  velEstimateTime: number; // s, smoothing of the perceived target velocity used for leading
  shotJitterDeg: number; // σ of the per-shot flinch for pulse / shotgun shots
  railJitterDeg: number; // σ of the per-shot flinch for the rail (VR fairness cap on one-shots)
}

export const DIFFICULTY: Readonly<Record<DifficultyId, DifficultyProfile>> = {
  easy: {
    id: 'easy', label: 'Easy',
    reactionTime: 0.75, aimErrorDeg: 6.0, aimMovingPenalty: 0.25, aimTurnSpeedDeg: 160, aimSmoothing: 0.22,
    aimSettleTime: 1.5, leadAccuracy: 0.2, fireConeDeg: 9, fovDeg: 110, visionRange: 30, hearingRange: 12,
    memoryTime: 2, thinkHz: 5, strafeSkill: 0.2, strafeMin: 1.2, strafeMax: 2.0, jumpDodgeChance: 0,
    aggression: 0.35, retreatHealth: 45, itemAwareness: 0.3, tracksItemTimers: false, splashAimAtFeet: false,
    weaponChoiceSkill: 0.4, moveSpeedScale: 0.85,
    aimDamping: 0.5, aimFeedForward: 0.45, velEstimateTime: 0.4, shotJitterDeg: 2.0, railJitterDeg: 3.2,
  },
  medium: {
    id: 'medium', label: 'Medium',
    // T5.2: aimErrorDeg 3.5 → 3.9 and shotJitterDeg 1.8 → 2.0 (hard beats medium by ≥ 60 % of the frags).
    reactionTime: 0.45, aimErrorDeg: 3.9, aimMovingPenalty: 0.16, aimTurnSpeedDeg: 260, aimSmoothing: 0.14,
    aimSettleTime: 1.0, leadAccuracy: 0.5, fireConeDeg: 6, fovDeg: 130, visionRange: 45, hearingRange: 20,
    memoryTime: 3, thinkHz: 8, strafeSkill: 0.5, strafeMin: 0.8, strafeMax: 1.5, jumpDodgeChance: 0.1,
    aggression: 0.55, retreatHealth: 40, itemAwareness: 0.6, tracksItemTimers: false, splashAimAtFeet: false,
    weaponChoiceSkill: 0.7, moveSpeedScale: 0.95,
    aimDamping: 0.58, aimFeedForward: 0.65, velEstimateTime: 0.28, shotJitterDeg: 2.0, railJitterDeg: 2.4,
  },
  hard: {
    id: 'hard', label: 'Hard',
    reactionTime: 0.28, aimErrorDeg: 2.0, aimMovingPenalty: 0.10, aimTurnSpeedDeg: 420, aimSmoothing: 0.09,
    aimSettleTime: 0.7, leadAccuracy: 0.8, fireConeDeg: 4, fovDeg: 150, visionRange: 60, hearingRange: 28,
    memoryTime: 4, thinkHz: 10, strafeSkill: 0.8, strafeMin: 0.5, strafeMax: 1.1, jumpDodgeChance: 0.25,
    aggression: 0.75, retreatHealth: 30, itemAwareness: 0.85, tracksItemTimers: true, splashAimAtFeet: true,
    weaponChoiceSkill: 0.9, moveSpeedScale: 1.0,
    aimDamping: 0.66, aimFeedForward: 0.8, velEstimateTime: 0.18, shotJitterDeg: 1.6, railJitterDeg: 1.8,
  },
  nightmare: {
    id: 'nightmare', label: 'Nightmare',
    // T5.2: aimTurnSpeedDeg 640 → 800, aimSmoothing 0.05 → 0.04, velEstimateTime 0.12 → 0.1 (snappier flicks and lead
    // updates, same hit-rate caps: nightmare beats hard by ≥ 60 % of the frags).
    reactionTime: 0.15, aimErrorDeg: 1.0, aimMovingPenalty: 0.05, aimTurnSpeedDeg: 800, aimSmoothing: 0.04,
    aimSettleTime: 0.4, leadAccuracy: 0.95, fireConeDeg: 2.5, fovDeg: 170, visionRange: 80, hearingRange: 36,
    memoryTime: 5, thinkHz: 12, strafeSkill: 1.0, strafeMin: 0.35, strafeMax: 0.8, jumpDodgeChance: 0.4,
    aggression: 0.9, retreatHealth: 25, itemAwareness: 1.0, tracksItemTimers: true, splashAimAtFeet: true,
    weaponChoiceSkill: 1.0, moveSpeedScale: 1.0,
    aimDamping: 0.74, aimFeedForward: 0.9, velEstimateTime: 0.1, shotJitterDeg: 1.5, railJitterDeg: 1.5,
  },
};
