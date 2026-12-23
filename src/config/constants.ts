// Simulation, movement, combat and AI-budget constants (ARCHITECTURE §4.2).
import type { MoveSpeedId } from '../core/types';

// Simulation
export const SIM_HZ = 60;
export const SIM_DT = 1 / SIM_HZ;
export const MAX_STEPS_PER_FRAME = 4; // beyond that, drop time (hitch protection)
// Body
export const HULL_HALF_WIDTH = 0.3; // movement AABB half extent on x and z
export const HULL_HEIGHT = 1.7; // AABB from feet (actor.pos.y) to +1.7
export const HIT_RADIUS = 0.32; // hit capsule radius
export const BOT_EYE_HEIGHT = 1.6;
export const PLAYER_EYE_MIN = 0.9; // clamp for tracked eye height (crouching shrinks the hit capsule)
export const PLAYER_EYE_MAX = 2.0;
// Movement (see §7)
export const GRAVITY = 18;
export const MOVE_SPEED: Readonly<Record<MoveSpeedId, number>> = { comfort: 3.5, standard: 5.0, fast: 6.5 };
export const GROUND_ACCEL = 30;
export const AIR_ACCEL = 3;
export const FRICTION = 20; // M1 review: VR comfort, stop from 5 m/s in 0.1 s (was 10 → 0.21 s)
export const STOP_SPEED = 1.5;
export const JUMP_VELOCITY = 5.4; // apex ≈ 0.81 m, airtime ≈ 0.6 s
export const STEP_HEIGHT = 0.45;
export const MIN_WALK_NORMAL_Y = 0.7; // ≈ 45.6°
export const GROUND_PROBE = 0.06;
export const GROUND_SNAP = 0.5; // max downward snap while walking down slopes/steps
export const COYOTE_TIME = 0.1;
export const JUMP_BUFFER = 0.12;
export const MAX_FALL_SPEED = 40;
export const PAD_AIR_LOCK = 0.35; // after a pad launch: no ground snap / friction
export const PAD_RETRIGGER = 0.5;
export const ROOMSCALE_MAX_STEP = 2.0; // larger head jumps (recenter) move the rig, not the body
// Combat
export const MAX_HEALTH = 100;
export const OVERHEAL_CAP = 200;
export const ARMOR_SOFT_CAP = 100; // above: decays
export const ARMOR_CAP = 200;
export const ARMOR_ABSORB = 0.66;
export const DECAY_PER_SEC = 1;
export const SELF_DAMAGE_SCALE = 0.5;
export const SPAWN_PROTECTION = 1.0; // s; cancelled when the actor fires
export const BOT_RESPAWN_DELAY = 2.0;
export const PLAYER_RESPAWN_MIN = 1.5; // player may respawn with fire after this
export const PLAYER_RESPAWN_AUTO = 5.0;
export const DUMMY_RESPAWN_DELAY = 2.0;
export const VOID_CREDIT_WINDOW = 4.0; // void death credited to last attacker within this window
export const MULTIKILL_WINDOW = 3.0;
export const COUNTDOWN_SECONDS = 3;
export const OVERTIME_MAX = 120; // sudden death cap, then draw
export const MAX_BOTS = 10; // per match
export const MAX_ACTORS = MAX_BOTS + 1; // player + bots (dummies only in debug, count against this)
export const MAX_PROJECTILES = 64;
// AI budgets
export const MAX_LOS_CHECKS_PER_TICK = 12;
export const MAX_PATHS_PER_TICK = 2;
export const MAX_THINKS_PER_TICK = 3;
export const ASTAR_MAX_EXPANSIONS = 2000;
