// The climb (docs/highline): one player, one course, enemies on it if one likes. Everything that shapes a run is in this file.
import type { MapId, MoveSpeedId } from '../core/types';
import type { VariantId } from './variants';

export const CLIMB_MAP: MapId = 'highline';
/** Half the gravity would turn every gap into a step, the other variants change weapons and items that are not there. */
export const CLIMB_VARIANTS: readonly VariantId[] = ['classic'];

export const FALL_DEPTH = 3.5; // m below the last floor from which a jump down counts as a fall
export const FALL_TIME = 0.35; // s from there until the climber is back at the checkpoint: the view goes dark meanwhile
export const TARGET_RADIUS = 0.5;
export const TARGET_BONUS = 2; // s off the clock per target

// Enemies (sim/posts.ts). Not meant to be hard: the way stays the opponent, they only keep the climber moving.
export const GUARDS = 4; // bots a climb with enemies needs: one per guard of the course
export const KILL_BONUS = 3; // s off the clock per enemy, about what the fight costs
export const DOWN_TIME = 1.6; // s on the ground before the climber is back at the checkpoint
export const GUARD_HEALTH = 60, GUARD_DAMAGE = 0.6;
export const GUARD_LEASH = 2.5; // m a guard moves away from its post
export const CLIMB_SHOOTERS = 1; // guards that shoot at the same time
export const DRONE = {
  radius: 0.6, health: 28,
  windup: 0.9, // s its eye glows before a salvo
  shots: 3, gap: 0.2, rest: [2.4, 3.6], // s between two salvos
  blind: 0.4, // s until it looks again
  sight: 34, // m
  lead: 0.5, // share of the way the climber goes on that it aims ahead
  spread: 1.6, // degrees
  speed: 3.2, sway: 1.6, bob: 0.18, above: 2.5, // m/s along its line, m around the climber, m up and down, m above on the way up
} as const;

export const LIFT_BOARD = 0.7; // s somebody has to stand on a lift before it leaves
export const LIFT_RETURN = 2.5; // s an empty lift waits at the top
export const LIFT_RETURN_SPEED = 2; // times as fast as the way up

export type Medal = 'gold' | 'silver' | 'bronze';
export const MEDALS: readonly Medal[] = ['gold', 'silver', 'bronze'];
/** Seconds after the bonus, per move speed. */
export const MEDAL_TIMES: Readonly<Record<MoveSpeedId, Readonly<Record<Medal, number>>>> = {
  comfort: { gold: 115, silver: 165, bronze: 270 },
  standard: { gold: 90, silver: 135, bronze: 220 },
  fast: { gold: 78, silver: 118, bronze: 195 },
};

export function medalOf(speed: MoveSpeedId, seconds: number): Medal | null {
  return MEDALS.find((m) => seconds <= MEDAL_TIMES[speed][m]) ?? null;
}
