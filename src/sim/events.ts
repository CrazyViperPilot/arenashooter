// Game events emitted by the simulation (ARCHITECTURE §4.11).
import type { CoreAttack } from '../config/campaign';
import type { WaveKind } from '../config/survival';
import type { ActorId, DamageCause, MatchPhase, PickupKind, PowerKind, SurfaceKind, Vec3T, WeaponId } from '../core/types';

export type GameEvent =
  | { type: 'matchPhase'; phase: MatchPhase }
  | { type: 'countdown'; seconds: number } // 3, 2, 1, then 0 = start
  | { type: 'timeWarning'; secondsLeft: 300 | 60 | 10 }
  | { type: 'fragsLeft'; frags: 3 | 2 | 1 }
  | { type: 'leadChange'; leader: ActorId; tied: boolean }
  | { type: 'matchEnd'; winner: ActorId; draw: boolean }
  // Survival (sim/survival.ts)
  | { type: 'waveStart'; wave: number; kind: WaveKind; count: number }
  | { type: 'waveClear'; wave: number; lifeBack: boolean; lives: number }
  | { type: 'lastEnemy'; actor: ActorId } // the only one left of a wave of several
  | { type: 'lifeLost'; lives: number } // lives left
  // Campaign (sim/campaign.ts, sim/core.ts)
  | { type: 'chapter'; part: 'start' | 'half' | 'commander' | 'won' | 'lost'; chapter: number }
  | { type: 'core'; part: 'closed' | 'open' | 'dead'; stage: number; pos: Vec3T } // its shield shut, fell, or it is gone
  | { type: 'anchor'; actor: ActorId; left: number; pos: Vec3T } // one fell
  | { type: 'coreAttack'; attack: CoreAttack; pos: Vec3T } // its eye begins to glow
  // Climb (sim/climb.ts)
  | { type: 'courseStart' }
  | { type: 'checkpoint'; index: number; time: number } // seconds on the clock, targets taken off
  | { type: 'fall'; falls: number }
  | { type: 'target'; index: number; left: number; pos: Vec3T }
  | { type: 'courseEnd'; time: number }
  | { type: 'droneAim'; actor: ActorId; pos: Vec3T } // its eye begins to glow (sim/posts.ts)
  | { type: 'lift'; index: number; moving: boolean; pos: Vec3T }
  | { type: 'spawn'; actor: ActorId; pos: Vec3T }
  | { type: 'fire'; actor: ActorId; weapon: WeaponId; origin: Vec3T; dir: Vec3T }
  | { type: 'hitscan'; actor: ActorId; weapon: WeaponId; from: Vec3T; to: Vec3T; hitActor: ActorId; normal: Vec3T; surface: SurfaceKind | null }
  | { type: 'projectileFired'; id: number; weapon: WeaponId; owner: ActorId; pos: Vec3T }
  | { type: 'projectileHit'; id: number; weapon: WeaponId; owner: ActorId; pos: Vec3T; normal: Vec3T; hitActor: ActorId; radius: number }
  | { type: 'damage'; victim: ActorId; attacker: ActorId; cause: DamageCause; amount: number; health: number; armor: number; dir: Vec3T | null; point: Vec3T | null }
  | { type: 'kill'; victim: ActorId; killer: ActorId; cause: DamageCause; suicide: boolean }
  | { type: 'firstBlood'; actor: ActorId }
  | { type: 'multiKill'; actor: ActorId; count: number } // 2, 3, 4, 5+
  | { type: 'spree'; actor: ActorId; count: 5 | 10 | 15 }
  | { type: 'pickup'; actor: ActorId; index: number; kind: PickupKind }
  | { type: 'pickupRespawn'; index: number; kind: PickupKind }
  | { type: 'powerupEnd'; actor: ActorId; kind: PowerKind } // ran out (not on death)
  | { type: 'jumpPad'; actor: ActorId; index: number }
  | { type: 'jump'; actor: ActorId }
  | { type: 'land'; actor: ActorId; speed: number }
  | { type: 'footstep'; actor: ActorId; surface: SurfaceKind }
  | { type: 'weaponSwitch'; actor: ActorId; weapon: WeaponId }
  | { type: 'reload'; actor: ActorId; weapon: WeaponId; phase: 'start' | 'end' }
  | { type: 'dryFire'; actor: ActorId; weapon: WeaponId }
  | { type: 'weaponReady'; actor: ActorId; weapon: WeaponId }; // emitted only for cooldown ≥ 1 s (rail)
export type GameEventType = GameEvent['type'];
export type EventOf<T extends GameEventType> = Extract<GameEvent, { type: T }>;
